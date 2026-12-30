# OpenDoor — Developer Guide

> **Who this is for:** a developer who can program, but may be **new to
> JavaScript, the web, or 3D graphics**. We explain the concepts as we go — if
> you've written code in *any* language, you'll be fine. No prior Three.js or
> web-audio knowledge assumed.

---

## 0. What the project is

A voice-controlled 3D demo. A student stands at the gate of **École Normale
Supérieure (ENS) Tétouan, Morocco**. You hold a microphone button and say
*"open the door"* (any language). The sound is sent to a **decider**, which
replies **OPEN** or **NO**, and the 3D character reacts: walks in if granted, or
shows frustration / calls for help / uses keys if denied.

The **AI that understands the voice is out of scope.** This project is the *3D
world* plus the *plumbing* around a decision service you can swap out. It runs
fully offline with a fake ("mock") decider, or talks to your real AI server.

---

## 1. The absolute basics (skip if you know the web)

A website is three kinds of files the **browser** reads:

- **HTML** — the *structure* (buttons, panels). Think "the nouns."
- **CSS** — the *styling* (colors, sizes, layout). "The adjectives."
- **JavaScript (JS)** — the *behavior* (what happens when you click). "The verbs."

This project is **one HTML file** (`index.html`) that loads several **JS files**
from the `src/` folder. There is **no build step and no `npm install`** — the
browser runs the JS directly. That's unusual for modern web projects (which
usually bundle/compile first) and it's a deliberate choice here to keep things
simple and transparent.

### JavaScript concepts you'll meet

| Concept | One-line explanation |
|---|---|
| **ES module** | A JS file that can `import`/`export` things from other files. Our files use this. |
| **`const` / `let`** | Declare a variable. `const` can't be reassigned; `let` can. |
| **Function** | `function foo(a) { ... }` or the short "arrow" form `a => ...`. |
| **Object** | A bag of key→value pairs, written `{ action: 'OPEN', confidence: 0.9 }`. Like a dict/struct. |
| **Array** | An ordered list, `[1, 2, 3]`. |
| **`async` / `await`** | For things that take time (network, mic). `await x()` means "pause here until `x()` finishes," without freezing the page. A function using `await` must be marked `async`. |
| **Promise** | The value an `async` function returns before it's ready — "I promise to give you this later." |
| **Callback** | A function you hand to another function to be called *later* (e.g. "when the walk finishes, run this"). |
| **The DOM** | The live, in-memory tree of the HTML page. JS reads/changes it to update the UI (`document.getElementById('mic')`). |
| **Event listener** | "When *this* happens (click, keypress), run *that* function." |

If a line looks unfamiliar, it's almost always one of the above.

---

## 2. Tech stack (and what it deliberately avoids)

