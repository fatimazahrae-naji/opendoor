// world.js — builds the ENS Tétouan entrance scene procedurally.
// Real-world-ish scale (meters): canopy ~11m wide, pillars ~4.3m tall,
// gate opening ~3m, student ~1.75m.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// ---------- small texture helpers ----------
function canvasTexture(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = 8;
  return t;
}

function tileTexture() {
  return canvasTexture(256, 256, (g) => {
    const s = 64;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      g.fillStyle = ((x + y) % 2 === 0) ? '#d7d2c7' : '#bfb9ad';
      g.fillRect(x * s, y * s, s, s);
      g.strokeStyle = 'rgba(0,0,0,.08)'; g.lineWidth = 2;
      g.strokeRect(x * s, y * s, s, s);
    }
  }, [13, 13]);   // more repeats across the plaza → smaller floor squares
}

function stoneTexture() {
  return canvasTexture(256, 128, (g, w, h) => {
    g.fillStyle = '#8a7f6c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * w, y = Math.random() * h;
      const rw = 14 + Math.random() * 26, rh = 8 + Math.random() * 14;
      const shade = 90 + Math.random() * 70;
      g.fillStyle = `rgb(${shade + 40},${shade + 25},${shade})`;
      g.beginPath(); g.ellipse(x, y, rw / 2, rh / 2, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(40,34,26,.5)'; g.lineWidth = 1.5; g.stroke();
    }
  }, [6, 1]);
}

function signTexture() {
  return canvasTexture(512, 300, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#1f5fa8'; g.lineWidth = 10; g.strokeRect(6, 6, w - 12, h - 12);
    // logo: bird over waves (simplified)
    g.fillStyle = '#1f5fa8';
    g.beginPath(); g.moveTo(w/2-40, 70); g.quadraticCurveTo(w/2, 30, w/2+40, 70);
    g.quadraticCurveTo(w/2, 55, w/2-40, 70); g.fill();
    g.lineWidth = 6;
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      for (let x = w/2-55; x <= w/2+55; x += 4) {
        const yy = 95 + i * 14 + Math.sin(x / 10) * 5;
        if (x === w/2-55) g.moveTo(x, yy); else g.lineTo(x, yy);
      }
      g.stroke();
    }
    g.fillStyle = '#1f5fa8'; g.textAlign = 'center';
    g.font = 'bold 30px system-ui'; g.fillText('المدرسة العليا للأساتذة', w/2, 180);
    g.font = 'bold 22px system-ui'; g.fillText('ECOLE NORMALE SUPÉRIEURE', w/2, 215);
    g.font = '20px system-ui'; g.fillText('ⵜⴰⵙⴷⴰⵡⵉⵜ ⵜⴰⵏⴰⴼⵍⵍⴰⵜ', w/2, 248);
  });
}

function lintelTexture() {
  return canvasTexture(1024, 200, (g, w, h) => {
    g.fillStyle = '#eceae3'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#20407a'; g.textAlign = 'center';
    g.font = 'bold 54px system-ui'; g.fillText('المدرسة العليا للأساتذة', w/2, 70);
    g.font = 'bold 40px system-ui'; g.fillText('ECOLE  NORMALE  SUPÉRIEURE', w/2, 125);
    g.font = '34px system-ui'; g.fillText('ⵜⴰⵙⴷⴰⵡⵉⵜ  ⵜⴰⵏⴰⴼⵍⵍⴰⵜ  ⵏ  ⵉⵙⵍⵎⴰⴷⵏ', w/2, 170);
  });
}

function windowTexture(cols, rows, base, win) {
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const mx = 18, my = 18;
    const cw = (w - mx * (cols + 1)) / cols;
    const ch = (h - my * (rows + 1)) / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      g.fillStyle = Math.random() < 0.15 ? '#a9c2d6' : win;
      g.fillRect(mx + c * (cw + mx), my + r * (ch + my), cw, ch);
    }
  });
}

function flagTexture() {
  // Moroccan flag: red field with a green interlaced pentagram (5-pointed star).
  return canvasTexture(180, 120, (g, w, h) => {
    g.fillStyle = '#c1272d'; g.fillRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, R = 36;
    const pts = [];
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + i * 2 * Math.PI / 5;
      pts.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]);
    }
    g.strokeStyle = '#006233'; g.lineWidth = 5; g.lineJoin = 'round';
    const order = [0, 2, 4, 1, 3, 0];   // connect every 2nd point -> pentagram
    g.beginPath();
    order.forEach((idx, i) => { const p = pts[idx]; i === 0 ? g.moveTo(p[0], p[1]) : g.lineTo(p[0], p[1]); });
    g.stroke();
  });
}

