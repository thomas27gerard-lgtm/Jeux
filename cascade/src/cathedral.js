// La cathédrale de Lindomitus : le décor du mode « Rocher à fossiles » (DA « Gloire à Lindomitus »,
// voir fossiles/da-gloire-a-lindomitus.md). Une nef gothique enfouie dans un astéroïde : on ne voit
// JAMAIS l'extérieur. Voûte en roche brute tenue par des arcs en fer riveté, idole fine en pierre au
// masque doré, grue sur rail qui s'enfonce dans un tunnel noir, pupitre-autel, des centaines de
// bougies, projecteurs industriels, cuves radioactives qui débordent, vitraux aveugles éclairés par derrière.
//
// Repère : la nef est le long de x. L'idole est à l'ouest (x = -40), le tunnel à l'est (x = +40).
// Le rocher pend au centre (0, 0). Tout ce qui ne bouge pas est fusionné par matière (peu d'appels de dessin).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTex } from './textures.js';
import { musicLevel } from './audio.js';
import { IS_MOBILE } from './touch.js';
import { bordures, nappeGeo, nappes, solMat } from './sol.js';
import { SLIME, SLIME_G, refletsPrets, pbr, rouiller, uvMetres, slimeMat, coulureGeo, bougieGeo, cireMat, poolLumieres, SLIME_T, VACILLE_GLSL } from './matieres.js';

export const CATH = {
  hx: 40, hz: 20, // murs
  PZ: 14, // les deux rangées de piliers
  PX: [-32, -24, -16, -8, 0, 8, 16, 24, 32],
  ARC_SPRING: 6.5, ARC_RISE: 4.6, // arcades entre les piliers
  AISLE_H: 11.6, // plafond des bas-côtés
  SPRING: 19, RISE: 16, // naissance et flèche de la grande voûte (sommet à 35 m)
  RAIL_Y: 14.2, RAIL_Z: 2.7, // rails de la grue
  IDOL_X: -35,
  PIT: { x0: -24, x1: -11, z0: -9.8, z1: 9.8 }, // la fosse sans fond près de l'idole (on y jette les rochers)
  TUN: { hw: 7, spring: 9, rise: 8 }, // ouverture du tunnel (mur est)
  BALC: { x0: 8.6, x1: 23.4, z0: 15.4, z1: 20, h: 3.5 }, // balcon du pupitre-autel (bas-côté nord)
};
export const PUPITRE = { x: 15, z: 16.2 };

