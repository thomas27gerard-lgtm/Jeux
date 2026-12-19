// Le labo et les niveaux. Tout est décrit ici avec des boîtes simples :
// la physique (hôte), l'affichage et les collisions du mannequin lisent les mêmes données.

export const ARENA = { hx: 40, hz: 26, wallH: 9, mode: 'lab' };
// le grand trou, à gauche
export const HOLE = { x: -21, z: 0, hx: 4, hz: 4.6, depth: 6 };

// Pannes possibles (bien signalées sur la voiture) :
//  moteur  : le moteur ne démarre pas, il faut pousser
//  arriere : pas de marche arrière
//  freins  : plus de freins
//  inverse : direction inversée
//  bloquee : roues bloquées (il faut un engin pour la soulever)
export const PANNES = {
  moteur: 'MOTEUR HS',
  arriere: 'MARCHE ARRIÈRE HS',
  freins: 'FREINS HS',
  inverse: 'DIRECTION INVERSÉE',
  bloquee: 'ROUES BLOQUÉES',
  ecole: 'AUTO-ÉCOLE : 2 VOLANTS',
  roue: 'ROUE ARRACHÉE (GRUE !)',
  pneu: 'PNEU CREVÉ',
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
// muret tout autour du trou (h = hauteur), avec une ouverture côté droit si open
function holeWall(h, open = false) {
  const H = HOLE, t = 0.3, g = 0.8;
  const w = [
    { kind: 'concrete', x: H.x, y: h / 2, z: H.z - H.hz - g, hx: H.hx + g + t, hy: h / 2, hz: t },
    { kind: 'concrete', x: H.x, y: h / 2, z: H.z + H.hz + g, hx: H.hx + g + t, hy: h / 2, hz: t },
    { kind: 'concrete', x: H.x - H.hx - g, y: h / 2, z: H.z, hx: t, hy: h / 2, hz: H.hz + g - t },
  ];
  if (!open) w.push({ kind: 'concrete', x: H.x + H.hx + g, y: h / 2, z: H.z, hx: t, hy: h / 2, hz: H.hz + g - t });
  return w;
}

// remorque attelée derrière la voiture n°i (même cap)
const remorque = (car, i) => ({ kind: 'remorque', tow: i, x: car.x - Math.sin(car.yaw) * 4.6, z: car.z - Math.cos(car.yaw) * 4.6, yaw: car.yaw });
// trou « perpendiculaire » : la fosse est fermée par de hauts murs, avec une fenêtre en hauteur côté droit
export function wallWindow(y0 = 3.2, y1 = 6.0, zw = 2.7) {
  const H = HOLE, g = 0.8, t = 0.3, h = 8, wx = H.x + H.hx + g, span = H.hz + g - t;
  const C = (ya, yb, za, zb) => ({ kind: 'concrete', x: wx, y: (ya + yb) / 2, z: (za + zb) / 2, hx: t, hy: (yb - ya) / 2, hz: (zb - za) / 2 });
  return [
    { kind: 'concrete', x: H.x, y: h / 2, z: H.z - H.hz - g, hx: H.hx + g + t, hy: h / 2, hz: t },
    { kind: 'concrete', x: H.x, y: h / 2, z: H.z + H.hz + g, hx: H.hx + g + t, hy: h / 2, hz: t },
    { kind: 'concrete', x: H.x - H.hx - g, y: h / 2, z: H.z, hx: t, hy: h / 2, hz: span },
    C(0, y0, -span, span), C(y1, h, -span, span), C(y0, y1, -span, -zw), C(y0, y1, zw, span),
  ];
}
// ce qui doit finir dans le trou : les voitures d'essai et les remorques
export const scores = (spec) => !spec.kind || spec.kind === 'car' || spec.kind === 'remorque';

// Chaque niveau : titre, chrono (s), véhicules (x, z, cap, pannes, kind), obstacles fixes, cônes.
//  kind : 'car' (voiture d'essai, à mettre dans le trou), 'chariot' (chariot élévateur), 'grue' (mini-grue sur roues)
//  zone : zone interdite aux mannequins (rectangle x0..x1, z0..z1) : la voiture doit y entrer avec son élan
//  dark : lumières éteintes (phares qui éclairent mal, lampes à porter)
//  blind : le grutier ne voit rien (les autres le guident) ; ice : sol en glace, ça patine
// cap (yaw) : 0 = le véhicule regarde vers +z ; -PI/2 = vers la gauche (le trou).
const L = -Math.PI / 2;
export const LEVELS = [
  {
    name: 'Essai n°1 : Calibrage',
    brief: 'Une voiture, un trou. Mettez la voiture dans le trou.',
    time: 60,
    cars: [{ x: 22, z: 0, yaw: L, color: 0 }],
    boxes: [],
    cones: [[4, -3], [4, 3], [-6, -5], [-6, 5], [-12, -6.5], [-12, 6.5]],
  },
  {
    name: 'Essai n°2 : Duo',
    brief: 'Deux voitures, deux conducteurs. Les deux dans le trou.',
    time: 75,
    cars: [{ x: 22, z: -6, yaw: L, color: 1 }, { x: 22, z: 6, yaw: L, color: 2 }],
    boxes: [barrier(2, 0, 6, Math.PI / 2), bollard(-8, -2), bollard(-8, 2)],
    cones: [[10, -2], [10, 2], [-4, -9], [-4, 9], [-12, 0]],
  },
  {
    name: 'Essai n°3 : Auto-école',
    brief: 'Double commande : le conducteur a les pédales, le passager avant a le volant. Parlez-vous.',
    time: 75,
    cars: [{ x: 24, z: 0, yaw: L, color: 1, pannes: ['ecole'], ecole: true }],
    boxes: [barrier(14, -5, 10, Math.PI / 2), barrier(4, 5, 10, Math.PI / 2), barrier(-6, -5, 10, Math.PI / 2), bollard(-12, -2.5), bollard(-12, 2.5)],
    cones: [[19, 2], [19, -2], [9, 0], [9, -3], [-1, 0], [-1, 3]],
  },
  {
    name: 'Essai n°4 : Cul-de-sac',
    brief: 'Pas de marche arrière. Sortez la voiture de l\'impasse en poussant à deux.',
    time: 90,
    cars: [{ x: 24, z: 12, yaw: Math.PI / 2, color: 3, pannes: ['arriere'] }],
    boxes: [
      wallC(25, 9.6, 6.5, 0.4), wallC(25, 14.4, 6.5, 0.4), wallC(31.2, 12, 0.4, 2.8),
      barrier(6, -4, 8, 0.3), barrier(-6, 6, 7, -0.4),
    ],
    cones: [[17, 10.5], [17, 13.5], [0, 0], [-10, -8]],
  },
  {
    name: 'Essai n°5 : Sans freins, sans moteur',
    brief: 'Une voiture sans freins, une sans moteur. Les deux dans le trou.',
    time: 90,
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
    name: 'Essai n°6 : Zone interdite',
    brief: 'Après la ligne rouge, un laser grille les mannequins. Lancez la voiture : elle doit finir dans le trou toute seule.',
    time: 75,
    cars: [{ x: 26, z: 0, yaw: L, color: 2 }],
    zone: { x0: -26, x1: 6, z0: -22, z1: 22 },
    boxes: [bollard(-4, -2.7), bollard(-4, 2.7), bollard(-11, -5.5), bollard(-11, 5.5), barrier(0, -12, 10, 0), barrier(0, 12, 10, 0)],
    cones: [[14, -4], [14, 4]],
  },
  {
    name: 'Essai n°7 : Roues bloquées',
    brief: 'Cette voiture ne roule plus du tout. Le chariot élévateur, lui, marche.',
    time: 120,
    cars: [
      { x: 6, z: -8, yaw: 0, color: 3, pannes: ['bloquee'] },
      { kind: 'chariot', x: 24, z: -8, yaw: L },
    ],
    boxes: [barrier(-4, 8, 10, 0.2), bollard(14, 2), bollard(14, -2)],
    cones: [[0, 0], [-10, -9], [-10, 9]],
  },
  {
    name: 'Essai n°8 : Panne de courant',
    brief: 'Plus de lumière. Les phares éclairent mal. Prenez les lampes (F) et guidez le conducteur.',
    time: 100,
    dark: true,
    cars: [{ x: 24, z: 10, yaw: L, color: 1 }],
    lamps: [[26, 4], [26, -4], [20, -12]],
    boxes: [barrier(10, 4, 10, Math.PI / 2), barrier(-2, -6, 10, Math.PI / 2), barrier(-2, 12, 6, Math.PI / 2), bollard(-11, -2), bollard(-11, 2)],
    cones: [[16, 12], [4, -2], [-8, 8]],
  },
  {
    name: 'Essai n°9 : La mini-grue',
    brief: 'Le trou est entouré d\'un mur. Approchez la mini-grue, sortez les pieds (X), accrochez la voiture (Espace) et passez-la par-dessus.',
    time: 120,
    cars: [
      { x: 2, z: 8, yaw: L, color: 4, pannes: ['moteur'] },
      { kind: 'grue', x: 22, z: 6, yaw: L },
    ],
    boxes: [...holeWall(2.0), barrier(12, -6, 8, 0.4)],
    cones: [[8, 0], [-6, 10], [-6, -10]],
  },
  {
    name: 'Essai n°10 : Tremplin',
    brief: 'Direction inversée, zone interdite, et un tremplin. Prenez de l\'élan.',
    time: 90,
    cars: [{ x: 26, z: -10, yaw: L, color: 2, pannes: ['inverse'] }],
    zone: { x0: -26, x1: -3, z0: -22, z1: 22 },
    boxes: [
      ...holeWall(1.2),
      { kind: 'ramp', x: HOLE.x + HOLE.hx + 4.4, y: 0.2, z: HOLE.z, hx: 3.6, hy: 0.6, hz: 2.4, rotZ: -0.22 },
      barrier(8, -8, 8, 0.5), barrier(8, 8, 8, -0.5),
    ],
    cones: [[14, 0], [2, -4], [2, 4]],
  },
  {
    name: 'Essai n°11 : Poussée générale',
    brief: 'Deux voitures sans moteur. Pas de conducteur qui tienne : tout le monde pousse.',
    time: 110,
    cars: [{ x: 18, z: -8, yaw: L, color: 0, pannes: ['moteur'] }, { x: 18, z: 8, yaw: L, color: 3, pannes: ['moteur'] }],
    boxes: [barrier(6, 0, 10, Math.PI / 2), bollard(-6, -4), bollard(-6, 4)],
    cones: [[12, -2], [12, 2], [-2, 10], [-2, -10]],
  },
  {
    name: 'Essai n°12 : Patinoire',
    brief: 'Le sol est en glace. Freinez tôt, braquez doucement.',
    time: 75,
    ice: true,
    cars: [{ x: 24, z: 8, yaw: L, color: 2 }],
    boxes: [barrier(10, -4, 12, Math.PI / 2), barrier(-2, 6, 12, Math.PI / 2), bollard(-11, -3), bollard(-11, 3)],
    cones: [[16, 0], [4, -2], [4, 2], [-8, -8], [-8, 8]],
  },
  {
    name: 'Essai n°13 : Grue à l\'aveugle',
    brief: 'La cabine de la grue est occultée : le grutier ne voit rien. Les autres le guident à la voix.',
    time: 140,
    blind: true,
    cars: [{ x: 0, z: -8, yaw: L, color: 1, pannes: ['moteur'] }, { kind: 'grue', x: 20, z: -2, yaw: L }],
    boxes: [...holeWall(2.0)],
    cones: [[8, 6], [-6, 10]],
  },
  {
    name: 'Essai n°14 : La remorque',
    brief: 'La voiture tire une remorque. Les deux doivent finir dans le trou.',
    time: 100,
    cars: [{ x: 26, z: -12, yaw: L, color: 4 }, remorque({ x: 26, z: -12, yaw: L }, 0)],
    boxes: [barrier(12, -2, 14, Math.PI / 2), barrier(0, 8, 14, Math.PI / 2), bollard(-11, -3), bollard(-11, 3)],
    cones: [[18, -6], [6, 2], [-6, -6]],
  },
  {
    name: 'Essai n°15 : Golf de nuit',
    brief: 'Noir complet et zone interdite. Placez les lampes, puis lancez la voiture.',
    time: 100,
    dark: true,
    cars: [{ x: 26, z: 6, yaw: L, color: 0 }],
    zone: { x0: -26, x1: 4, z0: -22, z1: 22 },
    lamps: [[24, 0], [20, -6], [20, 10]],
    boxes: [bollard(-4, -2.8), bollard(-4, 2.8), barrier(-10, -9, 8, 0), barrier(-10, 9, 8, 0)],
    cones: [[12, -3], [12, 3]],
  },
  {
    name: 'Essai n°16 : Auto-école sur glace',
    brief: 'Double commande, et le sol est en glace. Parlez-vous beaucoup.',
    time: 90,
    ice: true,
    cars: [{ x: 24, z: -6, yaw: L, color: 1, pannes: ['ecole'], ecole: true }],
    boxes: [barrier(12, 4, 12, Math.PI / 2), barrier(0, -6, 12, Math.PI / 2), bollard(-11, -3), bollard(-11, 3)],
    cones: [[18, 0], [6, 0], [-6, 0]],
  },
  {
    name: 'Essai n°17 : Grue aveugle, zone interdite',
    brief: 'Le grutier ne voit rien et la grue ne doit pas entrer dans la zone rouge. Guidez-le au centimètre.',
    time: 150,
    blind: true,
    cars: [{ x: -2, z: 8, yaw: L, color: 3, pannes: ['moteur'] }, { kind: 'grue', x: 20, z: 0, yaw: L }],
    zone: { x0: -26, x1: -13, z0: -22, z1: 22 },
    boxes: [...holeWall(2.0)],
    cones: [[8, -6], [8, 6]],
  },
  {
    name: 'Essai n°18 : Poussée dans le noir',
    brief: 'Deux voitures sans moteur, sans lumière. Les lampes, puis tout le monde pousse.',
    time: 130,
    dark: true,
    cars: [{ x: 16, z: -6, yaw: L, color: 2, pannes: ['moteur'] }, { x: 16, z: 6, yaw: L, color: 4, pannes: ['moteur'] }],
    lamps: [[24, 0], [10, 0], [0, -10], [0, 10]],
    boxes: [barrier(4, 0, 8, Math.PI / 2), bollard(-8, -4), bollard(-8, 4)],
    cones: [[8, -10], [8, 10]],
  },
  {
    name: 'Essai n°19 : Grue aveugle dans le noir',
    brief: 'Noir complet, et le grutier ne voit rien. Éclairez le chemin, guidez la grue.',
    time: 160,
    dark: true, blind: true,
    cars: [{ x: 2, z: -8, yaw: L, color: 0, pannes: ['moteur'] }, { kind: 'grue', x: 22, z: 4, yaw: L }],
    lamps: [[26, 0], [12, -6], [-12, 8]],
    boxes: [...holeWall(2.2), barrier(12, 8, 8, 0.3)],
    cones: [[6, 4], [-6, -10]],
  },
  {
    name: 'Essai n°20 : Le trou dans le mur',
    brief: 'Le trou est dans le mur, à trois mètres et demi de haut. Pied au plancher sur le tremplin.',
    time: 90,
    cars: [{ x: 26, z: 0, yaw: L, color: 3 }],
    boxes: [
      ...wallWindow(3.6, 6.4),
      { kind: 'ramp', x: -10.5, y: 0.67, z: HOLE.z, hx: 3.5, hy: 0.6, hz: 2.4, rotZ: -0.36 },
      barrier(10, -6, 8, 0), barrier(10, 6, 8, 0),
    ],
    cones: [[18, -3], [18, 3], [2, -3], [2, 3]],
  },
];

// le gros bouton rouge « recommencer l'essai » (près du départ)
export const RESET_BUTTON = { x: 31.5, z: -9 };

// deux tailles de labo : le labo d'essais normal, et le grand hall de Crash-Duel (trou au milieu)
const MODES = {
  lab: { A: { hx: 40, hz: 26 }, H: { x: -21, z: 0, hx: 4, hz: 4.6 }, R: { x: 31.5, z: -9 } },
  duel: { A: { hx: 92, hz: 28 }, H: { x: -80, z: 0, hx: 5.5, hz: 6 }, R: { x: 0, z: -400 } },
};
// change la taille du labo (renvoie true si elle a changé). Tout le monde lit ARENA et HOLE en direct.
export function setArenaMode(mode = 'lab') {
  if (ARENA.mode === mode || !MODES[mode]) return false;
  const M = MODES[mode];
  Object.assign(ARENA, M.A, { mode }); Object.assign(HOLE, M.H); Object.assign(RESET_BUTTON, M.R);
  return true;
}

// tous les points d'apparition des mannequins (à droite, derrière les voitures)
export function spawnPoint(i) {
  if (ARENA.mode === 'duel') { const t = i % 2, side = t ? 1 : -1; return { x: 87, z: side * (5 + Math.floor(i / 2) * 5), yaw: -Math.PI / 2 }; }
  return { x: 28 - (i % 2) * 2.5, z: -4 + Math.floor(i / 2) * 2.5 + (i % 2) * 4, yaw: Math.PI / 2 };
}

export function inHole(x, y, z) {
  return y < -1.0 && Math.abs(x - HOLE.x) < HOLE.hx + 0.3 && Math.abs(z - HOLE.z) < HOLE.hz + 0.3;
}
export function overHole(x, z, m = 0) {
  return Math.abs(x - HOLE.x) < HOLE.hx - m && Math.abs(z - HOLE.z) < HOLE.hz - m;
}

export function inZone(z, x, zz, m = 0) {
  return !!z && x > z.x0 - m && x < z.x1 + m && zz > z.z0 - m && zz < z.z1 + m;
}

// ---------- Mode Boucle ----------
// Chaque manche dure 1 minute (ou plus avec les cartes). Les voitures des manches précédentes
// rejouent leurs commandes (on peut les dévier) et gardent leurs dégâts. Objectif : 15 voitures dans le trou.
export const LOOP = { goal: 15, rounds: 20, baseTime: 60, maxTime: 240 };
// places de départ des voitures (une par manche, toutes différentes : au début d'une manche,
// toutes les voitures rejouées sont à leur départ en même temps)
const SPOTS = [[18, 0], [18, -6], [18, 6], [25, 0], [25, -12], [25, 12], [18, -12], [18, 12], [25, -6], [25, 6],
  [32, 0], [32, -6], [32, 6], [18, -18], [18, 18], [25, -18], [25, 18], [32, -12], [32, 12], [32, -18], [32, 18]];
// une couleur bien distincte par manche
export function loopColor(j) {
  const h = ((j * 137.508) % 360) / 360, s = 0.78, l = j % 2 ? 0.45 : 0.56;
  const f = (n) => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return (Math.round(f(0) * 255) << 16) | (Math.round(f(8) * 255) << 8) | Math.round(f(4) * 255);
}
// Les cartes proposées entre les manches
export const CARDS = {
  grue: { t: 'Mini-grue', d: 'Une grue arrive et reste pour toutes les manches suivantes. Pour porter les épaves.', ic: '🏗️' },
  temps: { t: '+30 secondes', d: 'Chaque manche dure 30 secondes de plus (4 minutes maximum).', ic: '⏱️' },
  roquette: { t: 'Lance-roquettes', d: 'À pied, clic gauche : tire une roquette (une toutes les 3 s). Ça pousse fort.', ic: '🚀' },
  mines: { t: 'Mines', d: 'À pied, G : pose une mine (3 par manche). Elle saute quand une voiture roule dessus.', ic: '💣' },
  muscle: { t: 'Gros bras', d: 'Les mannequins poussent 50 % plus fort.', ic: '💪' },
  blinde: { t: 'Blindage', d: 'Toutes les voitures prennent deux fois moins de dégâts.', ic: '🛡️' },
  turbo: { t: 'Moteur gonflé', d: '+35 % de puissance pour toutes les voitures.', ic: '🔥' },
  garage: { t: 'Garage', d: 'Répare toutes les voitures de moitié, tout de suite.', ic: '🔧' },
  suivante: { t: 'Bouton « manche suivante »', d: 'Débloque la touche Entrée : finir la manche tout de suite, sans attendre la fin de la minute.', ic: '⏭️' },
  glace: { t: 'Patinoire', d: 'Prochaine manche sur la glace. Récompense : la voiture de cette manche compte double.', ic: '🧊', hard: true },
  nuit: { t: 'Panne de courant', d: 'Prochaine manche dans le noir. Récompense : +30 secondes pour toutes les manches.', ic: '🌑', hard: true },
};
// événements obligatoires (tirés au hasard de temps en temps, on ne choisit pas)
export const EVENTS = {
  glace: 'sol en glace', nuit: 'panne de courant', laser: 'zone laser au milieu',
  freins: 'la nouvelle voiture n\'a plus de freins', inverse: 'direction inversée sur la nouvelle voiture', moteur: 'la nouvelle voiture n\'a pas de moteur',
};
// petit générateur pseudo-aléatoire : mêmes obstacles chez tout le monde
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// obstacles simples posés au début de la partie (ils restent toute la partie)
function loopObstacles(seed) {
  const R = rng(seed), out = [], used = [];
  for (let tries = 0; out.length < 7 && tries < 200; tries++) {
    const x = -11 + R() * 23, z = -21 + R() * 42;
    if (used.some(([ux, uz]) => Math.hypot(ux - x, uz - z) < 7)) continue;
    used.push([x, z]);
    const t = R();
    if (t < 0.4) out.push(barrier(x, z, 4 + R() * 3, R() * Math.PI));
    else if (t < 0.7) out.push(wallC(x, z, 0.8 + R() * 1.2, 0.8 + R() * 1.2, 1.2));
    else { for (let i = 0; i < 3; i++) out.push(bollard(x + (i - 1) * 1.6 * Math.cos(t * 9), z + (i - 1) * 1.6 * Math.sin(t * 9))); }
  }
  return out;
}
export const loopTime = (perm) => Math.min(LOOP.maxTime, LOOP.baseTime + 30 * perm.filter((p) => p === 'temps').length);
// niveau de la manche m (même résultat chez tout le monde)
export function loopLevel(d) {
  const cars = [];
  for (let j = 0; j <= d.m; j++) {
    const [x, z] = SPOTS[j % SPOTS.length];
    cars.push({ x, z, yaw: L, color: 0, hex: loopColor(j), manche: j });
  }
  if (d.ev === 'freins' || d.ev === 'inverse' || d.ev === 'moteur') cars[d.m].pannes = [d.ev];
  if (d.perm.includes('grue')) cars.push({ kind: 'grue', x: 4, z: -21, yaw: 0 });
  const dark = d.mod === 'nuit' || d.ev === 'nuit';
  return {
    loop: true,
    name: `Manche ${d.m + 1} / ${LOOP.rounds}`,
    brief: d.m === 0 ? 'Mettez la voiture dans le trou. Chaque manche sera rejouée ensuite.' : `La voiture de la manche ${d.m + 1} arrive. Les ${d.m} autres rejouent leur trajet.`,
    time: d.time, ice: d.mod === 'glace' || d.ev === 'glace', dark,
    lamps: dark ? [[26, -3], [26, 3], [12, -10], [12, 10], [-8, 0]] : undefined,
    zone: d.ev === 'laser' ? { x0: -13, x1: -6, z0: -26, z1: 26 } : undefined,
    cars, boxes: loopObstacles(d.seed || 1), cones: [],
  };
}

// ---------- Crash-Duel ----------
// Deux équipes (Orange, Bleu) sur un long parcours : départ côte à côte à un bout, le trou à l'autre bout.
// Manche 1 : une voiture par équipe, ensuite deux. Pas de chrono : la première équipe qui a mis toutes ses
// voitures dans le trou gagne la manche. Le parcours est symétrique (Orange à gauche, Bleu à droite).
export const DUEL = { rounds: 5, win: 3, colors: [0xff7a1a, 0x2d7cff], names: ['ORANGE', 'BLEU'], css: ['#ff9a3a', '#4f9bff'] };
export const DUEL_LAYOUTS = {
  normal: { t: 'Le parcours', d: 'Tremplin, tunnels noirs, zone laser (voitures seulement), puis le trou tout au bout.' },
  chicane: { t: 'Chicane', d: 'Des barrières en plus partout. Ça va frotter.' },
  glace: { t: 'Patinoire', d: 'Sol en glace. Freinez tôt.' },
  nuit: { t: 'Panne de courant', d: 'Il fait noir. Prenez les lampes.' },
  pannes: { t: 'Moteurs HS', d: 'Une voiture par équipe est en panne. Poussez, ou prenez la grue.' },
};
export const DUEL_ITEMS = {
  roquette: { t: 'Roquette', ic: '🚀' }, mine: { t: 'Mine', ic: '💣' }, glace: { t: 'Rayon de glace', ic: '🧊' },
  iem: { t: 'Klaxon IEM', ic: '📯' }, turbo: { t: 'Turbo', ic: '🔥' }, laser: { t: 'Laser orbital', ic: '🛰️' },
  sniper: { t: 'Sniper (crève un pneu)', ic: '🎯' },
};
export const DUEL_CRATES = [[44, -20], [44, 20], [-40, -18], [-40, 18]];
export const DUEL_CRATE_RESPAWN = 25; // secondes avant qu'une caisse revienne
// le parcours, de la ligne de départ (x = 80) vers le trou (x = -80)
const TUN = { x0: 12, x1: 34, z0: 6, z1: 14, h: 4.6 };
export const DUEL_ZONE = { x0: -26, x1: 4, z0: -28, z1: 28, foot: true };
export function duelTunnels() { return [-1, 1].map((s) => ({ x0: TUN.x0, x1: TUN.x1, z0: s < 0 ? -TUN.z1 : TUN.z0, z1: s < 0 ? -TUN.z0 : TUN.z1, h: TUN.h })); }
// points de passage du robot (côté Bleu, z > 0)
export const DUEL_ROUTE = [[56, 18], [38, 10], [8, 10], [-30, 7], [-66, 2]];
export function duelOrder(seed) {
  const R = rng(seed), rest = ['chicane', 'glace', 'nuit', 'pannes'];
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  return ['normal', ...rest];
}
export function duelLevel(d) {
  const R = rng(d.seed * 31 + d.m), lay = d.layout;
  const half = []; // côté Orange (z < 0) ; le côté Bleu est le miroir. Les boîtes centrées (z = 0) ne sont pas doublées.
  const mid = [];
  const C = (x, z, hx, hz, h = 2.2) => ({ kind: 'concrete', x, y: h / 2, z, hx, hy: h / 2, hz });
  // 1) un muret en travers, avec un tremplin au milieu pour sauter par-dessus (ou on fait le tour)
  mid.push(C(50, 0, 0.35, 10, 1.0));
  mid.push({ kind: 'ramp', x: 56.5, y: 0.2, z: 0, hx: 3.8, hy: 0.6, hz: 3, rotZ: -0.22 });
  // 2) un gros bloc de béton sur toute la largeur, traversé par deux tunnels sans lumière (un par équipe)
  const T = TUN, xc = (T.x0 + T.x1) / 2, hxT = (T.x1 - T.x0) / 2;
  mid.push(C(xc, 0, hxT, T.z0, T.h));
  half.push(C(xc, -(T.z1 + 28) / 2, hxT, (28 - T.z1) / 2, T.h));
  half.push({ ...C(xc, -(T.z0 + T.z1) / 2, hxT, (T.z1 - T.z0) / 2 + 0.1, 0.5), y: T.h + 0.25 }); // toit du tunnel
  // 3) zone laser : interdite à pied, les voitures passent. Quelques plots pour slalomer.
  for (const [x, z] of [[-4, -8], [-14, -3], [-20, -12]]) half.push(bollard(x, z));
  // 4) avant le trou : barrières en biais
  half.push(barrier(-50, -14, 8, 0.5));
  if (lay === 'chicane') for (let k = 0; k < 5; k++) half.push(barrier(-34 - R() * 34, -4 - R() * 20, 5 + R() * 3, R() * Math.PI));
  else for (let k = 0; k < 2; k++) half.push(wallC(-36 - R() * 30, -16 - R() * 8, 0.9, 0.9, 1.2));
  const boxes = [...mid];
  for (const b of half) { boxes.push(b); boxes.push({ ...b, z: -b.z, rotY: b.rotY ? -b.rotY : 0 }); }
  // voitures côte à côte sur la ligne de départ : une par équipe à la manche 1, deux ensuite
  const n = d.m === 0 ? 1 : 2, cars = [];
  for (let t = 0; t < 2; t++) for (let k = 0; k < n; k++) {
    const side = t ? 1 : -1, z = side * (n === 1 ? 8 : k ? 13 : 5);
    cars.push({ x: 78, z, yaw: -Math.PI / 2, color: 0, hex: DUEL.colors[t], team: t, tag: `${DUEL.names[t]}${n > 1 ? ' ' + (k + 1) : ''}`, pannes: lay === 'pannes' && k === n - 1 ? ['moteur'] : undefined });
  }
  // chariot élévateur et grue, à tout le monde, toujours là (on les pousse, on ne les casse pas)
  cars.push({ kind: 'grue', x: 42, z: 0, yaw: -Math.PI / 2 }, { kind: 'chariot', x: -40, z: 0, yaw: -Math.PI / 2 });
  const dark = lay === 'nuit';
  return {
    duel: true, arena: 'duel', name: `Manche ${d.m + 1} : ${DUEL_LAYOUTS[lay].t}`, brief: DUEL_LAYOUTS[lay].d,
    time: 0, ice: lay === 'glace', dark, lamps: dark ? [[84, -14], [84, 14], [40, -20], [40, 20], [-30, -10], [-30, 10], [-60, 0]] : undefined,
    zone: DUEL_ZONE,
    tunnels: duelTunnels(),
    cars, boxes, cones: [],
  };
}