// Convert an object's standard materials to cel-shaded (toon) ones — gives the
// scene + characters a flatter, storybook / Zelda-ish look. Call after building.
export function toonify(obj) {
  obj.traverse((n) => {
    if (n.isMesh && n.material && n.material.isMeshStandardMaterial) {
      const m = n.material;
      const t = new THREE.MeshToonMaterial({ color: m.color.clone(), map: m.map || null });
      t.flatShading = !!m.flatShading;
      n.material = t;
    }
  });
}

// ---------- the world ----------
export function createWorld(container) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#dbe9ec');
  scene.fog = new THREE.Fog('#dde9e6', 48, 120);     // soft, far horizon haze

  // soft gradient sky dome — warm horizon fading to a gentle blue (Ghibli-ish)
  {
    const c = document.createElement('canvas'); c.width = 16; c.height = 256;
    const sg = c.getContext('2d');
    const grd = sg.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0.0, '#4e92d6'); grd.addColorStop(0.42, '#9ec8e8');
    grd.addColorStop(0.72, '#dbe9ec'); grd.addColorStop(1.0, '#f6ead0');
    sg.fillStyle = grd; sg.fillRect(0, 0, 16, 256);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false }));
    scene.add(sky);
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  container.appendChild(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 200);
  camera.position.set(3.5, 3.4, 15.5);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1.8, 2);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2 - 0.03;
  controls.minDistance = 6; controls.maxDistance = 30;
  controls.update();

  // lights
  scene.add(new THREE.HemisphereLight('#e2f1ff', '#c8b78c', 1.05));
  const sun = new THREE.DirectionalLight('#ffe8c0', 1.25);
  sun.position.set(7, 14, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const d = 18;
  sun.shadow.camera.left = -d; sun.shadow.camera.right = d;
  sun.shadow.camera.top = d; sun.shadow.camera.bottom = -d;
  sun.shadow.camera.far = 60; sun.shadow.bias = -0.0003;
  scene.add(sun);

  const root = new THREE.Group();
  scene.add(root);

  // ground (tiled plaza) — covers the campus + the plaza, up to the curb at z=12
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(100, 70),
    new THREE.MeshStandardMaterial({ map: tileTexture(), roughness: 0.95 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.z = -23;      // front edge at z = 12
  ground.receiveShadow = true;
  root.add(ground);

  // inner courtyard ground (behind gate), slightly different tone
  const inner = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 30),
    new THREE.MeshStandardMaterial({ color: '#c9c4b8', roughness: 1 })
  );
  inner.rotation.x = -Math.PI / 2;
  inner.position.set(0, 0.01, -16);
  inner.receiveShadow = true;
  root.add(inner);

  // ----- the car road: ONE STEP DOWN from the plaza, narrower, with curbs -----
  const ROAD_Y = -0.32;
  const ROAD_Z0 = 12, ROAD_Z1 = 23;                      // near (plaza) edge → far edge (narrower)
  const roadMid = (ROAD_Z0 + ROAD_Z1) / 2, roadDepth = ROAD_Z1 - ROAD_Z0;
  const CURB_X0 = -50, CURB_X1 = 26;                     // visible road span — stops at the beach (x≈28)
  const curbW = CURB_X1 - CURB_X0, curbCx = (CURB_X0 + CURB_X1) / 2;

  const road = new THREE.Mesh(new THREE.BoxGeometry(100, 1, roadDepth),
    new THREE.MeshStandardMaterial({ color: '#555559', roughness: 1 }));
  road.position.set(0, ROAD_Y - 0.5, roadMid);
  road.receiveShadow = true; root.add(road);
  // pavement across the street — gives the city a floor behind the far curb
  const pavement = new THREE.Mesh(new THREE.BoxGeometry(100, 1, 24),
    new THREE.MeshStandardMaterial({ color: '#6f6f73', roughness: 1 }));
  pavement.position.set(0, ROAD_Y - 0.5, ROAD_Z1 + 12);
  pavement.receiveShadow = true; root.add(pavement);

  const laneMat = new THREE.MeshStandardMaterial({ color: '#f2efe8', roughness: 1 });
  // dashed WHITE centre line (interrupted around the crosswalk at x≈0)
  for (let x = CURB_X0 + 2; x <= CURB_X1 - 2; x += 5) {
    if (Math.abs(x) < 5) continue;
    const dash = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.02, 0.35), laneMat);
    dash.position.set(x, ROAD_Y + 0.012, roadMid); root.add(dash);
  }
  // crosswalk (zebra) in front of the gate — bars laid ACROSS the walking
  // direction, so you cross from the plaza side to the far side (along z)
  for (let z = ROAD_Z0 + 1; z <= ROAD_Z1 - 1; z += 1.4) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.02, 0.5), laneMat);
    bar.position.set(0, ROAD_Y + 0.013, z); root.add(bar);
  }
  // Moroccan red/white curbs — striped texture on one box; stop where the road ends
  function curbStripeTexture(repeat) {
    return canvasTexture(128, 24, (g, w, h) => {
      const n = 4, s = w / n;
      for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? '#f3f0ea' : '#c0392b'; g.fillRect(i * s, 0, s, h); }
    }, [repeat, 1]);
  }
  const nearCurb = new THREE.Mesh(new THREE.BoxGeometry(curbW, 0.45, 0.4),
    new THREE.MeshStandardMaterial({ map: curbStripeTexture(Math.round(curbW / 2.4)), roughness: .9 }));
  nearCurb.position.set(curbCx, ROAD_Y + 0.225, ROAD_Z0);
  nearCurb.castShadow = nearCurb.receiveShadow = true; root.add(nearCurb);
  const farCurb = new THREE.Mesh(new THREE.BoxGeometry(curbW, 0.28, 0.3),
    new THREE.MeshStandardMaterial({ map: curbStripeTexture(Math.round(curbW / 2.0)), roughness: .9 }));
  farCurb.position.set(curbCx, ROAD_Y + 0.14, ROAD_Z1);
  farCurb.castShadow = farCurb.receiveShadow = true; root.add(farCurb);

  const matWhite = new THREE.MeshStandardMaterial({ color: '#f2efe8', roughness: .85 });
  const matCream = new THREE.MeshStandardMaterial({ color: '#e6e1d4', roughness: .9 });
  const matStone = new THREE.MeshStandardMaterial({ map: stoneTexture(), roughness: 1 });
  const matBlue = new THREE.MeshStandardMaterial({ color: '#2f74bf', roughness: .7 });

  // flat ground — everything is at the same (door/street) level; no step.
  function groundHeightAt() { return 0; }

  // ----- gate canopy (the iconic structure) -----
  const gateGroup = new THREE.Group();
  root.add(gateGroup);

  // 4 pillars
  const pillarGeo = new THREE.BoxGeometry(0.75, 4.3, 1.05);
  const pillarX = [-4.3, -1.5, 1.5, 4.3];
  for (const x of pillarX) {
    const p = new THREE.Mesh(pillarGeo, matBlue);   // blue pillars like image 20
    p.position.set(x, 2.15, 0);
    p.castShadow = p.receiveShadow = true;
    gateGroup.add(p);
  }

  // lintel / canopy slab with text
  const lintelMat = [matCream, matCream, matCream, matCream,
    new THREE.MeshStandardMaterial({ map: lintelTexture(), roughness: .85 }),  // +z front
    new THREE.MeshStandardMaterial({ map: lintelTexture(), roughness: .85 })]; // -z back
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(11, 1.5, 2.2), lintelMat);
  lintel.position.set(0, 5.0, 0);
  lintel.castShadow = lintel.receiveShadow = true;
  gateGroup.add(lintel);

  // ----- the blue gate (DOOR that opens): two leaves -----
  const barMat = new THREE.MeshStandardMaterial({ color: '#1f5fa8', metalness: .35, roughness: .5 });
  function makeLeaf(hingeX, dir) {
    const leaf = new THREE.Group();        // pivot at hinge
    leaf.position.set(hingeX, 0, 0.2);
    const span = 1.5;
    // frame
    const top = new THREE.Mesh(new THREE.BoxGeometry(span, 0.12, 0.08), barMat);
    top.position.set(dir * span / 2, 2.5, 0); leaf.add(top);
    const bot = top.clone(); bot.position.y = 0.15; leaf.add(bot);
    // vertical bars
    for (let i = 0; i <= 6; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.45, 0.07), barMat);
      bar.position.set(dir * (i / 6) * span, 1.33, 0);
      bar.castShadow = true;
      leaf.add(bar);
    }
    return leaf;
  }
  const leafL = makeLeaf(-1.5, 1);
  const leafR = makeLeaf(1.5, -1);
  gateGroup.add(leafL, leafR);

  const gate = {
    isOpen: false, _t: 0,
    open() { this.isOpen = true; },
    close() { this.isOpen = false; },
    update(dt) {
      const target = this.isOpen ? 1 : 0;
      this._t += (target - this._t) * Math.min(1, dt * 3);
      leafL.rotation.y = this._t * (-Math.PI * 0.62);
      leafR.rotation.y = this._t * (Math.PI * 0.62);
    }
  };

  // ----- flanking stone walls (capped) — wide, for a sense of continuation -----
  function wall(xCenter, width) {
    const g = new THREE.Group();
    const w = new THREE.Mesh(new THREE.BoxGeometry(width, 1.15, 0.5), matStone);
    w.position.set(xCenter, 0.575, 0); w.castShadow = w.receiveShadow = true; g.add(w);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(width + 0.1, 0.14, 0.62), matWhite);
    cap.position.set(xCenter, 1.2, 0); g.add(cap);
    return g;
  }
  // run the walls far out to the left and right (fog hides the ends)
  root.add(wall(-14.5, 20), wall(14.5, 20));

  // ----- enclose the campus: walls down the LEFT & RIGHT sides + the back -----
  function sideWall(x) {
    const g = new THREE.Group();
    const depth = 34, zc = -17;                 // from the front (z=0) back into the campus
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.15, depth), matStone);
    w.position.set(x, 0.575, zc); w.castShadow = w.receiveShadow = true; g.add(w);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, depth + 0.1), matWhite);
    cap.position.set(x, 1.2, zc); g.add(cap);
    return g;
  }
  const backWall = new THREE.Group();
  const bw = new THREE.Mesh(new THREE.BoxGeometry(49.5, 1.15, 0.5), matStone);
  bw.position.set(0, 0.575, -34); bw.castShadow = bw.receiveShadow = true; backWall.add(bw);
  const bc = new THREE.Mesh(new THREE.BoxGeometry(49.6, 0.14, 0.62), matWhite);
  bc.position.set(0, 1.2, -34); backWall.add(bc);
  root.add(sideWall(-24.5), sideWall(24.5), backWall);

  // ----- close the side bays: only the MIDDLE gate is a real opening -----
  function sideBay(xCenter) {
    const g = new THREE.Group();
    const w = 2.8;
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 1.15, 0.45), matStone);
    base.position.set(xCenter, 0.575, 0); base.castShadow = base.receiveShadow = true; g.add(base);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.14, 0.55), matWhite);
    cap.position.set(xCenter, 1.2, 0); g.add(cap);
    // blue railing above the wall (closed, decorative)
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.08), barMat);
    rail.position.set(xCenter, 2.35, 0); g.add(rail);
    for (let i = 0; i <= 10; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.1, 0.05), barMat);
      bar.position.set(xCenter - w / 2 + (i / 10) * w, 1.85, 0); g.add(bar);
    }
    return g;
  }
  root.add(sideBay(-2.9), sideBay(2.9));

  // ----- side sign panel -----
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 1.9, 0.12),
    [matWhite, matWhite, matWhite, matWhite,
     new THREE.MeshStandardMaterial({ map: signTexture(), roughness: .8 }), matWhite]
  );
  sign.position.set(6.6, 1.55, 0.4);
  sign.castShadow = true;
  root.add(sign);

  // ----- building helper (window texture on the 4 sides) -----
  function makeBuilding(w, h, d, x, y, z, baseColor, winColor, cols, rows) {
    const side = new THREE.MeshStandardMaterial({ map: windowTexture(cols, rows, baseColor, winColor), roughness: 1 });
    const plain = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 1 });
    const roof = new THREE.MeshStandardMaterial({ color: '#c9c4b8', roughness: 1 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
      [side, side, roof, plain, side, side]);
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
    root.add(m); return m;
  }

  // small tree helper (for inside the campus)
  function smallTree(x, z, s = 1) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 1.6, 8),
      new THREE.MeshStandardMaterial({ color: '#6e533a', roughness: 1 }));
    tr.position.y = 0.8; tr.castShadow = true; g.add(tr);
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 10),
      new THREE.MeshStandardMaterial({ color: '#3f7f38', roughness: 1, flatShading: true }));
    f.position.y = 2; f.castShadow = true; g.add(f);
    root.add(g); return g;
  }

  // ----- inner campus: low main hall + classroom blocks, deep inside -----
  // main administrative hall (blue stripe like the real building) — kept low & modest width
  makeBuilding(18, 4.2, 7, 0, 2.1, -17, '#e7edf1', '#bcd2e0', 8, 2);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(18.1, 0.7, 7.1),
    new THREE.MeshStandardMaterial({ color: '#2a6ebb', roughness: .9 }));
  stripe.position.set(0, 1.2, -17); root.add(stripe);

  // classroom blocks set deep back (keep the sides near the gate open)
  makeBuilding(10, 4.2, 8, -15, 2.1, -31, '#dfe3e0', '#b7c3cb', 5, 2);
  makeBuilding(10, 4.2, 8, 15, 2.1, -31, '#e3ddd2', '#b9c6cd', 5, 2);
  makeBuilding(16, 4.6, 10, 0, 2.3, -38, '#dfe7ec', '#aebfc9', 7, 3);

  // tree-lined inner alley leading to the hall
  for (let i = 0; i < 5; i++) {
    const z = -4 - i * 2.4;
    smallTree(-3.4, z, 0.9 + Math.random() * 0.2);
    smallTree(3.4, z, 0.9 + Math.random() * 0.2);
  }
  // scattered campus greenery
  for (const [x, z] of [[-10, -20], [10, -20], [-8, -30], [9, -31], [0, -24]]) smallTree(x, z, 1.1);
  // trees lining the inside of the LEFT and RIGHT walls (not the front wall)
  for (const z of [-3, -9, -16, -24, -32]) {
    smallTree(-22.6 + Math.random() * 0.8, z + (Math.random() - 0.5) * 1.6, 1 + Math.random() * 0.3);
    smallTree(22.6 - Math.random() * 0.8, z + (Math.random() - 0.5) * 1.6, 1 + Math.random() * 0.3);
  }

  // ----- the city across the street (fills the world) — low-rise only -----
  // NOTE: nothing goes immediately left/right of the gate — those sides are the
  // open "continuation" passage along the walls.
  const cityColors = ['#e7e2d6', '#dcd3c4', '#d9dde0', '#e9e4d8', '#cfd6da', '#e3d9c9'];
  function cityRow(zBase, zJitter) {
    for (let x = -28; x <= 28; x += 7 + Math.random() * 2) {
      const w = 5 + Math.random() * 2.5;
      const h = 3.5 + Math.random() * 3;          // low-rise: ~3.5–6.5 m
      const d = 5 + Math.random() * 3;
      const z = zBase + (Math.random() - 0.5) * zJitter;
      const col = cityColors[Math.floor(Math.random() * cityColors.length)];
      makeBuilding(w, h, d, x + (Math.random() - 0.5) * 2, h / 2 + ROAD_Y, z, col, '#8fa6b5',
        3, Math.max(2, Math.floor(h / 2.3)));
    }
  }
  cityRow(35, 3);   // front row across the road — behind the far curb, clear of the lanes
  cityRow(41, 3);   // second row behind it

  // ----- distant backdrop: mountains on the LEFT, a beach + sun on the RIGHT -----
  // (far beyond the ground edges, hazed by fog, like the horizon around Tétouan)
  function mountain(x, z, h, r, color) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6),
      new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true }));
    m.position.set(x, h / 2 + ROAD_Y, z); root.add(m);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.42, h * 0.3, 6),
      new THREE.MeshStandardMaterial({ color: '#eef2f6', roughness: 1, flatShading: true }));
    cap.position.set(x, h * 0.85 + ROAD_Y, z); root.add(cap);
  }
  // a mountain range running the WHOLE left border (front to back), just
  // outside the world edge — a near line of peaks + a staggered far line.
  const mShades = ['#6c6355', '#5f584d', '#726858', '#655d50', '#5b5448', '#514b40'];
  const mShade = () => mShades[Math.floor(Math.random() * mShades.length)];
  for (let z = 40; z >= -50; z -= 8) {
    mountain(-60 - Math.random() * 8, z + (Math.random() - 0.5) * 3, 11 + Math.random() * 8, 7 + Math.random() * 4, mShade());
    if (Math.random() < 0.7) {   // a taller row further out, for depth
      mountain(-80 - Math.random() * 14, z + 4 + (Math.random() - 0.5) * 3, 15 + Math.random() * 7, 9 + Math.random() * 4, mShade());
    }
  }

  // low grey clouds drifting over the left mountains (flattened cumulus)
  function cloud(x, y, z, s, dark) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: dark ? '#636974' : '#eef2f5', roughness: 1, flatShading: true });
    const puffs = [[0, 0, 0, 1.0], [1.4, 0.05, 0.1, 0.85], [-1.4, 0.05, -0.1, 0.8],
      [2.6, -0.05, 0, 0.6], [-2.5, -0.05, 0.1, 0.62], [0.8, 0.4, 0, 0.66], [-0.7, 0.35, 0.1, 0.62]];
    for (const [dx, dy, dz, r] of puffs) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r * s, 10, 8), mat);
      puff.position.set(dx * s, dy * s, dz * s); g.add(puff);
    }
    g.scale.y = 0.5;                       // flatten → cloud-like, flattish base
    g.position.set(x, y, z); root.add(g);
  }
  for (let i = 0; i < 6; i++) {
    const z = 32 - i * 13 + (Math.random() - 0.5) * 5;
    cloud(-66 - Math.random() * 18, 16.5 + Math.random() * 3, z, 2.6 + Math.random() * 1.2, true);
  }

  // a small neighbourhood on the left (between the campus and the mountains)
  for (const [x, z, h] of [[-34, -8, 5], [-42, 2, 6], [-36, 10, 4.5], [-46, -16, 5.5], [-40, -2, 5]]) {
    const col = cityColors[Math.floor(Math.random() * cityColors.length)];
    makeBuilding(6 + Math.random() * 2, h, 7, x, h / 2, z, col, '#8fa6b5', 3, Math.max(2, Math.floor(h / 2.3)));
  }

  // beach: laid just ABOVE the plaza so it covers the empty right-hand flat
  // space and the near edge can come right in (past the ground edge). Narrow
  // sand strip (x≈28–42), then the sea from x≈42 out, clear of the right wall.
  const sand = new THREE.Mesh(new THREE.PlaneGeometry(14, 90),
    new THREE.MeshStandardMaterial({ color: '#e6d3a6', roughness: 1 }));
  sand.rotation.x = -Math.PI / 2; sand.position.set(35, 0.02, 0); root.add(sand);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(100, 120),
    new THREE.MeshStandardMaterial({ color: '#2d82b4', roughness: .35, metalness: .15 }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(92, 0.012, 0); root.add(sea);   // near edge x≈42 — water now reads close
  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(4.5, 24, 24),
    new THREE.MeshBasicMaterial({ color: '#ffe08a' }));
  sunDisc.position.set(74, 15, -16); root.add(sunDisc);
  root.add(palm(30, 12), palm(33, -12));

  // beach umbrellas + loungers on the sand
  function beachSet(x, z, color) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 8),
      new THREE.MeshStandardMaterial({ color: '#cfc9bd' }));
    pole.position.y = 1.2; g.add(pole);
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.7, 16),
      new THREE.MeshStandardMaterial({ color, roughness: .85, side: THREE.DoubleSide }));
    canopy.position.y = 2.45; g.add(canopy);
    const chairMat = new THREE.MeshStandardMaterial({ color: '#eceae3', roughness: .9 });
    for (const dx of [-0.65, 0.65]) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 1.15), chairMat);
      seat.position.set(dx, 0.2, 1.0); seat.rotation.x = -0.12; g.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.6), chairMat);
      back.position.set(dx, 0.45, 1.55); back.rotation.x = -0.95; g.add(back);
    }
    g.position.set(x, 0.02, z);
    return g;
  }
  root.add(beachSet(35, 15, '#c0392b'), beachSet(38, -4, '#2f74bf'), beachSet(34, -20, '#e0a92b'));

  // ----- traditional Moroccan fishing boats bobbing on the sea -----
  function makeBoat(x, z, hullCol) {
    const g = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color: hullCol, roughness: .8 });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.5, 1.0), hullMat);
    hull.position.y = 0.25; g.add(hull);
    // upturned prow + stern
    for (const sx of [-1, 1]) {
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.5, 1.0), hullMat);
      tip.position.set(sx * 1.6, 0.42, 0); tip.rotation.z = sx * 0.5; g.add(tip);
    }
    // white gunwale + a red trim stripe (typical painted barque)
    const rim = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.12, 1.08),
      new THREE.MeshStandardMaterial({ color: '#f2efe8', roughness: .8 }));
    rim.position.y = 0.52; g.add(rim);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.82, 0.12, 1.02),
      new THREE.MeshStandardMaterial({ color: '#c0392b', roughness: .8 }));
    stripe.position.y = 0.38; g.add(stripe);
    // little mast
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 6),
      new THREE.MeshStandardMaterial({ color: '#6e533a', roughness: 1 }));
    mast.position.set(0.2, 1.1, 0); g.add(mast);
    g.position.set(x, 0.02, z); g.rotation.y = Math.random() * Math.PI * 2;
    root.add(g); return g;
  }
  const boats = [
    makeBoat(55, 18, '#2f74bf'),    // blue
    makeBoat(66, -3, '#2a9d8f'),    // sea-green
    makeBoat(60, -22, '#e0a92b'),   // yellow
  ];

  // ----- cars driving along the street (animated in update) -----
  function makeCar(color) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.6, 1.1),
      new THREE.MeshStandardMaterial({ color, roughness: .45, metalness: .25 }));
    body.position.y = 0.5; g.add(body);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.5, 1.0),
      new THREE.MeshStandardMaterial({ color: '#223042', roughness: .25, metalness: .1 }));
    cabin.position.set(-0.1, 0.98, 0); g.add(cabin);
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#15171c', roughness: .8 });
    for (const [wx, wz] of [[-0.75, 0.55], [0.75, 0.55], [-0.75, -0.55], [0.75, -0.55]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.18, 12), wheelMat);
      w.rotation.x = Math.PI / 2; w.position.set(wx, 0.27, wz); g.add(w);
    }
    g.castShadow = true;
    return g;
  }
  const CAR_COLORS = ['#c0392b', '#e7e2d6', '#2f74bf', '#2a2f3a', '#d9b44a'];
  const cars = [];
  // two lanes either side of the centre line, inside the narrow road (z 12–23)
  const carDefs = [
    { z: 15, dir: 1 }, { z: 15, dir: 1 },
    { z: 20, dir: -1 }, { z: 20, dir: -1 },
  ];
  carDefs.forEach((d, i) => {
    const mesh = makeCar(CAR_COLORS[i % CAR_COLORS.length]);
    if (d.dir < 0) mesh.rotation.y = Math.PI;      // face the way it drives
    const x = -50 + i * 19;                         // spaced out along the visible road
    mesh.position.set(x, ROAD_Y, d.z);
    root.add(mesh);
    cars.push({ mesh, dir: d.dir, speed: 7 + Math.random() * 4 });
  });

  // ----- an airplane cruising across the sky over the beach (there-and-back) -----
  function makePlane() {
    const g = new THREE.Group();
    const white = new THREE.MeshStandardMaterial({ color: '#eef2f6', roughness: .5, metalness: .2 });
    const accent = new THREE.MeshStandardMaterial({ color: '#2f74bf', roughness: .5 });
    const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 5, 12), white);
    fus.rotation.z = Math.PI / 2; g.add(fus);               // fuselage along x
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.1, 12), white);
    nose.rotation.z = -Math.PI / 2; nose.position.x = 3; g.add(nose);   // nose points +x
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 6.5), white);
    wing.position.x = 0.2; g.add(wing);
    const tailWing = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.1, 2.4), white);
    tailWing.position.x = -2.2; g.add(tailWing);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.1, 0.12), accent);
    fin.position.set(-2.2, 0.55, 0); g.add(fin);
    return g;
  }
  const plane = makePlane();
  plane.position.set(0, 23, -4); root.add(plane);

  // ----- a second sun, up in the top-left over the mountains -----
  const sunLeft = new THREE.Mesh(new THREE.SphereGeometry(3.6, 24, 24),
    new THREE.MeshBasicMaterial({ color: '#ffe8a3' }));
  sunLeft.position.set(-46, 24, -34); root.add(sunLeft);

  // ----- Moroccan flag -----
  const flagPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.065, 2.8, 12),
    new THREE.MeshStandardMaterial({ color: '#cfd3d6', metalness: .4, roughness: .5 })
  );
  // short pole on TOP of the canopy (lintel top ≈ y5.75): out of the student's
  // path AND low enough that the flag shows just above the gate (like image 20).
  flagPole.position.set(0, 7.1, 0);
  flagPole.castShadow = true;
  root.add(flagPole);
  const flagGeo = new THREE.PlaneGeometry(2.0, 1.33, 20, 1);
  const flag = new THREE.Mesh(flagGeo,
    new THREE.MeshStandardMaterial({ map: flagTexture(), side: THREE.DoubleSide, roughness: .9 }));
  flag.position.set(1.0, 7.75, 0);            // left edge attached to the pole
  root.add(flag);
  const flagBase = flagGeo.attributes.position.array.slice();

  // ----- palm trees + a big tree -----
  function palm(x, z) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.26, 4.2, 10),
      new THREE.MeshStandardMaterial({ color: '#8a6a44', roughness: 1 }));
    trunk.position.y = 2.1; trunk.castShadow = true; g.add(trunk);
    const frondMat = new THREE.MeshStandardMaterial({ color: '#3f8f46', roughness: 1, side: THREE.DoubleSide });
    for (let i = 0; i < 7; i++) {
      const fr = new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.4, 4), frondMat);
      fr.position.y = 4.2;
      fr.rotation.z = Math.PI / 2.3;
      fr.rotation.y = (i / 7) * Math.PI * 2;
      fr.translateY(1.0);
      fr.castShadow = true;
      g.add(fr);
    }
    return g;
  }
  root.add(palm(-6, 4), palm(6.2, 5), palm(-3, -4));

  const bigTree = new THREE.Group(); bigTree.position.set(5.5, 0, -3);
  const bt = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 3, 10),
    new THREE.MeshStandardMaterial({ color: '#6e533a', roughness: 1 }));
  bt.position.y = 1.5; bt.castShadow = true; bigTree.add(bt);
  const foliage = new THREE.Mesh(new THREE.SphereGeometry(2.3, 16, 12),
    new THREE.MeshStandardMaterial({ color: '#35702f', roughness: 1, flatShading: true }));
  foliage.position.y = 4; foliage.castShadow = true; bigTree.add(foliage);
  root.add(bigTree);

  // resize
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  function update(dt, t) {
    gate.update(dt);
    controls.update();
    // cars loop along the street, wrapping around inside the visible road (stops at beach)
    for (const c of cars) {
      c.mesh.position.x += c.dir * c.speed * dt;
      if (c.dir > 0 && c.mesh.position.x > 24) c.mesh.position.x = -50;
      else if (c.dir < 0 && c.mesh.position.x < -50) c.mesh.position.x = 24;
    }
    // boats bob gently on the swell
    boats.forEach((b, i) => {
      b.position.y = 0.02 + Math.sin(t * 0.8 + i * 1.7) * 0.07;
      b.rotation.z = Math.sin(t * 0.6 + i) * 0.045;
    });
    // airplane: fly out to the right, pause, turn and come back to the left, pause
    {
      const OUT = 11, PAUSE = 5, period = 2 * OUT + 2 * PAUSE;  // one full cycle (s)
      const x0 = -52, x1 = 62;                                 // sweeps further to the right
      const p = t % period;
      let frac, dir;
      if (p < OUT) { frac = p / OUT; dir = 1; }                        // left → right
      else if (p < OUT + PAUSE) { frac = 1; dir = 1; }                 // wait at right
      else if (p < 2 * OUT + PAUSE) { frac = 1 - (p - OUT - PAUSE) / OUT; dir = -1; } // right → left
      else { frac = 0; dir = -1; }                                      // wait at left
      plane.position.x = x0 + (x1 - x0) * frac;
      plane.position.y = 11 + Math.sin(t * 0.7) * 0.6;                  // a bit lower still
      plane.rotation.y = dir > 0 ? 0 : Math.PI;                        // nose faces travel direction
    }
    // flag wave
    const pos = flagGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const bx = flagBase[i * 3];
      const wave = Math.sin(bx * 2.5 + t * 4) * 0.12 * ((bx + 1.1) / 2.2);
      pos.setZ(i, flagBase[i * 3 + 2] + wave);
    }
    pos.needsUpdate = true;
  }

  return { scene, camera, renderer, controls, gate, update, groundHeightAt };
}