// ---------- petits outils ----------
function h3(x, y, z, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1440662683) ^ Math.imul(s | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, z, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t, c = (i, j, k) => h3(xi + i, yi + j, zi + k, s);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
const fbm = (x, y, z, s) => vnoise(x, y, z, s) * 0.6 + vnoise(x * 2.1, y * 2.1, z * 2.1, s + 7) * 0.28 + vnoise(x * 4.3, y * 4.3, z * 4.3, s + 13) * 0.12;
function rnd(seed) { let s = (seed >>> 0) || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S3 = new THREE.Vector3(), UP = V(0, 1, 0);
const mtx = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => M4.compose(V(x, y, z), Q.setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), S3.set(sx, sy, sz)).clone();

// Les géométries qui ne bougent pas, rangées par matière puis fusionnées en un seul objet chacune.
class Batch {
  constructor() { this.m = new Map(); }
  add(geo, mat, matrix) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (matrix) g.applyMatrix4(matrix);
    if (!this.m.has(mat)) this.m.set(mat, []);
    this.m.get(mat).push(g);
  }
  build(parent, { shadow = true } = {}) {
    for (const [mat, list] of this.m) {
      let geo = mergeGeometries(list, false); if (mat.userData.metres) geo = uvMetres(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = shadow && !mat.userData.noShadow; mesh.receiveShadow = true;
      parent.add(mesh);
    }
    this.m.clear();
  }
}

// arc brisé (gothique) de demi-ouverture a, flèche rise, posé à la hauteur y0 : liste de [u, y]
function archPts(a, rise, y0, n = 16) {
  const r = (a * a + rise * rise) / (2 * a), cz = -a + r, th = Math.atan2(rise, a - r), out = [];
  for (let i = 0; i <= n; i++) { const t = Math.PI + (th - Math.PI) * (i / n); out.push([cz + r * Math.cos(t), y0 + r * Math.sin(t)]); }
  for (let i = n - 1; i >= 0; i--) { const p = out[i]; out.push([-p[0], p[1]]); }
  return out;
}

// une poutre de section rectangulaire (w × h) qui suit une courbe ; side = l'axe constant de la largeur
function sweepBox(pts, w, h, side) {
  const pos = [], nor = [], uv = [], idx = [];
  const n = pts.length, T = [], N = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    const t = b.clone().sub(a).normalize(); T.push(t);
    N.push(new THREE.Vector3().crossVectors(side, t).normalize());
  }
  const L = [0]; for (let i = 1; i < n; i++) L.push(L[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const faces = [[side, h, N, w], [N, w, side, h]]; // (normale, demi-dimension le long de l'autre axe)
  const corner = (i, sa, sb) => pts[i].clone().addScaledVector(side, sa * w / 2).addScaledVector(N[i], sb * h / 2);
  const quadStrip = (fa, fb, nrm) => {
    const base = pos.length / 3;
    for (let i = 0; i < n; i++) {
      for (const [sa, sb] of [fa, fb]) { const p = corner(i, sa, sb); pos.push(p.x, p.y, p.z); }
      const nn = nrm(i); nor.push(nn.x, nn.y, nn.z, nn.x, nn.y, nn.z);
      uv.push(L[i] / 2, 0, L[i] / 2, 1);
    }
    // selon le sens de la courbe, la face peut être retournée (on verrait alors l'intérieur, tout noir) : on vérifie
    const pt = (k) => new THREE.Vector3().fromArray(pos, k * 3), bon = pt(base + 2).sub(pt(base)).cross(pt(base + 1).sub(pt(base))).dot(nrm(0)) > 0;
    for (let i = 0; i < n - 1; i++) { const k = base + i * 2; if (bon) idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); else idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  };
  quadStrip([1, 1], [1, -1], () => side);
  quadStrip([-1, -1], [-1, 1], () => side.clone().negate());
  quadStrip([-1, 1], [1, 1], (i) => N[i]);
  quadStrip([1, -1], [-1, -1], (i) => N[i].clone().negate());
  void faces;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// un cylindre entre deux points
function cylBetween(a, b, r1, r2 = r1, seg = 10) {
  const d = b.clone().sub(a), L = d.length();
  const g = new THREE.CylinderGeometry(r2, r1, L, seg, 1);
  g.applyMatrix4(new THREE.Matrix4().compose(a.clone().addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), V(1, 1, 1)));
  return g;
}

// un rocher stylisé : facettes, bosses, couleurs par sommet
function rockGeo(seed, detail = 2, rough = 0.35) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + (fbm(v.x * 1.6 + seed, v.y * 1.6, v.z * 1.6, seed) - 0.5) * 2 * rough;
    // plans de cassure : quelques faces aplaties
    let s = k; const f = Math.max(Math.abs(v.x), Math.abs(v.y) * 1.05, Math.abs(v.z) * 0.95);
    if (f > 0.85) s *= 0.92;
    v.multiplyScalar(s); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

// ---------- textures peintes (stylisé : grands aplats, un peu de grain, arêtes éclairées) ----------
const grain = (g, w, h, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * a})`; const r = 1 + Math.random() * 3; g.fillRect(Math.random() * w, Math.random() * h, r, r); } };
const shade = (hex, k) => { const c = new THREE.Color(hex); c.multiplyScalar(k); return `#${c.getHexString()}`; };

// maçonnerie : assises de blocs (4 m × 4 m)
function masonryTex(base = '#3b3644', rep = [1, 1]) {
  return canvasTex(512, 512, (g, w) => {
    g.fillStyle = '#17131c'; g.fillRect(0, 0, w, w);
    const r = rnd(11), rows = 8, rh = w / rows;
    for (let j = 0; j < rows; j++) {
      let x = -r() * 60;
      while (x < w) {
        const bw = 70 + r() * 90, k = 0.82 + r() * 0.3;
        g.fillStyle = shade(base, k); g.fillRect(x + 3, j * rh + 3, bw - 6, rh - 6);
        g.fillStyle = 'rgba(255,240,220,0.10)'; g.fillRect(x + 3, j * rh + 3, bw - 6, 5); // arête haute éclairée
        g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(x + 3, j * rh + rh - 9, bw - 6, 6);
        if (r() < 0.25) { g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + r() * bw, j * rh + 4); g.lineTo(x + r() * bw, j * rh + rh - 6); g.stroke(); }
        x += bw;
      }
    }
    grain(g, w, w, 3000, 0.06);
  }, { repeat: rep });
}
// dalles de pierre du sol (8 m × 8 m)
function flagTex() {
  return canvasTex(1024, 1024, (g, w) => {
    g.fillStyle = '#141117'; g.fillRect(0, 0, w, w);
    const r = rnd(5), u = w / 8;
    for (let j = 0; j < 8; j++) {
      let x = j % 2 ? -u / 2 : 0;
      while (x < w) {
        const bw = u * (r() < 0.3 ? 1.5 : 1), k = 0.78 + r() * 0.34;
        g.fillStyle = shade(0x3a3540, k); g.fillRect(x + 4, j * u + 4, bw - 8, u - 8);
        // usure : centre un peu plus clair, bords plus sombres
        const gr = g.createRadialGradient(x + bw / 2, j * u + u / 2, 5, x + bw / 2, j * u + u / 2, bw * 0.7);
        gr.addColorStop(0, 'rgba(255,240,230,0.06)'); gr.addColorStop(1, 'rgba(0,0,0,0.25)');
        g.fillStyle = gr; g.fillRect(x + 4, j * u + 4, bw - 8, u - 8);
        if (r() < 0.3) { g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 2; g.beginPath(); let px = x + 8 + r() * (bw - 16), py = j * u + 6; g.moveTo(px, py); for (let s = 0; s < 5; s++) { px += (r() - 0.5) * 30; py += u / 6; g.lineTo(px, py); } g.stroke(); }
        x += bw;
      }
    }
    grain(g, w, w, 9000, 0.05);
  }, { repeat: [10, 5] });
}
// fer sombre, rouille, rivets sur les bords (pour poutres et plaques)
function ironTex(rep = [1, 1], rivets = true) {
  return canvasTex(256, 256, (g, w) => {
    g.fillStyle = '#34302e'; g.fillRect(0, 0, w, w);
    const r = rnd(3);
    for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(${120 + r() * 40},${55 + r() * 20},${25 + r() * 10},${0.15 + r() * 0.25})`; g.beginPath(); g.ellipse(r() * w, r() * w, 6 + r() * 26, 4 + r() * 18, r() * 3, 0, 7); g.fill(); }
    for (let i = 0; i < 18; i++) { g.fillStyle = 'rgba(110,50,20,0.18)'; g.fillRect(r() * w, r() * w, 2 + r() * 3, 20 + r() * 60); } // coulures
    g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(0, 0, w, 6); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, w - 6, w, 6);
    if (rivets) for (const y of [16, w - 16]) for (let x = 16; x < w; x += 32) {
      g.fillStyle = '#1c1918'; g.beginPath(); g.arc(x + 1, y + 1, 6, 0, 7); g.fill();
      g.fillStyle = '#5a524c'; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,230,200,0.35)'; g.beginPath(); g.arc(x - 1.5, y - 1.5, 2, 0, 7); g.fill();
    }
    grain(g, w, w, 1500, 0.08);
  }, { repeat: rep });
}
// la grille au-dessus de la fosse (trous transparents)
function grateTex() {
  return canvasTex(256, 256, (g, w) => {
    g.clearRect(0, 0, w, w);
    g.fillStyle = '#2b2a2c';
    for (let i = 0; i <= 8; i++) { g.fillRect(i * 32 - 4, 0, 8, w); g.fillRect(0, i * 32 - 3, w, 6); }
    g.fillStyle = 'rgba(255,255,255,0.12)'; for (let i = 0; i <= 8; i++) g.fillRect(i * 32 - 4, 0, 2, w);
  }, { repeat: [6, 9.5] });
}
// la tresse sculptée de la robe de l'idole
function braidTex() {
  return canvasTex(128, 512, (g, w, h) => {
    g.fillStyle = '#4b4854'; g.fillRect(0, 0, w, h);
    for (let y = -64; y < h + 64; y += 64) for (const s of [-1, 1]) {
      g.strokeStyle = '#2a2730'; g.lineWidth = 18; g.beginPath(); g.ellipse(w / 2 + s * 14, y + (s > 0 ? 32 : 0), 30, 40, s * 0.5, 0, 7); g.stroke();
      g.strokeStyle = '#6e6a78'; g.lineWidth = 8; g.beginPath(); g.ellipse(w / 2 + s * 14, y + (s > 0 ? 32 : 0), 30, 40, s * 0.5, 0, 7); g.stroke();
    }
    g.fillStyle = '#2a2730'; g.fillRect(0, 0, 10, h); g.fillRect(w - 10, 0, 10, h);
  }, { repeat: [1, 6] });
}
// le masque doré ciselé
function maskTex() {
  return canvasTex(512, 256, (g, w, h) => {
    // u fait le tour (l'avant du masque est au milieu), v va du menton au sommet
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#8a6418'); gr.addColorStop(0.5, '#f0cc5c'); gr.addColorStop(1, '#8a6418'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(90,55,10,0.55)'; g.lineWidth = 3;
    for (const x of [0.3, 0.38, 0.62, 0.7]) { g.beginPath(); g.moveTo(x * w, 0); g.lineTo(x * w, h); g.stroke(); } // rainures verticales
    for (const y of [0.32, 0.36]) { g.beginPath(); g.moveTo(0, y * h); g.lineTo(w, y * h); g.stroke(); } // bandeau du front
    g.fillStyle = 'rgba(255,248,210,0.3)'; g.fillRect(0.495 * w, 0, 0.01 * w, h); // arête centrale qui brille
    g.fillStyle = 'rgba(60,35,5,0.35)'; for (const x of [0.42, 0.58]) g.fillRect(x * w - 2, 0.6 * h, 4, 0.4 * h); // joues
  });
}
// un vitrail aveugle (rétro-éclairé) : cellules colorées, plombs, un motif au centre
function stainedTex(kind) {
  const P = [['#1f8a3a', '#3fbf4f', '#7dff6a', '#1d6b5a'], ['#2a9a4a', '#4aff4a', '#1d5a3a', '#9ad84a'], ['#1f7a3a', '#5adf5a', '#c8a030', '#2a6a3a'], ['#5b2a9e', '#7d3fd0', '#2f9a5a', '#4aff8a']][kind % 4]; // dominante verte (DA 2.1), un vitrail sur quatre garde du violet
  return canvasTex(256, 512, (g, w, h) => {
    const r = rnd(31 + kind * 7);
    g.fillStyle = '#0b0a0d'; g.fillRect(0, 0, w, h);
    // cellules (grille déformée)
    const cols = 5, rows = 11, pts = [];
    for (let j = 0; j <= rows; j++) { pts.push([]); for (let i = 0; i <= cols; i++) pts[j].push([i * w / cols + (i % cols ? (r() - 0.5) * 22 : 0), j * h / rows + (j % rows ? (r() - 0.5) * 22 : 0)]); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const c = P[Math.floor(r() * P.length)];
      g.fillStyle = c; g.globalAlpha = 0.55 + r() * 0.35;
      g.beginPath(); g.moveTo(...pts[j][i]); g.lineTo(...pts[j][i + 1]); g.lineTo(...pts[j + 1][i + 1]); g.lineTo(...pts[j + 1][i]); g.closePath(); g.fill();
      g.globalAlpha = 1; g.strokeStyle = '#0b0a0d'; g.lineWidth = 5; g.stroke();
    }
    // motif central
    const cx = w / 2, lead = () => { g.strokeStyle = '#0b0a0d'; g.lineWidth = 6; g.stroke(); };
    const halo = (x, y, rr, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill(); lead(); for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; g.beginPath(); g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); g.lineTo(x + Math.cos(a) * rr * 1.5, y + Math.sin(a) * rr * 1.5); lead(); } };
    const monk = (x, y, s, kneel) => { // moine en robe à capuche pointue
      g.fillStyle = '#6a4a32'; g.beginPath(); g.moveTo(x, y - 70 * s); g.lineTo(x + 26 * s, y - 20 * s); g.lineTo(x + 34 * s, y + (kneel ? 40 : 90) * s); g.lineTo(x - 34 * s, y + (kneel ? 40 : 90) * s); g.lineTo(x - 26 * s, y - 20 * s); g.closePath(); g.fill(); lead();
      g.fillStyle = '#1a1210'; g.beginPath(); g.ellipse(x, y - 30 * s, 12 * s, 15 * s, 0, 0, 7); g.fill();
      g.fillStyle = '#eafff0'; for (const d of [-5, 5]) { g.beginPath(); g.arc(x + d * s, y - 32 * s, 2.5 * s, 0, 7); g.fill(); }
    };
    if (kind === 0) { // Lindomitus : longue robe grise, masque d'or
      halo(cx, 150, 46, '#f2c24a');
      g.fillStyle = '#8a8794'; g.beginPath(); g.moveTo(cx - 20, 190); g.lineTo(cx + 20, 190); g.lineTo(cx + 58, 470); g.lineTo(cx - 58, 470); g.closePath(); g.fill(); lead();
      g.fillStyle = '#5c5966'; g.fillRect(cx - 7, 200, 14, 270); g.beginPath(); g.ellipse(cx, 196, 52, 14, 0, 0, 7); g.fill(); lead();
      g.fillStyle = '#f2c24a'; g.beginPath(); g.ellipse(cx, 140, 22, 36, 0, 0, 7); g.fill(); lead();
      g.fillStyle = '#e8ffff'; for (const d of [-8, 8]) { g.beginPath(); g.arc(cx + d, 136, 3.5, 0, 7); g.fill(); }
      g.fillStyle = '#d8a72a'; g.fillRect(cx - 4, 170, 8, 60);
    } else if (kind === 1) { // deux moines qui prient
      halo(cx, 110, 34, '#f2c24a'); monk(cx - 50, 330, 1, true); monk(cx + 50, 330, 1, true);
      g.fillStyle = '#5a5560'; g.fillRect(20, 400, w - 40, 26); lead();
    } else if (kind === 2) { // un moine passe le karcher sur un rocher gluant (détail drôle)
      g.fillStyle = '#5a5060'; g.beginPath(); g.moveTo(130, 260); g.lineTo(230, 240); g.lineTo(240, 330); g.lineTo(150, 360); g.lineTo(110, 320); g.closePath(); g.fill(); lead();
      g.fillStyle = '#36c4e8'; g.beginPath(); g.ellipse(180, 290, 70, 60, 0.2, 0, 7); g.globalAlpha = 0.65; g.fill(); g.globalAlpha = 1; lead();
      monk(70, 320, 0.9, false);
      g.strokeStyle = '#dff8ff'; g.lineWidth = 8; g.beginPath(); g.moveTo(92, 300); g.lineTo(150, 280); g.stroke();
      halo(cx, 90, 26, '#f2c24a');
    } else { // la pince sacrée tient la pierre
      g.fillStyle = '#7a4a2a'; g.fillRect(cx - 8, 0, 16, 160); lead();
      g.fillStyle = '#5a5a62'; g.beginPath(); g.moveTo(cx - 60, 160); g.lineTo(cx + 60, 160); g.lineTo(cx + 40, 200); g.lineTo(cx - 40, 200); g.closePath(); g.fill(); lead();
      for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx + s * 50, 195); g.lineTo(cx + s * 80, 260); g.lineTo(cx + s * 50, 320); g.lineWidth = 16; g.strokeStyle = '#5a5a62'; g.stroke(); }
      g.fillStyle = '#6a6070'; g.beginPath(); g.moveTo(cx - 55, 230); g.lineTo(cx + 50, 220); g.lineTo(cx + 65, 300); g.lineTo(cx - 10, 330); g.lineTo(cx - 60, 290); g.closePath(); g.fill(); lead();
      halo(cx, 440, 30, '#7dff6a');
    }
    // bord sombre (le plomb du cadre)
    g.strokeStyle = '#0b0a0d'; g.lineWidth = 14; g.strokeRect(0, 0, w, h);
  });
}
// bannière de tissu violet avec le masque de Lindomitus (bas en pointe)
function bannerTex() {
  return canvasTex(256, 768, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#2e1546'; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w, h - 140); g.lineTo(w / 2, h); g.lineTo(0, h - 140); g.closePath(); g.fill();
    g.strokeStyle = '#c99a2e'; g.lineWidth = 10; g.beginPath(); g.moveTo(14, 0); g.lineTo(14, h - 146); g.lineTo(w / 2, h - 16); g.lineTo(w - 14, h - 146); g.lineTo(w - 14, 0); g.stroke();
    for (let y = 0; y < h; y += 6) { g.fillStyle = `rgba(0,0,0,${0.05 + 0.05 * Math.sin(y * 0.3)})`; g.fillRect(0, y, w, 3); }
    // le masque
    const cx = w / 2, cy = 300;
    g.fillStyle = '#e3b544'; g.beginPath(); g.ellipse(cx, cy, 56, 92, 0, 0, 7); g.fill();
    g.fillStyle = '#a77a22'; g.fillRect(cx - 4, cy - 92, 8, 184); g.fillRect(cx - 12, cy + 70, 24, 120);
    g.fillStyle = '#e8ffff'; for (const d of [-20, 20]) { g.beginPath(); g.ellipse(cx + d, cy - 14, 9, 6, 0, 0, 7); g.fill(); }
    g.strokeStyle = '#e3b544'; g.lineWidth = 6; for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2; g.beginPath(); g.moveTo(cx + Math.cos(a) * 110, cy + Math.sin(a) * 130); g.lineTo(cx + Math.cos(a) * 125, cy + Math.sin(a) * 148); g.stroke(); }
  });
}
// plaque de fer avec un texte (humour discret)
function plaqueTex(lines) {
  return canvasTex(1024, 256, (g, w, h) => {
    g.fillStyle = '#231e1c'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#8a6a2a'; g.lineWidth = 10; g.strokeRect(14, 14, w - 28, h - 28);
    g.fillStyle = '#e8d6a8'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const fs = lines.length > 1 ? 70 : 84; g.font = `700 ${fs}px Georgia, 'Times New Roman', serif`;
    lines.forEach((l, i) => g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * (fs + 10)));
    for (const [x, y] of [[40, 40], [w - 40, 40], [40, h - 40], [w - 40, h - 40]]) { g.fillStyle = '#5a4a30'; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); }
  });
}
// un cadran à aiguille
function gaugeTex(seed) {
  return canvasTex(128, 128, (g, w) => {
    const c = w / 2, r = rnd(seed);
    g.fillStyle = '#2a2420'; g.beginPath(); g.arc(c, c, 62, 0, 7); g.fill();
    g.fillStyle = '#e8dcc0'; g.beginPath(); g.arc(c, c, 52, 0, 7); g.fill();
    g.strokeStyle = '#3a2a20'; g.lineWidth = 3; for (let k = 0; k <= 10; k++) { const a = Math.PI * 0.75 + k / 10 * Math.PI * 1.5; g.beginPath(); g.moveTo(c + Math.cos(a) * 40, c + Math.sin(a) * 40); g.lineTo(c + Math.cos(a) * 50, c + Math.sin(a) * 50); g.stroke(); }
    g.strokeStyle = '#b01a10'; g.lineWidth = 6; g.beginPath(); g.arc(c, c, 46, Math.PI * 1.95, Math.PI * 2.25); g.stroke();
    const a = Math.PI * 0.75 + (0.2 + r() * 0.7) * Math.PI * 1.5; g.strokeStyle = '#111'; g.lineWidth = 4; g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.cos(a) * 42, c + Math.sin(a) * 42); g.stroke();
  });
}
// une page du livre de prière
const bookTex = () => canvasTex(256, 192, (g, w, h) => {
  g.fillStyle = '#e6d6b0'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#9a1a12'; g.font = '700 40px Georgia, serif'; g.fillText('L', 14, 50);
  g.fillStyle = 'rgba(40,30,20,0.75)'; for (let y = 30; y < h - 10; y += 12) g.fillRect(y < 56 ? 50 : 14, y, w - (y < 56 ? 64 : 28) - Math.random() * 30, 4);
  g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(w - 10, 0, 10, h);
});

// ---------- matériaux ----------
function materials() {
  const S = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...o });
  const m = {
    stone: S({ map: masonryTex('#3d3847', [1, 1]) }),
    stoneDark: S({ map: masonryTex('#2c2834', [1, 1]) }),
    stoneSmooth: S({ color: 0x4a4654, roughness: 0.8 }),
    floor: S({ map: flagTex(), roughness: 0.75 }),
    rock: S({ color: 0x433b4c, roughness: 0.95, flatShading: true }),
    rockLight: S({ color: 0x5a5060, roughness: 0.95, flatShading: true }),
    iron: S({ map: ironTex([1, 1]), metalness: 0.55, roughness: 0.55 }),
    ironPlain: S({ color: 0x2c2826, metalness: 0.6, roughness: 0.5 }),
    rust: S({ color: 0x6b3d22, metalness: 0.3, roughness: 0.75 }),
    brass: S({ color: 0x8a6a34, metalness: 0.85, roughness: 0.45 }),
    gold: S({ map: maskTex(), metalness: 0.9, roughness: 0.28 }),
    goldPlain: S({ color: 0xd4a843, metalness: 0.9, roughness: 0.3 }),
    idol: S({ color: 0x45424f, roughness: 0.85 }),
    braid: S({ map: braidTex(), roughness: 0.85 }),
    wax: S({ color: 0xb8925c, roughness: 0.45 }),
    waxRed: S({ color: 0x8a1e1a, roughness: 0.6 }),
    chrome: S({ color: 0xc8ccd2, metalness: 1, roughness: 0.18 }),
    rubber: S({ color: 0x151414, roughness: 0.9 }),
    wood: S({ color: 0x3a2618, roughness: 0.85 }),
    grate: S({ map: grateTex(), alphaTest: 0.5, metalness: 0.6, roughness: 0.5, side: THREE.DoubleSide }),
    black: new THREE.MeshBasicMaterial({ color: 0x000000 }),
  };
  m.grate.userData.noShadow = true;
  // les vraies matières (textures photo), si leurs images sont là : voir matieres.js
  const P = (cle, nom, o) => { m[cle] = pbr(nom, m[cle], o); };
  P('stone', 'dark_rock_02', { taille: 3.2, relief: 1.3, color: 0xe4e0ec, roughness: 0.8, humide: 0.8, suie: 0.7 });
  P('stoneSmooth', 'dark_rock_02', { taille: 2.2, relief: 1.1, color: 0xfffaff, roughness: 0.8, humide: 0.7, suie: 0.6 });
  P('stoneDark', 'red_sandstone_tiles', { taille: 4.5, relief: 1.3, color: 0xcac6d0, roughness: 0.75, humide: 0.8, suie: 0.7 });
  P('floor', 'red_sandstone_tiles', { taille: 5, relief: 2, color: 0xffffff, roughness: 0.72, humide: 1, suie: 0.7 });
  P('rock', 'dark_rock', { taille: 5, relief: 1.6, color: 0xfff6ff, roughness: 0.9, humide: 0.5, suie: 0.3, flatShading: true });
  P('rockLight', 'dark_rock', { taille: 2.4, relief: 1.6, color: 0xffffff, roughness: 0.85, humide: 0.6, suie: 0.1, flatShading: true });
  // tout le métal a entièrement la couleur de la texture rouille : pas de taches, pas d'acier dessous
  const fer = { relief: 1.6, roughness: 1, metalness: 0.25, humide: 0, suie: 0, color: new THREE.Color(1.1, 1.1, 1.1), envMapIntensity: 0.3 };
  P('iron', 'rust_coarse_01', { ...fer, taille: 1.8 });
  P('ironPlain', 'rust_coarse_01', { ...fer, taille: 1.3 });
  P('rust', 'rust_coarse_01', { ...fer, taille: 1.1 });
  // l'antidérapant : la limite entre le sol et les grilles, relief du métal strié et couleur de la rouille
  m.tread = pbr('metal_plate', m.iron, { ...fer, taille: 1.1, relief: 1.6 });
  if (m.tread !== m.iron) m.tread.map = m.rust.map;
  rouiller(m.grate, { gain: 0.8 });
  // ces photos sont très sombres : sans ce gain, la pierre et les dalles disparaissent dans le noir
  if (m.floor.userData.metres) for (const [k, g] of [['stone', 4], ['stoneSmooth', 3], ['stoneDark', 3.5], ['floor', 3.5], ['rock', 2.5], ['rockLight', 2.5]]) m[k].color.multiplyScalar(g);
  for (const k of ['brass', 'gold', 'goldPlain', 'chrome']) { m[k].envMap = refletsPrets(); m[k].envMapIntensity = 0.45; }
  m.cuir = pbr('brown_leather', m.waxRed, { taille: 0.5, color: 0xb08a70, roughness: 0.8, humide: 0, suie: 0.4 });
  return m;
}

// des points lumineux (flammes, halos) : un seul appel de dessin, scintillement dans le shader
function glowPoints(list, { flame = false, fog }) {
  const n = list.length, pos = new Float32Array(n * 3), size = new Float32Array(n), col = new Float32Array(n * 3), ph = new Float32Array(n);
  list.forEach((p, i) => { pos.set([p.x, p.y, p.z], i * 3); size[i] = p.s; const c = new THREE.Color(p.c ?? 0xffb050); col.set([c.r, c.g, c.b], i * 3); ph[i] = p.ph ?? Math.random() * 100; });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: 600 }, uNear: { value: Math.abs(fog.near) }, uFar: { value: fog.far }, uGain: { value: 1 } },
    vertexShader: `attribute float aSize; attribute vec3 aCol; attribute float aPh; uniform float uTime, uScale, uNear, uFar, uGain;
      varying vec3 vCol; varying float vF, vK, vVent;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0);
        float k = ${VACILLE_GLSL}; // vacillement lent mais bien visible
        vK = k; vVent = 0.3*sin(uTime*1.1 + position.x*0.6) + 0.18*sin(uTime*2.7 + position.z) + 0.1*sin(uTime*7.0 + aPh); vCol = aCol; vF = 1.0 - smoothstep(uNear, uFar, -mv.z);
        gl_PointSize = aSize * k * uScale / max(0.5, -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: flame
      ? `varying vec3 vCol; varying float vF, vK, vVent; void main(){ vec2 p = gl_PointCoord*2.0-1.0; float y = (1.0 - p.y) * 0.5;
          float x = abs(p.x - vVent*y*y*1.1); // le courant d'air couche la flamme
          float d = x / max(0.001, 0.62*pow(y, 0.45)*pow(1.0-y, 0.75)); // forme de goutte
          float a = smoothstep(1.0, 0.35, d); if (a<0.02) discard;
          float coeur = smoothstep(0.75, 0.0, d)*smoothstep(0.95, 0.3, y);
          vec3 c = mix(vec3(0.08,0.14,0.6), mix(vCol, vec3(1.0,0.86,0.5), coeur)*(1.0+0.7*coeur), smoothstep(0.03, 0.25, y)); // pied bleu, coeur clair
          gl_FragColor = vec4(c*a*vF*(0.45+0.8*vK), a*vF); }`
      : `varying vec3 vCol; varying float vF, vK; void main(){ float d = length(gl_PointCoord*2.0-1.0); float a = pow(max(0.0,1.0-d), 2.2);
          if (a<0.005) discard; gl_FragColor = vec4(vCol*a*vF*vK, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false;
  return pts;
}

// un faisceau de projecteur (cône additif qui s'estompe)
function beamMesh(len, r0, r1, color) {
  const g = new THREE.CylinderGeometry(r1, r0, len, 24, 1, true); g.translate(0, -len / 2, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color(color) }, uLen: { value: len }, uK: { value: 1 } },
    vertexShader: `varying float vT; varying vec3 vN, vV; uniform float uLen; void main(){ vT = -position.y/uLen; vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying float vT; varying vec3 vN, vV; uniform vec3 uCol; uniform float uK; void main(){ float e = pow(abs(dot(vN, vV)), 1.6); float a = (1.0-vT)*(1.0-vT)*e*0.07*uK; gl_FragColor = vec4(uCol*a, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  return new THREE.Mesh(g, mat);
}

// ======================================================================
export function buildCathedral(scene) {
  const C = CATH, root = new THREE.Group(), B = new Batch(), mt = materials();
  const fog = scene.fog;
  let idolG = null, pitDoors = null;
  const colliders = [], flames = [], glows = [], anim = { lights: [], chains: [], beams: [], pulses: [] };
  const rivets = []; // têtes de rivets sur les cerclages
  const CIRE = { uTime: { value: 0 }, uGain: { value: 1 } };
  const candleI = []; // [x, y, z, rayon, hauteur, rouge?]
  const r = rnd(2024);
  let floorGeo = null;
  const add = (o) => { root.add(o); return o; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const M = (g, mat) => { if (!mat.userData.metres) return g; const o = uvMetres(g); if (mat.flatShading) o.computeVertexNormals(); return o; }; // UV en mètres pour les vraies matières
  // ---------------- le slime : rigoles [x0, z0, x1, z1] et flaques [x, z, rayon, force] ----------------
  const RIG = [
    [-25, 11.15, 17.2, 12.05], [23, 11.15, 35, 12.05], [-25, -12.05, 35, -11.15], // le long de la nef
    [-3.45, 10.65, -2.55, 11.2], [-3.45, -11.2, -2.55, -10.65], // vers la fosse sous la grille
    [-3.45, 12, -2.55, 19.4], [-3.45, -19.4, -2.55, -12], [28.55, 12, 29.45, 19.4], // depuis les tuyaux des bas-côtés
  ];
  const FL = [[-1.6, 13.2, 1.5], [-5, 11, 1.2], [8.4, 10.6, 1.7], [9.6, -9, 1.5], [-8.6, -10.8, 1.6], [-8.3, 4, 1.3, 0.8], [8.2, 3.2, 1.2, 0.8], [14, -10.6, 1.5], [25.5, -10.4, 1.7], [27.6, 13.4, 1.6], [12, 12.6, 1.3], [-4.6, 17.8, 1.7], [-1.4, -17.9, 1.7], [30.8, 17.6, 1.7], [33, -3, 1.4, 0.7], [16, 4.5, 1.2, 0.7], [-27.5, 9, 1.3, 0.7]];
  const slime = slimeMat(SLIME), coule = slimeMat(SLIME, { flux: [0.16, 0.05], gonfle: 0 });
  // une ferrure : un collier de métal riveté qui serre une poutre de pierre (section w × h) à la position t (0 à 1) de sa courbe
  const ferrure = (pts, t, w, h, side, long = 0.5) => {
    const f = t * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), c = pts[i].clone().lerp(pts[i + 1], f - i), d = pts[i + 1].clone().sub(pts[i]).normalize(), n = new THREE.Vector3().crossVectors(side, d).normalize();
    B.add(sweepBox([c.clone().addScaledVector(d, -long / 2), c.clone().addScaledVector(d, long / 2)], w + 0.12, h + 0.12, side), mt.iron);
    for (const a of [-1, 1]) for (const b of [-0.3, 0.3]) for (const e of [-1, 1]) { const q = c.clone().addScaledVector(d, a * long * 0.32).addScaledVector(n, b * h).addScaledVector(side, e * (w / 2 + 0.07)); rivets.push([q.x, q.y, q.z]); }
  };
  // une clef de voûte : un gros bossage de pierre sous le croisement, cerclé de fer, avec un anneau
  const clef = (x, y, z, R = 1) => {
    B.add(new THREE.CylinderGeometry(R * 1.05, R * 0.8, 1.1, 8), mt.stoneSmooth, mtx(x, y, z, 0, Math.PI / 8));
    B.add(new THREE.CylinderGeometry(R * 0.55, R * 0.25, 0.5, 8), mt.stoneDark, mtx(x, y - 0.78, z, 0, Math.PI / 8));
    B.add(new THREE.CylinderGeometry(R * 1.03, R * 0.97, 0.26, 16, 1, true), mt.iron, mtx(x, y + 0.05, z));
    B.add(new THREE.TorusGeometry(R * 0.26, 0.06, 6, 14), mt.ironPlain, mtx(x, y - 1.2, z));
    for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * Math.PI * 2; rivets.push([x + Math.cos(a) * R * 1.03, y + 0.05, z + Math.sin(a) * R * 1.03]); }
  };
  const solid = (x, y, z, hx, hy, hz, rotY) => colliders.push({ x, y, z, hx, hy, hz, rotY });

  // ---------------- le sol : dalles, allée centrale, grille au-dessus de la fosse ----------------
  const GZ = { x0: -6.5, x1: 6.5, z0: -9.8, z1: 9.8 }; // la zone de travail sous le rocher
  {
    const sh = new THREE.Shape();
    sh.moveTo(-C.hx, -C.hz); sh.lineTo(C.hx, -C.hz); sh.lineTo(C.hx, C.hz); sh.lineTo(-C.hx, C.hz); sh.closePath();
    for (const Z of [GZ, C.PIT]) { const hole = new THREE.Path(); hole.moveTo(Z.x0, -Z.z0); hole.lineTo(Z.x0, -Z.z1); hole.lineTo(Z.x1, -Z.z1); hole.lineTo(Z.x1, -Z.z0); hole.closePath(); sh.holes.push(hole); }
    const g = new THREE.ShapeGeometry(sh), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + C.hx) / (2 * C.hx), (p.getY(i) + C.hz) / (2 * C.hz));
    floorGeo = g;
    // la fosse sous la grille : un slime vert épais qui bouillonne et éclaire le rocher par dessous
    const pitD = 0.7;
    const gooFloor = new THREE.Mesh(new THREE.PlaneGeometry(GZ.x1 - GZ.x0, GZ.z1 - GZ.z0), slimeMat(SLIME, { echelle: 0.34, flux: [0.1, 0.07], gonfle: 0 }));
    gooFloor.rotation.x = -Math.PI / 2; gooFloor.position.y = -pitD; add(gooFloor);
    for (const [x, z, w, d] of [[0, GZ.z0, GZ.x1 - GZ.x0, 0], [0, GZ.z1, GZ.x1 - GZ.x0, 0], [GZ.x0, 0, 0, GZ.z1 - GZ.z0], [GZ.x1, 0, 0, GZ.z1 - GZ.z0]]) B.add(box(w || 0.1, pitD, d || 0.1), mt.stoneDark, mtx(x, -pitD / 2, z));
    const grate = new THREE.Mesh(new THREE.PlaneGeometry(GZ.x1 - GZ.x0, GZ.z1 - GZ.z0), mt.grate); grate.rotation.x = -Math.PI / 2; grate.position.y = -0.02; grate.receiveShadow = true; add(grate);
    // cadre en fer autour de la grille + poutres sous la grille
    for (const [x, z, w, d] of [[0, GZ.z0 - 0.45, GZ.x1 - GZ.x0 + 1.8, 0.9], [0, GZ.z1 + 0.45, GZ.x1 - GZ.x0 + 1.8, 0.9], [GZ.x0 - 0.45, 0, 0.9, GZ.z1 - GZ.z0], [GZ.x1 + 0.45, 0, 0.9, GZ.z1 - GZ.z0]]) B.add(box(w, 0.08, d), mt.tread, mtx(x, 0.03, z));
    for (let x = GZ.x0 + 2.2; x < GZ.x1 - 1; x += 2.2) B.add(box(0.25, 0.5, GZ.z1 - GZ.z0), mt.ironPlain, mtx(x, -0.3, 0));
    // la fosse sans fond : un puits noir sous une grille à deux battants qui s'ouvrent vers le bas
    {
      const P = C.PIT, cx = (P.x0 + P.x1) / 2, w = P.x1 - P.x0, d = P.z1 - P.z0, D = 90;
      const shaftMat = new THREE.MeshStandardMaterial({ color: 0x15110f, roughness: 1, side: THREE.BackSide });
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(w, D, d), shaftMat); shaft.position.set(cx, -D / 2 - 0.05, 0); add(shaft);
      for (let k = 0; k < 7; k++) { const y = -2 - k * 3.5; for (const [x, z, ww, dd] of [[cx, P.z0 + 0.1, w, 0.2], [cx, P.z1 - 0.1, w, 0.2], [P.x0 + 0.1, 0, 0.2, d], [P.x1 - 0.1, 0, 0.2, d]]) B.add(box(ww, 0.25, dd), mt.ironPlain, mtx(x, y, z)); }
      const deep = new THREE.PointLight(0xd0361a, 40, 22, 1.3); deep.position.set(cx, -9, 0); add(deep); anim.pulses.push({ l: deep, base: 40, f: 0.25 });
      const abyss = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color: 0x4a0d05 })); abyss.rotation.x = -Math.PI / 2; abyss.position.set(cx, -D + 0.5, 0); add(abyss);
      for (const [x, z, ww, dd] of [[cx, P.z0 - 0.2, w + 0.8, 0.4], [cx, P.z1 + 0.2, w + 0.8, 0.4], [P.x0 - 0.2, 0, 0.4, d], [P.x1 + 0.2, 0, 0.4, d]]) B.add(box(ww, 0.1, dd), mt.tread, mtx(x, 0.04, z));
      // chevrons jaunes et noirs sur le cadre : danger
      for (let x = P.x0 + 0.4; x < P.x1 - 0.2; x += 0.8) for (const z of [P.z0 - 0.2, P.z1 + 0.2]) B.add(box(0.4, 0.02, 0.36), mt.brass, mtx(x, 0.1, z));
      pitDoors = [];
      for (const sg of [-1, 1]) {
        const piv = new THREE.Group(); piv.position.set(cx, -0.02, sg * P.z1); add(piv);
        const leaf = new THREE.Mesh(new THREE.PlaneGeometry(w, d / 2), mt.grate); leaf.rotation.x = -Math.PI / 2; leaf.position.z = -sg * d / 4; leaf.receiveShadow = true; piv.add(leaf);
        for (const [x, z, ww, dd] of [[0, -sg * 0.1, w, 0.2], [0, -sg * (d / 2 - 0.1), w, 0.2], [-w / 2 + 0.1, -sg * d / 4, 0.2, d / 2], [w / 2 - 0.1, -sg * d / 4, 0.2, d / 2]]) { const b = new THREE.Mesh(box(ww, 0.12, dd), mt.iron); b.position.set(x, -0.06, z); piv.add(b); }
        piv.userData.s = sg; pitDoors.push(piv);
      }
    }
    const gl = new THREE.PointLight(0x7dff3a, 26, 10, 1.5); gl.position.set(0, -0.3, 0); add(gl); anim.pulses.push({ l: gl, base: 26, f: 0.7 });
    // les rigoles : bordures de pierre, slime qui avance, et de petites passerelles de fer
    const rig = new THREE.Mesh(nappes(RIG, 0.03), coule); add(rig);
    bordures(RIG, (x, z, w, d) => B.add(box(w, 0.12, d), mt.stoneDark, mtx(x, 0.05, z)));
    B.add(box(2.6, 0.06, 1.5), mt.tread, mtx(3.4, 0.14, -11.6)); // sous les rails du chariot
    for (const [x, z, le] of [[-12, 11.6, 0], [12, 11.6, 0], [-12, -11.6, 0], [20, -11.6, 0], [28, -11.6, 0], [-3, 17, 1], [-3, -17, 1]]) { // passerelles bombées, toujours au milieu d'une travée (jamais devant un pilier)
      const pts = Array.from({ length: 9 }, (_, k) => { const u = (k / 8 - 0.5) * 1.9, y = 0.08 + 0.17 * Math.cos(u / 0.95 * Math.PI / 2); return le ? V(x + u, y, z) : V(x, y, z + u); });
      B.add(sweepBox(pts, 1.5, 0.06, le ? V(0, 0, 1) : V(1, 0, 0)), mt.tread);
      for (const s of [-1, 1]) B.add(sweepBox(pts.map((p) => (le ? V(p.x, p.y + 0.05, z + s * 0.75) : V(x + s * 0.75, p.y + 0.05, p.z))), 0.09, 0.12, le ? V(0, 0, 1) : V(1, 0, 0)), mt.iron);
    }
    // les tuyaux qui se déversent dans les rigoles
    for (const [x, s] of [[-3, 1], [-3, -1], [29, 1]]) {
      const bas = x > 20, z = s * (C.hz - (bas ? 2.2 : 0.1)), y = bas ? 0.72 : 1.75, zb = s * (C.hz - (bas ? 2.75 : 1.25)); // sous l'escalier du balcon, il sort du flanc des marches
      B.add(cylBetween(V(x, y, z), V(x, y, zb), 0.42, 0.42, 16), mt.rust);
      for (const zz of [z - s * 0.35, zb + s * 0.06]) B.add(cylBetween(V(x, y, zz - 0.07), V(x, y, zz + 0.07), 0.53, 0.53, 16), mt.iron);
      const bouche = new THREE.Mesh(new THREE.CircleGeometry(0.36, 20), slime); bouche.position.set(x, y, zb - s * 0.02); bouche.rotation.y = s > 0 ? Math.PI : 0; add(bouche);
      const n = new THREE.Mesh(nappeGeo(y + 0.1, 0.33, 0.62), slime); n.position.set(x, -0.02, zb); n.rotation.y = s > 0 ? Math.PI : 0; add(n);
      const l = new THREE.PointLight(0x7dff3a, 12, 9, 1.6); l.position.set(x, 1.3, zb - s * 1.6); add(l); anim.pulses.push({ l, base: 12, f: 0.5 });
      glows.push({ x, y: 0.9, z: zb - s * 0.8, s: 3, c: 0x2f7a16, ph: r() * 9 });
    }
    // des lueurs vertes au ras des rigoles
    for (const [x, z] of [[-18, 11.6], [-18, -11.6], [14, 11.2], [20, -11.6], [9.5, -11]]) { const l = new THREE.PointLight(0x7dff3a, 8, 8, 1.6); l.position.set(x, 0.9, z); add(l); anim.pulses.push({ l, base: 8, f: 0.4 + r() * 0.4 }); }
    // la vapeur : de grands halos très faibles au-dessus du liquide
    for (let k = 0; k < 10; k++) glows.push({ x: (r() - 0.5) * 11, y: 0.4 + r() * 1.2, z: (r() - 0.5) * 17, s: 5 + r() * 3, c: 0x0e2a0a, ph: r() * 9 });
    for (let k = 0; k < 14; k++) glows.push({ x: -24 + k * 4.2, y: 0.5, z: (k % 2 ? 1 : -1) * 11.6, s: 3.5 + r() * 2, c: 0x11300c, ph: r() * 9 });
  }

  // ---------------- les piliers (faisceaux de colonnes) et les arcades ----------------
  const PILLAR_R = 0.95;
  for (const x of C.PX) for (const s of [-1, 1]) {
    const z = s * C.PZ;
    B.add(new THREE.CylinderGeometry(1.55, 1.7, 1.2, 8), mt.stoneDark, mtx(x, 0.6, z, 0, Math.PI / 8));
    B.add(new THREE.CylinderGeometry(1.35, 1.45, 0.25, 8), mt.stoneSmooth, mtx(x, 1.32, z, 0, Math.PI / 8));
    B.add(new THREE.CylinderGeometry(PILLAR_R, PILLAR_R, C.SPRING - 1.4, 12), mt.stone, mtx(x, 1.4 + (C.SPRING - 1.4) / 2, z));
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; B.add(new THREE.CylinderGeometry(0.34, 0.34, C.SPRING - 1.4, 8), mt.stoneSmooth, mtx(x + Math.cos(a) * 0.95, 1.4 + (C.SPRING - 1.4) / 2, z + Math.sin(a) * 0.95)); }
    for (const y of [C.ARC_SPRING, C.SPRING]) B.add(new THREE.CylinderGeometry(1.55, 1.2, 0.7, 8), mt.stoneSmooth, mtx(x, y - 0.1, z, 0, Math.PI / 8));
    // cerclages de fer riveté
    for (const y of [3.2, 10.5]) for (let k = 0; k < 12; k++) { const a = (k + 0.5) / 12 * Math.PI * 2; rivets.push([x + Math.sin(a) * 1.33, y, z + Math.cos(a) * 1.33]); }
    for (const y of [3.2, 10.5, 15.5]) B.add(new THREE.CylinderGeometry(1.36, 1.36, 0.42, 12, 1, true), mt.iron, mtx(x, y, z));
    // bougies sur le socle
    for (let k = 0; k < 9; k++) { const a = r() * Math.PI * 2, rr = 1.15 + r() * 0.35; candleI.push([x + Math.cos(a) * rr, 1.45, z + Math.sin(a) * rr, 0.045 + r() * 0.03, 0.12 + r() * 0.3]); }
    solid(x, 3, z, 1.3, 3, 1.3);
  }
  // arcades le long des piliers (vers les bas-côtés) + murs au-dessus (claire-voie)
  for (const s of [-1, 1]) {
    const z = s * C.PZ, sh = new THREE.Shape();
    const ys = C.ARC_SPRING, top = C.SPRING;
    sh.moveTo(-C.hx, 0); sh.lineTo(C.PX[0] - 1, 0);
    for (let i = 0; i < C.PX.length - 1; i++) {
      const a = (C.PX[i + 1] - C.PX[i]) / 2 - 1, cx = (C.PX[i] + C.PX[i + 1]) / 2;
      sh.lineTo(cx - a, 0); sh.lineTo(cx - a, ys);
      for (const [u, y] of archPts(a, C.ARC_RISE, ys, 12).slice(1)) sh.lineTo(cx + u, y);
      sh.lineTo(cx + a, 0);
      // moulure de l'arc (pierre)
      const pts = archPts(a + 0.15, C.ARC_RISE + 0.15, ys, 14).map(([u, y]) => V(cx + u, y, z));
      B.add(sweepBox(pts, 1.3, 0.5, V(0, 0, 1)), mt.stoneSmooth);
      B.add(sweepBox(archPts(a + 0.62, C.ARC_RISE + 0.6, ys, 14).map(([u, y]) => V(cx + u, y, z)), 1.5, 0.3, V(0, 0, 1)), mt.stoneDark); // second rouleau
      for (const t of [0.12, 0.34, 0.66, 0.88]) ferrure(pts, t, 1.3, 0.5, V(0, 0, 1), 0.4);
      B.add(box(0.75, 1.25, 1.75), mt.stoneSmooth, mtx(cx, ys + C.ARC_RISE + 0.25, z)); B.add(box(0.5, 0.6, 1.85), mt.iron, mtx(cx, ys + C.ARC_RISE + 0.3, z)); // clef et sa plaque
      for (const e of [-1, 1]) for (const dx of [-0.17, 0.17]) for (const dy of [-0.2, 0.2]) rivets.push([cx + dx, ys + C.ARC_RISE + 0.3 + dy, z + e * 0.94]);
    }
    sh.lineTo(C.hx, 0); sh.lineTo(C.hx, top); sh.lineTo(-C.hx, top); sh.closePath();
    const g = new THREE.ShapeGeometry(sh), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 4, p.getY(i) / 4);
    const wall = new THREE.Mesh(M(g, mt.stone), mt.stone); wall.material.side = THREE.DoubleSide;
    for (const dz of [-0.55, 0.55]) { const w2 = wall.clone(); w2.position.z = z + dz; w2.receiveShadow = true; add(w2); }
    // premier étage : une galerie de pierre au pied des vitraux, avec sa balustrade chargée de bougies
    B.add(box(2 * C.hx, 0.35, 1.9), mt.stoneSmooth, mtx(0, C.AISLE_H - 0.15, z));
    const zg = s * (C.PZ - 1.45), yg = C.AISLE_H + 0.02, bouts = [-C.hx, ...C.PX, C.hx];
    for (let i = 0; i < bouts.length - 1; i++) {
      const xa = bouts[i] + (i ? 1.15 : 0), xb = bouts[i + 1] - (i < bouts.length - 2 ? 1.15 : 0), xm = (xa + xb) / 2, L = xb - xa;
      B.add(box(L, 0.35, 1.1), mt.stoneSmooth, mtx(xm, yg - 0.17, zg + s * 0.35)); B.add(box(L, 0.12, 0.1), mt.iron, mtx(xm, yg - 0.17, zg - s * 0.22));
      B.add(box(L, 0.2, 0.34), mt.stoneSmooth, mtx(xm, yg + 1.0, zg)); // main courante
      const nb = Math.max(2, Math.round(L / 0.62)); for (let k = 0; k <= nb; k++) B.add(box(0.16, 0.9, 0.18), mt.stoneDark, mtx(xa + 0.1 + (L - 0.2) * k / nb, yg + 0.45, zg));
      for (let x = xa + 0.5; x < xb - 0.2; x += 1.25) { B.add(box(0.3, 0.42, 0.7), mt.stoneDark, mtx(x, yg - 0.52, zg + s * 0.35)); B.add(box(0.26, 0.34, 0.4), mt.stoneDark, mtx(x, yg - 0.85, zg + s * 0.55)); } // corbeaux
      if (L > 3) { // un dé de pierre avec sa plaque de fer au milieu
        B.add(box(0.75, 1.35, 0.46), mt.stoneSmooth, mtx(xm, yg + 0.5, zg)); B.add(box(0.52, 0.6, 0.52), mt.iron, mtx(xm, yg + 0.55, zg));
        for (const dx of [-0.18, 0.18]) for (const dy of [-0.2, 0.2]) rivets.push([xm + dx, yg + 0.55 + dy, zg - s * 0.28]);
        for (let k = 0; k < 3; k++) candleI.push([xm + (k - 1) * 0.22, yg + 1.18, zg, 0.07 + r() * 0.03, 0.3 + r() * 0.4]);
      }
      for (let x = xa + 0.3; x < xb - 0.2; x += 0.5 + r() * 1.1) if (Math.abs(x - xm) > 0.6 || L < 3) for (let k = 0, n = 1 + Math.floor(r() * 3); k < n; k++) candleI.push([x + k * 0.17, yg + 1.1, zg + (r() - 0.5) * 0.14, 0.055 + r() * 0.03, 0.2 + r() * 0.4]);
      for (let x = xa + 0.4; x < xb - 0.2; x += 1.1 + r()) candleI.push([x, yg + 0.01, zg + s * (0.35 + r() * 0.25), 0.05 + r() * 0.03, 0.2 + r() * 0.5]);
    }
  }

  // ---------------- la grande voûte : roche brute de l'astéroïde, tenue par des arcs de pierre ferrés ----------------
  {
    const prof = archPts(C.PZ, C.RISE, C.SPRING, 22), nx = 50;
    const cz = -C.PZ + (C.PZ * C.PZ + C.RISE * C.RISE) / (2 * C.PZ);
    const pos = [], idx = [];
    for (let i = 0; i <= nx; i++) {
      const x = -C.hx - 1 + (2 * C.hx + 2) * i / nx;
      prof.forEach(([u, y], j) => {
        // normale vers l'extérieur de l'arc (approximation)
        const ccz = u < 0 ? cz : -cz, n = V(0, y - C.SPRING, u - ccz).normalize();
        const d = 0.4 + fbm(x * 0.18, y * 0.18, u * 0.18, 3) * 2.6 + (fbm(x * 0.6, y * 0.6, u * 0.6, 5) - 0.5) * 0.8;
        pos.push(x, y + n.y * d, u + n.z * d);
        if (i < nx && j < prof.length - 1) { const a = i * prof.length + j, b = a + prof.length; idx.push(a, a + 1, b, b, a + 1, b + 1); }
      });
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const vault = new THREE.Mesh(M(g, mt.rock), mt.rock); vault.material.side = THREE.DoubleSide; vault.receiveShadow = true; add(vault);
    // arcs doubleaux en pierre (à chaque paire de piliers), serrés par des colliers de fer comme les piliers + lierne faîtière
    const faite = C.SPRING + C.RISE;
    for (const x of C.PX) {
      const pts = archPts(C.PZ - 0.3, C.RISE - 0.3, C.SPRING, 24).map(([u, y]) => V(x, y, u));
      B.add(sweepBox(pts, 0.95, 0.9, V(1, 0, 0)), mt.stoneSmooth);
      B.add(sweepBox(archPts(C.PZ + 0.25, C.RISE + 0.25, C.SPRING, 24).map(([u, y]) => V(x, y, u)), 1.5, 0.4, V(1, 0, 0)), mt.stoneDark);
      for (const t of [0.07, 0.2, 0.34, 0.66, 0.8, 0.93]) ferrure(pts, t, 0.95, 0.9, V(1, 0, 0), 0.55);
      clef(x, faite - 0.95, 0, 1.0);
    }
    B.add(box(2 * C.hx, 0.65, 0.7), mt.stoneSmooth, mtx(0, faite - 0.5, 0));
    // croisées d'ogives (diagonales) : pierre aussi, avec leur clef au croisement
    for (let i = 0; i < C.PX.length - 1; i++) {
      const x0 = C.PX[i], x1 = C.PX[i + 1], n = 20;
      for (const [za, zb] of [[-1, 1], [1, -1]]) {
        const pts = [];
        for (let k = 0; k <= n; k++) { const t = k / n; pts.push(V(x0 + (x1 - x0) * t, C.SPRING + (C.RISE - 0.6) * Math.sin(Math.PI * t) ** 0.7, (za + (zb - za) * t) * (C.PZ - 0.3))); }
        const cote = V((za - zb) * C.PZ, 0, x1 - x0).normalize();
        B.add(sweepBox(pts, 0.55, 0.55, cote), mt.stoneSmooth);
        for (const t of [0.25, 0.75]) ferrure(pts, t, 0.55, 0.55, cote, 0.4);
      }
      clef((x0 + x1) / 2, faite - 1.0, 0, 0.8);
    }
    // les tuyaux du plafond : de grosses conduites le long de la nef et des traversées qui suivent la voûte
    const bride = (p, d, R) => B.add(cylBetween(p.clone().addScaledVector(d, -0.09), p.clone().addScaledVector(d, 0.09), R * 1.25, R * 1.25, 14), mt.ironPlain);
    const sousVoute = (z, e) => archPts(C.PZ, C.RISE, C.SPRING, 60).reduce((a, b) => (Math.abs(b[0] - z) < Math.abs(a[0] - z) ? b : a))[1] - e;
    for (const s of [-1, 1]) for (const [z, R, e, m] of [[8.6, 0.46, 2.1, mt.rust], [9.9, 0.2, 2.0, mt.iron], [4.2, 0.26, 1.7, mt.iron]]) {
      const y = sousVoute(z, e);
      B.add(cylBetween(V(-C.hx, y, s * z), V(C.hx, y, s * z), R, R, 14), m);
      for (let x = -C.hx + 2; x < C.hx; x += 4) bride(V(x, y, s * z), V(1, 0, 0), R);
      for (let x = -28; x <= 28; x += 8) { B.add(cylBetween(V(x, y, s * z), V(x, y + e + 0.6, s * z), 0.05, 0.05, 5), mt.ironPlain); B.add(new THREE.TorusGeometry(R + 0.04, 0.05, 5, 16), mt.ironPlain, mtx(x, y, s * z, 0, Math.PI / 2)); } // colliers pendus à la roche
    }
    // des descentes coudées : de la grosse conduite jusqu'à la galerie
    for (const [x, s] of [[-18.2, -1], [-5.8, 1], [10.2, -1], [26.2, 1]]) {
      const y = sousVoute(8.6, 2.1), c = new THREE.CatmullRomCurve3([V(x, y, s * 8.6), V(x, y - 0.5, s * 9.6), V(x, y - 2.2, s * 11), V(x, C.SPRING + 3.5, s * 12.1), V(x, C.SPRING + 1, s * 12.0), V(x, C.AISLE_H + 0.1, s * 12.95)]);
      B.add(new THREE.TubeGeometry(c, 26, 0.3, 12), mt.rust);
      for (const t of [0.04, 0.3, 0.52, 0.75, 0.97]) bride(c.getPointAt(t), c.getTangentAt(t), 0.3);
    }
    for (const x of [-13.6, 18.4]) {
      const c = new THREE.CatmullRomCurve3(archPts(C.PZ - 1.5, C.RISE - 2.2, C.SPRING + 0.8, 8).map(([u, y]) => V(x, y, u)));
      B.add(new THREE.TubeGeometry(c, 40, 0.34, 12), mt.rust); for (let k = 0; k <= 10; k++) bride(c.getPointAt(k / 10), c.getTangentAt(k / 10), 0.34);
    }
  }
  // plafond des bas-côtés : roche brute
  for (const s of [-1, 1]) {
    const g = new THREE.PlaneGeometry(2 * C.hx + 2, C.hz - C.PZ + 1.2, 60, 8), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, fbm(x * 0.25, y * 0.25, s * 3, 9) * 2.2); }
    g.computeVertexNormals();
    const m = new THREE.Mesh(M(g, mt.rock), mt.rock); m.rotation.x = Math.PI / 2; m.position.set(0, C.AISLE_H + 0.1, s * (C.PZ + (C.hz - C.PZ) / 2)); m.receiveShadow = true; add(m);
  }

  // ---------------- murs extérieurs (bas-côtés), avec des pans de roche qui percent la maçonnerie ----------------
  for (const s of [-1, 1]) {
    const g = new THREE.PlaneGeometry(2 * C.hx, C.AISLE_H + 0.5), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * C.hx / 4, uv.getY(i) * (C.AISLE_H + 0.5) / 4);
    const m = new THREE.Mesh(M(g, mt.stone), mt.stone); m.position.set(0, (C.AISLE_H + 0.5) / 2, s * C.hz); m.rotation.y = s > 0 ? Math.PI : 0; m.receiveShadow = true; add(m);
    // soubassement de plaques de fer
    B.add(box(2 * C.hx, 1.1, 0.12), mt.iron, mtx(0, 0.55, s * (C.hz - 0.07)));
  }
  // murs de bout (ouest derrière l'idole, est avec le tunnel)
  const endWall = (xw, tunnel) => {
    const sh = new THREE.Shape(), T = C.TUN;
    sh.moveTo(-C.hz, 0);
    if (tunnel) { sh.lineTo(-T.hw, 0); sh.lineTo(-T.hw, T.spring); for (const [u, y] of archPts(T.hw, T.rise, T.spring, 14).slice(1)) sh.lineTo(u, y); sh.lineTo(T.hw, 0); }
    sh.lineTo(C.hz, 0); sh.lineTo(C.hz, C.AISLE_H + 0.5); sh.lineTo(C.PZ, C.AISLE_H + 0.5);
    for (const [u, y] of archPts(C.PZ, C.RISE + 2.5, C.SPRING, 18)) sh.lineTo(-u, y);
    sh.lineTo(-C.PZ, C.AISLE_H + 0.5); sh.lineTo(-C.hz, C.AISLE_H + 0.5); sh.closePath();
    const g = new THREE.ShapeGeometry(sh), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 4, p.getY(i) / 4);
    const m = new THREE.Mesh(M(g, mt.stoneDark), mt.stoneDark); m.material.side = THREE.DoubleSide; m.rotation.y = xw < 0 ? Math.PI / 2 : -Math.PI / 2; m.position.x = xw; m.receiveShadow = true; add(m);
  };
  endWall(-C.hx, false); endWall(C.hx, true);

  // ---------------- la roche reprend le dessus : gros blocs dans les murs, éboulis ----------------
  const rocks = [];
  const rockAt = (x, y, z, sx, sy, sz, ry = 0, light = false, coll = false) => {
    const seed = Math.floor(r() * 1000); rocks.push([rockGeo(seed, 2, 0.32), light ? mt.rockLight : mt.rock, mtx(x, y, z, r() * 0.5, ry, r() * 0.3, sx, sy, sz)]);
    if (coll) solid(x, sy * 0.5, z, sx * 0.8, sy * 0.6, sz * 0.8, ry);
  };
  // pans de roche dans les murs des bas-côtés (une travée sur trois environ)
  for (const [x, s] of [[-28, -1], [-12, 1], [4, -1], [28, -1], [-20, 1], [36, 1]]) {
    const z = s * (C.hz + 0.6);
    rockAt(x, 3.5, z, 3.4, 4.2, 2.4, r() * 3, false, true); rockAt(x + 2.2, 7.6, z, 2.6, 3.4, 2.0, r() * 3); rockAt(x - 2.0, 1.0, z - s * 0.8, 1.8, 1.4, 1.5, r() * 3, true, true);
    for (let k = 0; k < 6; k++) rockAt(x + (r() - 0.5) * 6, 0.15, z - s * (1.6 + r() * 1.6), 0.25 + r() * 0.35, 0.2 + r() * 0.25, 0.25 + r() * 0.35, r() * 3, true);
  }
  // autour de la bouche du tunnel : la nef est taillée dans l'astéroïde
  for (let k = 0; k < 14; k++) { const a = Math.PI * (0.05 + 0.9 * k / 13), rr = C.TUN.hw + 2.4 + r() * 1.5; rockAt(C.hx + 0.6, Math.sin(a) * (C.TUN.spring + C.TUN.rise) + 0.5, -Math.cos(a) * rr, 1.6 + r() * 1.4, 1.6 + r() * 1.2, 1.4 + r(), r() * 3, r() < 0.4); }
  for (const s of [-1, 1]) for (let k = 0; k < 5; k++) rockAt(C.hx - 1.2 - r() * 2, 0.3, s * (C.TUN.hw + 1.2 + k * 1.6), 0.5 + r() * 0.6, 0.4 + r() * 0.5, 0.5 + r() * 0.5, r() * 3, true, k < 2);
  // la naissance de la voûte : des bosses de roche entre les arcs
  for (const x of [-36, -20, -4, 12, 28]) for (const s of [-1, 1]) rockAt(x + 4, C.SPRING + 1.5, s * (C.PZ + 0.4), 2.8, 2.2, 1.6, r() * 3);
  // de part et d'autre de la grande arche, la roche déborde du mur
  for (let k = 0; k < 8; k++) { const z = (k < 4 ? -1 : 1) * (10.2 + (k % 4) * 1.3), y = 23 + Math.abs(z) * 0.1 + r() * 4; rockAt(-C.hx + 0.5, y, z, 2.5 + r() * 2, 2.5 + r() * 2, 2 + r() * 1.5, r() * 3); }
  for (const [g, m, mm] of rocks) B.add(g, m, mm);

  // ---------------- vitraux aveugles éclairés par derrière ----------------
  const stained = [0, 1, 2, 3].map((k) => new THREE.MeshBasicMaterial({ map: stainedTex(k), toneMapped: false, color: 0xbbbbbb }));
  const lancet = (w, h) => { const sh = new THREE.Shape(), a = w / 2, ys = h - a * 1.35; sh.moveTo(-a, 0); sh.lineTo(a, 0); sh.lineTo(a, ys); for (const [u, y] of archPts(a, a * 1.35, ys, 10).reverse().slice(1)) sh.lineTo(u, y); sh.closePath(); const g = new THREE.ShapeGeometry(sh), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + a) / w, p.getY(i) / h); return g; };
  const winGlow = [];
  const windowAt = (x, y, z, ry, w, h, k) => {
    const o = new THREE.Group(); o.position.set(x, y, z); o.rotation.y = ry; add(o);
    const glass = new THREE.Mesh(lancet(w, h), stained[k % 4]); glass.position.z = 0.02; o.add(glass);
    // encadrement de pierre + meneau
    o.updateMatrixWorld(true);
    const a = w / 2, ys = h - a * 1.35, pts = [V(-a, 0, 0), V(-a, ys, 0), ...archPts(a, a * 1.35, ys, 12).slice(1).map(([u, yy]) => V(u, yy, 0)), V(a, 0, 0)];
    B.add(sweepBox(pts.map((p) => p.applyMatrix4(o.matrixWorld)), 0.28, 0.45, V(0, 0, 1).applyAxisAngle(UP, ry)), mt.stoneSmooth);
    B.add(box(0.14, ys + a * 0.9, 0.2), mt.stoneSmooth, mtx(0, (ys + a * 0.9) / 2, 0.05).premultiply(o.matrixWorld));
    B.add(box(w + 0.6, 0.3, 0.6), mt.stoneSmooth, mtx(0, -0.1, 0.2).premultiply(o.matrixWorld)); // appui
    const col = [0x5aff6a, 0x4aff4a, 0x8aff5a, 0x9a70ff][k % 4];
    const wp = V(0, h * 0.45, 1.2).applyMatrix4(o.matrixWorld); winGlow.push({ x: wp.x, y: wp.y, z: wp.z, s: w * 1.6, c: col, ph: r() * 50 });
  };
  let wk = 0;
  for (let i = 0; i < C.PX.length - 1; i++) {
    const x = (C.PX[i] + C.PX[i + 1]) / 2;
    for (const s of [-1, 1]) windowAt(x, C.AISLE_H + 1.0, s * (C.PZ - 0.6), s > 0 ? Math.PI : 0, 3.0, 6.0, wk++);
    for (const s of [-1, 1]) if (![[-28, -1], [-12, 1], [4, -1], [28, -1], [-20, 1]].some(([rx, rs]) => Math.abs(rx - x) < 2 && rs === s) && !(s > 0 && x > 8 && x < 32)) windowAt(x, 2.6, s * (C.hz - 0.05), s > 0 ? Math.PI : 0, 2.2, 6.2, wk++);
  }
  // une lueur colorée devant chaque vitrail
  glows.push(...winGlow);

  // ---------------- l'idole de Lindomitus (pierre grise, seul le masque est doré) ----------------
  {
    const X = C.IDOL_X;
    // l'estrade à trois marches couverte de bougies
    const steps = [[-C.hx, -26.5, 10.5, 0.5], [-C.hx, -28.3, 9.2, 1.0], [-C.hx, -30.1, 7.8, 1.5]];
    for (const [x0, x1, hz, top] of steps) {
      B.add(box(x1 - x0, 0.5, 2 * hz), mt.stoneDark, mtx((x0 + x1) / 2, top - 0.25, 0));
      B.add(box(0.25, 0.08, 2 * hz), mt.brass, mtx(x1 - 0.12, top + 0.01, 0));
      colliders.push({ x: (x0 + x1) / 2, y: top / 2, z: 0, hx: (x1 - x0) / 2, hy: top / 2, hz });
      // bougies serrées sur le bord de chaque marche + grappes
      for (let k = 0; k < 90; k++) { const z = (r() * 2 - 1) * (hz - 0.3), x = x1 - 0.2 - r() * Math.min(1.4, x1 - x0 - 0.5); candleI.push([x, top, z, 0.05 + r() * 0.05, 0.1 + r() * (top > 1.2 ? 0.7 : 0.4), r() < 0.06]); }
      // coulées de cire sur la contremarche
      for (let k = 0; k < 22; k++) { const z = (r() * 2 - 1) * (hz - 0.4), len = 0.12 + r() * 0.35; B.add(box(0.06 + r() * 0.08, len, 0.05), mt.wax, mtx(x1 + 0.01, top - len / 2, z)); }
      for (let k = 0; k < 10; k++) { const z = (r() * 2 - 1) * (hz - 0.6); B.add(new THREE.CylinderGeometry(0.25 + r() * 0.3, 0.3 + r() * 0.35, 0.03, 14), mt.wax, mtx(x1 - 0.6 - r() * 0.4, top + 0.015, z)); }
    }
    const BI = new Batch(); idolG = new THREE.Group(); add(idolG); // l'idole faite à la main (remplacée par le modèle 3D s'il est là)
    // la robe : une longue colonne droite, à peine évasée en bas, sans bras (silhouette de moine-prophète)
    const R = (y) => { const t = y / 13; return t < 0.06 ? 2.55 - t * 3 : 2.37 - (t - 0.06) * 0.35; };
    const prof = []; for (let i = 0; i <= 26; i++) { const y = i / 26 * 13; prof.push(new THREE.Vector2(R(y), y)); }
    prof.push(new THREE.Vector2(0.6, 13.2));
    const robe = new THREE.LatheGeometry(prof, 64), rp = robe.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i), a = Math.atan2(z, x), rr = Math.hypot(x, z);
      if (rr < 0.01) continue;
      const fold = 1 + 0.025 * Math.sin(a * 10 + y * 0.15) * Math.min(1, (13 - y) / 4); // plis très doux
      rp.setXYZ(i, x * fold * 0.8, y, z * fold);
    }
    robe.computeVertexNormals();
    BI.add(robe, mt.idol, mtx(X, 1.5, 0));
    // la bande tressée au milieu de la robe, du sol jusqu'au col
    const bandPts = []; for (let i = 0; i <= 20; i++) { const y = 0.1 + i / 20 * 12.4; bandPts.push(V(X + R(y) * 0.8 + 0.05, 1.5 + y, 0)); }
    BI.add(sweepBox(bandPts, 1.0, 0.18, V(0, 0, 1)), mt.braid);
    for (const s of [-1, 1]) { const ep = bandPts.map((p) => p.clone().add(V(-0.02, 0, s * 0.56))); BI.add(sweepBox(ep, 0.12, 0.2, V(0, 0, 1)), mt.idol); } // liserés de la bande
    // le grand col-mantelet : une large cape ronde posée sur les épaules, bord épais qui retombe
    const col = []; for (let i = 0; i <= 16; i++) { const a = i / 16 * Math.PI / 2; col.push(new THREE.Vector2(0.95 + 2.45 * Math.sin(a), 0.7 - 2.7 * (1 - Math.cos(a)))); }
    col.push(new THREE.Vector2(3.48, -2.3), new THREE.Vector2(3.3, -2.45), new THREE.Vector2(2.3, -2.0));
    const collar = new THREE.LatheGeometry(col, 56), cp = collar.attributes.position;
    for (let i = 0; i < cp.count; i++) { const x = cp.getX(i), z = cp.getZ(i); cp.setXYZ(i, x * 0.8, cp.getY(i), z); }
    collar.computeVertexNormals(); BI.add(collar, mt.idol, mtx(X, 14.5, 0));
    BI.add(new THREE.TorusGeometry(3.42, 0.13, 6, 56), mt.idol, mtx(X, 12.15, 0, Math.PI / 2, 0, 0, 0.8, 1, 1)); // ourlet du col
    // le cou, court, et la grosse tête ronde casquée
    BI.add(new THREE.CylinderGeometry(0.75, 0.95, 1.2, 18), mt.idol, mtx(X, 15.7, 0));
    BI.add(new THREE.SphereGeometry(1, 32, 24), mt.idol, mtx(X - 0.2, 18.1, 0, 0, 0, -0.05, 2.05, 2.3, 1.95));
    // le masque d'or (l'avant de la tête), ciselé, front haut
    const mask = new THREE.SphereGeometry(1, 40, 28, Math.PI / 2 + 0.1, Math.PI - 0.2, 0.05, Math.PI - 0.45); // x > 0 : l'avant
    BI.add(mask, mt.gold, mtx(X - 0.1, 18.1, 0, 0, 0, -0.05, 2.15, 2.38, 2.05));
    for (const s of [-1, 0, 1]) BI.add(new THREE.TorusGeometry(2.2, 0.07, 5, 30, Math.PI * 0.75), mt.goldPlain, mtx(X - 0.1, 18.4, s * 0.55, 0, 0, Math.PI * 0.1, 1, 1.08, 1)); // nervures du crâne
    BI.add(new THREE.TorusGeometry(1.45, 0.09, 6, 30, Math.PI), mt.goldPlain, mtx(X + 0.55, 18.9, 0, 0, Math.PI / 2, 0, 1.3, 0.5, 1)); // arcade des sourcils
    for (const s of [-1, 1]) {
      BI.add(new THREE.SphereGeometry(0.36, 14, 10), mt.black, mtx(X + 1.75, 18.6, s * 0.7, 0, 0, 0, 0.6, 0.7, 1)); // orbites
      BI.add(new THREE.CylinderGeometry(0.5, 0.5, 0.16, 20), mt.goldPlain, mtx(X - 0.3, 18.1, s * 2.02, Math.PI / 2, 0, 0)); // disques des oreilles
    }
    // la longue « barbe » tubulaire qui descend de la bouche sur le col, cerclée d'anneaux, évasée au bout
    BI.add(new THREE.CylinderGeometry(0.42, 0.3, 3.4, 10), mt.goldPlain, mtx(X + 2.0, 15.2, 0, 0, 0, -0.06));
    BI.add(new THREE.CylinderGeometry(0.75, 0.42, 0.8, 10), mt.goldPlain, mtx(X + 2.1, 13.2, 0, 0, 0, -0.06));
    for (const y of [16.4, 15.7, 15.0, 14.3]) BI.add(new THREE.TorusGeometry(0.43, 0.07, 6, 14), mt.goldPlain, mtx(X + 2.0 + (15.2 - y) * 0.06, y, 0, Math.PI / 2, 0, 0));
    // les yeux pâles et lumineux
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xe0fbff, toneMapped: false });
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), eyeMat); e.position.set(X + 1.85, 18.6, s * 0.7); idolG.add(e); }
    BI.build(idolG);
    anim.eyes = eyeMat;
    solid(X, 5, 0, 2.6, 5, 3.2);
    // la grande arche de pierre derrière l'idole : trois rouleaux emboîtés, portés par des faisceaux de colonnes ferrées
    const XW = -C.hx, YS = 18, Zs = V(1, 0, 0);
    const fond = new THREE.Shape(); fond.moveTo(-6, 1.5); fond.lineTo(6, 1.5); fond.lineTo(6, YS); for (const [u, y] of archPts(6, 8.6, YS, 16).reverse().slice(1)) fond.lineTo(u, y); fond.closePath();
    const fm = new THREE.Mesh(M(new THREE.ShapeGeometry(fond), mt.stoneDark), mt.stoneDark); fm.rotation.y = Math.PI / 2; fm.position.x = XW + 0.12; fm.receiveShadow = true; add(fm);
    for (const [a, rise, x, w, h, m] of [[6.1, 8.7, 0.55, 1.1, 0.6, mt.stoneDark], [6.8, 9.5, 0.95, 1.9, 0.75, mt.stoneSmooth], [7.7, 10.5, 1.25, 2.5, 0.85, mt.stone]]) {
      const pts = archPts(a, rise, YS, 22).map(([u, y]) => V(XW + x, y, u)); B.add(sweepBox(pts, w, h, Zs), m);
      if (a > 7) for (const t of [0.1, 0.24, 0.38, 0.62, 0.76, 0.9]) ferrure(pts, t, w, h, Zs, 0.6);
    }
    for (const s of [-1, 1]) {
      const z = s * 7.2;
      B.add(box(2.9, 1.5, 3.2), mt.stoneDark, mtx(XW + 1.45, 2.2, z)); B.add(box(2.7, 0.3, 2.9), mt.stoneSmooth, mtx(XW + 1.35, 3.1, z));
      B.add(new THREE.CylinderGeometry(0.95, 0.95, YS - 3.2, 12), mt.stone, mtx(XW + 1.0, 3.2 + (YS - 3.2) / 2, z));
      for (const [dx, dz, R] of [[1.75, 0, 0.42], [1.35, 0.85, 0.36], [1.35, -0.85, 0.36], [0.5, 1.15, 0.3], [0.5, -1.15, 0.3]]) B.add(new THREE.CylinderGeometry(R, R, YS - 3.2, 10), mt.stoneSmooth, mtx(XW + dx, 3.2 + (YS - 3.2) / 2, z + dz));
      for (const y of [6.2, 10.6, 15]) { B.add(box(2.3, 0.6, 2.55), mt.stoneSmooth, mtx(XW + 1.1, y, z)); B.add(box(2.36, 0.24, 2.61), mt.iron, mtx(XW + 1.1, y, z)); for (let k = 0; k < 5; k++) rivets.push([XW + 2.3, y, z + (k - 2) * 0.55]); }
      B.add(box(2.5, 0.5, 2.7), mt.stoneSmooth, mtx(XW + 1.25, YS - 0.35, z)); B.add(box(2.9, 0.45, 3.1), mt.stoneDark, mtx(XW + 1.4, YS + 0.1, z)); // chapiteau
      // de chaque côté : une lancette verte et, dessous, deux étages de bougies taillés dans la roche
      windowAt(XW + 0.1, 9.4, s * 11.2, Math.PI / 2, 2.6, 7.2, 1);
      for (const [y, d, L] of [[7.9, 1.5, 4.4], [4.6, 2.3, 4.8]]) {
        B.add(box(d, 0.4, L), mt.stoneSmooth, mtx(XW + d / 2, y, s * 11.4)); B.add(box(0.08, 0.16, L), mt.iron, mtx(XW + d + 0.02, y, s * 11.4));
        for (let k = 0; k < 4; k++) B.add(rockGeo(70 + k, 1, 0.3), mt.rock, mtx(XW + d * 0.3, y - 0.8, s * (9.8 + k * 1.1), 0, k, 0, d * 0.55, 0.8, 0.9));
        for (let k = 0; k < 22; k++) candleI.push([XW + d * (0.35 + r() * 0.58), y + 0.2, s * 11.4 + (r() - 0.5) * (L - 0.4), 0.07 + r() * 0.05, 0.25 + r() * 0.75, r() < 0.05]);
        glows.push({ x: XW + d + 0.4, y: y + 0.9, z: s * 11.4, s: 6, c: 0x5a2a0c, ph: r() * 9 });
      }
    }
    // la clef de la grande arche, avec sa plaque de fer
    B.add(box(2.9, 2.0, 1.3), mt.stoneSmooth, mtx(XW + 1.45, YS + 10.5, 0)); B.add(box(3.0, 0.9, 0.9), mt.iron, mtx(XW + 1.5, YS + 10.5, 0));
    for (const dy of [-0.3, 0.3]) for (const dz of [-0.3, 0.3]) rivets.push([XW + 3.02, YS + 10.5 + dy, dz]);
    // un jour pâle tombe du haut de l'arche et détache la statue du fond
    const halo = new THREE.PointLight(0xcfe6b0, 70, 22, 1.4); halo.position.set(XW + 2.4, 21, 0); add(halo); anim.pulses.push({ l: halo, base: 70, f: 0.35 });
    glows.push({ x: XW + 1.5, y: 22, z: 0, s: 16, c: 0x4a5a30, ph: 1 });
    const jour = beamMesh(17, 0.8, 5, 0xd8f0c0); jour.position.set(XW + 3.6, YS + 9.6, 0); add(jour); anim.beams.push(jour);
  }

  // ---------------- la grue : rails sous la voûte qui filent dans le tunnel noir ----------------
  const crane = new THREE.Group(); add(crane);
  {
    const ry = C.RAIL_Y, TUN_END = 112;
    for (const s of [-1, 1]) {
      const z = s * C.RAIL_Z, x0 = -26, x1 = TUN_END, L = x1 - x0, cx = (x0 + x1) / 2;
      B.add(box(L, 0.9, 0.18), mt.iron, mtx(cx, ry, z));           // âme du rail (poutre en I)
      for (const dy of [-0.45, 0.45]) B.add(box(L, 0.12, 0.7), mt.ironPlain, mtx(cx, ry + dy, z)); // semelles
      for (let x = x0 + 2; x < x1; x += 4) { B.add(box(0.12, 0.8, 0.5), mt.ironPlain, mtx(x, ry, z + s * 0.25)); } // raidisseurs
    }
    // poutres transversales (treillis) posées sur des consoles des piliers
    for (const x of [-24, -8, 8, 24]) {
      for (const dy of [0.7, 2.1]) B.add(box(0.5, 0.35, 2 * C.PZ - 1.4), mt.iron, mtx(x, ry + dy, 0));
      for (let z = -C.PZ + 1; z < C.PZ - 1.5; z += 1.6) B.add(cylBetween(V(x, ry + 0.7, z), V(x, ry + 2.1, z + 1.6), 0.07, 0.07, 6), mt.ironPlain);
      for (const s of [-1, 1]) { B.add(box(0.3, 1.0, 0.3), mt.ironPlain, mtx(x, ry + 0.25, s * C.RAIL_Z)); B.add(box(1.6, 1.6, 1.6), mt.stoneSmooth, mtx(x, ry + 1.2, s * (C.PZ - 0.9))); }
    }
    // portique à l'entrée du tunnel
    for (const s of [-1, 1]) B.add(box(0.8, ry + 2.6, 0.8), mt.iron, mtx(C.hx - 1.5, (ry + 2.6) / 2, s * (C.TUN.hw - 0.6)));
    B.add(box(0.8, 0.8, 2 * C.TUN.hw), mt.iron, mtx(C.hx - 1.5, ry + 2.2, 0));
    for (let x = C.hx + 8; x < TUN_END; x += 12) { B.add(box(0.5, 0.5, 2 * C.RAIL_Z + 1.4), mt.ironPlain, mtx(x, ry + 0.9, 0)); for (const s of [-1, 1]) B.add(box(0.3, 4.5, 0.3), mt.ironPlain, mtx(x, ry + 3, s * C.RAIL_Z)); }
    // le chariot (pont roulant) au-dessus du rocher : roues, tambour, moteur, gyrophare
    const T = new THREE.Group(); T.position.set(0, ry, 0); crane.add(T);
    const tb = new Batch();
    tb.add(box(3.4, 1.0, 2 * C.RAIL_Z + 1.2), mt.iron, mtx(0, -0.85, 0));
    tb.add(box(3.6, 0.3, 2 * C.RAIL_Z + 1.5), mt.ironPlain, mtx(0, -0.25, 0));
    for (const s of [-1, 1]) for (const dx of [-1.2, 1.2]) tb.add(new THREE.CylinderGeometry(0.38, 0.38, 0.25, 16), mt.ironPlain, mtx(dx, 0.62, s * C.RAIL_Z, Math.PI / 2, 0, 0));
    tb.add(new THREE.CylinderGeometry(0.55, 0.55, 2.6, 20), mt.rust, mtx(0, -1.55, 0, 0, 0, Math.PI / 2)); // tambour
    for (const dx of [-1.35, 1.35]) tb.add(new THREE.CylinderGeometry(0.72, 0.72, 0.12, 20), mt.ironPlain, mtx(dx, -1.55, 0, 0, 0, Math.PI / 2));
    tb.add(box(1.2, 0.9, 1.0), mt.ironPlain, mtx(1.0, -0.6, C.RAIL_Z + 0.4)); // moteur
    for (let k = 0; k < 6; k++) tb.add(box(1.22, 0.05, 1.02), mt.iron, mtx(1.0, -0.95 + k * 0.14, C.RAIL_Z + 0.4));
    tb.add(cylBetween(V(1.0, -0.4, C.RAIL_Z + 0.4), V(0.3, -1.4, 0.5), 0.06, 0.06, 6), mt.rubber); // flexibles hydrauliques
    tb.add(cylBetween(V(1.2, -0.4, C.RAIL_Z), V(0.6, -1.6, -0.6), 0.05, 0.05, 6), mt.rubber);
    tb.build(T);
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.26, 12), new THREE.MeshBasicMaterial({ color: 0xff8a10, toneMapped: false })); beacon.position.set(-1.4, 0.15, 0); T.add(beacon);
    const bl = new THREE.PointLight(0xff8a20, 6, 10, 1.5); bl.position.set(-1.4, -0.4, 0); T.add(bl); anim.beacon = { m: beacon, l: bl };
    anim.trolley = T;
    // le tunnel : un boyau de roche qui part dans le noir
    const tp = archPts(C.TUN.hw + 0.5, C.TUN.rise + 1, C.TUN.spring, 12), base = [V(0, -0.1, -(C.TUN.hw + 0.5)), ...tp.map(([u, y]) => V(0, y, u)), V(0, -0.1, C.TUN.hw + 0.5)];
    const pos = [], idx = [], nx = 30, L = TUN_END - C.hx;
    for (let i = 0; i <= nx; i++) {
      const x = C.hx + L * i / nx;
      base.forEach((p, j) => { const d = fbm(x * 0.2, p.y * 0.25, p.z * 0.25, 21) * 1.8; const n = V(0, p.y - C.TUN.spring * 0.5, p.z).normalize(); pos.push(x, p.y + n.y * d * 0.6, p.z + n.z * d); if (i < nx && j < base.length - 1) { const a = i * base.length + j, b = a + base.length; idx.push(a, b, a + 1, a + 1, b, b + 1); } });
    }
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); tg.setIndex(idx); tg.computeVertexNormals();
    const tun = new THREE.Mesh(M(tg, mt.rock), mt.rock); tun.material.side = THREE.DoubleSide; add(tun);
    const tf = new THREE.Mesh(M(new THREE.PlaneGeometry(L, 2 * C.TUN.hw + 2), mt.rock), mt.rock); tf.rotation.x = -Math.PI / 2; tf.position.set(C.hx + L / 2, 0.01, 0); add(tf);
    // une faible lueur, très loin (on ne sait pas d'où vient la pierre)
    const far = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3a20, fog: false, transparent: true, opacity: 0.5 })); far.position.set(TUN_END - 4, 6, -1.5); add(far); anim.far = far;
    // lampes-cages orange le long du rail : de moins en moins nombreuses, puis le noir
    const cageMat = new THREE.MeshBasicMaterial({ color: 0xffa040, toneMapped: false });
    for (const [x, z, real] of [[C.hx - 1.5, -C.TUN.hw + 1.2, 1], [C.hx - 1.5, C.TUN.hw - 1.2, 0], [52, 0, 1], [66, 0, 0], [84, 0, 0]]) {
      const y = x < C.hx ? 8.5 : C.RAIL_Y - 1.6;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), cageMat); bulb.position.set(x, y, z); add(bulb);
      for (let k = 0; k < 4; k++) B.add(box(0.03, 0.42, 0.03), mt.ironPlain, mtx(x + Math.cos(k * 1.57) * 0.2, y, z + Math.sin(k * 1.57) * 0.2));
      B.add(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 10), mt.ironPlain, mtx(x, y + 0.22, z));
      B.add(cylBetween(V(x, y + 0.22, z), V(x, x < C.hx ? 11 : C.RAIL_Y - 0.5, z), 0.02, 0.02, 4), mt.ironPlain);
      glows.push({ x, y, z, s: 1.6, c: 0xff9a40, ph: x });
      if (real) { const l = new THREE.PointLight(0xff9a40, 14, 14, 1.5); l.position.set(x, y - 0.3, z); add(l); anim.lights.push({ l, base: 14, ph: x }); }
    }
    const cold = new THREE.PointLight(0x6a70ff, 10, 20, 1.4); cold.position.set(C.hx - 3, 5, 0); add(cold);
    // barrière à l'entrée du tunnel + plaque
    for (const z of [-5.5, -2, 2, 5.5]) B.add(box(0.18, 1.3, 0.18), mt.ironPlain, mtx(C.hx - 0.4, 0.65, z));
    for (const y of [0.5, 1.15]) B.add(box(0.12, 0.12, 11.2), mt.rust, mtx(C.hx - 0.4, y, 0));
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.05), new THREE.MeshStandardMaterial({ map: plaqueTex(['DÉFENSE D\'ENTRER', 'LINDOMITUS VEILLE']), roughness: 0.6 })); pl.rotation.y = -Math.PI / 2; pl.position.set(C.hx - 0.55, 1.9, 0); add(pl);
  }
  // chaînes qui pendent de la voûte et du rail (une maille = un tore, instancié)
  {
    const link = new THREE.TorusGeometry(0.11, 0.035, 6, 10); link.scale(1, 1.6, 1);
    const chainAt = (x, y0, z, len, swing) => {
      const n = Math.floor(len / 0.3), im = new THREE.InstancedMesh(link, mt.ironPlain, n), g = new THREE.Group(); g.position.set(x, y0, z);
      for (let i = 0; i < n; i++) im.setMatrixAt(i, mtx(0, -i * 0.3 - 0.15, 0, 0, (i % 2) * Math.PI / 2, 0));
      im.castShadow = true; g.add(im); add(g); if (swing) anim.chains.push({ g, ph: r() * 6, a: swing });
      return g;
    };
    for (const [x, z, len] of [[-16, 5, 12], [-12, -6, 16], [16, 6, 10], [20, -4, 14], [30, 2, 9], [-20, 0, 8]]) chainAt(x, C.SPRING + C.RISE - 3, z, len, 0.025);
    for (const [x, z, len] of [[54, -1, 6], [62, 1.5, 9], [74, -0.5, 7], [86, 1, 10]]) chainAt(x, C.RAIL_Y + 3.5, z, len, 0.02);
    for (const x of [-1.5, 1.5]) for (const z of [-1.3, 1.3]) chainAt(x, C.RAIL_Y - 0.4, z, 1.4 + Math.abs(x) * 0.3, 0); // mou du palan
  }

  // ---------------- projecteurs industriels sur bras articulés ----------------
  const projector = (px, pz, side, target, { y = 9.5, shadow = false, intensity = 220, angle = 0.36, color = 0xfff0d0 } = {}) => {
    const g = new THREE.Group(); add(g);
    const base = V(px, y, pz - side * 1.3);
    const elbow = base.clone().add(V(0, 0.9, -side * 1.1));
    const head = elbow.clone().add(V(0, -0.3, -side * 0.9));
    B.add(box(0.7, 1.2, 0.3), mt.iron, mtx(base.x, base.y, base.z + side * 0.1));
    B.add(cylBetween(base, elbow, 0.12, 0.12, 8), mt.ironPlain); B.add(cylBetween(elbow, head, 0.1, 0.1, 8), mt.ironPlain);
    for (const p of [base, elbow]) B.add(new THREE.SphereGeometry(0.2, 10, 8), mt.rust, mtx(p.x, p.y, p.z));
    B.add(cylBetween(elbow, elbow.clone().add(V(0, -0.6, side * 0.5)), 0.05, 0.05, 6), mt.chrome); // vérin
    const dir = target.clone().sub(head).normalize(), q = new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), dir);
    const hm = new THREE.Matrix4().compose(head, q, V(1, 1, 1));
    B.add(new THREE.CylinderGeometry(0.55, 0.48, 1.0, 20), mt.iron, mtx(0, 0.25, 0).premultiply(hm));
    for (let k = 0; k < 4; k++) B.add(new THREE.CylinderGeometry(0.6, 0.6, 0.05, 20), mt.ironPlain, mtx(0, 0.5 + k * 0.11, 0).premultiply(hm)); // ailettes
    B.add(new THREE.TorusGeometry(0.5, 0.06, 6, 20), mt.ironPlain, mtx(0, -0.25, 0, Math.PI / 2).premultiply(hm));
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.46, 24), new THREE.MeshBasicMaterial({ color: 0xfff6e0, toneMapped: false })); lens.applyMatrix4(mtx(0, -0.27, 0, Math.PI / 2).premultiply(hm)); g.add(lens);
    const sp = new THREE.SpotLight(color, intensity, 60, angle, 0.45, 1.25); sp.position.copy(head); sp.target.position.copy(target); g.add(sp, sp.target);
    if (shadow) { sp.castShadow = true; sp.shadow.mapSize.set(1024, 1024); sp.shadow.bias = -0.0004; sp.shadow.normalBias = 0.04; sp.shadow.camera.near = 2; sp.shadow.camera.far = 40; }
    const len = head.distanceTo(target) * 1.05, beam = beamMesh(len, 0.42, Math.tan(angle) * len * 0.45, color);
    beam.position.copy(head); beam.quaternion.copy(q); g.add(beam); anim.beams.push(beam);
    const lp = head.clone().addScaledVector(dir, 0.4); glows.push({ x: lp.x, y: lp.y, z: lp.z, s: 3.2, c: 0xfff2d0, ph: 0 });
    return sp;
  };
  const rockT = V(0, 1.8, 0);
  projector(-8, -C.PZ, -1, rockT, { shadow: true, intensity: 210 });
  projector(8, C.PZ, 1, rockT, { intensity: 220 });
  projector(8, -C.PZ, -1, rockT, { intensity: 160, y: 8.5 });
  projector(-24, C.PZ, 1, V(C.IDOL_X + 1, 12, 0), { intensity: 70, angle: 0.42, color: 0xffe0b0 });
  projector(-24, -C.PZ, -1, V(C.IDOL_X + 1, 17, 0), { intensity: 90, angle: 0.3, color: 0xffd8a0 });

  // ---------------- cuves radioactives, tonneaux, tuyaux, coulures ----------------
  const puddle = (x, z, s) => { FL.push([x, z, s * 0.5]); glows.push({ x, y: 0.25, z, s: s * 1.4, c: 0x3f9a1c, ph: r() * 9 }); };
  const vat = (x, z, s, light = true) => {
    const R0 = 1.25, H = 3.6;
    B.add(new THREE.CylinderGeometry(R0, R0 + 0.1, 0.5, 20), mt.iron, mtx(x, 0.25, z));
    B.add(new THREE.CylinderGeometry(R0, R0, H - 1.4, 20, 1, true), mt.iron, mtx(x, 0.5 + (H - 1.4) / 2 + 0.9, z));
    B.add(new THREE.SphereGeometry(R0, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mt.iron, mtx(x, H - 0.1, z));
    for (const y of [0.55, 1.45, H - 0.25]) B.add(new THREE.TorusGeometry(R0 + 0.03, 0.07, 6, 24), mt.ironPlain, mtx(x, y, z, Math.PI / 2));
    const liquid = new THREE.Mesh(new THREE.CylinderGeometry(R0 - 0.05, R0 - 0.05, 0.85, 32, 6), slime); liquid.position.set(x, 1.0, z); add(liquid);
    for (let a = 0; a < 6; a++) { const t = a / 6 * Math.PI * 2; B.add(box(0.1, 0.9, 0.1), mt.ironPlain, mtx(x + Math.cos(t) * (R0 + 0.02), 1.0, z + Math.sin(t) * (R0 + 0.02), 0, -t)); }
    // coulures lumineuses sur le flanc, et la flaque au pied
    for (let d = 0; d < 5; d++) { const t = (r() - 0.5) * 1.4 + (s > 0 ? -Math.PI / 2 : Math.PI / 2), len = 0.8 + r() * 1.6; const m = new THREE.Mesh(coulureGeo(len, 0.07 + r() * 0.05), slime); m.position.set(x + Math.cos(t) * (R0 + 0.03), H - 0.6, z + Math.sin(t) * (R0 + 0.03)); add(m); }
    puddle(x + (r() - 0.5), z - s * (R0 + 0.6), 2.6);
    // tuyau qui monte au plafond
    const px = x + 0.7, pz = z + s * 0.6;
    B.add(cylBetween(V(px, H - 0.3, pz), V(px, C.AISLE_H, pz), 0.16, 0.16, 10), mt.rust);
    for (const y of [H + 1, H + 4, C.AISLE_H - 1]) B.add(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 10), mt.ironPlain, mtx(px, y, pz));
    glows.push({ x, y: 1.0, z: z - s * (R0 + 0.3), s: 3.4, c: SLIME, ph: r() * 9 });
    if (light) { const l = new THREE.PointLight(SLIME, 16, 9, 1.6); l.position.set(x, 1.4, z - s * (R0 + 0.8)); add(l); anim.pulses.push({ l, base: 16, f: 0.5 + r() }); }
    solid(x, H / 2, z, R0, H / 2, R0);
  };
  vat(-28, -17.6, -1); vat(-20, -17.6, -1, false); vat(20, -17.6, -1); vat(-28, 17.6, 1); vat(28, -17.6, -1, false);
  // tonneaux (certains débordent)
  const barrel = (x, z, spill) => {
    B.add(new THREE.CylinderGeometry(0.42, 0.42, 1.1, 16), mt.rust, mtx(x, 0.55, z));
    for (const y of [0.2, 0.9]) B.add(new THREE.TorusGeometry(0.43, 0.035, 5, 16), mt.ironPlain, mtx(x, y, z, Math.PI / 2));
    if (spill) { const top = new THREE.Mesh(new THREE.CircleGeometry(0.4, 16), slime); top.rotation.x = -Math.PI / 2; top.position.set(x, 1.105, z); add(top); const d = new THREE.Mesh(coulureGeo(0.7, 0.07), slime); d.position.set(x + 0.42, 1.1, z); add(d); glows.push({ x, y: 1.3, z, s: 1.6, c: SLIME, ph: r() * 9 }); }
    solid(x, 0.55, z, 0.42, 0.55, 0.42);
  };
  for (const [x, z, , sp] of [[-25, -18.6, 0, 1], [-24, -17.4, 0, 0], [-17.5, -18.4, 0, 1], [17.2, -18.6, 0, 1], [22.8, -18.5, 2, 0], [31, -18.6, 0, 1], [-31, 18.5, 1, 1], [-25, 18.4, 0, 1], [-24.2, 17.6, 3, 0], [33.5, 17.8, 0, 1]]) barrel(x, z, sp);
  puddle(-24.5, -16.2, 1.8); puddle(32.5, 16.5, 1.6); puddle(-25, 16.3, 1.7);
  // la grosse conduite sous le plafond des bas-côtés
  for (const s of [-1, 1]) {
    const y = C.AISLE_H - 1.5, z = s * 16.6; B.add(cylBetween(V(-C.hx, y, z), V(C.hx, y, z), 0.38, 0.38, 14), mt.rust);
    for (let x = -C.hx + 2; x < C.hx; x += 4) B.add(cylBetween(V(x - 0.09, y, z), V(x + 0.09, y, z), 0.48, 0.48, 14), mt.ironPlain);
  }
  // conduites le long des murs des bas-côtés
  for (const s of [-1, 1]) for (const y of [9.2, 9.8]) B.add(new THREE.CylinderGeometry(0.14, 0.14, 2 * C.hx - 2, 10), y > 9.5 ? mt.rust : mt.ironPlain, mtx(0, y, s * (C.hz - 0.45), 0, 0, Math.PI / 2));

  // ---------------- le balcon et le pupitre-autel (commande de la grue) ----------------
  {
    const b = C.BALC, w = b.x1 - b.x0, d = b.z1 - b.z0, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    B.add(box(w, b.h, d), mt.stoneDark, mtx(cx, b.h / 2, cz));
    B.add(box(w + 0.3, 0.3, d + 0.2), mt.stoneSmooth, mtx(cx, b.h + 0.05, cz));
    colliders.push({ x: cx, y: b.h / 2, z: cz, hx: w / 2, hy: b.h / 2, hz: d / 2 });
    // arcatures aveugles sous le balcon
    for (let x = b.x0 + 1.4; x < b.x1 - 1; x += 2.4) { const pts = [V(x - 0.8, 0.2, b.z0 - 0.02), ...archPts(0.8, 1.1, 1.6, 8).slice(1).map(([u, y]) => V(x + u, y, b.z0 - 0.02)), V(x + 0.8, 0.2, b.z0 - 0.02)]; B.add(sweepBox(pts, 0.14, 0.2, V(0, 0, 1)), mt.stoneSmooth); }
    // escalier qui descend vers l'est
    const n = 13, sw = 0.62; // marches de 27 cm au plus (au-delà, le joueur ne monte pas)
    for (let i = 0; i < n; i++) { const top = b.h * (n - i) / (n + 0.4), x = b.x1 + 0.5 + i * sw; B.add(box(sw, top, 2.2), mt.stoneDark, mtx(x, top / 2, C.hz - 1.2)); colliders.push({ x, y: top / 2, z: C.hz - 1.2, hx: sw / 2, hy: top / 2, hz: 1.1 }); }
    // le grand escalier qui monte de la nef au balcon (entre deux piliers, face au pupitre)
    const SX0 = 17.8, SX1 = 22.2, sc = (SX0 + SX1) / 2, sd = 0.6;
    for (let i = 0; i < n; i++) {
      const top = b.h * (n - i) / (n + 0.4), z = b.z0 - sd / 2 - i * sd;
      B.add(box(SX1 - SX0, top, sd), mt.stoneDark, mtx(sc, top / 2, z));
      B.add(box(SX1 - SX0, 0.05, 0.08), mt.brass, mtx(sc, top + 0.01, z - sd / 2 + 0.05)); // nez de marche en laiton
      colliders.push({ x: sc, y: top / 2, z, hx: (SX1 - SX0) / 2, hy: top / 2, hz: sd / 2 });
      for (const s2 of [-1, 1]) { const ccx = s2 < 0 ? SX0 + 0.25 : SX1 - 0.25; for (let k = 0; k < 3; k++) candleI.push([ccx + (r() - 0.5) * 0.2, top, z + (r() - 0.5) * 0.5, 0.04 + r() * 0.03, 0.1 + r() * 0.3]); }
    }
    for (const xr of [SX0, SX1]) { // rampes de fer
      const top0 = b.h + 1.0, z0 = b.z0, z1 = b.z0 - n * sd, y1 = b.h / (n + 0.4) + 1.0;
      B.add(cylBetween(V(xr, top0, z0), V(xr, y1, z1 + 0.3), 0.05, 0.05, 6), mt.rust);
      for (let i = 0; i <= n; i += 3) { const t = i / n, y = top0 + (y1 - top0) * t, zz = z0 + (z1 + 0.3 - z0) * t; B.add(box(0.07, 1.0, 0.07), mt.ironPlain, mtx(xr, y - 0.5, zz)); }
    }
    glows.push({ x: sc, y: b.h + 2.2, z: b.z0 - 0.3, s: 4, c: 0xffa050, ph: 2 });
    // garde-corps en fer (ouvert en haut du grand escalier)
    for (let x = b.x0 + 0.2; x <= b.x1 + 0.01; x += 1.2) if (x < SX0 - 0.1 || x > SX1 + 0.1) B.add(box(0.08, 1.1, 0.08), mt.ironPlain, mtx(x, b.h + 0.55, b.z0 + 0.12));
    for (const [xa, xb] of [[b.x0, SX0], [SX1, b.x1]]) {
      B.add(box(xb - xa, 0.1, 0.12), mt.rust, mtx((xa + xb) / 2, b.h + 1.1, b.z0 + 0.12));
      B.add(box(xb - xa, 0.06, 0.08), mt.ironPlain, mtx((xa + xb) / 2, b.h + 0.6, b.z0 + 0.12));
    }
    // le pupitre-autel : socle d'autel en pierre, console de fer inclinée, gros leviers, cadrans, lampe rouge, livre ouvert
    const P = PUPITRE, py = b.h;
    const pg = new THREE.Group(); pg.position.set(P.x, py, P.z + 0.4); add(pg); pg.updateMatrixWorld(true);
    const at = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => mtx(x, y, z, rx, ry, rz, sx, sy, sz).premultiply(pg.matrixWorld);
    B.add(box(2.6, 1.0, 1.2), mt.stone, at(0, 0.5, 0));
    B.add(box(2.8, 0.15, 1.35), mt.stoneSmooth, at(0, 1.05, 0));
    B.add(box(2.5, 0.12, 0.9), mt.iron, at(0, 1.3, 0.05, -0.45));
    B.add(box(2.5, 0.3, 0.18), mt.iron, at(0, 1.2, 0.45));
    for (let k = 0; k < 3; k++) { const x = -0.7 + k * 0.7; B.add(box(0.12, 0.08, 0.22), mt.ironPlain, at(x, 1.36, -0.05, -0.45)); B.add(cylBetween(V(x, 1.38, -0.05).applyMatrix4(pg.matrixWorld), V(x, 2.0, -0.35).applyMatrix4(pg.matrixWorld), 0.035, 0.035, 6), mt.chrome); B.add(new THREE.SphereGeometry(0.085, 10, 8), mt.waxRed, at(x, 2.02, -0.36)); }
    const gauges = [0, 1, 2].map((k) => new THREE.Mesh(new THREE.CircleGeometry(0.16, 20), new THREE.MeshBasicMaterial({ map: gaugeTex(k + 4) })));
    gauges.forEach((m, k) => { m.position.set(-0.9 + k * 0.9 + (k === 1 ? 0.35 : 0), 1.2, 0.35); m.rotation.y = Math.PI; pg.add(m); B.add(new THREE.TorusGeometry(0.17, 0.03, 6, 20), mt.brass, at(m.position.x, 1.2, 0.34)); });
    // la grosse lampe rouge
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), new THREE.MeshBasicMaterial({ color: 0xff2010, toneMapped: false })); lamp.position.set(1.05, 1.5, 0.45); pg.add(lamp);
    B.add(new THREE.CylinderGeometry(0.12, 0.14, 0.12, 12), mt.ironPlain, at(1.05, 1.41, 0.45));
    const ll = new THREE.PointLight(0xff2a18, 5, 6, 1.6); ll.position.set(1.05, 2.1, 0); pg.add(ll); anim.redLamp = { m: lamp, l: ll };
    glows.push({ ...V(1.05, 1.5, 0.45).applyMatrix4(pg.matrixWorld), s: 1.2, c: 0xff3a20, ph: 0 });
    // le livre de prière ouvert (le mode d'emploi)
    const bt = bookTex(), page = new THREE.MeshStandardMaterial({ map: bt, roughness: 0.9 });
    for (const s of [-1, 1]) { const pgm = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.55), page); pgm.position.set(-0.25 + s * 0.215, 1.43, -0.12); pgm.rotation.set(-Math.PI / 2 + 0.55, 0, s * -0.12); pg.add(pgm); }
    B.add(box(0.9, 0.05, 0.6), mt.cuir, at(-0.25, 1.38, -0.1, 0.55));
    // bougies fondues sur le pupitre
    for (let k = 0; k < 10; k++) { const p = V(-1.2 + r() * 2.4, 1.13, -0.55 + r() * 0.3).applyMatrix4(pg.matrixWorld); candleI.push([p.x, p.y, p.z, 0.04 + r() * 0.03, 0.08 + r() * 0.25]); }
    solid(P.x, py + 0.6, P.z + 0.4, 1.4, 0.6, 0.7);
    // la marche du grutier derrière le pupitre (pour voir par-dessus la console)
    B.add(box(2.6, 0.27, 1.5), mt.stoneDark, mtx(P.x, py + 0.135, P.z + 2.2));
    B.add(box(2.7, 0.06, 0.1), mt.brass, mtx(P.x, py + 0.28, P.z + 1.48));
    solid(P.x, py + 0.135, P.z + 2.2, 1.3, 0.135, 0.75);
    // la plaque « TU NE PASSERAS POINT SOUS LA PINCE » sur un pilier près de la zone de travail
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.7), new THREE.MeshStandardMaterial({ map: plaqueTex(['TU NE PASSERAS POINT', 'SOUS LA PINCE']), roughness: 0.6 })); pl.position.set(0, 3.6, -C.PZ + 1.37); add(pl);
    const pl2 = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.7), new THREE.MeshStandardMaterial({ map: plaqueTex(['PRIEZ', 'AVANT DE TAPER']), roughness: 0.6 })); pl2.position.set(0, 3.6, C.PZ - 1.37); pl2.rotation.y = Math.PI; add(pl2);
  }

  // ---------------- cloche, bannières, candélabres ----------------
  {
    const bell = new THREE.LatheGeometry([[0, 1.5], [0.35, 1.45], [0.55, 1.2], [0.62, 0.7], [0.75, 0.25], [0.95, 0.05], [0.98, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 32);
    const bm = new THREE.MeshStandardMaterial({ color: 0x7a5a2a, metalness: 0.85, roughness: 0.4, side: THREE.DoubleSide });
    const bg = new THREE.Group(); bg.position.set(-20, C.AISLE_H - 0.2, 17); add(bg);
    const bmesh = new THREE.Mesh(bell, bm); bmesh.position.y = -3.2; bmesh.castShadow = true; bg.add(bmesh);
    const yoke = new THREE.Mesh(box(0.2, 1.8, 0.2), mt.ironPlain); yoke.position.y = -0.9; bg.add(yoke);
    anim.chains.push({ g: bg, ph: 1, a: 0.015 });
  }
  const banner = new THREE.MeshStandardMaterial({ map: bannerTex(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95 });
  for (const x of [-24, -8, 8, 24]) for (const s of [-1, 1]) {
    const g = new THREE.PlaneGeometry(2.0, 6.0, 1, 12), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getY(i) * 1.2 + x) * 0.08);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, banner); m.position.set(x, C.AISLE_H + 4.4, s * (C.PZ - 1.4)); m.rotation.y = s > 0 ? Math.PI : 0; m.castShadow = true; add(m);
    B.add(cylBetween(V(x - 1.2, C.AISLE_H + 7.45, s * (C.PZ - 1.4)), V(x + 1.2, C.AISLE_H + 7.45, s * (C.PZ - 1.4)), 0.06, 0.06, 6), mt.brass);
  }
  // candélabres en fer forgé (grandes tiges, bras en couronne)
  const candelabra = (x, z, n = 5) => {
    B.add(cylBetween(V(x, 0, z), V(x, 2.3, z), 0.06, 0.05, 6), mt.ironPlain);
    for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; B.add(cylBetween(V(x, 0.5, z), V(x + Math.cos(a) * 0.45, 0, z + Math.sin(a) * 0.45), 0.04, 0.04, 5), mt.ironPlain); }
    B.add(new THREE.TorusGeometry(0.45, 0.03, 5, 18), mt.ironPlain, mtx(x, 2.1, z, Math.PI / 2));
    for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, cx = x + Math.cos(a) * 0.45, cz = z + Math.sin(a) * 0.45; B.add(cylBetween(V(x, 1.8, z), V(cx, 2.15, cz), 0.025, 0.025, 4), mt.ironPlain); B.add(new THREE.CylinderGeometry(0.07, 0.04, 0.06, 8), mt.ironPlain, mtx(cx, 2.15, cz)); candleI.push([cx, 2.18, cz, 0.04, 0.22 + r() * 0.12]); }
    candleI.push([x, 2.35, z, 0.05, 0.3]);
    solid(x, 1.1, z, 0.3, 1.1, 0.3);
  };
  for (const [x, z] of [[-26, -8.5], [-26, 8.5], [-14.2, -13.6], [-14.2, 13.6], [14.2, -13.6], [30, -16.5], [36, 12.5], [36, -12.5], [-32.8, -17.6], [-32.8, 17.6]]) candelabra(x, z, 5 + Math.floor(r() * 3));
  // grappes de bougies au sol (le long des murs, au pied des piliers et des rochers)
  const cluster = (x, z, n, rad) => { for (let k = 0; k < n; k++) { const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * rad; candleI.push([x + Math.cos(a) * rr, 0, z + Math.sin(a) * rr, 0.05 + r() * 0.06, 0.12 + r() * 0.6, r() < 0.08]); } B.add(new THREE.CylinderGeometry(rad * 0.7, rad * 0.8, 0.03, 16), mt.wax, mtx(x, 0.015, z)); };
  for (const [x, z, n, rad] of [[-29, -12, 26, 1.3], [-29, 12, 26, 1.3], [-22, -18.6, 14, 0.9], [-6, -18.5, 18, 1.0], [6, -18.7, 12, 0.8], [14, -18.5, 15, 1.0], [26, 18.6, 10, 0.8], [36.5, -16, 12, 0.9], [36.5, 9, 14, 1.0], [-36, -12, 18, 1.1], [-36, 12, 18, 1.1], [25.9, -13.4, 10, 0.6], [-22, 13.4, 14, 0.8]]) cluster(x, z, n, rad);
  // ---------------- des bougies jusque sous la voûte : chapiteaux, corniche haute et grands lustres de fer ----------------
  const haut = (x, y, z, k = 1) => candleI.push([x, y, z, 0.11 + r() * 0.07, (0.45 + r() * 0.8) * k]);
  for (const s of [-1, 1]) {
    // deuxième étage : une corniche de pierre sur corbeaux, bordée de fer
    B.add(box(2 * C.hx, 0.32, 1.15), mt.stoneSmooth, mtx(0, C.SPRING + 0.3, s * (C.PZ - 1.1))); B.add(box(2 * C.hx, 0.14, 0.08), mt.iron, mtx(0, C.SPRING + 0.3, s * (C.PZ - 1.7)));
    for (let x = -C.hx + 1; x < C.hx; x += 1.6) if (!C.PX.some((px) => Math.abs(px - x) < 1.5)) B.add(box(0.36, 0.6, 0.8), mt.stoneDark, mtx(x, C.SPRING - 0.15, s * (C.PZ - 0.95)));
    for (let x = -C.hx + 1.5; x < C.hx - 1; x += 2.2 + r() * 2.4) for (let k = 0, n = 2 + Math.floor(r() * 5); k < n; k++) haut(x + (r() - 0.5) * 1.3, C.SPRING + 0.46, s * (C.PZ - 1.1 - (r() - 0.3) * 0.5));
    for (const x of C.PX) for (let k = 0; k < 5; k++) haut(x + (r() - 0.5) * 1.6, C.SPRING + 0.46, s * (C.PZ - 1.1 - r() * 0.35), 1.4);
  }
  for (const [x, s, y] of [[-28, -1, 21], [-20, 1, 22.5], [-12, -1, 20.5], [-4, 1, 21.5], [4, -1, 22.5], [12, 1, 20.5], [20, -1, 21.5], [28, 1, 22]]) {
    const z = s * 7.4, R = 1.5;
    B.add(new THREE.TorusGeometry(R, 0.09, 6, 28), mt.iron, mtx(x, y, z, Math.PI / 2)); B.add(new THREE.TorusGeometry(R * 0.5, 0.06, 6, 18), mt.iron, mtx(x, y + 0.02, z, Math.PI / 2));
    for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI; B.add(box(2 * R, 0.09, 0.12), mt.ironPlain, mtx(x, y, z, 0, a)); }
    for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2 + 0.4; B.add(cylBetween(V(x + Math.cos(a) * R, y, z + Math.sin(a) * R), V(x, y + 2.2, z), 0.03, 0.03, 4), mt.ironPlain); }
    B.add(cylBetween(V(x, y + 2.2, z), V(x, C.SPRING + C.RISE, z), 0.05, 0.05, 5), mt.ironPlain);
    for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2; haut(x + Math.cos(a) * R, y + 0.08, z + Math.sin(a) * R); }
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; haut(x + Math.cos(a) * R * 0.5, y + 0.07, z + Math.sin(a) * R * 0.5, 1.3); }
    glows.push({ x, y: y + 0.8, z, s: 8, c: 0x5a2c0c, ph: r() * 9 });
    if (Math.abs(x) === 12 || Math.abs(x) === 20) { const l = new THREE.PointLight(0xff9a3a, 110, 19, 1.4); l.position.set(x, y + 1.2, z); add(l); anim.lights.push({ l, base: 110, ph: r() * 9 }); }
  }
  // au sol, contre les murs des bas-côtés : des gradins de pierre à trois étages, chargés de bougies
  for (const [x, s] of [[-12, -1], [-8.5, 1], [3.6, 1], [-36.6, -1], [-36.6, 1]]) {
    const L = 4.4;
    for (let k = 0; k < 3; k++) {
      const h = 0.55 * (3 - k), z = s * (C.hz - 0.35 - k * 0.55);
      B.add(box(L, h - 0.1, 0.55), mt.stoneDark, mtx(x, (h - 0.1) / 2, z)); B.add(box(L + 0.16, 0.1, 0.62), mt.stoneSmooth, mtx(x, h - 0.05, z));
      for (const e of [-1, 1]) B.add(box(0.12, 0.13, 0.65), mt.iron, mtx(x + e * (L / 2 - 0.5), h - 0.05, z));
      for (let q = 0; q < 13; q++) candleI.push([x + ((q + r()) / 13 - 0.5) * (L - 0.2), h, z - s * (r() - 0.5) * 0.3, 0.05 + r() * 0.05, 0.12 + r() * 0.4, r() < 0.06]);
    }
    solid(x, 0.8, s * (C.hz - 0.9), L / 2, 0.8, 0.9); glows.push({ x, y: 1.6, z: s * (C.hz - 1.6), s: 5, c: 0x4a220a, ph: r() * 9 });
  }
  // les flammes des bougies : posées sur le haut de chaque bougie
  {
    const red = new THREE.Color(0x8a1e1a), cream = new THREE.Color();
    // en hauteur on les voit de loin : une forme plus simple suffit
    for (const loin of [false, true]) {
      const liste = candleI.filter((c) => (c[1] > 10) === loin), n = liste.length, im = new THREE.InstancedMesh(bougieGeo(loin || IS_MOBILE), cireMat(CIRE), n), aPh = new Float32Array(n);
      liste.forEach(([x, y, z, rad, h, isRed], i) => {
        im.setMatrixAt(i, mtx(x, y, z, 0, r() * 6.28, 0, rad, h, rad)); aPh[i] = r() * 100;
        im.setColorAt(i, isRed ? red : cream.setHSL(0.095, 0.42, 0.5 + r() * 0.12));
        flames.push({ x, y: y + h + rad * 1.4, z, s: (0.17 + rad * 1.9) * (loin ? 1.5 : 1), c: 0xff7a1c, ph: aPh[i] });
        glows.push({ x, y: y + h + rad * 1.4, z, s: (0.55 + rad * 4.5) * (loin ? 1.35 : 1), c: 0xc85e18, ph: aPh[i] });
      });
      im.geometry.setAttribute('aPh', new THREE.InstancedBufferAttribute(aPh, 1));
      im.castShadow = false; im.receiveShadow = true; add(im);
    }
  }
  // quelques vraies lumières qui vacillent au milieu des bougies
  for (const [x, y, z, I] of [[-28.5, 2.5, -5, 30], [-28.5, 2.5, 5, 30], [-6, 1.5, -18, 10], [-14, 1.5, 18, 10], [36.5, 1.5, 9, 12], [12, 5.5, 16, 8]]) { // peu de vraies lumières (téléphones), les halos font le reste
    const l = new THREE.PointLight(0xff9a3a, I, 9, 1.6); l.position.set(x, y, z); add(l); anim.lights.push({ l, base: I, ph: r() * 9 });
  }

  {
    const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.055, 6, 4), mt.brass, rivets.length);
    rivets.forEach(([x, y, z], i) => im.setMatrixAt(i, mtx(x, y, z))); im.receiveShadow = true; add(im);
  }
  // ---------------- le sol, une fois toutes les flaques connues ----------------
  {
    const mat = solMat(mt.floor, { hx: C.hx, hz: C.hz, taches: FL, rects: RIG });
    const floor = new THREE.Mesh(M(floorGeo, mat), mat); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; add(floor);
  }
  // ---------------- on assemble ----------------
  B.build(root);
  const flamePts = glowPoints(flames, { flame: true, fog }), glowPts = glowPoints(glows, { fog });
  glowPts.renderOrder = 2; flamePts.renderOrder = 3;
  add(glowPts); add(flamePts);
  anim.pts = [flamePts.material, glowPts.material];

  // ---------------- animation ----------------
  let dripT = 2;
  // toutes les lumières de la nef : elles vacillent lentement, respirent avec la musique, et s'éteignent pendant un grondement
  const allL = []; root.traverse((o) => { if (o.isLight) allL.push([o, o.intensity]); });
  const emis = []; root.traverse((o) => { const m = o.material; if (o.isMesh && m?.isMeshBasicMaterial && m.toneMapped === false && !emis.some((e) => e[0] === m)) emis.push([m, m.color.clone()]); });
  for (const [l, b] of allL) l.userData.base = b;
  const placer = poolLumieres(root, allL.filter(([l]) => l.isPointLight).map(([l]) => l), IS_MOBILE ? 6 : 8);
  const animated = new Set([...anim.lights.map((L) => L.l), ...anim.pulses.map((P) => P.l)]);
  const LG = { music: 0, ev: 0, evDur: 1, gain: 1 };
  const blackout = (dur = 2.5) => { LG.ev = dur; LG.evDur = dur; };
  // vacillement « flamme » : somme de sinus lents de fréquences non multiples (entre -1 et 1, jamais de clignotement sec)
  const wob = (t, ph) => 0.5 * Math.sin(t * 1.3 + ph) + 0.3 * Math.sin(t * 3.1 + ph * 1.7) + 0.2 * Math.sin(t * 5.3 + ph * 2.9);
  allL.forEach((e) => e.push(Math.random() * 40)); emis.forEach((e) => e.push(Math.random() * 40));
  const update = (dt, t, camera, sound, bufH = innerHeight) => {
    // la musique : un niveau de basses lissé (attaque rapide, retombée lente)
    const ml = musicLevel(); LG.music += (ml - LG.music) * Math.min(1, dt * (ml > LG.music ? 6 : 1.5));
    let G = (0.8 + 0.45 * LG.music) * (0.94 + 0.06 * Math.sin(t * 0.7));
    if (LG.ev > 0) { // le grondement : noir presque total, puis ça vacille fort avant de revenir
      LG.ev -= dt; const u = 1 - LG.ev / LG.evDur;
      const fl = u < 0.12 ? 0.04 : 0.05 + Math.max(0, Math.sin(t * 23) * Math.sin(t * 7.3 + 1)) * (0.4 + u) + (u > 0.75 ? (u - 0.75) * 4 : 0);
      G *= Math.min(1, fl);
    }
    LG.gain = G;
    for (const m of anim.pts) { m.uniforms.uTime.value = t; m.uniforms.uScale.value = bufH / (2 * Math.tan(((camera?.fov ?? 75) * Math.PI) / 360)); m.uniforms.uGain.value = 0.35 + 0.65 * G; }
    CIRE.uTime.value = t; CIRE.uGain.value = 0.35 + 0.65 * G;
    for (const [l, b, ph] of allL) if (!animated.has(l)) l.intensity = b * G * (0.75 + 0.25 * wob(t, ph));
    for (const [m, col, ph] of emis) m.color.copy(col).multiplyScalar((0.2 + 0.8 * Math.min(1.15, G)) * (0.78 + 0.22 * wob(t * 0.8, ph)));
    for (const L of anim.lights) L.l.intensity = G * L.base * (0.68 + 0.32 * wob(t, L.ph));
    for (const P of anim.pulses) P.l.intensity = G * P.base * (0.7 + 0.3 * wob(t * P.f * 0.5, P.f * 7));
    SLIME_T.value = t; SLIME_G.value = (0.2 + 0.8 * Math.min(1.15, G)) * (0.85 + 0.15 * wob(t * 0.8, 3));
    for (const c of anim.chains) { c.g.rotation.z = Math.sin(t * 0.6 + c.ph) * c.a; c.g.rotation.x = Math.sin(t * 0.47 + c.ph * 2) * c.a * 0.6; }
    if (anim.beacon) { const k = 0.55 + 0.45 * Math.sin(t * 1.6); anim.beacon.m.visible = k > 0.2; anim.beacon.l.intensity = 6 * k * G; }
    if (anim.redLamp) { const k = 0.6 + 0.4 * Math.max(0, Math.sin(t * 2.2)); anim.redLamp.l.intensity = 5 * k; anim.redLamp.m.material.color.setRGB(k, 0.1 * k, 0.05 * k); }
    if (anim.far) anim.far.material.opacity = 0.25 + 0.25 * Math.sin(t * 0.4);
    if (anim.eyes) { const k = 0.8 + 0.2 * Math.sin(t * 0.8); anim.eyes.color.setRGB(0.88 * k, 0.98 * k, 1 * k); }
    placer(camera); // en dernier : une fois toutes les intensités calculées
    // de temps en temps, une goutte qui tombe quelque part dans la nef (écho de cathédrale)
    if (sound) { dripT -= dt; if (dripT <= 0) { dripT = 2.5 + Math.random() * 6; sound(); } }
  };
  return { group: root, colliders, update, grate: GZ, idol: idolG, pitDoors, blackout, get gain() { return LG.gain; } };
}
