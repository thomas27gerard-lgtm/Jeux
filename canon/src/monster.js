import * as THREE from 'three';
import { WORLD, heightAt, mulberry32 } from './world.js';
import { Loop, roar } from './audio.js';
import { spawnSmoke, spawnSparks } from './particles.js';

// La bête : énorme, lente, cachée sous les arbres. Elle avance vers le village.
export const MONSTER_HP = 3;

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

    this.growl = new Loop('growl', this.root.position);
    this.reset();
  }

  reset() {
    const rng = Math.random;
    this.hp = MONSTER_HP;
    this.alive = true; this.dying = 0;
    this.speed = 1.35; // m/s : lent… mais il ne s'arrête jamais
    const x = -320 + rng() * 380, z = -400 + rng() * 80;
    this.pos = new THREE.Vector3(x, heightAt(x, z), z);
    this.heading = 0; this.walkT = 0; this.hurtT = 0; this.wanderT = 0; this.wander = 0;
    this.root.visible = true;
    this.root.position.copy(this.pos);
    this.body.rotation.set(0, 0, 0); this.body.position.set(0, 0, 0);
    this.eyes.forEach((e) => e.material.color.set('#7dffe0'));
    this.eyeLight.intensity = 60;
    eyeGlowMat.opacity = 0.22;
  }

  // distance restante jusqu'au village
  distToVillage() { return Math.hypot(WORLD.village.x - this.pos.x, WORLD.village.z - this.pos.z) - WORLD.village.radius; }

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
    // direction : vers le village, avec un peu d'errance
    this.wanderT -= dt;
    if (this.wanderT <= 0) { this.wanderT = 6 + Math.random() * 8; this.wander = (Math.random() - 0.5) * 1.3; }
    const goal = Math.atan2(-(WORLD.village.x - this.pos.x), -(WORLD.village.z - this.pos.z)) + this.wander;
    let d = goal - this.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.heading += THREE.MathUtils.clamp(d, -0.15 * dt, 0.15 * dt);
    const sp = this.speed * (this.hurtT > 0 ? 0.3 : 1);
    this.pos.x += -Math.sin(this.heading) * sp * dt;
    this.pos.z += -Math.cos(this.heading) * sp * dt;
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
    this.head.rotation.x = Math.sin(t * 0.5) * 0.08 + (this.hurtT > 0 ? -0.4 : 0);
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
