// onnx.js — the BUILT-IN decider: the real AI model runs fully in the browser.
//
// No server, no network: we load onnxruntime-web from a CDN, fetch the 6 MB
// door_model.onnx (preprocessing baked in), decode the recorded clip to 16 kHz
// mono, run it, and map the result to OPEN / NO. Audio never leaves the device.
//
// The model outputs 3 probabilities [other, open, close]. Decision (identical to
// the Python server): pick the stronger command (open/close); accept it only if
// its probability clears the threshold, otherwise "other". open -> OPEN, else NO.

const ORT_VERSION = '1.19.2';
const CDN = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;

let _ortPromise = null;
function loadOrt() {
  if (!_ortPromise) {
    _ortPromise = import(/* @vite-ignore */ `${CDN}ort.min.mjs`).then((mod) => {
      const ort = mod.default ?? mod;
      ort.env.wasm.wasmPaths = CDN;   // fetch the .wasm binaries from the same CDN
      ort.env.wasm.numThreads = 1;    // GitHub Pages isn't cross-origin isolated → single thread
      return ort;
    });
  }
  return _ortPromise;
}

// Decode any recorded blob (webm/opus/ogg/wav) to a Float32Array of mono 16 kHz
// samples — done entirely by the browser's Web Audio engine (no ffmpeg needed).
async function decodeTo16kMono(blob) {
  const SR = 16000, MAX = SR * 10, MIN = SR / 2;   // clamp 10 s, pad up to 0.5 s
  const bytes = await blob.arrayBuffer();
  const AC = window.AudioContext || window.webkitAudioContext;
  const tmp = new AC();
  let decoded;
  try { decoded = await tmp.decodeAudioData(bytes.slice(0)); }
  finally { try { tmp.close(); } catch { /* ignore */ } }

  // render through an OfflineAudioContext at 16 kHz mono → resample + downmix
  const length = Math.max(1, Math.ceil(decoded.duration * SR));
  const off = new OfflineAudioContext(1, length, SR);
  const src = off.createBufferSource(); src.buffer = decoded; src.connect(off.destination); src.start();
  const rendered = await off.startRendering();

  let pcm = rendered.getChannelData(0);
  if (pcm.length > MAX) pcm = pcm.slice(0, MAX);
  if (pcm.length < MIN) { const p = new Float32Array(MIN); p.set(pcm); pcm = p; }
  return pcm instanceof Float32Array ? pcm : Float32Array.from(pcm);
}

export class OnnxDoorDecider {
  constructor(modelUrl = './assets/door_model.onnx', cfgUrl = './assets/model.json') {
    this.modelUrl = modelUrl;
    this.cfgUrl = cfgUrl;
    this.labels = ['other', 'open', 'close'];
    this.threshold = 0.46;
  }

  async _ready() {
    if (!this._session) {
      const ort = await loadOrt();
      this._ort = ort;
      try {
        const c = await fetch(this.cfgUrl).then((r) => r.json());
        if (Array.isArray(c.labels)) this.labels = c.labels;
        if (typeof c.threshold === 'number') this.threshold = c.threshold;
      } catch { /* keep defaults */ }
      this._session = await ort.InferenceSession.create(this.modelUrl, { executionProviders: ['wasm'] });
    }
    return this._session;
  }

  async decide(audio) {
    if (!audio) throw new Error('Built-in model needs recorded audio (hold the mic / Space and speak).');
    const t0 = performance.now();
    const pcm = await decodeTo16kMono(audio);
    const decodeMs = Math.round(performance.now() - t0);

    const session = await this._ready();
    const t1 = performance.now();
    const input = new this._ort.Tensor('float32', pcm, [1, pcm.length]);
    const out = await session.run({ waveform: input });
    const probs = Array.from(out.probs.data);          // [other, open, close]
    const inferMs = Math.round(performance.now() - t1);

    const cmd = probs[1] >= probs[2] ? 1 : 2;           // stronger of open/close
    const labelId = probs[cmd] >= this.threshold ? cmd : 0;
    const action = labelId === 1 ? 'OPEN' : 'NO';
    const probabilities = {};
    this.labels.forEach((n, i) => { probabilities[n] = Math.round(probs[i] * 1e4) / 1e4; });

    return {
      action,
      confidence: probs[cmd],
      raw: { label: this.labels[labelId], probabilities, threshold: this.threshold },
      request: {
        mode: 'builtin', engine: `onnxruntime-web ${ORT_VERSION} (wasm)`,
        note: 'Ran in your browser — audio never left this device.',
        samples: pcm.length, sampleRate: 16000,
        durationSec: Math.round((pcm.length / 16000) * 100) / 100,
      },
      response: {
        label: this.labels[labelId], action, probabilities, threshold: this.threshold,
        decodeMs, inferMs,
      },
    };
  }
}
