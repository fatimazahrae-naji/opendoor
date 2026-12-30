// ambient.js — background "atmosphere" for the scene, in THREE layers you can
// mix freely from Settings:
//   • City  — fully SYNTHESIZED (no files): a quiet sea/engine bed with
//              scheduled events (cars passing, a horn, chatter, a siren, a plane).
//   • People — an audio FILE you provide at assets/people.mp3 (looped).
//   • Souk   — an audio FILE you provide at assets/souk.mp3 (looped).
// Any combination can be on at once. Everything is mixed into the mic recording
// too (see recordingMix), so the AI "hears" the same background you do.
//
// Audio graph:
//   procedural nodes ─▶ proc (City on/off) ─┐
//   people.mp3 ───────▶ ───────────────────┼─▶ out (volume + mute) ─▶ speakers
//   souk.mp3  ───────▶ ───────────────────┘                        └▶ recording
// Splitting `proc` from `out` is what lets People play while City is off.

function noiseBuffer(ctx, seconds, brown) {
  const len = ctx.sampleRate * seconds;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; } else d[i] = w;
  }
  return buf;
}

export class Ambient {
  constructor() {
    this.ctx = null;
    this.out = null;           // master volume/mute → destination + recording
    this.proc = null;          // procedural "City" layer → out (faded on/off)
    this.cityOn = false;       // is the synthesized City layer enabled?
    this.muted = false;        // temporarily silenced (e.g. while the log is open)
    this.volume = 0.5;
    this.tracks = {};          // name -> { el, src } for file layers (People/Souk)
    this._rec = null;
    this._timers = [];
  }

  _ensure() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = this.ctx = new AC();

    // master: carries overall volume + mute; everything connects here.
    this.out = ctx.createGain();
    this.out.gain.value = 0;                    // raised to volume once something is on
    this.out.connect(ctx.destination);

    // City layer: all synthesized nodes connect here; faded 0↔1 by cityOn.
    this.proc = ctx.createGain();
    this.proc.gain.value = 0;
    this.proc.connect(this.out);

    this.white = noiseBuffer(ctx, 2, false);
    this.brown = noiseBuffer(ctx, 2, true);

    // --- very quiet continuous beds (kept low so they don't read as "shhh") ---
    // distant sea: low rumble, not hiss
    const sea = ctx.createBufferSource(); sea.buffer = this.white; sea.loop = true;
    const seaBP = ctx.createBiquadFilter(); seaBP.type = 'lowpass'; seaBP.frequency.value = 300;
    const seaG = ctx.createGain(); seaG.gain.value = 0.035;
    sea.connect(seaBP); seaBP.connect(seaG); seaG.connect(this.proc); sea.start();
    const wave = ctx.createOscillator(); wave.frequency.value = 0.12;
    const waveA = ctx.createGain(); waveA.gain.value = 0.02;
    wave.connect(waveA); waveA.connect(seaG.gain); wave.start();

