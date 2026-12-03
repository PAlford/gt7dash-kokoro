// Local Kokoro TTS provider.
//
// The dashboard can read callouts aloud through a locally-hosted Kokoro
// container (remsky/kokoro-fastapi-gpu) instead of the browser's speechSynthesis.
// The container exposes an OpenAI-style `/v1/audio/speech` endpoint; we POST
// text + voice and play the returned MP3 in an <audio> element.
//
// Failure handling mirrors the browser path: a dead container is reported and
// the caller is expected to fall back to the browser provider.

export const KOKORO_VOICES = [
  // Standard Kokoro voices (English).
  "af_heart",
  "af_bella",
  "af_nicole",
  "af_sky",
  "am_adam",
  "am_michael",
  "bf_emma",
  "bf_isabella",
  "bm_george",
  "bm_lewis",
] as const;
export type KokoroVoice = (typeof KOKORO_VOICES)[number];

export const DEFAULT_KOKORO_VOICE: KokoroVoice = "bf_emma";

export const DEFAULT_KOKORO_URL = "http://127.0.0.1:8880";

let runtimeUrlResolver: (() => string | undefined) | null = null;

/** Let the store plug in a per-device URL (persisted, user-editable). */
export function setKokoroUrlResolver(fn: (() => string | undefined) | null): void {
  runtimeUrlResolver = fn;
}

export function kokoroUrl(): string {
  const fromRuntime = runtimeUrlResolver?.()?.trim();
  if (fromRuntime) return fromRuntime.replace(/\/+$/, "");
  const fromEnv = (import.meta.env.VITE_KOKORO_URL as string | undefined)?.trim();
  return (fromEnv || DEFAULT_KOKORO_URL).replace(/\/+$/, "");
}

let audio: HTMLAudioElement | null = null;
let objectUrl: string | null = null;

function stopAudio(): void {
  if (audio) {
    try {
      audio.pause();
    } catch {
      /* noop */
    }
    audio = null;
  }
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }
}

/** Cancel whatever is playing right now. Safe to call with nothing playing. */
export function stopKokoroSpeech(): void {
  stopAudio();
}

export interface KokoroSpeakOptions {
  voice: string;
  text: string;
  url?: string;
  speed?: number;
}

/**
 * Speak `text` aloud via the local Kokoro container.
 * Resolves when the utterance has STARTED playing; rejects with an Error whose
 * message is user-actionable (container down, fetch failed, etc.).
 */
export async function speakKokoro(opts: KokoroSpeakOptions): Promise<void> {
  const base = (opts.url || kokoroUrl()).replace(/\/+$/, "");
  const body: Record<string, unknown> = {
    model: "kokoro",
    input: opts.text,
    voice: opts.voice || DEFAULT_KOKORO_VOICE,
    response_format: "mp3",
  };
  if (typeof opts.speed === "number" && opts.speed > 0) body.speed = opts.speed;

  const res = await fetch(`${base}/v1/audio/speech`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => res.statusText);
    throw new Error(`Kokoro returned ${res.status}: ${detail.slice(0, 200)}`);
  }
  const blob = await res.blob();
  if (blob.size === 0) throw new Error("Kokoro returned empty audio");

  stopAudio();
  objectUrl = URL.createObjectURL(blob);
  const el = new Audio(objectUrl);
  audio = el;
  await new Promise<void>((resolve, reject) => {
    const onStart = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("the browser refused to play the Kokoro audio"));
    };
    const onEnded = () => {
      // If playback ends before we get an onstart, treat it as a failure.
      cleanup();
      reject(new Error("the Kokoro audio did not start"));
    };
    const cleanup = () => {
      el.removeEventListener("playing", onStart);
      el.removeEventListener("error", onError);
      el.removeEventListener("ended", onEnded);
    };
    el.addEventListener("playing", onStart);
    el.addEventListener("error", onError);
    el.addEventListener("ended", onEnded);
    const p = el.play();
    if (p && typeof p.then === "function") {
      p.catch((e) => {
        cleanup();
        reject(new Error(`audio playback failed: ${e instanceof Error ? e.message : String(e)}`));
      });
    }
  });
  return;
}

/**
 * Speak `text` and resolve when playback FINISHES (or errors).
 * Used by the queue, which must know when the utterance is done.
 */
export async function playKokoroAndWait(
  opts: KokoroSpeakOptions,
  onEnded: () => void,
): Promise<void> {
  await speakKokoro(opts);
  if (!audio) throw new Error("no audio element");
  const el = audio;
  await new Promise<void>((resolve, reject) => {
    const onEnded = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("audio playback errored"));
    };
    const cleanup = () => {
      el.removeEventListener("ended", onEnded);
      el.removeEventListener("error", onError);
    };
    el.addEventListener("ended", onEnded);
    el.addEventListener("error", onError);
    // If the audio somehow already ended, resolve immediately.
    if (el.ended) {
      cleanup();
      resolve();
    }
  });
  // Drop the object URL once playback is done.
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }
  audio = null;
  onEnded();
}

/**
 * Lightweight ping used by the panel to report container reachability.
 * Never throws — returns false on any failure.
 */
export async function pingKokoro(url?: string): Promise<boolean> {
  try {
    const base = (url || kokoroUrl()).replace(/\/+$/, "");
    // /docs is cheap and exists on the remsky container; fall back to /v1.
    const res = await fetch(`${base}/docs`, { method: "GET" }).catch(() => null);
    if (res && res.ok) return true;
    const res2 = await fetch(`${base}/v1/audio/speech`, { method: "GET" }).catch(() => null);
    // 404/405 are fine — the server is up but only accepts POST.
    return res2 !== null && res2.status !== 0 && res2.status < 500;
  } catch {
    return false;
  }
}

/** Stop any in-flight playback the caller should know about. */
export function isKokoroSpeaking(): boolean {
  return audio !== null && !audio.ended && !audio.paused;
}