| Concern | Choice | Why |
|---|---|---|
| 3D graphics | **Three.js 0.160**, loaded from a CDN via an **import map** | No build step. |
| Language | Plain **ES modules** in the browser | Runs as-is. |
| Microphone | **MediaRecorder** + `getUserMedia` (built into browsers) | No library. |
| Ambient sound | **Web Audio API** (sound generated in code) | No audio files to ship. |
| Talking to a server | **`fetch`** (the browser's HTTP client) | Backend-agnostic. |
| Framework | **None** (no React/Vue/bundler) | Keep it tiny and readable. |

> **CDN** = "Content Delivery Network," a public web address that hosts a
> library. **Import map** = a small table in the HTML that says "when JS asks for
> `three`, fetch it from this URL." So the browser downloads Three.js itself —
> the viewer needs internet the **first time** (then it's cached).

**Everything is procedural:** all 3D models and all sounds are built from code
at runtime. There are **no binary assets** — no `.glb` models, no `.mp3` files.

---

## 3. Project layout

```
OpenDoor/
├── index.html            The page: structure (HTML), styling (CSS), panels
├── config.json           Optional server defaults (see §10)
├── .nojekyll             Tells GitHub Pages to serve files as-is
├── docs/                 These guides
└── src/
    ├── app.js            The "brain": starts everything, the loop, all buttons
    ├── world.js          Builds the 3D scene + animates it each frame
    ├── student.js        The character (body, avatars, walking, reactions)
    ├── decider/
    │   └── index.js      The SWAPPABLE decision layer (fake + real backends)
    └── audio/
        ├── recorder.js   Captures microphone audio → a Blob (a chunk of bytes)
        └── ambient.js    City/beach sounds, generated in code
```

**How the pieces talk (big picture):**

```
you hold mic ─► recorder.js ─┐
                             ├─(mixed together)─► audio Blob ─► decider.decide(blob) ─► "OPEN"/"NO"
ambient.js (if on) ──────────┘                                        │
                                                                      ▼
                                              app.js tells student.js + the gate what to do
```

---

## 4. Running it on your machine

The microphone only works on **`localhost` or HTTPS** (a browser security rule).
So you can't just double-click `index.html` (that opens it as a `file://` and
the mic stays blocked). Instead, serve the folder with any tiny web server:

```bash
cd OpenDoor
python3 -m http.server 8080      # Python is on most machines; or: npx serve
# open http://localhost:8080 in your browser
```

**Controls:** hold the **mic button** (or **Space**) to talk · **arrows / WASD**
to walk · **gear** (top-right) = settings · **list icon** (top-left) = the log of
past recordings and decisions.

---

## 5. `app.js` — the brain

Think of `app.js` as `main()`. It:

1. **Starts the world:** calls `createWorld(container)` which returns an object
   `{ scene, camera, renderer, controls, gate, update, groundHeightAt }`. (In JS,
   returning several things at once means returning one object with those keys.)
2. **Creates the first character** and shows a greeting wave.
3. **Runs the render loop** (see §6.5) — the heartbeat that redraws the screen
   ~60×/second.
4. **Wires every button and panel** using event listeners ("on click, do X").
5. **Owns the decision flow** (see §9) — what happens from "mic released" to
   "character reacts."

A few important variables live at the top: `student` (the current avatar),
`decider`, `recorder`, `ambient`, and flags like `busy` (a decision is in
progress) and `recording` (the mic is live). Flags like these are a simple way
to stop two things from happening at once.

---

## 6. `world.js` — the 3D scene (a gentle Three.js intro)

This is the biggest file. Don't be intimidated — it's mostly "make a shape, give
it a color, put it at a position." Here are the ideas you need.

### 6.1 The five nouns of Three.js

- **Scene** — the stage. You add everything to it.
- **Camera** — your eye. Ours is at position `(3.5, 3.4, 15.5)` looking at a
  point near the gate. A **perspective** camera makes far things look smaller,
  like a real lens.
- **Renderer** — the thing that actually draws the scene (from the camera's
  viewpoint) onto the page, using the GPU.
- **Mesh** — one visible object = a **geometry** (its shape) + a **material**
  (its surface look). Example: a box shape + a blue material = a blue box.
- **Light** — with realistic materials, no light means you see **black**. We add
  a soft fill light + a "sun" that also casts shadows.

> **Coordinates:** positions are `(x, y, z)`. **x** = left/right, **y** =
> up/down, **z** = toward/away from the camera. In this scene, **+z is toward you
> / the street**, the gate is around `z = 0`, and the campus interior is at
> **negative z** (deeper away from the camera).

### 6.2 Geometry + material = mesh (the pattern you'll see 100×)

```js
const box = new THREE.Mesh(
  new THREE.BoxGeometry(2, 1, 3),                        // shape: 2 wide, 1 tall, 3 deep
  new THREE.MeshStandardMaterial({ color: '#2f74bf' })   // look: a blue, light-reactive surface
);
box.position.set(0, 0.5, 4);   // place it
scene.add(box);                // show it
```

`new THREE.X(...)` means "create a new X" (same as `new` in Java/C#). That's the
whole vocabulary for most of the scene: pillars, walls, the road, cars, etc.

### 6.3 Groups = move many things together

A **`THREE.Group`** is an empty container. Add child meshes to it, then moving or
rotating the group moves all children as one. We use groups for anything with
parts: the gate's two leaves, each car, the airplane, and the character's body
(so rotating the "arm" group swings the whole arm).

### 6.4 Textures drawn in code (`CanvasTexture`)

Instead of image files, we **draw** patterns with the 2D canvas API and paint
them onto meshes — the floor tiles, the stone walls, the signboard text, the
Moroccan flag, and the red/white curb stripes. The helper is
`canvasTexture(width, height, drawFunction, [repeatX, repeatY])`.

### 6.5 The render loop (the heartbeat)

```js
function animate() {
  requestAnimationFrame(animate);          // "call me again next frame"
  const dt = clock.getDelta();             // seconds since last frame
  world.update(dt, t);                     // move animated things
  student.update(dt);                      // advance the character
  renderer.render(scene, camera);          // draw it
}
```

`requestAnimationFrame` asks the browser to run `animate` again before the next
screen repaint (~60 times/second). **`dt`** ("delta time") is how many seconds
passed since the last frame; multiplying movement by `dt` makes motion run at the
same speed regardless of frame rate. This loop is why anything moves at all.

### 6.6 What `world.js` builds (in file order)

Ground/plaza → road (asphalt, white centre line, **crosswalk**, Moroccan
red/white **curbs**, pavement across the street) → the **gate** (blue pillars,
canopy with Arabic/French/Tifinagh text, two opening leaves) → **walls** around
the whole campus (front + left/right + back) → **campus interior** (hall,
classrooms, trees) → **city** across the street, **mountains** (left), **beach**
(right: sand, sea, sun, palms, umbrellas) → animated **cars**, **airplane**, and
the waving **flag**.

### 6.7 `update(dt, t)` — the per-frame animation

`createWorld` returns an `update` function that `app.js` calls every frame. It
opens/closes the gate smoothly, drives the cars along their lanes (wrapping so
they never end up on the beach), flies the plane back and forth, and waves the
flag. **To add a new moving object:** build it, keep a reference to it, and nudge
its position inside `update()`.

> `groundHeightAt(x, z)` returns the floor height at a spot. It's flat today
> (`return 0`), but everything calls it — so adding hills later is a *one
> function* change.

---

## 7. `student.js` — the character

The character is built from simple shapes inside nested **groups** (torso →
head; shoulder group → arm; hip group → leg). Walking is done by swinging those
groups with a **sine wave** (a smooth back-and-forth), which is the cheapest way
to fake a walk cycle.

- **Variants:** `girl`, `boy` (the **male student**, shown as "Student"),
  `prof`, `admin`, `guard`. A `PALETTE` holds each one's colors.
- **States** (`this.state`): `idle`, `walk`, `greeting`, `frustrated`,
  `phoning`, `keys`. The `update(dt)` method is a **state machine** — it does
  different things depending on the current state.
- **Key methods:** `walkTo(x, z, onArrive)` (walk somewhere, then run a
  *callback* when arrived), `greet()`, `enter()`, and the rejection reactions
  `denied()` / `deniedPhone()` / `deniedKeys()`.

> **Callback reminder:** `walkTo(0, 2, () => gate.open())` means "walk to (0,2),
> and *when you get there*, open the gate." The `() => ...` is a function passed
> as an argument, run later.

---

## 8. `decider/` — the swappable AI layer (the important bit)

The whole point of "keep the AI modular" lives here. The 3D world only ever does
**one** thing to make a decision:

```js
const decision = await decider.decide(audioBlob);
// decision looks like: { action: 'OPEN' | 'NO', confidence?: number, raw?: any }
```

Two interchangeable implementations ship:

- **`MockDoorDecider(mode)`** — ignores the audio and returns a fake answer
  (`random`, always `open`, or always `no`). Perfect while building the 3D scene
  with no server running.
- **`HttpDoorDecider(url)`** — sends the audio to your real server as an HTTP
  **`POST`** (`multipart/form-data`, file field named `audio`) and reads back
  JSON.

`createDecider(mode, url)` picks the right one from the current settings.
`testConnection(url)` powers the **Test connection** button.

The server's reply is read by `normalizeAction`, which is intentionally
forgiving — **all** of these are treated as "open":

```
{"action":"OPEN"}   {"open":true}   {"decision":"yes"}   {"result":"1"}   "OPEN"
```

**To plug in your own AI:** the easy way is to make your server return one of
those shapes and choose *Server* mode. The clean way is to write a new class
with a `decide(blob)` method and return it from `createDecider` — and *nothing
else in the app changes*. That's the modular design paying off.

---

## 9. The decision flow, step by step (`runDecision` in `app.js`)

1. If a decision is already running (`busy`), ignore.
2. Reset the character and **close the gate**. (If a boy/girl was turned away and
   is still outside, we leave them where they stand so a retry doesn't teleport
   them.)
3. Show status **ANALYZING** and immediately **start walking toward the gate** —
   so when a slow answer arrives, the character is already there and OPEN feels
   instant.
4. Save a snapshot to the **log** (the recorded audio + which avatar/mode).
5. `await decider.decide(blob)` — wait for the answer.
6. React:
   - **OPEN** → walk up, open gate, enter. Status: GRANTED → ON CAMPUS.
   - **NO + professor** → angry → phone call → a **guard** comes out and opens
     the gate → professor enters.
   - **NO + admin** → disappointed → unlocks with her own keys → enters.
   - **NO + student** → frustration, stays outside.
7. Record the final result in the log.

**Recording:** holding the mic calls `recorder.start(...)`, passing a little
function that mixes the ambient sound into the microphone stream; releasing calls
`recorder.stop()` which returns the audio **Blob**, then `runDecision(blob)`.
The **Simulate** button calls `runDecision(null)` (works in mock mode only).

---

## 10. Settings & `config.json`

The **gear** panel controls the avatar, decider mode, server host/port/path
(with Test/Save), which bottom buttons are enabled, and ambient sound on/off +
volume.

At startup, `app.js` fetches **`config.json`**. If present, it pre-fills and
applies those server defaults — the tidy way to ship a build already pointed at
your AI:

```json
{ "mode": "random|open|no|server",
  "serverIp": "127.0.0.1", "serverPort": "8000", "serverPath": "/decide" }
```

Delete the file to fall back to the built-in default (Mock · Random).

---

## 11. `audio/ambient.js` — sound made from math

There are no sound files. The **Web Audio API** lets you build audio by
connecting little "nodes" (oscillators, noise, filters, volume) like a modular
synth. We keep two very quiet background layers (a low sea rumble + a low engine
rumble, low-pass filtered so they don't **hiss**) and **schedule events** on top:
car whooshes (a filter sweep that rises then falls — that's what makes your ear
hear "a car passing"), occasional **horns**, and a **plane flyby** (a low drone
whose pitch drops slightly, like real Doppler).

`start/stop` fade it in/out, `setVolume` scales it, and `setMuted` silences it
temporarily (used while the log panel is open). `recordingMix(micStream)` blends
the ambience **into the recording** so the AI hears realistic background noise;
with sound off, that blend is silent and the recording is just your voice.

---

## 12. Honest limitations

- **Sounds are synthesized** — a stylized impression, not real recordings.
- Browsers can't record **mp3**; capture is **webm/opus**. Convert in the
  recorder or on your server if your model needs mp3/wav.
- The avatars and scenery are **simple shapes** on purpose (fast, no assets).
- No bundler/minifier — great for a demo; add one if the project grows.

---

## 13. Common "how do I…?" recipes

- **Add an avatar:** add a color set + a builder in `student.js`, a tile in
  `index.html`, and entries in `VARIANT_LABELS` / `VARIANT_EMOJI` in `app.js`.
- **Use a real AI:** see §8 — return a supported JSON shape, or add a decider
  class.
- **Add terrain:** implement `groundHeightAt(x, z)` in `world.js`.
- **Add moving scenery:** build it in `createWorld`, keep a reference, animate it
  in `update()`.

Ready to put it online? See **DEPLOY_GITHUB_PAGES.md**.
