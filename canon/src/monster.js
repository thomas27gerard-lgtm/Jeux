import * as THREE from 'three';
import { WORLD, heightAt, mulberry32, isForest } from './world.js';
import { Loop, roar } from './audio.js';
import { spawnSmoke, spawnSparks } from './particles.js';

// La bête : énorme, lente, cachée sous les arbres. Elle avance vers le village.
export const MONSTER_HP = 2; // + la carapace à briser d'abord
export const EMERGE_TIME = 160; // secondes avant que la bête sorte du nid

const skin = new THREE.MeshStandardMaterial({ color: '#2a2433', roughness: 0.9, flatShading: true });
const moss = new THREE.MeshStandardMaterial({ color: '#3b5a3a', roughness: 1, flatShading: true });
const bone = new THREE.MeshStandardMaterial({ color: '#cfc3a6', roughness: 0.7, flatShading: true });
const eyeMat = new THREE.MeshBasicMaterial({ color: '#7dffe0', fog: false }); // percent le brouillard
const eyeGlowMat = new THREE.MeshBasicMaterial({ color: '#3affc8', fog: false, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false });

function lumpy(r, detail, seed, amp = 0.18) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const rng = mulberry32(seed);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const cache = new Map();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
    if (!cache.has(k)) cache.set(k, 1 + (rng() - 0.5) * amp * 2);
    v.multiplyScalar(cache.get(k));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export class Monster {
  constructor(scene, fx) {
    this.fx = fx;
    this.root = new THREE.Group();
    scene.add(this.root);
    const body = new THREE.Group(); this.root.add(body); this.body = body;

    // corps massif
    const torso = new THREE.Mesh(lumpy(4.2, 1, 3), skin); torso.scale.set(1.0, 0.75, 1.45); torso.position.y = 5.6; body.add(torso);
    const hump = new THREE.Mesh(lumpy(3.0, 1, 5), skin); hump.position.set(0, 7.6, 1.4); body.add(hump);
    // mousse et arbustes sur le dos (il se fond dans la forêt)
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(lumpy(0.9 + Math.random() * 0.8, 0, 10 + i, 0.3), moss);
      const a = Math.random() * Math.PI * 2;
      m.position.set(Math.cos(a) * 2.2, 8.4 + Math.random() * 1.2, Math.sin(a) * 3 + 0.8);
      body.add(m);
    }
    // piques osseuses
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.2, 5), bone);
      s.position.set(0, 8.8 - i * 0.25, 2.6 - i * 1.1); s.rotation.x = -0.5; body.add(s);
    }
    // carapace : plaques sombres et luisantes sur le dos (cassée par un obus perforant)
    this.armor = new THREE.Group(); body.add(this.armor);
    const plateMat = new THREE.MeshStandardMaterial({ color: '#2c3036', metalness: 0.5, roughness: 0.35, flatShading: true });
    for (let i = 0; i < 7; i++) for (const sx of [-1, 1]) {
      const pl = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5, 0), plateMat);
      pl.scale.set(1.3, 0.35, 1.1); pl.position.set(sx * (1.4 + Math.sin(i) * 0.3), 7.4 + Math.sin(i * 0.9) * 0.4, 3.2 - i * 1.25);
      pl.rotation.set(0.2, i, sx * 0.55); this.armor.add(pl);
    }
    // tête basse
    const head = new THREE.Group(); head.position.set(0, 4.6, -5.6); body.add(head); this.head = head;
    const skull = new THREE.Mesh(lumpy(2.2, 1, 7), skin); skull.scale.set(1.15, 0.8, 1.2); head.add(skull);
    const jaw = new THREE.Mesh(lumpy(1.7, 0, 8), skin); jaw.scale.set(1.1, 0.5, 1.1); jaw.position.set(0, -1.1, -0.6); head.add(jaw); this.jaw = jaw;
    for (const sx of [-1, 1]) {
      const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.25, 1.8, 5), bone);
      tusk.position.set(sx * 1.2, -1.0, -1.6); tusk.rotation.set(-2.3, 0, sx * 0.3); head.add(tusk);
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.4, 2.6, 5), bone);
      horn.position.set(sx * 1.4, 1.2, 0.4); horn.rotation.set(0.9, 0, -sx * 0.5); head.add(horn);
    }
    // yeux lumineux (6, comme une araignée) — visibles dans le brouillard
    this.eyes = [];
    for (const [x, y, s] of [[-0.75, 0.35, 0.32], [0.75, 0.35, 0.32], [-1.25, 0.65, 0.2], [1.25, 0.65, 0.2], [-0.45, 0.85, 0.15], [0.45, 0.85, 0.15]]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(s, 8, 6), eyeMat.clone());
      e.position.set(x, y, -2.25); head.add(e); this.eyes.push(e);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(s * 3.2, 10, 8), eyeGlowMat); glow.position.copy(e.position); head.add(glow);
      this.eyeGlows = this.eyeGlows || []; this.eyeGlows.push(glow);
    }
    this.eyeLight = new THREE.PointLight('#5affd6', 60, 30, 2); this.eyeLight.position.set(0, 0.5, -3.5); head.add(this.eyeLight);

    // pattes
    this.legs = [];
    for (const [x, z] of [[-3, -3.2], [3, -3.2], [-3.2, 3.4], [3.2, 3.4]]) {
      const leg = new THREE.Group(); leg.position.set(x, 4.8, z); body.add(leg);
      const up = new THREE.Mesh(lumpy(1.2, 0, 20), skin); up.scale.set(1, 2.2, 1); up.position.y = -1.6; leg.add(up);
      const foot = new THREE.Mesh(lumpy(1.1, 0, 21), skin); foot.scale.set(1.2, 0.6, 1.5); foot.position.set(0, -4.2, -0.3); leg.add(foot);
      for (let c = -1; c <= 1; c++) {
        const claw = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.8, 4), bone);
        claw.position.set(c * 0.5, -4.4, -1.6); claw.rotation.x = -1.6; leg.add(claw);
      }
      this.legs.push(leg);
    }
    body.traverse((o) => { if (o.isMesh) o.castShadow = true; });

    this.buildNest(scene);
    this.growl = new Loop('growl', this.root.position);
    this.reset();
  }

  buildNest(scene) {
    // le nid : cratère de roches, fissures lumineuses, spores qui montent
    const n = new THREE.Group(); scene.add(n); this.nest = n;
    const rock = new THREE.MeshStandardMaterial({ color: '#3b3440', roughness: 1, flatShading: true });
    const crackMat = new THREE.MeshBasicMaterial({ color: '#5affd6' });
    this.crackMat = crackMat;
    const mound = new THREE.Mesh(new THREE.CylinderGeometry(9, 13, 1.6, 14, 1, true), rock); mound.position.y = 0.3; n.add(mound);
    const pit = new THREE.Mesh(new THREE.CircleGeometry(9, 20), new THREE.MeshBasicMaterial({ color: '#05060a' })); pit.rotation.x = -Math.PI / 2; pit.position.y = 0.6; n.add(pit);
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      const r = new THREE.Mesh(lumpy(1.2 + Math.random() * 1.4, 0, 40 + i, 0.3), rock);
      r.position.set(Math.cos(a) * (9.5 + Math.random() * 2), 0.8 + Math.random(), Math.sin(a) * (9.5 + Math.random() * 2));
      r.rotation.set(Math.random(), Math.random(), Math.random()); n.add(r);
    }
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2, len = 4 + Math.random() * 7;
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.05, len), crackMat);
      c.position.set(Math.cos(a) * (9 + len / 2), 0.15, Math.sin(a) * (9 + len / 2)); c.rotation.y = -a + Math.PI / 2; n.add(c);
    }
    // tentacules qui ondulent hors du trou
    this.tendrils = [];
    for (let i = 0; i < 6; i++) {
      const t = new THREE.Group(); const a = (i / 6) * Math.PI * 2;
      t.position.set(Math.cos(a) * 6, 0.5, Math.sin(a) * 6); n.add(t);
      let parent = t;
      for (let k = 0; k < 5; k++) {
        const seg = new THREE.Mesh(new THREE.ConeGeometry(0.45 - k * 0.07, 1.6, 6), skin); seg.position.y = k === 0 ? 0.8 : 1.4; parent.add(seg); parent = seg;
      }
      this.tendrils.push(t);
    }
    this.nestLight = new THREE.PointLight('#5affd6', 120, 40, 1.8); this.nestLight.position.y = 3; n.add(this.nestLight);
  }

  // choisit l'emplacement du nid, loin du village et du canon
  pickNest() {
    for (let k = 0; k < 400; k++) {
      const x = -420 + Math.random() * 840, z = -420 + Math.random() * 440;
      const dv = Math.hypot(WORLD.village.x - x, WORLD.village.z - z);
      const dc = Math.hypot(WORLD.cannon.x - x, WORLD.cannon.z - z);
      if (dv > 420 && dv < 620 && dc > 260 && isForest(x, z)) return new THREE.Vector3(x, heightAt(x, z), z);
    }
    return new THREE.Vector3(-150, heightAt(-150, -300), -300);
  }

  get inNest() { return this.phase === 'nest'; }

  reset(opts = {}) {
    this.hp = MONSTER_HP;
    this.alive = true; this.dying = 0;
    this.speed = opts.speed || 1.6; // m/s : lent… mais il s'arrête parfois pour fouiller le sol
    this.phase = 'nest'; this.emergeT = opts.emerge || EMERGE_TIME;
    this.armored = true; this.armor.visible = true;
    this.pauseT = 0; this.nextPause = 40 + Math.random() * 20; this.stepAcc = 0; this.stepSide = 1;
    this.nestPos = opts.nest ? new THREE.Vector3(opts.nest.x, heightAt(opts.nest.x, opts.nest.z), opts.nest.z) : this.pickNest();
    this.nest.position.copy(this.nestPos); this.nest.visible = true;
    this.crackMat.color.set('#5affd6'); this.nestLight.intensity = 120;
    this.tendrils.forEach((t) => (t.visible = true));
    const x = this.nestPos.x, z = this.nestPos.z;
    this.pos = new THREE.Vector3(x, heightAt(x, z), z);
    this.heading = 0; this.walkT = 0; this.hurtT = 0; this.wanderT = 0; this.wander = 0;
    this.root.visible = true;
    this.root.position.copy(this.pos);
    this.body.rotation.set(0, 0, 0); this.body.position.set(0, -18, 0);
    this.heading = Math.atan2(-(WORLD.village.x - x), -(WORLD.village.z - z));
    this.root.rotation.y = this.heading;
    this.eyes.forEach((e) => e.material.color.set('#7dffe0'));
    this.eyeLight.intensity = 60;
    eyeGlowMat.opacity = 0.22;
  }

  // distance restante jusqu'au village
  distToVillage() { return Math.hypot(WORLD.village.x - this.pos.x, WORLD.village.z - this.pos.z) - WORLD.village.radius; }

  // obus tombé dans le nid avant la sortie : la bête est ensevelie
  destroyNest() {
    if (!this.alive) return;
    this.alive = false; this.hp = 0; this.phase = 'buried'; this.dying = 0;
    roar(this.nestPos.clone().setY(this.nestPos.y + 3));
    this.crackMat.color.set('#1a2422'); this.nestLight.intensity = 0;
    this.tendrils.forEach((t) => (t.visible = false));
    this.root.visible = false;
    this.growl.set(0);
    for (let i = 0; i < 4; i++) spawnSmoke(this.fx.smoke, this.nestPos.clone().add(new THREE.Vector3(0, 2, 0)), 20, { spread: 6, up: 3, size: 6, life: 8, color: '#3a3532', alpha: 0.5 });
  }

  // obus perforant : la carapace vole en éclats
  breakArmor() {
    if (!this.armored) return;
    this.armored = false; this.armor.visible = false; this.hurtT = 1.5;
    roar(this.root.position.clone().setY(this.pos.y + 6));
    const p = this.root.position.clone().setY(this.pos.y + 7);
    spawnSparks(this.fx.glow, p, 60, { color: '#d8e0ff', speed: 22, life: 1.4 });
    spawnSmoke(this.fx.smoke, p, 30, { spread: 3, up: 3, size: 3, life: 4, color: '#3a3d44', alpha: 0.5 });
  }

  snapshot() {
    return { ph: this.phase, x: +this.pos.x.toFixed(1), z: +this.pos.z.toFixed(1), h: +this.heading.toFixed(3), hp: this.hp, ar: this.armored ? 1 : 0, e: +this.emergeT.toFixed(1), al: this.alive ? 1 : 0, dy: this.dying > 0 ? 1 : 0, pa: +this.pauseT.toFixed(1), nx: +this.nestPos.x.toFixed(1), nz: +this.nestPos.z.toFixed(1), sp: this.speed };
  }
  // CLIENT : applique l'état de l'hôte
  applySnapshot(m) {
    if (Math.abs(m.nx - this.nestPos.x) > 0.5 || Math.abs(m.nz - this.nestPos.z) > 0.5 || (this.phase === 'buried' && m.ph === 'nest') || (!this.alive && m.al)) {
      this.reset({ nest: { x: m.nx, z: m.nz }, speed: m.sp, emerge: m.e });
    }
    if (this.phase === 'nest' && m.ph === 'walk') { this.emergeT = 0; }
    if (m.ph === 'buried' && this.phase !== 'buried') this.destroyNest();
    this.net = m; this.speed = m.sp; this.pauseT = m.pa;
    if (this.phase === 'nest') this.emergeT = m.e;
    if (this.armored && !m.ar) this.breakArmor();
    if (m.hp < this.hp && this.alive) { this.hp = m.hp + 1; this.hit(1); }
    this.hp = m.hp;
    if (!m.al && this.alive && m.dy) { this.alive = false; this.dying = 0.0001; }
  }

  hit(damage) {
    if (!this.alive) return;
    this.hp -= damage;
    this.hurtT = 1.2;
    roar(this.root.position.clone().setY(this.pos.y + 6));
    spawnSparks(this.fx.glow, this.root.position.clone().setY(this.pos.y + 6), 30, { color: '#7dffe0', speed: 18 });
    if (this.hp <= 0) { this.alive = false; this.dying = 0.0001; }
    else this.speed += 0.35; // furieuse, elle accélère
  }

  update(dt, t) {
    // le nid vit tant que la bête n'est pas sortie
    if (this.nest.visible && this.phase !== 'buried') {
      this.tendrils.forEach((td, i) => { td.rotation.x = Math.sin(t * 0.8 + i) * 0.4; td.rotation.z = Math.cos(t * 0.6 + i * 2) * 0.4; });
      this.nestLight.intensity = 100 + 40 * Math.sin(t * 2.1);
      if (Math.random() < dt * 6) this.fx.glow.emit({ pos: this.nestPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 14, 1, (Math.random() - 0.5) * 14)), vel: new THREE.Vector3(0, 1.5 + Math.random() * 2, 0), life: 4, size: 0.4, color: new THREE.Color('#5affd6'), alpha: 0.8, drag: 0.1 });
    }
    if (this.phase === 'nest') {
      this.emergeT -= dt;
      const rise = Math.max(0, 1 - this.emergeT / 25); // les 25 dernières secondes, elle remonte
      this.body.position.y = -18 + rise * 18 + (rise > 0 ? Math.sin(t * 30) * 0.15 * rise : 0);
      if (rise > 0 && Math.random() < dt * 8) spawnSmoke(this.fx.smoke, this.nestPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 12, 1, (Math.random() - 0.5) * 12)), 1, { spread: 2, up: 3, size: 3, life: 3, color: '#5e5040', alpha: 0.45 });
      this.head.rotation.x = -0.5 * rise;
      this.growl.move(this.nestPos.clone().setY(this.nestPos.y + 2));
      this.growl.set(0.5 + 0.4 * Math.max(0, Math.sin(t * 0.4)) + rise * 0.4, 32 + Math.sin(t * 0.7) * 5);
      if (this.emergeT <= 0) {
        this.phase = 'walk';
        this.body.position.y = 0;
        roar(this.root.position.clone().setY(this.pos.y + 6));
        this.fx.shake?.(0.6);
        spawnSmoke(this.fx.smoke, this.nestPos.clone().add(new THREE.Vector3(0, 2, 0)), 60, { spread: 8, up: 5, size: 6, life: 6, color: '#5e5040', alpha: 0.5 });
        this.tendrils.forEach((td) => (td.visible = false));
        this.crackMat.color.set('#1f3a34');
      }
      return;
    }
    if (!this.root.visible) return;
    if (this.dying > 0) {
      this.dying += dt;
      const k = Math.min(1, this.dying / 3);
      this.body.rotation.z = k * 1.35; this.body.position.y = -k * 2.2;
      const c = new THREE.Color('#7dffe0').lerp(new THREE.Color('#111'), k);
      this.eyes.forEach((e) => e.material.color.copy(c));
      this.eyeLight.intensity = 60 * (1 - k);
      eyeGlowMat.opacity = 0.22 * (1 - k);
      this.growl.set(0.0);
      if (this.dying < 3 && Math.random() < 0.6) spawnSmoke(this.fx.smoke, this.root.position.clone().add(new THREE.Vector3(0, 2, 0)), 1, { spread: 5, up: 1, size: 5, life: 4, color: '#5c5248', alpha: 0.4 });
      return;
    }
        // en ligne droite vers le village
    if (!this.remote) {
      const goal = Math.atan2(-(WORLD.village.x - this.pos.x), -(WORLD.village.z - this.pos.z));
      let d = goal - this.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heading += THREE.MathUtils.clamp(d, -0.15 * dt, 0.15 * dt);
    }
    // pauses régulières : elle fouille le sol (le moment idéal pour tirer)
    if (!this.remote) {
      if (this.pauseT > 0) this.pauseT -= dt;
      else { this.nextPause -= dt; if (this.nextPause <= 0) { this.pauseT = 12; this.nextPause = 40 + Math.random() * 20; } }
    } else this.pauseT = Math.max(0, this.pauseT - dt);
    const paused = this.pauseT > 0;
    const sp = paused ? 0 : this.speed * (this.hurtT > 0 ? 0.3 : 1);
    if (this.remote && this.net) {
      // suit la position de l'hôte (en anticipant un peu)
      const tx = this.net.x, tz = this.net.z;
      this.pos.x += (tx - this.pos.x) * Math.min(1, dt * 2); this.pos.z += (tz - this.pos.z) * Math.min(1, dt * 2);
      let dh = this.net.h - this.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); this.heading += dh * Math.min(1, dt * 3);
      this.net.x += -Math.sin(this.net.h) * sp * dt; this.net.z += -Math.cos(this.net.h) * sp * dt;
    } else {
      this.pos.x += -Math.sin(this.heading) * sp * dt;
      this.pos.z += -Math.cos(this.heading) * sp * dt;
    }
    // empreintes
    this.stepAcc += sp * dt;
    if (this.stepAcc > 2.8) { this.stepAcc = 0; this.stepSide *= -1; this.onStep?.(this.pos, this.heading, this.stepSide); }
    if (paused && Math.random() < dt * 4) {
      const p = new THREE.Vector3(0, 0.5, -7); this.root.localToWorld(p);
      spawnSmoke(this.fx.smoke, p, 2, { spread: 1.5, up: 1.2, size: 2, life: 2.5, color: '#5e5040', alpha: 0.4 });
    }
    this.pos.y = heightAt(this.pos.x, this.pos.z);
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.heading;

    // marche lourde
    this.walkT += dt * sp * 0.9;
    const w = this.walkT;
    this.legs.forEach((l, i) => { l.rotation.x = Math.sin(w + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.35; });
    this.body.position.y = Math.abs(Math.sin(w)) * 0.35;
    this.body.rotation.z = Math.sin(w) * 0.04;
    this.head.rotation.y = Math.sin(t * 0.3) * 0.35;
    this.head.rotation.x = Math.sin(t * 0.5) * 0.08 + (this.hurtT > 0 ? -0.4 : 0) + (paused ? 0.45 + Math.sin(t * 6) * 0.1 : 0);
    this.jaw.position.y = -1.1 - (Math.sin(t * 0.8) * 0.5 + 0.5) * 0.25 - (this.hurtT > 0 ? 0.5 : 0);
    this.hurtT = Math.max(0, this.hurtT - dt);
    // yeux qui pulsent
    const pulse = 0.75 + 0.25 * Math.sin(t * 2.3);
    this.eyeLight.intensity = 60 * pulse;
    // souffle chaud dans l'air froid
    if (Math.random() < dt * 1.5) {
      const p = new THREE.Vector3(0, 3.6, -8); this.root.localToWorld(p);
      spawnSmoke(this.fx.smoke, p, 3, { spread: 0.5, up: 0.4, size: 1.6, life: 2.5, color: '#aab3c4', alpha: 0.25 });
    }
    // grondement 3D (plus fort par moments)
    this.growl.move(this.root.position.clone().setY(this.pos.y + 5));
    this.growl.set(0.55 + 0.35 * Math.max(0, Math.sin(t * 0.4)), 36 + Math.sin(t * 0.7) * 6);
  }
}
