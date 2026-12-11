import * as THREE from 'three';
import { WORLD, heightAt, plateauHeight, surfaceHeight, inWater } from './world.js';
import { Loop } from './audio.js';
import { spawnSmoke } from './particles.js';
import { makeBeam } from './lights.js';

// Le quad de l'éclaireur : petit, nerveux, phares puissants.
const paint = new THREE.MeshStandardMaterial({ color: '#d7782a', roughness: 0.5, metalness: 0.2, flatShading: true });
const black = new THREE.MeshStandardMaterial({ color: '#1d1d1f', roughness: 0.8, flatShading: true });
const metal = new THREE.MeshStandardMaterial({ color: '#8b9094', roughness: 0.4, metalness: 0.8 });
const tire = new THREE.MeshStandardMaterial({ color: '#232224', roughness: 0.95, flatShading: true });
const headMat = new THREE.MeshBasicMaterial({ color: '#fff6d8' });
const tailMat = new THREE.MeshBasicMaterial({ color: '#ff2a2a' });
const suitMat = new THREE.MeshStandardMaterial({ color: '#3a6ea5', roughness: 0.8, flatShading: true });
const skinMat = new THREE.MeshStandardMaterial({ color: '#d8a37f', roughness: 0.8, flatShading: true });

const WHEELS = [[-0.72, -0.85], [0.72, -0.85], [-0.75, 0.8], [0.75, 0.8]]; // x, z (avant = -z)

