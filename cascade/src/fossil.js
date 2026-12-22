// Mode « Rocher à fossiles » : un gros rocher pendu au plafond du labo par une pince.
// Tout le monde tape dessus au marteau pour en sortir les fossiles (et les pépites), on les vend
// au comptoir d'expertise, puis la pince lâche le reste du rocher et en descend un nouveau.
//
// Ce qui rend la frappe satisfaisante (tout est ici) :
//  - un clic = un coup franc : le marteau recule puis s'abat (maintenir = on tape en continu) ;
//  - au contact : ARRÊT SUR IMAGE de quelques centièmes de seconde (plus long si le coup est fort),
//    puis secousse de la caméra, petit recul de la vue, éclair blanc sur la pierre ;
//  - le rocher est une vraie matière (champ de densité « marching cubes ») : chaque coup creuse un cratère
//    lisse et révèle les couches de couleur à l'intérieur ;
//  - des dizaines d'éclats de la couleur de la couche touchée volent, rebondissent au sol en faisant
//    « tic-tic », restent par terre et roulent quand on marche dedans ;
//  - le rocher se balance et tourne sur sa pince, se tasse un instant (écrasement), la chaîne tinte ;
//  - les pépites sautent de la pierre avec un « ding » et de l'argent ; combo si on enchaîne vite.
import * as THREE from 'three';
import { marteaux, lance, pelle, scanner } from './outils.js';
import { DETAIL_GLSL, SLIME, bruit, packPret, slimeMat, refletsPrets, rouiller } from './matieres.js';
import * as A from './audio.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { canvasTex } from './textures.js';
import { PUPITRE, CATH } from './cathedral.js';
import { UPG, FAM, TABS, ROMAIN, CEREMONIE, lvl, upPrice, upMax, upOuvert, upCondition, upSauves, pelleCap, cartCap, cartGain, scanR, grueV, ere, gainEre, rockPrice, rockOuvert, durete, gainRock, gemGain, besoin, tabletteDans, sauver, VIE, COGNE, SOIN, REVIENT, vie, epuise } from './quete.js';
import { buildFracture, fractureMaterial, refineChunk, glowInject, TEXW } from './fracture.js';
const TEXH = 32, MAXP = TEXW * TEXH / 2; // jusqu'à 16 384 morceaux
const SUB = 0.34; // taille d'un petit morceau (m)

// (au centre de la nef de la cathédrale de Lindomitus, voir cathedral.js)
export const ROCK = { x: 0, z: 0, cy: 1.55 };
export const COUNTER = { x: 0, z: -10.2 };
export const CART = { x: 3.4, z: -11.4, out: -24 };
const RELIQ = { x: 12, z: -18.4 }; // le chariot à débris : sur des rails qui filent dans une encoche du mur sud
const CRANK = { x: 5.4, z: -10.6 };
const PAN = { w: 2.4, h: 2, y: 2.25, l0: 92, lh: 106 }; // les panneaux de la boutique : taille (m), puis début et hauteur d'une ligne (px)
export const SHOP = [{ x: -5, z: 10 }, { x: 0, z: 10 }, { x: 5, z: 10 }, { x: -9.5, z: 10 }];
export const CALL = [-5.6, -7.2, -8.8, -10.4, -12].map((z) => ({ x: 35, z })); // près de l'entrée sombre du tunnel : boutons « acheter un rocher » (petit, moyen, géant, spécial, sacré)
// l'autel des 5 tablettes : cinq stèles sur la première marche, aux pieds de la statue
const STELES = [7, 3.5, 0, -3.5, -7].map((z) => ({ x: -27.4, y: 0.5, z }));
export const SIZES = [{ name: 'PETIT', s: 4.25 }, { name: 'MOYEN', s: 6.25 }, { name: 'GÉANT', s: 8.5 }, { name: 'SPÉCIAL', s: 6.25 }, { name: 'SACRÉ', s: 8.5 }]; // ×5 (Thomas)
// on achète les rochers (prix dans quete.js) : le petit est gratuit, le spécial et le sacré contiennent toujours une relique
// les 4 structures géologiques (+ la dalle à plat) et celles que chaque rocher peut avoir
export const STRUCTS = ['à plat', 'strates inclinées', 'strates verticales et faille', 'poches lenticulaires', 'pli en arche'];
const STRUCT_OF = [[0, 1], [0, 1, 2], [1, 2, 3, 4], [3, 4], [2, 3, 4]];
const FS = 2.6; // les fossiles sont plus gros que nature, pour qu'on les voie dans un si gros rocher
const CEIL = 13.8, CLAW_UP = 1.05; // la pince est 1,05 m au-dessus du centre du rocher
const REACH = 2.7;
// la grue : le rocher arrive du fond du tunnel noir (x = TUN_X), attend à l'entrée (x = MOUTH), puis on l'amène au-dessus de la grille (x = 0)
const TUN_X = 104, MOUTH = 46, LIFT = 1.3;
const PIT_CX = (CATH.PIT.x0 + CATH.PIT.x1) / 2; // la fosse sans fond, près de l'idole (x du rail)
const OPS = { x: PUPITRE.x, z: PUPITRE.z + 2.2 }; // là où se tient le grutier, derrière le pupitre
const angTo = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

// les trésors du rocher (DA « Gloire à Lindomitus ») : pas de fossiles terrestres, mais les restes de l'Ordre ancien
// g = la couleur de lueur (la rareté) ; in = les matières où on les trouve
export const FOSSILS = [
  { name: 'Ferraille de l\'Ordre', v: 220, r: 0.16, min: 1, w: 5, g: 0x52ff6a, in: [2, 3] },
  { name: 'Plaque rivetée', v: 280, r: 0.15, min: 1, w: 5, g: 0x52ff6a, in: [2, 3] },
  { name: 'Engrenage ancien', v: 350, r: 0.15, min: 1, w: 4, g: 0xffa82a, in: [3, 2] },
  { name: 'Piston sacré', v: 320, r: 0.18, min: 1, w: 4, g: 0x52ff6a, in: [2, 3] },
  { name: 'Créature figée', v: 420, r: 0.19, min: 2, w: 3, g: 0x8ff4ff, in: [4, 6] },
  { name: 'Cristal violet', v: 550, r: 0.16, min: 2, w: 3, g: 0xc060ff, in: [4, 6] },
  { name: 'Ampoule d\'âme', v: 750, r: 0.13, min: 3, w: 2, g: 0xffb030, in: [5, 4] },
  { name: 'Crâne-reliquaire', v: 1400, r: 0.24, min: 4, w: 1.5, g: 0xffd040, in: [2, 3, 4, 5, 6] },
  { name: 'Reliquaire de Lindomitus', v: 2000, r: 0.18, min: 5, w: 0.7, g: 0xffd040, in: [2, 3, 4, 5, 6] },
  // les 5 tablettes sacrées : jamais tirées au sort (w = 0), voir genRock
  ...TABS.map((T, tab) => ({ name: T.name, v: 0, r: 0.2, min: 99, w: 0, g: T.c, in: [], tab })),
];
const TAB0 = 9; // le numéro de la première tablette dans FOSSILS
const GEMS = [
  { name: 'Éclat de laiton', c: 0xd8a040, v: 6, w: 6, metal: 1 }, { name: 'Or', c: 0xffc21a, v: 14, w: 4, metal: 1 },
  { name: 'Isotope vert', c: 0x40ff60, v: 25, w: 2 }, { name: 'Cristal violet', c: 0xb050ff, v: 30, w: 1.5 }, { name: 'Isotope cyan', c: 0x40e0ff, v: 40, w: 1 },
];

// ---------- petits outils ----------
function h3(x, y, z, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1440662683) ^ Math.imul(s | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, z, s) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (i, j, k) => h3(xi + i, yi + j, zi + k, s);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
function rnd(seed) { let s = (seed >>> 0) || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const pickW = (arr, r) => { const t = arr.reduce((a, x) => a + x.w, 0); let x = r() * t; for (let i = 0; i < arr.length; i++) { x -= arr[i].w; if (x <= 0) return i; } return 0; };
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const DIRS = (() => { const o = [[0, 0, 0]]; for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) o.push(d); const k = 0.577; for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) o.push([a * k, b * k, c * k]); return o; })();
const _m4 = new THREE.Matrix4();
function basisQ(h, f) {
  const y = new THREE.Vector3(...h).normalize(), fv = new THREE.Vector3(...f);
  const z = fv.sub(y.clone().multiplyScalar(y.dot(fv))).normalize().negate(), x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Quaternion().setFromRotationMatrix(_m4.makeBasis(x, y, z));
}
const fmtM = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

// ---------- le rocher (même calcul chez tout le monde) ----------
// les matières (de l'extérieur vers le cœur) : couleur, h = nombre de coups de marteau pour casser un morceau (Thomas : au moins 3), son, effets
// sound : 0 « thud » sourd (terre), 1 « clack » sec (grès), 2 « tink » cristallin (ardoise)
export const MATS = [
  { name: 'Croûte calcinée', c: [0.07, 0.065, 0.07], h: 3, snd: 0 },
  { name: 'Scorie', c: [0.12, 0.095, 0.085], h: 3, snd: 0 },
  { name: 'Rouille', c: [0.66, 0.29, 0.11], h: 3, snd: 0 },
  { name: 'Laiton ocre', c: [0.74, 0.56, 0.26], h: 4, snd: 1 },
  { name: 'Ardoise bleue', c: [0.2, 0.28, 0.4], h: 5, snd: 2 },
  { name: 'Verre vitrifié', c: [0.2, 0.62, 0.32], h: 3, snd: 2 },
  { name: 'Monolithe xénos', c: [0.06, 0.08, 0.11], h: 6, snd: 2 },
];
// une couleur « qui brille » est rangée au-dessus de 1 (voir glowInject dans fracture.js)
const GLOW = (r, g, b) => [1 + r, 1 + g, 1 + b];

// la matière du cœur à un endroit, selon la structure du rocher ; u = position dans les couches (pour les veines)
function strata(R, x, y, z) {
  const { ns, yb, bt, btz, struct, sg } = R;
  const n = (vnoise(x * 4, y * 4, z * 4, ns + 9) - 0.5) * 0.06;
  let u;
  if (struct === 1) { u = (y - yb) * 0.82 + z * 0.57 * sg + n; return { u, m: u > bt * 1.3 ? 2 : u > -bt * 1.3 ? 3 : 4 }; } // inclinées (~35°)
  if (struct === 2) { // verticales (~80°) + une faille qui décale tout
    u = z * 0.985 + y * 0.17 * sg + n;
    if (x * 0.25 + y * 0.7 - z * 0.12 * sg > 0.04) u += 0.15;
    const k = ((Math.floor((u + 4) / 0.36) % 4) + 4) % 4; return { u, m: [4, 3, 2, 3][k] };
  }
  if (struct === 3) { // poches lenticulaires : de l'ardoise avec des lentilles d'argile et de grès
    const a = vnoise(x * 2.4 + 3, y * 5.5, z * 2.2, ns + 20), b = vnoise(x * 2.2, y * 6.5 + 7, z * 2.4, ns + 21);
    return { u: y * 2 + a, m: a > 0.6 ? 5 : b > 0.66 ? 3 : 4 }; // lentilles de verre vitrifié (et de laiton) dans une roche noire
  }
  if (struct === 4) { // pli en arche, et sous l'arche le monolithe xénos (un pilier de cristal sombre)
    u = y - yb - 0.3 * (1 - (z / R.az) ** 2) + 0.12 + n;
    if (Math.abs(x) < 0.2 && Math.abs(z + n * 2) < 0.16 && y < yb + 0.05) return { u, m: 6 };
    return { u, m: u > bt * 1.2 ? 2 : u > -bt * 1.2 ? 3 : 4 };
  }
  u = y - (yb + btz * z) + n; return { u, m: u > bt ? 2 : u > -bt ? 3 : 4 }; // à plat
}

// ---------- le rocher (même calcul chez tout le monde) ----------
// une grande dalle allongée, facettée (des plans), extrémités en biseau, des marches, deux failles diagonales
// o : tab = la tablette sacrée cachée dedans (-1 = aucune), lk = trésors en plus, re = l'ère du rocher
export function genRock(seed, n, size = 1, { tab = -1, lk = 0, re = 1 } = {}) {
  const r = rnd(seed * 7919 + n * 104729 + size * 31);
  const S = SIZES[size].s * (0.95 + r() * 0.1), M = Math.min(60, Math.round(2 * S / 0.05)), h = 2 / M;
  const ax = 0.46 + r() * 0.05, ay = 0.48 + r() * 0.05, az = 0.93 + r() * 0.03;
  const hm = durete(n, size, re);
  const ns = Math.floor(r() * 1e6);
  const sup = (nx, ny, nz) => Math.hypot(ax * nx, ay * ny, az * nz);
  const planes = [];
  const addP = (nx, ny, nz, k) => { const L = Math.hypot(nx, ny, nz); nx /= L; ny /= L; nz /= L; planes.push([nx, ny, nz, sup(nx, ny, nz) * k]); };
  addP((r() - 0.5) * 0.15, 1, (r() - 0.5) * 0.15, 0.96); addP((r() - 0.5) * 0.1, -1, (r() - 0.5) * 0.1, 0.97);
  addP(1, (r() - 0.5) * 0.3, (r() - 0.5) * 0.2, 0.97); addP(-1, (r() - 0.5) * 0.3, (r() - 0.5) * 0.2, 0.97);
  for (const sz of [-1, 1]) { addP((r() - 0.5) * 0.3, 0.45 + r() * 0.3, sz, 0.86 + r() * 0.04); addP((r() - 0.5) * 0.3, -(0.3 + r() * 0.3), sz, 0.9 + r() * 0.04); addP((r() - 0.5) * 0.3, (r() - 0.5) * 0.2, sz, 0.97); } // biseaux aux bouts
  for (let k = 0; k < 10; k++) { const th = r() * Math.PI * 2; addP(Math.cos(th) * (0.6 + r() * 0.4), (r() < 0.6 ? 1 : -1) * (0.5 + r() * 0.8), Math.sin(th) * 0.35, 0.9 + r() * 0.07); } // facettes (arêtes biseautées)
  // marches : une entaille en haut, à un bout ou aux deux
  const steps = [];
  for (const sz of [-1, 1]) if (r() < 0.75) steps.push([sz, ay * (0.55 + r() * 0.2), az * (0.35 + r() * 0.25), (r() - 0.5) * 0.8]);
  // failles diagonales (repères pour savoir où taper)
  const faults = [];
  for (let k = 0; k < 2; k++) { const nx = (r() - 0.5) * 0.6, ny = (r() - 0.5) * 1.2, nz = 1; const L = Math.hypot(nx, ny, nz); faults.push([nx / L, ny / L, nz / L, (k ? 1 : -1) * az * (0.2 + r() * 0.25)]); }
  // l'épaisseur des couches « oignon » (au moins 2 cases de grille pour qu'elles existent)
  const t1 = Math.max(2.1 * h, 0.075), t2 = t1 + Math.max(2.5 * h, 0.09);
  const yb = (r() - 0.5) * 0.08, bt = 0.055, btz = (r() - 0.5) * 0.12;
  const SO = STRUCT_OF[size], struct = SO[Math.floor(r() * SO.length)], sg = r() < 0.5 ? -1 : 1;
  const R = { seed, n, size, S, M, h, ax, ay, az, hm, ns, planes, steps, faults, t1, t2, yb, bt, btz, struct, sg };
  R.D = (x, y, z) => {
    let d = 9;
    for (const p of planes) d = Math.min(d, p[3] - (p[0] * x + p[1] * y + p[2] * z));
    for (const st of steps) { const u = st[0] * z + st[3] * x * 0.3; d = Math.min(d, Math.max(st[1] - y, st[2] - u)); }
    const e = Math.sqrt((x / ax) ** 2 + (y / ay) ** 2 + (z / az) ** 2); d = Math.min(d, (1.3 - e) * 0.5); // arrondit à peine les coins extrêmes
    return d + (vnoise(x * 3 + 5, y * 3, z * 3, ns) - 0.5) * 0.03 + (vnoise(x * 9, y * 9, z * 9, ns + 1) - 0.5) * 0.012;
  };
  // fossiles : les os dans l'argile (en haut), les trilobites dans l'ardoise (en bas)
  const nf = Math.min(7, [1, 2, 4, 3, 5][size] + Math.floor(r() * 2) + Math.floor(n / 12)) + lk;
  const fos = [];
  if (tab >= 0) { // la tablette : près du cœur
    const t = TAB0 + tab, p = [(r() - 0.5) * ax * 0.5, (r() - 0.5) * ay * 0.4, (r() - 0.5) * az * 0.9];
    fos.push({ t, p, rl: FOSSILS[t].r * FS / S, rot: [r() * 6.28, r() * 6.28, r() * 6.28], v: 0 });
  }
  for (let k = 0; k < nf; k++) {
    const pool = FOSSILS.map((f, i) => ({ i, w: f.min <= n ? f.w : 0 }));
    const t = size >= 3 && k === 0 ? (r() < 0.5 ? 7 : 8) : pool[pickW(pool, r)].i, rl = FOSSILS[t].r * FS / S;
    let best = null;
    for (let tries = 0; tries < 120 && !best; tries++) {
      const p = [(r() * 2 - 1) * ax * 0.8, (r() * 2 - 1) * ay * 0.8, (r() * 2 - 1) * az * 0.85];
      if (tries < 90 && !FOSSILS[t].in.includes(strata(R, ...p).m)) continue; // chaque trésor dans sa matière
      if (R.D(...p) < t2 + rl * 0.55) continue;
      if (fos.every((o) => Math.hypot(o.p[0] - p[0], o.p[1] - p[1], o.p[2] - p[2]) > o.rl + rl + 0.06)) best = p;
    }
    if (!best) continue;
    fos.push({ t, p: best, rl, rot: [r() * 6.28, r() * 6.28, r() * 6.28], v: FOSSILS[t].v });
  }
  // pépites (dans le cœur surtout)
  const gems = [];
  const ng = Math.min(60, [16, 26, 40, 30, 45][size] + Math.min(12, n));
  for (let k = 0, tries = 0; k < ng && tries < 600; tries++) {
    const p = [(r() * 2 - 1) * ax, (r() * 2 - 1) * ay, (r() * 2 - 1) * az];
    if (R.D(...p) < 0.04) continue;
    gems.push({ t: pickW(GEMS, r), p, s: 0.028 + r() * 0.03, rot: r() * 6 }); k++;
  }
  R.fos = fos; R.gems = gems;
  R.nz = [[30, 40, 50, 40, 50], [36, 46, 56, 46, 56], [90, 120, 150, 120, 150]].map((a) => a[size]); // gros blocs, redécoupés en petits morceaux quand on les touche
  return R;
}

// les couches et leurs couleurs (peintes : grandes zones propres, un peu de grain, des veines)
function rockFns(R) {
  const { ns, fos, faults, t1, t2, yb, bt, btz } = R;
  const D = R.D;
  const coreMat = (x, y, z) => strata(R, x, y, z).m;
  const grain = (x, y, z) => 0.9 + vnoise(x * 13, y * 13, z * 13, ns + 2) * 0.12 + (vnoise(x * 45, y * 45, z * 45, ns + 7) - 0.5) * 0.06;
  const paint = (m, x, y, z, inner) => {
    let c = MATS[m].c.map((v) => v * grain(x, y, z));
    const u = () => strata(R, x, y, z).u;
    if (m === 0) { // croûte calcinée : noire, des plaques de cendre, des failles qui rougeoient
      const ash = vnoise(x * 5, y * 5, z * 5, ns + 4), pit = vnoise(x * 22, y * 22, z * 22, ns + 13);
      if (ash > 0.62) c = c.map((v, i) => v + [0.09, 0.085, 0.08][i] * Math.min(1, (ash - 0.62) * 6));
      if (pit < 0.22) c = c.map((v) => v * 0.55);
      for (const f of faults) {
        const dd = Math.abs(f[0] * x + f[1] * y + f[2] * z - f[3] + (vnoise(x * 8, y * 8, z * 8, ns + 12) - 0.5) * 0.03);
        if (R.size === 4 && !inner) { if (dd < 0.03) c = [0.95, 0.6, 0.12]; continue; } // rocher sacré : de l'or coulé dans les failles
        if (dd < 0.01 && !inner) return GLOW(0.5, 0.11, 0.02); // la braise au fond de la faille
        if (dd < 0.045) c = [0.3, 0.12, 0.05].map((v) => v * (0.5 + 0.5 * dd / 0.045));
      }
    }
    if (m === 0 && R.size === 4) c = c.map((v, i) => v * [1.5, 1.1, 0.7][i]); // et une croûte de vieux bronze
    if (m === 1) { const w = vnoise(x * 6, y * 6, z * 6, ns + 14); c = c.map((v) => v * (0.7 + 0.5 * w)); }
    if (m === 2) { // rouille : coulures sombres, taches orange vif
      const st = vnoise(x * 3, y * 26, z * 3, ns + 15); c = c.map((v) => v * (0.75 + 0.4 * st));
      if (vnoise(x * 20, y * 20, z * 20, ns + 11) > 0.76) c = [0.85, 0.42, 0.14];
    }
    if (m === 3 && Math.abs(Math.sin(u() * 70 + vnoise(x * 3, y * 3, z * 3, ns) * 2)) > 0.88) c = [0.98, 0.8, 0.42]; // veines de laiton brillant
    if (m === 4) { const l = Math.sin(u() * 95 + x * 3); c = c.map((v) => v * (0.92 + 0.08 * l)); if (R.struct === 3) c = c.map((v) => v * 0.42); } // feuillets (roche noire autour des poches de verre)
    if (m === 4 && R.struct === 4 && !inner) { // les racines cyan du monolithe dans l'ardoise
      const dm = Math.hypot(Math.max(0, Math.abs(x) - 0.2), Math.max(0, Math.abs(z) - 0.16));
      if (dm < 0.45 && Math.abs(vnoise(x * 9, y * 9, z * 9, ns + 31) - 0.5) < 0.018 * (1 - dm / 0.45)) return GLOW(0.05, 0.6, 0.8);
    }
    if (m === 5) { // verre vitrifié : vert ou ambre, qui luit doucement
      const amb = vnoise(x * 1.5, y * 1.5, z * 1.5, ns + 22) > 0.5;
      const k = 0.07 + 0.07 * vnoise(x * 12, y * 12, z * 12, ns + 23);
      return amb ? GLOW(0.95 * k, 0.5 * k, 0.08 * k) : GLOW(0.25 * k, 0.95 * k, 0.35 * k);
    }
    if (m === 6) { // monolithe : cristal noir-bleu, lignes cyan
      const ln = Math.abs(Math.sin(y * 34 + vnoise(x * 4, y * 4, z * 4, ns + 32) * 5)), ln2 = Math.abs(Math.sin(x * 40 + z * 30));
      if (ln > 0.965 || (ln2 > 0.985 && !inner)) return GLOW(0.1, 0.75, 1.0);
    }
    if (R.struct === 4 && m >= 2 && m <= 4 && Math.abs(z + (vnoise(x * 6, y * 6, 0, ns + 30) - 0.5) * 0.05) < 0.012) c = c.map((v) => v * 0.3); // la fissure de la charnière du pli
    if (inner) c = c.map((v) => v * 0.9);
    return c.map((v) => v ** 2.2);
  };
  // D sur la grille, calculé une seule fois pour les 3 couches
  const M = R.M, P = M + 1, h = 2 / M, Dg = new Float32Array(P * P * P);
  for (let k = 0; k < P; k++) for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) Dg[i + j * P + k * P * P] = D(-1 + i * h, -1 + j * h, -1 + k * h);
  const DG = (i, j, k) => Dg[i + j * P + k * P * P];
  const cav = (x, y, z) => { let d = 9; for (const f of fos) d = Math.min(d, Math.hypot(x - f.p[0], y - f.p[1], z - f.p[2]) - f.rl * 0.8); return d; };
  return [
    { n: R.nz[0], fine: 2.4, grid: (i, j, k) => { const d = DG(i, j, k); return Math.min(d, t1 - d); }, dens: (x, y, z) => { const d = D(x, y, z); return Math.min(d, t1 - d); }, mat: () => 0, color: (x, y, z, i) => paint(0, x, y, z, i) },
    { n: R.nz[1], fine: 2.4, grid: (i, j, k) => { const d = DG(i, j, k); return Math.min(d - t1, t2 - d); }, dens: (x, y, z) => { const d = D(x, y, z); return Math.min(d - t1, t2 - d); }, mat: () => 1, color: (x, y, z, i) => paint(1, x, y, z, i) },
    { n: R.nz[2], fine: 2.2, grid: (i, j, k) => { const d = DG(i, j, k) - t2; return d < -0.1 ? d : Math.min(d, cav(-1 + i * h, -1 + j * h, -1 + k * h)); }, dens: (x, y, z) => Math.min(D(x, y, z) - t2, cav(x, y, z)), mat: coreMat, color: (x, y, z, i) => paint(coreMat(x, y, z), x, y, z, i) },
  ];
}

