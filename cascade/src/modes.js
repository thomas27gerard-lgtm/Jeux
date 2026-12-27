// Les deux autres modes de jeu (décor : le labo d'É.V.A.), avec la même conduite, les mêmes dégâts
// et la même façon de poser les objets que le mode Cascades.
//  - « Course au trou » : 50 voitures garées (2 couleurs, mélangées), chaque équipe met les siennes dans le trou.
//  - « Course de chars » : un anneau autour d'une île centrale, 1 voiture par équipe, manches de 2 tours ;
//    entre les manches, chaque équipe pose un accessoire sur la piste.
import * as CANNON from 'cannon-es';
import { RING, ARENA, barrier } from './levels.js';
import { CAR_TYPES, TYPE_KEYS, typeOrder } from './cartypes.js';

export const GM_NAMES = { cascade: 'Cascades', trou: 'Course au trou', chars: 'Course de chars', coop: 'Crash-Trou coop', tank: 'Tank contre la police', fossile: 'Gloire à Lindomitus' };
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

// ---------- Crash-Trou coop : 21 essais de plus en plus durs, toutes les voitures du niveau dans le trou ----------
// Labo d'É.V.A. : le trou est à gauche (x = -50), les voitures à droite, les joueurs arrivent tout à droite.
const L = -Math.PI / 2; // regarde vers le trou
const COOP_COLORS = [0xe2432f, 0xffc21a, 0x2d6cdf, 0xf2f2ee, 0x29b36b, 0x9a5cff, 0xff7ab8, 0x30d5c8];
const car = (x, z, type, extra = {}) => ({ x, z, yaw: L, type, ...extra });
const bar = (x, z, len, rot = 0) => barrier(x, z, len, rot);
const across = (x, gaps = []) => { // ligne de barrières en travers de la salle, avec des trous [z0, z1]
  const o = []; let z = -36;
  for (const [g0, g1] of [...gaps, [36, 36]]) { if (g0 > z + 0.5) o.push(bar(x, (z + g0) / 2, g0 - z, Math.PI / 2)); z = g1; }
  return o;
};
const bol = (x, z) => ({ kind: 'bollard', x, y: 0.5, z, hx: 0.9, hy: 0.5, hz: 0.9 });
const pr = (type, x, z, yaw = L) => ({ type, x, z, yaw });
const cartons = (x, z, n = 3, f = 2) => { const o = []; for (let k = 0; k < f; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) o.push({ type: 'carton', x: x + i * 0.85, z: z + j * 0.85, yaw: 0, y: 0.4 + k * 0.82 }); return o; };
const lampRow = (...xz) => xz;

