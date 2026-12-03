# GT7Dash-Kokoro — Installation

Audience: the person running this on their own host.

## What you need

- Node.js + npm (for the frontend build)
- Python 3.12+ with pip (for the backend)
- Docker or Podman (for the Kokoro container)

## 1. Run the Kokoro container

```
podman run --name kokoro-tts -d --network host \
  ghcr.io/remsky/kokoro-fastapi-gpu:latest
```

`--network host` makes the container reachable on `8880` directly; port mapping
(`-p`) is not used in host-network mode. For GPU support add
`--device=nvidia.com/gpu=all` and `--security-opt=label=disable`.

Verify:

```
curl -s http://127.0.0.1:8880/health
# {"status":"healthy"}
```

Docker equivalent: `docker run --name kokoro-tts -d -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-gpu:latest`

## 2. Clone and build the fork

```
git clone https://github.com/PAlford/gt7dash-kokoro.git
cd gt7dash-kokoro
cd frontend
npm ci
npm run build
cd ..
cd backend
pip install -e .
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

(In fish, run each command on its own line — `cd x && cmd` line-chains are a POSIX-shell
idiom.)

Alternatively, use the upstream Docker Compose quick start and build the image from
the fork.

## 3. Configure the feature

- Open `/engineer` (or Settings › Race Engineer).
- TTS provider → **Kokoro (local)**
- Kokoro voice → `bf_emma` (default)
- Kokoro server URL → leave blank if the browser and the container are on the same
  host; otherwise `http://<host-ip>:8880` (the browser, not the server, resolves this).
- **Test voice** to confirm the container is reached.

The per-device URL field wins over the build-time `VITE_KOKORO_URL` env var.

## Rollback

Set the provider back to **Browser** in the panel (persists to localStorage), or
return the dashboard container to the upstream image.

## Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Panel shows "Kokoro unavailable" | Container not running or wrong URL | `curl -s http://127.0.0.1:8880/health`; re-check the URL field |
| Browser says "speak test" fails | Wrong `ttsProvider` in localStorage | Toggle provider in panel; it re-probes |
| Voice sounds wrong regardless of selector | Stale build inlined a stale `VITE_KOKORO_URL` | Rebuild or leave the URL field empty |
| `401` / `CORS` error in console | Browser on a different host | Use `http://<host-ip>:8880` in the URL field |