// ---------- modèles des trésors (petits, stylisés ; chacun luit de la couleur de sa rareté) ----------
function fossilMesh(t) {
  const g = new THREE.Group(), F = FOSSILS[t], glowC = new THREE.Color(F.g);
  const M = (o) => new THREE.MeshStandardMaterial({ roughness: 0.6, ...o });
  const add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  const lit = (c, k = 0.6) => M({ color: c, emissive: glowC, emissiveIntensity: k, roughness: 0.4 }); // la partie qui luit
  const rust = M({ color: 0x5a3a26, metalness: 0.5, roughness: 0.7 }), brass = M({ color: 0xb08a3a, metalness: 0.85, roughness: 0.35 });
  const gold = M({ color: 0xffc83a, metalness: 0.95, roughness: 0.22, emissive: 0x6a4400, emissiveIntensity: 0.5 }), black = M({ color: 0x0c0b0e });
  const gear = (R, th, teeth, m, x = 0, y = 0, z = 0) => {
    const o = add(new THREE.CylinderGeometry(R, R, th, Math.max(12, teeth * 2)), m, x, y, z); o.rotation.x = Math.PI / 2;
    for (let k = 0; k < teeth; k++) { const a = k / teeth * Math.PI * 2, tt = add(new THREE.BoxGeometry(R * 0.28, R * 0.3, th), m, x + Math.cos(a) * R * 1.08, y + Math.sin(a) * R * 1.08, z); tt.rotation.z = a; }
    return o;
  };
  if (t === 0) { // ferraille de l'Ordre : un rouage cassé, une barre tordue, un cœur vert
    gear(0.1, 0.035, 9, rust);
    add(new THREE.SphereGeometry(0.035, 10, 8), lit(0x52ff6a, 1.6));
    const bar = add(new THREE.BoxGeometry(0.22, 0.03, 0.03), rust, 0.08, -0.07, 0.02); bar.rotation.z = -0.5;
    const bar2 = add(new THREE.BoxGeometry(0.1, 0.03, 0.03), rust, 0.2, -0.16, 0.02); bar2.rotation.z = -1.3;
  } else if (t === 1) { // plaque rivetée, une fente verte
    add(new THREE.BoxGeometry(0.3, 0.2, 0.03), M({ color: 0x4d5a3a, metalness: 0.6, roughness: 0.5 }));
    for (const x of [-0.13, 0.13]) for (const y of [-0.08, 0.08]) add(new THREE.SphereGeometry(0.014, 6, 5), brass, x, y, 0.016);
    add(new THREE.BoxGeometry(0.18, 0.025, 0.012), lit(0x52ff6a, 1.8), 0, 0.02, 0.016);
    add(new THREE.BoxGeometry(0.06, 0.06, 0.012), lit(0x52ff6a, 1.2), 0.07, -0.05, 0.016);
  } else if (t === 2) { // engrenage ancien en laiton, cœur ambre
    gear(0.13, 0.04, 12, brass);
    add(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 12), lit(0xffa82a, 1.6)).rotation.x = Math.PI / 2;
    gear(0.06, 0.03, 7, brass, 0.15, 0.1, 0.03);
  } else if (t === 3) { // piston sacré : cylindre, tige chromée, bague verte
    add(new THREE.CylinderGeometry(0.06, 0.06, 0.2, 12), rust).rotation.z = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.025, 0.025, 0.2, 8), M({ color: 0xd8dce2, metalness: 1, roughness: 0.15 }), 0.18, 0, 0).rotation.z = Math.PI / 2;
    for (const x of [-0.08, 0.08]) add(new THREE.CylinderGeometry(0.068, 0.068, 0.025, 12), brass, x, 0, 0).rotation.z = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.064, 0.064, 0.03, 12), lit(0x52ff6a, 1.6)).rotation.z = Math.PI / 2;
  } else if (t === 4) { // créature figée : une bête recroquevillée, cyan pâle
    const m = lit(0xbfeff4, 0.35);
    for (let k = 0; k < 14; k++) { const a = k * 0.42, rr = 0.11 - k * 0.005; const o = add(new THREE.IcosahedronGeometry(0.045 - k * 0.0018, 0), m, Math.cos(a) * rr, Math.sin(a) * rr, 0); o.scale.z = 0.8; if (k % 2) add(new THREE.ConeGeometry(0.012, 0.05, 4), m, Math.cos(a) * (rr + 0.04), Math.sin(a) * (rr + 0.04), 0).rotation.z = a - Math.PI / 2; }
    add(new THREE.SphereGeometry(0.055, 10, 8), m, 0.11, 0.0, 0).scale.set(1.3, 0.9, 0.9);
    for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.012, 6, 5), black, 0.16, 0.015, s * 0.028);
  } else if (t === 5) { // cristal violet
    const m = M({ color: 0x9a48e8, emissive: glowC, emissiveIntensity: 0.8, roughness: 0.1, metalness: 0.2 });
    for (let k = 0; k < 6; k++) { const a = k * 1.1, o = add(new THREE.OctahedronGeometry(0.05, 0), m, Math.cos(a) * 0.035 * (k ? 1 : 0), 0, Math.sin(a) * 0.035 * (k ? 1 : 0)); o.scale.set(0.6, 2.4 - k * 0.25, 0.6); o.rotation.set(Math.cos(a) * 0.5 * (k ? 1 : 0), 0, Math.sin(a) * 0.5 * (k ? 1 : 0)); o.position.y = 0.04; }
    add(new THREE.CylinderGeometry(0.07, 0.09, 0.04, 7), M({ color: 0x1a1420 }), 0, -0.04, 0);
  } else if (t === 6) { // ampoule d'âme : du verre ambre, une petite bête dedans, un culot de laiton
    add(new THREE.SphereGeometry(0.1, 16, 12), M({ color: 0xffa020, transparent: true, opacity: 0.6, emissive: glowC, emissiveIntensity: 0.7, roughness: 0.08 })).scale.set(1, 1.25, 1);
    add(new THREE.CylinderGeometry(0.045, 0.05, 0.08, 12), brass, 0, -0.15, 0);
    for (let k = 0; k < 3; k++) add(new THREE.TorusGeometry(0.048, 0.008, 5, 12), brass, 0, -0.13 - k * 0.022, 0).rotation.x = Math.PI / 2;
    const b = M({ color: 0x2a1a0a }); add(new THREE.SphereGeometry(0.03, 8, 6), b, 0, 0.01, 0); add(new THREE.SphereGeometry(0.018, 6, 5), b, 0.035, 0.025, 0);
  } else if (t === 7) { // crâne-reliquaire : un crâne d'or avec un rouage au front
    add(new THREE.SphereGeometry(0.13, 16, 12), gold).scale.set(1.15, 1, 0.95);
    add(new THREE.BoxGeometry(0.14, 0.07, 0.15), gold, 0.08, -0.1, 0);
    for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.035, 8, 6), black, 0.11, 0.01, s * 0.05);
    for (let k = 0; k < 6; k++) add(new THREE.BoxGeometry(0.012, 0.025, 0.012), M({ color: 0xfff0c0 }), 0.15, -0.075, -0.05 + k * 0.02);
    gear(0.04, 0.02, 7, lit(0xffd040, 1.2), 0.1, 0.09, 0).rotation.y = Math.PI / 2;
  } else if (t >= TAB0) tablette(g, t - TAB0, add);
  else { // reliquaire de Lindomitus : un petit coffre d'or, toit pointu, un masque, des pierres vertes
    add(new THREE.BoxGeometry(0.24, 0.16, 0.16), gold);
    const roof = add(new THREE.ConeGeometry(0.17, 0.14, 4), gold, 0, 0.15, 0); roof.rotation.y = Math.PI / 4; roof.scale.z = 0.7;
    add(new THREE.SphereGeometry(0.045, 10, 8, Math.PI / 2, Math.PI), M({ color: 0xffe080, metalness: 1, roughness: 0.15, emissive: glowC, emissiveIntensity: 0.6 }), 0.12, 0.01, 0).scale.set(0.6, 1.3, 1);
    for (const z of [-0.06, 0.06]) add(new THREE.OctahedronGeometry(0.018, 0), lit(0x52ff6a, 1.5), 0.12, -0.05, z);
  }
  g.traverse((o) => { if (o.material?.emissive) o.userData.e0 = [o.material.emissive.getHex(), o.material.emissiveIntensity]; });
  return g;
}
// une tablette sacrée : une dalle de pierre arrondie, bordée de fer, gravée d'un signe et d'écritures qui luisent
function signe(g, k, x, y, s) {
  const L = (...p) => { g.beginPath(); p.forEach(([a, b], i) => (i ? g.lineTo(x + a * s, y + b * s) : g.moveTo(x + a * s, y + b * s))); g.stroke(); };
  const O = (a, b, r, d0 = 0, d1 = Math.PI * 2) => { g.beginPath(); g.arc(x + a * s, y + b * s, r * s, d0, d1); g.stroke(); };
  if (k === 0) { L([-1, 0.7], [-0.6, -0.4], [0.1, -0.9], [0.8, -0.2], [1, 0.7], [-1, 0.7]); L([-0.6, -0.4], [0.1, 0.1], [0.8, -0.2]); L([0.1, 0.1], [0, 0.7]); } // la pierre
  if (k === 1) for (const d of [-0.6, 0, 0.6]) { g.beginPath(); for (let i = 0; i <= 24; i++) g.lineTo(x + (i / 12 - 1) * s, y + (d + Math.sin(i / 24 * Math.PI * 4) * 0.2) * s); g.stroke(); } // l'eau
  if (k === 2) { O(0, 0, 0.35); O(0, 0, 0.7); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; L([Math.cos(a) * 0.7, Math.sin(a) * 0.7], [Math.cos(a), Math.sin(a)]); } } // le fer
  if (k === 3) { L([-0.6, 0.9], [-0.1, -0.2], [-0.1, -0.9]); L([0.6, 0.9], [0.1, -0.2], [0.1, -0.9]); O(0, -0.2, 0.95, -2.6, -0.55); } // les mains jointes
  if (k === 4) { O(0, 0.75, 1.25, -2.5, -0.64); O(0, -0.75, 1.25, 0.64, 2.5); O(0, 0, 0.32); L([0, -0.9], [0, -0.6]); L([0, 0.6], [0, 0.9]); } // l'œil
}
const TAB_TEX = [];
function tablette(g, k, add) {
  const w = 0.17, h = 0.25, sh = new THREE.Shape(); sh.moveTo(-w, -h); sh.lineTo(w, -h); sh.lineTo(w, h - w); sh.absarc(0, h - w, w, 0, Math.PI, false); sh.closePath();
  const pierre = new THREE.MeshStandardMaterial({ color: 0x4a4642, roughness: 0.85 });
  add(new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1, curveSegments: 12 }), pierre, 0, 0, -0.025);
  TAB_TEX[k] ||= canvasTex(256, 376, (c, W, H) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.strokeStyle = '#fff'; c.lineCap = 'round'; c.lineWidth = 9; signe(c, k, W / 2, 125, 62);
    const r = rnd(77 + k * 13); c.lineWidth = 5; // les écritures : des traits serrés, illisibles
    for (let y = 225; y < 350; y += 27) for (let x = 40; x < W - 40; x += 17) { const q = r(); if (q < 0.12) continue; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (q > 0.6 ? 9 : 0), y + (q > 0.3 ? 15 : 7)); if (q > 0.75) c.lineTo(x, y + 15); c.stroke(); }
  });
  const F = TABS[k], mat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: F.c, emissiveMap: TAB_TEX[k], emissiveIntensity: 1.7, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
  for (const s of [-1, 1]) { const p = add(new THREE.PlaneGeometry(0.3, 0.44), mat, 0, 0, s * 0.0385); if (s < 0) p.rotation.y = Math.PI; p.castShadow = false; } // gravée des deux côtés
}
// la lueur d'un trésor caché qui traverse la pierre (reliques surtout) : un halo additif
let haloTex = null;
function haloSprite(c, s) {
  haloTex ||= canvasTex(64, 64, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, opacity: 0.3 }));
  sp.scale.setScalar(s); sp.renderOrder = 5; return sp;
}
function gemMesh(t, s) {
  const G = GEMS[t];
  return new THREE.Mesh(new THREE.OctahedronGeometry(s, 0), new THREE.MeshStandardMaterial({ color: G.c, metalness: G.metal ? 0.9 : 0.2, roughness: G.metal ? 0.25 : 0.1, emissive: G.c, emissiveIntensity: G.metal ? 0.15 : 0.35 }));
}

