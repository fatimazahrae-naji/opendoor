// app.js — bootstrap, render loop, UI wiring, decision flow, keyboard movement.
import * as THREE from 'three';
import { createWorld, toonify } from './world.js';
import { Student } from './student.js';
import { AudioRecorder } from './audio/recorder.js';
import { Ambient } from './audio/ambient.js';
import { createDecider, testConnection } from './decider/index.js';

const world = createWorld(document.getElementById('app'));
toonify(world.scene);   // storybook / cel-shaded look for the scenery
const camHome = world.camera.position.clone();   // initial view, for Reset
const tgtHome = world.controls.target.clone();

// ---------- student (avatar swappable; girl is default) ----------
let student;
function makeStudent(variant) {
  const s = new Student({ variant });
  s.canPassGate = () => world.gate.isOpen;
  toonify(s.group);
  world.scene.add(s.group);
  s.group.position.y = world.groundHeightAt(s.group.position.x, s.group.position.z);
  return s;
}
student = makeStudent('girl');
student.greet();   // wave hello, then turn to the door (first start)

const recorder = new AudioRecorder();
const ambient = new Ambient();
let decider = createDecider('random');
let busy = false;
let recording = false;
let guard = null;   // staff member who comes out to open the gate for the professor

function clearGuard() { if (guard) { guard.dispose(); guard = null; } }
function spawnGuard() {
  const g = new Student({ variant: 'guard' });
  g.canPassGate = () => true;
  g.startPos.set(-1.6, 0, -6);   // starts inside the school
  g.reset();
  g.group.position.y = world.groundHeightAt(-1.6, -6);
  toonify(g.group);
  world.scene.add(g.group);
  return g;
}

// ---------- UI refs ----------
const $ = (id) => document.getElementById(id);
const micBtn = $('mic'), simBtn = $('simulate'), resetBtn = $('reset'), gearBtn = $('gear');
const statusEl = $('status'), statusText = $('statusText'), statusLabel = $('statusLabel');
const settingsEl = $('settings');
const modeSel = $('mode'), serverWrap = $('serverWrap'), builtinWrap = $('builtinWrap');
const serverIp = $('serverIp'), serverPort = $('serverPort'), serverPath = $('serverPath');
const testBtn = $('testBtn'), testResult = $('testResult'), saveBtn = $('saveBtn');
const avatarGrid = $('avatarGrid');
const logBtn = $('logBtn'), logPanel = $('logPanel'), logList = $('logList');
const logEmpty = $('logEmpty'), logClearBtn = $('logClear'), logBadge = $('logBadge');
const logCloseBtn = $('logClose');
const toggleReset = $('toggleReset'), toggleSim = $('toggleSim');

// Gray out (disable) the Reset & Simulate buttons per the settings toggles —
// they stay in place so the bar keeps its layout. Simulate is additionally
// forced off when using the AI server (it has no audio to send).
// modes that need real recorded audio → Simulate (which sends no audio) is off
const NEEDS_AUDIO = (m) => m === 'server' || m === 'builtin';
function applyControlState() {
  resetBtn.disabled = !toggleReset.checked;
  simBtn.disabled = !toggleSim.checked || NEEDS_AUDIO(modeSel.value);
  toggleSim.disabled = NEEDS_AUDIO(modeSel.value);
}
toggleReset.addEventListener('change', applyControlState);
toggleSim.addEventListener('change', applyControlState);

// ---------- ambient sound: three layers mixed into the recording ----------
// City = synthesized. People/Souk = real audio files in ./assets.
const toggleCity = $('toggleCity'), togglePeople = $('togglePeople'), soundVol = $('soundVol');
ambient.setVolume(soundVol.value / 100);
toggleCity.addEventListener('change', () => { toggleCity.checked ? ambient.startCity() : ambient.stopCity(); });
// "People sounds" plays a real Marrakesh souk recording from ./assets.
// If the mp3 is missing, un-check the toggle and warn.
togglePeople.addEventListener('change', () => {
  ambient.enableTrack('people', './assets/souk.mp3', togglePeople.checked).catch(() => {
    togglePeople.checked = false;
    setStatus('Missing ./assets/souk.mp3', 'no', 'SOUND');
  });
});
soundVol.addEventListener('input', () => ambient.setVolume(soundVol.value / 100));

if (!recorder.supported) { micBtn.disabled = true; micBtn.title = 'Mic unavailable — use Simulate'; }

