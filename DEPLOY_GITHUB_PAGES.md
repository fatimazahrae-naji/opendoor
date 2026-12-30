# Deploying OpenDoor to GitHub Pages (free)

OpenDoor is a **static site** (HTML + JS + Three.js from a CDN), so it hosts
perfectly on **GitHub Pages** with a free account. GitHub Pages serves over
**HTTPS**, which the microphone requires — so mic recording works in production.

> **The catch:** GitHub Pages can only serve static files. It **cannot run your
> Python AI model**. On Pages the app runs great as a **demo** in Mock mode;
> to use a real AI you host the model elsewhere (e.g. Hugging Face) and point
> the app at it — see §4.

---

## 1. Put OpenDoor in its own GitHub repo

If OpenDoor currently lives inside a bigger project, publish just this folder as
its own repository.

```bash
cd OpenDoor
git init                      # if it isn't already a repo
git add -A
git commit -m "OpenDoor 3D demo"

# create an empty repo on github.com first (e.g. "opendoor"), then:
git remote add origin https://github.com/<your-username>/opendoor.git
git branch -M main
git push -u origin main
```

---

## 2. Enable GitHub Pages

1. On GitHub, open the repo → **Settings** → **Pages**.
2. Under **Build and deployment** → **Source**, choose **Deploy from a branch**.
3. Branch: **`main`**, folder: **`/ (root)`**. Click **Save**.
4. Wait ~1 minute. Your site goes live at:

   ```
   https://<your-username>.github.io/opendoor/
   ```

A `.nojekyll` file is included so GitHub serves every file as-is (it otherwise
runs Jekyll, which can skip some paths). Keep it.

> **Paths:** the project uses only **relative** paths (`./src/app.js`,
> `./config.json`), so it works whether it's at the domain root or in a
> `/opendoor/` subpath — no changes needed.

---

## 3. First check (demo mode, no AI)

Open the Pages URL. By default `config.json` ships with `"mode": "random"`
(Mock), so:

- the 3D world loads,
- holding the mic records real audio (HTTPS ✓),
- the decider returns a random OPEN/NO and the avatar reacts,
- the log plays back your recordings.

That's a complete, shareable demo with **no backend**. If you want it to always
say OPEN (or NO) for a presentation, set `"mode": "open"` (or `"no"`) in
`config.json`, commit, and push.

---

## 4. Connecting a real AI model (Hugging Face Space)

Host your model as an HTTP endpoint that takes the audio and returns a decision.
A **Hugging Face Space** is a convenient free option.

### 4.1 What the endpoint must do

- Accept **`POST`** with **`multipart/form-data`**, file field name **`audio`**
  (the browser sends `command.webm`, webm/opus).
- Return JSON the app understands. Any of these map to "open":
  `{"action":"OPEN"}`, `{"open":true}`, `{"decision":"yes"}`, `{"result":"1"}`.
- Serve over **HTTPS** and send **CORS** headers (the browser calls it from a
  different origin than your Pages site).

### 4.2 Minimal FastAPI backend (deploy as a Docker Space)

```python
# app.py
from fastapi import FastAPI, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI()

# allow the browser (your Pages origin) to call this cross-origin
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],          # or ["https://<your-username>.github.io"]
    allow_methods=["POST", "OPTIONS"],
    allow_headers=["*"],
)

@app.post("/decide")
async def decide(audio: UploadFile = File(...)):
    data = await audio.read()         # webm/opus bytes
    # TODO: run your speech model on `data`
    opened = True                     # placeholder decision
    return {"action": "OPEN" if opened else "NO", "confidence": 0.9}
```

On a Hugging Face **Docker** Space this is reachable at something like
`https://<user>-<space>.hf.space/decide`. (A **Gradio** Space works too, but a
plain FastAPI/Docker endpoint matches the app's request shape most directly.)

> **mp3 note:** the browser records **webm/opus**, not mp3. Decode it
> server-side (e.g. `ffmpeg`/`pydub`) if your model needs PCM/wav/mp3.

### 4.3 Point the app at it

In the deployed app: **gear → AI Decider → Server (your AI)**, then fill:

- **IP / host**: `` <user>-<space>.hf.space `` (host only, no `https://`)
- **Port**: leave default or blank for standard HTTPS (see note below)
- **Path**: `/decide`

Click **Test connection** — it fires a dummy request and reports reachability.
To bake these in for everyone, edit **`config.json`** instead:

```json
{ "mode": "server", "serverIp": "<user>-<space>.hf.space", "serverPort": "443", "serverPath": "/decide" }
```

> **HTTPS / port note:** the app builds `http://host:port/path`. For a real HTTPS
> host like Hugging Face you want `https://host/decide` **without** a port.
> If your host is HTTPS-only, the simplest robust fix is a one-line change in
> `src/decider/index.js` → `serverUrl()`/`createDecider` to force `https://` and
> drop the port (the fields are aimed at a `127.0.0.1:8000` local server). This
> is called out in the code comments.

### 4.4 The golden rule: HTTPS → HTTPS

Your Pages site is HTTPS. Browsers **block** an HTTPS page from calling an
**HTTP** backend ("mixed content"). So the model endpoint **must be HTTPS**
(Hugging Face Spaces already are). A `http://127.0.0.1:8000` server only works
when you run the app locally, not from Pages.

---

## 5. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Mic does nothing | Not HTTPS / permission denied | Use the Pages HTTPS URL; allow mic in the browser. |
| Blank page, 404s for `src/...` | Wrong Pages folder/branch | Pages source = `main` / root; keep relative paths. |
| Three.js won't load | No internet for the CDN | The viewer needs internet once (then cached). |
| Server mode fails, "Unreachable" | CORS or mixed content | Add CORS headers; ensure the endpoint is **HTTPS**. |
| Calls go to `http://…` and are blocked | HTTP backend from HTTPS page | Host the model on HTTPS (see §4.4). |
| Old version after push | Browser/CDN cache | Hard-refresh; Pages can take a minute to rebuild. |

---

## 6. Recap

1. Push OpenDoor to its own repo.
2. Settings → Pages → `main` / root → get the HTTPS URL.
3. Works immediately as a **demo** (Mock mode).
4. For real AI: deploy an HTTPS `/decide` endpoint (Hugging Face) with CORS,
   then set the app to **Server** mode (or edit `config.json`).

For how the code itself works, see **DEVELOPER_GUIDE.md**.
