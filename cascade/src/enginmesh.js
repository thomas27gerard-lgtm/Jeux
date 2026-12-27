// Les engins affichés : chariot élévateur (fourches qui montent et basculent) et mini-grue
// (tourelle, flèche, câble et crochet, stabilisateurs). Avec les modèles 3D de Thomas s'ils sont là,
// sinon dessinés simplement.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { VEH } from './physics.js';
import { MODELS } from './assets.js';
import * as T from './textures.js';

const mat = (o) => new THREE.MeshStandardMaterial(o);

export class EnginMesh {
  constructor(scene, spec, id) {
    this.scene = scene; this.spec = spec; this.id = id;
    this.kind = spec.kind; this.V = VEH[spec.kind];
    this.pannes = spec.pannes || [];
    this.group = new THREE.Group(); scene.add(this.group);
    this.pos = new THREE.Vector3(); this.quat = new THREE.Quaternion(); this.vel = new THREE.Vector3();
    this.susp = this.V.wheels.map(() => this.V.rest); this.steer = 0; this.speed = 0; this.flags = 0; this.th = 0;
    this.seats = this.V.seats.map(() => 0); this.pushers = 0;
    this.lift = 0; this.tilt = 0; this.yawT = 0; this.boomA = 0.35; this.cable = 3; this.attached = 0; this.mode = 0;
    this.wheelRot = 0;
    const gltf = MODELS[this.kind];
    if (this.kind === 'remorque') this.buildTrailer(); else if (this.kind === 'rouleau') this.buildRoller(); else if (gltf) this.buildModel(gltf); else if (this.kind === 'chariot') this.buildForklift(); else this.buildCrane();
    // câble et crochet de la grue (toujours dessinés par nous)
    if (this.kind === 'grue') {
      this.cableLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x111111 }));
      this.cableLine.frustumCulled = false;
      scene.add(this.cableLine);
      const hook = (this.hookMesh = new THREE.Group());
      const hm = mat({ color: 0xffc61a, metalness: 0.4, roughness: 0.4 });
      const block = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.25), hm); block.position.y = 0.25; hook.add(block);
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 8, 16, Math.PI * 1.4), mat({ color: 0x333333, metalness: 0.8 }));
      h.rotation.z = Math.PI * 0.8; h.position.y = -0.12; hook.add(h);
      hook.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      scene.add(hook);
    }
    this.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    // panneau au-dessus de l'engin
    if (this.kind !== 'remorque') {
    const label = this.kind === 'chariot' ? 'CHARIOT ÉLÉVATEUR' : this.kind === 'rouleau' ? 'ROULEAU COMPRESSEUR' : 'MINI-GRUE';
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.textTex(label, { w: 512, h: 96, bg: '#1f4fc4', fg: '#fff', border: '#ffc61a' }) }));
    sp.scale.set(2.6, 0.5, 1); sp.position.y = this.V.top + 1.1; this.group.add(sp); this.sign = sp;
    }
  }

  // --- modèles 3D de Thomas ---
  buildModel(gltf) {
    const M = this.V.model;
    const root = SkeletonUtils.clone(gltf.scene);
    root.scale.setScalar(M.scale); root.position.set(0, M.y, M.z);
    this.group.add(root);
    root.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
    const get = (n) => root.getObjectByName(n);
    if (this.kind === 'chariot') {
      this.forkBone = get('forklift_fork');
      this.forkBase = this.forkBone ? this.forkBone.position.clone() : null;
      this.forkQ = this.forkBone ? this.forkBone.quaternion.clone() : null;
    } else {
      this.towerBone = get('tower'); this.kneeBone = get('knee_1'); this.hookBone = get('hook');
      this.towerQ = this.towerBone?.quaternion.clone(); this.kneeQ = this.kneeBone?.quaternion.clone();
      this.supports = ['support_front_2.L', 'support_2.L', 'support_2.R', 'support_front_2.R'].map(get).filter(Boolean).map((b) => ({ b, y: b.position.y }));
      if (this.hookBone) this.hookBone.visible = false;
      // le crochet du modèle est remplacé par le nôtre : on le cache sous la flèche
      root.traverse((o) => { if (o.isSkinnedMesh && /hook|rope/i.test(o.name)) o.visible = false; });
    }
    this.model = root;
  }

  // --- chariot dessiné à la main (bleu) ---
  buildForklift() {
    const g = this.group, V = this.V;
    const blue = mat({ color: 0x1f5fd6, roughness: 0.45, metalness: 0.2 });
    const dark = mat({ color: 0x1c1e22, roughness: 0.7 });
    const steel = mat({ color: 0x8a8f98, metalness: 0.7, roughness: 0.35 });
    const body = new THREE.Mesh(new RoundedBoxGeometry(V.hx * 2, 0.8, V.hz * 2, 2, 0.1), blue); body.position.y = 0.05; g.add(body);
    const cw = new THREE.Mesh(new RoundedBoxGeometry(V.hx * 2, 0.7, 0.5, 2, 0.12), dark); cw.position.set(0, 0.3, -V.hz + 0.2); g.add(cw);
    for (const [x, z] of [[-0.7, -0.95], [0.7, -0.95], [-0.7, 0.45], [0.7, 0.45]]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.1, 0.07), dark); p.position.set(x, 1.5, z); g.add(p); }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 1.6), dark); roof.position.set(0, 2.55, -0.25); g.add(roof);
    const seat = new THREE.Mesh(new RoundedBoxGeometry(0.55, 0.6, 0.15, 2, 0.05), dark); seat.position.set(0, 0.85, -0.65); g.add(seat);
    for (const x of [-0.45, 0.45]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.9, 0.12), steel); r.position.set(x, 1.0, V.hz + 0.06); g.add(r); }
    const car = (this.carriage = new THREE.Group()); g.add(car);
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 0.06), dark); back.position.set(0, 0.35, 0); car.add(back);
    for (const x of [-0.35, 0.35]) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, V.fork.d * 2), steel); t.position.set(x, 0, V.fork.d); car.add(t); }
    this.wheels = V.wheels.map(([x, y, z]) => {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(V.wheelR, V.wheelR, 0.26, 16).rotateZ(Math.PI / 2), dark);
      const pivot = new THREE.Group(); pivot.position.set(x, y - V.rest, z); pivot.add(w); g.add(pivot);
      return { pivot, w };
    });
  }

  // --- rouleau compresseur (jaune, gros cylindre d'acier à l'avant) ---
  buildRoller() {
    const g = this.group, V = this.V;
    const yellow = mat({ color: 0xffb81a, roughness: 0.45 });
    const dark = mat({ color: 0x1c1e22, roughness: 0.7 });
    const steel = mat({ color: 0x9aa0a8, metalness: 0.8, roughness: 0.3 });
    const glass = mat({ color: 0x223344, roughness: 0.1, metalness: 0.5 });
    const body = new THREE.Mesh(new RoundedBoxGeometry(V.hx * 2, 0.9, 2.4, 2, 0.12), yellow); body.position.set(0, 0.15, -0.8); g.add(body);
    const cab = new THREE.Mesh(new RoundedBoxGeometry(1.5, 1.2, 1.2, 2, 0.08), glass); cab.position.set(0, 1.15, -0.7); g.add(cab);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 1.6), yellow); roof.position.set(0, 1.8, -0.7); g.add(roof);
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(V.drum.w + 0.3, 0.25, 0.5), yellow); yoke.position.set(0, 0.55, V.drum.z - 0.1); g.add(yoke);
    const yD = V.wheels[0][1] - V.rest;
    const drum = (this.drum = new THREE.Group()); drum.position.set(0, yD, V.drum.z); g.add(drum);
    drum.add(new THREE.Mesh(new THREE.CylinderGeometry(V.wheelR, V.wheelR, V.drum.w, 24).rotateZ(Math.PI / 2), steel));
    for (const x of [-1, 1]) { const ring = new THREE.Mesh(new THREE.CylinderGeometry(V.wheelR * 0.5, V.wheelR * 0.5, 0.05, 16).rotateZ(Math.PI / 2), yellow); ring.position.x = x * (V.drum.w / 2 + 0.02); drum.add(ring); }
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(V.drum.w + 0.02, 0.08, 0.08), dark); stripe.position.y = V.wheelR; drum.add(stripe);
    this.wheels = V.wheels.map(([x, y, z], i) => {
      const w = i < 2 ? new THREE.Object3D() : new THREE.Mesh(new THREE.CylinderGeometry(V.wheelR * 0.85, V.wheelR * 0.85, 0.45, 18).rotateZ(Math.PI / 2), dark);
      const pivot = new THREE.Group(); pivot.position.set(x, y - V.rest, z); pivot.add(w); g.add(pivot);
      return { pivot, w };
    });
  }

  // --- remorque (bâchée, avec flèche d'attelage) ---
  buildTrailer() {
    const g = this.group, V = this.V;
    const grey = mat({ color: 0x9aa3ad, roughness: 0.5, metalness: 0.3 });
    const tarp = mat({ color: 0x1f5fd6, roughness: 0.8 });
    const dark = mat({ color: 0x1c1e22, roughness: 0.7 });
    const bed = new THREE.Mesh(new RoundedBoxGeometry(V.hx * 2, 0.5, V.hz * 2, 2, 0.06), grey); bed.position.y = 0.1; g.add(bed);
    const cover = new THREE.Mesh(new RoundedBoxGeometry(V.hx * 2 - 0.1, 0.7, V.hz * 2 - 0.1, 3, 0.25), tarp); cover.position.y = 0.65; g.add(cover);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, V.bar + 0.1), dark); bar.position.set(0, -0.05, V.hz + V.bar / 2); g.add(bar);
    const tex = T.hazardTex ? T.hazardTex(1, 2) : null;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(V.hx * 2 - 0.1, 0.3), mat({ map: tex, roughness: 0.5 })); back.position.set(0, 0.1, -V.hz - 0.01); back.rotation.y = Math.PI; g.add(back);
    this.wheels = V.wheels.map(([x, y, z]) => {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(V.wheelR, V.wheelR, 0.22, 16).rotateZ(Math.PI / 2), dark);
      const pivot = new THREE.Group(); pivot.position.set(x, y - V.rest, z); pivot.add(w); g.add(pivot);
      return { pivot, w };
    });
  }

  // --- mini-grue dessinée à la main (jaune) ---
  buildCrane() {
    const g = this.group, V = this.V;
    const yellow = mat({ color: 0xffb81a, roughness: 0.45 });
    const dark = mat({ color: 0x1c1e22, roughness: 0.7 });
    const glass = mat({ color: 0x223344, roughness: 0.1, metalness: 0.5 });
    const body = new THREE.Mesh(new RoundedBoxGeometry(V.hx * 2, 0.9, V.hz * 2, 2, 0.12), yellow); body.position.y = 0.1; g.add(body);
    const tower = (this.tower = new THREE.Group()); tower.position.set(0, 0.55, 0); g.add(tower);
    const turret = new THREE.Mesh(new RoundedBoxGeometry(2.2, 0.9, 2.6, 2, 0.1), yellow); turret.position.set(0, 0.45, -1.0); tower.add(turret);
    const cab = new THREE.Mesh(new RoundedBoxGeometry(0.9, 1.1, 1.3, 2, 0.08), glass); cab.position.set(0.85, 1.3, -0.4); tower.add(cab);
    const boomPivot = (this.boomPivot = new THREE.Group()); boomPivot.position.set(0, V.boom.pivot[1] - 0.55, V.boom.pivot[2]); tower.add(boomPivot);
    const boom = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, V.boom.len), yellow); boom.position.z = V.boom.len / 2; boomPivot.add(boom);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.1, V.boom.len), dark); stripe.position.set(0, 0.1, V.boom.len / 2); boomPivot.add(stripe);
    this.supports = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.9, 0.25), dark); leg.position.set(sx * (V.hx + 0.2), -0.2, sz * (V.hz - 0.3)); g.add(leg);
      this.supports.push({ b: leg, y: -0.2, proc: true });
    }
    this.wheels = V.wheels.map(([x, y, z]) => {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(V.wheelR, V.wheelR, 0.5, 18).rotateZ(Math.PI / 2), dark);
      const pivot = new THREE.Group(); pivot.position.set(x, y - V.rest, z); pivot.add(w); g.add(pivot);
      return { pivot, w };
    });
  }

  apply(s) {
    this.pos.set(s[0], s[1], s[2]); this.quat.set(s[3], s[4], s[5], s[6]); this.vel.set(s[7], s[8], s[9]);
    this.steer = s[10]; this.susp = [s[11], s[12], s[13], s[14]]; this.speed = s[15]; this.flags = s[16]; this.th = s[17];
    this.pushers = s[18] || 0; this.lift = s[19] || 0;
    if (this.kind === 'grue') { this.yawT = s[20] || 0; this.boomA = s[21] ?? 0.35; this.cable = s[22] ?? 3; this.attached = s[23] || 0; this.mode = s[24] || 0; }
    else this.tilt = s[20] || 0;
    this.rpm = s[25] || 0; this.gear = s[26] || 1; this.skid = s[27] || 0; this.thr = s[28] || 0;
  }

  boomTipLocal() {
    const B = this.V.boom, c = Math.cos(this.boomA) * B.len, y = Math.sin(this.boomA) * B.len;
    const r = B.pivot[2] + c;
    return new THREE.Vector3(Math.sin(this.yawT) * r, B.pivot[1] + y, Math.cos(this.yawT) * r);
  }
  hookWorld() { const tip = this.boomTipLocal().applyQuaternion(this.quat).add(this.pos); return { tip, hook: tip.clone().setY(tip.y - this.cable) }; }

  update(dt) {
    const g = this.group, V = this.V;
    g.position.copy(this.pos); g.quaternion.copy(this.quat);
    this.wheelRot += (this.speed / V.wheelR) * dt;
    if (this.wheels) this.wheels.forEach((w, i) => {
      w.pivot.position.y += (V.wheels[i][1] - this.susp[i] - w.pivot.position.y) * Math.min(1, dt * 30);
      const steerable = V.rearSteer ? i >= 2 : i < 2;
      w.pivot.rotation.y = steerable ? (V.rearSteer ? -this.steer : this.steer) : 0;
      w.w.rotation.x = this.wheelRot;
    });
    if (this.drum) { this.drum.rotation.x = this.wheelRot; this.drum.rotation.y = this.steer * 0.6; }
    if (this.kind === 'chariot') {
      const F = V.fork, y = F.y0 + (F.y1 - F.y0) * this.lift;
      if (this.carriage) { this.carriage.position.set(0, y + 0.05, F.z); this.carriage.rotation.x = this.tilt; }
      if (this.forkBone) {
        this.forkBone.position.copy(this.forkBase); this.forkBone.position.y += (y - F.y0) / V.model.scale;
        this.forkBone.quaternion.copy(this.forkQ).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(this.tilt, 0, 0)));
      }
    } else if (this.kind === 'grue') {
      if (this.tower) { this.tower.rotation.y = this.yawT; this.boomPivot.rotation.x = -this.boomA; }
      if (this.towerBone) this.towerBone.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yawT)).multiply(this.towerQ);
      if (this.kneeBone) this.kneeBone.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -this.boomA)).multiply(this.kneeQ);
      // stabilisateurs sortis en mode levage
      for (const s of this.supports || []) {
        const want = s.y + (this.mode ? (s.proc ? -0.45 : 0.45) : 0);
        s.b.position.y += (want - s.b.position.y) * Math.min(1, dt * 4);
      }
      const { tip, hook } = this.hookWorld();
      const pa = this.cableLine.geometry.attributes.position;
      pa.setXYZ(0, tip.x, tip.y, tip.z); pa.setXYZ(1, hook.x, hook.y + 0.5, hook.z); pa.needsUpdate = true;
      this.hookMesh.position.copy(hook);
    }
    if (this.sign) this.sign.visible = !this.seats.some(Boolean);
  }

  seatWorld(i, out = new THREE.Vector3()) { const [x, y, z] = this.V.seats[i]; return out.set(x, y + 0.8, z).applyQuaternion(this.quat).add(this.pos); }
  seatBase(i, out = new THREE.Vector3()) { const [x, y, z] = this.V.seats[i]; return out.set(x, y, z).applyQuaternion(this.quat).add(this.pos); }
  yaw() { const f = new THREE.Vector3(0, 0, 1).applyQuaternion(this.quat); return Math.atan2(f.x, f.z); }
  upright() { return new THREE.Vector3(0, 1, 0).applyQuaternion(this.quat).y; }
  dispose() { this.scene.remove(this.group); if (this.cableLine) this.scene.remove(this.cableLine); if (this.hookMesh) this.scene.remove(this.hookMesh); }
}
