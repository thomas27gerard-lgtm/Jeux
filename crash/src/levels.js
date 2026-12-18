// Le labo et les niveaux. Tout est décrit ici avec des boîtes simples :
// la physique (hôte), l'affichage et les collisions du mannequin lisent les mêmes données.

export const ARENA = { hx: 34, hz: 22, wallH: 9 };
// le grand trou, à gauche
export const HOLE = { x: -21, z: 0, hx: 4, hz: 4.6, depth: 6 };

// Pannes possibles (bien signalées sur la voiture) :
//  moteur  : le moteur ne démarre pas, il faut pousser
//  arriere : pas de marche arrière
//  freins  : plus de freins
//  inverse : direction inversée
export const PANNES = {
  moteur: 'MOTEUR HS',
  arriere: 'MARCHE ARRIÈRE HS',
  freins: 'FREINS HS',
  inverse: 'DIRECTION INVERSÉE',
};

// couleurs des voitures d'essai
export const CAR_COLORS = [0xf2f2ee, 0xffc21a, 0x2d6cdf, 0xe2432f, 0x29b36b];

// Boîtes fixes communes à tous les niveaux : sol troué, fosse, murs extérieurs.
export function baseBoxes() {
  const b = [];
  const { hx, hz, wallH } = ARENA;
  const H = HOLE;
  const t = 0.5; // épaisseur du sol
  // sol autour du trou (4 dalles)
  const x0 = -hx, x1 = hx, z0 = -hz, z1 = hz;
  const hxl = H.x - H.hx, hxr = H.x + H.hx, hzl = H.z - H.hz, hzr = H.z + H.hz;
  const slab = (ax, bx, az, bz) => b.push({ kind: 'floor', x: (ax + bx) / 2, y: -t / 2, z: (az + bz) / 2, hx: (bx - ax) / 2, hy: t / 2, hz: (bz - az) / 2 });
  slab(x0, hxl, z0, z1);
  slab(hxr, x1, z0, z1);
  slab(hxl, hxr, z0, hzl);
  slab(hxl, hxr, hzr, z1);
  // la fosse : parois et fond
  const d = H.depth;
  b.push({ kind: 'pit', x: H.x - H.hx - 0.25, y: -d / 2, z: H.z, hx: 0.25, hy: d / 2, hz: H.hz + 0.5 });
  b.push({ kind: 'pit', x: H.x + H.hx + 0.25, y: -d / 2, z: H.z, hx: 0.25, hy: d / 2, hz: H.hz + 0.5 });
  b.push({ kind: 'pit', x: H.x, y: -d / 2, z: H.z - H.hz - 0.25, hx: H.hx, hy: d / 2, hz: 0.25 });
  b.push({ kind: 'pit', x: H.x, y: -d / 2, z: H.z + H.hz + 0.25, hx: H.hx, hy: d / 2, hz: 0.25 });
  b.push({ kind: 'pitfloor', x: H.x, y: -d - 0.25, z: H.z, hx: H.hx + 0.5, hy: 0.25, hz: H.hz + 0.5 });
  // murs extérieurs
  b.push({ kind: 'wall', x: 0, y: wallH / 2, z: -hz - 0.5, hx: hx + 1, hy: wallH / 2, hz: 0.5 });
  b.push({ kind: 'wall', x: 0, y: wallH / 2, z: hz + 0.5, hx: hx + 1, hy: wallH / 2, hz: 0.5 });
  b.push({ kind: 'wall', x: -hx - 0.5, y: wallH / 2, z: 0, hx: 0.5, hy: wallH / 2, hz: hz });
  b.push({ kind: 'wall', x: hx + 0.5, y: wallH / 2, z: 0, hx: 0.5, hy: wallH / 2, hz: hz });
  return b;
}

// helpers pour décrire les obstacles
const barrier = (x, z, len, rotY = 0) => ({ kind: 'barrier', x, y: 0.45, z, hx: len / 2, hy: 0.45, hz: 0.3, rotY });
const wallC = (x, z, hx, hz, h = 2.2) => ({ kind: 'concrete', x, y: h / 2, z, hx, hy: h / 2, hz });
const bollard = (x, z) => ({ kind: 'bollard', x, y: 0.5, z, hx: 0.18, hy: 0.5, hz: 0.18 });

