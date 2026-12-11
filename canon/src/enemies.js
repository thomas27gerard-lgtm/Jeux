import * as THREE from 'three';
import { heightAt } from './world.js';
import { spawnSparks } from './particles.js';
import { boom } from './audio.js';

// Ennemis volants rouge vif : ils sortent du nid / de la bête et foncent sur
// les joueurs dans la forêt. Ils brillent dans le brouillard : le tireur d'élite
// les voit depuis la colline.

const bodyMat = new THREE.MeshBasicMaterial({ color: '#ff2a1a', fog: false });
const glowMat = new THREE.MeshBasicMaterial({ color: '#ff3a20', fog: false, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false });
const wingMat = new THREE.MeshBasicMaterial({ color: '#b3140c', fog: false, side: THREE.DoubleSide });
const eyeMat = new THREE.MeshBasicMaterial({ color: '#fff2a0', fog: false });

function flyerModel() {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 0), bodyMat); b.scale.set(1, 0.8, 1.4); g.add(b);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 8), glowMat); g.add(glow);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), eyeMat); eye.position.set(0, 0.15, -0.85); g.add(eye);
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.4, 2.6, 0.2, 0.3, 0, 0, 0.8], 3));
  wingGeo.computeVertexNormals();
  const wings = [-1, 1].map((s) => { const w = new THREE.Mesh(wingGeo, wingMat); w.scale.x = s; g.add(w); return w; });
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.25, 1.4, 4), bodyMat); tail.rotation.x = Math.PI / 2; tail.position.z = 1.3; g.add(tail);
  g.userData.wings = wings;
  return g;
}

let nextId = 1;
const v3 = new THREE.Vector3();

export class Flyers {
  constructor(scene, fx) {
    this.scene = scene; this.fx = fx;
    this.list = [];
    this.timer = 25;
  }

  reset() { this.list.forEach((f) => f.mesh.removeFromParent()); this.list = []; this.timer = 25; }

  spawn(from, targetSlot, id = nextId++) {
    const m = flyerModel();
    const p = from.clone(); p.y = heightAt(p.x, p.z) + 4;
    m.position.copy(p);
    this.scene.add(m);
    const f = { id, mesh: m, targetSlot, vel: new THREE.Vector3(0, 8, 0), t: Math.random() * 10, state: 'rise', goal: new THREE.Vector3() };
    this.list.push(f);
    return f;
  }

