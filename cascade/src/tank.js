// Mode Tank : un char d'assaut à 4 (pilote, canonnier, mitrailleur, mécano) contre des centaines de voitures de police.
// La police n'a pas de vraie physique (trop de voitures) : l'hôte la fait rouler avec des règles simples
// (approche, tourne autour du char, s'écarte des autres, tire), et l'envoie en petit paquet compressé.
// Chez tout le monde, les voitures sont dessinées en une seule fois (InstancedMesh) avec des gyrophares
// « faux » : des points lumineux additifs qui clignotent, plus quelques vraies lumières sur les plus proches.
import * as THREE from 'three';
import { CH, champsLayout } from './champs.js';
import * as T from './textures.js';

export const POL_MAX = 240;
export const WAVES = [30, 45, 60, 80, 100, 125, 150, 180, 210, 260];
export const maxAlive = (n) => Math.min(200, 26 + 20 * n);
export const TANK_SEATS = ['PILOTE', 'CANONNIER', 'MITRAILLEUR', 'MÉCANO'];
export const SHELL_V = 140, G = 9.82;
const ST_OFF = 0, ST_ON = 1, ST_WRECK = 2;
const KIND_MG = 0, KIND_BOOM = 1, KIND_CRUSH = 2;

// le niveau du mode Tank (même chose chez tout le monde)
export function tankLevel() {
  const L = champsLayout();
  return {
    name: 'Tank contre la police', arena: 'champs', tank: true,
    boxes: L.boxes.map((b) => ({ ...b })), cones: [], propList: [], lamps: [],
    cars: [{ kind: 'car', type: 'tank', x: 0, z: 0, yaw: 0, tank: true, hex: 0x56622f, color: 0 }],
  };
}