export const COOP_LEVELS = [
  { name: 'Calibrage', brief: 'Une voiture, un trou. Même vous, vous devriez y arriver.', cars: [car(30, 0, '')] },
  { name: 'Duo', brief: 'Deux voitures, deux conducteurs. La Guimauve rebondit, la Toupie tourne. Les deux dans le trou.',
    cars: [car(32, -8, 'guimauve'), car(32, 8, 'toupie')], boxes: [bar(0, 0, 14, Math.PI / 2), bol(-25, -6), bol(-25, 6)] },
  { name: 'Auto-école', brief: 'Double commande : le conducteur a les pédales, le passager avant a le volant. Parlez-vous.',
    cars: [car(36, 0, '', { ecole: true, tag2: 'DOUBLE VOLANT' })], boxes: [bar(20, -8, 16, Math.PI / 2), bar(5, 8, 16, Math.PI / 2), bar(-10, -8, 16, Math.PI / 2), bar(-25, 8, 16, Math.PI / 2)] },
  { name: 'Sans moteur', brief: 'Moteur HS. Il faut pousser à deux. Ou trouver un ami.',
    cars: [car(25, 0, '', { pannes: ['moteur'] }), car(35, 12, 'limousine')], boxes: [bar(0, -14, 20), bar(0, 14, 20)] },
  { name: 'La Brique', brief: 'Un mur de cartons. La Brique passe à travers. La Savonnette… essaiera.',
    cars: [car(34, -6, 'brique'), car(34, 6, 'savonnette')], props: [...cartons(-12, -10, 3, 2), ...cartons(-12, -3, 3, 2), ...cartons(-12, 4, 3, 2), ...cartons(-12, 9, 3, 2)] },
  { name: 'Tremplin', brief: 'Une barrière en travers, un tremplin soudé au sol. La Fusée sait quoi faire.',
    cars: [car(40, 0, 'fusee')], boxes: across(-22), props: [pr('rampe', -12, 0)] },
  { name: 'Zone interdite', brief: 'Laser au plafond : tout mannequin qui entre dans la zone rouge brûle. Lancez la voiture, et sautez avant.',
    cars: [car(36, -6, ''), car(36, 6, 'kangourou')], zone: { x0: -38, x1: -8, z0: -36, z1: 36 } },
  { name: 'La mini-grue', brief: 'Cette voiture a perdu une roue. Elle ne roulera plus. La grue, au fond à droite.',
    cars: [car(20, 0, '', { dmg: [1, 1, 0.6, 0.5, 0] })], engins: true },
  { name: 'Le rouleau compresseur', brief: 'Un passage de 50 centimètres devant le trou. Aucune voiture ne passe dessous. Sauf une voiture aplatie. Le rouleau est là.',
    cars: [car(30, 0, '')], passe: -24, rouleau: true },
  { name: 'Patinoire', brief: 'Sol gelé. La Savonnette est dans son élément. Le Monster, moins.',
    cars: [car(34, -8, 'savonnette'), car(34, 8, 'monster')], ice: true, boxes: [bol(0, 0), bol(-20, -10), bol(-20, 10)] },
  { name: 'Saute, Kangourou', brief: 'Une barrière sans tremplin. Le Kangourou saute (Maj). La Limousine, elle, prend la grue.',
    cars: [car(36, -8, 'kangourou'), car(36, 8, 'limousine')], boxes: across(-25), engins: true },
  { name: 'Panne de courant', brief: 'Plus de lumière. Prenez les lampes (F). Les phares, eux, sont fatigués.',
    cars: [car(36, -8, ''), car(36, 8, 'toupie')], dark: true, lamps: lampRow([55, -4], [55, 4], [20, 0], [-10, -8], [-30, 8]), boxes: [bar(5, -10, 18, Math.PI / 2), bar(-15, 10, 18, Math.PI / 2)] },
  { name: 'La remorque', brief: 'Une voiture, une remorque, un couloir étroit. Pas de demi-tour.',
    cars: [car(30, 0, '')], tow: 0, boxes: [bar(5, -4.5, 40), bar(5, 4.5, 40), bar(-20, -8, 8, Math.PI / 2), bar(-20, 8, 8, Math.PI / 2)] },
  { name: 'Slalom en limousine', brief: 'Sept mètres de luxe et un rayon de braquage de paquebot. Bon slalom.',
    cars: [car(42, 0, 'limousine')], boxes: [bar(25, -9, 18, Math.PI / 2), bar(10, 9, 18, Math.PI / 2), bar(-5, -9, 18, Math.PI / 2), bar(-22, 9, 18, Math.PI / 2)] },
  { name: 'Démolition', brief: 'Des murs de cartons partout. Le Monster et la Brique s\'en chargent.',
    cars: [car(36, -8, 'monster'), car(36, 8, 'brique')], props: [...cartons(10, -14, 3, 3), ...cartons(10, -4, 3, 3), ...cartons(10, 6, 3, 3), ...cartons(-20, -10, 3, 3), ...cartons(-20, 2, 3, 3)] },
  { name: 'Poussée générale', brief: 'Trois moteurs HS. Tout le monde pousse. Oui, vous aussi.',
    cars: [car(30, -12, '', { pannes: ['moteur'] }), car(30, 0, 'guimauve', { pannes: ['moteur'] }), car(30, 12, 'toupie', { pannes: ['moteur'] })], engins: true },
  { name: 'Glace à l\'envers', brief: 'Sol gelé et direction inversée. Gauche, c\'est droite. Bonne chance.',
    cars: [car(36, -6, '', { pannes: ['inverse'] }), car(36, 6, 'toupie')], ice: true, boxes: [bar(0, 0, 18, Math.PI / 2)] },
  { name: 'Noir et laser', brief: 'Dans le noir, avec la zone interdite. Repérez le laser avant d\'y entrer.',
    cars: [car(36, -8, 'fusee'), car(36, 8, 'guimauve')], dark: true, lamps: lampRow([55, -4], [55, 4], [0, -12], [0, 12]), zone: { x0: -35, x1: -12, z0: -36, z1: 36 } },
  { name: 'Le grand saut', brief: 'Mur de barrières et zone interdite. Le méga-tremplin est là. Visez bien.',
    cars: [car(42, -10, 'fusee'), car(42, 0, ''), car(42, 10, 'kangourou')], boxes: across(-36), props: [pr('grande', -2, 0), pr('rampe', -2, 12), pr('rampe', -2, -12)], zone: { x0: -33, x1: -14, z0: -36, z1: 36 }, engins: true },
  { name: 'Embouteillage', brief: 'Six voitures, six problèmes. Organisez-vous.',
    cars: [car(20, -15, 'brique'), car(20, 0, 'savonnette'), car(20, 15, 'limousine', { pannes: ['inverse'] }), car(40, -15, 'guimauve', { flat: 2, pannes: ['pneu'] }), car(40, 0, 'monster'), car(40, 15, '', { pannes: ['moteur'] })],
    boxes: [bol(-10, -12), bol(-10, 0), bol(-10, 12)], engins: true },
  { name: 'Le grand final', brief: 'Les huit modèles. Glace, laser et nuit. Le trou vous attend. Moi aussi.',
    cars: [car(20, -21, 'guimauve'), car(20, -7, 'brique'), car(20, 7, 'toupie'), car(20, 21, 'fusee'), car(42, -21, 'savonnette'), car(42, -7, 'monster'), car(42, 7, 'limousine'), car(42, 21, 'kangourou')],
    ice: true, dark: true, lamps: lampRow([58, -4], [58, 4], [0, -15], [0, 15], [-30, 0]), zone: { x0: -36, x1: -18, z0: -36, z1: 36 }, props: [pr('grande', -8, 0), pr('rampe', -8, 14), pr('rampe', -8, -14)], engins: true },
];

