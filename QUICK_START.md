# OpenDoor — Quick Start

A tiny guide: how to **open** the site and how to **use** it.

## Open it

The site must be opened through a small web server (not by double-clicking
`index.html`). Pick one:

**Option A — Python (Mac/Linux usually have it):**
```bash
cd opendoor
python3 -m http.server 8080
```
Then open <http://localhost:8080> in Chrome.

**Option B — VS Code:** install the **Live Server** extension, right-click
`index.html` → **Open with Live Server**.

> Why a server? The app loads JavaScript modules and audio files, which
> browsers block when opened as plain `file://`.

## Use it

1. Click once on the page (browsers need a click before sound/mic start).
2. **Hold `Space`** (or hold the 🎤 button) and say *"open the door"* in any
   language — English, French, Arabic, or Darija. Release to send.
3. The student reacts: **OPEN** → the gate opens and he walks in. **NO** → it
   stays closed.

### Controls
- **Move the student:** arrow keys / WASD, or the D-pad (bottom-right).
- **Move the camera:** the pad (bottom-left).
- **Reset:** the Reset button (puts the student and the camera back).
- **Settings (⚙):** pick how decisions are made, and turn ambient sound on/off
  (**City** = synthesized; **People** = a real Marrakesh souk recording).

### How the decision is made
Open **Settings** and choose a mode:
- **Mock** (Random / Always OPEN / Always NO) — for testing, no internet needed.
- **Server** — sends your audio to an AI model and uses its answer.

That's it. Enjoy! 🎓
