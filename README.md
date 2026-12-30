# Open the Door 🚪 — ENS Tétouan (3D voice demo)

A browser 3D scene of the **École Normale Supérieure, Tétouan** entrance. A student
stands in the plaza; you hold the mic and say **"open the door"** in any language
(English, French, Arabic, Moroccan Darija). A speech AI decides **OPEN** or **NO**:

- **OPEN** → the gate swings open and the student walks through 🎉
- **NO** → the student stops at the gate (e.g. "close the door" or "don't open it")

Everything in the 3D world and the ambient sound is **procedural** (no downloaded
3D/audio assets). The AI runs through a **swappable decision layer** — by default the
real model runs **inside your browser**, with no server at all.

## Quick start

The app needs a small local web server (opening `index.html` as a `file://` won't
work — browsers block ES modules + the mic there).

```bash
cd opendoor
python3 -m http.server 8080
```

Open <http://localhost:8080> in Chrome/Edge. Hold **Space** (or the 🎤 button) and
speak. See [`docs/QUICK_START.md`](docs/QUICK_START.md) for the one-page guide.

> Three.js and the AI runtime load from a CDN, so the browser needs internet on first
> load. No `npm install`, no build step.

## The three AI modes (Settings → AI Decider)

| Mode | Where the AI runs | Needs a server? |
|---|---|---|
| **Built-in** *(default)* | the real model runs **in your browser** (ONNX via onnxruntime-web). Audio never leaves the device; works offline after a one-time ~6 MB download. | ❌ no |
| **Server** | the clip is POSTed to a Python API running the same model | ✅ yes (see [`ai/`](ai/)) |
| **Mock** | fixed or random answers, for testing the scene with no model | ❌ no |

The decision layer is a single call — see [`src/decider/index.js`](src/decider/index.js):

```js
decider.decide(audioBlob) -> Promise<{ action: 'OPEN' | 'NO', confidence?, raw? }>
```

Full model specs, accuracy, and integration details are in
[`docs/model.html`](docs/model.html) (also linked from the in-app Settings).

## Deploy to GitHub Pages (free, static)

The site is 100% static — push it to a repo and enable **Settings → Pages**. The
Built-in model works directly from Pages (no backend needed). Step-by-step:
[`docs/DEPLOY_GITHUB_PAGES.md`](docs/DEPLOY_GITHUB_PAGES.md).

## The AI (optional server + training)

Everything model-related lives in [`ai/`](ai/):

| File | What it is |
|---|---|
| `crnn_gru_door.pt` | the trained PyTorch model (speech → open/close/other) |
| `config.json` | labels + decision threshold |
| `server.py` | optional Flask API (`POST /decide`) for **Server** mode — [`ai/README_SERVER.md`](ai/README_SERVER.md) |
| `predict.py` | test the model on an audio file from the terminal — [`ai/README_TEST.md`](ai/README_TEST.md) |
| `export_onnx.py` | re-export the browser model (`assets/door_model.onnx`) from the `.pt` |
| `training_notebook.ipynb` | how the model was trained (reference) |
| `requirements.txt` | Python dependencies |

The browser model `assets/door_model.onnx` is produced by `export_onnx.py` and verified
to match the PyTorch model bit-for-bit (so accuracy is identical).

## Project structure

```
index.html              UI, settings, import map
config.json             startup defaults (default mode: builtin)
src/app.js              bootstrap, render loop, decision flow, logs
src/world.js            the ENS scene (gate, walls, mountains, sea, boats)
src/student.js          procedural student + animations
src/audio/              microphone recorder + procedural ambient sound
src/decider/index.js    swappable AI layer (Builtin / Http / Mock)
src/decider/onnx.js     in-browser model runner (onnxruntime-web)
assets/                 door_model.onnx, model.json, souk.mp3
docs/                   guides + model details page
ai/                     the model, server, and training notebook
```

## Architecture & technical notes

See [`ARCHITECTURE.md`](ARCHITECTURE.md) for how the pieces fit together — the audio
path, the baked-in preprocessing, the PyTorch→ONNX export, and the hosting options.
