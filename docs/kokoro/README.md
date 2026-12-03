# GT7Dash-Kokoro — Summary

Fork of **gt7-datalogger** with a self-hosted **Kokoro** voice provider for the
Race Engineer voice callouts.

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

## Runtime config

| Config           | Default                 | What it does                          |
| ----------------- | ----------------------- | ------------------------------------- |
| Per-device URL field | (empty)            | Per-device override of the Kokoro container address. Persisted in localStorage. Wins over the build-time env var. |
| `VITE_KOKORO_URL` | `http://127.0.0.1:8880` | Build-time fallback used when the per-device field is empty. Inlined by Vite — rebuild to change it. |

## Container side

```
podman run --name kokoro-tts -d --network host \
  ghcr.io/remsky/kokoro-fastapi-gpu:latest
```

(No `-p` flag: port mapping does not apply to `--network host`. For GPU support
add `--device=nvidia.com/gpu=all` and `--security-opt=label=disable`.
Docker equivalent: `docker run --name kokoro-tts -d -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-gpu:latest`.)

(`docker run -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-gpu:latest` works too.)

Verify: `curl -s http://127.0.0.1:8880/health` → `{"status":"healthy"}`.

## Verification

- `tsc --noEmit` ✓
- `npm run build` ✓
- `npm test` — 350/350 ✓