// Access-terminal readout: a LABEL (e.g. ACCESS / INTERCOM) + a STATE word.
// kind drives the LED colour: '' neutral, 'ok' green, 'no' red, 'wait' amber.
function setStatus(state, kind = '', label = 'ACCESS') {
  statusText.textContent = state;
  statusLabel.textContent = label || '';
  statusLabel.style.display = label ? '' : 'none';
  statusEl.className = 'show' + (recording ? ' rec' : '') + (kind ? ' ' + kind : '');
}
function clearStatus() { statusEl.className = ''; }

function serverUrl() {
  const ip = (serverIp.value || '127.0.0.1').trim();
  const port = (serverPort.value || '8000').trim();
  let path = (serverPath.value || '/decide').trim();
  if (!path.startsWith('/')) path = '/' + path;
  return `http://${ip}:${port}${path}`;
}
function rebuildDecider() { decider = createDecider(modeSel.value, serverUrl()); }

// ---------- side panels: settings (right) + log (left), mutually exclusive ----------
const scrim = $('scrim'), settingsCloseBtn = $('settingsClose');
// mute the ambient while the log panel is open (even if sound is on)
function syncAmbientMute() { ambient.setMuted(!logPanel.classList.contains('hidden')); }
function closePanels() {
  settingsEl.classList.add('hidden');
  logPanel.classList.add('hidden');
  scrim.classList.add('hidden');
  syncAmbientMute();
}
// toggle one panel; opening it closes the other and shows the click-away scrim
function togglePanel(which) {
  const el = which === 'log' ? logPanel : settingsEl;
  const other = which === 'log' ? settingsEl : logPanel;
  const willOpen = el.classList.contains('hidden');
  other.classList.add('hidden');
  el.classList.toggle('hidden', !willOpen);
  scrim.classList.toggle('hidden', !willOpen);
  if (which === 'log' && willOpen) renderLog();
  syncAmbientMute();
}
gearBtn.addEventListener('click', () => togglePanel('settings'));
settingsCloseBtn.addEventListener('click', closePanels);
scrim.addEventListener('click', closePanels);
function syncModePanels() {
  serverWrap.style.display = modeSel.value === 'server' ? 'block' : 'none';
  builtinWrap.style.display = modeSel.value === 'builtin' ? 'block' : 'none';
}
modeSel.addEventListener('change', () => {
  syncModePanels();
  rebuildDecider();
  applyControlState();
});
[serverIp, serverPort, serverPath].forEach((el) => el.addEventListener('change', rebuildDecider));

testBtn.addEventListener('click', async () => {
  testResult.className = ''; testResult.textContent = 'Testing ' + serverUrl() + ' …';
  const r = await testConnection(serverUrl());
  testResult.className = r.ok ? 'ok' : 'no';
  testResult.textContent = (r.ok ? '✓ ' : '✕ ') + r.message;
});

saveBtn.addEventListener('click', () => { rebuildDecider(); closePanels(); });

// ---------- request log (recordings sent + decisions received) ----------
const VARIANT_LABELS = { girl: 'Girl', boy: 'Student', prof: 'Professor', admin: 'Admin', guard: 'Guard' };
const MODE_LABELS = {
  builtin: 'Built-in model (in browser)',
  random: 'Mock · Random', open: 'Mock · Always OPEN', no: 'Mock · Always NO', server: 'Server (your AI)',
};
const VARIANT_EMOJI = { girl: '🧕', boy: '👨‍🎓', prof: '👨‍🏫', admin: '👩‍💼', guard: '👮' };
const logEntries = [];   // newest first; each may hold an object URL for playback

