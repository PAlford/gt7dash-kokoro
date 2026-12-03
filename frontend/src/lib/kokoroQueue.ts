// Kokoro-backed voice queue: mirrors the browser VoiceQueue contract —
// bounded queue, priority ordering, TTL expiry, dedup, interrupts, acks —
// but speaks through a local Kokoro container instead of speechSynthesis.
//
// Failures are non-fatal in the same way the browser path fails: a dead
// container is reported to the panel, and callouts fall through as captions.

import { playKokoroAndWait, stopKokoroSpeech, KOKORO_VOICES } from "./kokoro";
import {
  isExpired,
  insertByPriority,
  INTERRUPT_PRIORITY,
  type QueuedCallout,
  type QueueHooks,
} from "./speech";
import type { VoiceCallout } from "./types";

const RECENT_RETENTION_MS = 120_000;
const MAX_CONSECUTIVE_FAILURES = 3;

export class KokoroQueue {
  private queue: QueuedCallout[] = [];
  private recent = new Map<string, number>();
  private speaking: VoiceCallout | null = null;
  private failures = 0;
  private arrived = 0;

  constructor(private hooks: QueueHooks) {}

  enqueue(callout: VoiceCallout): string {
    const now = Date.now();
    this.sweep(now);
    if (!this.hooks.enabled()) return this.ack(callout, "disabled");
    if (!this.hooks.activeSpeaker()) return this.ack(callout, "not_active_speaker");
    if (!this.hooks.categoryEnabled(callout.category)) {
      return this.ack(callout, "category_disabled");
    }
    if (this.recent.has(callout.id) || this.isQueued(callout)) {
      return this.ack(callout, "duplicate");
    }
    const ttl = callout.ttl_ms > 0 ? callout.ttl_ms : 10_000;
    const item: QueuedCallout = { callout, deadline: now + ttl, seq: this.arrived++ };

    if (callout.interrupt && callout.priority >= INTERRUPT_PRIORITY) {
      this.cancelSpeech();
      this.queue = [item];
    } else {
      this.queue = insertByPriority(this.queue, item);
      if (!this.queue.includes(item)) return this.ack(callout, "expired");
    }
    this.hooks.onQueue(this.queue);
    this.pump();
    return "queued";
  }

  resetFailures(): void {
    this.failures = 0;
  }

  clear(): void {
    this.queue = [];
    this.cancelSpeech();
    this.hooks.onQueue(this.queue);
  }

  get queued(): QueuedCallout[] {
    return this.queue;
  }

  private isQueued(callout: VoiceCallout): boolean {
    return this.queue.some(
      (q) =>
        q.callout.id === callout.id ||
        (callout.dedupe_key != null && q.callout.dedupe_key === callout.dedupe_key),
    );
  }

  private ack(callout: VoiceCallout, status: string, reason?: string): string {
    this.recent.set(callout.id, Date.now());
    this.hooks.onAck(callout.id, status as never, reason);
    return status;
  }

  private sweep(now: number): void {
    for (const [id, at] of this.recent) {
      if (now - at > RECENT_RETENTION_MS) this.recent.delete(id);
    }
    const kept = this.queue.filter((item) => {
      if (!isExpired(item, now)) return true;
      this.ack(item.callout, "expired");
      return false;
    });
    if (kept.length !== this.queue.length) {
      this.queue = kept;
      this.hooks.onQueue(this.queue);
    }
  }

  private cancelSpeech(): void {
    stopKokoroSpeech();
    if (this.speaking) {
      this.ack(this.speaking, "interrupted");
    }
    this.speaking = null;
    this.hooks.onSpeaking(null);
  }

  private pump(): void {
    if (this.speaking || this.queue.length === 0) return;
    const now = Date.now();
    this.sweep(now);
    const item = this.queue.shift();
    if (!item) return;
    this.hooks.onQueue(this.queue);

    if (this.failures >= MAX_CONSECUTIVE_FAILURES) {
      this.ack(item.callout, "speech_error", "speech disabled after repeated failures");
      this.pump();
      return;
    }
    if (this.hooks.muted?.()) {
      this.ack(item.callout, "disabled");
      this.pump();
      return;
    }

    const base = this.hooks.options();
    const said = this.hooks.word?.(item.callout) ?? { text: item.callout.text, lang: base.lang };
    const opts = { ...base, lang: said.lang };
    const voice = this.hooks.voiceFor?.(item.callout) || base.voiceURI || "bf_emma";

    this.speaking = item.callout;
    this.hooks.onSpeaking(item.callout);

    playKokoroAndWait(
      {
        voice,
        text: said.text,
        speed: Math.max(0.5, Math.min(2, opts.rate || 1)),
      },
      () => this.finish(item, "spoken"),
    ).catch((err) => {
      const msg = err instanceof Error ? err.message : "unknown";
      this.failures += 1;
      this.failures = Math.min(this.failures, MAX_CONSECUTIVE_FAILURES);
      this.hooks.onSpeechFailure?.(msg);
      this.finish(item, "speech_error", msg);
    });
  }

  private finish(item: QueuedCallout, status: string, reason?: string): void {
    if (this.speaking?.id !== item.callout.id) return;
    if (status === "speech_error") this.failures = Math.min(this.failures + 1, MAX_CONSECUTIVE_FAILURES);
    else this.failures = 0;
    this.speaking = null;
    this.hooks.onSpeaking(null);
    this.ack(item.callout, status, reason);
    this.pump();
  }
}

/** Test utterance via Kokoro (bypasses the queue). */
export async function speakKokoroTest(
  text: string,
  voice: string,
  rate: number,
  hooks: { onStart?: () => void; onError?: (reason: string) => void } = {},
): Promise<void> {
  try {
    await playKokoroAndWait(
      { voice, text, speed: Math.max(0.5, Math.min(2, rate || 1)) },
      () => {
        hooks.onStart?.();
      },
    );
  } catch (err) {
    hooks.onError?.(err instanceof Error ? err.message : "unknown");
  }
}

export { KOKORO_VOICES };
