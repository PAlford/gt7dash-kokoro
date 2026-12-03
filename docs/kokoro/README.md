# GT7Dash-Kokoro — Summary

Fork of **gt7-datalogger** with a self-hosted **Kokoro** voice provider for the
Race Engineer voice callouts.

Name: **GT7Dash-Kokoro**
Branch: `feature/kokoro-tts`

## What changed

The Race Engineer already supported the browser's built-in `speechSynthesis` as the
voice path. This fork adds a second, REST-backed **Kokoro** engine:

- **Provider toggle** (Browser vs Kokoro) in the Race Engineer panel and on `/engineer`
  (default: browser).
- **Kokoro voice selector** (`bf_emma` default), persisted.
- **Per-device Kokoro server URL** field, persisted — defaults to
  `http://127.0.0.1:8880`. The build-time `VITE_KOKORO_URL` env var is the fallback
  when the field is left empty.
- **Container reachability probe** on provider switch; the panel shows a warning and
  `enableVoice` short-circuits with an error if the container is unreachable.
- **Browser fallback** preserved — every speak / test / replay / enable path branches
  on `ttsProvider`; in browser mode the existing queue is used unchanged.

The backend is untouched. No new npm dependencies.

## Repo layout (relevant paths)

```
Dockerfile                       # unchanged — builds frontend/dist + backend
frontend/
  src/
    lib/
      speech.ts                  # + optional voiceFor?: (callout) => string | undefined
      kokoro.ts                  # NEW — Kokoro client (fetch + /health probe)
      kokoroQueue.ts             # NEW — Kokoro voice queue
    store/
      engineer.ts                # provider state, persistence, probe, branching
    components/
      RaceEngineerPanel.tsx      # provider toggle + voice selector + URL field
    views/
      EngineerView.tsx           # same controls on /engineer
    i18n/locales/{en,es,pt-BR,ja}.json
    vite-env.d.ts                # NEW — VITE_KOKORO_URL typing
docs/kokoro/
  INSTALL.md
  README.md                      # this file
```

## Runtime config

| Config           | Default                 | What it does                          |
| ----------------- | ----------------------- | ------------------------------------- |
| Per-device URL field | (empty)              | Per-device override of the Kokoro container address. Persisted in localStorage. Wins over the build-time env var. |
| `VITE_KOKORO_URL` | `http://127.0.0.1:8880` | Build-time fallback used when the per-device field is empty. Inlined by Vite — rebuild to change it. |

## Container side

```
podman pull ghcr.io/remsky/kokoro-fastapi-gpu:latest
podman run --name kokoro-tts -d -p 8880:8880 \
  --network host ghcr.io/remsky/kokoro-fastapi-gpu:latest
```

Verified healthy via `curl -s http://127.0.0.1:8880/health` → `{"status":"healthy"}`.

## Verification

- `tsc --noEmit` ✓
- `npm run build` ✓
- `npm test` — 350/350 ✓