  // HÔTE : ctx = { origin, targets: [{slot, pos, lit}], lures: [Vector3], rate, onHit(slot, pos) }
  update(dt, ctx) {
    const { origin, targets, lures = [], rate = 1, max = 4, onHit } = ctx;
    if (origin && targets.length) {
      this.timer -= dt * rate;
      if (this.timer <= 0 && this.list.length < max) {
        this.timer = 18 + Math.random() * 14;
        const n = 1 + (Math.random() < 0.4 ? 1 : 0);
        for (let i = 0; i < n; i++) {
          // les joueurs éclairés (phares, laser) attirent les volants
          const w = targets.map((t) => (t.lit ? 3 : 1)); const tot = w.reduce((a, b) => a + b, 0);
          let r = Math.random() * tot, k = 0; while (r > w[k]) { r -= w[k]; k++; }
          this.spawn(origin.clone().add(new THREE.Vector3((Math.random() - 0.5) * 10, 0, (Math.random() - 0.5) * 10)), targets[Math.min(k, targets.length - 1)].slot);
        }
      }
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      f.t += dt;
      const m = f.mesh;
      // une fusée éclairante proche les attire : ils tournent autour
      const lure = lures.find((l) => l.distanceTo(m.position) < 260);
      const tgt = targets.find((t) => t.slot === f.targetSlot);
      if (!tgt && !lure) { f.state = 'cruise'; }
      const goal = lure ? lure : tgt ? tgt.pos : (origin || m.position);
      const toT = v3.subVectors(goal, m.position);
      const hd = Math.hypot(toT.x, toT.z);
      let desired;
      const canopy = heightAt(m.position.x, m.position.z) + 34; // au-dessus des arbres
      if (lure) {
        const a = f.t * 0.8 + f.id;
        desired = new THREE.Vector3(lure.x + Math.cos(a) * 18 - m.position.x, lure.y - 4 - m.position.y, lure.z + Math.sin(a) * 18 - m.position.z).multiplyScalar(0.8);
        f.state = 'cruise';
      } else if (f.state === 'rise') {
        desired = new THREE.Vector3(toT.x, 0, toT.z).normalize().multiplyScalar(6).setY(10);
        if (m.position.y > canopy - 4) f.state = 'cruise';
      } else if (f.state === 'cruise' || !tgt) {
        desired = new THREE.Vector3(toT.x, 0, toT.z).normalize().multiplyScalar(15);
        desired.y = (canopy + Math.sin(f.t * 2) * 3 - m.position.y) * 1.5;
        if (tgt && hd < 35) f.state = 'dive';
      } else {
        desired = toT.clone().add(new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(22);
      }
      f.vel.lerp(desired, Math.min(1, dt * 2.2));
      m.position.addScaledVector(f.vel, dt);
      this.animate(f, dt);
      if (tgt && f.state === 'dive' && m.position.distanceTo(v3.copy(tgt.pos).add(new THREE.Vector3(0, 1, 0))) < 2.6) {
        onHit?.(tgt.slot, m.position.clone());
        this.killAt(i, false);
        continue;
      }
      if (f.t > 90) this.killAt(i, false);
    }
  }

  animate(f, dt) {
    const m = f.mesh;
    m.lookAt(v3.copy(m.position).add(f.vel));
    const flap = Math.sin(f.t * 16) * 0.7;
    m.userData.wings[0].rotation.z = flap; m.userData.wings[1].rotation.z = -flap;
    if (Math.random() < 0.7) this.fx.glow.emit({ pos: m.position.clone(), vel: new THREE.Vector3(), life: 0.6, size: 1.0, grow: -1.2, color: new THREE.Color('#ff3020'), alpha: 0.7, drag: 0 });
  }

  snapshot() { return this.list.map((f) => [f.id, +f.mesh.position.x.toFixed(1), +f.mesh.position.y.toFixed(1), +f.mesh.position.z.toFixed(1), +f.vel.x.toFixed(1), +f.vel.y.toFixed(1), +f.vel.z.toFixed(1)]); }
  // CLIENT : suit l'état envoyé par l'hôte
  applySnapshot(arr) {
    const seen = new Set();
    for (const [id, x, y, z, vx, vy, vz] of arr) {
      seen.add(id);
      let f = this.list.find((e) => e.id === id);
      if (!f) { f = this.spawn(new THREE.Vector3(x, 0, z), -1, id); f.mesh.position.set(x, y, z); }
      f.net = new THREE.Vector3(x, y, z); f.vel.set(vx, vy, vz);
    }
    for (let i = this.list.length - 1; i >= 0; i--) if (!seen.has(this.list[i].id)) { this.list[i].mesh.removeFromParent(); this.list.splice(i, 1); }
  }
  updateRemote(dt) {
    for (const f of this.list) {
      f.t += dt;
      if (f.net) { f.net.addScaledVector(f.vel, dt); f.mesh.position.lerp(f.net, Math.min(1, dt * 8)); }
      this.animate(f, dt);
    }
  }

  kill(id, byShot = true) { const i = this.list.findIndex((f) => f.id === id); if (i >= 0) this.killAt(i, byShot); return i >= 0; }
  killAt(i, byShot = true) {
    const f = this.list[i];
    spawnSparks(this.fx.glow, f.mesh.position, byShot ? 50 : 30, { color: '#ff4a2a', speed: 18, life: 1.2, size: 0.5 });
    if (byShot) boom(f.mesh.position, this.fx.listener(), { big: 0.25 });
    f.mesh.removeFromParent();
    this.list.splice(i, 1);
  }
  // obus shrapnel : tout ce qui est dans le rayon
  inRadius(p, r) { return this.list.filter((f) => f.mesh.position.distanceTo(p) < r).map((f) => f.id); }

  // test rayon / sphère (fusil)
  raycast(origin, dir, range = 1200, radius = 2.2) {
    let best = null, bt = range;
    const oc = new THREE.Vector3();
    for (const f of this.list) {
      oc.subVectors(f.mesh.position, origin);
      const t = oc.dot(dir);
      if (t < 0 || t > bt) continue;
      const d2 = oc.lengthSq() - t * t;
      if (d2 < radius * radius) { bt = t; best = f.id; }
    }
    return best != null ? { id: best, dist: bt } : null;
  }
}

// ---------------------------------------------------------------------------
// Rampants : meute de petites créatures au ras du sol (yeux orange).
const crawlMat = new THREE.MeshStandardMaterial({ color: '#1a1512', roughness: 0.9, flatShading: true });
const crawlEye = new THREE.MeshBasicMaterial({ color: '#ff9a2a', fog: false });
function crawlerModel() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), crawlMat); body.scale.set(1, 0.55, 1.5); body.position.y = 0.45; g.add(body);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), crawlEye); e.position.set(s * 0.16, 0.6, -0.7); g.add(e); }
  const legs = [];
  for (let i = 0; i < 6; i++) {
    const s = i < 3 ? -1 : 1, k = i % 3;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.06), crawlMat); leg.geometry.translate(0.35 * s, 0, 0);
    leg.position.set(s * 0.25, 0.42, -0.4 + k * 0.4); g.add(leg); legs.push(leg);
  }
  const spikes = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.5, 4), crawlMat); spikes.position.set(0, 0.8, 0.1); g.add(spikes);
  g.userData.legs = legs;
  return g;
}