// ---------- la police (chez l'hôte) ----------
export class Police {
  constructor() {
    const n = POL_MAX, F = (v = 0) => new Float32Array(n).fill(v);
    this.x = F(); this.z = F(); this.yaw = F(); this.v = F(); this.hp = F(); this.age = F(); this.fire = F(); this.cd = F(); this.R = F(); this.dir = F(1); this.vmax = F();
    this.st = new Uint8Array(n); this.kind = new Uint8Array(n);
    this.rnd = Math.random;
    this.obst = champsLayout().boxes.map((b) => ({ x: b.x, z: b.z, r: Math.max(b.hx, b.hz) + 2.2 }));
    this.grid = new Map();
  }
  reset() { this.st.fill(0); }
  alive() { let k = 0; for (let i = 0; i < POL_MAX; i++) if (this.st[i] === ST_ON) k++; return k; }
  // une voiture arrive par un bord de la carte
  spawn(wave, tx, tz) {
    let i = this.st.indexOf(ST_OFF);
    if (i < 0) { let old = -1, oa = -1; for (let k = 0; k < POL_MAX; k++) if (this.st[k] === ST_WRECK && this.age[k] > oa) { oa = this.age[k]; old = k; } i = old; }
    if (i < 0) return false;
    const r = this.rnd, side = Math.floor(r() * 4), t = (r() * 2 - 1) * (CH - 10), e = CH - 6;
    const [x, z] = side === 0 ? [t, -e] : side === 1 ? [t, e] : side === 2 ? [-e, t] : [e, t];
    this.x[i] = x; this.z[i] = z; this.yaw[i] = Math.atan2(tx - x, tz - z); this.v[i] = 8;
    this.hp[i] = 4; this.age[i] = 0; this.fire[i] = 0; this.cd[i] = 2 + r() * 3;
    this.R[i] = 15 + r() * 26; this.dir[i] = r() < 0.5 ? -1 : 1; this.vmax[i] = 15 + r() * 5 + Math.min(6, wave * 0.6);
    this.st[i] = ST_ON; this.kind[i] = 0;
    return true;
  }
  kill(i, kind) { if (this.st[i] !== ST_ON) return false; this.st[i] = ST_WRECK; this.kind[i] = kind; this.age[i] = 0; this.fire[i] = 0; return true; }
  // obus : tout ce qui est dans le rayon part en l'air
  blast(x, z, R) {
    let n = 0;
    for (let i = 0; i < POL_MAX; i++) if (this.st[i] === ST_ON && (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2 < R * R && this.kill(i, KIND_BOOM)) n++;
    return n;
  }
  // rayon de la mitrailleuse (à plat) : la première voiture touchée
  ray(ox, oz, dx, dz, max) {
    let best = -1, bt = max;
    for (let i = 0; i < POL_MAX; i++) {
      if (this.st[i] !== ST_ON) continue;
      const px = this.x[i] - ox, pz = this.z[i] - oz, t = px * dx + pz * dz;
      if (t < 0 || t > bt) continue;
      const d2 = px * px + pz * pz - t * t;
      if (d2 < 1.5 * 1.5) { bt = t; best = i; }
    }
    return best;
  }
  near(x, z, r) { for (let i = 0; i < POL_MAX; i++) if (this.st[i] === ST_ON && (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2 < r * r) return i; return -1; }

  // un pas de simulation. ctx : char (x, z, vx, vz, speed), piétons [{id, x, z}]
  // renvoie les tirs qui touchent le char, les piétons touchés, les voitures écrasées
  step(dt, ctx) {
    const out = { tank: 0, foot: [], crushed: 0, shots: 0 };
    const { tx, tz } = ctx, r = this.rnd;
    // grille pour s'écarter des voisines
    const grid = this.grid; grid.clear();
    const cell = (x, z) => ((Math.floor(x / 6) + 100) * 1000 + Math.floor(z / 6) + 100);
    for (let i = 0; i < POL_MAX; i++) if (this.st[i]) { const k = cell(this.x[i], this.z[i]); let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(i); }
    for (let i = 0; i < POL_MAX; i++) {
      const s = this.st[i];
      if (s === ST_OFF) continue;
      if (s === ST_WRECK) { this.age[i] += dt; if (this.age[i] > 16) this.st[i] = ST_OFF; continue; }
      const x = this.x[i], z = this.z[i];
      const dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz) || 1;
      // où aller : vers le char de loin, puis on lui tourne autour (un peu en avance sur le cercle)
      let gx, gz;
      if (d > this.R[i] + 30) { gx = tx + ctx.vx * 1.5; gz = tz + ctx.vz * 1.5; }
      else {
        const a = Math.atan2(z - tz, x - tx) + this.dir[i] * 0.55;
        gx = tx + Math.cos(a) * this.R[i]; gz = tz + Math.sin(a) * this.R[i];
      }
      let wx = gx - x, wz = gz - z; const wl = Math.hypot(wx, wz) || 1; wx /= wl; wz /= wl;
      // s'écarter des voisines, des bâtiments et du char
      let sx = 0, sz = 0;
      const cx = Math.floor(x / 6) + 100, cz = Math.floor(z / 6) + 100;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const L = grid.get((cx + a) * 1000 + cz + b); if (!L) continue;
        for (const j of L) {
          if (j === i) continue;
          const ox = x - this.x[j], oz = z - this.z[j], o2 = ox * ox + oz * oz;
          if (o2 < 25 && o2 > 1e-4) { const o = Math.sqrt(o2), k = (5 - o) / 5 * (this.st[j] === ST_WRECK ? 1.6 : 1); sx += (ox / o) * k; sz += (oz / o) * k; }
        }
      }
      for (const ob of this.obst) {
        const ox = x - ob.x, oz = z - ob.z, o2 = ox * ox + oz * oz, rr = ob.r + 3;
        if (o2 < rr * rr) { const o = Math.sqrt(o2) || 1, k = (rr - o) / rr * 3; sx += (ox / o) * k; sz += (oz / o) * k; }
      }
      if (d < 9) { const k = (9 - d) / 9 * 3; sx -= (dx / d) * k; sz -= (dz / d) * k; }
      const hx = wx + sx * 1.4, hz = wz + sz * 1.4;
      const want = Math.atan2(hx, hz);
      let e = want - this.yaw[i]; e = Math.atan2(Math.sin(e), Math.cos(e));
      const turn = 2.0 * dt;
      this.yaw[i] += Math.max(-turn, Math.min(turn, e));
      const vt = this.vmax[i] * (Math.abs(e) > 1.2 ? 0.45 : Math.abs(e) > 0.5 ? 0.75 : 1);
      this.v[i] += Math.sign(vt - this.v[i]) * Math.min(Math.abs(vt - this.v[i]), 9 * dt);
      let nx = x + Math.sin(this.yaw[i]) * this.v[i] * dt, nz = z + Math.cos(this.yaw[i]) * this.v[i] * dt;
      nx = Math.max(-CH + 2, Math.min(CH - 2, nx)); nz = Math.max(-CH + 2, Math.min(CH - 2, nz));
      this.x[i] = nx; this.z[i] = nz;
      // le char roule dessus : écrasée
      const nd = Math.hypot(tx - nx, tz - nz);
      if (nd < 3.9) {
        if (ctx.speed > 2.2) { this.kill(i, KIND_CRUSH); out.crushed++; continue; }
        const k = (3.9 - nd) / (nd || 1); this.x[i] -= (tx - nx) * k; this.z[i] -= (tz - nz) * k;
      }
      // tir : une rafale de temps en temps quand le char est à portée
      this.fire[i] = Math.max(0, this.fire[i] - dt);
      this.cd[i] -= dt;
      if (this.cd[i] <= 0 && d < 75) {
        this.cd[i] = 2.2 + r() * 2.8; this.fire[i] = 0.45;
        // un piéton plus près que le char ? on lui tire dessus
        let foot = null, fd = Math.min(d, 38);
        for (const p of ctx.foot) { const pd = Math.hypot(p.x - nx, p.z - nz); if (pd < fd) { fd = pd; foot = p; } }
        if (foot) { if (r() < 0.45) out.foot.push(foot.id); continue; }
        const pHit = Math.max(0.04, 0.22 - d / 300);
        for (let k = 0; k < 3; k++) { out.shots++; if (r() < pHit) out.tank++; }
      }
    }
    return out;
  }
  // paquet compressé : [index, x*8, z*8, yaw*1000, état + tir + type de crash, âge*20]
  encode() {
    let n = 0; for (let i = 0; i < POL_MAX; i++) if (this.st[i]) n++;
    const a = new Int16Array(n * 5); let k = 0;
    for (let i = 0; i < POL_MAX; i++) {
      if (!this.st[i]) continue;
      a[k++] = i | (this.st[i] << 8) | ((this.fire[i] > 0 ? 1 : 0) << 10) | (this.kind[i] << 11);
      a[k++] = Math.round(this.x[i] * 8); a[k++] = Math.round(this.z[i] * 8);
      a[k++] = Math.round(Math.atan2(Math.sin(this.yaw[i]), Math.cos(this.yaw[i])) * 1000); a[k++] = Math.round(Math.min(1600, this.age[i] * 20));
    }
    const u = new Uint8Array(a.buffer); let s = '';
    for (let i = 0; i < u.length; i += 4096) s += String.fromCharCode.apply(null, u.subarray(i, i + 4096));
    return btoa(s);
  }
}
export function decodePolice(b64) {
  const s = atob(b64), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  const a = new Int16Array(u.buffer, 0, u.length >> 1), out = [];
  for (let k = 0; k + 4 < a.length; k += 5) {
    const h = a[k] & 0xffff;
    out.push({ i: h & 255, st: (h >> 8) & 3, fire: (h >> 10) & 1, kind: (h >> 11) & 3, x: a[k + 1] / 8, z: a[k + 2] / 8, yaw: a[k + 3] / 1000, age: a[k + 4] / 20 });
  }
  return out;
}