const fmtTime = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const fmtSize = (n) => (n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KB');
const asJson = (v) => { try { return JSON.stringify(v, null, 2); } catch { return String(v); } };

// readable "what was sent / what came back" text for a log entry's Details panel
function detailText(e) {
  const d = e.detail || {};
  const out = [];
  out.push('— SENT —');
  if (d.request) out.push(asJson(d.request));
  else if (e.sent) out.push(`${e.mime || 'audio'} · ${e.size != null ? fmtSize(e.size) : '?'} (posted)`);
  else out.push('Nothing sent — decided locally (Mock mode), audio ignored.');
  out.push('');
  out.push('— RECEIVED —');
  if (e.error) out.push('ERROR: ' + e.error);
  if (d.response) out.push(asJson(d.response));
  else if (!e.error) out.push('(no response body)');
  out.push('');
  out.push(`action: ${e.error ? '—' : e.action}` +
    (e.confidence != null ? `   confidence: ${Math.round(e.confidence * 100)}%` : '') +
    (e.ms != null ? `   time: ${e.ms} ms` : ''));
  return out.join('\n');
}

function pushLog(entry) {
  logEntries.unshift(entry);
  logBadge.textContent = String(logEntries.length);
  logBadge.style.display = logEntries.length ? '' : 'none';
  if (!logPanel.classList.contains('hidden')) renderLog();
}

function renderLog() {
  logEmpty.style.display = logEntries.length ? 'none' : '';
  logList.innerHTML = '';
  for (const e of logEntries) {
    const cls = e.error ? 'err' : (e.action === 'OPEN' ? 'ok' : 'no');
    const word = e.error ? 'ERROR' : (e.action === 'OPEN' ? 'GRANTED' : 'DENIED');
    const emoji = VARIANT_EMOJI[e.variant] || '🧑';

    const item = document.createElement('div'); item.className = 'log-item';

    const top = document.createElement('div'); top.className = 'log-top';
    const ava = document.createElement('div'); ava.className = 'log-ava'; ava.textContent = emoji;
    const main = document.createElement('div'); main.className = 'log-main';

    const row = document.createElement('div'); row.className = 'log-row';
    row.innerHTML =
      `<span class="log-dot ${cls}"></span>` +
      `<span class="log-action ${cls}">${word}</span>` +
      `<span class="log-meta">${fmtTime(e.time)}</span>`;
    main.appendChild(row);

    const sub = document.createElement('div'); sub.className = 'log-sub';
    sub.textContent = `${e.variantLabel} · ${e.modeLabel}` +
      (e.error ? ` · ${e.error}` : (e.confidence != null ? ` · conf ${Math.round(e.confidence * 100)}%` : '')) +
      (e.ms != null ? ` · ${e.ms} ms` : '');
    main.appendChild(sub);

    top.append(ava, main);
    item.appendChild(top);

    if (e.url) {
      const audio = document.createElement('audio');
      audio.controls = true; audio.preload = 'metadata'; audio.src = e.url;
      item.appendChild(audio);
      const note = document.createElement('div'); note.className = 'log-sub';
      const fmt = (e.mime || 'audio').replace('audio/', '').split(';')[0];
      const where = e.mode === 'server' ? 'sent to server'
        : e.mode === 'builtin' ? 'processed in your browser'
        : 'not sent (decided locally)';
      note.textContent = `${fmt} · ${fmtSize(e.size)} · ${where}`;
      item.appendChild(note);
    } else {
      const note = document.createElement('div'); note.className = 'log-sub';
      note.textContent = 'Simulated — no audio captured';
      item.appendChild(note);
    }

    // click-to-expand: full request/response details
    const det = document.createElement('details'); det.className = 'log-details';
    const sum = document.createElement('summary'); sum.textContent = 'Details';
    const pre = document.createElement('pre'); pre.className = 'log-json'; pre.textContent = detailText(e);
    det.append(sum, pre);
    item.appendChild(det);

    logList.appendChild(item);
  }
}

logBtn.addEventListener('click', () => togglePanel('log'));
logCloseBtn.addEventListener('click', closePanels);
logClearBtn.addEventListener('click', () => {
  for (const e of logEntries) if (e.url) URL.revokeObjectURL(e.url);
  logEntries.length = 0;
  logBadge.style.display = 'none';
  renderLog();
});

// avatar icon picker
avatarGrid.querySelectorAll('.avatar-tile').forEach((tile) => {
  tile.addEventListener('click', () => {
    if (tile.classList.contains('active')) return;
    avatarGrid.querySelectorAll('.avatar-tile').forEach((t) => t.classList.remove('active'));
    tile.classList.add('active');
    clearGuard();
    student.dispose();
    student = makeStudent(tile.dataset.variant);
    student.greet();   // wave hello, then turn to the door (on avatar change)
    world.gate.close();
    busy = false; recording = false; micBtn.classList.remove('rec');
    clearStatus();
  });
});

// ---------- optional config.json: pre-fill + use server settings if present ----------
(async function loadConfig() {
  try {
    const res = await fetch('./config.json', { cache: 'no-store' });
    if (!res.ok) return;                       // no file → behave like now (Mock · Random)
    const cfg = await res.json();
    if (cfg.serverIp) serverIp.value = cfg.serverIp;
    if (cfg.serverPort) serverPort.value = String(cfg.serverPort);
    if (cfg.serverPath) serverPath.value = cfg.serverPath;
    if (cfg.mode) modeSel.value = cfg.mode;
    syncModePanels();
    rebuildDecider();
  } catch { /* missing/invalid config → keep built-in defaults */ }
  finally { applyControlState(); }
})();

syncModePanels();      // match the panels to the default mode
applyControlState();   // set initial Reset/Simulate visibility

// ---------- decision flow ----------
async function runDecision(audioBlob) {
  if (busy) return;
  busy = true;
  keys.clear(); student.setManualDir(0, 0);
  clearGuard();
  // A boy/girl who was turned away stays outside — if we ask again, let them
  // retry from where they stand instead of teleporting back to the start.
  // Everyone else (and anyone who already walked in) resets to the plaza, which
  // also fixes the "walks out then back in again" loop.
  const stayedOutside = (student.variant === 'girl' || student.variant === 'boy')
    && student.group.position.z > 0.5;
  student.reset(stayedOutside);
  student.group.position.y = world.groundHeightAt(student.group.position.x, student.group.position.z);
  world.gate.close();
  setStatus('ANALYZING', 'wait', '');

  // start walking toward the gate right away, while the AI is still deciding —
  // by the time the result lands the avatar is already at the door, so OPEN
  // feels instant instead of "wait, then walk". DENIED just reacts from there.
  student.walkTo(0, 2.2);

  // snapshot this request for the log (audio sent + decision received)
  const logBase = {
    time: new Date(),
    variant: student.variant,
    variantLabel: VARIANT_LABELS[student.variant] || student.variant,
    mode: modeSel.value,
    modeLabel: MODE_LABELS[modeSel.value] || modeSel.value,
    sent: modeSel.value === 'server',
  };
  if (audioBlob) {
    logBase.url = URL.createObjectURL(audioBlob);
    logBase.mime = audioBlob.type || 'audio/webm';
    logBase.size = audioBlob.size;
  }

  let decision;
  const t0 = performance.now();
  try {
    decision = await decider.decide(audioBlob);
  } catch (err) {
    const ms = Math.round(performance.now() - t0);
    setStatus(err.message, 'no', 'ERROR');
    pushLog({ ...logBase, error: err.message, ms, detail: err.detail || null });
    busy = false;
    return;
  }
  const ms = Math.round(performance.now() - t0);
  pushLog({
    ...logBase, action: decision.action, confidence: decision.confidence, ms,
    detail: { request: decision.request || null, response: decision.response || { body: decision.raw } },
  });
  if (decision.action === 'OPEN') {
    setStatus('GRANTED', 'ok');
    student.walkTo(0, 1.5, () => {
      world.gate.open();
      setTimeout(() => student.enter(() => { setStatus('ON CAMPUS', 'ok'); busy = false; }), 500);
    });
  } else if (student.variant === 'prof') {
    // professor: angry, calls for access → a staff member comes out and opens the gate
    setStatus('DENIED', 'no');
    student.deniedPhone(() => {
      setStatus('STAFF EN ROUTE', 'wait', 'INTERCOM');
      setTimeout(() => {
        if (student.state !== 'phoning') return;   // user reset during the call
        guard = spawnGuard();
        // walk to the gate from INSIDE (z<0) and open it — never cross it closed
        guard.walkTo(-0.7, -0.6, () => {
          world.gate.open();
          setTimeout(() => {
            student.phone.visible = false;
            student.bubble.scale.set(0.6, 0.6, 0.6); student.bubble.position.x = 0;
            student.enter(() => { setStatus('ON CAMPUS', 'ok'); busy = false; });
            guard.walkTo(-1.9, -7.5, () => clearGuard());   // staff goes back inside
          }, 550);
        });
      }, 1800);
    });
    // stays busy until the professor enters
  } else if (student.variant === 'admin') {
    // administrator: disappointed, then unlocks the door with her own keys
    setStatus('OVERRIDE — KEY', 'wait');
    student.deniedKeys(() => {
      world.gate.open();
      setTimeout(() => student.enter(() => { setStatus('ON CAMPUS', 'ok'); busy = false; }), 500);
    });
  } else {
    setStatus('DENIED', 'no');
    student.denied();
    busy = false;
  }
}

// ---------- recording ----------
async function startRec() {
  if (busy || recording || !recorder.supported) return;
  try {
    await recorder.start((mic) => ambient.recordingMix(mic));   // mix in ambient noise
    recording = true;
    micBtn.classList.add('rec');
    setStatus('LISTENING', 'wait', '');
  } catch (err) {
    setStatus(err.message, 'no', 'MIC');
  }
}
async function stopRec() {
  if (!recording) return;
  recording = false;
  micBtn.classList.remove('rec');
  const blob = await recorder.stop();
  ambient.endRecordingMix();
  runDecision(blob);
}

micBtn.addEventListener('click', () => { recording ? stopRec() : startRec(); });
simBtn.addEventListener('click', () => { if (!busy && !recording) runDecision(null); });
resetBtn.addEventListener('click', () => {
  if (recording) return;
  clearGuard();
  student.reset();
  student.group.position.y = world.groundHeightAt(student.group.position.x, student.group.position.z);
  world.gate.close();
  busy = false;
  clearStatus();
  // reset the camera/view back to where it started
  world.camera.position.copy(camHome);
  world.controls.target.copy(tgtHome);
  world.controls.update();
});

// ---------- keyboard: Space = push-to-talk, arrows/WASD = move ----------
const keys = new Set();
const MOVE_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD']);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) startRec(); }
  else if (MOVE_KEYS.has(e.code)) { keys.add(e.code); e.preventDefault(); }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') { e.preventDefault(); stopRec(); }
  else if (MOVE_KEYS.has(e.code)) keys.delete(e.code);
});

