// Les deux autres modes de jeu (décor : le labo d'É.V.A.), avec la même conduite, les mêmes dégâts
// et la même façon de poser les objets que le mode Cascades.
//  - « Course au trou » : 50 voitures garées (2 couleurs, mélangées), chaque équipe met les siennes dans le trou.
//  - « Course de chars » : un anneau autour d'une île centrale, 1 voiture par équipe, manches de 2 tours ;
//    entre les manches, chaque équipe pose un accessoire sur la piste.
import * as CANNON from 'cannon-es';
import { RING, ARENA, barrier } from './levels.js';
import { CAR_TYPES, TYPE_KEYS, typeOrder } from './cartypes.js';

export const GM_NAMES = { cascade: 'Cascades', trou: 'Course au trou', chars: 'Course de chars' };
export const TEAMS = [
  { name: 'ORANGE', hex: 0xff7a1a, css: '#ff8a2a' },
  { name: 'BLEU', hex: 0x2d7cff, css: '#5a9cff' },
];
export const CHARS_LAPS = 2, CHARS_WIN = 5;

// petit tirage au sort reproductible (le même chez tout le monde)
export function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

// ---------- Course au trou ----------
const STATES = [
  ['normal', 34, ''], ['pneu', 12, 'PNEU CREVÉ'], ['moteur', 12, 'MOTEUR HS'], ['roue', 8, 'SANS ROUE'],
  ['ecole', 14, 'DOUBLE VOLANT'], ['remorque', 12, 'REMORQUE'], ['inverse', 8, 'DIRECTION INVERSÉE'],
];
export const TROU_N = 50;
export function trouLevel(st) {
  const r = rng(st.seed || 7);
  const teams = Array.from({ length: TROU_N }, (_, i) => i % 2);
  for (let i = teams.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [teams[i], teams[j]] = [teams[j], teams[i]]; }
  const total = STATES.reduce((a, s) => a + s[1], 0);
  const pick = () => { let x = r() * total; for (const s of STATES) { x -= s[1]; if (x <= 0) return s; } return STATES[0]; };
  // types de voitures : les 8 types extrêmes + la voiture normale, bien mélangés
  const kinds = Array.from({ length: TROU_N }, (_, i) => [...TYPE_KEYS, ''][i % (TYPE_KEYS.length + 1)]);
  for (let i = kinds.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
  const cars = [], trailers = [];
  const cols = [54, 45, 36, 27, 18];
  for (let k = 0; k < TROU_N; k++) {
    const x = cols[k % 5], z = -27 + Math.floor(k / 5) * 6;
    const team = teams[k], type = kinds[k];
    let [state, , label] = pick();
    if (state === 'remorque' && type === 'limousine') [state, , label] = STATES[0]; // une limousine + remorque ne tient pas dans la rangée
    const tname = type ? CAR_TYPES[type].name : '';
    const spec = { x, z, yaw: -Math.PI / 2, hex: TEAMS[team].hex, team, type: type || undefined, tag: [tname, label].filter(Boolean).join(' · ') || TEAMS[team].name };
    if (state === 'pneu') { spec.pannes = ['pneu']; spec.flat = 1 + Math.floor(r() * 4); }
    if (state === 'moteur') spec.pannes = ['moteur'];
    if (state === 'inverse') spec.pannes = ['inverse'];
    if (state === 'roue') spec.dmg = [1, 1, 0.6, 0.5, 0];
    if (state === 'ecole') spec.ecole = true;
    cars.push(spec);
    if (state === 'remorque') trailers.push({ kind: 'remorque', x: x + 4.6, z, yaw: -Math.PI / 2, tow: k });
  }
  const engins = [];
  for (const [t, sz] of [[0, -1], [1, 1]]) {
    engins.push({ kind: 'chariot', x: 44, z: sz * 33, yaw: -Math.PI / 2 }, { kind: 'grue', x: 30, z: sz * 33, yaw: -Math.PI / 2 });
  }
  return { name: GM_NAMES.trou, arena: 'lab', wear: true, cars: [...cars, ...trailers, ...engins], boxes: [], cones: [], propList: [] };
}

// ---------- Course de chars ----------
export const CHAR_PROPS = ['rampe', 'dosdane', 'vrille', 'huile', 'glace', 'nitro', 'baril', 'carton', 'grande'];
export function ringBoxes() {
  const { sx, sz } = RING, o = [];
  o.push(barrier(0, -sz, sx * 2), barrier(0, sz, sx * 2), barrier(-sx, 0, sz * 2, Math.PI / 2), barrier(sx, 0, sz * 2, Math.PI / 2));
  return o;
}
export function charsLevel(st) {
  // à chaque manche, un nouveau type de voiture (le même pour les deux équipes)
  const type = charsType(st);
  const cars = [0, 1].map((t) => ({ x: -12, z: t ? -34 : -22, yaw: Math.PI / 2, hex: TEAMS[t].hex, team: t, type, tag: `${TEAMS[t].name} · ${CAR_TYPES[type].name}`, char: true }));
  const engins = [];
  RING.depots.forEach((d, t) => {
    const s = t ? -1 : 1;
    engins.push({ kind: 'chariot', x: d.x - s * 6, z: d.z - s * 2, yaw: s > 0 ? Math.PI / 2 : -Math.PI / 2 }, { kind: 'grue', x: d.x + s * 2, z: d.z - s * 5, yaw: s > 0 ? Math.PI / 2 : -Math.PI / 2 });
  });
  return {
    name: GM_NAMES.chars, arena: 'ring', wear: true, cars: [...cars, ...engins], boxes: ringBoxes(), cones: [],
    propList: (st.placed || []).map((p) => ({ ...p })), startLine: { x: 0, z0: -46, z1: -RING.sz },
  };
}
// angle autour du centre de l'anneau (le sens de la course fait monter l'angle)
export const ringAngle = (x, z) => Math.atan2(z, x);
// tours faits à partir de l'angle « déroulé » (la ligne d'arrivée est au sud, angle -π/2)
export const lapsOf = (a) => Math.max(0, Math.floor((a + Math.PI / 2) / (Math.PI * 2)));

// trajectoire du pilote auto : rectangle aux coins arrondis au milieu de la piste
let PATH = null;
function ringPath() {
  const rx = (RING.sx + ARENA.hx) / 2, rz = (RING.sz + ARENA.hz) / 2, R = 16, o = [];
  const cx = rx - R, cz = rz - R;
  // sens de la course : angle atan2(z, x) qui augmente (on part du sud vers l'est)
  const corners = [[cx, -cz, -Math.PI / 2], [cx, cz, 0], [-cx, cz, Math.PI / 2], [-cx, -cz, Math.PI]];
  for (const [x0, z0, a0] of corners) {
    const prev = o[o.length - 1];
    const sx = x0 + Math.cos(a0) * R, sz = z0 + Math.sin(a0) * R;
    if (prev) { const n = Math.ceil(Math.hypot(sx - prev[0], sz - prev[1]) / 2); for (let i = 1; i < n; i++) o.push([prev[0] + (sx - prev[0]) * i / n, prev[1] + (sz - prev[1]) * i / n]); }
    for (let i = 0; i <= 12; i++) { const a = a0 + (Math.PI / 2) * i / 12; o.push([x0 + Math.cos(a) * R, z0 + Math.sin(a) * R]); }
  }
  const f = o[0], l = o[o.length - 1], n = Math.ceil(Math.hypot(f[0] - l[0], f[1] - l[1]) / 2);
  for (let i = 1; i < n; i++) o.push([l[0] + (f[0] - l[0]) * i / n, l[1] + (f[1] - l[1]) * i / n]);
  return o;
}
// pilote automatique (solo : l'équipe adverse)
export function charsAI(car, dt = 1 / 60) {
  if (!PATH || PATH.mode !== ARENA.mode) { PATH = ringPath(); PATH.mode = ARENA.mode; }
  const p = car.body.position, v = car.body.velocity;
  let bi = 0, bd = 1e9;
  for (let i = 0; i < PATH.length; i++) { const d = (PATH[i][0] - p.x) ** 2 + (PATH[i][1] - p.z) ** 2; if (d < bd) { bd = d; bi = i; } }
  const f = car.body.quaternion.vmult(new CANNON.Vec3(0, 0, 1));
  const sp = v.x * f.x + v.z * f.z;
  const T = PATH[(bi + 4 + Math.round(Math.max(0, sp) * 0.35)) % PATH.length];
  const want = Math.atan2(T[0] - p.x, T[1] - p.z);
  let e = want - Math.atan2(f.x, f.z); e = Math.atan2(Math.sin(e), Math.cos(e));
  // sur le toit ou sur le flanc : on la remet sur ses roues (comme la touche R)
  const up = car.body.quaternion.vmult(new CANNON.Vec3(0, 1, 0)).y;
  car.aiFlip = up < 0.4 ? (car.aiFlip || 0) + dt : 0;
  if (car.aiFlip > 2) { car.aiFlip = 0; car.wantFlip = true; }
  // coincé contre un mur ou un accessoire : marche arrière un moment
  if (car.aiBack > 0) { car.aiBack -= dt; return { th: -0.8, st: -(Math.sign(e) || 1) }; }
  if (Math.abs(sp) < 1.2) car.aiStuck = (car.aiStuck || 0) + dt; else car.aiStuck = 0;
  if (car.aiStuck > 2) { car.aiStuck = 0; car.aiBack = 1.6 * Math.max(1, 1.2 / (car.V.grip ?? 1.2)); }
  // on ralentit avant les virages (direction du point loin devant)
  const V = car.V, k = Math.min(1, Math.sqrt((V.grip ?? 1.2) / 1.2)) * (V.brakeTorque < 1500 ? 0.75 : 1) * (V.comHeight > 0.9 ? 0.8 : 1);
  const F = PATH[(bi + Math.round(14 / (k * k))) % PATH.length], G = PATH[(bi + 2) % PATH.length], H = PATH[(bi + 6) % PATH.length];
  let turn = Math.atan2(F[0] - H[0], F[1] - H[1]) - Math.atan2(H[0] - G[0], H[1] - G[1]); turn = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
  // chaque type de voiture : on ralentit plus si elle accroche peu, freine mal ou se couche
  const vmax = (Math.abs(e) > 0.6 ? 8 * k : turn > 0.5 ? 13 * k * k : 23 * k);
  return { th: sp > vmax + 3 ? -0.6 : sp > vmax ? 0 : Math.abs(e) > 0.9 ? 0.5 : 0.9, st: Math.max(-1, Math.min(1, e * 2.2 * Math.max(0.6, k))) };
}

export const charsType = (st) => typeOrder(st.seed || 7)[((st.manche || 1) - 1) % TYPE_KEYS.length];

// accessoire(s) pour une équipe, posé(s) à son dépôt
export function charsGift(type, team) {
  const d = RING.depots[team], s = team ? -1 : 1;
  const x = d.x + s * 10, z = d.z + s * 4;
  if (type === 'baril') return [0, 1, 2].map((i) => ({ type, x: x + i * 1.3, z, yaw: 0 }));
  if (type === 'carton') { const o = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push({ type, x: x + i * 0.85, z: z + j * 0.85, yaw: 0, y: 0.4 }); return o; }
  return [{ type, x, z, yaw: 0 }];
}