    // the mechanical idling-engine bed: brown noise, low-passed, PULSED at a
    // low "firing" rate so it reads as a motor (brm-brm), not a flat rumble.
    const eng = ctx.createBufferSource(); eng.buffer = this.brown; eng.loop = true;
    const engLP = ctx.createBiquadFilter(); engLP.type = 'lowpass'; engLP.frequency.value = 160;
    const engG = ctx.createGain(); engG.gain.value = 0.045;
    eng.connect(engLP); engLP.connect(engG); engG.connect(this.proc); eng.start();
    const rev = ctx.createOscillator(); rev.type = 'sawtooth'; rev.frequency.value = 6;   // ~6 firings/sec
    const revA = ctx.createGain(); revA.gain.value = 0.03;
    rev.connect(revA); revA.connect(engG.gain); rev.start();
  }

  // --- one-shot events (short-lived nodes that disconnect when done) ---
  // a vehicle driving past: a tonal ENGINE (saw + a "firing" tremolo + a slight
  // Doppler pitch drop) with only a little tire hiss — so it sounds like a motor,
  // not wind. kind: 'car' | 'bike' | 'truck'.
  _vehiclePass(kind = 'car') {
    const ctx = this.ctx, t = ctx.currentTime;
    const spec = {
      car:   { dur: 1.8, base: 95,  fire: 13, lp: 430, peak: 0.4,  tire: 0.08 },
      bike:  { dur: 1.3, base: 180, fire: 26, lp: 950, peak: 0.34, tire: 0.05 },
      truck: { dur: 2.3, base: 56,  fire: 8,  lp: 300, peak: 0.46, tire: 0.10 },
    }[kind] || { dur: 1.8, base: 95, fire: 13, lp: 430, peak: 0.4, tire: 0.08 };
    const dur = spec.dur + Math.random() * 0.5;

    // approach → recede envelope (shared by engine + tires)
    const env = ctx.createGain(); env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(spec.peak, t + dur * 0.5);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    env.connect(this.proc);

    // engine: sawtooth through a lowpass, amplitude pulsed by a "firing" LFO
    const osc = ctx.createOscillator(); osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(spec.base * 1.07, t);
    osc.frequency.linearRampToValueAtTime(spec.base * 0.9, t + dur);     // Doppler drop
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = spec.lp;
    // deep firing pulse: the gain dips to ~0 between firings, so you hear
    // distinct combustion pulses (brm-brm) instead of a continuous "vnnn".
    const eng = ctx.createGain(); eng.gain.value = 0.35;
    const fire = ctx.createOscillator(); fire.type = 'sawtooth'; fire.frequency.value = spec.fire;
    const fireAmp = ctx.createGain(); fireAmp.gain.value = 0.55;         // deep tremolo
    fire.connect(fireAmp); fireAmp.connect(eng.gain);
    osc.connect(lp); lp.connect(eng); eng.connect(env);
    osc.start(t); osc.stop(t + dur + 0.05); fire.start(t); fire.stop(t + dur + 0.05);

    // just a touch of tire hiss for texture (much quieter than before)
    const tire = ctx.createBufferSource(); tire.buffer = this.white; tire.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.0;
    bp.frequency.setValueAtTime(500, t);
    bp.frequency.linearRampToValueAtTime(1000, t + dur * 0.5);
    bp.frequency.linearRampToValueAtTime(600, t + dur);
    const tireG = ctx.createGain(); tireG.gain.value = spec.tire;
    tire.connect(bp); bp.connect(tireG); tireG.connect(env);
    tire.start(t); tire.stop(t + dur + 0.05);

    tire.onended = () => {
      try { env.disconnect(); lp.disconnect(); eng.disconnect(); fireAmp.disconnect(); bp.disconnect(); tireG.disconnect(); } catch { /* gone */ }
    };
  }

  // distant chatter: a short "phrase" of voiced, vowel-like syllables with a
  // talking cadence. NOT real words — an unintelligible background murmur that
  // reads as people speaking nearby. Random pitch ≈ different speakers.
  _chatter() {
    const ctx = this.ctx, t = ctx.currentTime;
    const voice = 90 + Math.random() * 80;              // base pitch (low≈male, high≈female)
    const nSyl = 3 + Math.floor(Math.random() * 4);     // a short mumbled "sentence"
    const out = ctx.createGain(); out.gain.value = 0.2;
    const soft = ctx.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 2000;  // mumbly, not bright
    out.connect(soft); soft.connect(this.proc);
    let tt = t;
    for (let i = 0; i < nSyl; i++) {
      const dur = 0.13 + Math.random() * 0.14;
      const src = ctx.createOscillator(); src.type = Math.random() < 0.5 ? 'sawtooth' : 'triangle';
      const f = voice * (0.8 + Math.random() * 0.5);
      // bigger pitch glide per syllable → that expressive "bla-bla-bla" cadence
      src.frequency.setValueAtTime(f * (0.85 + Math.random() * 0.3), tt);
      src.frequency.linearRampToValueAtTime(f * (0.8 + Math.random() * 0.45), tt + dur);
      // two formants → a vowel-ish, speech-like timbre
      const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 500 + Math.random() * 300; f1.Q.value = 6;
      const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1200 + Math.random() * 900; f2.Q.value = 8;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, tt);
      g.gain.exponentialRampToValueAtTime(1, tt + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, tt + dur);
      src.connect(f1); f1.connect(g); src.connect(f2); f2.connect(g); g.connect(out);
      src.start(tt); src.stop(tt + dur + 0.02);
      src.onended = () => { try { f1.disconnect(); f2.disconnect(); g.disconnect(); } catch { /* gone */ } };
      tt += dur + 0.04 + Math.random() * 0.06;          // gap between syllables
    }
    setTimeout(() => { try { out.disconnect(); soft.disconnect(); } catch { /* gone */ } }, (tt - t + 0.4) * 1000);
  }

  _horn() {
    const ctx = this.ctx, t = ctx.currentTime, dur = 0.3 + Math.random() * 0.4;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.2, t + 0.05);
    g.gain.setValueAtTime(0.2, t + dur - 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.proc);
    for (const f of [370, 440]) {                 // two detuned tones → car-horn timbre
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.value = f * (0.99 + Math.random() * 0.02);
      o.connect(g); o.start(t); o.stop(t + dur + 0.02);
      o.onended = () => { try { o.disconnect(); } catch { /* gone */ } };
    }
    setTimeout(() => { try { g.disconnect(); } catch { /* gone */ } }, (dur + 0.15) * 1000);
  }

  // an emergency vehicle passing in the distance. kind: 'wail' (ambulance,
  // smooth up/down) or 'twotone' (police hi-lo). Swells in and out as it passes.
  _siren(kind = 'wail') {
    const ctx = this.ctx, t = ctx.currentTime, dur = 9 + Math.random() * 4;   // lingers as it passes
    const env = ctx.createGain(); env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.3, t + dur * 0.5);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    env.connect(this.proc);

    const osc = ctx.createOscillator(); osc.type = 'sawtooth';
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1200; bp.Q.value = 2;
    const tone = ctx.createGain(); tone.gain.value = 0.5;
    osc.connect(bp); bp.connect(tone); tone.connect(env);
    osc.start(t); osc.stop(t + dur + 0.05);

    const f = osc.frequency; let tt = t;
    if (kind === 'twotone') {                       // police hi-lo
      const hi = 780, lo = 620, step = 0.5; f.setValueAtTime(hi, tt);
      while (tt < t + dur) { tt += step; f.setValueAtTime(lo, tt); tt += step; f.setValueAtTime(hi, tt); }
    } else {                                        // ambulance wail
      const base = 600, top = 980, half = 0.55; f.setValueAtTime(base, tt);
      while (tt < t + dur) { f.linearRampToValueAtTime(top, tt + half); tt += half; f.linearRampToValueAtTime(base, tt + half); tt += half; }
    }
    osc.detune.setValueAtTime(40, t);               // slight Doppler as it passes
    osc.detune.linearRampToValueAtTime(-60, t + dur);
    osc.onended = () => { try { env.disconnect(); bp.disconnect(); tone.disconnect(); } catch { /* gone */ } };
  }

  _planeBy() {
    const ctx = this.ctx, t = ctx.currentTime, dur = 6 + Math.random() * 2.5;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + dur * 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.proc);
    // jet hiss (kept subtle — the low engine carries the plane)
    const hiss = ctx.createBufferSource(); hiss.buffer = this.white; hiss.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 800; hp.Q.value = 0.5;
    const hissG = ctx.createGain(); hissG.gain.value = 0.35;
    hiss.connect(hp); hp.connect(hissG); hissG.connect(g); hiss.start(t); hiss.stop(t + dur + 0.1);
    // low engine with a slight Doppler drop
    const osc = ctx.createOscillator(); osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(72, t); osc.frequency.linearRampToValueAtTime(52, t + dur);
    const olp = ctx.createBiquadFilter(); olp.type = 'lowpass'; olp.frequency.value = 210;
    osc.connect(olp); olp.connect(g); osc.start(t); osc.stop(t + dur + 0.1);
    hiss.onended = () => { try { g.disconnect(); hp.disconnect(); hissG.disconnect(); olp.disconnect(); } catch { /* gone */ } };
  }

  _schedule(fn, min, max) {
    const tick = () => {
      if (!this.cityOn) return;
      fn();
      this._timers.push(setTimeout(tick, (min + Math.random() * (max - min)) * 1000));
    };
    this._timers.push(setTimeout(tick, (min + Math.random() * (max - min)) * 1000));
  }
  _startEvents() {
    this._stopEvents();
    this._schedule(() => this._vehiclePass('car'), 1.2, 2.8);                          // cars passing often
    this._schedule(() => this._vehiclePass('car'), 2.0, 4.0);                          // a second lane
    this._schedule(() => this._vehiclePass(Math.random() < 0.4 ? 'bike' : 'car'), 3, 6);  // bikes/cars
    this._schedule(() => this._vehiclePass('truck'), 10, 18);                          // occasional truck
    this._schedule(() => this._chatter(), 2.5, 6);         // people talking nearby
    this._schedule(() => this._chatter(), 3.5, 8);         // a second voice, overlapping
    this._schedule(() => this._horn(), 7, 16);
    this._schedule(() => this._siren(Math.random() < 0.5 ? 'wail' : 'twotone'), 24, 55);  // rare ambulance/police
    this._schedule(() => this._planeBy(), 16, 30);
  }
  _stopEvents() { this._timers.forEach(clearTimeout); this._timers = []; }

  // smooth-fade a gain param to a target
  _ramp(param, to, s = 0.4) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    param.cancelScheduledValues(t); param.setValueAtTime(param.value, t); param.linearRampToValueAtTime(to, t + s);
  }
  // out = volume unless muted; raised to volume whenever anything may be playing.
  _applyGain() { if (this.out) this._ramp(this.out.gain, this.muted ? 0 : this.volume); }

  // --- City layer (synthesized) ---
  startCity() {
    this._ensure();
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.cityOn = true;
    this._startEvents();
    this._ramp(this.proc.gain, 1);
    this._applyGain();
  }
  stopCity() {
    this.cityOn = false;
    if (this.proc) this._ramp(this.proc.gain, 0);
    this._stopEvents();
  }

  // --- File layers (People/Souk) ---
  // Enable/disable a looped audio file layer. Returns a Promise that rejects if
  // the file is missing/can't play, so the UI can un-check the toggle and warn.
  enableTrack(name, url, on) {
    if (on) {
      this._ensure();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      let tr = this.tracks[name];
      if (!tr) {
        const el = new Audio(url);
        el.loop = true; el.preload = 'auto';
        // files live under ./assets (same origin) so no CORS needed.
        const src = this.ctx.createMediaElementSource(el);
        src.connect(this.out);
        tr = this.tracks[name] = { el, src };
      }
      this._applyGain();
      return Promise.resolve(tr.el.play());
    }
    const tr = this.tracks[name];
    if (tr) { try { tr.el.pause(); } catch { /* gone */ } }
    return Promise.resolve();
  }

  setVolume(v) { this.volume = Math.max(0, Math.min(1, v)); this._applyGain(); }
  // temporarily silence everything without changing on/off state (e.g. log open)
  setMuted(m) { this.muted = m; this._applyGain(); }

  // single mixed stream = microphone + all current ambient layers, so the
  // recording the AI receives includes the background noise.
  recordingMix(micStream) {
    this._ensure();
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const mixDest = this.ctx.createMediaStreamDestination();
    const micSrc = this.ctx.createMediaStreamSource(micStream);
    micSrc.connect(mixDest);
    this.out.connect(mixDest);
    this._rec = { mixDest, micSrc };
    return mixDest.stream;
  }
  endRecordingMix() {
    if (!this._rec) return;
    try { this._rec.micSrc.disconnect(); } catch { /* gone */ }
    try { this.out.disconnect(this._rec.mixDest); } catch { /* gone */ }
    this._rec = null;
  }
}
