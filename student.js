// student.js — procedural avatars with simple animations.
// Variants: 'girl' (hijab student, DEFAULT), 'boy' (student),
//           'prof' (male professor), 'admin' (older hijabi administrator).
// Scripted moves (walkTo / enter / denied) + manual keyboard movement, with a
// barrier so only the open middle gate can be crossed.
import * as THREE from 'three';

const PALETTE = {
  girl:  { skin: '#e3b78e', hijab: '#c3b2a0', tunic: '#6d8aa6', pants: '#3a3f4a', bag: '#6f5343' },
  boy:   { skin: '#c98f63', hair: '#2b2320', shirt: '#2a6ebb', pants: '#2f3338', bag: '#8a3b2e' },
  prof:  { skin: '#caa078', hair: '#9a9a98', beard: '#8f8f8d', jacket: '#33405a', shirt: '#e8ecf0', tie: '#8a2d3b', pants: '#2b303a', shoe: '#241f1a', bag: '#2f2721' },
  admin: { skin: '#d6b084', hijab: '#5b6472', top: '#39424f', pants: '#2f3744', bag: '#9aa3af' },
  guard: { skin: '#b07a52', uniform: '#39506e', pants: '#2a2f3a', cap: '#2a3550' },
};

function bubbleTexture(emoji) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.font = '96px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(emoji, 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Student {
  /** @param {{variant?: 'girl'|'boy'|'prof'|'admin'}} opts */
  constructor(opts = {}) {
    this.variant = PALETTE[opts.variant] ? opts.variant : 'girl';
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.group.add(this.body);
    this._mat = (c, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: .85, flatShading: true, ...extra });
    const P = PALETTE[this.variant];

    // defaults (builders may override)
    this.armRoot = 1.5; this.armShoulder = 0.26; this.armOut = 0.1; this.armSwing = 0.45;
    this.sleeve = '#888'; this.hasLegs = true; this.legColor = '#2f3338'; this.shoeColor = '#eae7df';

    ({ girl: () => this._girl(P), boy: () => this._boy(P), prof: () => this._prof(P),
       admin: () => this._admin(P), guard: () => this._guard(P) }[this.variant])();

    this._buildArms(P);
    this._buildLegs(P);
    this._buildBubble();
    this._buildProps();

    // state
    this.state = 'idle';
    this.phase = 0;
    this.walkTarget = null;
    this.onArrive = null;
    this.manualDir = new THREE.Vector3();
    this.canPassGate = () => false;
    this.startPos = new THREE.Vector3(1.2, 0, 7.5);  // a few steps into the scene
    this.reset();
  }

  // ---------------- builders ----------------
  _addFace(eyeY, z, smileY) {
    const eyeMat = this._mat('#201a16');
    for (const sx of [-0.045, 0.045]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), eyeMat);
      e.position.set(sx, eyeY, z); this.body.add(e);
    }
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.007, 6, 10, Math.PI), this._mat('#a85a4a'));
    smile.position.set(0, smileY, z); smile.rotation.z = Math.PI; this.body.add(smile);
  }

  _glasses(y, z) {
    const gm = this._mat('#20242b');
    for (const sx of [-0.06, 0.06]) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 8, 16), gm);
      r.position.set(sx, y, z); this.body.add(r);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.008, 0.008), gm);
    bridge.position.set(0, y, z); this.body.add(bridge);
  }

  // hijab head where the skin face clearly POKES OUT the front (fixes "black face")
  _hijabHeadDome(P, withGlasses) {
    const mat = this._mat;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.12, 10), mat(P.skin));
    neck.position.y = 1.58; this.body.add(neck);
    const hijab = new THREE.Mesh(new THREE.SphereGeometry(0.165, 20, 16), mat(P.hijab));
    hijab.position.set(0, 1.75, -0.03); hijab.scale.set(1, 1.1, 1.0); hijab.castShadow = true; this.body.add(hijab);
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 14), mat(P.skin));
    face.position.set(0, 1.73, 0.05); face.scale.set(0.96, 1.05, 0.78); this.body.add(face);
    this._addFace(1.745, 0.15, 1.705);
    if (withGlasses) this._glasses(1.745, 0.155);
    // hijab draping over the nape + chest (modest, hugs the body — not a collar)
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 0.05), mat(P.hijab));
    back.position.set(0, 1.44, -0.1); back.castShadow = true; this.body.add(back);
    const shawl = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.3, 16, 1, true), mat(P.hijab));
    shawl.position.y = 1.45; shawl.castShadow = true; this.body.add(shawl);
  }

  // modern modest body: knee-length tunic over trousers (legs show → not a 'box')
  _modestBody(P, topColor) {
    const mat = this._mat;
    const hips = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.22), mat(P.pants));
    hips.position.y = 0.92; this.body.add(hips);
    const tunic = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 0.98, 20), mat(topColor));
    tunic.position.y = 1.05; tunic.castShadow = true; this.body.add(tunic);
    this.hasLegs = true; this.legColor = P.pants; this.shoeColor = '#2a2a2a';
    // wider shoulders + arms angled out so the hands rest beside the tunic (visible, not inside)
    this.armShoulder = 0.24; this.armOut = 0.34; this.armSwing = 0.3; this.armRoot = 1.47;
    this.sleeve = topColor;
  }

  _girl(P) {
    this._modestBody(P, P.tunic);
    this._hijabHeadDome(P, false);
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.08), this._mat(P.bag));
    bag.position.set(0.28, 1.0, 0.05); bag.rotation.z = 0.14; bag.castShadow = true; this.body.add(bag);
  }

  _admin(P) {
    const mat = this._mat;
    this._modestBody(P, P.top);
    this._hijabHeadDome(P, true);   // older administrator wears glasses
    const folder = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.26, 0.2), mat(P.bag));
    folder.position.set(0.28, 1.05, 0.02); this.body.add(folder);
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.01), mat('#eef2f6'));
    badge.position.set(-0.1, 1.18, 0.19); this.body.add(badge);
    this.armSwing = 0.24;  // calmer, formal
  }

  _boy(P) {
    const mat = this._mat;
    const hips = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.26), mat(P.pants));
    hips.position.y = 0.92; hips.castShadow = true; this.body.add(hips);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), mat(P.skin));
    head.position.set(0, 1.74, 0); head.castShadow = true; this.body.add(head);
    this._addFace(1.76, 0.14, 1.70);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.157, 16, 12, 0, Math.PI * 2, 0, Math.PI / 1.7), mat(P.hair));
    hair.position.set(0, 1.76, -0.01); this.body.add(hair);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.62, 0.26), mat(P.shirt));
    torso.position.y = 1.25; torso.castShadow = true; this.body.add(torso);
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.44, 0.18), mat(P.bag));
    bag.position.set(0, 1.28, -0.21); bag.castShadow = true; this.body.add(bag);
    this.armShoulder = 0.28; this.armOut = 0.08; this.armSwing = 0.5; this.armRoot = 1.5;
    this.sleeve = P.shirt; this.hasLegs = true; this.legColor = P.pants; this.shoeColor = '#eae7df';
  }

  _prof(P) {
    const mat = this._mat;
    const hips = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.26), mat(P.pants));
    hips.position.y = 0.92; hips.castShadow = true; this.body.add(hips);
    // blazer torso, with a white shirt wedge + tie
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.64, 0.28), mat(P.jacket));
    torso.position.y = 1.25; torso.castShadow = true; this.body.add(torso);
    const shirtV = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.46, 0.02), mat(P.shirt));
    shirtV.position.set(0, 1.32, 0.145); this.body.add(shirtV);
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.3, 0.02), mat(P.tie));
    tie.position.set(0, 1.28, 0.152); this.body.add(tie);
    // head, greying hair + beard, glasses
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), mat(P.skin));
    head.position.set(0, 1.74, 0); head.castShadow = true; this.body.add(head);
    this._addFace(1.76, 0.145, 1.705);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.158, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2.1), mat(P.hair));
    hair.position.set(0, 1.77, -0.015); this.body.add(hair);
    this._glasses(1.755, 0.14);
    // briefcase at the side
    const brief = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.08), mat(P.bag));
    brief.position.set(0.36, 0.78, 0.04); brief.castShadow = true; this.body.add(brief);
    this.armShoulder = 0.29; this.armOut = 0.09; this.armSwing = 0.42; this.armRoot = 1.5;
    this.sleeve = P.jacket; this.hasLegs = true; this.legColor = P.pants; this.shoeColor = P.shoe;
  }

  _guard(P) {
    const mat = this._mat;
    const hips = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.2, 0.26), mat(P.pants));
    hips.position.y = 0.92; this.body.add(hips);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.64, 0.28), mat(P.uniform));
    torso.position.y = 1.26; torso.castShadow = true; this.body.add(torso);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.3), mat('#1e1e22'));
    belt.position.y = 0.98; this.body.add(belt);
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.01), mat('#d9c24a'));
    badge.position.set(-0.13, 1.42, 0.145); this.body.add(badge);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), mat(P.skin));
    head.position.set(0, 1.75, 0); head.castShadow = true; this.body.add(head);
    this._addFace(1.77, 0.145, 1.72);
    // peaked cap
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.16, 0.12, 16), mat(P.cap));
    crown.position.set(0, 1.88, 0); crown.castShadow = true; this.body.add(crown);
    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.155, 0.02, 16), mat(P.cap));
    capTop.position.set(0, 1.945, 0); this.body.add(capTop);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.16), mat('#171b26'));
    brim.position.set(0, 1.83, 0.14); this.body.add(brim);
    this.armShoulder = 0.3; this.armOut = 0.1; this.armSwing = 0.5; this.armRoot = 1.5;
    this.sleeve = P.uniform; this.hasLegs = true; this.legColor = P.pants; this.shoeColor = '#141414';
  }

  _buildArms(P) {
    this.armL = new THREE.Group(); this.armL.position.set(-this.armShoulder, this.armRoot, 0); this.body.add(this.armL);
    this.armR = new THREE.Group(); this.armR.position.set(this.armShoulder, this.armRoot, 0); this.body.add(this.armR);
    const armGeo = new THREE.CapsuleGeometry(0.055, 0.42, 4, 8);
    for (const grp of [this.armL, this.armR]) {
      const upper = new THREE.Mesh(armGeo, this._mat(this.sleeve)); upper.position.y = -0.26; upper.castShadow = true; grp.add(upper);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), this._mat(P.skin)); hand.position.y = -0.5; grp.add(hand);
    }
  }

  _buildLegs() {
    this.legL = new THREE.Group(); this.legL.position.set(-0.12, 0.9, 0); this.body.add(this.legL);
    this.legR = new THREE.Group(); this.legR.position.set(0.12, 0.9, 0); this.body.add(this.legR);
    if (!this.hasLegs) return;
    const legGeo = new THREE.CapsuleGeometry(0.08, 0.6, 4, 8);
    for (const grp of [this.legL, this.legR]) {
      const leg = new THREE.Mesh(legGeo, this._mat(this.legColor)); leg.position.y = -0.4; leg.castShadow = true; grp.add(leg);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.08, 0.26), this._mat(this.shoeColor));
      shoe.position.set(0, -0.78, 0.05); grp.add(shoe);
    }
  }

  _buildBubble() {
    const sm = (e) => new THREE.SpriteMaterial({ map: bubbleTexture(e), transparent: true, depthTest: false });
    this._bubbleMats = { happy: sm('😄'), angry: sm('😣'), phone: sm('📞'), keys: sm('🔑'), wave: sm('👋') };
    this.bubble = new THREE.Sprite(this._bubbleMats.angry);
    this.bubble.position.set(0, 2.25, 0); this.bubble.scale.set(0.6, 0.6, 0.6);
    this.bubble.visible = false; this.group.add(this.bubble);
  }

  // phone + keys held in the right hand (hidden until used)
  _buildProps() {
    this.phone = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.02), this._mat('#0d1013'));
    this.phone.position.set(0, -0.5, 0.03); this.phone.visible = false; this.armR.add(this.phone);
    this.keys = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 6, 12), this._mat('#d9c24a'));
    this.keys.add(ring);
    for (const kx of [-0.012, 0.012]) {
      const k = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.05, 0.004), this._mat('#cfcf99'));
      k.position.set(kx, -0.045, 0); this.keys.add(k);
    }
    this.keys.position.set(0, -0.52, 0.03); this.keys.visible = false; this.armR.add(this.keys);
  }

  // ---------------- behavior ----------------
  // keepPosition: leave the avatar where it stands (and keep its facing) — used
  // when a boy/girl was turned away and we ask again; they stay put and retry.
  reset(keepPosition = false) {
    if (!keepPosition) {
      this.group.position.copy(this.startPos);
      this.body.rotation.set(0, Math.PI, 0);
    }
    this.group.scale.setScalar(1);
    this._setOpacity(1);
    this.bubble.visible = false;
    this.bubble.scale.set(0.6, 0.6, 0.6); this.bubble.position.x = 0;
    if (this.phone) this.phone.visible = false;
    if (this.keys) this.keys.visible = false;
    this._fNext = null; this._fDuration = 0; this._onOpen = null;
    this.state = 'idle';
    this.walkTarget = null;
    this.manualDir.set(0, 0, 0);
  }

  _setOpacity(o) {
    this.body.traverse((n) => { if (n.material) { n.material.transparent = o < 1; n.material.opacity = o; } });
  }

  get busy() { return this.state === 'walk' || this.state === 'frustrated'; }
  setManualDir(x, z) { this.manualDir.set(x, 0, z); }

  walkTo(x, z, onArrive) {
    this.walkTarget = new THREE.Vector3(x, 0, z);
    this.onArrive = onArrive || null;
    this.state = 'walk';
  }

  enter(onDone) {
    this.bubble.material = this._bubbleMats.happy; this.bubble.visible = true;
    this.walkTo(0, 1.4, () => {
      this.walkTo(0, -7, () => { this.bubble.visible = false; this.state = 'idle'; if (onDone) onDone(); });
    });
  }

  // wave hello to the viewer, then turn to face the door (used at start / on switch)
  greet() {
    this.state = 'greeting'; this._gTime = 0;
    this.body.rotation.set(0, 0, 0);
    this.bubble.visible = false;   // no icon above the head — just the wave motion
  }

  _enterFrustrated(next, duration) {
    this.state = 'frustrated'; this._fTime = 0; this._fNext = next || null; this._fDuration = duration || 0;
    this.bubble.material = this._bubbleMats.angry; this.bubble.visible = true;
  }

  // girl / boy — walk up and stay frustrated
  denied() {
    this.walkTo(0.4, 3.0, () => this._enterFrustrated(null, 0));
  }

  // professor — briefly angry, then makes a phone call (onCalling fires when the call starts)
  deniedPhone(onCalling) {
    this.walkTo(0.4, 3.0, () => this._enterFrustrated(() => {
      this.state = 'phoning';
      this.phone.visible = true;
      this.bubble.material = this._bubbleMats.phone; this.bubble.visible = true;
      if (onCalling) onCalling();
    }, 1.3));
  }

  // administrator — a little disappointed, then unlocks the door with her keys
  deniedKeys(onUnlock) {
    this.walkTo(0.3, 2.3, () => this._enterFrustrated(() => {
      this.state = 'keys'; this._kTime = 0; this._onOpen = onUnlock || null;
      this.keys.visible = true;
      this.bubble.material = this._bubbleMats.keys; this.bubble.visible = true;
    }, 1.1));
  }

  _applyBarrier(pos, next) {
    next.x = THREE.MathUtils.clamp(next.x, -8.5, 8.5);
    next.z = THREE.MathUtils.clamp(next.z, -6.5, 12.5);
    if (pos.z > 0.3 && next.z <= 0.3) {
      const canPass = this.canPassGate() && Math.abs(next.x) < 1.3;
      if (!canPass) next.z = 0.35;
    }
    return next;
  }

  update(dt, t) {
    if (this.state === 'walk' && this.walkTarget) {
      const pos = this.group.position;
      const dir = new THREE.Vector3().subVectors(this.walkTarget, pos); dir.y = 0;
      const dist = dir.length();
      if (dist < 0.12) {
        const cb = this.onArrive; this.onArrive = null; this.walkTarget = null; this.state = 'idle';
        if (cb) cb();
      } else {
        dir.normalize();
        pos.addScaledVector(dir, Math.min(1.9 * dt, dist));
        this.body.rotation.y = Math.atan2(dir.x, dir.z);
        if (pos.z < 0) this._setOpacity(Math.max(0, 1 + pos.z / 7));
        this._walkCycle(dt, 9);
        return;
      }
    }

    if (this.state === 'greeting') {
      this._gTime += dt;
      this.body.position.y = 0;
      if (this.hasLegs) { this.legL.rotation.x = this.legR.rotation.x = 0; }
      if (this._gTime < 1.5) {                      // face viewer + wave
        this.body.rotation.y = 0;
        this.armR.rotation.set(-2.4, 0, 0.2 + Math.sin(t * 11) * 0.4);
        this.armL.rotation.set(0, 0, -this.armOut);
      } else if (this._gTime < 2.1) {               // turn to face the door
        this.body.rotation.y = ((this._gTime - 1.5) / 0.6) * Math.PI;
        this.armR.rotation.set(0, 0, this.armOut);
        this.armL.rotation.set(0, 0, -this.armOut);
      } else {
        this.body.rotation.y = Math.PI; this.bubble.visible = false; this.state = 'idle';
      }
      return;
    }

    if (this.state === 'frustrated') {
      this._fTime += dt;
      const j = Math.sin(t * 22) * 0.25;
      this.armL.rotation.set(-2.3, 0, -0.5 + j); this.armR.rotation.set(-2.3, 0, 0.5 - j);
      this.body.rotation.y = Math.PI + Math.sin(t * 10) * 0.25;
      this.body.position.y = Math.abs(Math.sin(t * 7)) * 0.08;
      if (this.hasLegs) { this.legL.rotation.x = Math.sin(t * 7) * 0.2; this.legR.rotation.x = -Math.sin(t * 7) * 0.2; }
      if (this._fDuration && this._fTime >= this._fDuration) {
        const n = this._fNext; this._fNext = null; this._fDuration = 0; if (n) n();
      }
      return;
    }

    if (this.state === 'phoning') {           // professor on a call
      this.body.position.y = 0;
      this.armR.rotation.set(-2.75, 0, -0.35 + Math.sin(t * 3) * 0.03);  // hand/phone to ear
      this.armL.rotation.set(0.15, 0, -this.armOut);
      this.body.rotation.y = Math.PI + Math.sin(t * 1.3) * 0.18;         // pacing while talking
      if (this.hasLegs) { this.legL.rotation.x = this.legR.rotation.x = 0; }
      // phone bubble "rings": pulse + jitter
      const ring = 0.6 + Math.abs(Math.sin(t * 12)) * 0.14;
      this.bubble.scale.set(ring, ring, ring);
      this.bubble.position.x = Math.sin(t * 26) * 0.05;
      return;
    }

    if (this.state === 'keys') {               // administrator unlocking with keys
      this._kTime += dt;
      this.body.position.y = 0; this.body.rotation.y = Math.PI;
      this.armR.rotation.set(-1.15, 0, -0.18);   // reach toward the lock
      this.armL.rotation.set(0.1, 0, this.armOut);
      if (this.hasLegs) { this.legL.rotation.x = this.legR.rotation.x = 0; }
      if (this._kTime > 1.0 && this._onOpen) { const o = this._onOpen; this._onOpen = null; o(); }
      return;
    }

    if (this.manualDir.lengthSq() > 0.0001) {
      const pos = this.group.position;
      const dir = this.manualDir.clone().normalize();
      const next = pos.clone().addScaledVector(dir, 2.2 * dt);
      this._applyBarrier(pos, next);
      pos.copy(next);
      this.body.rotation.y = Math.atan2(dir.x, dir.z);
      if (pos.z < 0) this._setOpacity(Math.max(0.15, 1 + pos.z / 7)); else this._setOpacity(1);
      this._walkCycle(dt, 9);
      return;
    }

    // idle
    this.body.position.y = 0; this.phase *= 0.9;
    if (this.hasLegs) { this.legL.rotation.x = this.legR.rotation.x = 0; }
    this.armL.rotation.set(0, 0, -this.armOut); this.armR.rotation.set(0, 0, this.armOut);
    this.body.scale.y = 1 + Math.sin(t * 2) * 0.01;
  }

  _walkCycle(dt, rate) {
    this.phase += dt * rate;
    const s = Math.sin(this.phase);
    if (this.hasLegs) { this.legL.rotation.x = s * 0.6; this.legR.rotation.x = -s * 0.6; }
    this.armL.rotation.set(-s * this.armSwing, 0, -this.armOut);
    this.armR.rotation.set(s * this.armSwing, 0, this.armOut);
    this.body.position.y = Math.abs(Math.cos(this.phase)) * 0.04;
  }

  dispose() {
    this.body.traverse((n) => { if (n.geometry) n.geometry.dispose(); if (n.material) n.material.dispose(); });
    if (this.group.parent) this.group.parent.remove(this.group);
  }
}