// ---------- le mode (un par joueur ; l'hôte s'en sert aussi pour décider) ----------
// la peinture de la statue : le corps en pierre, la tête (et le col) en or, les yeux bleus qui brillent.
// La texture du modèle ne sert plus que pour les reliefs (sa luminosité) ; hauteur du modèle = 0..1.
const IDOL_NECK = 0.742;
const IDOL_U = { uFlare: { value: 0 } };
function idolMat(src) {
  const roche = packPret('dark_rock_02');
  const m = new THREE.MeshStandardMaterial({ map: src.map, normalMap: src.normalMap, roughness: 1, metalness: 1, envMap: refletsPrets(), envMapIntensity: 0.9 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, IDOL_U, { uBruit: { value: bruit() }, uRoche: { value: roche?.map ?? null } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vIY; varying vec3 vIP, vIN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvIY = position.y; vIP = position; vIN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vIY; varying vec3 vIP, vIN;\nuniform float uFlare; uniform sampler2D uBruit, uRoche;\nfloat iGold, iEye, crasse, grainO, hautI;' + DETAIL_GLSL)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 tx = diffuseColor.rgb; float lum = dot(tx, vec3(0.299, 0.587, 0.114));
        iGold = smoothstep(${IDOL_NECK.toFixed(3)}, ${(IDOL_NECK + 0.012).toFixed(3)}, vIY);
        iEye = (tx.b > tx.r * 1.6 + 0.04 && tx.b > 0.28 && tx.g > 0.12 && vIY > 0.8) ? 1.0 : 0.0;
        vec3 stone = vec3(0.2, 0.19, 0.175) * (0.35 + 1.3 * sqrt(lum));
        // or ancien : poli sur les reliefs, crasse brune dans les creux
        vec2 ui = uvDirect(vIP, vIN);
        grainO = texture2D(uBruit, ui * 3.0).g;
        crasse = clamp((1.0 - smoothstep(0.02, 0.3, lum)) * 0.8 + smoothstep(0.52, 0.72, texture2D(uBruit, ui * 1.7 + 0.3).g) * 0.5, 0.0, 1.0);
        vec3 gold = mix(vec3(0.72, 0.42, 0.09) * 1.15, vec3(0.13, 0.07, 0.03), crasse * 0.7);
        hautI = 0.0;
        ${roche ? 'vec3 tr = texture2D(uRoche, ui * 7.0).rgb; float gr = clamp(dot(tr, vec3(0.33)) / 0.05, 0.0, 2.4); stone *= 0.4 + 0.6 * gr; hautI = gr * 0.02 * (1.0 - iGold);' : ''}
        diffuseColor.rgb = mix(mix(stone, gold, iGold), vec3(0.05, 0.3, 1.0), iEye);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.78, clamp(0.31 + (grainO - 0.5) * 0.14 + crasse * 0.25, 0.22, 0.7), iGold);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = bosseler(normal, -vViewPosition, hautI);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(0.0, 0.9 - crasse * 0.3, iGold) * (1.0 - iEye);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += iEye * vec3(0.02, 0.25, 1.4) * (1.6 + uFlare * 14.0) + iGold * uFlare * vec3(0.12, 0.07, 0.01);');
  };
  return m;
}

export class FossilMode {
  constructor(game) {
    this.g = game; this.scene = game.scene;
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.field = null; this.R = null; this.rk = -1;
    this.applied = new Set(); this.log = [];
    this.fState = []; this.pp = new Set();
    this.chunks = []; this.swing = { ax: 0, az: 0, vx: 0, vz: 0, sp: 0, vs: 0, sq: 0, vq: 0 };
    this.stop = 0; this.kick = 0; this.fovKick = 0; this.flashK = 0; this.combo = 0; this.comboT = 0;
    this.ham = { st: 'rest', t: 0, chg: 0, pw: 0, tool: 'h', cd: 0 };
    this.phase = ''; this.phT = 0; this.dropY = 0; this.fall = null;
    this.uid = 0; this.money = 0;
    this.buildDecor();
    this.buildRock();
    this.buildChunks();
    this.buildHammer();
    this.buildTools();
    this.makeHud();
    A.playMusic();
    this.loadIdol();
  }
  // la statue de Lindomitus (modèle 3D de Thomas) : si le fichier est là, elle remplace l'idole dessinée à la main
  loadIdol() {
    new GLTFLoader().load('assets/models/idole.glb', (gl) => {
      if (!this.root.parent) return;
      const m = gl.scene; m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.material = idolMat(o.material); } });
      m.scale.setScalar(20.5); m.position.set(CATH.IDOL_X, 1.5, 0); m.rotation.y = Math.PI / 2;
      this.root.add(m); this.idolModel = m;
      // deux halos bleus sur les yeux : faibles au repos, éclatants quand une offrande est acceptée
      const et = canvasTex(64, 64, (c, w, h) => { const gr = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.2, '#9fd0ff'); gr.addColorStop(0.5, '#2a70ff55'); gr.addColorStop(1, '#0040ff00'); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
      this.eyeS = [-1, 1].map((sx) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: et, color: 0x6aaaff, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending })); sp.position.set(sx * 0.028, 0.865, 0.108); sp.scale.setScalar(0.03); m.add(sp); return sp; });
      this.eyeL = new THREE.PointLight(0x3a8cff, 0, 9, 1.5); this.eyeL.position.set(CATH.IDOL_X + 3.2, 19.3, 0); this.root.add(this.eyeL);
      const old = this.g.arena?.cath?.idol; if (old) old.visible = false;
    }, undefined, () => {});
  }

  dispose() {
    A.stopMusic();
    this.scene.remove(this.root);
    this.g.camera.remove(this.hammer); this.g.camera.remove(this.lance); this.g.camera.remove(this.bucketM); if (this.scanM) this.g.camera.remove(this.scanM);
    A.charge(0);
    for (const id of ['fohud', 'fo-cross', 'fo-card', 'fo-tools']) document.getElementById(id)?.remove();
    document.getElementById('cross')?.classList.remove('hidden');
    for (const [, d] of this.g.dummies) { d.d.outil?.removeFromParent(); d.d.outil = null; d.d.outilK = -1; }
  }

  // ---------- décor ----------
  buildDecor() {
    const R = this.root, M = (o) => new THREE.MeshStandardMaterial({ roughness: 0.6, ...o });
    const steel = M({ color: 0x3a3f48, metalness: 0.7, roughness: 0.35 }), yellow = M({ color: 0xffc21a, roughness: 0.45 });
    // (le rail, le chariot de la grue et la grille au sol sont dans le décor de la cathédrale)
    void yellow;
    // projecteur sur le rocher
    const sp = (this.spotRock = new THREE.SpotLight(0xffe2b4, 120, 26, 0.45, 0.55, 1.3));
    sp.position.set(ROCK.x + 4, 10.5, ROCK.z + 5); sp.target.position.set(ROCK.x, ROCK.cy, ROCK.z); R.add(sp, sp.target);
    const rim = (this.rimRock = new THREE.PointLight(0x8fc0ff, 18, 10, 1.4)); rim.position.set(ROCK.x - 2.8, 2.6, ROCK.z - 2.5); R.add(rim);
    // comptoir d'expertise + vitrine du musée derrière
    const C = COUNTER, wood = M({ color: 0x2e2a35, roughness: 0.85 }), blue = M({ color: 0xb08a3a, metalness: 0.8, roughness: 0.35 }); // autel de pierre, plateau de laiton
    void wood; void blue; // (le comptoir « expertise · vente » est retiré : on vend au chariot et à la statue)
    // vitrine (3 étagères × 8 places) : les fossiles offerts y sont exposés (contre le mur sud, à l'ancienne place du chariot)
    const V = this.vitrine = new THREE.Group(); V.position.set(RELIQ.x, 0, RELIQ.z); R.add(V);
    const frame = M({ color: 0x2a2f38, metalness: 0.4 });
    const back = new THREE.Mesh(new THREE.BoxGeometry(8.4, 3.4, 0.2), M({ color: 0x1a1520 })); back.position.set(0, 1.7, -0.45); V.add(back);
    for (const x of [-4.2, 4.2]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.4, 0.9), frame); p.position.set(x, 1.7, 0); V.add(p); }
    for (let k = 0; k < 4; k++) {
      const sh = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.06, 0.9), frame); sh.position.set(0, 0.25 + k * 1.0, 0); V.add(sh);
      if (k > 0) { const st = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.03, 0.05), new THREE.MeshBasicMaterial({ color: 0xfff4d8 })); st.position.set(0, 0.2 + k * 1.0, 0.38); V.add(st); }
    }
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(8.3, 3.3), new THREE.MeshStandardMaterial({ color: 0xcfefff, transparent: true, opacity: 0.12, roughness: 0, metalness: 0.3, depthWrite: false })); glass.position.set(0, 1.7, 0.46); V.add(glass);
    const vl = new THREE.PointLight(0xfff0d0, 8, 7, 1.5); vl.position.set(0, 2.6, 1); V.add(vl);
    const vs = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.45), new THREE.MeshBasicMaterial({ map: canvasTex(1024, 115, (g, w, h) => { g.fillStyle = '#231e1c'; g.fillRect(0, 0, w, h); g.fillStyle = '#e3b544'; g.font = '700 70px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('RELIQUAIRE', w / 2, h / 2 + 3); }) }));
    vs.position.set(0, 3.65, -0.3); V.add(vs);
    this.shelf = new THREE.Group(); V.add(this.shelf); this.shelfN = 0;
    // boutique : 4 socles, un par famille d'améliorations ; on vise une ligne du panneau, E achète
    this.shopSigns = [];
    SHOP.forEach((s, k) => {
      const col = new THREE.Color(FAM[k].c);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 1.0, 8), M({ color: 0x3d3847, roughness: 0.85 })); base.position.set(s.x, 0.5, s.z); base.castShadow = true; R.add(base);
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 0.14, 24), M({ color: col, emissive: col, emissiveIntensity: 0.35 })); btn.position.set(s.x, 1.07, s.z); R.add(btn);
      const c = document.createElement('canvas'); c.width = 768; c.height = 640;
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const pn = new THREE.Mesh(new THREE.PlaneGeometry(PAN.w, PAN.h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); pn.position.set(s.x, PAN.y, s.z + 0.05); pn.rotation.y = Math.PI; R.add(pn);
      for (const sx of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.2, 0.08), steel); post.position.set(s.x + sx * (PAN.w / 2 - 0.1), 1.6, s.z + 0.1); R.add(post); }
      this.shopSigns.push({ c, tex, btn, key: '' });
    });
    // console d'appel : un bouton par taille de rocher (cadenassé tant que sa tablette n'est pas posée, voir drawCall)
    this.callBtns = []; this.callSigns = [];
    CALL.forEach((c, k) => {
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.0, 0.8), M({ color: 0x2e2a35, roughness: 0.85 })); base.position.set(c.x, 0.5, c.z); base.castShadow = true; R.add(base);
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.18 + k * 0.04, 0.2 + k * 0.04, 0.12, 20), M({ color: k >= 3 ? [0xb46cff, 0xfff0b0][k - 3] : 0xd8a72a, emissive: k >= 3 ? [0x401060, 0x806010][k - 3] : 0x403010, metalness: 0.6, roughness: 0.35 })); btn.position.set(c.x, 1.06, c.z); R.add(btn);
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 216;
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; this.callSigns.push({ c: cv, tex, key: '' });
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.55), new THREE.MeshBasicMaterial({ map: tex }));
      sg.position.set(c.x - 0.05, 1.75, c.z); sg.rotation.y = -Math.PI / 2; R.add(sg);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.7, 0.06), M({ color: 0x3a3f48 })); post.position.set(c.x + 0.05, 1.3, c.z); R.add(post);
      this.callBtns.push(btn);
    });
    { // une lanterne et un panneau au-dessus des boutons d'achat
      const big = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.8), new THREE.MeshBasicMaterial({ map: canvasTex(1024, 195, (g, w, h) => { g.fillStyle = '#231e1c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#8a6a2a'; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16); g.fillStyle = '#e3b544'; g.font = '700 74px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('COMMANDER UN ROCHER', w / 2, h / 2 + 4); }) }));
      big.position.set(CALL[0].x + 0.3, 3.1, (CALL[0].z + CALL[4].z) / 2); big.rotation.y = -Math.PI / 2; R.add(big);
      const lt = new THREE.PointLight(0xffa050, 14, 9, 1.6); lt.position.set(CALL[0].x - 1.2, 3.2, (CALL[0].z + CALL[4].z) / 2); R.add(lt);
    }
    // collisions (comptoir, vitrine, socles, rocher)
    this.colliders = [
      { x: RELIQ.x, y: 1.7, z: RELIQ.z, hx: 4.3, hy: 1.7, hz: 0.5, level: true },
      ...SHOP.map((s) => ({ x: s.x, y: 0.5, z: s.z, hx: 0.5, hy: 0.5, hz: 0.5, level: true })),
      ...CALL.map((s) => ({ x: s.x, y: 0.5, z: s.z, hx: 0.42, hy: 0.5, hz: 0.42, level: true })),
      { x: ROCK.x, y: ROCK.cy, z: ROCK.z, hx: 0.78, hy: 1.0, hz: 0.78, level: true, foRock: true },
      { x: CRANK.x, y: 0.6, z: CRANK.z, hx: 0.2, hy: 0.6, hz: 0.2 },
      { x: CART.x, y: 0.6, z: CART.z, hx: 0.78, hy: 0.6, hz: 1, level: true, foCart: true },
      ...STELES.map((s) => ({ x: s.x, y: s.y + 0.5, z: s.z, hx: 0.5, hy: 0.5, hz: 0.7, level: true })),
    ];
    this.buildAutel();
    this.buildCart();
  }
  // le chariot à débris, ses rails, l'encoche noire dans le mur sud et la manivelle
  buildCart() {
    const R = this.root, M = (o) => new THREE.MeshStandardMaterial({ roughness: 0.6, ...o });
    const iron = rouiller(M({ color: 0x3a3a40, metalness: 0.75, roughness: 0.45 })), rust = rouiller(M({ color: 0x5a3220, metalness: 0.5, roughness: 0.7 })), brass = M({ color: 0xb08a3a, metalness: 0.8, roughness: 0.35 }), wood = M({ color: 0x3a2616, roughness: 0.85 });
    const W = -20, L = CART.z - W + 1.4;
    for (const sx of [-0.55, 0.55]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, L), iron); r.position.set(CART.x + sx, 0.04, (CART.z + W) / 2 + 1.2); r.receiveShadow = true; R.add(r); }
    for (let z = CART.z + 1.7; z > W; z -= 0.7) { const t = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.05, 0.22), wood); t.position.set(CART.x, 0.02, z); R.add(t); }
    // l'encoche : un trou noir voûté dans le mur, avec un encadrement de laiton
    const nw = 2.4, nh = 2.6, sh = new THREE.Shape(); sh.moveTo(-nw / 2, 0); sh.lineTo(nw / 2, 0); sh.lineTo(nw / 2, nh - nw / 2); sh.absarc(0, nh - nw / 2, nw / 2, 0, Math.PI, false); sh.closePath();
    const hole = new THREE.Mesh(new THREE.ShapeGeometry(sh, 16), new THREE.MeshBasicMaterial({ color: 0x000000 })); hole.position.set(CART.x, 0, W + 0.32); R.add(hole);
    const fr = new THREE.Mesh(new THREE.TubeGeometry((() => { const c = new THREE.CurvePath(); c.add(new THREE.LineCurve3(new THREE.Vector3(-nw / 2 - 0.1, 0, 0), new THREE.Vector3(-nw / 2 - 0.1, nh - nw / 2, 0))); c.add(new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, k) => { const a = Math.PI - (k / 12) * Math.PI; return new THREE.Vector3(Math.cos(a) * (nw / 2 + 0.1), nh - nw / 2 + Math.sin(a) * (nw / 2 + 0.1), 0); }))); c.add(new THREE.LineCurve3(new THREE.Vector3(nw / 2 + 0.1, nh - nw / 2, 0), new THREE.Vector3(nw / 2 + 0.1, 0, 0))); return c; })(), 60, 0.09, 6), brass);
    fr.position.set(CART.x, 0, W + 0.34); R.add(fr);
    const lamp = new THREE.PointLight(0xffa040, 10, 7, 1.6); lamp.position.set(CART.x, 3.2, W + 1.2); R.add(lamp);
    const cl = new THREE.PointLight(0xffc070, 22, 8, 1.5); cl.position.set(CART.x + 0.6, 3.2, CART.z + 3); R.add(cl);
    // la grande enseigne : c'est ICI qu'on vend les débris
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), new THREE.MeshBasicMaterial({ toneMapped: false, map: canvasTex(1024, 256, (g, w, h) => { g.fillStyle = '#1c1410'; g.fillRect(0, 0, w, h); g.strokeStyle = '#ffc21a'; g.lineWidth = 14; g.strokeRect(10, 10, w - 20, h - 20); g.fillStyle = '#ffd34a'; g.font = '900 96px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('VENTE · CHARIOT', w / 2, h / 2 - 22); g.font = '700 46px Arial'; g.fillStyle = '#f0e0c0'; g.fillText('verse tes débris à la pelle (outil 4)', w / 2, h / 2 + 62); }) }));
    sg.position.set(CART.x, 3.3, CART.z - 0.2); R.add(sg);
    for (const sx of [-1.75, 1.75]) { const pst = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.3, 0.1), iron); pst.position.set(CART.x + sx, 1.65, CART.z - 0.25); R.add(pst); }
    this.cartArrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 4), new THREE.MeshBasicMaterial({ color: 0xffd34a, toneMapped: false })); this.cartArrow.rotation.x = Math.PI; this.cartArrow.position.set(CART.x, 2.35, CART.z); R.add(this.cartArrow);
    this.pipe = new THREE.Group(); this.pipe.visible = false; R.add(this.pipe); // la goulotte : un tuyau qui descend le long du mur et crache les débris dans le chariot
    { const c = new THREE.CatmullRomCurve3([[2.6, 9, -19], [2.6, 5.4, -18.6], [2.5, 4.4, -14], [2.3, 3.3, -11.2], [1.5, 2.8, -10.9], [0.8, 2.4, -10.9]].map(([x, y, z]) => new THREE.Vector3(CART.x + x, y, z)));
      const t = new THREE.Mesh(new THREE.TubeGeometry(c, 40, 0.2, 10), iron); t.castShadow = true; this.pipe.add(t);
      for (const u of [0.25, 0.5, 0.75, 1]) { const p = c.getPointAt(u), o = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 16), brass); o.position.copy(p); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), c.getTangentAt(u)); this.pipe.add(o); } }
    // le chariot
    const cg = (this.cartG = new THREE.Group()); cg.position.set(CART.x, 0, CART.z); R.add(cg);
    this.cartMats = { iron, rust, brass }; this.cartLv = -1; this.drawCart(0);
    // la manivelle
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.1, 0.3), iron); post.position.set(CRANK.x, 0.55, CRANK.z); R.add(post);
    const wh = (this.crankW = new THREE.Group()); wh.position.set(CRANK.x - 0.2, 1.0, CRANK.z); R.add(wh);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.035, 8, 24), brass); rim.rotation.y = Math.PI / 2; wh.add(rim);
    for (let k = 0; k < 4; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.74, 0.03), brass); sp.rotation.x = k * Math.PI / 4; wh.add(sp); }
    const hdl = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 8), wood); hdl.rotation.z = Math.PI / 2; hdl.position.set(-0.11, 0.38, 0); wh.add(hdl);
    this.cartZ = CART.z;
  }
  // le chariot grandit à chaque niveau : plus large, plus haut, plus long, puis des ferrures de laiton
  drawCart(lv) {
    if (this.cartLv === lv) return; this.cartLv = lv;
    const cg = this.cartG, { iron, rust, brass } = this.cartMats;
    for (const o of [...cg.children]) { cg.remove(o); o.geometry.dispose(); }
    const W = 1.5 + lv * 0.17, H = 0.75 + lv * 0.17, D = 1.9 + lv * 0.42, y0 = 0.45, r = 0.2 + lv * 0.012;
    const bx = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; b.receiveShadow = true; cg.add(b); return b; };
    bx(W, 0.08, D, rust, 0, y0, 0);
    for (const sx of [-1, 1]) bx(0.08, H, D, rust, sx * (W / 2 - 0.04), y0 + H / 2, 0);
    for (const sz of [-1, 1]) bx(W, H, 0.08, rust, 0, y0 + H / 2, sz * (D / 2 - 0.04));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(0.1, 0.1, 0.1, brass, sx * (W / 2 - 0.03), y0 + H, sz * (D / 2 - 0.03));
    for (let k = 0; k < lv; k++) { const z = lv === 1 ? 0 : (k / (lv - 1) - 0.5) * (D - 0.6); for (const sx of [-1, 1]) bx(0.05, H + 0.06, 0.12, lv > 2 ? brass : iron, sx * (W / 2 + 0.02), y0 + H / 2, z); } // une ferrure par niveau
    if (lv > 1) { for (const sx of [-1, 1]) bx(0.12, 0.08, D + 0.06, lv > 3 ? brass : iron, sx * (W / 2 - 0.04), y0 + H + 0.02, 0); for (const sz of [-1, 1]) bx(W + 0.06, 0.08, 0.12, lv > 3 ? brass : iron, 0, y0 + H + 0.02, sz * (D / 2 - 0.04)); }
    const nz = lv > 1 ? 3 : 2;
    for (const sx of [-0.55, 0.55]) for (let k = 0; k < nz; k++) { const w = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.08, 14), iron); w.rotation.z = Math.PI / 2; w.position.set(sx, r + 0.02, (k / (nz - 1) - 0.5) * (D - 0.7)); cg.add(w); }
    this.cartFill = new THREE.Mesh(new THREE.BoxGeometry(W - 0.18, 1, D - 0.16, 6, 1, 6), new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.95, flatShading: true }));
    { const p = this.cartFill.geometry.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, 0.5 + Math.random() * 0.25); this.cartFill.geometry.computeVertexNormals(); }
    this.cartH = H; cg.add(this.cartFill);
    const col = this.colliders.find((c) => c.foCart); col.hx = W / 2; col.hz = D / 2; col.hy = (y0 + H) / 2;
  }
  // ---------- l'autel des 5 tablettes ----------
  buildAutel() {
    const pierre = new THREE.MeshStandardMaterial({ color: 0x3b3733, roughness: 0.9 });
    this.steles = STELES.map((s, k) => {
      const g = new THREE.Group(); g.position.set(s.x, s.y, s.z); g.rotation.y = Math.PI / 2; this.root.add(g);
      const bx = (w, h, d, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), pierre); b.position.set(x, y, z); b.castShadow = true; b.receiveShadow = true; g.add(b); };
      bx(1.4, 0.22, 1, 0, 0.11, 0); bx(1.15, 0.6, 0.76, 0, 0.5, 0); bx(1.35, 0.16, 0.95, 0, 0.88, 0);
      const num = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.42), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, color: 0x3a3630, map: canvasTex(256, 120, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = '700 92px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ROMAIN[k], w / 2, h / 2 + 4); }) })); num.position.set(0, 0.5, 0.385); g.add(num);
      const tab = fossilMesh(TAB0 + k); tab.scale.setScalar(3.4); tab.position.set(0, 0.96 + 0.25 * 3.4, 0); tab.rotation.x = -0.06; tab.visible = false; g.add(tab);
      const halo = haloSprite(TABS[k].c, 3.4); halo.material.depthTest = true; halo.position.set(0, 1.8, 0.1); halo.visible = false; g.add(halo);
      return { num, tab, halo };
    });
  }
  autelVisuals(fo) {
    const q = fo.q || { k: 0 }, t = this.g.t, cer = (fo.cer || 0) / CEREMONIE;
    this.steles.forEach((s, k) => {
      const pose = k < q.k, cur = k === q.k, c = TABS[k].c;
      s.tab.visible = pose; s.halo.visible = pose || (cur && !!q.r);
      s.halo.material.opacity = (pose ? 0.2 + cer * 0.5 : 0.18) * (0.75 + 0.25 * Math.sin(t * 2 + k));
      s.tab.position.y = 0.96 + 0.25 * 3.4 + cer * (0.6 + 0.1 * Math.sin(t * 5 + k)); // pendant la grande prière, elles s'élèvent
      s.num.material.color.setHex(pose ? c : 0x4a4438); if (cur) s.num.material.color.setHex(c).multiplyScalar(q.r ? 0.6 + 0.4 * Math.sin(t * 4) : 0.35);
    });
  }
  cartVisuals(dt, fo) {
    if (!this.cartG) return;
    if (!fo.ck) this.drawCart(lvl(fo, 'chariot'));
    this.pipe.visible = lvl(fo, 'goulotte') > 0;
    const t = fo.ck ? (fo.ckt || 0) : 0;
    this.ckt = fo.ck ? (Math.abs((this.ckt || 0) - t) > 0.4 ? t : (this.ckt || 0) + dt) : 0;
    const e = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }, k = this.ckt;
    const z = !fo.ck ? CART.z : k < 3 ? CART.z + (CART.out - CART.z) * e(k / 3) : CART.out + (CART.z - CART.out) * e((k - 3.4) / 3);
    this.cartG.position.z = z;
    const fill = fo.ck && k > 3 ? 0 : Math.min(1, (fo.cart || 0) / cartCap(fo)), hf = fill * this.cartH * 0.95; this.cartFill.visible = fill > 0.01; this.cartFill.scale.y = Math.max(0.02, hf); this.cartFill.position.y = 0.49 + hf / 2;
    { const c = this.colliders.find((o) => o.foCart); c.z = z; c.y = fo.ck ? -50 : c.hy; } // en route, il ne bloque personne
    if (fo.ck && k < 3) this.crankW.rotation.x -= dt * 6;
    if (this.cartArrow) { this.cartArrow.position.y = 2.35 + Math.sin(this.g.t * 3) * 0.12 + this.cartLv * 0.06; this.cartArrow.rotation.y += dt * 2; this.cartArrow.visible = !fo.ck; }
    if (fo.ck && !this.ckSnd) { this.ckSnd = 1; A.crank(new THREE.Vector3(CRANK.x, 1, CRANK.z)); }
    if (!fo.ck) this.ckSnd = 0;
    // l'offrande acceptée : les yeux de la statue s'allument
    this.flare = Math.max(0, (this.flare || 0) - dt);
    const f = Math.min(1, this.flare / 1.2) * (0.85 + 0.15 * Math.sin(this.g.t * 18));
    const G = this.g.arena?.cath?.gain ?? 1; if (this.spotRock) this.spotRock.intensity = 120 * G; if (this.rimRock) this.rimRock.intensity = 18 * G;
    IDOL_U.uFlare.value = f; if (this.eyeL) this.eyeL.intensity = f * 30;
    for (const sp of this.eyeS || []) { sp.material.opacity = 0.3 + f * 0.7; sp.scale.setScalar(0.03 + f * 0.09); }
  }
  addColliders(arena) { for (const c of this.colliders) arena.colliders.push(c); }

  // ---------- pince + rocher ----------
  buildRock() {
    const M = (o) => new THREE.MeshStandardMaterial({ roughness: 0.5, ...o });
    const steel = rouiller(M({ color: 0x3a3532, metalness: 0.6, roughness: 0.55 })), yellow = rouiller(M({ color: 0x47281a, metalness: 0.4, roughness: 0.75 })), dark = rouiller(M({ color: 0x1c1a18, metalness: 0.5 })); // pince brute et rouillée (DA Lindomitus)
    const chrome = M({ color: 0xc8ccd2, metalness: 1, roughness: 0.18 });
    this.base = new THREE.Group(); this.base.position.set(ROCK.x, ROCK.cy + CLAW_UP, ROCK.z); this.root.add(this.base);
    this.pivot = new THREE.Group(); this.base.add(this.pivot);
    // câble jusqu'au plafond
    this.cable = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 8).translate(0, 0.5, 0), dark); this.base.add(this.cable);
    // corps de la pince (vérin jaune)
    const claw = (this.claw = new THREE.Group()); this.pivot.add(claw);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.42, 20), yellow); body.position.y = 0.12; body.castShadow = true; claw.add(body);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.3, 0.25, 16), steel); cap.position.y = 0.45; claw.add(cap);
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 8, 16), steel); hook.position.y = 0.62; claw.add(hook);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.08, 20), dark); band.position.y = -0.05; claw.add(band);
    // 4 doigts articulés
    this.fingers = [];
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4;
      const yawG = new THREE.Group(); yawG.rotation.y = a; claw.add(yawG);
      const hinge = new THREE.Group(); hinge.position.set(0, -0.05, 0.34); yawG.add(hinge);
      const up = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.42), steel); up.position.set(0, -0.08, 0.17); up.rotation.x = 0.45; up.castShadow = true; hinge.add(up);
      const knuckle = new THREE.Group(); knuckle.position.set(0, -0.2, 0.36); hinge.add(knuckle);
      const kj = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), yellow); knuckle.add(kj);
      const pis = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.42, 8), chrome); pis.position.set(0, 0.02, 0.2); pis.rotation.x = Math.PI / 2 + 0.45; hinge.add(pis); // vérin hydraulique
      const pisB = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.2, 8), dark); pisB.position.set(0, 0.06, 0.06); pisB.rotation.x = Math.PI / 2 + 0.45; hinge.add(pisB);
      const lo = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.55, 0.08), steel); lo.position.set(0, -0.26, -0.06); lo.rotation.x = 0.35; lo.castShadow = true; knuckle.add(lo);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 6), dark); tip.position.set(0, -0.56, -0.2); tip.rotation.x = Math.PI + 0.9; knuckle.add(tip);
      this.fingers.push(hinge);
    }
    // le rocher lui-même
    this.rock = new THREE.Group(); this.rock.position.y = -CLAW_UP; this.pivot.add(this.rock); this.cy = ROCK.cy; this.clawUp = CLAW_UP;
    this.loc = new THREE.Group(); this.rock.add(this.loc);
    // une texture qui dit, pour chaque morceau : décalage (tremblement), taille (0 = parti), dégâts (fissures)
    this.fdata = new Float32Array(TEXW * TEXH * 4);
    this.ftex = new THREE.DataTexture(this.fdata, TEXW, TEXH, THREE.RGBAFormat, THREE.FloatType);
    this.ftex.minFilter = this.ftex.magFilter = THREE.NearestFilter;
    const fm = fractureMaterial(this.ftex); this.rockMat = fm.mat; this.rockDepth = fm.depth;
    this.debrisMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }); this.debrisMat.onBeforeCompile = glowInject;
    this.debris = [];
    this.inner = new THREE.Group(); this.loc.add(this.inner);
    this.jellyMat = this.buildJellyMat();
  }

  // ---------- la gelée de conservation autour du rocher ----------
  buildJellyMat() {
    const U = this.jellyU = { uT: { value: 0 }, uWob: { value: 0.3 }, uN: { value: 0 }, uBruit: { value: bruit() }, uH: { value: Array.from({ length: 96 }, () => new THREE.Vector4(9, 9, 9, 0)) } };
    const m = new THREE.MeshStandardMaterial({ color: 0x3f8a12, emissive: 0x1c4a06, emissiveIntensity: 0.35, roughness: 0.22, metalness: 0, transparent: true, opacity: 0.3, depthWrite: false });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT; uniform float uWob; varying vec3 vJp; attribute float aVis; attribute float aGout; varying float vVis; varying float vGout;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vJp = position; vVis = aVis; vGout = aGout;
float jw = sin(uT * 2.3 + position.x * 9.0 + position.y * 7.0) * 0.5 + sin(uT * 3.4 + position.z * 8.0 - position.y * 5.0) * 0.5;
transformed += normal * jw * (0.006 + 0.03 * uWob);`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform int uN; uniform float uT; uniform sampler2D uBruit; uniform vec4 uH[96]; varying vec3 vJp; varying float vVis; varying float vGout;' + DETAIL_GLSL)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
if (vVis < 0.5) discard;
float jr = 9.0;
for (int i = 0; i < 96; i++) { if (i >= uN) break; float d = distance(vJp, uH[i].xyz) - uH[i].w; jr = min(jr, d); }
if (jr < 0.0) discard;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
float jf = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0);
// de grosses coulées presque opaques qui descendent, et entre elles un voile fin où l'on voit la pierre
float ja = atan(vJp.z, vJp.x), jh = vJp.y;
vec2 jq = vec2(ja * 1.91 + 0.03 * sin(jh * 7.0), jh * 0.13 + uT * 0.012);
vec3 j1 = texture2D(uBruit, jq).rgb, j2 = texture2D(uBruit, vJp.xz * 0.7 + uT * 0.006).rgb;
float jm = mix(j1.r, j2.r + 0.03, smoothstep(0.3, 0.85, abs(jh) * 1.6)) + 0.22 * smoothstep(0.1, 0.9, vGout), langue = 0.5 + 0.05 * smoothstep(0.35, -0.5, jh), coul = smoothstep(langue - 0.008, langue + 0.012, jm), jb = coul * (1.0 - smoothstep(langue + 0.012, langue + 0.05, jm));
vec3 vert = vec3(0.24, 0.74, 0.03);
totalEmissiveRadiance += vert * (coul * (0.03 + 0.2 * j1.b * j1.b + 0.1 * jb) + jf * 0.16 + (1.0 - smoothstep(0.0, 0.03, jr)) * 0.9);
diffuseColor.rgb *= mix(0.35, 0.27, coul);
diffuseColor.a = mix(min(0.4, diffuseColor.a * 0.5 + jf * 0.3), 0.95, coul);
normal = bosseler(normal, -vViewPosition, smoothstep(langue - 0.01, langue + 0.07, jm) * 0.1);`);
    };
    return m;
  }
  // l'enveloppe : on part du centre dans toutes les directions jusqu'à la surface, puis on gonfle un peu (épais, irrégulier)
  buildJelly(R) {
    if (this.jelly) { this.loc.remove(this.jelly); this.jelly.geometry.dispose(); }
    const ico = new THREE.IcosahedronGeometry(1, 5); ico.deleteAttribute('uv'); ico.deleteAttribute('normal');
    this.jellyTh = 0;
    const geo = mergeVertices(ico), p = geo.attributes.position, D = R.D, v = new THREE.Vector3();
    const jb = this.jBase = new Float32Array(p.count * 6); // pour chaque point : la surface de la pierre dessous + sa normale
    const e = 0.01, grad = (x, y, z) => new THREE.Vector3(D(x + e, y, z) - D(x - e, y, z), D(x, y + e, z) - D(x, y - e, z), D(x, y, z + e) - D(x, y, z - e)).normalize().negate();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      let a = 0, b = 1.8;
      for (let t = 0.05; t < 1.8; t += 0.04) if (D(v.x * t, v.y * t, v.z * t) < 0) { b = t; a = t - 0.04; break; }
      for (let k = 0; k < 10; k++) { const m = (a + b) / 2; if (D(v.x * m, v.y * m, v.z * m) > 0) a = m; else b = m; }
      const s = v.clone().multiplyScalar(a), n = grad(s.x, s.y, s.z);
      jb.set([s.x, s.y, s.z, n.x, n.y, n.z], i * 6);
      const th = ((0.07 + 0.05 * vnoise(s.x * 4, s.y * 4, s.z * 4, R.ns + 40)) * 4.25 * 0.35 + 0.05) / R.S; this.jellyTh = Math.max(this.jellyTh || 0, th * 1.3); // ~20 à 35 cm d'épaisseur
      s.addScaledVector(n, th - Math.max(0, n.y) * th * 0.35); // un peu moins dessus : elle coule vers le bas
      if (n.y < -0.4) s.y -= (vnoise(s.x * 7, 0, s.z * 7, R.ns + 41) > 0.68 ? 0.05 : 0) * (-n.y); // des gouttes pendent dessous
      p.setXYZ(i, s.x, s.y, s.z);
    }
    geo.computeVertexNormals();
    geo.setAttribute('aVis', new THREE.BufferAttribute(new Float32Array(p.count).fill(1), 1));
    this.jGone = false; this.jDirty = true; this.jVisT = 0; this.jFull = 0;
    this.gouttes(geo, jb, R);
    this.jelly = new THREE.Mesh(geo, this.jellyMat); this.jelly.renderOrder = 2; this.jelly.frustumCulled = false;
    this.loc.add(this.jelly);
    this.jellyU.uN.value = 0; this.jellyU.uWob.value = 0.3; this.jhKey = -1;
  }
  // les longs filets qui pendent sous le rocher, et les gouttes qui s'en détachent
  gouttes(geo, jb, R) {
    const p = geo.attributes.position;
    if (!this.filets) {
      const mat = slimeMat(SLIME, { gonfle: 0 }), N = 18;
      this.filets = { pts: [], long: new THREE.InstancedMesh(new THREE.LatheGeometry([[0.001, -1], [0.022, -0.98], [0.026, -0.6], [0.045, -0.3], [0.07, -0.1], [0.1, 0], [0.001, 0.06]].map(([x, y]) => new THREE.Vector2(x, y)), 10), mat, N), rond: new THREE.InstancedMesh(new THREE.LatheGeometry([[0.001, -1], [0.6, -0.8], [0.95, -0.2], [0.8, 0.35], [0.4, 1.1], [0.12, 2], [0.001, 2.4]].map(([x, y]) => new THREE.Vector2(x, y)), 10), mat, N) };
      for (const m of [this.filets.long, this.filets.rond]) { m.frustumCulled = false; this.loc.add(m); }
    }
    const r = rnd(R.ns * 31 + 7), pts = (this.filets.pts = []), ordre = [];
    for (let i = 0; i < p.count; i++) if (jb[i * 6 + 4] < -0.6) ordre.push([r(), i]);
    ordre.sort((a, b) => a[0] - b[0]);
    const bosse = new Float32Array(p.count); // la gelée est épaisse autour du départ de chaque filet
    for (const [, i] of ordre) {
      if (pts.length >= 18) break;
      const q = new THREE.Vector3().fromBufferAttribute(p, i); if (pts.some((o) => o.q.distanceTo(q) < 0.55 / R.S)) continue;
      pts.push({ i, q, l: 0.4 + r() * r() * 0.9, g: 0.7 + r() * 0.8, ph: r(), v: 0.1 + r() * 0.12, on: 1 }); bosse[i] = 1;
    }
    geo.setAttribute('aGout', new THREE.BufferAttribute(bosse, 1));
  }
  majGouttes(dt) {
    const F = this.filets; if (!F) return;
    const vis = this.jelly?.visible && !this.jGone, a = this.jelly?.geometry.attributes.aVis; F.long.visible = F.rond.visible = !!vis; if (!vis) return;
    const S = this.S, y0 = this.loc.getWorldPosition(new THREE.Vector3()).y, m = new THREE.Matrix4(), t = this.g.t;
    for (let k = 0; k < F.long.count; k++) {
      const o = F.pts[k]; if (!o) { m.makeScale(0, 0, 0); F.long.setMatrixAt(k, m); F.rond.setMatrixAt(k, m); continue; }
      o.on += ((a.array[o.i] > 0.5 ? 1 : 0) - o.on) * Math.min(1, dt * 4); // lavé : le filet se rétracte
      // il s'allonge lentement, la goutte lâche, il remonte
      const u = (t * o.v + o.ph) % 1, etire = u < 0.8 ? u / 0.8 : 1 - (u - 0.8) / 0.2, L = o.l * (0.55 + 0.45 * etire * etire) * o.on / S, e = o.g * (1 - 0.25 * etire) * o.on / S;
      m.makeScale(e, Math.max(1e-4, L), e).setPosition(o.q.x, o.q.y + 0.16 / S, o.q.z); F.long.setMatrixAt(k, m);
      const ch = u > 0.8 ? (u - 0.8) / o.v : -1, d = 4.9 * ch * ch, chute = ch > 0 && y0 + o.q.y * S - o.l - d > -0.6, bout = chute ? o.l + d : L * S; // au bout du filet, ou en train de tomber
      const gr = (chute ? 1 : 0.45 + 0.55 * etire) * 0.05 * o.g * (o.on > 0.3 ? o.on : 0) / S;
      m.makeScale(gr, gr, gr).setPosition(o.q.x, o.q.y + (0.16 - bout) / S, o.q.z); F.rond.setMatrixAt(k, m);
    }
    F.long.instanceMatrix.needsUpdate = F.rond.instanceMatrix.needsUpdate = true;
  }
  // un coup ouvre un trou dans la gelée ; renvoie true s'il y avait encore de la gelée là
  jellyHole(x, y, z, r) {
    const U = this.jellyU; if (!U || !this.R) return false;
    if (this.R.D(x, y, z) > this.R.t2 + 0.02) return false; // coup dans le cœur : la gelée est déjà partie
    const rad = r * 2.8 + 0.03, H = U.uH.value;
    let covered = true, best = -1, bd = 9;
    for (let i = 0; i < U.uN.value; i++) { const d = Math.hypot(H[i].x - x, H[i].y - y, H[i].z - z); if (d < H[i].w) covered = false; if (d - H[i].w < bd) { bd = d - H[i].w; best = i; } }
    if (best >= 0 && bd < rad * 0.4) { const h = H[best]; h.w = Math.max(h.w, Math.min(h.w + rad * 0.5, bd + h.w + rad)); }
    else if (U.uN.value < 48) { H[U.uN.value].set(x, y, z, rad); U.uN.value++; }
    else if (best >= 0) H[best].w += rad * 0.4;
    U.uWob.value = Math.min(1.5, U.uWob.value + 0.5);
    return covered;
  }

  // nouveau rocher (graine + numéro + taille) : tout le monde calcule le même
  setRock(fo) {
    const { seed, n, size = 1, tab = -1, lk = 0, re = 1 } = fo;
    const key = `${seed}|${n}|${size}|${tab}|${lk}|${re}`;
    if (this.rk === key) return;
    this.rk = key;
    const R = (this.R = genRock(seed, n, size, { tab, lk, re }));
    this.S = R.S; this.M = R.M;
    // le rocher : une seule forme lisse, découpée à l'intérieur en centaines de morceaux (fracture de Voronoï)
    const F = buildFracture(R, rockFns(R), rnd(seed * 13 + n * 7 + size));
    this.F = F; this.h = 2 / F.M;
    this.fhp = new Float32Array(MAXP); this.fhard = new Float32Array(MAXP).fill(1); this.fwob = new Float32Array(MAXP); this.fbyId = [];
    for (const fr of F.frags) { fr.geo = F.geo; fr.ref = null; this.fhp[fr.id] = 1; this.fhard[fr.id] = MATS[fr.mat].h * R.hm; this.fbyId[fr.id] = fr; }
    this.field = this.fhp; this.nextTex = F.NS;
    for (const m of this.subMeshes || []) { this.loc.remove(m); m.geometry.dispose(); } this.subMeshes = [];
    this.fdata.fill(0); for (let i = 0; i < F.NS; i++) this.fdata[i * 8 + 3] = this.fhp[i] > 0 ? 1 : 0;
    this.ftex.needsUpdate = true;
    this.applied.clear(); this.log = []; this.pp = new Set(); this.fState = [];
    // hauteur : le bas du rocher reste au-dessus du sol
    this.cy = Math.max(ROCK.cy, R.ay * R.S + 0.35);
    this.clawUp = R.ay * R.S * 0.82 + 0.25;
    this.claw.scale.setScalar(Math.min(3.4, Math.max(0.75, R.S / 1.6)));
    this.rock.position.y = -this.clawUp;
    this.loc.scale.setScalar(R.S);
    const col = this.colliders?.find((c) => c.foRock); if (col) { col.hx = R.ax * R.S * 0.9; col.hz = R.az * R.S * 0.9; col.hy = R.ay * R.S; col.y = this.cy; }
    if (this.rockMesh) { this.loc.remove(this.rockMesh); this.rockMesh.geometry.dispose(); }
    this.rockMesh = new THREE.Mesh(F.geo, this.rockMat); this.rockMesh.customDepthMaterial = this.rockDepth;
    this.rockMesh.castShadow = true; this.rockMesh.receiveShadow = true; this.rockMesh.frustumCulled = false;
    this.loc.add(this.rockMesh);
    this.buildJelly(R);
    this.wobbling = new Set();
    for (const o of [...this.inner.children]) { this.inner.remove(o); o.traverse((m) => m.geometry?.dispose()); }
    this.fos = R.fos.map((f, i) => {
      const m = fossilMesh(f.t); m.scale.setScalar(FS / R.S); m.position.set(...f.p); m.rotation.set(...f.rot);
      this.inner.add(m);
      // la lueur qui traverse la pierre : forte pour les reliques, discrète pour le reste
      const halo = haloSprite(FOSSILS[f.t].g, f.rl * (f.t >= 7 ? 9 : 5)); halo.position.set(...f.p); halo.material.opacity = f.t >= 7 ? 0.42 : 0.12; this.inner.add(halo);
      return { ...f, i, mesh: m, halo, exp: 0, seen: false, s: 0, hp: 100, fall: null, glow: 0 };
    });
    this.gems = R.gems.map((gm) => { const m = gemMesh(gm.t, gm.s * 2.6 / R.S); m.position.set(...gm.p); m.rotation.set(gm.rot, gm.rot * 2, 0); this.inner.add(m); return { ...gm, mesh: m, out: false }; });
    this.expCache = this.fos.map(() => 0);
    this.rock.visible = true; this.rockGone = false;
  }
  // un morceau dans la texture : tremblement, taille (0 = parti, un peu plus petit quand il est fissuré), fissures
  setFrag(i, t = 0) {
    const d = this.fdata, o = i * 8, hp = this.fhp[i];
    if (hp <= 0) { d[o] = d[o + 1] = d[o + 2] = 0; d[o + 3] = 0; return; }
    const dmg = 1 - hp, w = this.fwob[i];
    if (w > 0.001) {
      const a = Math.sin(t * 55 + i * 1.7) * w * 0.014 * Math.min(1, 1.25 / this.S);
      d[o] = a * Math.sin(i * 2.3); d[o + 1] = a * Math.cos(i * 1.1); d[o + 2] = a * Math.sin(i * 0.7 + 1);
    } else d[o] = d[o + 1] = d[o + 2] = 0;
    d[o + 3] = 1;
    d[o + 4] = dmg;
  }

  // ---------- les morceaux ----------
  // à qui appartient ce point (le point de grille le plus proche) ; -1 = rien
  ownerAt(x, y, z) {
    const F = this.F, M = F.M, ix = Math.round((x + 1) / this.h), iy = Math.round((y + 1) / this.h), iz = Math.round((z + 1) / this.h);
    if (ix < 0 || iy < 0 || iz < 0 || ix > M || iy > M || iz > M) return -1;
    const p = ix + iy * F.P + iz * F.P * F.P;
    return F.dens[p] > 0 ? F.owner[p] : -1;
  }
  // le morceau à cet endroit (le petit morceau si le gros bloc a été redécoupé)
  pieceAt(x, y, z) {
    const o = this.ownerAt(x, y, z); if (o < 0) return -1;
    const fr = this.fbyId[o]; if (!fr.ref) return o;
    const S = fr.ref.seeds; let best = 0, bd = 1e9;
    for (let j = 0; j < S.length; j++) { const d = (S[j][0] - x) ** 2 + (S[j][1] - y) ** 2 + (S[j][2] - z) ** 2; if (d < bd) { bd = d; best = j; } }
    return fr.ref.ids[best];
  }
  // 1 = plein (un morceau encore là), -1 = vide
  sample(x, y, z) { const o = this.pieceAt(x, y, z); return o >= 0 && this.fhp[o] > 0 ? 1 : -1; }
  // un gros bloc touché pour la première fois se fend en petits morceaux (pareil chez tout le monde)
  refine(fr) {
    const R = this.R, cell = fr.cell;
    const mn = [9, 9, 9], mx = [-9, -9, -9];
    for (const fc of cell.faces) for (const p of fc.pts) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]); }
    const vol = (mx[0] - mn[0]) * (mx[1] - mn[1]) * (mx[2] - mn[2]) * this.S ** 3 * 0.35;
    const nSub = Math.max(2, Math.min(110, Math.round(vol / SUB ** 3)));
    const res = refineChunk(this.F, fr, nSub, rnd(R.seed * 31 + fr.id * 7919 + R.n));
    if (!res || this.nextTex + res.subs.length >= MAXP) { fr.noRef = true; return; }
    const ids = res.subs.map((sb) => (sb ? this.nextTex++ : -1));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(res.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(res.nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(res.col, 3));
    geo.setAttribute('frag', new THREE.Float32BufferAttribute(res.loc.map((j) => ids[j]), 1));
    geo.setAttribute('fc', new THREE.Float32BufferAttribute(res.fc, 3));
    geo.setAttribute('edge', new THREE.Float32BufferAttribute(res.edg, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.8);
    const mesh = new THREE.Mesh(geo, this.rockMat); mesh.customDepthMaterial = this.rockDepth;
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    this.loc.add(mesh); this.subMeshes.push(mesh);
    res.subs.forEach((sb, j) => {
      const t = ids[j]; if (t < 0) return;
      this.fbyId[t] = { ...sb, id: t, geo, chunk: fr.id, key: fr.id * 1000 + j + 1 }; // key : pareil chez tout le monde (l'id de texture, lui, peut changer)
      this.fhp[t] = 1; this.fhard[t] = MATS[sb.mat].h * R.hm; this.fwob[t] = 0; this.setFrag(t);
    });
    fr.ref = { seeds: res.seeds, ids, mesh };
    this.fhp[fr.id] = 0; this.setFrag(fr.id); // le gros bloc disparaît, ses petits morceaux prennent sa place
  }
  // abîme un morceau
  hurt(i, cx, cy, cz, r, a, out) {
    if (!(this.fhp[i] > 0)) return;
    const fr = this.fbyId[i];
    const dd = Math.hypot(fr.c[0] - cx, fr.c[1] - cy, fr.c[2] - cz);
    const d = Math.max(0, dd - fr.rad * 0.55) / r;
    if (d < 1) {
      this.fhp[i] -= (a / 3.1) * (1 - d * d * 0.6) * (1.0 + 0.08 * h3(fr.key ?? i, 3, 9, 77)) / this.fhard[i]; // un coup franc au centre = 1/h
      if (this.fhp[i] <= 0) { this.fhp[i] = 0; out.push(i); }
    }
    if (d < 2) { this.fwob[i] = Math.min(1, this.fwob[i] + (2 - d) * 0.4 * Math.min(1.5, a / 2)); this.wobbling?.add(i); }
    this.setFrag(i);
  }
  // un coup : abîme les morceaux proches (soustraction, l'ordre des coups ne change rien), fait trembler les voisins
  carve(cx, cy, cz, r, a) {
    const out = [];
    this.jellyCovered = false;
    for (const fr of this.F.frags) {
      if (!fr.ref && !(this.fhp[fr.id] > 0)) continue;
      if (Math.hypot(fr.c[0] - cx, fr.c[1] - cy, fr.c[2] - cz) - fr.rad > 2 * r) continue;
      let sd = -9; for (const q of fr.cell.planes) sd = Math.max(sd, q.n[0] * cx + q.n[1] * cy + q.n[2] * cz - q.d); // distance au bloc (convexe)
      if (!fr.ref && !fr.noRef && sd < r) this.refine(fr);
      if (fr.ref) { for (const t of fr.ref.ids) if (t >= 0) this.hurt(t, cx, cy, cz, r, a, out); }
      else if (fr.noRef) this.hurt(fr.id, cx, cy, cz, r, a, out);
      else if (sd < 2 * r) { const i = fr.id; this.fwob[i] = Math.min(1, this.fwob[i] + (2 - sd / r) * 0.3); this.wobbling?.add(i); } // le bloc voisin tremble
    }
    for (const i of out) this.setFrag(i);
    this.ftex.needsUpdate = true;
    return out;
  }
  // part d'un fossile qui est à l'air libre (0 à 1)
  exposure(f) {
    let e = 0;
    const rr = f.rl * 0.8 + 2 * this.h;
    for (const d of DIRS.slice(1)) if (this.sample(f.p[0] + d[0] * rr, f.p[1] + d[1] * rr, f.p[2] + d[2] * rr) < 0) e++;
    return e / (DIRS.length - 1);
  }
  cellLocal(i) { return new THREE.Vector3(...this.fbyId[i].c); }

  // rayon depuis l'œil : où le marteau touche-t-il ?
  aim(origin, dir) {
    if (!this.field || this.rockGone || this.phase !== 'jeu') return null;
    this.loc.updateWorldMatrix(true, false);
    const inv = this.loc.matrixWorld.clone().invert();
    const o = origin.clone().applyMatrix4(inv), d = dir.clone().transformDirection(inv);
    const maxL = REACH / this.S, step = this.h * 0.4;
    for (let t = 0; t < maxL; t += step) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (Math.abs(x) > 0.98 || Math.abs(y) > 0.98 || Math.abs(z) > 0.98) continue;
      // fossile visible : on peut taper dessus
      for (const f of this.fos) {
        if (f.s !== 0 || f.exp < 0.1) continue;
        if (Math.hypot(x - f.p[0], y - f.p[1], z - f.p[2]) < f.rl * 0.85) return { p: new THREE.Vector3(x, y, z), fossil: f.i, dist: t * this.S, normal: this.normalAt(x, y, z, d) };
      }
      if (this.sample(x, y, z) > 0) return { p: new THREE.Vector3(x, y, z), fossil: -1, dist: t * this.S, normal: this.normalAt(x, y, z, d) };
    }
    return null;
  }
  normalAt(x, y, z, d) {
    const e = this.h * 1.5, v = (a, b, c) => (this.sample(a, b, c) > 0 ? 1 : 0) * 0.5 + 0.5 * Math.max(-0.2, Math.min(0.2, this.F.dens[Math.min(this.F.dens.length - 1, Math.max(0, Math.round((a + 1) / this.h) + Math.round((b + 1) / this.h) * this.F.P + Math.round((c + 1) / this.h) * this.F.P * this.F.P))]));
    const n = new THREE.Vector3(v(x - e, y, z) - v(x + e, y, z), v(x, y - e, z) - v(x, y + e, z), v(x, y, z - e) - v(x, y, z + e));
    if (n.lengthSq() < 1e-6) n.copy(d).negate();
    return n.normalize();
  }
  toWorld(v) { this.loc.updateWorldMatrix(true, false); return v.clone().applyMatrix4(this.loc.matrixWorld); }
  normalWorld(n) { return n.clone().transformDirection(this.loc.matrixWorld); }

  // ---------- les éclats (petits morceaux qui volent, rebondissent et restent par terre) ----------
  buildChunks() {
    this.MAXC = 520;
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true });
    this.cm = new THREE.InstancedMesh(geo, mat, this.MAXC); this.cm.castShadow = true; this.cm.frustumCulled = false;
    this.cm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const c = new THREE.Color(1, 1, 1); for (let i = 0; i < this.MAXC; i++) { this.cm.setColorAt(i, c); this.cm.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); }
    this.root.add(this.cm);
    this.cNext = 0; this.pebT = 0;
  }
  chunk(pos, vel, size, color) {
    const i = this.cNext; this.cNext = (this.cNext + 1) % this.MAXC;
    this.chunks[i] = { p: pos.clone(), v: vel.clone(), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6)), w: new THREE.Vector3((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20), s: size, life: 400 + Math.random() * 60, rest: false, sc: new THREE.Vector3(size * (0.8 + Math.random() * 0.5), size * (0.6 + Math.random() * 0.5), size * (0.8 + Math.random() * 0.5)) };
    this.cm.setColorAt(i, color); this.cm.instanceColor.needsUpdate = true;
    return this.chunks[i];
  }
  updateChunks(dt, me) {
    const m = new THREE.Matrix4(), dq = new THREE.Quaternion();
    this.pebT -= dt;
    for (let i = 0; i < this.chunks.length; i++) {
      const c = this.chunks[i]; if (!c) continue;
      c.life -= dt;
      if (c.life <= 0) { this.cm.setMatrixAt(i, m.makeScale(0, 0, 0)); this.chunks[i] = null; continue; }
      // on marche dedans : ça roule
      if (me && c.rest) {
        const dx = c.p.x - me.pos.x, dz = c.p.z - me.pos.z, dd = dx * dx + dz * dz;
        if (dd < 0.2 && me.speed > 1) { c.rest = false; const k = 0.5 + Math.random() * 0.6; c.v.set(me.vel.x * k + dx * 3, 0.8 + Math.random() * 1.5, me.vel.z * k + dz * 3); c.w.set((Math.random() - 0.5) * 18, 0, (Math.random() - 0.5) * 18); if (this.pebT <= 0) { A.pebble(c.p, c.s, 2); this.pebT = 0.05; } }
      }
      if (!c.rest) {
        c.v.y -= 16 * dt;
        c.p.addScaledVector(c.v, dt);
        const floor = c.s * 0.6;
        if (c.p.y < floor) {
          c.p.y = floor;
          const vy = -c.v.y;
          if (vy > 1.2 && this.pebT <= 0) { A.pebble(c.p, c.s, vy); this.pebT = 0.025; }
          c.v.y = vy > 0.8 ? vy * 0.32 : 0; c.v.x *= 0.62; c.v.z *= 0.62; c.w.multiplyScalar(0.6);
          if (c.v.y === 0 && Math.hypot(c.v.x, c.v.z) < 0.25) c.rest = true;
        }
        const wl = c.w.length();
        if (wl > 0.01) { dq.setFromAxisAngle(c.w.clone().divideScalar(wl), wl * dt); c.q.premultiply(dq); }
      }
      const fade = c.life < 1.5 ? c.life / 1.5 : 1;
      m.compose(c.p, c.q, c.sc.clone().multiplyScalar(fade));
      this.cm.setMatrixAt(i, m);
    }
    this.cm.instanceMatrix.needsUpdate = true;
  }
  colorOf(i) { const c = this.fbyId[i]?.color || [0.5, 0.45, 0.35]; return Math.min(...c) >= 1 ? new THREE.Color(c[0] - 1, c[1] - 1, c[2] - 1).multiplyScalar(2.5) : new THREE.Color(c[0], c[1], c[2]); }
  // un morceau qui se détache : SA vraie forme (faces cassées) part en l'air, rebondit, reste par terre
  breakOff(i, vel) {
    const fr = this.fbyId[i]; if (!fr) return;
    const src = fr.geo.attributes, n = fr.count, st = fr.start, c = fr.c;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let k = 0; k < n * 3; k++) { const j = st * 3 + k; pos[k] = src.position.array[j] - c[k % 3]; nor[k] = src.normal.array[j]; col[k] = src.color.array[j]; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mesh = new THREE.Mesh(geo, this.debrisMat); mesh.castShadow = true;
    this.loc.updateWorldMatrix(true, false);
    const p = this.toWorld(new THREE.Vector3(...c)), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    this.loc.matrixWorld.decompose(new THREE.Vector3(), q, sc);
    mesh.position.copy(p); mesh.quaternion.copy(q); mesh.scale.setScalar(this.S);
    this.root.add(mesh);
    const w = new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
    this.debris.push({ mesh, v: vel.clone(), w, r: Math.max(0.03, fr.rad * this.S * 0.45), life: 400 + Math.random() * 60, rest: false });
    while (this.debris.length > 90) { const d = this.debris.shift(); this.root.remove(d.mesh); d.mesh.geometry.dispose(); }
  }
  updateDebris(dt, me) {
    const dq = new THREE.Quaternion();
    for (let k = this.debris.length - 1; k >= 0; k--) {
      const d = this.debris[k], m = d.mesh;
      d.life -= dt;
      if (d.life <= 0) { this.root.remove(m); m.geometry.dispose(); this.debris.splice(k, 1); continue; }
      if (me && d.rest) {
        const dx = m.position.x - me.pos.x, dz = m.position.z - me.pos.z;
        if (dx * dx + dz * dz < 0.3 && me.speed > 1) { d.rest = false; d.v.set(me.vel.x * 0.6 + dx * 3, 1 + Math.random(), me.vel.z * 0.6 + dz * 3); d.w.set((Math.random() - 0.5) * 12, 0, (Math.random() - 0.5) * 12); if (this.pebT <= 0) { A.pebble(m.position, d.r, 2); this.pebT = 0.05; } }
      }
      if (!d.rest) {
        d.v.y -= 16 * dt; m.position.addScaledVector(d.v, dt);
        if (m.position.y < d.r) {
          m.position.y = d.r; const vy = -d.v.y;
          if (vy > 1.2 && this.pebT <= 0) { A.pebble(m.position, d.r * 1.5, vy); this.pebT = 0.025; }
          d.v.y = vy > 0.8 ? vy * 0.3 : 0; d.v.x *= 0.55; d.v.z *= 0.55; d.w.multiplyScalar(0.5);
          if (d.v.y === 0 && Math.hypot(d.v.x, d.v.z) < 0.25) d.rest = true;
        }
        const wl = d.w.length(); if (wl > 0.01) { dq.setFromAxisAngle(d.w.clone().divideScalar(wl), wl * dt); m.quaternion.premultiply(dq); }
      }
      if (d.life < 1.5) m.scale.setScalar(this.S * d.life / 1.5);
    }
  }

  // ---------- les autres outils : jet d'eau (karcher) et seau ----------
  buildTools() {
    const M = (o) => new THREE.MeshStandardMaterial({ roughness: 0.5, ...o });
    // les modèles sont dans outils.js
    const slot = this.g.mySlot || 0, jet = lance(slot), L = (this.lance = jet.racine); this.lanceTip = jet.bout;
    L.position.set(0.26, -0.3, -0.45); L.rotation.set(0.04, 0.06, 0);
    // la pelle : on ramasse les morceaux par terre et on les verse dans le chariot
    const pl = pelle(slot), B = (this.bucketM = pl.racine); this.lame = pl.lame;
    this.bucketFill = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12, 0), M({ color: 0x2a2420, roughness: 0.95, flatShading: true })); this.bucketFill.scale.set(1.1, 0.5, 1.1); this.bucketFill.position.set(0, 0.0, -0.17); this.lame.add(this.bucketFill);
    B.position.set(0.26, -0.23, -0.5); B.rotation.set(-0.35, 0.05, 0);
    // le scanner : son écran change de couleur (scanUpdate)
    const SC = (this.scanM = scanner(slot, (this.scanScr = new THREE.MeshBasicMaterial({ color: 0x0a3a2a }))).racine);
    SC.position.set(0.24, -0.28, -0.45); SC.rotation.set(0.1, 0.05, 0);
    for (const o of [L, B, SC]) { o.traverse((m) => { if (m.isMesh) { m.castShadow = false; m.renderOrder = 10; } }); o.visible = false; this.g.camera.add(o); }
    this.tool = 1; this.bucket = 0; this.sprT = 0; this.scoopT = 0; this.praying = false; this.prayFx = 0;
  }
  setTool(k) {
    this.tool = k; this.hamUpg = ''; this.ham.st = 'rest';
    A.toolSwitch?.();
  }
  // le jet d'eau : il ne fait rien à la pierre, mais il décolle la gelée
  spray(dt, on) {
    const g = this.g;
    this.sprT -= dt;
    if (!on) return;
    const cam = g.camera, dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), tip = this.lanceTip.getWorldPosition(new THREE.Vector3());
    for (let k = 0; k < 3; k++) g.fx.spawn(tip.clone(), { color: k ? 0xcfeeff : 0xffffff, size: 0.05 + Math.random() * 0.05, grow: 1.2, life: 0.45, opacity: 0.55, gravity: 3, additive: !k, vel: dir.clone().multiplyScalar(13 + Math.random() * 3).add(new THREE.Vector3((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8)) });
    this.lance.position.y = -0.3 + (Math.random() - 0.5) * 0.006; // ça vibre
    if (this.sprT > 0) return;
    this.sprT = 0.1; A.spray(tip);
    const hit = this.aimJelly(cam.position.clone(), dir);
    if (!hit) return;
    const wp = this.toWorld(hit);
    g.net.act('fjet', { x: +hit.x.toFixed(3), y: +hit.y.toFixed(3), z: +hit.z.toFixed(3) });
    if (this.jellyAt(hit, 0.02)) { A.squelch(wp, 0.35); for (let k = 0; k < 5; k++) g.fx.spawn(wp, { color: k % 2 ? 0x5fc81e : 0xc4f57a, size: 0.08 + Math.random() * 0.1, grow: 0.4, life: 0.6, opacity: 0.85, gravity: 9, vel: new THREE.Vector3((Math.random() - 0.5) * 3, 1 + Math.random() * 2.5, (Math.random() - 0.5) * 3).addScaledVector(dir, -1.5) }); }
    else g.fx.spawn(wp, { color: 0xffffff, size: 0.3, grow: 1.5, life: 0.5, opacity: 0.35, vel: new THREE.Vector3(0, 0.5, 0) }); // de la vapeur sur la pierre propre
  }
  // le premier point de la gelée sur la trajectoire du jet (repère du rocher)
  aimJelly(origin, dir) {
    if (!this.R || this.rockGone || !this.rock.visible || this.phase === 'chute' || this.phase === 'monte') return null;
    this.loc.updateWorldMatrix(true, false);
    const inv = this.loc.matrixWorld.clone().invert(), o = origin.applyMatrix4(inv), d = dir.transformDirection(inv);
    const jt = this.jellyTh || 0.06, maxL = 7 / this.S, step = this.h * 0.5;
    for (let t = 0; t < maxL; t += step) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (Math.abs(x) > 1.2 || Math.abs(y) > 1.2 || Math.abs(z) > 1.2) continue;
      if (this.R.D(x, y, z) > -jt) return new THREE.Vector3(x, y, z);
    }
    return null;
  }
  // la gelée couvre-t-elle encore ce point (près de la surface, pas dans un trou) ?
  jellyAt(p, extra = 0) {
    if (this.jGone || this.g.st.fo?.jx) return false;
    if (!this.R || this.R.D(p.x, p.y, p.z) > this.R.t2 + 0.02) return false;
    for (const h of this.g.st.fo?.jh || []) if (Math.hypot(p.x - h[0], p.y - h[1], p.z - h[2]) < h[3] + extra) return false;
    return true;
  }
  syncJelly(fo) {
    const U = this.jellyU, jh = fo.jh || []; if (!U) return;
    let key = jh.length; for (const h of jh) key += h[3];
    if (key === this.jhKey) return; this.jhKey = key; this.jDirty = true;
    const H = U.uH.value, n = Math.min(jh.length, H.length);
    for (let i = 0; i < n; i++) H[i].set(jh[i][0], jh[i][1], jh[i][2], jh[i][3]);
    if (n > (U.uN.value || 0)) U.uWob.value = Math.min(1.5, U.uWob.value + 0.25);
    U.uN.value = n;
  }
  // un grand grondement : la cathédrale tremble, les lumières s'éteignent puis vacillent fort
  quake() {
    const g = this.g; A.rumble?.(); g.shake = Math.max(g.shake || 0, 0.35);
    g.arena?.cath?.blackout?.(2.6);
  }
  // la gelée n'a plus de sens là où il n'y a plus de pierre dessous ; et quand il n'en reste qu'un petit bout, elle part toute seule
  updateJellyVis(dt, fo) {
    if (!this.jelly || !this.jBase || !this.R) return;
    if (this.jGone) return;
    if (fo.jx) { this.clearJelly(this.phase === 'jeu'); return; }
    this.jVisT -= dt; if (!this.jDirty || this.jVisT > 0) return;
    this.jDirty = false; this.jVisT = 0.35;
    const a = this.jelly.geometry.attributes.aVis, jb = this.jBase, n = a.count, h = this.h, jh = fo.jh || [];
    let vis = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 6, x = jb[o], y = jb[o + 1], z = jb[o + 2], nx = jb[o + 3], ny = jb[o + 4], nz = jb[o + 5];
      let sup = false;
      for (const k of [0.6, 1.5, 2.5, 4]) if (this.sample(x - nx * h * k, y - ny * h * k, z - nz * h * k) > 0) { sup = true; break; }
      let on = sup;
      if (on) for (const q of jh) if ((x - q[0]) ** 2 + (y - q[1]) ** 2 + (z - q[2]) ** 2 < q[3] * q[3]) { on = false; break; }
      a.array[i] = on ? 1 : 0; if (on) vis++;
    }
    a.needsUpdate = true;
    if (!this.jFull) this.jFull = Math.max(1, vis);
    // il en reste moins de 15 % : on retire tout le reste d'un coup
    if (vis < this.jFull * 0.15) { this.clearJelly(true); if (this.g.isHost && this.g.hs?.fo) this.g.hs.fo.jx = 1; }
  }
  clearJelly(fx) {
    this.jGone = true; if (this.jelly) this.jelly.visible = false;
    if (fx && this.rock.visible) {
      const c = this.toWorld(new THREE.Vector3(0, 0, 0)), g = this.g;
      A.squelch(c, 0.8);
      for (let k = 0; k < 40; k++) g.fx.spawn(c.clone().add(new THREE.Vector3((Math.random() - 0.5) * this.S * 1.6, (Math.random() - 0.5) * this.S, (Math.random() - 0.5) * this.S * 1.6)), { color: k % 2 ? 0x5fc81e : 0xc4f57a, size: 0.15 + Math.random() * 0.2, grow: 0.5, life: 0.9, opacity: 0.85, gravity: 9, vel: new THREE.Vector3((Math.random() - 0.5) * 3, 1 + Math.random() * 3, (Math.random() - 0.5) * 3) });
      g.hud.pop('La gelée est partie : <b>tapez !</b>', 0);
    }
  }
  // le seau : on ramasse les morceaux tombés par terre, puis on les vend au comptoir
  // le scanner : un ping, une bulle qui s'étend, les artefacts à portée s'allument en points à travers la pierre
  scanUpdate(dt, click) {
    const g = this.g, SCAN_R = scanR(g.st.fo);
    this.scanCd = Math.max(0, (this.scanCd || 0) - dt);
    if (this.scanScr) this.scanScr.color.setHex(this.scanCd > 0 ? 0x103a60 : (g.t % 1 < 0.5 ? 0x1aff8a : 0x0a7a40));
    // les points et la bulle
    for (let i = (this.scanDots || []).length - 1; i >= 0; i--) {
      const d = this.scanDots[i]; d.t += dt;
      if (d.ring) { const k = d.t / 0.55; d.m.scale.setScalar(0.2 + k * SCAN_R * 2); d.m.material.opacity = 0.35 * (1 - k); if (k >= 1) { this.root.remove(d.m); d.m.material.dispose(); this.scanDots.splice(i, 1); } continue; }
      if (d.t < d.at) { d.m.visible = false; continue; }
      d.m.visible = true; const u = d.t - d.at, life = 2.8;
      if (d.f) d.m.position.copy(this.toWorld(new THREE.Vector3(...d.f.p)));
      d.m.material.opacity = Math.min(1, u * 6) * (u > life - 0.8 ? Math.max(0, (life - u) / 0.8) : 1) * (0.75 + 0.25 * Math.sin(u * 14));
      if (u > life) { this.root.remove(d.m); d.m.material.dispose(); this.scanDots.splice(i, 1); }
    }
    if (!click || this.scanCd > 0) return;
    this.scanCd = 1.4 - 0.2 * lvl(g.st.fo, 'scanner'); A.sonar();
    const cam = g.camera, fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), o = cam.position.clone().addScaledVector(fwd, 0.6);
    this.scanDots = this.scanDots || [];
    const ring = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 12), new THREE.MeshBasicMaterial({ color: 0x3affb0, transparent: true, opacity: 0.35, wireframe: true, depthWrite: false })); ring.position.copy(o); this.root.add(ring); this.scanDots.push({ m: ring, t: 0, ring: true });
    if (!this.rock.visible || this.phase === 'monte' || this.phase === 'vide') return;
    let n = 0;
    for (const f of this.fos || []) {
      if (f.s !== 0) continue;
      const wp = this.toWorld(new THREE.Vector3(...f.p)), dist = wp.distanceTo(o);
      if (dist > SCAN_R) continue;
      if (!this.dotTex) this.dotTex = canvasTex(64, 64, (c, w, h) => { const gr = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.25, '#ffffffcc'); gr.addColorStop(1, '#ffffff00'); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
      const col = new THREE.Color(FOSSILS[f.t].g || 0x3affb0);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dotTex, color: col, transparent: true, opacity: 0, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending }));
      sp.material.toneMapped = false; sp.scale.setScalar(0.9); sp.renderOrder = 20; sp.position.copy(wp); this.root.add(sp);
      const at = 0.12 + dist / SCAN_R * 0.45; this.scanDots.push({ m: sp, t: 0, at, f }); A.sonarEcho(at, 1.25 - dist / SCAN_R * 0.4); n++;
    }
    if (!n) g.hud.pop('Scanner : rien par ici… fais le tour du rocher', 0);
  }
  nearCart() { const p = this.g.me.pos; return Math.hypot(p.x - CART.x, p.z - CART.z) < 2.6 + 0.3 * lvl(this.g.st.fo, 'chariot') && !this.g.st.fo?.ck; }
  nearCrank() { const p = this.g.me.pos; return Math.hypot(p.x - CRANK.x, p.z - CRANK.z) < 1.8; }
  scoop(dt, on) {
    const g = this.g, me = g.me, PL = lvl(g.st.fo, 'pelle'), CAP = pelleCap(g.st.fo), PER = 6 + PL * 4;
    this.lame.scale.set(1 + PL * 0.22, 1 + PL * 0.15, 1 + PL * 0.12); // la lame grandit, pas le manche
    const k = this.bucket / CAP; this.bucketFill.visible = k > 0.01; this.bucketFill.scale.set(0.5 + k * 0.7, 0.2 + k * 0.6, 0.5 + k * 0.7);
    this.pourT = Math.max(0, (this.pourT || 0) - dt);
    this.bucketM.rotation.x = -0.35 + (this.pourT > 0 ? -Math.sin((this.pourT / 0.5) * Math.PI) * 0.9 : on ? Math.sin(g.t * 14) * 0.12 : 0);
    this.bucketM.rotation.z = this.pourT > 0 ? Math.sin((this.pourT / 0.5) * Math.PI) * 0.9 : 0;
    if (!on) return;
    // près du chariot : on verse la pelle dedans
    if (this.nearCart()) { // à côté du chariot on ne ramasse rien : on verse (sinon la pelle se remplissait aussitôt avec les débris de la grille)
      if (this.pourT > 0 || this.bucket <= 0) return;
      const fo = g.st.fo || {}, room = Math.floor(cartCap(fo) - (fo.cart || 0));
      if (room <= 0) { if (!(this.fullT > 0)) { this.fullT = 2; A.nope(); g.hud.pop('Le chariot est plein : tourne la <b>manivelle</b> (E) pour l\'envoyer à Lindomitus', 0); } this.fullT -= dt; return; }
      const v = Math.min(room, Math.round(this.bucket)); g.net.act('fpelle', { v }); this.bucket -= v; this.pourT = 0.5;
      const c = new THREE.Vector3(CART.x, 1.2, CART.z); A.pebble(c, 0.08, 10); g.fx.dust(c, 1);
      for (let j = 0; j < 10; j++) this.chunk(c.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.6, (Math.random() - 0.5) * 0.6)), new THREE.Vector3((Math.random() - 0.5), -1, (Math.random() - 0.5)), 0.06 + Math.random() * 0.05, new THREE.Color(0x2a2420));
      return;
    }
    if (this.bucket >= CAP) { if (!(this.fullT > 0)) { this.fullT = 2; g.hud.pop('Pelle pleine ! Va la verser dans le <b>chariot</b> (clic gauche à côté)', 0); } this.fullT -= dt; return; }
    this.scoopT -= dt; if (this.scoopT > 0) return; this.scoopT = 0.08;
    const R2 = (2.2 + PL * 0.3) ** 2, m0 = new THREE.Matrix4().makeScale(0, 0, 0);
    let got = 0;
    for (let i = 0; i < this.chunks.length && got < PER && this.bucket < CAP; i++) {
      const c = this.chunks[i]; if (!c || !c.rest) continue;
      const dx = c.p.x - me.pos.x, dz = c.p.z - me.pos.z; if (dx * dx + dz * dz > R2 || Math.abs(c.p.y - me.pos.y) > 1.5) continue;
      this.chunks[i] = null; this.cm.setMatrixAt(i, m0); this.bucket += 1; got++;
    }
    if (got) this.cm.instanceMatrix.needsUpdate = true;
    for (let k = this.debris.length - 1; k >= 0 && got < PER + 2 && this.bucket < CAP; k--) {
      const d = this.debris[k]; if (!d.rest) continue; const p = d.mesh.position;
      const dx = p.x - me.pos.x, dz = p.z - me.pos.z; if (dx * dx + dz * dz > R2 || Math.abs(p.y - me.pos.y) > 1.5) continue;
      this.root.remove(d.mesh); d.mesh.geometry.dispose(); this.debris.splice(k, 1); this.bucket = Math.min(CAP, this.bucket + 3); got++;
    }
    if (got) { A.pebble(me.pos, 0.06, 3 + got); g.fx.dust(me.pos.clone().setY(me.pos.y + 0.1), 1); }
  }
  onSeau(m) {
    A.cash(false); this.moneyPop(m.cart ? `+${m.v} 💰 (chariot de débris)` : `+${m.v} 💰 (seau de ${String(m.name || '').replace(/[<>&]/g, '')})`, 0xd8c8a8);
  }
  // prier Lindomitus : à genoux, vue de l'extérieur
  setPray(on) {
    const g = this.g;
    this.praying = on; this.ham.st = 'rest';
    if (on) { A.chant(); g.hud.pop('Tu pries <b>Lindomitus</b>… (<b>G</b> pour te relever)', 0); }
  }
  prayGlow(pos, dt, key) {
    this['pg' + key] = (this['pg' + key] || 0) - dt; if (this['pg' + key] > 0) return; this['pg' + key] = 0.22;
    this.g.fx.spawn(pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.3 + Math.random() * 0.6, (Math.random() - 0.5) * 0.8)), { color: 0xffd060, size: 0.12, grow: 0.3, life: 1.4, opacity: 0.9, additive: true, vel: new THREE.Vector3(0, 0.9, 0) });
  }

  // ---------- le marteau (vue à la 1re personne) ----------
  buildHammer() {
    // la gravure de la tête change de couleur avec les améliorations
    this.hamHeadMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.4, roughness: 0.4 });
    this.mart = marteaux(this.g.mySlot || 0, this.hamHeadMat);
    const h = (this.hammer = this.mart.racine);
    h.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.renderOrder = 10; } });
    h.scale.setScalar(0.75); this.g.camera.add(h);
    this.hamUpg = '';
  }
  // pose du marteau : où est la poignée, vers où va le manche, vers où regarde la tête (face plate)
  hamPose(dt) {
    const H = this.ham, me = this.g.me;
    const k = Math.min(1, H.chg / 0.7);
    const bob = Math.sin(me.bob * 2) * 0.012 * Math.min(1, me.speed / 5);
    const P = (g, h, f) => ({ g: new THREE.Vector3(...g), q: basisQ(h, f) });
    const REST = P([0.33, -0.5 + bob, -0.55], [-0.15, 1, -0.25], [-0.6, 0, -0.8]);
    const CHG = P([0.3, -0.4, -0.5], [0.45, 0.85, 0.25], [-0.6, 0.3, -0.7]);
    const HIT = P([0.2, -0.5, -0.5], [-0.4, 0.7, -0.6], [0, 0, -1]);
    let A0 = REST, B0 = REST, t = 0;
    if (H.st === 'wind') { B0 = CHG; t = ease(Math.min(1, H.t / 0.07)); }
    else if (H.st === 'swing') { A0 = CHG; B0 = HIT; t = Math.min(1, H.t / 0.075) ** 1.6; }
    else if (H.st === 'impact') { const b = Math.sin(Math.min(1, H.t / 0.12) * Math.PI) * 0.35 * H.pw; A0 = HIT; B0 = REST; t = H.t > 0.12 ? ease((H.t - 0.12) / 0.1) : -b; }
    else if (H.st === 'pick') { const PK = P([0.16, -0.46, -0.62], [-0.35, 0.75, -0.55], [0, 0.1, 1]), jab = H.t < 0.06 ? H.t / 0.06 : Math.max(0, 1 - (H.t - 0.06) / 0.14); A0 = REST; B0 = PK; t = jab; }
    const tremble = 0; void k;
    const pos = A0.g.clone().lerp(B0.g, t).add(new THREE.Vector3((Math.random() - 0.5) * tremble, (Math.random() - 0.5) * tremble, 0));
    const q = A0.q.clone().slerp(B0.q, Math.max(0, Math.min(1, t)));
    const hm = this.hammer, s = H.st === 'rest' ? Math.min(1, dt * 14) : 1;
    hm.position.lerp(pos, s); hm.quaternion.slerp(q, s);
  }

  // ---------- chaque image, chez chaque joueur ----------
  // input : souris (mouseL = marteau, mouseR = pic) ; renvoie true si la touche E a été utilisée
  update(dt, input) {
    const g = this.g, me = g.me, st = g.st, fo = st.fo; if (!fo) return false;
    this.sync(fo);
    const real = dt;
    if (this.stop > 0) { this.stop -= real; dt *= 0.04; } // arrêt sur image
    const H = this.ham; { const v = 1 + 0.12 * lvl(fo, 'cadence'); H.t += dt * v; H.cd -= dt * v; } // l'huile sainte : on frappe plus vite
    this.comboT -= real; if (this.comboT <= 0) this.combo = 0;
    // au pupitre : ZQSD pilotent la pince, le mannequin ne bouge plus
    this.atP = fo.op === g.myId() && me.mode === 'foot';
    if (this.atP) {
      const mx = input.mx || 0, mz = input.mz || 0; input.mx = 0; input.mz = 0; input.jumpPressed = false;
      this.ctlT = (this.ctlT || 0) - real;
      if (this.ctlT <= 0 || mx !== this.lastMx || mz !== this.lastMz) { this.ctlT = 0.15; this.lastMx = mx; this.lastMz = mz; g.net.act('fctl', { mx: +mx.toFixed(2), mz: +mz.toFixed(2) }); }
      if (input.hornPressed && this.phase === 'jeu') {
        if (performance.now() - (this.liftAsk || 0) < 2500) { this.liftAsk = 0; g.net.act('flift'); }
        else { this.liftAsk = performance.now(); A.nope(); g.hud.big('Soulever le rocher ?', '#ff9a5a', 2.2, 'Clique encore pour le soulever (pour le jeter dans la fosse)'); }
      }
      if (input.hornPressed && this.phase === 'jette') {
        if (Math.abs(fo.cx - PIT_CX) < 2.5) g.net.act('ftrappe');
        else if (Math.abs(fo.cx) < 2.5) g.net.act('fpose');
        else { A.nope(); g.hud.big('Ni au-dessus de la fosse, ni de la grille', '#ff9a5a', 1.4, `fosse dans ${Math.round(Math.abs(fo.cx - PIT_CX))} m`); }
      }
      if (input.hornPressed && this.phase === 'livre') { if (Math.abs(fo.cx) < 2.5) g.net.act('fpose'); else { A.nope(); g.hud.big('Pas encore au-dessus de la grille', '#ff9a5a', 1.2, `encore ${Math.round(Math.abs(fo.cx))} m`); } }
      if (Math.hypot(me.pos.x - OPS.x, me.pos.z - OPS.z) > 3) g.net.act('fop', { on: 0 });
    }
    if (this.tool === 1 && !lvl(fo, 'masse')) this.setTool(0); // la masse se débloque après le premier rocher
    // outils : 1 petit marteau, 2 grosse masse, 3 jet d'eau, 4 seau (Tab = suivant) ; G = prier
    if (input.seatPressed != null && me.mode === 'foot' && !this.atP && !this.praying) {
      const nT = lvl(fo, 'scanner') ? 5 : 4;
      const mas = lvl(fo, 'masse');
      let k = input.seatPressed === 'next' ? (this.tool + 1) % nT : input.seatPressed;
      if (k === 1 && !mas) { if (input.seatPressed === 'next') k = 2; else { k = -1; A.nope(); g.hud.big('Grosse masse pas encore débloquée', '#ff9a5a', 2, upOuvert(fo, 12) ? 'Achète-la à la boutique (socle violet, MARTEAUX)' : 'Finis le premier rocher au petit marteau, puis achète-la à la boutique'); } }
      if (k === 4 && nT < 5) { A.nope(); g.hud.big('Scanner pas encore acheté', '#ff9a5a', 1.6, 'Il se débloque à la boutique (socle bleu, EAU & SCANNER)'); }
      else if (k >= 0 && k < nT && k !== this.tool) this.setTool(k);
      input.seatPressed = null;
    }
    if (input.minePressed && me.mode === 'foot' && !this.atP) this.setPray(!this.praying);
    if (this.praying && me.mode !== 'foot') this.praying = false;
    if (this.praying) { input.mx = 0; input.mz = 0; input.jumpPressed = false; this.prayGlow(me.pos, real, 'me'); }
    const foot = me.mode === 'foot' && !this.carryingMine() && !this.atP && !this.praying;
    this.hammer.visible = foot && this.tool < 2; this.lance.visible = foot && this.tool === 2; this.bucketM.visible = foot && this.tool === 3; this.scanM.visible = foot && this.tool === 4;
    this.mart.petit.visible = this.tool !== 1; this.mart.masse.visible = this.tool === 1;
    if (this.tool === 1) this.hammer.scale.setScalar(0.95); else this.hammer.scale.setScalar(0.55);
    if (foot && this.tool === 2) this.spray(real, input.mouseL);
    if (foot && this.tool === 3) this.scoop(real, input.mouseL);
    this.scanUpdate(real, foot && this.tool === 4 && input.mouseL);
    // viser
    const cam = g.camera, fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    this.target = foot ? this.aim(cam.position.clone(), fwd) : null;
    this.cible = foot && this.tool < 2 ? this.viserMoine(cam.position, fwd) : null;
    if (this.cible && this.target && this.target.dist < this.cible.dist) this.cible = null; // la pierre est devant lui
    const ko = epuise(fo, g.myId()); this.koT = (this.koT || 0) - real;
    if (foot && ko && this.tool < 2 && input.mouseL && this.koT <= 0) { this.koT = 2.5; A.nope(); g.hud.big('ÉPUISÉ', '#ff5a4a', 2, 'Tes coups ne font plus rien : prie (<b>G</b>) pour reprendre des forces'); }
    if (foot && this.tool < 2) {
      if (H.st === 'rest' && H.cd <= 0 && input.mouseL && !ko) { // un clic = un coup (maintenir = on tape en continu)
        if (this.tool === 1) { H.st = 'wind'; H.t = 0; H.pw = 0.9; H.tool = 'h'; } // la grosse masse
        else { H.st = 'pick'; H.t = 0; H.tool = 'p'; H.hitDone = false; } // le petit marteau (précis, n'abîme pas les trésors)
      }
      if (H.st === 'wind' && H.t >= 0.13) { H.st = 'swing'; H.t = 0; A.swish(H.pw); }
      if (H.st === 'swing' && H.t >= 0.085) { H.st = 'impact'; H.t = 0; this.strike(H.pw, 'h'); }
    } else if (H.st === 'wind') H.st = 'rest';
    if (H.st === 'impact' && H.t > 0.22) { H.st = 'rest'; H.cd = 0.12; }
    if (H.st === 'pick' && !H.hitDone && H.t >= 0.055) { H.hitDone = true; this.strike(0.5, 'p'); }
    if (H.st === 'pick' && H.t > 0.2) { H.st = 'rest'; H.cd = 0.02; }
    this.hamPose(dt);
    // E : ramasser / poser / vendre / acheter
    let used = false;
    if (input.enterPressed && me.mode === 'foot') { used = this.interact(); }
    this.visuals(dt, real);
    this.hud(st);
    return used;
  }

  // le moine que je vise, à portée de marteau (une capsule de la taille d'un moine)
  viserMoine(o, dir) {
    let best = null;
    for (const [id, d] of this.g.dummies) {
      if (!d.target || d.mode !== 'foot') continue;
      for (let t = 0; t < 2.6; t += 0.1) {
        const x = o.x + dir.x * t - d.pos.x, y = o.y + dir.y * t - d.pos.y, z = o.z + dir.z * t - d.pos.z;
        if (y < 0 || y > (d.pr ? 1.4 : 2) || x * x + z * z > 0.2) continue;
        if (!best || t < best.dist) best = { id, dist: t }; break;
      }
    }
    return best;
  }
  // un moine a pris un coup (tout le monde le voit)
  onCogne(m) {
    const g = this.g, moi = m.qui === g.myId(), D = g.dummies.get(m.qui), p = (moi ? g.me.pos : D?.pos)?.clone(); if (!p) return;
    p.y += 1.2; A.thud(p); const gros = m.tool === 'h';
    for (let k = 0; k < (gros ? 14 : 6); k++) g.fx.spawn(p, { color: k % 3 ? 0xd8c8a8 : 0xffd060, size: 0.12 + Math.random() * 0.14, grow: 0.6, life: 0.5, opacity: 0.8, gravity: 5, vel: new THREE.Vector3(m.dx * 3 + (Math.random() - 0.5) * 3, 1 + Math.random() * 2, m.dz * 3 + (Math.random() - 0.5) * 3) });
    const A1 = g.dummies.get(m.par); if (A1) A1.foSwing = gros ? 0.32 : 0.18;
    if (m.ko) { A.fail(); if (!moi) g.hud.pop(`<b>${String(m.nom).replace(/[<>&]/g, '')}</b> est épuisé !`, 0); }
    if (!moi) return;
    g.hud.hit(); g.shake = Math.max(g.shake, gros ? 0.6 : 0.3);
    if (g.me.mode === 'foot') { const f = gros ? 11 : 5; g.me.vel.x += m.dx * f; g.me.vel.z += m.dz * f; if (gros && g.me.onGround) { g.me.vel.y = 3; g.me.onGround = false; } } // on recule
    if (this.praying) this.setPray(false); // un coup interrompt la prière
    if (m.ko) g.hud.big('ÉPUISÉ', '#ff5a4a', 4, 'Tes coups ne font plus rien : prie (<b>G</b>) pour reprendre des forces');
  }
  // la barre de vie au-dessus des autres moines (cachée quand ils vont bien)
  barre(D, id) {
    const fo = this.g.st.fo, v = vie(fo, id) / VIE;
    if (!D.barre) {
      const S = (c) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ color: c, depthTest: false })); s.center.set(0, 0.5); s.position.y = 2.12; s.renderOrder = 6; D.group.add(s); return s; };
      D.barre = [S(0x200808), S(0x52ff6a)]; D.barre[1].renderOrder = 7;
    }
    const [f, b] = D.barre; f.visible = b.visible = v < 0.995; if (!f.visible) return;
    f.center.x = 0.5; f.scale.set(0.8, 0.09, 1); b.scale.set(Math.max(0.001, 0.76 * v), 0.055, 1); b.center.x = 0.38 / (0.76 * Math.max(0.001 / 0.76, v)); // calée à gauche
    b.material.color.setHex(epuise(fo, id) ? 0xff4030 : v < 0.5 ? 0xffb030 : 0x52ff6a);
  }

  strike(pw, tool) {
    const g = this.g, T = this.target, H = this.ham, me = g.me;
    if (this.cible) { // un autre moine est devant moi : c'est lui qui prend le coup
      const d = new THREE.Vector3(0, 0, -1).applyQuaternion(g.camera.quaternion);
      g.net.act('fcogne', { qui: this.cible.id, tool, dx: +d.x.toFixed(2), dz: +d.z.toFixed(2) }); this.stop = 0.04; H.cd = tool === 'p' ? 0.17 : 0.12; return;
    }
    if (!T) { if (tool === 'h') A.swish(pw * 0.6); H.cd = 0.15; return; }
    if (this.jellyAt(T.p)) { // la gelée amortit le coup : il faut d'abord passer le jet d'eau
      const wp = this.toWorld(T.p); A.squelch(wp, tool === 'p' ? 0.5 : 1); H.cd = 0.25; this.flashK = 0;
      for (let k = 0; k < 8; k++) g.fx.spawn(wp, { color: k % 3 ? 0x5fc81e : 0xc4f57a, size: 0.08 + Math.random() * 0.1, grow: 0.3, life: 0.6, opacity: 0.85, gravity: 9, vel: new THREE.Vector3((Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 3) });
      this.jellyU.uWob.value = Math.min(1.5, this.jellyU.uWob.value + 0.6);
      if (!(this.jHintT > g.t)) { this.jHintT = g.t + 5; g.hud.pop('La gelée amortit le coup : passe d\'abord le <b>jet d\'eau</b> (touche <b>3</b>)', 0); }
      return;
    }
    const up = (g.st.fo.up || [0, 0, 0]);
    const rr = tool === 'p' ? 0.13 * (1 + 0.1 * up[1]) : (0.24 + 0.2 * pw) * (1 + 0.15 * up[1]);
    const aa = tool === 'p' ? 2.4 * (1 + 0.15 * up[0]) : (1.3 + 2.4 * pw) * (1 + 0.25 * up[0]);
    const dirW = new THREE.Vector3(0, 0, -1).applyQuaternion(g.camera.quaternion);
    const u = `${g.myId()}-${++this.uid}`;
    const h = { u, rk: this.rk, x: +T.p.x.toFixed(3), y: +T.p.y.toFixed(3), z: +T.p.z.toFixed(3), r: +(rr / this.S).toFixed(4), am: +aa.toFixed(3), tool, pw: +pw.toFixed(2), dx: +dirW.x.toFixed(2), dy: +dirW.y.toFixed(2), dz: +dirW.z.toFixed(2), fos: T.fossil };
    this.combo++; this.comboT = 1.1;
    this.applyHit(h, true);
    g.net.act('fhit', h);
    if (tool === 'p') H.cd = 0.17;
  }

  // un coup (le mien tout de suite, ceux des autres quand l'hôte les renvoie)
  applyHit(h, mine = false) {
    if (h.rk !== this.rk || this.applied.has(h.u)) return false;
    this.applied.add(h.u);
    const crossed = this.carve(h.x, h.y, h.z, h.r, h.am);
    this.log.push([h.u, h.x, h.y, h.z, h.r, h.am]); this.nCasse = crossed.length;
    this.expCache = this.fos.map((f) => (f.s === 0 ? this.exposure(f) : 1));
    this.jDirty = true;
    this.hitFx(h, crossed, mine);
    return true;
  }
  hitFx(h, crossed, mine) {
    const g = this.g, p = this.toWorld(new THREE.Vector3(h.x, h.y, h.z));
    let ci = this.pieceAt(h.x, h.y, h.z); if (ci < 0) ci = crossed[0] ?? this.F.frags[0]?.id ?? 0;
    const pw = h.pw, isPick = h.tool === 'p';
    const mat = MATS[this.fbyId[ci]?.mat ?? 1], snd = mat.snd;
    const tension = this.fhp[ci] > 0 ? 1 - this.fhp[ci] : 1; // plus la roche est près de casser, plus le son monte
    const dir = new THREE.Vector3(h.dx, h.dy, h.dz);
    const nW = this.normalWorld(this.normalAt(h.x, h.y, h.z, new THREE.Vector3(0, 0, -1)));
    if (nW.dot(dir) > 0) nW.copy(dir).negate();
    // son
    if (h.fos >= 0) { A.fossilTock(p); const f = this.fos[h.fos]; if (f) f.glow = Math.max(f.glow, 0.5); } // effleuré : il brille pour prévenir
    else if (isPick) A.pick(p);
    else A.matHit(p, snd, tension, mine ? this.combo : 0);
    if (crossed.length) A.crack(p, snd, crossed.length); // CRACK + cascade de gravillons
    if (this.jellyCovered) { // splotch : la gelée gicle
      A.squelch(p, isPick ? 0.5 : 1);
      for (let k = 0; k < (isPick ? 4 : 12); k++) g.fx.spawn(p.clone().addScaledVector(nW, 0.15), { color: k % 3 ? 0x5fc81e : 0xa0ea4a, size: 0.08 + Math.random() * 0.12, grow: 0.3, life: 0.5 + Math.random() * 0.5, opacity: 0.85, additive: k % 3 === 0, gravity: 9, vel: nW.clone().multiplyScalar(1.5 + Math.random() * 3).add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 2.5, (Math.random() - 0.5) * 3)) });
    }
    const gl = lvl(g.st.fo, 'goulotte'); // la goulotte crache une part des débris dans le chariot
    if (gl && crossed.length && !g.st.fo.ck) for (let k = 0; k < 2 + gl; k++) g.fx.spawn(new THREE.Vector3(CART.x + 0.75, 2.35, CART.z + 0.5), { color: 0x4a4038, size: 0.1 + Math.random() * 0.1, grow: 0.1, life: 0.35, opacity: 1, gravity: 14, vel: new THREE.Vector3(-1 - Math.random(), -0.5, (Math.random() - 0.5) * 0.8) });
    if (!isPick && pw > 0.5) A.chain(this.base.position, pw);
    // éclats : de la couleur de ce qui vient de sauter (sinon de la surface touchée)
    const cols = crossed.length ? crossed : [ci];
    // les morceaux cassés partent avec leur vraie forme, puis des miettes
    for (const c of crossed.slice(0, 24)) {
      const from = this.toWorld(this.cellLocal(c)), out = from.clone().sub(p).normalize();
      const v = nW.clone().multiplyScalar((isPick ? 1.2 : 1.2 + pw * 3) * (0.5 + Math.random())).addScaledVector(out, 1 + Math.random() * 1.5).add(new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 2 + 0.5, (Math.random() - 0.5) * 2));
      this.breakOff(c, v);
    }
    const n = Math.min(34, Math.round((isPick ? 2 : 3 + pw * 4) + crossed.length * 5)); // 4-6 éclats par morceau cassé
    for (let k = 0; k < n; k++) {
      const c = cols[Math.floor(Math.random() * cols.length)];
      const from = crossed.length ? this.toWorld(this.cellLocal(c)) : p.clone();
      const sp = (isPick ? 1.5 : 2 + pw * 4.5) * (0.5 + Math.random());
      const v = nW.clone().multiplyScalar(sp).add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 2.5 + 0.5, (Math.random() - 0.5) * 3));
      const big = !isPick && Math.random() < 0.12 * pw;
      const ch = this.chunk(from, v, ((isPick ? 0.012 : 0.018) + Math.random() * (big ? 0.05 : 0.025)) * Math.sqrt(this.S / 1.25), this.colorOf(c));
      const m = this.fbyId[c]?.mat ?? 1;
      if (ch && m === 4) ch.sc.y *= 0.3; // l'ardoise part en plaques fines
      if (ch && m === 3) { ch.sc.y *= 0.5; ch.v.addScaledVector(nW, 2); } // le grès : éclats plats dans la normale
    }
    // poussière, étincelles, éclair
    const col = this.colorOf(cols[0]);
    const dust = snd === 0 ? 2.2 : snd === 1 ? 1 : 0.5; // la terre fait un gros nuage, l'ardoise presque rien
    for (let k = 0; k < (isPick ? 2 : (4 + pw * 6) * dust); k++) g.fx.spawn(p.clone().addScaledVector(nW, 0.1), { color: col.getHex(), size: (0.25 + pw * 0.25) * (snd === 0 ? 1.4 : 1), grow: 2.4, life: 0.8 + Math.random() * 0.6, opacity: 0.45, vel: nW.clone().multiplyScalar(0.8 + Math.random() * 1.5).add(new THREE.Vector3((Math.random() - 0.5) * 1.2, Math.random() * 0.6, (Math.random() - 0.5) * 1.2)) });
    if (snd === 2 || (isPick && Math.random() < 0.5)) g.fx.sparks(p, isPick ? 4 : 10); // petites étincelles claires sur l'ardoise
    g.fx.spawn(p, { color: 0xffffff, size: isPick ? 0.15 : 0.35 + pw * 0.5, grow: 0.6, life: 0.09, opacity: 0.9, additive: true, vel: new THREE.Vector3() });
    // le rocher bouge sur sa pince
    const L = new THREE.Vector3(p.x - this.base.position.x, 0, p.z - this.base.position.z);
    const imp = (isPick ? 0.05 : 0.3 + pw * 0.6) * Math.min(1, 1.6 / this.S); // un rocher énorme bouge à peine
    const hd = new THREE.Vector3(dir.x, 0, dir.z).normalize();
    this.swing.vz += -hd.x * imp; this.swing.vx += hd.z * imp;
    this.swing.vs += (L.x * hd.z - L.z * hd.x) * imp * 1.6;
    this.swing.vq += isPick ? 0.3 : 1.2 + pw * 2.2;
    this.flashK = Math.max(this.flashK, isPick ? 0.02 : 0.03 + pw * 0.07);
    // ce que je ressens, moi
    const d = g.me.pos.distanceTo(p);
    if (mine) {
      this.stop = isPick ? 0.02 : crossed.length ? 0.04 : 0.03; // arrêt sur image 20 à 40 ms
      this.kick = isPick ? 0.01 : 0.025 + (crossed.length ? 0.015 : 0); this.fovKick = isPick ? 0 : -1.2 - (crossed.length ? 1.2 : 0);
      g.shake = Math.max(g.shake, isPick ? 0.1 : crossed.length ? 0.26 : 0.17); // petite secousse courte
      if (this.combo >= 3 && !isPick) this.comboPop();
    } else g.shake = Math.max(g.shake, Math.max(0, (0.25 + pw * 0.3) * (1 - d / 8)));
    // le mannequin qui a tapé balance son marteau
    const dm = g.dummies.get(h.from); if (dm) dm.foSwing = isPick ? 0.18 : 0.32;
  }

  // ---------- état envoyé par l'hôte ----------
  sync(fo) {
    this.setRock(fo);
    // rattrapage (je viens d'arriver, ou un message s'est perdu) : on applique les coups qui manquent
    if (this.pendingLog) {
      if (this.pendingLog.rk === this.rk) for (const e of this.pendingLog.h) if (!this.applied.has(e[0])) { this.applied.add(e[0]); this.carve(e[1], e[2], e[3], e[4], e[5]); this.log.push(e); }
      this.pendingLog = null; this.expCache = this.fos.map((f) => (f.s === 0 ? this.exposure(f) : 1));
    }
    if (this.phase !== fo.s) { this.onPhase(fo.s, this.phase); this.phase = fo.s; this.phT = 0; }
    // pépites sorties
    for (const i of fo.pp || []) if (!this.pp.has(i)) { this.pp.add(i); this.popGem(i, fo.ppBy?.[i] === this.g.myId()); }
    // fossiles
    (fo.f || []).forEach((e, i) => {
      const f = this.fos?.[i]; if (!f) return;
      const [s, hp, x, z, c] = e;
      if (f.s !== s) this.onFossil(f, s, x, z);
      f.s = s; f.hp = hp; f.x = x; f.z = z; f.c = c;
    });
    // collection du musée
    const col = fo.col || [];
    if (col.length !== this.shelfN) this.drawShelf(col);
    this.money = fo.money || 0;
  }
  onPhase(s, prev) {
    const g = this.g;
    if (s === 'desc') { this.rock.visible = true; this.fall = null; if (prev) this.quake(); }
    if (s === 'livre') { A.thud(this.base.position); if (prev === 'desc') g.hud.pop('Le rocher attend à l\'entrée du tunnel : un grutier au <b>pupitre</b> (balcon) !', 0); }
    if (s === 'pose') A.winch(this.base.position, 1, true);
    if (s === 'ouvre') { A.clawOpen(this.base.position); }
    if (s === 'chute') { this.fall = { y: 0, v: 0, hit: false }; }
    if (s === 'monte') { A.winch(this.base.position, 1.6, true); }
    if (s === 'leve') A.winch(this.base.position, 1, true);
    if (s === 'trappe') { A.thud(new THREE.Vector3(PIT_CX, 0, 0)); g.shake = Math.max(g.shake, 0.2); }
    if (s === 'jeu' && prev === 'pose') { g.shake = Math.max(g.shake, 0.25); A.thud(this.base.position); }
  }
  onFossil(f, s, x, z) {
    const g = this.g;
    if (s === 1 && f.s === 0) {
      // déterré ! il tombe du rocher
      const wp = this.toWorld(new THREE.Vector3(...f.p));
      this.inner.remove(f.mesh); this.root.add(f.mesh); f.mesh.scale.setScalar(FS); f.mesh.position.copy(wp);
      f.fall = { t: 0, from: wp, vy: 1.5 };
      A.freed();
      if (f.t >= TAB0) { A.idolSing(); g.hud.big('TABLETTE SACRÉE !', '#' + new THREE.Color(FOSSILS[f.t].g).getHexString(), 5, `${FOSSILS[f.t].name}<br><b>E</b> pour la ramasser, puis va la poser sur l'autel, aux pieds de la statue`); }
      else g.hud.big('DÉTERRÉ !', '#ffd21a', 2.4, `${FOSSILS[f.t].name} · état ${Math.round(f.hp)} %<br><b>E</b> pour le ramasser, puis va l\'offrir à la statue de Lindomitus`);
      for (let k = 0; k < 18; k++) g.fx.spawn(wp, { color: 0xffe080, size: 0.18, grow: 0.5, life: 0.8, opacity: 1, additive: true, gravity: 4, vel: new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 4, (Math.random() - 0.5) * 4) });
    }
    if (s === 4) {
      // cassé
      const wp = f.mesh.parent === this.root ? f.mesh.position.clone() : this.toWorld(new THREE.Vector3(...f.p));
      f.mesh.visible = false; A.fossilBreak(wp);
      for (let k = 0; k < 30; k++) this.chunk(wp, new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4), 0.02 + Math.random() * 0.03, new THREE.Color(FOSSILS[f.t].g));
      g.hud.big('TRÉSOR CASSÉ…', '#ff6a5a', 2.5, `${FOSSILS[f.t].name} : trop de coups de marteau. Près des trésors, utilise le <b>petit marteau</b> (touche 1).`);
    }
    if (s === 3) f.mesh.visible = false;
    if (s === 5 && f.mesh.parent === this.root) f.mesh.visible = false; // perdu (rocher rappelé) : il part avec les débris
    if (s === 2 || s === 1) f.mesh.visible = true;
  }
  popGem(i, mine) {
    const gm = this.gems?.[i]; if (!gm || gm.out) return;
    gm.out = true;
    const wp = this.toWorld(new THREE.Vector3(...gm.p));
    this.inner.remove(gm.mesh); this.root.add(gm.mesh); gm.mesh.position.copy(wp); gm.mesh.scale.setScalar(this.S * 1.6);
    gm.fly = { t: 0, v: new THREE.Vector3((Math.random() - 0.5) * 2.5, 3.5 + Math.random() * 1.5, (Math.random() - 0.5) * 2.5) };
    A.gem(wp, gm.t);
    for (let k = 0; k < 8; k++) this.g.fx.spawn(wp, { color: GEMS[gm.t].c, size: 0.12, grow: 0.4, life: 0.6, opacity: 1, additive: true, vel: new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 3, (Math.random() - 0.5) * 3) });
    if (mine || this.g.solo) this.moneyPop(`+${gemGain(this.g.st.fo, GEMS[gm.t].v)} ${GEMS[gm.t].name}`, GEMS[gm.t].c);
  }
  drawShelf(col) {
    for (const o of [...this.shelf.children]) { this.shelf.remove(o); }
    col.slice(-24).forEach(([t, hp], k) => {
      const m = fossilMesh(t); const row = Math.floor(k / 8), c = k % 8;
      m.position.set(-3.6 + c * 1.03, 0.45 + row * 1.0, 0); m.scale.setScalar(1.6); m.rotation.set(0.3, 0.6, 0);
      if (hp < 60) m.rotation.z = 0.5;
      this.shelf.add(m);
    });
    this.shelfN = col.length;
  }
  carryingMine() { return (this.fos || []).some((f) => f.s === 2 && f.c === this.g.myId()); }

  // ---------- E ----------
  interact() {
    const g = this.g, me = g.me, id = g.myId();
    const carried = (this.fos || []).find((f) => f.s === 2 && f.c === id);
    if (carried) {
      if (this.nearStatue()) g.net.act('fsell', { i: carried.i });
      else { const f = new THREE.Vector3(-Math.sin(me.yaw), 0, -Math.cos(me.yaw)).multiplyScalar(0.9).add(me.pos); g.net.act('fdrop', { i: carried.i, x: +f.x.toFixed(2), z: +f.z.toFixed(2) }); }
      return true;
    }
    if (this.atP) { g.net.act('fop', { on: 0 }); return true; }
    if (this.nearCrank()) {
      const fo = g.st.fo || {};
      if (fo.ck) { A.nope(); g.hud.big('Le chariot est déjà parti', '#ff9a5a', 1.2); }
      else if ((fo.cart || 0) < cartCap(fo)) { A.nope(); g.hud.big('Le chariot n\'est pas plein', '#ff9a5a', 1.6, `${Math.round(fo.cart || 0)} / ${cartCap(fo)} : remplis-le à la pelle (outil 4)`); }
      else g.net.act('fmanivelle');
      return true;
    }
    if (this.nearPupitre()) { if (g.st.fo.op && g.st.fo.op !== id) { A.nope(); g.hud.big('Pupitre occupé', '#ff9a5a', 1.2); } else g.net.act('fop', { on: 1 }); return true; }
    const fl = this.nearestFloor(); if (fl) { g.net.act('fgrab', { i: fl.i }); return true; }
    const sh = this.nearShop(); if (sh >= 0) { const k = this.shopLine(sh); if (g.st.fo.up[k] >= upMax(g.st.fo, k)) A.nope(); else g.net.act('fbuy', { k }); return true; }
    const cl = this.nearCall(); if (cl >= 0) { g.net.act('fcall', { k: cl }); return true; }
    return false;
  }
  nearPupitre() { const p = this.g.me.pos; return p.y > 2.6 && Math.hypot(p.x - OPS.x, p.z - OPS.z) < 2.2; }
  nearCall() { const p = this.g.me.pos; let b = -1, bd = 1.6; CALL.forEach((s, k) => { const d = Math.hypot(p.x - s.x, p.z - s.z); if (d < bd) { bd = d; b = k; } }); return b; }
  nearStatue(p = this.g.me.pos) { return p.x < -20 && p.x > -28.5 && Math.abs(p.z) < 10.5; }
  nearCounter() { const p = this.g.me.pos; return Math.abs(p.x - COUNTER.x) < 2.8 && p.z > COUNTER.z && p.z - COUNTER.z < 2.2; }
  nearShop() { const p = this.g.me.pos; let b = -1, bd = 2.2; SHOP.forEach((s, k) => { const d = Math.hypot(p.x - s.x, p.z - s.z); if (d < bd) { bd = d; b = k; } }); return b; }
  // la ligne du panneau que je regarde (l'amélioration à acheter)
  shopLine(sh) {
    const cam = this.g.camera, d = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), U = FAM[sh].u;
    const y = d.z > 0.1 ? cam.position.y + d.y / d.z * (SHOP[sh].z + 0.05 - cam.position.z) : 0; // hors du panneau : la ligne la plus proche
    const px = (PAN.y + PAN.h / 2 - y) / PAN.h * 640;
    return U[Math.max(0, Math.min(U.length - 1, Math.floor((px - PAN.l0) / PAN.lh)))];
  }
  nearestFloor() { const p = this.g.me.pos; let b = null, bd = 1.9; for (const f of this.fos || []) { if (f.s !== 1) continue; const d = Math.hypot(p.x - f.x, p.z - f.z); if (d < bd) { bd = d; b = f; } } return b; }

  // ---------- visuels ----------
  visuals(dt, real) {
    const g = this.g, w = this.swing, fo0 = g.st.fo || {};
    // balancement (ressort amorti) + écrasement
    const k = (2 * Math.PI * 1.25) ** 2, c = 2 * 0.13 * 2 * Math.PI * 1.25;
    w.vx += (-k * w.ax - c * w.vx) * dt; w.vz += (-k * w.az - c * w.vz) * dt; w.ax += w.vx * dt; w.az += w.vz * dt;
    const ks = (2 * Math.PI * 0.6) ** 2; w.vs += (-ks * w.sp - 2 * 0.09 * 2 * Math.PI * 0.6 * w.vs) * dt; w.sp += w.vs * dt;
    const kq = (2 * Math.PI * 7) ** 2; w.vq += (-kq * w.sq - 2 * 0.25 * 2 * Math.PI * 7 * w.vq) * dt; w.sq += w.vq * dt;
    this.pivot.rotation.set(w.ax * 0.08, w.sp * 0.25, w.az * 0.08);
    const q = Math.max(-0.08, Math.min(0.08, w.sq * 0.02));
    this.loc.scale.set(this.S * (1 + q * 0.5), this.S * (1 - q), this.S * (1 + q * 0.5));
    this.flashK *= Math.exp(-real * 18); this.rockMat.emissiveIntensity = this.flashK;
    this.syncJelly(fo0); this.updateJellyVis(dt, fo0); this.cartVisuals(real ?? dt, fo0);
    this.majGouttes(dt);
    if (this.jellyU) { this.jellyU.uT.value += dt; this.jellyU.uWob.value = 0.3 + (this.jellyU.uWob.value - 0.3) * Math.exp(-dt * 2.5); }
    this.base.position.y = this.cy + this.clawUp;
    // les blocs qui tremblent
    if (this.wobbling?.size) {
      for (const i of this.wobbling) { this.fwob[i] *= Math.exp(-real * 7); if (this.fwob[i] < 0.01) { this.fwob[i] = 0; this.wobbling.delete(i); } this.setFrag(i, g.t); }
      this.ftex.needsUpdate = true;
    }
    // la pince roule sur le rail (du fond du tunnel jusqu'à la grille), tourne le bloc, le pose
    this.phT += dt;
    const fo = g.st.fo || {};
    const tx = fo.cx ?? 0, tr = fo.cr ?? 0;
    if (this.cxV == null || Math.abs(this.cxV - tx) > 30) { this.cxV = tx; this.crV = tr; }
    const kx = 1 - Math.exp(-dt * 8); this.cxV += (tx - this.cxV) * kx; this.crV += angTo(this.crV, tr) * kx;
    const vx = (this.cxV - (this.prevCx ?? this.cxV)) / Math.max(1e-3, dt); this.prevCx = this.cxV;
    let off = 0, open = 0;
    if (this.phase === 'desc' || this.phase === 'livre') off = LIFT;
    if (this.phase === 'pose') off = LIFT * (1 - ease(this.phT / 0.95));
    if (this.phase === 'ouvre') open = ease(this.phT / 0.6);
    if (this.phase === 'chute') open = 1;
    if (this.phase === 'monte') { open = 1 - ease(this.phT / 1.2); off = 2.5 * ease(this.phT / 1.0); }
    if (this.phase === 'leve') off = LIFT * ease(this.phT / 0.95);
    if (this.phase === 'jette') off = LIFT;
    if (this.phase === 'trappe') { off = LIFT; open = this.phT > 1.3 ? ease((this.phT - 1.3) / 0.5) : 0; if (this.phT > 1.4 && !this.fall) { this.fall = { y: 0, v: 0, hit: false, pit: true }; A.clawOpen(this.base.position); } }
    // les battants de la fosse : ouverts pendant la trappe
    const doors = g.arena?.cath?.pitDoors;
    if (doors) {
      const tgt = this.phase === 'trappe' && this.phT > 0.3 && this.phT < 3.6 ? 1.5 : 0;
      this.doorA = (this.doorA || 0) + (tgt - (this.doorA || 0)) * Math.min(1, dt * (tgt ? 2.2 : 1.6));
      for (const d of doors) d.rotation.x = -d.userData.s * this.doorA;
    }
    this.base.position.set(ROCK.x + this.cxV, this.cy + this.clawUp + off, ROCK.z);
    this.base.rotation.y = this.crV;
    const dv = vx - (this.vxPrev ?? vx); this.vxPrev = vx; if (Math.abs(dv) < 3) w.vz += dv * 0.35; // le bloc se balance quand la pince accélère ou freine
    const tro = g.arena?.cath?.trolley; if (tro) tro.position.x = this.base.position.x;
    const col = this.colliders?.find((c) => c.foRock); if (col) { col.x = this.base.position.x; col.rotY = this.crV; col.y = this.cy + off; }
    if (this.phase === 'livre' || this.phase === 'desc') { this.rumbleT = (this.rumbleT || 0) - dt; if (this.rumbleT <= 0 && Math.abs(vx) > 0.5) { this.rumbleT = 0.5; A.winch(this.base.position, 0.6); } }
    for (const f of this.fingers) f.rotation.x = -0.15 - open * 0.75;
    const top = CEIL - 1.1 - this.base.position.y; this.cable.position.y = 0.62; this.cable.scale.y = Math.max(0.1, top - 0.62);
    // le reste du rocher tombe et éclate
    if (this.fall) {
      const F = this.fall;
      if (!F.hit) {
        F.v += 18 * dt; F.y += F.v * dt; this.rock.position.y = -this.clawUp - F.y;
        const rockBottom = this.cy - F.y - this.R.ay * this.S * 0.85;
        if (F.pit) { if (F.y > 70) { F.hit = true; this.rock.visible = false; } }
        else if (rockBottom <= 0.05) { F.hit = true; this.shatter(); }
      }
    } else this.rock.position.y = -this.clawUp;
    if (this.phase === 'monte' || this.phase === 'vide') this.rock.visible = false;
    // pépites qui volent
    for (const gm of this.gems || []) {
      if (!gm.fly) continue;
      gm.fly.t += dt; gm.fly.v.y -= 9 * dt; gm.mesh.position.addScaledVector(gm.fly.v, dt); gm.mesh.rotation.y += dt * 12;
      if (gm.fly.t > 0.55) { const s = Math.max(0, 1 - (gm.fly.t - 0.55) / 0.25); gm.mesh.scale.setScalar(this.S * 1.6 * s); if (s <= 0) { gm.fly = null; gm.mesh.visible = false; } }
    }
    // fossiles : lueur quand ils apparaissent, chute, posés, portés
    const id = g.myId();
    for (const f of this.fos || []) {
      if (f.s === 0 && this.field) {
        const was = f.exp; f.exp = this.expCache?.[f.i] ?? f.exp;
        if (!f.seen && f.exp >= 0.1) { f.seen = true; f.glow = 1.5; A.reveal(); g.hud.pop(`Trésor en vue : <b>${FOSSILS[f.t].name}</b>`, 0); }
        void was;
      }
      if (f.glow > 0) { f.glow -= dt; const on = f.glow > 0 && Math.sin(f.glow * 12) > 0; f.mesh.traverse((o) => { const e0 = o.userData.e0; if (e0) { o.material.emissive.setHex(on ? FOSSILS[f.t].g : e0[0]); o.material.emissiveIntensity = on ? 1.4 : e0[1]; } }); }
      if (f.halo) { f.halo.visible = f.s === 0; if (f.s === 0) f.halo.material.opacity = (f.t >= 7 ? 0.42 : 0.12) * (0.75 + 0.25 * Math.sin(g.t * 2.2 + f.i)); }
      if (f.s === 1) {
        if (f.fall) {
          const F = f.fall; F.t += dt;
          const k2 = Math.min(1, F.t / 0.7), y0 = F.from.y;
          f.mesh.position.x = F.from.x + (f.x - F.from.x) * ease(k2); f.mesh.position.z = F.from.z + (f.z - F.from.z) * ease(k2);
          const y = y0 + F.vy * F.t - 9 * F.t * F.t; f.mesh.position.y = Math.max(0.12, y);
          f.mesh.rotation.x += dt * 8; f.mesh.rotation.z += dt * 5;
          if (y <= 0.12) { A.thud(f.mesh.position); A.pebble(f.mesh.position, 0.12, 4); g.fx.dust(f.mesh.position, 4); f.fall = null; f.mesh.rotation.set(0, f.mesh.rotation.y, 0); }
        } else { f.mesh.position.set(f.x, 0.14 + Math.sin(g.t * 3 + f.i) * 0.03, f.z); f.mesh.rotation.y += dt * 1.2; }
        f.mesh.scale.setScalar(FS);
      }
      if (f.s === 2) {
        if (f.mesh.parent !== this.root) { f.mesh.removeFromParent(); this.root.add(f.mesh); }
        f.fall = null; const tb = f.t >= TAB0; f.mesh.scale.setScalar(FS * (tb ? 0.42 : 0.7));
        if (f.c === id) { f.mesh.position.copy(new THREE.Vector3(0.05, tb ? -0.42 : -0.32, tb ? -0.95 : -0.75).applyQuaternion(g.camera.quaternion).add(g.camera.position)); if (tb) f.mesh.quaternion.copy(g.camera.quaternion); else f.mesh.rotation.y += dt * 1.5; }
        else { const d = g.dummies.get(f.c); if (d) { f.mesh.position.copy(new THREE.Vector3(0, 1.15, 0.45).applyQuaternion(d.d.group.quaternion).add(d.d.group.position)); } }
      }
    }
    this.updateChunks(dt, g.me.mode === 'foot' ? g.me : null);
    this.updateDebris(dt, g.me.mode === 'foot' ? g.me : null);
    // le marteau change avec les améliorations
    const up = g.st.fo?.up || [0, 0, 0], uk = up.join(',');
    if (uk !== this.hamUpg) {
      this.hamUpg = uk;
      for (const t of this.mart.tetes) t.scale.setScalar(1 + up[1] * 0.15);
      this.hamHeadMat.color.setHex([0x9aa3ad, 0xb8c0c8, 0xd0a060, 0xe0b040, 0xffcf40, 0xffe070, 0x9cff7a, 0x52ff6a, 0x40d8ff, 0xc060ff, 0xff7a2a][up[0]] || 0xffd040);
      this.hamHeadMat.emissive.copy(this.hamHeadMat.color); this.hamHeadMat.emissiveIntensity = 0.12 + 0.12 * Math.min(8, up[0]);
    }
    this.drawShop(fo0); this.drawCall(fo0); this.autelVisuals(fo0);
  }
  // les autres moines tiennent l'outil qu'ils ont choisi (après leur animation de marche)
  dummyPose(dt) {
    for (const [id, d] of this.g.dummies) {
      const D = d.d; if (!D.moine) continue;
      const k = d.tl || 0;
      if (D.outilK !== k) { D.outilK = k; D.outil?.removeFromParent(); D.outil = this.outilPour(D, k); }
      D.outil.visible = !d.pr; this.barre(D, id);
      if (d.pr) { this.prayGlow(D.group.position, dt, id); continue; }
      if (k >= 2) { // jet d'eau, pelle, scanner : tenus à deux mains devant soi
        D.armL.sh.rotation.set(-1.0, 0, -0.5); D.armR.sh.rotation.set(-0.55, 0, 0.12); D.armL.el.rotation.x = -0.35; D.armR.el.rotation.x = -0.95;
      } else if (k === 1 && !(d.foSwing > 0)) { D.armR.sh.rotation.set(-0.5, 0, -0.1); D.armR.el.rotation.x = -1.5; } // la masse sur l'épaule, comme un bâton de pèlerin
      if (d.foSwing > 0) {
        d.foSwing -= dt; const t = 1 - d.foSwing / 0.32;
        D.armR.sh.rotation.set(t < 0.35 ? -2.9 : -2.9 + (t - 0.35) * 3.4, 0, -0.1); D.armR.el.rotation.x = -0.2;
      }
    }
  }
  outilPour(D, k) {
    const o = k < 2 ? (k ? this.mart.masse : this.mart.petit).clone(true) : [this.lance, this.bucketM, this.scanM][k - 2].clone(true);
    o.visible = true; o.traverse((m) => { m.renderOrder = 0; if (m.isMesh) m.castShadow = true; if (m.userData.main) m.visible = false; });
    if (k < 2) { o.rotation.set(Math.PI / 2, 0, 0); o.position.set(0, -0.35, 0.05); D.armR.el.add(o); }
    else { o.rotation.set(k === 3 ? 0.35 : 0, Math.PI, 0); o.position.set(-0.17, k === 4 ? 0.36 : 0.2, 0.42); D.torso.add(o); }
    return o;
  }
  shatter() {
    const g = this.g, c = this.toWorld(new THREE.Vector3(0, 0, 0)); c.y = Math.max(0.4, c.y);
    A.shatter(c); g.shake = Math.max(g.shake, Math.max(0, 1 - g.me.pos.distanceTo(c) / 18));
    // le rocher éclate selon ses lignes de fracture : les gros morceaux s'éparpillent
    const alive = []; for (let i = 0; i < this.nextTex; i++) if (this.fhp[i] > 0 && this.fbyId[i]) alive.push(i);
    for (let k = alive.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [alive[k], alive[j]] = [alive[j], alive[k]]; }
    for (const i of alive.slice(0, 80)) {
      const p = this.toWorld(this.cellLocal(i)), out = p.clone().sub(c).setY(0).normalize();
      this.breakOff(i, out.multiplyScalar(1.5 + Math.random() * 4).add(new THREE.Vector3(0, 0.5 + Math.random() * 3, 0)));
    }
    for (const i of alive.slice(80, 240)) {
      const p = this.toWorld(this.cellLocal(i)), out = p.clone().sub(c).setY(0).normalize();
      this.chunk(p, out.multiplyScalar(2 + Math.random() * 5).add(new THREE.Vector3(0, 1 + Math.random() * 4, 0)), 0.04 + Math.random() * 0.05, this.colorOf(i));
    }
    for (let k = 0; k < 14; k++) g.fx.spawn(c.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, 0, (Math.random() - 0.5) * 2)), { color: 0xd8c8a8, size: 1.2, grow: 3, life: 1.6 + Math.random(), opacity: 0.5, vel: new THREE.Vector3((Math.random() - 0.5) * 3, 0.5 + Math.random(), (Math.random() - 0.5) * 3) });
    this.rock.visible = false; this.rockGone = true;
    for (const gm of this.gems || []) if (!gm.out) { gm.out = true; gm.mesh.visible = false; }
  }

  // la vue : petit recul et zoom au moment du coup
  cameraFx(cam, dt) {
    if (this.kick > 0.0005) { cam.rotateX(this.kick); this.kick *= Math.exp(-dt * 16); }
    this.fovKick *= Math.exp(-dt * 10);
    return this.fovKick;
  }

  // ---------- interface ----------
  makeHud() {
    if (!document.getElementById('fo-style')) {
      const css = document.createElement('style'); css.id = 'fo-style';
      css.textContent = `#fohud{position:fixed;left:12px;top:12px;z-index:6;pointer-events:none;font:700 13px Arial,sans-serif;color:#eee;background:#0007;padding:10px 12px;border-radius:10px;min-width:220px;text-shadow:0 1px 2px #000}
#fohud .money{font:900 30px Arial;color:#ffd21a}#fohud .fl{margin-top:6px;line-height:1.5}#fohud .fl span{display:block;white-space:nowrap}#fohud .quest{margin-top:8px;padding-top:8px;border-top:1px solid #fff3;line-height:1.45;max-width:250px;font-weight:400}#fohud .quest>div:first-child{font-size:11px;letter-spacing:1px;color:#e3b544;font-weight:700}#fohud .pts{display:flex;gap:5px;margin:4px 0}#fohud .pts i{font:700 13px Georgia,serif;width:24px;text-align:center;background:#0008;border-radius:3px;padding:2px 0}#fohud .bar{height:5px;background:#0009;border-radius:3px;margin-top:5px;overflow:hidden}#fohud .bar u{display:block;height:100%}
#fo-tools{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:6;pointer-events:none;display:flex;gap:6px;font:700 12px Arial,sans-serif}#fo-tools div{background:#000a;color:#bbb;padding:6px 10px;border-radius:8px;border:2px solid #333;white-space:nowrap}#fo-tools div.on{color:#ffd21a;border-color:#ffd21a;background:#2a2010cc}#fo-tools b{color:#fff;margin-right:4px}
#fo-cross{position:fixed;left:50%;top:50%;width:46px;height:46px;margin:-23px 0 0 -23px;z-index:6;pointer-events:none}
#fo-cross svg{width:100%;height:100%}#fo-cross .cb{position:absolute;top:52px;left:50%;transform:translateX(-50%);font:900 italic 22px Arial;color:#ffd21a;text-shadow:0 2px 0 #000;white-space:nowrap}
#fo-card{position:fixed;left:50%;top:16%;transform:translateX(-50%) rotate(-2deg);z-index:7;pointer-events:none;background:#f4ecd8;color:#2a2014;border:4px solid #2a2014;border-radius:8px;padding:14px 26px;font:700 18px Georgia,serif;text-align:center;box-shadow:0 10px 30px #0008;transition:opacity .4s}
#fo-card h3{margin:0 0 4px;font:900 26px Georgia,serif}#fo-card .v{font:900 40px Arial;color:#0a7a2a}#fo-card .stamp{position:absolute;right:-18px;top:-16px;transform:rotate(14deg);border:4px solid #c01818;color:#c01818;font:900 24px Arial;padding:2px 10px;border-radius:6px;background:#f4ecd8cc}
.fo-money{position:fixed;left:50%;top:44%;z-index:7;pointer-events:none;font:900 italic 24px Arial;text-shadow:0 2px 0 #000;animation:fomon 1.1s ease-out forwards;white-space:nowrap}
@keyframes fomon{0%{transform:translate(-50%,0) scale(.6);opacity:0}15%{transform:translate(-50%,-14px) scale(1.15);opacity:1}100%{transform:translate(-50%,-90px) scale(1);opacity:0}}`;
      document.head.appendChild(css);
    }
    const el = document.createElement('div'); el.id = 'fohud'; document.body.appendChild(el);
    const cr = document.createElement('div'); cr.id = 'fo-cross';
    cr.innerHTML = '<svg viewBox="0 0 46 46"><circle cx="23" cy="23" r="3" fill="#fff" stroke="#000" stroke-width="1"/><circle class="ring" cx="23" cy="23" r="15" fill="none" stroke="#fff" stroke-width="2" opacity=".5"/><circle class="chg" cx="23" cy="23" r="19" fill="none" stroke="#ffd21a" stroke-width="4" stroke-dasharray="0 200" transform="rotate(-90 23 23)"/></svg><div class="cb"></div>';
    document.body.appendChild(cr);
    const tb = document.createElement('div'); tb.id = 'fo-tools'; document.body.appendChild(tb);
    const cd = document.createElement('div'); cd.id = 'fo-card'; cd.style.opacity = 0; document.body.appendChild(cd);
    document.getElementById('cross')?.classList.add('hidden');
    this.g.hud.big('GLOIRE À LINDOMITUS', '#ffd21a', 6, 'Le rocher arrive du fond du tunnel : un grutier au <b>pupitre</b> (balcon) l\'amène sur la grille.<br><b>Clic gauche</b> = utiliser l\'outil · <b>1 à 5</b> = changer d\'outil<br>Offrez les trésors (<b>E</b>) à la statue · vendez les débris au <b>CHARIOT</b> (pelle, outil 4).<br>Retrouvez les <b>5 tablettes sacrées</b> (quête en haut à gauche).');
  }
  moneyPop(txt, color = 0xffd21a) {
    const e = document.createElement('div'); e.className = 'fo-money';
    e.style.color = '#' + new THREE.Color(color).getHexString(); e.style.marginLeft = `${(Math.random() - 0.5) * 120}px`;
    e.textContent = txt; document.body.appendChild(e); setTimeout(() => e.remove(), 1200);
  }
  comboPop() {
    const e = document.querySelector('#fo-cross .cb'); if (!e) return;
    e.textContent = `COMBO ×${this.combo}`; e.style.fontSize = `${Math.min(40, 18 + this.combo * 1.5)}px`;
  }
  card(m) {
    const e = document.getElementById('fo-card'); if (!e) return;
    const F = FOSSILS[m.type];
    e.innerHTML = `<div class="stamp">VENDU</div><h3>${F.name}</h3>État : <b>${m.hp} %</b> · Rocher n°${m.n}<br><span class="v">+${fmtM(m.value)} 💰</span><br><small>vendu par ${String(m.name || '').replace(/[<>&]/g, '')}</small>`;
    e.style.opacity = 1; clearTimeout(this.cardT); this.cardT = setTimeout(() => { e.style.opacity = 0; }, 3800);
    A.cash(m.value >= 800);
    this.flare = 3.5; A.idolSing(); // les yeux de Lindomitus s'illuminent
    this.quake();
  }
  // une tablette posée sur l'autel
  onTab(m) {
    const g = this.g, T = TABS[m.k], c = '#' + new THREE.Color(T.c).getHexString();
    g.hud.big(`TABLETTE ${ROMAIN[m.k]} / V`, c, 8, `<b>${T.name}</b><br><i>${T.verset}</i><br>Offrande : <b>+${fmtM(m.don)} 💰</b>${m.e > 1 ? '' : ` · Débloqué : <b>${T.ouvre}</b>`}`);
    this.gerbe(STELES[m.k], T.c, 50); this.flare = 6; A.idolSing(); A.cash(true); this.quake();
  }
  // la tâche est faite : la tablette s'éveille dans la roche
  onEveil(m) {
    const T = TABS[m.k]; A.reveal();
    this.g.hud.big('UNE TABLETTE S\'ÉVEILLE', '#' + new THREE.Color(T.c).getHexString(), 6, `La <b>${T.name}</b> dort dans le prochain rocher <b>${SIZES[T.size].name}</b>.<br>Commande-le près du tunnel !`);
  }
  // les 5 tablettes et la grande prière : une nouvelle ère
  onEre(m) {
    const g = this.g;
    g.hud.big(`ÈRE ${m.e}`, '#ffd21a', 11, `Lindomitus a entendu son nom. Les tablettes retournent dans la roche.<br><b>Tous les gains sont doublés</b>, mais la pierre est plus dure.<br>Tu gardes ton argent et tes améliorations, et de nouveaux niveaux sont ouverts.`);
    STELES.forEach((s, k) => this.gerbe(s, TABS[k].c, 40)); this.flare = 11; A.idolSing(); A.cash(true); this.quake();
    if (this.praying) this.setPray(false);
  }
  gerbe(s, color, n) { for (let k = 0; k < n; k++) this.g.fx.spawn(new THREE.Vector3(s.x + 0.4, s.y + 1.2 + Math.random(), s.z + (Math.random() - 0.5)), { color, size: 0.2 + Math.random() * 0.2, grow: 0.4, life: 1.5 + Math.random(), opacity: 1, additive: true, vel: new THREE.Vector3(Math.random() * 1.5, 2 + Math.random() * 5, (Math.random() - 0.5) * 2) }); }
  // ma vie (cachée quand elle est pleine)
  vieHtml(fo) {
    const id = this.g.myId(), v = vie(fo, id), ko = epuise(fo, id); if (v >= VIE) return '';
    return `<div style="margin-top:6px">${ko ? '<b style="color:#ff5a4a">ÉPUISÉ</b> · prie (G)' : 'Vie'} ${Math.ceil(v)} / ${VIE}<div class="bar"><u style="width:${Math.ceil(v)}%;background:${ko ? '#ff4030' : v < 50 ? '#ffb030' : '#52ff6a'}"></u></div></div>`;
  }
  // la quête en cours, en quelques lignes
  questHtml(fo) {
    const q = fo.q; if (!q) return '';
    const css = (k) => '#' + new THREE.Color(TABS[k].c).getHexString();
    const pts = TABS.map((T, k) => `<i style="color:${k < q.k ? css(k) : '#666'}${k === q.k ? ';outline:1px solid ' + css(k) : ''}">${ROMAIN[k]}</i>`).join('');
    let t;
    if (q.k >= 5) t = `<b>La grande prière</b><br>À genoux (G) devant l'autel, tous ensemble<div class="bar"><u style="width:${Math.round((fo.cer || 0) / CEREMONIE * 100)}%;background:#ffd040"></u></div>`;
    else {
      const T = TABS[q.k], nd = besoin(fo), c = Math.min(nd, Math.floor(q.c));
      t = `<b style="color:${css(q.k)}">${T.name}</b><br>` + (!q.r ? `${T.t} : <b>${c} / ${nd}${T.unit ? ' ' + T.unit : ''}</b><div class="bar"><u style="width:${Math.round(q.c / nd * 100)}%;background:${css(q.k)}"></u></div>`
        : fo.tab === q.k && !['monte', 'vide'].includes(fo.s) ? 'Elle est dans CE rocher : déterre-la et pose-la sur l\'autel' : `Commande un rocher <b>${SIZES[T.size].name}</b> : elle est dedans`);
    }
    return `<div class="quest"><div>QUÊTE DES 5 TABLETTES${ere(fo) > 1 ? ` · ÈRE ${ere(fo)}` : ''}</div><div class="pts">${pts}</div>${t}</div>`;
  }
  hud(st) {
    const fo = st.fo, el = document.getElementById('fohud'); if (!el || !fo) return;
    const ico = (f) => f.s === 3 ? '💰' : f.s === 5 ? '—' : f.s === 4 ? '✖' : f.s === 2 ? '✋' : f.s === 1 ? '⬇' : f.seen ? '👁' : '❔';
    const fl = (this.fos || []).map((f) => `<span>${ico(f)} ${f.seen || f.s ? FOSSILS[f.t].name : 'Trésor caché'}${f.s === 0 && f.seen ? ` · ${Math.round(f.hp)} %` : ''}${f.s === 1 ? ' (par terre)' : ''}</span>`).join('');
    const html = `<div>ROCHER N°${fo.n} · ${SIZES[fo.size ?? 0].name} · ${STRUCTS[this.R?.struct ?? 0]}</div><div class="money">${fmtM(fo.money)} 💰</div><div class="fl">${fl}</div>${this.vieHtml(fo)}${this.questHtml(fo)}`;
    if (el._h !== html) { el.innerHTML = html; el._h = html; }
    // viseur : anneau quand le rocher est à portée, rouge sur un fossile, jauge de charge
    const T = this.cible ? { fossil: 0 } : this.target, ring = document.querySelector('#fo-cross .ring'), chg = document.querySelector('#fo-cross .chg');
    if (ring) { ring.setAttribute('stroke', T ? (T.fossil >= 0 ? '#ff4a3a' : '#ffffff') : '#ffffff'); ring.setAttribute('opacity', T ? 1 : 0.25); }
    if (chg) { const k = 0; chg.setAttribute('stroke-dasharray', `${(k * 119.4).toFixed(1)} 200`); chg.setAttribute('stroke', k >= 1 ? '#ff5a1a' : '#ffd21a'); }
    if (this.combo < 3) { const cb = document.querySelector('#fo-cross .cb'); if (cb && cb.textContent) cb.textContent = ''; }
    document.getElementById('fo-cross')?.classList.toggle('hidden', this.g.me.mode !== 'foot' || this.praying);
    const tb = document.getElementById('fo-tools');
    if (tb) {
      const names = ['Petit marteau', lvl(fo, 'masse') ? 'Grosse masse' : '', 'Jet d\'eau', `Pelle ${Math.round(this.bucket)}/${pelleCap(fo)}`, ...(lvl(fo, 'scanner') ? ['Scanner'] : [])];
      const th = this.atP || this.praying || this.g.me.mode !== 'foot' ? '' : names.map((n, k) => !n ? '' : `<div class="${k === this.tool ? 'on' : ''}"><b>${k + 1}</b>${n}</div>`).join('');
      if (tb._h !== th) { tb.innerHTML = th; tb._h = th; }
    }
  }
  prompt() {
    const id = this.g.myId(), fo = this.g.st.fo || {};
    if (this.atP) {
      const d = Math.abs(fo.cx ?? 0);
      if (this.phase === 'livre') return d < 2.5 ? '<b>PUPITRE</b> · au-dessus de la grille ! <b>Clic gauche</b> : POSER le rocher · Q/D : tourner · E : quitter' : `<b>PUPITRE</b> · <b>Z/S</b> : rouler sur le rail (grille dans ${Math.round(d)} m) · <b>Q/D</b> : tourner le bloc · E : quitter`;
      if (this.phase === 'jeu') return '<b>PUPITRE</b> · <b>Q/D</b> : tourner le bloc pendant qu\'on tape · <b>double clic</b> : soulever le rocher (pour le jeter dans la fosse) · E : quitter';
      if (this.phase === 'jette') { const dp = Math.abs(fo.cx - PIT_CX); return dp < 2.5 ? '<b>PUPITRE</b> · au-dessus de la FOSSE ! <b>Clic gauche</b> : ouvrir la trappe et le jeter · E : quitter' : Math.abs(fo.cx) < 2.5 ? '<b>PUPITRE</b> · au-dessus de la grille : <b>clic gauche</b> pour le reposer · <b>Z</b> : vers la fosse' : `<b>PUPITRE</b> · <b>Z/S</b> : rouler sur le rail (fosse dans ${Math.round(dp)} m, côté statue) · Q/D : tourner`; }
      return '<b>PUPITRE</b> · la pince est occupée… · E : quitter';
    }
    if (this.nearPupitre()) return fo.op && fo.op !== id ? 'Pupitre occupé par un autre grutier' : '<b>E</b> : prendre les commandes de la pince';
    const carried = (this.fos || []).find((f) => f.s === 2 && f.c === id);
    if (carried?.t >= TAB0) return this.nearStatue() ? `<b>E</b> : POSER la ${FOSSILS[carried.t].name} sur l'autel` : `Tu portes la <b>${FOSSILS[carried.t].name}</b> · va la poser sur l'<b>autel</b>, aux pieds de la statue (E = poser par terre)`;
    if (carried) return this.nearStatue() ? `<b>E</b> : OFFRIR ${FOSSILS[carried.t].name.toLowerCase()} à Lindomitus (état ${Math.round(carried.hp)} %)` : `Tu portes : <b>${FOSSILS[carried.t].name}</b> · va l'offrir à la <b>statue de Lindomitus</b> (E = poser)`;
    const fl = this.nearestFloor(); if (fl) return `<b>E</b> : ramasser ${FOSSILS[fl.t].name.toLowerCase()}`;
    if (this.praying && vie(fo, id) < VIE) return 'Tu pries : tes forces reviennent… · <b>G</b> : te relever';
    if (this.praying) return this.nearStatue() ? 'Tu pries <b>Lindomitus</b>… · <b>G</b> : te relever' : 'Tu pries <b>Lindomitus</b>, mais de loin : la quête demande de prier devant la statue · <b>G</b> : te relever';
    if (this.nearCrank()) { const c = Math.round(fo.cart || 0); return fo.ck ? 'Le chariot part chez Lindomitus…' : c >= cartCap(fo) ? '<b>E</b> : tourner la MANIVELLE et envoyer le chariot (<b>' + fmtM(cartGain(fo)) + ' 💰</b>)' : `Manivelle du chariot · il faut d'abord le remplir (${c} / ${cartCap(fo)})`; }
    if (this.tool === 3) return this.bucket > 0 && this.nearCart() ? `<b>Clic gauche</b> : verser la pelle dans le chariot (${Math.round(fo.cart || 0)} / ${cartCap(fo)})` : `Pelle : <b>${Math.round(this.bucket)} / ${pelleCap(fo)}</b> · <b>clic gauche</b> près des morceaux par terre, puis verse-les dans le <b>chariot</b> (mur sud)`;
    if (this.tool === 4) return 'Scanner : approche-toi de la paroi et <b>clic gauche</b> : les artefacts proches s\'allument à travers la pierre (portée ' + scanR(fo).toFixed(1).replace('.', ',') + ' m, fais le tour du rocher)';
    if (this.tool === 2 && this.phase !== 'monte') return 'Jet d\'eau : <b>clic gauche</b> maintenu sur la gelée verte pour la décoller';
    const sh = this.nearShop();
    if (sh >= 0) {
      const k = this.shopLine(sh), lv = fo.up[k] || 0, U = UPG[k];
      if (!upOuvert(fo, k)) return `🔒 <b>${U.name}</b> : ${upCondition(k)}`;
      return lv >= upMax(fo, k) ? `${U.name} : niveau max ! · regarde une autre ligne du panneau` : `<b>E</b> : acheter <b>${U.name}</b> niveau ${lv + 1} (${U.desc}) pour <b>${fmtM(upPrice(k, lv))} 💰</b> · regarde une autre ligne pour changer`;
    }
    const cl = this.nearCall(); if (cl >= 0 && !rockOuvert(fo, cl)) return `🔒 Rocher <b>${SIZES[cl].name}</b> : pose d'abord la tablette ${ROMAIN[cl - 1]} sur l'autel, aux pieds de la statue`;
    if (cl >= 0) return (this.phase === 'vide' || this.phase === 'monte') && fo.next == null ? `<b>E</b> : commander un rocher <b>${SIZES[cl].name}</b> (${rockPrice(fo, cl) ? fmtM(rockPrice(fo, cl)) + ' 💰' : 'gratuit'}${cl >= 3 ? ', relique garantie' : ''}${tabletteDans(fo, cl) >= 0 ? ', <b>la tablette est dedans !</b>' : ''})` : '<span class="warn">Un rocher est déjà en cours : finis-le, ou le grutier le jette dans la fosse près de la statue.</span>';
    if (this.nearStatue() && (fo.q?.k === 5 || (fo.q?.k === 3 && !fo.q.r))) return '<b>G</b> : t\'agenouiller et prier <b>Lindomitus</b>' + (fo.q.k === 5 ? ' (tous ensemble)' : '');
    if (this.fos?.[this.target?.fossil]?.t >= TAB0) return 'La <b>tablette sacrée</b> ! Elle ne craint pas les coups : dégage la pierre autour.';
    if (this.target?.fossil >= 0) return '<span class="warn">Attention, c\'est le fossile ! La masse l\'abîme, prends le <b>petit marteau</b> (touche 1).</span>';
    if (this.phase === 'desc') return 'Le nouveau rocher arrive du fond du tunnel…';
    if (this.phase === 'livre') return fo.op ? 'Le grutier amène le rocher…' : 'Le rocher attend sous la pince : il faut un grutier au <b>pupitre</b> (balcon, grand escalier) pour l\'amener sur la grille';
    if (this.phase === 'monte') return fo.next != null ? 'La pince repart chercher le rocher commandé au fond du tunnel…' : 'La pince repart au fond du tunnel…';
    if (this.phase === 'vide') return 'Plus de rocher : commande-en un avec les boutons jaunes près du tunnel (le PETIT est gratuit)';
    if (this.phase === 'leve' || this.phase === 'jette') return 'Le grutier a soulevé le rocher…';
    if (this.phase === 'trappe') return 'La trappe s\'ouvre : le rocher part dans le noir !';
    return '';
  }
  drawShop(fo) {
    const near = this.nearShop();
    this.shopSigns.forEach((s, k) => {
      const F = FAM[k], sel = near === k ? this.shopLine(k) : -1;
      const L = F.u.map((u) => { const lv = fo.up?.[u] || 0, max = upMax(fo, u); return { u, lv, max, ok: upOuvert(fo, u), p: upPrice(u, lv), riche: this.money >= upPrice(u, lv) }; });
      const key = sel + '|' + L.map((l) => `${l.lv},${l.max},${+l.ok},${+l.riche}`).join('|');
      if (s.key === key) return; s.key = key;
      const g = s.c.getContext('2d'), w = s.c.width, h = s.c.height;
      g.fillStyle = '#1a1520'; g.fillRect(0, 0, w, h); g.strokeStyle = F.c; g.lineWidth = 12; g.strokeRect(6, 6, w - 12, h - 12);
      g.textBaseline = 'alphabetic'; g.textAlign = 'center'; g.fillStyle = F.c; g.font = '700 52px Georgia, serif'; g.fillText(F.name, w / 2, 70);
      L.forEach((l, i) => {
        const U = UPG[l.u], y = PAN.l0 + i * PAN.lh;
        if (l.u === sel) { g.fillStyle = '#3a2f18'; g.fillRect(18, y + 2, w - 36, PAN.lh - 6); g.strokeStyle = '#ffd21a'; g.lineWidth = 4; g.strokeRect(20, y + 4, w - 40, PAN.lh - 10); }
        g.textAlign = 'left'; g.fillStyle = l.ok ? '#e8d6a8' : '#777'; g.font = '700 34px Georgia, serif'; g.fillText(U.name, 38, y + 38);
        g.font = '700 24px Arial'; g.fillStyle = l.ok ? '#bcd' : '#666'; g.fillText(U.desc, 38, y + 68);
        const bw = Math.min(40, 420 / l.max); for (let j = 0; j < l.max; j++) { g.fillStyle = j < l.lv ? '#ffd21a' : '#334'; g.fillRect(38 + j * bw, y + 80, bw - 6, 14); }
        g.textAlign = 'right'; g.font = '900 42px Arial'; g.fillStyle = !l.ok ? '#888' : l.lv >= l.max ? '#6ae04a' : l.riche ? '#ffd21a' : '#ff6a5a';
        g.fillText(!l.ok ? upCondition(l.u, true) : l.lv >= l.max ? 'MAX' : `${fmtM(l.p)} 💰`, w - 36, y + 64);
      });
      s.tex.needsUpdate = true;
    });
  }
  // les panneaux des boutons « commander un rocher » : prix, cadenas, tablette cachée dedans
  drawCall(fo) {
    this.callSigns.forEach((s, k) => {
      const ok = rockOuvert(fo, k), p = rockPrice(fo, k), tb = tabletteDans(fo, k), key = `${+ok}|${p}|${tb}`;
      if (s.key === key) return; s.key = key;
      const g = s.c.getContext('2d'), w = s.c.width, h = s.c.height;
      g.fillStyle = '#231e1c'; g.fillRect(0, 0, w, h); g.strokeStyle = tb >= 0 ? '#' + new THREE.Color(TABS[tb].c).getHexString() : '#8a6a2a'; g.lineWidth = tb >= 0 ? 16 : 8; g.strokeRect(6, 6, w - 12, h - 12);
      g.textAlign = 'center'; g.fillStyle = ok ? '#e8d6a8' : '#777'; g.font = '700 44px Georgia, serif'; g.fillText(tb >= 0 ? `TABLETTE ${ROMAIN[tb]}` : 'ROCHER', w / 2, 56);
      g.fillStyle = ok ? '#e3b544' : '#777'; g.font = '700 74px Georgia, serif'; g.fillText(SIZES[k].name, w / 2, 136);
      g.font = '700 50px Georgia, serif'; g.fillStyle = !ok ? '#999' : p ? '#ff8a6a' : '#7dff6a'; g.fillText(!ok ? `🔒 Tablette ${ROMAIN[k - 1]}` : p ? `${fmtM(p)} 💰` : 'GRATUIT', w / 2, 198);
      s.tex.needsUpdate = true;
      this.callBtns[k].material.emissiveIntensity = ok ? 1 : 0;
    });
  }

  // ======================= l'hôte =======================
  // sv : la partie sauvegardée à reprendre (ou rien)
  static init(seed, sv = null) {
    const fo = { s: 'desc', t: 0, n: 1, size: 0, seed, money: 0, up: UPG.map(() => 0), f: null, pp: [], ppBy: {}, col: [], cx: 64, cr: Math.PI / 2, op: 0, idle: 0, jh: [], cart: 0, era: 1, q: { k: 0, c: 0, r: 0 }, cer: 0 };
    if (sv) Object.assign(fo, { money: sv.money || 0, up: upSauves(sv), n: sv.n || 1, size: sv.size || 0, col: sv.col || [], cart: sv.cart || 0, era: sv.era || 1, q: { ...sv.q }, earned: sv.earned || 0 });
    return FossilMode.graver(fo);
  }
  // ce qui est fixé à l'arrivée d'un rocher : la tablette cachée, les trésors en plus, son ère
  static graver(fo) { fo.tab = tabletteDans(fo, fo.size); fo.lk = lvl(fo, 'chance'); fo.re = ere(fo); return fo; }
  // un pas de la quête en cours
  quete(fo, quoi, n = 1) {
    const q = fo.q, T = TABS[q.k]; if (!T || q.r || T.q !== quoi) return;
    q.c = +(q.c + n).toFixed(2);
    if (q.c >= besoin(fo)) { q.c = besoin(fo); q.r = 1; this.g.net.broadcast('feveil', { k: q.k }); this.g.sayAll('fo_eveil'); }
  }
  // combien de moines prient devant la statue, et combien sont là
  prieurs() {
    const g = this.g; let n = this.praying && this.nearStatue() ? 1 : 0;
    if (g.solo) return { n, tous: n === 1 };
    const on = g.net.roster.filter((p) => p.online !== false);
    for (const p of on) { const d = p.id === g.myId() ? null : g.dummies.get(p.id); if (d?.pr && d.target && this.nearStatue(d.target)) n++; }
    return { n, tous: n >= on.length };
  }
  hostEnsure(fo) {
    this.setRock(fo);
    if (!fo.f) fo.f = this.R.fos.map(() => [0, 100, 0, 0, 0]);
  }
  hostTick(fo, dt) {
    this.hostEnsure(fo);
    fo.t += dt;
    const g = this.g;
    if (fo.cx == null) { fo.cx = 0; fo.cr = 0; fo.op = 0; fo.idle = 0; }
    if (fo.jx && !fo.jxc) { fo.jxc = 1; this.quete(fo, 'gelee'); }
    // la prière : la tâche de la tablette IV, puis la grande prière quand les 5 sont posées
    if (fo.q.k === 3 && !fo.q.r) { const { n } = this.prieurs(); if (n) this.quete(fo, 'priere', n * dt); }
    if (fo.q.k >= 5) {
      const { tous } = this.prieurs(); fo.cer = +Math.max(0, (fo.cer || 0) + (tous ? dt : -dt * 2)).toFixed(3);
      if (fo.cer >= CEREMONIE) { fo.cer = 0; fo.era = ere(fo) + 1; fo.q = { k: 0, c: 0, r: 0 }; g.net.broadcast('fere', { e: fo.era }); g.sayAll('fo_ere'); sauver(fo); }
    }
    // sauvegarde toutes les 4 s, chez celui qui a créé la partie
    if (g.foSave && (this.svT = (this.svT || 0) - dt) <= 0) { this.svT = 4; sauver(fo); }
    // la prière soigne
    for (const id of Object.keys(fo.vie || {})) {
      if (!(+id === g.myId() ? this.praying : g.dummies.get(+id)?.pr)) continue;
      const v = fo.vie[id] + SOIN * dt; if (v >= VIE) delete fo.vie[id]; else fo.vie[id] = +v.toFixed(2);
      if (v >= REVIENT && fo.ko?.[id]) delete fo.ko[id];
    }
    // le grutier est-il toujours là ?
    if (fo.op && !g.solo && !g.net.roster.some((p) => p.id === fo.op && p.online !== false)) fo.op = 0;
    const C = this.ctl && performance.now() - this.ctl.at < 600 ? this.ctl : { mx: 0, mz: 0 };
    const opOn = !!fo.op;
    // le rocher sort du noir et vient jusqu'à l'entrée du tunnel
    if (fo.s === 'desc') { fo.cx = Math.max(MOUTH, fo.cx - 9 * grueV(fo) * dt); if (fo.cx <= MOUTH) { fo.s = 'livre'; fo.t = 0; fo.idle = 0; g.sayAll('fo_attend'); } }
    // il attend le grutier ; personne au pupitre : la pince le livre toute seule
    if (fo.s === 'livre') {
      if (opOn) {
        fo.idle = 0; fo.auto = 0;
        fo.cx = Math.max(-3, Math.min(MOUTH + 6, fo.cx - C.mz * 7 * grueV(fo) * dt)); // Z : vers la grille (vers -x)
        fo.cr = (fo.cr - C.mx * 1.0 * dt) % (Math.PI * 2);
      } else {
        fo.idle += dt; // (Thomas : la pince ne livre jamais toute seule, il faut un grutier au pupitre)
      }
    }
    // le grutier a soulevé le rocher : il le promène sur le rail (vers la fosse, ou le repose sur la grille)
    if (fo.s === 'leve' && fo.t > 1.0) { fo.s = 'jette'; fo.t = 0; }
    if (fo.s === 'jette') {
      if (opOn) { fo.cx = Math.max(PIT_CX - 2, Math.min(MOUTH, fo.cx - C.mz * 7 * grueV(fo) * dt)); fo.cr = (fo.cr - C.mx * 1.0 * dt) % (Math.PI * 2); }
      else if (fo.t > 20) { fo.s = 'pose'; fo.t = 0; } // plus de grutier : il revient tout seul sur la grille
    }
    // la trappe : la grille s'ouvre, la pince lâche, le rocher tombe dans le noir
    if (fo.s === 'trappe') {
      fo.cx += (PIT_CX - fo.cx) * Math.min(1, dt * 4); const d = angTo(fo.cr, 0); fo.cr += Math.sign(d) * Math.min(Math.abs(d), 1.5 * dt);
      if (fo.t > 4.2) { fo.s = 'monte'; fo.t = 0; }
    }
    // il descend sur la grille
    if (fo.s === 'pose') { fo.cx *= Math.exp(-dt * 6); if (fo.t > 1.0) { fo.cx = 0; fo.s = 'jeu'; fo.t = 0; fo.auto = 0; } }
    // pendant qu'on tape, le grutier peut tourner le bloc
    if (fo.s === 'jeu' && opOn && C.mx) fo.cr = (fo.cr - C.mx * 0.6 * dt) % (Math.PI * 2);
    if (fo.s === 'jeu' && fo.f.length && fo.f.every((e) => e[0] >= 3 && e[0] !== 2)) { fo.s = 'ouvre'; fo.t = 0; g.sayAll('fo_fin'); }
    if (fo.s === 'ouvre' && fo.t > 1.0) {
      fo.s = 'chute'; fo.t = 0;
      // les pépites restantes sont ramassées dans les débris
      let bonus = 0; this.R.gems.forEach((gm, i) => { if (!fo.pp.includes(i)) bonus += gemGain(fo, GEMS[gm.t].v); });
      if (bonus) { fo.money += bonus; fo.bonus = bonus; }
    }
    if (fo.s === 'chute' && fo.t > 2.4) { fo.s = 'monte'; fo.t = 0; }
    if (fo.s === 'monte' && fo.t > 1.0) fo.cx = Math.min(TUN_X, fo.cx + 20 * grueV(fo) * dt); // la pince vide repart chercher le suivant au fond du tunnel
    if (fo.s === 'monte' && fo.cx >= TUN_X && fo.next == null) { fo.s = 'vide'; fo.t = 0; }
    if (fo.s === 'vide' && fo.next != null) { fo.s = 'monte'; fo.cx = TUN_X; }
    if (fo.s === 'monte' && fo.cx >= TUN_X && fo.next != null) {
      fo.cr = Math.PI / 2; // dans le tunnel le rocher passe dans le sens de la longueur
      fo.n++; fo.seed = 1 + Math.floor(Math.random() * 1e9); fo.size = fo.next; fo.next = null; fo.s = 'desc'; fo.t = 0; fo.pp = []; fo.ppBy = {}; fo.f = null; fo.bonus = 0; fo.jh = []; fo.jx = 0; fo.jxc = 0; FossilMode.graver(fo);
      this.hostEnsure(fo);
      g.sayAll('fo_rocher', String(fo.n));
    }
    // le chariot envoyé : il part dans l'encoche, Lindomitus paie, il revient vide
    if (fo.ck) {
      fo.ckt = (fo.ckt || 0) + dt;
      if (fo.ckt > 3 && !fo.ckp) { fo.ckp = 1; const v = cartGain(fo); fo.money += v; fo.cart = 0; g.net.broadcast('fseau', { v, cart: 1 }); this.quete(fo, 'chariot'); }
      if (fo.ckt > 6.5) { fo.ck = 0; fo.ckt = 0; fo.ckp = 0; }
    }
    // les fossiles par terre ne doivent pas se perdre (porteur parti)
    for (const e of fo.f) if (e[0] === 2 && !g.solo && !g.net.roster.some((p) => p.id === e[4] && p.online !== false)) { e[0] = 1; e[4] = 0; }
  }
  // un coup reçu par l'hôte : il creuse (si ce n'est pas déjà fait), puis décide pépites / fossiles
  hostHit(m, fo) {
    this.hostEnsure(fo);
    if (fo.s !== 'jeu' || m.rk !== this.rk || epuise(fo, m.from)) return;
    const h = { ...m, from: m.from };
    this.nCasse ??= 0; this.applyHit(h, false);
    const g = this.g, pep = [], dmg = [];
    // la goulotte : une part des morceaux cassés file dans le chariot
    if (lvl(fo, 'goulotte') && !fo.ck && this.nCasse) fo.cart = +Math.min(cartCap(fo), (fo.cart || 0) + this.nCasse * 0.6 * lvl(fo, 'goulotte')).toFixed(1);
    this.nCasse = 0;
    // pépites découvertes
    this.R.gems.forEach((gm, i) => {
      if (fo.pp.includes(i)) return;
      if (this.sample(gm.p[0], gm.p[1], gm.p[2]) < 0.05) { fo.pp.push(i); fo.ppBy[i] = m.from; fo.money += gemGain(fo, GEMS[gm.t].v); pep.push(i); }
    });
    // fossiles : abîmés par le marteau, libérés quand assez dégagés
    const vel = 1 - 0.2 * (fo.up?.[2] || 0);
    this.fos.forEach((f, i) => {
      const e = fo.f[i]; if (e[0] !== 0) return;
      const exp = this.exposure(f);
      const d = Math.hypot(m.x - f.p[0], m.y - f.p[1], m.z - f.p[2]);
      if (m.tool === 'h' && f.t < TAB0 && exp > 0.08 && (m.fos === i || d < m.r * 0.8 + f.rl * 0.6)) {
        const loss = Math.round((m.fos === i ? 20 : 6) * (0.3 + m.pw) * vel);
        e[1] = Math.max(0, e[1] - loss); dmg.push([i, e[1]]);
        if (e[1] <= 0) { e[0] = 4; g.sayAll('fo_casse'); return; }
        if (!(g.cool.foAbime > 0)) { g.cool.foAbime = 14; g.sayAll('fo_abime'); }
      }
      if (exp >= 0.6) {
        // libéré : il tombe à côté du rocher
        const wp = this.toWorld(new THREE.Vector3(...f.p));
        const dir = new THREE.Vector3(wp.x - ROCK.x, 0, wp.z - ROCK.z); if (dir.lengthSq() < 0.01) dir.set(Math.random() - 0.5, 0, Math.random() - 0.5); dir.normalize();
        // il atterrit juste à côté du rocher (dehors), même pour un rocher énorme
        const hx = this.R.ax * this.S * 0.95 + 1.1, hz = this.R.az * this.S * 0.95 + 1.1;
        const cr = fo.cr || 0, dlx = dir.x * Math.cos(cr) - dir.z * Math.sin(cr), dlz = dir.x * Math.sin(cr) + dir.z * Math.cos(cr);
        const land = new THREE.Vector3(ROCK.x, 0, ROCK.z).addScaledVector(dir, 1 / Math.max(Math.abs(dlx) / hx, Math.abs(dlz) / hz) + Math.random() * 0.4);
        e[0] = 1; e[2] = +land.x.toFixed(2); e[3] = +land.z.toFixed(2);
        if (!(g.cool.foTrouve > 0)) { g.cool.foTrouve = 6; g.sayAll('fo_trouve'); }
      }
    });
    g.net.broadcast('fh', { ...h, pep, dmg });
  }
  hostAct(m, fo) {
    const g = this.g, from = m.from || g.net.id || 1;
    this.hostEnsure(fo);
    const e = fo.f[m.i];
    if (m.a === 'fgrab' && e && e[0] === 1 && !fo.f.some((o) => o[0] === 2 && o[4] === from)) { e[0] = 2; e[4] = from; }
    if (m.a === 'fdrop' && e && e[0] === 2 && e[4] === from) { e[0] = 1; e[4] = 0; e[2] = +m.x || ROCK.x; e[3] = +m.z || ROCK.z + 2; }
    if (m.a === 'fsell' && e && e[0] === 2 && e[4] === from) {
      const f = this.R.fos[m.i];
      if (f.t >= TAB0) { // une tablette sacrée : elle va sur l'autel
        e[0] = 3; const k = f.t - TAB0, don = Math.round(TABS[k].don * gainEre(ere(fo)));
        if (fo.q.k === k) { fo.q = { k: k + 1, c: 0, r: 0 }; fo.money += don; g.net.broadcast('ftab', { k, don, e: ere(fo) }); g.sayAll(k === 4 ? 'fo_cinq' : 'fo_tablette'); }
        return;
      }
      const value = Math.round(f.v * (e[1] / 100) * gainRock(fo) * (1 + 0.2 * lvl(fo, 'offrande')));
      this.quete(fo, 'offre'); if (f.t === 7 || f.t === 8) this.quete(fo, 'relique');
      e[0] = 3; fo.money += value; fo.col.push([f.t, e[1]]); if (fo.col.length > 60) fo.col.splice(0, fo.col.length - 60);
      fo.earned = (fo.earned || 0) + value;
      g.net.broadcast('fsold', { type: f.t, hp: e[1], value, n: fo.n, name: g.solo ? g.myName : g.nameOf(from) });
      g.sayAll(value >= 800 ? 'fo_jackpot' : 'fo_vendu');
    }
    if (m.a === 'fcogne') { // un moine en frappe un autre (celui qui est épuisé ne fait plus de dégâts)
      const ou = (id) => (id === g.myId() ? g.me.pos : g.dummies.get(id)?.target), a = ou(from), b = ou(m.qui);
      if (!a || !b || m.qui === from || epuise(fo, from) || a.distanceTo(b) > 4) return;
      const tool = m.tool === 'h' ? 'h' : 'p', av = vie(fo, m.qui), v = Math.max(0, av - COGNE[tool]), ko = v <= 0 && !epuise(fo, m.qui);
      (fo.vie ||= {})[m.qui] = +v.toFixed(2); if (v <= 0) (fo.ko ||= {})[m.qui] = 1;
      g.net.broadcast('fcogne', { qui: m.qui, par: from, tool, dx: +m.dx || 0, dz: +m.dz || 0, ko: ko ? 1 : 0, nom: g.solo ? g.myName : g.nameOf(m.qui) });
      return;
    }
    if (m.a === 'fop') { // prendre / lâcher les commandes du pupitre
      if (m.on && !fo.op) fo.op = from;
      if (!m.on && fo.op === from) fo.op = 0;
      return;
    }
    if (m.a === 'fctl' && fo.op === from) { this.ctl = { mx: Math.max(-1, Math.min(1, +m.mx || 0)), mz: Math.max(-1, Math.min(1, +m.mz || 0)), at: performance.now() }; return; }
    if (m.a === 'fpose' && fo.op === from && (fo.s === 'livre' || fo.s === 'jette') && Math.abs(fo.cx) < 2.5) { fo.s = 'pose'; fo.t = 0; return; }
    if (m.a === 'flift' && fo.op === from && fo.s === 'jeu') { fo.s = 'leve'; fo.t = 0; return; }
    if (m.a === 'ftrappe' && fo.op === from && fo.s === 'jette' && Math.abs(fo.cx - PIT_CX) < 2.5) {
      for (const e of fo.f) if (e[0] === 0) e[0] = 5; // ce qui est encore dedans est perdu
      fo.s = 'trappe'; fo.t = 0; g.sayAll('fo_fosse'); return;
    }
    if (m.a === 'fjet') { // un coup de jet d'eau : un trou dans la gelée (ou il s'agrandit)
      const jh = fo.jh || (fo.jh = []), r = 0.6 * (1 + 0.25 * lvl(fo, 'jet')) / this.S, x = +m.x || 0, y = +m.y || 0, z = +m.z || 0;
      if (Math.abs(x) > 1.3 || Math.abs(y) > 1.3 || Math.abs(z) > 1.3) return;
      let best = -1, bd = 9; jh.forEach((h, i) => { const d = Math.hypot(h[0] - x, h[1] - y, h[2] - z) - h[3]; if (d < bd) { bd = d; best = i; } });
      if (best >= 0 && bd < -r * 0.4) jh[best][3] = +Math.min(r * 3.2, jh[best][3] + r * 0.12).toFixed(3);
      else if (jh.length < 96) jh.push([+x.toFixed(3), +y.toFixed(3), +z.toFixed(3), +r.toFixed(3)]);
      else if (best >= 0) jh[best][3] = +(jh[best][3] + r * 0.1).toFixed(3);
      return;
    }
    if (m.a === 'fpelle') { const v = Math.max(0, Math.min(pelleCap(fo), m.v | 0)); if (!fo.ck) fo.cart = Math.min(cartCap(fo), (fo.cart || 0) + v); return; }
    if (m.a === 'fmanivelle') { if (!fo.ck && (fo.cart || 0) >= cartCap(fo)) { fo.ck = 1; fo.ckt = 0; fo.ckp = 0; } return; }
    if (m.a === 'fseau') { const v = Math.max(0, Math.min(240, m.v | 0)); if (v) { fo.money += v; g.net.broadcast('fseau', { v, name: g.solo ? g.myName : g.nameOf(from) }); } return; }
    if (m.a === 'fcall') {
      const k = Math.max(0, Math.min(SIZES.length - 1, m.k | 0));
      if (!rockOuvert(fo, k)) { if (from === g.myId()) this.onCall({ k, ok: 0, lock: 1 }); else g.net.to(from, 'fcall', { k, ok: 0, lock: 1 }); return; }
      // un seul rocher à la fois : il faut d'abord finir celui-ci (ou le jeter dans la fosse)
      if ((fo.s !== 'vide' && fo.s !== 'monte') || fo.next != null) { if (from === g.myId()) this.onCall({ k, ok: 0, busy: 1 }); else g.net.to(from, 'fcall', { k, ok: 0, busy: 1 }); return; }
      if (fo.money < rockPrice(fo, k)) { if (from === g.myId()) this.onCall({ k, ok: 0 }); else g.net.to(from, 'fcall', { k, ok: 0 }); return; }
      fo.money -= rockPrice(fo, k);
      fo.next = k;
      g.sayAll('fo_appel', SIZES[k].name.toLowerCase());
      g.net.broadcast('fcall', { k, ok: 1 });
    }
    if (m.a === 'fbuy') {
      const k = m.k | 0, lv = fo.up[k] || 0;
      if (k >= 0 && k < UPG.length && upOuvert(fo, k) && lv < upMax(fo, k) && fo.money >= upPrice(k, lv)) { fo.money -= upPrice(k, lv); fo.up[k] = lv + 1; g.net.broadcast('fbuy', { k, ok: 1 }); g.sayAll('fo_achat'); }
      else { const lock = UPG[k] && !upOuvert(fo, k) ? 1 : 0; if (from === g.myId()) this.onBuy({ k, ok: 0, lock }); else g.net.to(from, 'fbuy', { k, ok: 0, lock }); }
    }
  }
  // messages pour tout le monde
  onFh(m) {
    if (m.from !== this.g.myId() || !this.applied.has(m.u)) this.applyHit(m, false);
    for (const [i, hp] of m.dmg || []) {
      const f = this.fos?.[i]; if (!f) continue;
      if (hp > 0) { const wp = this.toWorld(new THREE.Vector3(...f.p)); A.fossilTock(wp); this.g.fx.spawn(wp, { color: 0xff3020, size: 0.4, grow: 0.8, life: 0.25, opacity: 0.8, additive: true, vel: new THREE.Vector3() }); if (m.from === this.g.myId()) this.moneyPop(`Fossile abîmé : ${hp} %`, 0xff5a4a); }
    }
  }
  onCall(m) {
    const fo = this.g.st.fo || {};
    if (m.ok === 0 && m.lock) { A.nope(); this.g.hud.big('Rocher scellé', '#ff9a5a', 2.6, `Pose la tablette ${ROMAIN[m.k - 1]} sur l'autel pour le débloquer`); return; }
    if (m.ok === 0 && m.busy) { A.nope(); this.g.hud.big('Un rocher est déjà là', '#ff9a5a', 2.2, 'Finis-le, ou le grutier le jette dans la fosse près de la statue'); return; }
    if (m.ok === 0) { A.nope(); this.g.hud.big('Pas assez d\'argent', '#ff6a5a', 1.6, `Ce rocher coûte ${fmtM(rockPrice(fo, m.k))} 💰`); return; }
    if (m.k) this.g.hud.big(`Rocher ${SIZES[m.k].name} acheté !`, '#ffd21a', 2);
    A.buy(); this.callBtns?.[m.k]?.position.setY(1.0); setTimeout(() => this.callBtns?.[m.k]?.position.setY(1.06), 250); }
  onBuy(m) {
    const S = SHOP[Math.max(0, FAM.findIndex((F) => F.u.includes(m.k)))];
    if (m.ok) { A.buy(); this.g.hud.big(`${UPG[m.k].name} !`, '#6ae04a', 2, UPG[m.k].desc); for (let k = 0; k < 20; k++) this.g.fx.spawn(new THREE.Vector3(S.x, 1.3, S.z), { color: 0x6ae04a, size: 0.2, grow: 0.5, life: 0.8, opacity: 1, additive: true, gravity: 5, vel: new THREE.Vector3((Math.random() - 0.5) * 4, 2 + Math.random() * 3, (Math.random() - 0.5) * 4) }); }
    else { A.nope(); this.g.hud.big(m.lock ? 'Amélioration scellée' : 'Pas assez d\'argent', '#ff6a5a', 1.6, m.lock ? upCondition(m.k) : ''); }
  }
}
