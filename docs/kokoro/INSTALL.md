# GT7Dash-Kokoro — Installation

Audience: the person running this on their own host.

## What you need

- Docker or Podman (the dashboard image bundles Node/npm and Python — nothing else needed)

## 1. Run the Kokoro container

```
podman run --name kokoro-tts -d -p 8880:8880 \
  ghcr.io/remsky/kokoro-fastapi-gpu:latest
```

`-p 8880:8880` publishes the HTTP port on the host (the simplest form;
`--network host` also works and omits `-p`). For GPU support add
`--device=nvidia.com/gpu=all` and `--security-opt=label=disable`.

Verify:

```
curl -s http://127.0.0.1:8880/health
# {"status":"healthy"}
```

(`docker run` works too — same command.)

## 2. Build the dashboard image (no host Node/npm required)

```
git clone https://github.com/PAlford/gt7dash-kokoro.git
cd gt7dash-kokoro
podman build -t gt7dash-kokoro:latest .
```

(With Docker: `docker build -t gt7dash-kokoro:latest .`)

The frontend build happens inside the image — no host Node/npm needed.

## 3. Start the dashboard

```
podman run -d --name gt7dash-kokoro --network host \
  -v gt7-data:/data gt7dash-kokoro:latest
```

With `--network host` the container shares the host network namespace — do NOT
use `-p`, and open the ports on the host firewall instead:

```
sudo ufw allow 33739:33740/udp
sudo ufw allow 8000/tcp
```

(firewalld: `sudo firewall-cmd --permanent --add-port=33739-33740/udp --add-port=8000/tcp && sudo firewall-cmd --reload`.)

**Alternative (no host networking):** keep `-p` and set the PlayStation IP
explicitly so the heartbeat is targeted instead of broadcast:

```
podman run -d --name gt7dash-kokoro \
  -p 8000:8000 -p 33740:33740/udp \
  -e GT7_PS_IP=<your playstation ip> \
  -v gt7-data:/data gt7dash-kokoro:latest
```

(Or `docker compose up --build` from the upstream reference.)

No container tooling? Build from source instead: you need Node.js/npm and Python
3.12+ with pip, then `cd frontend && npm ci && npm run build && cd ..` and
`cd backend && pip install -e . && uvicorn app.main:app --host 0.0.0.0 --port 8000`
(bash/sh only; in fish, run one command per line).

## 4. Configure the feature

- Open `http://<host-ip>:8000/engineer` (or Settings › Race Engineer).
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
