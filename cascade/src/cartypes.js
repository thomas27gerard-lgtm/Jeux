// Types de voitures « extrêmes » : chacune son comportement (réglages du contrôleur, voir vehicle.js)
// et sa silhouette (taille de la caisse, des roues, accessoires) pour qu'on la reconnaisse de loin.
// sx / sy / sz : échelle de la caisse ; ws : échelle des roues ; lift : caisse surélevée (m).
import { VEH } from './physics.js';

const G = 9.82;
export const CAR_TYPES = {
  guimauve: {
    name: 'GUIMAUVE', desc: 'Suspension ultra molle : elle rebondit et se couche dans les virages.',
    sx: 1, sy: 1.08, sz: 1, ws: 1, lift: 0.12,
    V: { rest: 0.62, springK: 0.22, damperRatio: 0.12, antiRoll: 0, comHeight: 1.05 },
  },
  brique: {
    name: 'BRIQUE', desc: 'Très lourde, ressorts durs, braque à peine. Lente mais elle défonce tout.',
    sx: 1.14, sy: 1.22, sz: 1.02, ws: 1.08, lift: 0.04,
    V: { mass: 2700, springK: 3, damperRatio: 0.7, turningCircle: 26, antiRoll: 60000, brakeTorque: 7000, handbrake: 9000, engine: { torque: 620, max: 5200, shiftUp: 4800, shiftDown: 2600, gears: [3.0, 1.9, 1.35, 1.0], final: 5.2 } },
  },
  toupie: {
    name: 'TOUPIE', desc: 'Braquage énorme : elle tourne sur place et dérape tout le temps.',
    sx: 0.96, sy: 1, sz: 0.72, ws: 0.92, lift: 0,
    V: { turningCircle: 3.6, grip: 0.95, handbrake: 7000, antiRoll: 14000 },
  },
  fusee: {
    name: 'FUSÉE', desc: 'Accélération folle (Maj = réacteur) mais des freins de vélo.',
    sx: 0.94, sy: 0.9, sz: 1.12, ws: 1, lift: -0.02, rocket: true,
    V: { drive: [1, 1], grip: 1.5, brakeTorque: 700, handbrake: 1500, engine: { torque: 1100, max: 7600 } },
  },
  savonnette: {
    name: 'SAVONNETTE', desc: 'Pneus sans adhérence : comme sur la glace, tout le temps.',
    sx: 1, sy: 0.96, sz: 0.96, ws: 0.96, lift: 0,
    V: { grip: 0.42, antiRoll: 12000 },
  },
  monster: {
    name: 'MONSTER', desc: 'Roues géantes et suspension haute : elle passe sur les autres voitures.',
    sx: 1.06, sy: 1.05, sz: 1, ws: 2.0, lift: 0.62, wheelOut: 0.32,
    V: { mass: 1900, rest: 0.6, springK: 0.7, damperRatio: 0.45, antiRoll: 40000, grip: 1.3, turningCircle: 13, engine: { torque: 1100, final: 6.4 } },
  },
  limousine: {
    name: 'LIMOUSINE', desc: 'Très longue : elle braque mal et se plie en deux au crash.',
    sx: 1, sy: 0.96, sz: 1.75, ws: 1, lift: 0,
    V: { mass: 1800, turningCircle: 22, engine: { torque: 560 } },
  },
  kangourou: {
    name: 'KANGOUROU', desc: 'Des ressorts sous la caisse : Maj = elle saute !',
    sx: 0.98, sy: 1, sz: 0.94, ws: 1, lift: 0.18, jump: true,
    V: { rest: 0.48, springK: 0.75, damperRatio: 0.35, antiRoll: 40000 },
  },
  // mode Tank : le char d'assaut (pas tiré au sort avec les autres types)
  tank: {
    name: 'CHAR D\'ASSAUT', desc: 'Lourd, blindé, il tourne sur place. Pilote, canon, mitrailleuse, mécano.', hidden: true,
    sx: 1.9, sy: 0.9, sz: 1.5, ws: 1.3, lift: 0.1,
    V: { mass: 8000, rest: 0.35, springK: 2, damperRatio: 0.6, antiRoll: 220000, grip: 1.5, drive: [1, 1], brakeShare: [1, 1], turningCircle: 12, brakeTorque: 26000, handbrake: 26000, comHeight: 0.55, dragArea: 3.2,
      engine: { torque: 640, idle: 700, max: 4200, brake: 60, inertia: 0.6, gears: [3.2, 2.2, 1.6], reverse: 3.4, final: 8, shiftUp: 3800, shiftDown: 1800 } },
  },
};
export const TYPE_KEYS = Object.keys(CAR_TYPES).filter((k) => !CAR_TYPES[k].hidden);

// réglages physiques d'un type (copie de la voiture de base, mise à l'échelle)
const cache = {};
export function typedV(type) {
  const T = CAR_TYPES[type];
  if (!T) return VEH.car;
  if (cache[type]) return cache[type];
  const B = VEH.car, o = T.V || {};
  const rest = o.rest ?? B.rest, mass = o.mass ?? B.mass;
  const wheelR = B.wheelR * T.ws;
  // caisse surélevée : le point d'attache des roues descend (les grosses roues et les longs ressorts la montent aussi)
  const wy = B.wheels[0][1] - T.lift;
  const V = {
    ...B, ...o,
    type, mass, rest, wheelR,
    hx: B.hx * T.sx, hz: B.hz * T.sz,
    wheels: B.wheels.map(([x, , z]) => [x * T.sx + Math.sign(x) * (T.wheelOut || 0), wy, z * T.sz]),
    seats: B.seats.map(([x, y, z]) => [x * T.sx, y, z * T.sz]),
    top: B.top * T.sy,
    spawnY: B.spawnY + T.lift + (wheelR - B.wheelR) + (rest - B.rest),
    engine: { ...B.engine, ...(o.engine || {}) },
    shape: { sx: T.sx, sy: T.sy, sz: T.sz, lift: T.lift },
    // les forces des pneus s'appliquent à la même hauteur sous la caisse que pour la voiture normale (sinon une caisse haute bascule)
    comHeight: o.comHeight ?? B.comHeight + (T.lift + (wheelR - B.wheelR) + 0.75 * (rest - B.rest)) * 0.85,
  };
  const m4 = mass / 4;
  const k = (m4 * 4 * G) / rest;
  if (o.springK) V.spring = k * o.springK;
  if (o.damperRatio) V.damper = 2 * o.damperRatio * Math.sqrt((V.spring ?? k) * m4);
  return (cache[type] = V);
}

// ordre des types pour une partie (même tirage chez tout le monde, d'après la graine)
export function typeOrder(seed) {
  let s = seed % 2147483647 || 1;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const a = [...TYPE_KEYS];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