export class Quad {
  constructor(scene, fx, trunkGrid) {
    this.fx = fx; this.grid = trunkGrid;
    this.root = new THREE.Group(); scene.add(this.root);
    const body = new THREE.Group(); body.position.y = 0.55; this.root.add(body); this.body = body;
    const m = (g, mat, x, y, z) => { const o = new THREE.Mesh(g, mat); o.position.set(x, y, z); o.castShadow = true; body.add(o); return o; };
    m(new THREE.BoxGeometry(0.9, 0.35, 1.9), black, 0, 0.1, 0);
    m(new THREE.BoxGeometry(1.25, 0.18, 0.75), paint, 0, 0.42, -0.75); // garde-boue avant
    m(new THREE.BoxGeometry(1.3, 0.18, 0.75), paint, 0, 0.42, 0.8); // garde-boue arrière
    m(new THREE.BoxGeometry(0.75, 0.35, 0.6), paint, 0, 0.45, -0.15); // réservoir
    m(new THREE.BoxGeometry(0.5, 0.15, 0.8), black, 0, 0.62, 0.35); // selle
    m(new THREE.BoxGeometry(1.0, 0.06, 0.4), metal, 0, 0.62, 0.95); // porte-bagages
    m(new THREE.BoxGeometry(0.6, 0.35, 0.3), new THREE.MeshStandardMaterial({ color: '#4e5a3a', flatShading: true }), 0, 0.82, 0.95); // caisse
    // guidon
    this.bars = new THREE.Group(); this.bars.position.set(0, 0.75, -0.55); body.add(this.bars);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.4, 6), metal); stem.position.y = 0.1; this.bars.add(stem);
    const hb = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.85, 6), metal); hb.rotation.z = Math.PI / 2; hb.position.y = 0.3; this.bars.add(hb);
    // phares
    for (const sx of [-0.28, 0.28]) {
      const h = m(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 10), headMat, sx, 0.45, -1.13); h.rotation.x = Math.PI / 2;
      const t = m(new THREE.BoxGeometry(0.14, 0.07, 0.03), tailMat, sx * 1.6, 0.45, 1.18);
    }
    // pilote
    const rider = new THREE.Group(); rider.position.set(0, 0.7, 0.25); body.add(rider); this.rider = rider;
    const r = (g, mat, x, y, z, rx = 0) => { const o = new THREE.Mesh(g, mat); o.position.set(x, y, z); o.rotation.x = rx; rider.add(o); return o; };
    r(new THREE.BoxGeometry(0.45, 0.6, 0.3), suitMat, 0, 0.45, 0, -0.25);
    r(new THREE.SphereGeometry(0.17, 10, 8), skinMat, 0, 0.92, -0.08);
    r(new THREE.SphereGeometry(0.2, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), paint, 0, 0.95, -0.08); // casque
    for (const sx of [-1, 1]) {
      r(new THREE.BoxGeometry(0.11, 0.45, 0.11), suitMat, sx * 0.27, 0.5, -0.38, -1.1);
      r(new THREE.BoxGeometry(0.14, 0.5, 0.14), suitMat, sx * 0.2, 0.05, -0.2, -1.4);
    }
    // roues
    this.wheels = [];
    const wGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.3, 12); wGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.32, 6); hubGeo.rotateZ(Math.PI / 2);
    for (const [x, z] of WHEELS) {
      const pivot = new THREE.Group(); pivot.position.set(x, 0.34, z); this.root.add(pivot);
      const w = new THREE.Mesh(wGeo, tire); pivot.add(w);
      const hub = new THREE.Mesh(hubGeo, metal); w.add(hub);
      for (let i = 0; i < 6; i++) { // crampons
        const k = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.08), tire); const a = (i / 6) * Math.PI * 2;
        k.position.set(0, Math.cos(a) * 0.34, Math.sin(a) * 0.34); k.rotation.x = a; w.add(k);
      }
      this.wheels.push({ pivot, w, x, z, susp: 0 });
    }
    // phares réels (projecteurs) + faisceaux volumétriques
    this.lights = [];
    for (const sx of [-0.28, 0.28]) {
      const sl = new THREE.SpotLight('#fff1c9', 260, 70, 0.42, 0.45, 1.4);
      sl.position.set(sx, 1.0, -1.15);
      sl.target.position.set(sx * 3, -0.6, -12);
      this.root.add(sl, sl.target);
      this.lights.push(sl);
      const beam = makeBeam({ length: 22, radius: 4.2, color: '#fff1c9', opacity: 0.11 });
      beam.position.set(sx, 1.0, -1.18); beam.lookAt(new THREE.Vector3(sx * 3, -0.6, -12));
      this.root.add(beam); this.lights.push(beam);
    }
    this.headlights = true;

    this.engine = new Loop('engine', new THREE.Vector3());
    this.reset();
  }

  reset() {
    const x = WORLD.cannon.x + 9, z = WORLD.cannon.z - 26;
    this.pos = new THREE.Vector3(x, heightAt(x, z) + 0.5, z);
    this.heading = Math.PI * 0.95; this.speed = 0; this.steer = 0; this.vy = 0;
    this.pitch = 0; this.roll = 0; this.flipped = false; this.flipT = 0;
  }
  engineOff() { this.engine.set(0); }
  unflip() { this.flipped = false; this.roll = 0; this.pitch = 0; this.speed = 0; this.pos.y = surfaceHeight(this.pos.x, this.pos.z) + 0.3; }
  flip() {
    if (this.flipped) return;
    this.flipped = true; this.justFlipped = true; this.speed = 0; this.flipT = 0;
    this.fx.shake?.(0.6);
    spawnSmoke(this.fx.smoke, this.pos.clone().add(new THREE.Vector3(0, 0.5, 0)), 25, { spread: 1.5, up: 1.5, size: 2, life: 2.5, color: '#7b6a55', alpha: 0.45 });
  }
  // état venant du joueur qui conduit
  applyNet(q) { this.net = q; this.headlights !== !!q[7] && this.toggleLights(); if (q[8] && !this.flipped) { this.flipped = true; } if (!q[8] && this.flipped) this.unflip(); }
  remoteUpdate(dt) {
    const q = this.net; if (!q) return;
    const k = Math.min(1, dt * 10);
    const d = Math.hypot(q[0] - this.pos.x, q[2] - this.pos.z);
    if (d > 25) this.pos.set(q[0], q[1], q[2]);
    this.pos.x += (q[0] - this.pos.x) * k; this.pos.y += (q[1] - this.pos.y) * k; this.pos.z += (q[2] - this.pos.z) * k;
    let dh = q[3] - this.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); this.heading += dh * k;
    this.speed = q[4]; this.pitch += (q[5] - this.pitch) * k; this.roll += (q[6] - this.roll) * k; this.steer = q[9] || 0;
    q[0] += -Math.sin(q[3]) * q[4] * dt; q[2] += -Math.cos(q[3]) * q[4] * dt; // anticipe
    this.pose(dt, 0);
    const rev = Math.abs(this.speed) / 19;
    this.engine.move(this.pos);
    this.engine.set(0.1 + rev * 0.12, 32 + rev * 70, 400 + rev * 1400);
  }

  toggleLights() {
    this.headlights = !this.headlights;
    this.lights.forEach((l) => (l.visible = this.headlights));
    headMat.color.set(this.headlights ? '#fff6d8' : '#444');
  }

  update(dt, input, active) {
    if (this.flipped) { active = false; this.speed *= Math.exp(-4 * dt); }
    const fwd = active ? (input.forward ? 1 : 0) - (input.back ? 1 : 0) : 0;
    const str = active ? (input.left ? 1 : 0) - (input.right ? 1 : 0) : 0;
    const boost = active && input.boost ? 1.35 : 1;
    const maxF = 19 * boost, maxB = 6;
    const grounded = this.pos.y <= surfaceHeight(this.pos.x, this.pos.z) + 0.6;
    const wet = inWater(this.pos.x, this.pos.z);
    if (grounded) {
      if (fwd > 0) this.speed += (this.speed < 0 ? 22 : 9 * boost) * dt;
      else if (fwd < 0) this.speed -= (this.speed > 0 ? 22 : 6) * dt;
      else this.speed *= Math.exp(-1.2 * dt);
      // pente : ralentit en montée
      this.speed -= Math.sin(this.pitch) * 7 * dt;
    }
    this.speed = THREE.MathUtils.clamp(this.speed, -maxB, wet ? 4 : maxF);
    if (wet && Math.abs(this.speed) > 1 && Math.random() < dt * 20) this.fx.smoke.emit({ pos: this.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, 0.3, (Math.random() - 0.5) * 2)), vel: new THREE.Vector3((Math.random() - 0.5) * 3, 2.5, (Math.random() - 0.5) * 3), life: 0.8, size: 0.7, grow: 1, color: new THREE.Color('#c8d8ea'), alpha: 0.5, drag: 0.5 });
    this.steer += (str * 0.55 - this.steer) * Math.min(1, dt * 6);
    const turnRate = this.steer * (this.speed / 3.2) * (1 / (1 + Math.abs(this.speed) * 0.04));
    this.heading += turnRate * dt;

    const fx = -Math.sin(this.heading), fz = -Math.cos(this.heading);
    this.pos.x += fx * this.speed * dt; this.pos.z += fz * this.speed * dt;

    // collisions avec les troncs (cercle contre cercle)
    for (const t of this.grid.near(this.pos.x, this.pos.z)) {
      const [tx, tz, tr] = t; if (!tr) continue;
      const dx = this.pos.x - tx, dz = this.pos.z - tz;
      const d = Math.hypot(dx, dz), min = tr + 0.9;
      if (d < min && d > 0.001) {
        this.pos.x = tx + (dx / d) * min; this.pos.z = tz + (dz / d) * min;
        const along = (fx * dx + fz * dz) / d; // choc de face ?
        if (along < -0.3) { if (Math.abs(this.speed) > 14) this.flip(); this.speed *= 0.35; } else this.speed *= 0.97;
      }
    }
    this.extraCollide?.(this.pos, 1.1);
    // le canon et ses sacs de sable
    {
      const dx = this.pos.x - WORLD.cannon.x, dz = this.pos.z - WORLD.cannon.z;
      const d = Math.hypot(dx, dz);
      if (d < 8.4) { this.pos.x = WORLD.cannon.x + dx / d * 8.4; this.pos.z = WORLD.cannon.z + dz / d * 8.4; this.speed *= 0.5; }
    }
    // limites de la carte
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, -480, 480);
    this.pos.z = THREE.MathUtils.clamp(this.pos.z, -480, 480);

    // relief : suit le sol, peut décoller sur une bosse
    const gh = surfaceHeight(this.pos.x, this.pos.z);
    this.vy -= 22 * dt;
    this.pos.y += this.vy * dt;
    if (this.pos.y < gh) {
      if (this.vy < -6) this.fx.shake(Math.min(0.4, -this.vy * 0.03));
      this.pos.y = gh; this.vy = Math.max(0, this.vy);
      // garder l'élan vertical pour sauter sur les crêtes
      const ahead = surfaceHeight(this.pos.x + fx * 1.5, this.pos.z + fz * 1.5);
      this.vy = Math.max(0, (ahead - gh) / 1.5) * Math.abs(this.speed) * 0.8;
    }
    // inclinaison selon le terrain (4 roues)
    const cos = Math.cos(this.heading), sin = Math.sin(this.heading);
    const hAt = (lx, lz) => surfaceHeight(this.pos.x + lx * cos + lz * sin, this.pos.z - lx * sin + lz * cos);
    const hF = (hAt(-0.7, -0.9) + hAt(0.7, -0.9)) / 2, hB = (hAt(-0.7, 0.9) + hAt(0.7, 0.9)) / 2;
    const hL = (hAt(-0.75, -0.9) + hAt(-0.75, 0.9)) / 2, hR = (hAt(0.75, -0.9) + hAt(0.75, 0.9)) / 2;
    const tp = Math.atan2(hF - hB, 1.8), tr = Math.atan2(hL - hR, 1.5);
    const k = Math.min(1, dt * 8);
    this.pitch += (tp - this.pitch) * k; this.roll += (tr - this.roll) * k;
    // trop penché, ou virage serré à pleine vitesse sur une pente : il se retourne
    const tip = Math.abs(this.roll) + Math.abs(this.steer) * this.speed * this.speed / 520;
    if (!this.flipped && grounded && (tip > 1.05 || (Math.abs(this.pitch) > 0.9 && Math.abs(this.speed) > 6))) this.flip();
    this.pose(dt, fwd);
    this.engine.move(this.pos);
    // moteur + poussière
    const rev = Math.abs(this.speed) / maxF;
    this.engine.set(active ? 0.12 + rev * 0.12 : 0.0, 32 + rev * 70 + (fwd !== 0 ? 10 : 0), 400 + rev * 1400);
    if (Math.abs(this.speed) > 6 && grounded && !wet && Math.random() < dt * 30) {
      const p = new THREE.Vector3(0, 0.2, 1.1); this.root.localToWorld(p);
      spawnSmoke(this.fx.smoke, p, 1, { spread: 0.4, up: 0.8, size: 1.2, life: 1.6, color: '#7b6a55', alpha: 0.35 });
    }
  }

  pose(dt, fwd) {
    this.root.position.copy(this.pos);
    this.root.rotation.set(0, 0, 0);
    this.root.rotateY(this.heading); this.root.rotateX(this.pitch); this.root.rotateZ(this.roll);
    if (this.flipped) { this.flipT = Math.min(1, (this.flipT || 0) + dt * 2.5); this.root.rotateZ(Math.PI * this.flipT); this.root.position.y += 1.0 * this.flipT; }

    // roues et suspension
    for (const wh of this.wheels) {
      wh.w.rotation.x -= (this.speed / 0.34) * dt;
      wh.pivot.rotation.y = wh.z < 0 ? this.steer * 0.7 : 0;
    }
    this.bars.rotation.y = this.steer * 0.7;
    this.body.rotation.x = -THREE.MathUtils.clamp((fwd * 0.04) - this.speed * 0.0, -0.05, 0.05);
    this.body.rotation.z = -this.steer * Math.min(1, Math.abs(this.speed) / 10) * 0.12;
    this.rider.rotation.z = this.steer * 0.25 * Math.min(1, Math.abs(this.speed) / 8);
  }
}
