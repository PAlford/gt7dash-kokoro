# GT7Dash-Kokoro — Installation

Audience: the person running this on their own host.

## Folders

```
~/podman/kokoro/          # Kokoro container stack (your host)
  kokoro-tts              # running container, port 8880
~/podman/gt7dash/         # GT7 dash clone (your host)
  gt7dash-kokoro/         # git repo (fork, branch feature/kokoro-tts)
    Dockerfile
    docker-compose.yml
    frontend/
    backend/
```

## Files (the ones you must use)

Frontend changes:

- `frontend/src/lib/speech.ts` — `QueueHooks.voiceFor?` (optional)
- `frontend/src/lib/kokoro.ts` — NEW: `kokoroUrl()`, `pingKokoro()`, `speakKokoroTest()`
- `frontend/src/lib/kokoroQueue.ts` — NEW: `KokoroQueue` (consumes `voiceFor`)
- `frontend/src/store/engineer.ts` — `ttsProvider`, `kokoroVoice`, `kokoroServerUrl`,
  `kokoroAvailable`, `setTtsProvider`, `setKokoroVoice`, `setKokoroServerUrl`,
  `setKokoroAvailable`, `probeKokoro()`, provider-branching in `testVoice` / `replay` /
  `enableVoice`; both queues in one store
- `frontend/src/components/RaceEngineerPanel.tsx` — provider toggle, voice selector,
  URL field, reachability warning, auto-probe on switch
- `frontend/src/views/EngineerView.tsx` — same controls on `/engineer`
- `frontend/src/i18n/locales/{en,es,pt-BR,ja}.json` — new `engineer.kokoro*` keys
- `frontend/src/vite-env.d.ts` — NEW: `ImportMetaEnv` typing for `VITE_KOKORO_URL`

Backend changes: **none**. No new npm dependencies.

## Install / run

1. **Container**

   ```
   curl -s http://127.0.0.1:8880/health
   # {"status":"healthy"}
   ```

   If not running:

   ```
   podman pull ghcr.io/remsky/kokoro-fastapi-gpu:latest
   podman run --name kokoro-tts -d -p 8880:8880 --network host \
     ghcr.io/remsky/kokoro-fastapi-gpu:latest
   ```

   This is the official Kokoro image from the Kokoro authors. See the link in the
   README for more.

2. **Clone / update the fork**

   ```
   cd ~/podman/gt7dash
   git clone https://github.com/<your-fork>/gt7dash-kokoro.git   # one-time
   cd gt7dash-kokoro
   git checkout feature/kokoro-tts
   git pull
   ```

3. **Build the frontend** (smoke test)

   ```
   cd frontend && npm ci && npm run build && cd ..
   ```

   Expected: `frontend/dist/` produced, no errors.

4. **Build the image from the fork**

   ```
   podman build -t gt7dash-kokoro:kokoro .
   ```

   `VITE_KOKORO_URL` is build-time — leave unset for the default
   `http://127.0.0.1:8880`, which is correct when the browser runs on the same host
   as the container. If the browser is on another machine, either:

   - build with `podman build --build-arg VITE_KOKORO_URL=http://<host-ip>:8880 -t gt7dash-kokoro:kokoro .`, or
   - leave it unset and type the URL in the dashboard's per-device field
     (recommended — no rebuild).

   The per-device URL field in the dashboard wins over the build-time variable at
   runtime.

5. **Start the dashboard** — point your start script at the forked image (or `docker
   compose` with `gt7dash-kokoro:kokoro`), then:

   ```
   podman rm -f gt7dash
   # re-run your start script
   ```

6. **Open the dashboard** at `http://<host-ip>:1337` → `/engineer` (or
   Settings › Race Engineer):

   - TTS provider → **Kokoro (local)**
   - Kokoro voice → `bf_emma` (or another in the list)
   - Kokoro server URL → leave blank if the dashboard and the container are on the
     same host, or type `http://<host-ip>:8880` for remote browsers
   - Status row should show Kokoro connected
   - **Test voice** to confirm

## Rollback

Set the provider back to **Browser** in the panel (persists to localStorage), or
return the image to the upstream one.

## Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Panel shows "Kokoro unavailable" | `kokoro-tts` not running or wrong URL | `curl -s http://127.0.0.1:8880/health`; re-check the URL field |
| Browser says "speak test" fails | Wrong `ttsProvider` in localStorage | Toggle provider in panel; it re-probes |
| Voice sounds wrong regardless of selector | Old build inlined a stale `VITE_KOKORO_URL` | Rebuild or leave the URL field empty |
| `401` / `CORS` error in console | Browser running on a different host | Use `http://<host-ip>:8880` in the URL field |