export function coopLevel(st) {
  const D = COOP_LEVELS[Math.min(st.lv || 0, COOP_LEVELS.length - 1)];
  const cars = D.cars.map((c, i) => {
    const hex = COOP_COLORS[i % COOP_COLORS.length];
    const tname = c.type ? CAR_TYPES[c.type].name : 'VOITURE';
    const st2 = c.tag2 || (c.pannes || []).map((k) => ({ moteur: 'MOTEUR HS', inverse: 'DIRECTION INVERSÉE', pneu: 'PNEU CREVÉ' }[k])).filter(Boolean)[0] || (c.dmg ? 'SANS ROUE' : '');
    return { ...c, type: c.type || undefined, hex, coop: true, tag: [tname, st2].filter(Boolean).join(' · ') };
  });
  const extra = [];
  if (D.tow != null) { const c = cars[D.tow]; extra.push({ kind: 'remorque', x: c.x + 4.6, z: c.z, yaw: L, tow: D.tow }); }
  if (D.engins) extra.push({ kind: 'chariot', x: 52, z: -30, yaw: L }, { kind: 'grue', x: 38, z: -30, yaw: L });
  if (D.rouleau) extra.push({ kind: 'rouleau', x: 48, z: 0, yaw: L });
  // passage bas : un mur en travers avec une fente de 50 cm au ras du sol (juste une porte étroite pour les mannequins sur les côtés)
  const boxes = [...(D.boxes || [])];
  if (D.passe != null) boxes.push({ kind: 'passe', x: D.passe, y: 0.5 + 1.75, z: 0, hx: 0.4, hy: 1.75, hz: 34.4 });
  return {
    name: `Essai n°${(st.lv || 0) + 1} : ${D.name}`, brief: D.brief, arena: 'lab', wear: true,
    cars: [...cars, ...extra], boxes, cones: [], propList: (D.props || []).map((p) => ({ ...p })),
    ice: !!D.ice, dark: !!D.dark, lamps: D.lamps || [], zone: D.zone || null,
  };
}
