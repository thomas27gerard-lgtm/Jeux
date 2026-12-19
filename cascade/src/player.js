// Mon mannequin, en vue à la première personne : marche, saut, collisions, pousser les voitures,
// se faire renverser, tomber dans le trou.
import * as THREE from 'three';
import { overHole, HOLE } from './levels.js';
import { topAt } from './props.js';

const R = 0.35, HEIGHT = 1.8, EYE = 1.62;
const ray = new THREE.Raycaster();
const DOWN = new THREE.Vector3(0, -1, 0);

export class Player {
  constructor() {
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;
    this.mode = 'foot'; // 'foot' | 'seat' | 'fly'
    this.seat = null; // { car, idx }
    this.onGround = true; this.flyT = 0; this.pitT = 0;
    this.bob = 0; this.stepT = 0; this.pushT = 0; this.speed = 0;
    this.moveDir = new THREE.Vector3();
  }

  eye(out = new THREE.Vector3()) {
    const b = this.onGround && this.mode === 'foot' ? Math.sin(this.bob * 2) * 0.04 * Math.min(1, this.speed / 5) : 0;
    return out.set(this.pos.x, this.pos.y + (this.mode === 'fly' ? 0.9 : EYE) + b, this.pos.z);
  }

  // w : { colliders, cars, walk, onPush(car,px,pz,dx,dz), onPushCone(i,dx,dz), cones, onHit(car), onStep(), onPit(), onLand(v) }
  update(dt, input, w) {
    if (this.mode === 'seat') return;
    const p = this.pos, v = this.vel;
    // déplacement voulu
    const f = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const r = new THREE.Vector3(-f.z, 0, f.x);
    const dir = this.moveDir.set(0, 0, 0).addScaledVector(f, input.mz).addScaledVector(r, input.mx);
    if (dir.lengthSq() > 1) dir.normalize();
    if (this.mode === 'fly') dir.set(0, 0, 0);
    const maxSp = input.sprint ? 14 : 7.5; // plus rapide à pied (la carte est grande)
    const acc = this.onGround ? 14 : 3;
    v.x += (dir.x * maxSp - v.x) * Math.min(1, acc * dt);
    v.z += (dir.z * maxSp - v.z) * Math.min(1, acc * dt);
    if (this.mode === 'fly') { v.x *= Math.exp(-dt * 0.6); v.z *= Math.exp(-dt * 0.6); }
    if (input.jumpPressed && this.onGround && this.mode === 'foot') { v.y = 6.8; this.onGround = false; w.onJump?.(); }
    v.y -= 20 * dt;
    p.addScaledVector(v, dt);
    this.speed = Math.hypot(v.x, v.z);

    // collisions avec les boîtes (murs, barrières, poteaux...)
    let ground = overHole(p.x, p.z, -0.05) ? -HOLE.depth : 0;
    for (const b of w.colliders) {
      const c = Math.cos(b.rotY || 0), s = Math.sin(b.rotY || 0);
      const dx = p.x - b.x, dz = p.z - b.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c; // dans le repère de la boîte
      const top = b.y + b.hy, bot = b.y - b.hy;
      if (Math.abs(lx) < b.hx && Math.abs(lz) < b.hz && top <= p.y + 0.5) { ground = Math.max(ground, top); continue; }
      if (p.y + HEIGHT < bot || p.y > top - 0.3) continue;
      this.pushOut(lx, lz, b.hx, b.hz, c, s);
    }
    // voitures : on se cogne, on pousse, on se fait renverser
    this.pushT -= dt;
    for (const car of w.cars) {
      if (car.upright() < 0.4) continue;
      const yaw = car.yaw(), c = Math.cos(yaw), s = Math.sin(yaw);
      const dx = p.x - car.pos.x, dz = p.z - car.pos.z;
      // repère voiture : x à gauche, z vers l'avant
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      const V = car.V, ex = V.hx + 0.05, ez = V.hz + 0.05;
      const roofTop = car.pos.y + (car.kind === 'car' ? (lz > -1.1 && lz < 0.6 ? 1.06 : 0.42) : V.top);
      if (Math.abs(lx) < ex && Math.abs(lz) < ez && roofTop <= p.y + 0.5 && p.y > car.pos.y) { ground = Math.max(ground, roofTop); continue; }
      if (p.y > roofTop - 0.2 || p.y + HEIGHT < car.pos.y - 1.2) continue;
      if (Math.abs(lx) > ex + R || Math.abs(lz) > ez + R) continue;
      // renversé ?
      const cv = car.vel, sp = Math.hypot(cv.x, cv.z);
      if (sp > 3.5 && cv.x * dx + cv.z * dz > 0 && this.mode !== 'fly') {
        this.mode = 'fly'; this.flyT = 1.2; this.onGround = false;
        v.set(cv.x * 1.3 + (dx / (Math.hypot(dx, dz) || 1)) * 2, 5 + sp * 0.35, cv.z * 1.3 + (dz / (Math.hypot(dx, dz) || 1)) * 2);
        w.onHit?.(car, sp);
      }
      this.pushOut(lx, lz, ex, ez, c, s);
      // pousser : on marche vers la voiture
      if (this.mode === 'foot' && dir.lengthSq() > 0.1 && this.pushT <= 0) {
        const toCar = new THREE.Vector3(car.pos.x - p.x, 0, car.pos.z - p.z).normalize();
        if (toCar.dot(dir) > 0.3) { w.onPush?.(car, p.x, p.z, dir.x, dir.z); this.pushT = 0.1; this.pushing = 0.3; }
      }
    }
    // accessoires : on monte sur les tremplins, on se cogne aux cartons, on pousse les gros (à 2)
    if (w.props) for (const pr of w.props) {
      const c = Math.cos(pr.yaw), s = Math.sin(pr.yaw);
      const dx = p.x - pr.x, dz = p.z - pr.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      const P = pr.P;
      if (Math.abs(lx) > P.hx + R || Math.abs(lz) > P.hz + R) continue;
      const top = pr.big ? topAt(pr.type, Math.max(-P.hx, Math.min(P.hx, lx)), Math.max(-P.hz, Math.min(P.hz, lz))) : P.top;
      const y0 = pr.big ? pr.y : pr.y - P.top / 2;
      if (Math.abs(lx) < P.hx && Math.abs(lz) < P.hz && y0 + top <= p.y + 0.55) { ground = Math.max(ground, y0 + top); continue; }
      if (p.y > y0 + top - 0.2 || p.y + HEIGHT < y0) continue;
      this.pushOut(lx, lz, P.hx, P.hz, c, s);
      if (pr.big && this.mode === 'foot' && dir.lengthSq() > 0.1 && this.pushT <= 0) {
        const to = new THREE.Vector3(pr.x - p.x, 0, pr.z - p.z).normalize();
        if (to.dot(dir) > 0.3) { w.onPushProp?.(pr, p.x, p.z, dir.x, dir.z); this.pushT = 0.1; this.pushing = 0.3; }
      }
    }
    this.pushing = Math.max(0, (this.pushing || 0) - dt);
    // cônes : on les fait valser
    if (w.cones) w.cones.forEach((cp, i) => {
      const dx = cp.x - p.x, dz = cp.z - p.z, d = Math.hypot(dx, dz);
      if (d < 0.7 && this.speed > 1 && this.pushT <= 0) { w.onPushCone?.(i, dx / d, dz / d); this.pushT = 0.1; }
    });
    // tremplin : on peut marcher dessus
    if (w.walk.length) {
      ray.set(new THREE.Vector3(p.x, p.y + 1.2, p.z), DOWN); ray.far = 1.8;
      const hit = ray.intersectObjects(w.walk, false)[0];
      if (hit) ground = Math.max(ground, hit.point.y);
    }
    // sol
    const wasGround = this.onGround;
    if (p.y <= ground && v.y <= 0) {
      if (!wasGround && v.y < -9) w.onLand?.(-v.y);
      p.y = ground; v.y = 0; this.onGround = true;
      if (this.mode === 'fly' && this.flyT <= 0) this.mode = 'foot';
    } else if (p.y > ground + 0.05) this.onGround = false;
    this.flyT -= dt;
    // pas
    if (this.onGround && this.mode === 'foot') {
      this.bob += dt * this.speed * 1.1;
      this.stepT += dt * this.speed;
      if (this.stepT > 2.2) { this.stepT = 0; w.onStep?.(); }
    }
    // dans le trou
    if (p.y < -1.5) { this.pitT += dt; if (this.onGround && this.pitT > 1.3) { this.pitT = 0; w.onPit?.(); } } else this.pitT = 0;
  }

  // sortir d'une boîte orientée (repère local lx, lz ; c, s = rotation)
  pushOut(lx, lz, hx, hz, c, s) {
    const cx = Math.max(-hx, Math.min(hx, lx)), cz = Math.max(-hz, Math.min(hz, lz));
    let nx = lx - cx, nz = lz - cz;
    let d = Math.hypot(nx, nz);
    let push;
    if (d < 1e-5) {
      // centre dans la boîte : on sort par le côté le plus proche
      const px = hx - Math.abs(lx), pz = hz - Math.abs(lz);
      if (px < pz) { nx = Math.sign(lx) || 1; nz = 0; push = px + R; } else { nz = Math.sign(lz) || 1; nx = 0; push = pz + R; }
    } else {
      if (d >= R) return;
      nx /= d; nz /= d; push = R - d;
    }
    // retour dans le repère du monde (rotation inverse)
    const wx = nx * c + nz * s, wz = -nx * s + nz * c;
    this.pos.x += wx * push; this.pos.z += wz * push;
    const vn = this.vel.x * wx + this.vel.z * wz;
    if (vn < 0) { this.vel.x -= vn * wx; this.vel.z -= vn * wz; }
  }
}