function updateKeyboard() {
  if (busy || recording) { student.setManualDir(0, 0); return; }
  let dx = 0, dz = 0;
  if (keys.has('ArrowUp') || keys.has('KeyW')) dz -= 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) dz += 1;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) dx -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) dx += 1;
  student.setManualDir(dx, dz);
}

// ---------- on-screen pads: move (right) + camera (left) ----------
const DIR_KEY = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
const moveBtns = {};
document.querySelectorAll('#movePad .dbtn').forEach((b) => {
  const dir = b.dataset.dir; moveBtns[dir] = b;
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); keys.add(DIR_KEY[dir]); });
  const release = () => keys.delete(DIR_KEY[dir]);
  b.addEventListener('pointerup', release);
  b.addEventListener('pointerleave', release);
  b.addEventListener('pointercancel', release);
});
// keep the move pad's highlight in sync with whatever is held (pad OR keyboard)
function syncMovePad() {
  moveBtns.up.classList.toggle('active', keys.has('ArrowUp') || keys.has('KeyW'));
  moveBtns.down.classList.toggle('active', keys.has('ArrowDown') || keys.has('KeyS'));
  moveBtns.left.classList.toggle('active', keys.has('ArrowLeft') || keys.has('KeyA'));
  moveBtns.right.classList.toggle('active', keys.has('ArrowRight') || keys.has('KeyD'));
}