export class Crawlers {
  constructor(scene, fx) { this.scene = scene; this.fx = fx; this.list = []; this.timer = 40; }
  reset() { this.list.forEach((c) => c.mesh.removeFromParent()); this.list = []; this.timer = 40; }
  spawn(x, z, id = nextId++) {
    const m = crawlerModel(); m.position.set(x, heightAt(x, z), z); this.scene.add(m);
    const c = { id, mesh: m, h: 0, t: Math.random() * 10, cool: 0, speed: 3.0 + Math.random() * 0.8 };
    this.list.push(c); return c;
  }
  // HÔTE : ctx = { origin, targets:[{slot,pos}], village:{x,z,r}, rate, onHit(slot,pos), onVillage() }
  update(dt, ctx) {
    const { origin, targets, village, rate = 0, onHit, onVillage, max = 24 } = ctx;
    if (origin && rate > 0) {
      this.timer -= dt * rate;
      if (this.timer <= 0 && this.list.length < max) {
        this.timer = 45 + Math.random() * 20;
        const n = 5 + Math.floor(Math.random() * 4);
        for (let i = 0; i < n; i++) this.spawn(origin.x + (Math.random() - 0.5) * 14, origin.z + (Math.random() - 0.5) * 14);
      }
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i], p = c.mesh.position;
      // vise le joueur le plus proche (< 120 m), sinon le village
      let goal = null, best = 120;
      for (const t of targets) { const d = Math.hypot(t.pos.x - p.x, t.pos.z - p.z); if (d < best) { best = d; goal = t; } }
      const gx = goal ? goal.pos.x : village.x, gz = goal ? goal.pos.z : village.z;
      const want = Math.atan2(-(gx - p.x), -(gz - p.z));
      let d = want - c.h; d = Math.atan2(Math.sin(d), Math.cos(d));
      c.h += THREE.MathUtils.clamp(d, -3 * dt, 3 * dt) + Math.sin(c.t * 3 + c.id) * 0.6 * dt;
      p.x += -Math.sin(c.h) * c.speed * dt; p.z += -Math.cos(c.h) * c.speed * dt;
      this.animate(c, dt);
      c.cool -= dt;
      if (goal && best < 1.6 && c.cool <= 0) { c.cool = 1.5; onHit?.(goal.slot, p.clone()); }
      if (Math.hypot(village.x - p.x, village.z - p.z) < village.r) { onVillage?.(); this.killAt(i, false); }
    }
  }
  animate(c, dt) {
    c.t += dt;
    const m = c.mesh; m.position.y = heightAt(m.position.x, m.position.z); m.rotation.y = c.h;
    m.userData.legs.forEach((l, k) => (l.rotation.y = Math.sin(c.t * 14 + k * 1.3) * 0.4));
  }
  snapshot() { return this.list.map((c) => [c.id, +c.mesh.position.x.toFixed(1), +c.mesh.position.z.toFixed(1), +c.h.toFixed(2)]); }
  applySnapshot(arr) {
    const seen = new Set();
    for (const [id, x, z, h] of arr) {
      seen.add(id);
      let c = this.list.find((e) => e.id === id);
      if (!c) c = this.spawn(x, z, id);
      c.net = { x, z }; c.h = h;
    }
    for (let i = this.list.length - 1; i >= 0; i--) if (!seen.has(this.list[i].id)) { this.list[i].mesh.removeFromParent(); this.list.splice(i, 1); }
  }
  updateRemote(dt) {
    for (const c of this.list) {
      if (c.net) { c.net.x += -Math.sin(c.h) * c.speed * dt; c.net.z += -Math.cos(c.h) * c.speed * dt; c.mesh.position.x += (c.net.x - c.mesh.position.x) * Math.min(1, dt * 8); c.mesh.position.z += (c.net.z - c.mesh.position.z) * Math.min(1, dt * 8); }
      this.animate(c, dt);
    }
  }
  inRadius(p, r) { return this.list.filter((c) => Math.hypot(c.mesh.position.x - p.x, c.mesh.position.z - p.z) < r).map((c) => c.id); }
  kill(id, byShot = true) { const i = this.list.findIndex((c) => c.id === id); if (i >= 0) this.killAt(i, byShot); return i >= 0; }
  killAt(i, byShot = true) {
    const c = this.list[i];
    spawnSparks(this.fx.glow, c.mesh.position.clone().setY(c.mesh.position.y + 0.5), byShot ? 25 : 12, { color: '#ff9a2a', speed: 10, life: 0.8, size: 0.4 });
    c.mesh.removeFromParent(); this.list.splice(i, 1);
  }
  raycast(origin, dir, range = 1200) {
    let best = null, bt = range; const oc = new THREE.Vector3();
    for (const c of this.list) {
      oc.copy(c.mesh.position).setY(c.mesh.position.y + 0.5).sub(origin);
      const t = oc.dot(dir); if (t < 0 || t > bt) continue;
      if (oc.lengthSq() - t * t < 1.0) { bt = t; best = c.id; }
    }
    return best != null ? { id: best, dist: bt } : null;
  }
}
