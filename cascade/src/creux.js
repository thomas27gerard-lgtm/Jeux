// Le rocher creusé : où il reste de la pierre, pour marcher dessous une fois le bas miné,
// et pour faire tomber les morceaux qui ne tiennent plus à rien. (Méthodes ajoutées à FossilMode.)
//
// Une grille de cases d'environ 32 cm, dans le repère du rocher. Les cases voisines (même par un coin) se tiennent :
// un morceau tout proche d'une zone qui tient reste donc en place. La plus grosse zone est tenue par la pince, le reste tombe.
import * as THREE from 'three';
import * as A from './audio.js';

const CASE = 0.32; // m
const RAYON = 0.35, TETE = 1.72; // un moine
const PAS_HAUT = 0.35; // on enjambe ce qui est plus bas

export const creux = {
  creuxInit() {
    const R = this.R, c = CASE / this.S, h = [R.ax + 0.05, R.ay + 0.05, R.az + 0.05], n = h.map((v) => Math.ceil(2 * v / c));
    const G = (this.cg = { c, h, n, plein: new Uint8Array(n[0] * n[1] * n[2]) });
    this.creuxRelire(0, 0, 0, n[0] - 1, n[1] - 1, n[2] - 1); this.creuxSale = false; void G;
  },
  creuxRelire(i0, j0, k0, i1, j1, k1) {
    const { c, h, n, plein } = this.cg;
    for (let k = Math.max(0, k0); k <= Math.min(n[2] - 1, k1); k++) for (let j = Math.max(0, j0); j <= Math.min(n[1] - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(n[0] - 1, i1); i++) {
      plein[i + n[0] * (j + n[1] * k)] = this.sample((i + 0.5) * c - h[0], (j + 0.5) * c - h[1], (k + 0.5) * c - h[2]) > 0 ? 1 : 0;
    }
  },
  caseDe(p) {
    const { c, h, n } = this.cg, q = [0, 1, 2].map((a) => Math.max(0, Math.min(n[a] - 1, Math.floor((p[a] + h[a]) / c))));
    return q[0] + n[0] * (q[1] + n[1] * q[2]);
  },
  // des morceaux viennent de partir
  creuxMaj(ids) {
    if (!this.cg) return;
    const { c, h } = this.cg;
    for (const id of ids) {
      const f = this.fbyId[id]; if (!f) continue; const r = f.rad + c;
      this.creuxRelire(...[0, 1, 2].map((a) => Math.floor((f.c[a] - r + h[a]) / c)), ...[0, 1, 2].map((a) => Math.floor((f.c[a] + r + h[a]) / c)));
    }
    this.creuxSale = true;
  },
  vivants() { const out = []; for (let i = 0; i < this.nextTex; i++) if (this.fhp[i] > 0 && this.fbyId[i]) out.push(i); return out; },
  // l'hôte : les cases qui ne tiennent plus à rien, en [début, longueur, début, longueur…] ; null si tout tient
  creuxFlottants() {
    const { n, plein } = this.cg, occ = plein.slice(), N = occ.length;
    for (const i of this.vivants()) occ[this.caseDe(this.fbyId[i].c)] = 1; // même un éclat plus petit qu'une case compte
    const zone = new Int32Array(N), tailles = [0], pile = [];
    for (let s = 0; s < N; s++) {
      if (!occ[s] || zone[s]) continue;
      const z = tailles.length; let t = 0; zone[s] = z; pile.push(s);
      while (pile.length) {
        const a = pile.pop(), i = a % n[0], j = Math.floor(a / n[0]) % n[1], k = Math.floor(a / (n[0] * n[1])); t++;
        for (let dk = -1; dk <= 1; dk++) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const x = i + di, y = j + dj, w = k + dk; if (x < 0 || y < 0 || w < 0 || x >= n[0] || y >= n[1] || w >= n[2]) continue;
          const b = x + n[0] * (y + n[1] * w); if (occ[b] && !zone[b]) { zone[b] = z; pile.push(b); }
        }
      }
      tailles.push(t);
    }
    if (tailles.length < 3) return null;
    const tient = tailles.indexOf(Math.max(...tailles)), runs = [];
    for (let a = 0; a < N; a++) if (zone[a] && zone[a] !== tient) { const L = runs.length; if (L && runs[L - 2] + runs[L - 1] === a) runs[L - 1]++; else runs.push(a, 1); }
    return runs;
  },
  // ces morceaux tombent (chez tout le monde pareil)
  creuxTombe(u, runs, fx = true) {
    if (this.applied.has(u)) return 0;
    this.applied.add(u); this.log.push([u, 'c', runs]);
    const set = new Set(); for (let k = 0; k < runs.length; k += 2) for (let j = 0; j < runs[k + 1]; j++) set.add(runs[k] + j);
    const out = this.vivants().filter((i) => set.has(this.caseDe(this.fbyId[i].c)));
    if (fx && out.length && this.rock.visible) {
      const c = new THREE.Vector3(); for (const i of out) c.add(this.cellLocal(i)); const p = this.toWorld(c.divideScalar(out.length));
      out.forEach((i, k) => {
        const v = new THREE.Vector3((Math.random() - 0.5) * 0.8, -0.3, (Math.random() - 0.5) * 0.8);
        if (k < 36) this.breakOff(i, v); else if (k < 120) this.chunk(this.toWorld(this.cellLocal(i)), v, 0.06 + Math.random() * 0.06, this.colorOf(i));
      });
      A.crack(p, 1, Math.min(5, out.length)); if (out.length > 5) A.thud(p);
      this.g.shake = Math.max(this.g.shake, Math.min(0.35, out.length * 0.02) * Math.max(0, 1 - this.g.me.pos.distanceTo(p) / 14));
    }
    for (const i of out) { this.fhp[i] = 0; this.setFrag(i); }
    this.ftex.needsUpdate = true; this.creuxMaj(out);
    this.expCache = this.fos.map((f) => (f.s === 0 ? this.exposure(f) : 1)); this.jDirty = true;
    return out.length;
  },
  // dans le repère du rocher (en m) et retour
  versRocher(x, z) { const c = Math.cos(this.crV || 0), s = Math.sin(this.crV || 0), dx = x - this.base.position.x, dz = z - this.base.position.z; return [dx * c - dz * s, dx * s + dz * c]; },
  duRocher(lx, lz) { const c = Math.cos(this.crV || 0), s = Math.sin(this.crV || 0); return [this.base.position.x + lx * c + lz * s, this.base.position.z - lx * s + lz * c]; },
  // la pierre autour d'un moine : renvoie la poussée à faire (ou null s'il a la place)
  pousseeRoche(lx, lz, y) {
    const { c, h, n, plein } = this.cg, S = this.S, C = c * S, ox = h[0] * S, oy = h[1] * S, oz = h[2] * S, Y = y - this.cy + oy;
    const j0 = Math.max(0, Math.floor((Y + PAS_HAUT) / C)), j1 = Math.min(n[1] - 1, Math.floor((Y + TETE) / C));
    const i0 = Math.max(0, Math.floor((lx + ox - RAYON) / C)), i1 = Math.min(n[0] - 1, Math.floor((lx + ox + RAYON) / C));
    const k0 = Math.max(0, Math.floor((lz + oz - RAYON) / C)), k1 = Math.min(n[2] - 1, Math.floor((lz + oz + RAYON) / C));
    let best = null, bp = 0;
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
      let dur = false; for (let j = j0; j <= j1 && !dur; j++) dur = !!plein[i + n[0] * (j + n[1] * k)];
      if (!dur) continue;
      const x0 = i * C - ox, z0 = k * C - oz, qx = Math.max(x0, Math.min(x0 + C, lx)), qz = Math.max(z0, Math.min(z0 + C, lz));
      let dx = lx - qx, dz = lz - qz, d = Math.hypot(dx, dz), p;
      if (d > RAYON) continue;
      if (d < 1e-6) { const a = lx - (x0 + C / 2), b = lz - (z0 + C / 2); if (Math.abs(a) > Math.abs(b)) { dx = Math.sign(a) || 1; dz = 0; } else { dx = 0; dz = Math.sign(b) || 1; } p = RAYON + C / 2 - Math.max(Math.abs(a), Math.abs(b)); d = 1; } else p = RAYON - d;
      if (p > bp) { bp = p; best = [dx / d * p, dz / d * p]; }
    }
    return best;
  },
  // on se cogne à la pierre qui reste, pas à une boîte : on peut passer dessous une fois le bas miné
  bloque(me) {
    if (this.phase !== 'jeu' || this.rockGone || !this.cg || me.mode !== 'foot') { this.bonPos = null; return; }
    let [lx, lz] = this.versRocher(me.pos.x, me.pos.z), p = null, bouge = false;
    const L = [this.R.ax * this.S + 0.6, this.R.az * this.S + 0.6]; if (Math.abs(lx) > L[0] || Math.abs(lz) > L[1]) { this.bonPos = null; return; }
    for (let k = 0; k < 5 && (p = this.pousseeRoche(lx, lz, me.pos.y)); k++) { lx += p[0]; lz += p[1]; bouge = true; }
    if (p && this.pousseeRoche(lx, lz, me.pos.y)) { // coincé : dernière bonne place, sinon dehors
      if (this.bonPos && !this.pousseeRoche(...this.bonPos, me.pos.y)) [lx, lz] = this.bonPos;
      else if (L[0] - Math.abs(lx) < L[1] - Math.abs(lz)) lx = Math.sign(lx || 1) * L[0]; else lz = Math.sign(lz || 1) * L[1];
    }
    this.bonPos = [lx, lz];
    if (bouge) [me.pos.x, me.pos.z] = this.duRocher(lx, lz);
  },
};