const camKeys = new Set();
document.querySelectorAll('#camPad .dbtn').forEach((b) => {
  const dir = b.dataset.dir;
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); camKeys.add(dir); b.classList.add('active'); });
  const release = () => { camKeys.delete(dir); b.classList.remove('active'); };
  b.addEventListener('pointerup', release);
  b.addEventListener('pointerleave', release);
  b.addEventListener('pointercancel', release);
});
const _off = new THREE.Vector3(), _sph = new THREE.Spherical();
function updateCamera(dt) {
  if (!camKeys.size) return;
  const az = (camKeys.has('left') ? 1 : 0) - (camKeys.has('right') ? 1 : 0);
  const pol = (camKeys.has('up') ? 1 : 0) - (camKeys.has('down') ? 1 : 0);
  if (!az && !pol) return;
  const cam = world.camera, tgt = world.controls.target;
  _off.copy(cam.position).sub(tgt); _sph.setFromVector3(_off);
  _sph.theta += az * dt * 1.3;
  _sph.phi = Math.max(0.15, Math.min(Math.PI / 2 - 0.05, _sph.phi - pol * dt * 1.0));
  _off.setFromSpherical(_sph);
  cam.position.copy(tgt).add(_off);
  world.controls.update();
}

// ---------- render loop ----------
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  updateKeyboard();
  syncMovePad();
  updateCamera(dt);
  world.update(dt, t);
  student.update(dt, t);
  const gy = world.groundHeightAt(student.group.position.x, student.group.position.z);
  student.group.position.y += (gy - student.group.position.y) * Math.min(1, dt * 12);
  if (guard) {
    guard.update(dt, t);
    const ggy = world.groundHeightAt(guard.group.position.x, guard.group.position.z);
    guard.group.position.y += (ggy - guard.group.position.y) * Math.min(1, dt * 12);
  }
  world.renderer.render(world.scene, world.camera);
}
animate();
clearStatus();
