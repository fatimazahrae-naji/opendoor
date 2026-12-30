// decider/index.js — the MODULAR communication layer.
// The AI is out of scope; everything here is swappable. The 3D world only ever
// calls `decider.decide(audioBlob)` and reads back { action: 'OPEN' | 'NO' }.
//
//   interface DoorDecider {
//     decide(audio: Blob | null): Promise<DoorDecision>
//   }
//   type DoorDecision = { action: 'OPEN' | 'NO', confidence?: number, raw?: any }
//
// Add new backends by implementing decide() and returning that shape.

/** Mock backend — ignores audio, returns a scripted/random decision. */
export class MockDoorDecider {
  /** @param {'random'|'open'|'no'} mode */
  constructor(mode = 'random') { this.mode = mode; }

  async decide(/* audio */) {
    await new Promise((r) => setTimeout(r, 650)); // simulate "thinking"
    let action;
    if (this.mode === 'open') action = 'OPEN';
    else if (this.mode === 'no') action = 'NO';
    else action = Math.random() < 0.6 ? 'OPEN' : 'NO';
    const raw = { mock: true, mode: this.mode, action };
    return {
      action, confidence: this.mode === 'random' ? 0.5 : 1, raw,
      request: { mode: 'mock', note: 'No network — decided locally, audio ignored.' },
      response: { body: raw },
    };
  }
}

/** HTTP backend — posts the audio to your local/remote AI server. */
export class HttpDoorDecider {
  /**
   * @param {string} url  endpoint that accepts multipart audio and returns a decision
   * @param {object} [opts]
   * @param {string} [opts.field='audio']   form field name for the file
   * @param {object} [opts.headers]         extra headers (e.g. auth)
   */
  constructor(url, opts = {}) {
    this.url = url;
    this.field = opts.field || 'audio';
    this.headers = opts.headers || {};
  }

  async decide(audio) {
    if (!audio) throw new Error('HttpDoorDecider needs recorded audio (no blob provided).');
    const ext = (audio.type.includes('ogg') ? 'ogg' : audio.type.includes('mp4') ? 'm4a' : 'webm');
    const filename = `command.${ext}`;
    const form = new FormData();
    form.append(this.field, audio, filename);

    // what we sent — surfaced so the log can show request details
    const request = {
      url: this.url, method: 'POST', field: this.field, filename,
      mime: audio.type || 'audio/webm', size: audio.size, headers: this.headers,
    };

    const res = await fetch(this.url, { method: 'POST', body: form, headers: this.headers });
    const text = await res.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }   // JSON or raw text
    if (!res.ok) {
      const err = new Error(`Server error ${res.status}`);
      err.detail = { request, response: { status: res.status, ok: false, body: data } };
      throw err;
    }
    return {
      action: normalizeAction(data), confidence: data && data.confidence, raw: data,
      request, response: { status: res.status, ok: true, body: data },
    };
  }
}

// Accepts many server response shapes: {action}, {open:true}, {decision},
// {result:"yes"}, plain "OPEN", etc. Everything maps to 'OPEN' | 'NO'.
function normalizeAction(data) {
  if (typeof data === 'string') return /open|yes|true|1/i.test(data) ? 'OPEN' : 'NO';
  const v = data.action ?? data.decision ?? data.result ?? data.open ?? data.label;
  if (v === true) return 'OPEN';
  if (v === false) return 'NO';
  return /open|yes|true|1/i.test(String(v)) ? 'OPEN' : 'NO';
}

/**
 * Built-in backend — the real model runs in the browser (onnxruntime-web).
 * The heavy ONNX code + 6 MB model load lazily on first use, so choosing Mock
 * or Server never downloads them.
 */
export class BuiltinDoorDecider {
  async decide(audio) {
    if (!this._impl) {
      const mod = await import('./onnx.js');
      this._impl = new mod.OnnxDoorDecider();
    }
    return this._impl.decide(audio);
  }
}

/** Factory used by the UI to build a decider from the current settings. */
export function createDecider(mode, serverUrl) {
  if (mode === 'builtin') return new BuiltinDoorDecider();
  if (mode === 'server') return new HttpDoorDecider(serverUrl || 'http://localhost:8000/decide');
  return new MockDoorDecider(mode); // 'random' | 'open' | 'no'
}

/**
 * Probe a server endpoint: POST a tiny dummy audio blob and report what happens.
 * Exercises the real request path (same as decide) so CORS/method/shape issues show up.
 * @returns {Promise<{ok: boolean, message: string}>}
 */
export async function testConnection(url) {
  if (!url) return { ok: false, message: 'No URL' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const form = new FormData();
    form.append('audio', new Blob([new Uint8Array([0])], { type: 'audio/webm' }), 'ping.webm');
    const res = await fetch(url, { method: 'POST', body: form, signal: ctrl.signal });
    clearTimeout(timer);
    let detail = '';
    try { const j = await res.clone().json(); detail = ' · ' + JSON.stringify(j).slice(0, 50); } catch { /* not JSON */ }
    return { ok: res.ok, message: `Reachable — HTTP ${res.status}${detail}` };
  } catch (e) {
    clearTimeout(timer);
    const why = e.name === 'AbortError' ? 'timeout (8s)' : (e.message || 'network error / CORS');
    return { ok: false, message: 'Unreachable: ' + why };
  }
}
