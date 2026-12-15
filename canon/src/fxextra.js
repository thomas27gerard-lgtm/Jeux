import * as THREE from 'three';
import { heightAt } from './world.js';
import { spawnSmoke, rand } from './particles.js';

// Effets persistants : cratères, empreintes, arbres renversés, fusées éclairantes,
// colonnes de fumée, onde de choc, étoiles filantes.

function radialTex(inner, outer) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  gr.addColorStop(0, inner); gr.addColorStop(0.55, inner); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export class Craters {
  constructor(scene) {
    this.scene = scene; this.list = [];
    this.tex = radialTex('rgba(15,10,6,0.95)', 'rgba(30,22,14,0)');
    this.emberTex = radialTex('rgba(255,120,40,1)', 'rgba(255,60,10,0)');
  }
  add(p, size = 9) {
    const g = new THREE.Group(); g.position.set(p.x, heightAt(p.x, p.z) + 0.08, p.z);
    const geo = new THREE.PlaneGeometry(size * 2, size * 2, 6, 6); geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(p.x + pos.getX(i), p.z + pos.getZ(i)) - heightAt(p.x, p.z) + 0.08);
    const scorch = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    g.add(scorch);
    const embers = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.emberTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 1, fog: false }));
    embers.scale.setScalar(0.45); g.add(embers);
    this.scene.add(g);
    this.list.push({ g, embers, t: 0 });
    if (this.list.length > 24) this.list.shift().g.removeFromParent();
  }
  update(dt, smoke) {
    for (const c of this.list) {
      c.t += dt;
      const k = Math.max(0, 1 - c.t / 90); // les braises rougeoient ~1 min 30
      c.embers.material.opacity = k * (0.65 + 0.35 * Math.sin(c.t * 3 + c.g.position.x));
      c.embers.visible = k > 0;
      if (k > 0 && Math.random() < dt * 1.2 * k) spawnSmoke(smoke, c.g.position.clone().add(new THREE.Vector3(rand(-2, 2), 0.5, rand(-2, 2))), 1, { spread: 0.5, up: 1.2, size: 1.5, life: 4, color: '#4a4440', alpha: 0.3 });
    }
  }
  clear() { this.list.forEach((c) => c.g.removeFromParent()); this.list = []; }
}

// empreintes de la bête (instanciées) + arbres renversés
export class Tracks {
  constructor(scene, forestTrunks) {
    const tex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
      g.fillStyle = 'rgba(20,14,8,0.85)'; g.beginPath(); g.ellipse(32, 38, 16, 20, 0, 0, Math.PI * 2); g.fill();
      for (let i = 0; i < 3; i++) { g.beginPath(); g.ellipse(18 + i * 14, 12, 5, 8, (i - 1) * 0.4, 0, Math.PI * 2); g.fill(); }
      return new THREE.CanvasTexture(c);
    })();
    const geo = new THREE.PlaneGeometry(2.4, 2.8); geo.rotateX(-Math.PI / 2);
    this.max = 400;
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }), this.max);
    this.mesh.count = 0; this.mesh.frustumCulled = false; scene.add(this.mesh);
    this.n = 0; this.trunks = forestTrunks; this.falling = [];
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion();
  }
  step(pos, heading, side) {
    const x = pos.x + Math.cos(heading) * side * 2.2, z = pos.z - Math.sin(heading) * side * 2.2;
    this.q.setFromEuler(new THREE.Euler(0, heading, 0));
    this.m4.compose(new THREE.Vector3(x, heightAt(x, z) + 0.06, z), this.q, new THREE.Vector3(1, 1, 1));
    this.mesh.setMatrixAt(this.n % this.max, this.m4); this.n++;
    this.mesh.count = Math.min(this.max, this.n); this.mesh.instanceMatrix.needsUpdate = true;
    // la bête renverse les arbres sur son passage
    for (const t of this.trunks.near(pos.x, pos.z)) {
      if (!t[3] || t[5]) continue;
      const dx = t[0] - pos.x, dz = t[1] - pos.z;
      if (dx * dx + dz * dz < 25) this.fell(t, heading);
    }
  }
  fell(t, heading) {
    t[5] = true; t[2] = 0; // plus de collision
    const im = t[3], i = t[4];
    const m = new THREE.Matrix4(); im.getMatrixAt(i, m);
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); m.decompose(p, q, s);
    const side = Math.random() < 0.5 ? -1 : 1;
    const axis = new THREE.Vector3(Math.cos(heading + side * 0.6), 0, -Math.sin(heading + side * 0.6));
    this.falling.push({ im, i, p, q, s, axis, t: 0 });
  }
  update(dt) {
    for (let k = this.falling.length - 1; k >= 0; k--) {
      const f = this.falling[k]; f.t += dt;
      const a = Math.min(1, (f.t / 1.8) ** 2) * 1.45;
      const q = new THREE.Quaternion().setFromAxisAngle(f.axis, a).multiply(f.q);
      f.im.setMatrixAt(f.i, new THREE.Matrix4().compose(f.p, q, f.s)); f.im.instanceMatrix.needsUpdate = true;
      if (f.t > 1.8) this.falling.splice(k, 1);
    }
  }
  clear() { this.n = 0; this.mesh.count = 0; }
}