// Chaque niveau : titre, chrono (s), voitures (x, z, cap, pannes), obstacles fixes, cônes.
// cap (yaw) : 0 = la voiture regarde vers +z ; -PI/2 = vers la gauche (le trou).
const L = -Math.PI / 2;
export const LEVELS = [
  {
    name: 'Essai n°1 : Calibrage',
    brief: 'Une voiture, un trou. Mettez la voiture dans le trou.',
    time: 90,
    cars: [{ x: 22, z: 0, yaw: L, color: 0 }],
    boxes: [],
    cones: [[4, -3], [4, 3], [-6, -5], [-6, 5], [-12, -6.5], [-12, 6.5]],
  },
  {
    name: 'Essai n°2 : Duo',
    brief: 'Deux voitures. Le trou n\'a pas grandi. Les deux doivent y tomber.',
    time: 120,
    cars: [{ x: 22, z: -6, yaw: L, color: 1 }, { x: 22, z: 6, yaw: L, color: 2 }],
    boxes: [barrier(2, 0, 6, Math.PI / 2), bollard(-8, -2), bollard(-8, 2)],
    cones: [[10, -2], [10, 2], [-4, -9], [-4, 9], [-12, 0]],
  },
  {
    name: 'Essai n°3 : Cul-de-sac',
    brief: 'La voiture est coincée au fond d\'une impasse et n\'a plus de marche arrière. Sortez-la en la poussant.',
    time: 150,
    // garée le nez au fond de l'impasse (tournée vers la droite)
    cars: [{ x: 24, z: 12, yaw: Math.PI / 2, color: 3, pannes: ['arriere'] }],
    boxes: [
      wallC(25, 9.6, 6.5, 0.4), // paroi côté centre
      wallC(25, 14.4, 6.5, 0.4), // paroi côté mur
      wallC(31.2, 12, 0.4, 2.8), // fond de l'impasse
      barrier(6, -4, 8, 0.3), barrier(-6, 6, 7, -0.4),
    ],
    cones: [[17, 10.5], [17, 13.5], [0, 0], [-10, -8]],
  },
  {
    name: 'Essai n°4 : Sans freins, sans moteur',
    brief: 'Une voiture sans freins, une voiture sans moteur. Les deux dans le trou.',
    time: 150,
    cars: [
      { x: 24, z: -10, yaw: L, color: 4, pannes: ['freins'] },
      { x: 2, z: 10, yaw: Math.PI, color: 0, pannes: ['moteur'] },
    ],
    boxes: [
      barrier(12, -3, 7, Math.PI / 2), barrier(12, 13, 7, Math.PI / 2),
      barrier(-2, -10, 8, Math.PI / 2), barrier(-2, 4, 6, Math.PI / 2),
      bollard(-10, -6), bollard(-10, -3), bollard(-10, 3), bollard(-10, 6),
    ],
    cones: [[18, 0], [18, 4], [7, -8], [7, 8], [-6, 0]],
  },
  {
    name: 'Essai n°5 : Tremplin',
    brief: 'Le trou est entouré d\'un muret. Seul le tremplin y mène. Et la direction est inversée.',
    time: 150,
    cars: [{ x: 22, z: -12, yaw: L, color: 2, pannes: ['inverse'] }],
    boxes: [
      // muret autour du trou, ouvert côté droit
      { kind: 'concrete', x: HOLE.x, y: 0.6, z: HOLE.z - HOLE.hz - 0.8, hx: HOLE.hx + 1.2, hy: 0.6, hz: 0.3 },
      { kind: 'concrete', x: HOLE.x, y: 0.6, z: HOLE.z + HOLE.hz + 0.8, hx: HOLE.hx + 1.2, hy: 0.6, hz: 0.3 },
      { kind: 'concrete', x: HOLE.x - HOLE.hx - 0.8, y: 0.6, z: HOLE.z, hx: 0.3, hy: 0.6, hz: HOLE.hz + 1.1 },
      { kind: 'concrete', x: HOLE.x + HOLE.hx + 0.8, y: 0.6, z: HOLE.z, hx: 0.3, hy: 0.6, hz: HOLE.hz + 1.1 },
      // le tremplin (boîte inclinée) qui monte vers le trou
      { kind: 'ramp', x: HOLE.x + HOLE.hx + 4.4, y: 0.2, z: HOLE.z, hx: 3.6, hy: 0.6, hz: 2.4, rotZ: -0.22 },
      barrier(4, -8, 8, 0.5), barrier(4, 8, 8, -0.5), bollard(-1, -5), bollard(-1, 5),
    ],
    cones: [[10, 0], [-6, -10], [-6, 10]],
  },
];

// tous les points d'apparition des mannequins (à droite, derrière les voitures)
export function spawnPoint(i) {
  return { x: 28 - (i % 2) * 2.5, z: -4 + Math.floor(i / 2) * 2.5 + (i % 2) * 4, yaw: Math.PI / 2 };
}

export function inHole(x, y, z) {
  return y < -1.0 && Math.abs(x - HOLE.x) < HOLE.hx + 0.3 && Math.abs(z - HOLE.z) < HOLE.hz + 0.3;
}
export function overHole(x, z, m = 0) {
  return Math.abs(x - HOLE.x) < HOLE.hx - m && Math.abs(z - HOLE.z) < HOLE.hz - m;
}