// ---------- l'affichage de la police (chez tout le monde) ----------
const sideTex = () => T.canvasTex(512, 128, (g, w, h) => {
  g.fillStyle = '#f4f4f2'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#1d3f9a'; g.fillRect(0, 70, w, 26);
  g.fillStyle = '#e0242a'; g.fillRect(0, 98, w, 7);
  g.fillStyle = '#1d3f9a'; g.font = '900 54px Arial'; g.textAlign = 'center'; g.fillText('POLICE', w / 2, 58);
});
export class PoliceView {
  constructor(scene) {
    this.scene = scene;
    const n = POL_MAX;
    const side = sideTex();
    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, map: side, roughness: 0.4, metalness: 0.3 });
    const plain = new THREE.MeshStandardMaterial({ color: 0xf2f2f0, roughness: 0.4, metalness: 0.3 });
    // caisse : faces de côté avec la bande POLICE, les autres blanches
    const bodyGeo = new THREE.BoxGeometry(1.8, 0.62, 4.3);
    this.body = new THREE.InstancedMesh(bodyGeo, [white, white, plain, plain, plain, plain], n);
    const cabGeo = new THREE.BoxGeometry(1.56, 0.5, 2.1); cabGeo.translate(0, 0.56, -0.25);
    this.cab = new THREE.InstancedMesh(cabGeo, new THREE.MeshStandardMaterial({ color: 0x1b2230, roughness: 0.15, metalness: 0.6 }), n);
    const wg = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 10); wg.rotateZ(Math.PI / 2);
    const wheels = [];
    for (const [x, z] of [[-0.82, 1.35], [0.82, 1.35], [-0.82, -1.35], [0.82, -1.35]]) wheels.push(wg.clone().translate(x, -0.32, z));
    this.wheels = new THREE.InstancedMesh(mergeGeos(wheels), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 }), n);
    // rampe de gyrophares : une moitié bleue, une moitié rouge (couleur changée à chaque image)
    const lb = new THREE.BoxGeometry(0.55, 0.16, 0.3);
    this.lbL = new THREE.InstancedMesh(lb.clone().translate(0.32, 0.9, -0.35), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), n);
    this.lbR = new THREE.InstancedMesh(lb.clone().translate(-0.32, 0.9, -0.35), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), n);
    for (const m of [this.body, this.cab, this.wheels, this.lbL, this.lbR]) { m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); }
    this.body.castShadow = false;
    const c = new THREE.Color(1, 1, 1);
    for (let i = 0; i < n; i++) { this.lbL.setColorAt(i, c); this.lbR.setColorAt(i, c); this.body.setColorAt(i, c); this.cab.setColorAt(i, c); }
    // halos des gyrophares (points additifs, effet « bloom » sans post-traitement)
    const glowTex = T.canvasTex(64, 64, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
    this.gPos = new Float32Array(n * 2 * 3); this.gCol = new Float32Array(n * 2 * 3);
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.BufferAttribute(this.gPos, 3).setUsage(THREE.DynamicDrawUsage));
    gg.setAttribute('color', new THREE.BufferAttribute(this.gCol, 3).setUsage(THREE.DynamicDrawUsage));
    this.glow = new THREE.Points(gg, new THREE.PointsMaterial({ size: 4.6, map: glowTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
    this.glow.frustumCulled = false; scene.add(this.glow);
    // quelques vraies lumières sur les voitures les plus proches
    this.lights = [];
    for (let k = 0; k < 6; k++) { const l = new THREE.PointLight(0x2050ff, 0, 22, 1.6); scene.add(l); this.lights.push(l); }
    // traçantes (tirs de la police et de la mitrailleuse)
    this.trMax = 160; this.trPos = new Float32Array(this.trMax * 6); this.trCol = new Float32Array(this.trMax * 6); this.tr = [];
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(this.trPos, 3).setUsage(THREE.DynamicDrawUsage));
    tg.setAttribute('color', new THREE.BufferAttribute(this.trCol, 3).setUsage(THREE.DynamicDrawUsage));
    this.tracers = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.tracers.frustumCulled = false; scene.add(this.tracers);
    this.cur = []; this.prev = null; this.recvT = 0; this.gap = 0.1; this.lastFire = new Uint8Array(n); this.o = new THREE.Object3D();
    this.smokeT = 0; this.flameT = 0;
  }
  dispose() {
    for (const m of [this.body, this.cab, this.wheels, this.lbL, this.lbR, this.glow, this.tracers, ...this.lights]) { this.scene.remove(m); m.geometry?.dispose(); }
  }
  // nouveau paquet reçu
  push(list, now) {
    this.prev = this.cur; this.prevMap = new Map(this.prev.map((c) => [c.i, c]));
    this.gap = Math.max(0.03, Math.min(0.25, now - this.recvT || 0.1)); this.recvT = now; this.cur = list;
  }
  // depuis l'hôte : directement les tableaux
  fromHost(P) {
    const l = [];
    for (let i = 0; i < POL_MAX; i++) if (P.st[i]) l.push({ i, st: P.st[i], fire: P.fire[i] > 0 ? 1 : 0, kind: P.kind[i], x: P.x[i], z: P.z[i], yaw: P.yaw[i], age: P.age[i] });
    this.cur = l; this.prev = null;
  }
  tracer(a, b, col, life = 0.07) {
    if (this.tr.length >= this.trMax) this.tr.shift();
    this.tr.push({ a: a.clone(), b: b.clone(), col, t: life, life });
  }
  // fx : effets (fumée, étincelles) ; tank : position du char ; eye : caméra ; A : sons
  update(dt, t, { fx, tank, eye, A, now }) {
    const k = this.prev ? Math.min(1.2, (now - this.recvT) / this.gap) : 1;
    const o = this.o, n = this.cur.length;
    let m = 0;
    const lbOn = new THREE.Color(), blue = new THREE.Color(0.25, 0.45, 3), red = new THREE.Color(3, 0.15, 0.12), off = new THREE.Color(0.06, 0.06, 0.1);
    const burnt = new THREE.Color(0.16, 0.15, 0.14), cw = new THREE.Color(1, 1, 1);
    const near = [];
    let gi = 0;
    for (let q = 0; q < n; q++) {
      const c = this.cur[q], p = this.prevMap?.get(c.i);
      let x = c.x, z = c.z, yaw = c.yaw;
      if (p && p.st === c.st) { x = p.x + (c.x - p.x) * k; z = p.z + (c.z - p.z) * k; let dy = c.yaw - p.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); yaw = p.yaw + dy * k; }
      let y = 0.68, rx = 0, rz = 0;
      const wreck = c.st === ST_WRECK;
      if (wreck) {
        // voiture détruite : elle saute (plus ou moins haut selon le coup), tourne, retombe sur le toit
        const a = c.age + (p && p.st === c.st ? (k - 1) * this.gap : 0), v0 = c.kind === KIND_BOOM ? 13 : c.kind === KIND_CRUSH ? 4 : 5.5;
        const tl = (2 * v0) / 9.82;
        const hsh = Math.sin(c.i * 12.9) * 0.5 + 0.5;
        if (a < tl) { y += v0 * a - 4.9 * a * a; rz = (a / tl) * Math.PI * (c.kind === KIND_BOOM ? 2 : 1) * (hsh < 0.5 ? 1 : -1); rx = (a / tl) * (hsh - 0.5) * 2; }
        else { rz = Math.PI * (c.kind === KIND_BOOM ? 2 : 1) * (hsh < 0.5 ? 1 : -1); rx = (hsh - 0.5) * 2; y = c.kind === KIND_BOOM ? 0.68 : 0.95; if (c.kind !== KIND_BOOM) rz = Math.PI; }
        // fumée et flammes des épaves récentes et proches
        if (c.age < 9 && Math.random() < (eye ? Math.max(0, 1 - Math.hypot(x - eye.x, z - eye.z) / 90) * 0.35 : 0.2)) {
          fx.smoke(new THREE.Vector3(x + (Math.random() - 0.5), y + 0.6, z + (Math.random() - 0.5)), c.age < 4 ? 0x1a1a1a : 0x444444);
          if (c.age < 5) fx.spawn(new THREE.Vector3(x, y + 0.4, z), { color: Math.random() < 0.5 ? 0xff7a10 : 0xffc040, size: 0.9, grow: 1.4, life: 0.4, opacity: 0.9, additive: true, vel: new THREE.Vector3(0, 2.5, 0) });
        }
        if (c.age < 0.05 && !this.boomed?.has(c.i)) { (this.boomed ||= new Set()).add(c.i); fx.sparks(new THREE.Vector3(x, 1, z), 14); A?.crash?.(new THREE.Vector3(x, 1, z), 14); }
      } else this.boomed?.delete(c.i);
      o.position.set(x, y, z); o.rotation.set(rx, yaw, rz, 'YXZ'); o.updateMatrix();
      this.body.setMatrixAt(m, o.matrix); this.cab.setMatrixAt(m, o.matrix); this.wheels.setMatrixAt(m, o.matrix); this.lbL.setMatrixAt(m, o.matrix); this.lbR.setMatrixAt(m, o.matrix);
      this.body.setColorAt(m, wreck ? burnt : cw); this.cab.setColorAt(m, wreck ? burnt : cw);
      // gyrophares : alternance bleu / rouge, chaque voiture avec son rythme
      const ph = Math.floor(t * 7 + c.i * 0.37) % 2;
      this.lbL.setColorAt(m, wreck ? off : ph ? blue : off); this.lbR.setColorAt(m, wreck ? off : ph ? off : red);
      if (!wreck) {
        const s = Math.sin(yaw), co = Math.cos(yaw);
        const lx = (dxl) => x + co * dxl + s * -0.35, lz = (dxl) => z - s * dxl + co * -0.35;
        this.gPos.set([lx(0.32), y + 0.95, lz(0.32)], gi * 3); this.gCol.set(ph ? [0.25, 0.45, 1.6] : [0, 0, 0], gi * 3); gi++;
        this.gPos.set([lx(-0.32), y + 0.95, lz(-0.32)], gi * 3); this.gCol.set(ph ? [0, 0, 0] : [1.6, 0.12, 0.1], gi * 3); gi++;
        if (eye) near.push([(x - eye.x) ** 2 + (z - eye.z) ** 2, x, y, z, ph]);
        // tir : flamme au bout du canon et traçante vers le char
        if (c.fire && !this.lastFire[c.i] && tank) {
          const from = new THREE.Vector3(x + s * 0.9, y + 0.7, z + co * 0.9);
          for (let b = 0; b < 3; b++) {
            const to = new THREE.Vector3(tank.x + (Math.random() - 0.5) * 5, tank.y + 0.4 + (Math.random() - 0.3) * 2, tank.z + (Math.random() - 0.5) * 5);
            this.tracer(from, to, [1.6, 1.2, 0.4], 0.06 + b * 0.05);
          }
          fx.spawn(from, { color: 0xffd070, size: 0.6, grow: 0.5, life: 0.08, opacity: 1, additive: true, vel: new THREE.Vector3() });
          this.shotN = (this.shotN || 0) + 1;
          if (A && eye) { const dd = Math.hypot(x - eye.x, z - eye.z); if (dd < 90 && Math.random() < 0.6) A.gunshot?.(from, dd); }
        }
      }
      this.lastFire[c.i] = c.fire;
      m++;
    }
    for (const mm of [this.body, this.cab, this.wheels, this.lbL, this.lbR]) { mm.count = m; mm.instanceMatrix.needsUpdate = true; if (mm.instanceColor) mm.instanceColor.needsUpdate = true; }
    const ga = this.glow.geometry;
    ga.setDrawRange(0, gi); ga.attributes.position.needsUpdate = true; ga.attributes.color.needsUpdate = true;
    // vraies lumières : les 6 voitures les plus proches de la caméra
    near.sort((a, b) => a[0] - b[0]);
    this.lights.forEach((l, i) => {
      const c = near[i];
      if (!c) { l.intensity = 0; return; }
      l.position.set(c[1], c[2] + 1.3, c[3]); l.color.setHex(c[4] ? 0x2a5aff : 0xff2a20); l.intensity = 30;
    });
    // traçantes
    let ti = 0;
    for (const tr of this.tr) {
      tr.t -= dt;
      if (tr.t <= 0) continue;
      const f = 1 - tr.t / tr.life, a = tr.a.clone().lerp(tr.b, Math.max(0, f - 0.12)), b = tr.a.clone().lerp(tr.b, Math.min(1, f + 0.12));
      this.trPos.set([a.x, a.y, a.z, b.x, b.y, b.z], ti * 6); this.trCol.set([...tr.col, ...tr.col], ti * 6); ti++;
    }
    this.tr = this.tr.filter((x) => x.t > 0);
    const tgg = this.tracers.geometry; tgg.setDrawRange(0, ti * 2); tgg.attributes.position.needsUpdate = true; tgg.attributes.color.needsUpdate = true;
    // la sirène : d'autant plus forte que des voitures sont proches
    let nd = 1e9; for (const c of near) nd = Math.min(nd, c[0]);
    A?.siren?.(Math.sqrt(nd), near.length, dt);
    return near.length;
  }
}

function mergeGeos(list) {
  // fusion simple de géométries non indexées de même format
  const gs = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const arrs = gs.map((g) => g.attributes[name].array), len = arrs.reduce((a, b) => a + b.length, 0), buf = new Float32Array(len);
    let o = 0; for (const a of arrs) { buf.set(a, o); o += a.length; }
    out.setAttribute(name, new THREE.BufferAttribute(buf, gs[0].attributes[name].itemSize));
  }
  return out;
}