// fusées éclairantes au parachute (tirées au mortier)
export class Flares {
  constructor(scene, halos) {
    this.scene = scene; this.list = [];
    this.tex = radialTex('rgba(255,240,200,1)', 'rgba(255,200,120,0)');
  }
  launch(from, to) {
    const g = new THREE.Group(); this.scene.add(g);
    const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, color: '#fff2cc', blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    core.scale.setScalar(8); g.add(core);
    const chute = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#ddd', side: THREE.DoubleSide }));
    chute.position.y = 3; g.add(chute);
    const light = new THREE.PointLight('#ffe9b0', 0, 260, 1.2); g.add(light);
    const top = Math.max(heightAt(to.x, to.z) + 120, from.y + 60);
    const T = 4.5;
    const vel = new THREE.Vector3((to.x - from.x) / T, (top - from.y + 0.5 * 9.81 * T * T) / T, (to.z - from.z) / T);
    g.position.copy(from);
    this.list.push({ g, core, chute, light, vel, t: 0, phase: 'up', life: 35 });
  }
  get lures() { return this.list.filter((f) => f.phase === 'burn').map((f) => f.g.position); }
  update(dt, smoke) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i]; f.t += dt;
      if (f.phase === 'up') {
        f.vel.y -= 9.81 * dt; f.g.position.addScaledVector(f.vel, dt);
        f.core.scale.setScalar(2); f.chute.visible = false;
        if (f.vel.y < 0) { f.phase = 'burn'; f.t = 0; }
      } else {
        f.g.position.y -= 2.2 * dt; f.g.position.x += Math.sin(f.t * 0.3) * 0.8 * dt;
        f.chute.visible = true;
        const flick = 0.85 + Math.random() * 0.15;
        const k = f.t < 1 ? f.t : Math.min(1, (f.life - f.t) / 4);
        f.light.intensity = 9000 * flick * k; f.core.scale.setScalar(10 * flick * Math.max(0.2, k));
        if (Math.random() < dt * 10) smoke.emit({ pos: f.g.position.clone(), vel: new THREE.Vector3(0, 0.5, 0), life: 5, size: 1.5, grow: 1.5, color: new THREE.Color('#c8c0b0'), alpha: 0.25, drag: 0.4 });
        if (f.t > f.life || f.g.position.y < heightAt(f.g.position.x, f.g.position.z)) { f.g.removeFromParent(); this.list.splice(i, 1); }
      }
    }
  }
  clear() { this.list.forEach((f) => f.g.removeFromParent()); this.list = []; }
}

// colonne de fumée orange (obus fumigène) : visible de loin pendant 40 s
export class SmokeColumns {
  constructor() { this.list = []; }
  add(p) { this.list.push({ p: p.clone(), t: 0 }); }
  update(dt, smoke) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i]; c.t += dt;
      if (Math.random() < dt * 14) smoke.emit({ pos: c.p.clone().add(new THREE.Vector3(rand(-1, 1), 1, rand(-1, 1))), vel: new THREE.Vector3(rand(-0.5, 0.5), 6 + rand(0, 3), rand(-0.5, 0.5)), life: 9, size: 3, grow: 2.2, color: new THREE.Color(Math.random() < 0.5 ? '#ff7a2a' : '#ffa04a'), alpha: 0.55, drag: 0.15 });
      if (c.t > 40) this.list.splice(i, 1);
    }
  }
  clear() { this.list = []; }
}

// onde de choc du canon : anneau qui balaye le brouillard
export class Shockwaves {
  constructor(scene) {
    this.scene = scene; this.list = [];
    this.geo = new THREE.RingGeometry(0.92, 1, 64); this.geo.rotateX(-Math.PI / 2);
  }
  add(p, big = 1) {
    const m = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ color: '#cfd8ff', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.position.copy(p); this.scene.add(m);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false }));
    dome.position.copy(p); this.scene.add(dome);
    this.list.push({ m, dome, t: 0, big });
  }
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i]; s.t += dt;
      const r = 3 + s.t * 340 * s.big;
      s.m.scale.set(r, 1, r); s.m.material.opacity = Math.max(0, 0.35 * (1 - s.t / 0.7));
      s.dome.scale.setScalar(r * 0.6); s.dome.material.opacity = Math.max(0, 0.08 * (1 - s.t / 0.4));
      if (s.t > 0.7) { s.m.removeFromParent(); s.dome.removeFromParent(); this.list.splice(i, 1); }
    }
  }
}

// étoiles filantes + planète qui se lève (pilote les uniformes du ciel)
export class SkyLife {
  constructor(sky) {
    this.u = sky.uniforms; this.next = 8; this.t = -1; this.speed = 1;
    this.planetStart = this.u.uPlanetDir.value.clone();
    this.aurora = 0; this.auroraTarget = 0;
  }
  update(dt, gameTime) {
    this.next -= dt;
    if (this.t < 0 && this.next <= 0) {
      const a = Math.random() * Math.PI * 2, el = 0.35 + Math.random() * 0.4;
      const A = new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
      const B = A.clone().add(new THREE.Vector3(Math.random() - 0.5, -0.25 - Math.random() * 0.2, Math.random() - 0.5).multiplyScalar(0.5)).normalize();
      this.u.uMeteorA.value.copy(A); this.u.uMeteorB.value.copy(B); this.t = 0; this.speed = 1 / (0.6 + Math.random() * 0.6);
      this.next = 10 + Math.random() * 25;
    }
    if (this.t >= 0) { this.t += dt * this.speed; if (this.t > 1) this.t = -1; }
    this.u.uMeteorT.value = this.t;
    // la planète monte lentement au-dessus de l'horizon pendant la partie (≈ 12 minutes)
    const k = Math.min(1, gameTime / 720);
    const d = this.planetStart.clone(); d.y = -0.12 + k * 0.42; d.normalize();
    this.u.uPlanetDir.value.copy(d);
    this.aurora += (this.auroraTarget - this.aurora) * Math.min(1, dt * 0.4);
    this.u.uAurora.value = this.aurora;
  }
}
