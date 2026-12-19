// L'aérodrome de tournage et les niveaux (les « cascades » à filmer).
// La physique (hôte), l'affichage et les collisions du mannequin lisent les mêmes données.

// Un vieil aérodrome : une longue piste (axe x), de l'herbe autour, une clôture, des hangars au départ (x > 0).
export const ARENA = { hx: 130, hz: 34, wallH: 3, mode: 'aero' };
// le trou (fosse de réception), loin sur la piste
export const HOLE = { x: -80, z: 0, hx: 5, hz: 6, depth: 6 };
export const RESET_BUTTON = { x: 121, z: -14 };
// zone de stockage des accessoires (devant les hangars) : là où on les trouve au début
export const STORE = { x: 98, z: 0 };

export function setArenaMode() { return false; }

export const PANNES = {
  moteur: 'MOTEUR HS',
  freins: 'FREINS HS',
  inverse: 'DIRECTION INVERSÉE',
  bloquee: 'ROUES BLOQUÉES',
  pneu: 'PNEU CREVÉ',
};

// couleurs des voitures de cascade
export const CAR_COLORS = [0xe2432f, 0xffc21a, 0x2d6cdf, 0xf2f2ee, 0x29b36b, 0x9a5cff];

// Boîtes fixes : sol troué, fosse, clôture extérieure.
export function baseBoxes() {
  const b = [];
  const { hx, hz } = ARENA;
  const wallH = 40; // la clôture se voit à 3 m, mais elle arrête aussi les voitures qui volent très haut
  const H = HOLE;
  const t = 0.5;
  const x0 = -hx, x1 = hx, z0 = -hz, z1 = hz;
  const hxl = H.x - H.hx, hxr = H.x + H.hx, hzl = H.z - H.hz, hzr = H.z + H.hz;
  const slab = (ax, bx, az, bz) => b.push({ kind: 'floor', x: (ax + bx) / 2, y: -t / 2, z: (az + bz) / 2, hx: (bx - ax) / 2, hy: t / 2, hz: (bz - az) / 2 });
  slab(x0, hxl, z0, z1);
  slab(hxr, x1, z0, z1);
  slab(hxl, hxr, z0, hzl);
  slab(hxl, hxr, hzr, z1);
  const d = H.depth;
  b.push({ kind: 'pit', x: H.x - H.hx - 0.25, y: -d / 2, z: H.z, hx: 0.25, hy: d / 2, hz: H.hz + 0.5 });
  b.push({ kind: 'pit', x: H.x + H.hx + 0.25, y: -d / 2, z: H.z, hx: 0.25, hy: d / 2, hz: H.hz + 0.5 });
  b.push({ kind: 'pit', x: H.x, y: -d / 2, z: H.z - H.hz - 0.25, hx: H.hx, hy: d / 2, hz: 0.25 });
  b.push({ kind: 'pit', x: H.x, y: -d / 2, z: H.z + H.hz + 0.25, hx: H.hx, hy: d / 2, hz: 0.25 });
  b.push({ kind: 'pitfloor', x: H.x, y: -d - 0.25, z: H.z, hx: H.hx + 0.5, hy: 0.25, hz: H.hz + 0.5 });
  // clôture (murs bas)
  b.push({ kind: 'wall', x: 0, y: wallH / 2, z: -hz - 0.5, hx: hx + 1, hy: wallH / 2, hz: 0.5 });
  b.push({ kind: 'wall', x: 0, y: wallH / 2, z: hz + 0.5, hx: hx + 1, hy: wallH / 2, hz: 0.5 });
  b.push({ kind: 'wall', x: -hx - 0.5, y: wallH / 2, z: 0, hx: 0.5, hy: wallH / 2, hz: hz });
  b.push({ kind: 'wall', x: hx + 0.5, y: wallH / 2, z: 0, hx: 0.5, hy: wallH / 2, hz: hz });
  // les deux hangars (derrière le départ, de chaque côté de la piste) et la tour de contrôle
  for (const z of [-25, 25]) b.push({ kind: 'hangar', x: 116, y: 4, z, hx: 12, hy: 4, hz: 7 });
  b.push({ kind: 'tower', x: 60, y: 6, z: -29, hx: 2.5, hy: 6, hz: 2.5 });
  return b;
}

export const scores = (spec) => !!spec.stunt;
const barrier = (x, z, len, rotY = 0) => ({ kind: 'barrier', x, y: 0.45, z, hx: len / 2, hy: 0.45, hz: 0.3, rotY });

// ---------- Accessoires débloqués au fil des niveaux (le « hangar ») ----------
// Chaque niveau réussi en débloque un : il est ajouté à la zone de stockage des niveaux suivants.
export const UNLOCK_NAMES = {
  dosdane: 'Dos d\'âne', rampe: 'Tremplin', huile: 'Tache d\'huile', glace: 'Plaque de glace', carton: 'Cartons',
  vrille: 'Tremplin vrille', baril: 'Baril explosif', nitro: 'Plaque nitro', grande: 'Méga-tremplin', trepied: 'Caméra sur pied',
};

// Les voitures : stunt = voiture de cascade (on la conduit pendant la prise) ; cible = voiture garée à percuter.
const S = -Math.PI / 2; // regarde vers -x (vers le bout de la piste)
const stunt = (z = 0, color = 0, extra = {}) => ({ x: 112, z, yaw: S, color, stunt: true, ...extra });
const cible = (x, z, yaw = 0, color = 3) => ({ x, z, yaw, color, cible: true, tag: 'CIBLE', hex: 0xffffff });
// engins pour déplacer les gros accessoires
export const ENGINS = [{ kind: 'chariot', x: 104, z: -12, yaw: S }, { kind: 'grue', x: 104, z: 13, yaw: S }];
// accessoire : type, position (près de la zone de stockage par défaut), cap
const p = (type, x, z, yaw = S) => ({ type, x, z, yaw });
// rangée d'accessoires identiques dans la zone de stockage
const row = (type, n, x0, z0, dx = 0, dz = 1.2, yaw = S) => Array.from({ length: n }, (_, i) => p(type, x0 + dx * i, z0 + dz * i, yaw));
// tas de cartons (carré n x n, sur 2 étages)
const pile = (x, z, n = 3, floors = 2) => { const o = []; for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) o.push({ type: 'carton', x: x + i * 0.85, z: z + j * 0.85, yaw: 0, y: 0.4 + f * 0.82 }); return o; };

// Défis possibles (vérifiés par l'hôte pendant la prise) :
//  bump  : passer sur un dos d'âne à au moins n km/h
//  hole  : sauter par-dessus le trou (décoller avant, atterrir après)
//  spin  : faire n toupies (tête-à-queue complets)
//  hits  : percuter n voitures cibles
//  cartons, booms : casser n cartons, faire exploser n barils
//  roll  : faire n tonneaux en l'air ;  kmh : atteindre n km/h
//  air   : faire un saut de n mètres ;  inhole : n voitures dans le trou ; ejects : n cascadeurs éjectés
//  duo   : n chocs entre deux voitures de cascade
export const LEVELS = [
  {
    name: 'Dos d\'âne à 130',
    brief: 'Posez le dos d\'âne sur la piste (chariot élévateur, grue, ou à pousser), puis passez dessus à 130 km/h ou plus.',
    goal: { k: 'bump', n: 130, t: 'Passer le dos d\'âne à 130 km/h' }, target: 300,
    cars: [stunt(0, 0)], props: [p('dosdane', 96, 6, 0)], unlock: 'rampe',
  },
  {
    name: 'Le grand saut',
    brief: 'Le tremplin doit vous envoyer par-dessus le trou. Il faut au moins 90 km/h en arrivant dessus.',
    goal: { k: 'hole', n: 1, t: 'Sauter par-dessus le trou' }, target: 700,
    cars: [stunt(0, 1)], props: [p('rampe', 96, 6)], unlock: 'huile',
  },
  {
    name: 'Toupie',
    brief: 'Taches d\'huile et plaque de glace : faites tourner la voiture sur elle-même.',
    goal: { k: 'spin', n: 1, t: 'Faire une toupie complète' }, target: 600,
    cars: [stunt(0, 2)], props: [p('huile', 95, 5), p('huile', 95, 8), p('glace', 99, 7, 0)], unlock: 'glace',
  },
  {
    name: 'Carambolage',
    brief: 'Quatre voitures garées au bout de la piste. Placez les accessoires pour toutes les toucher.',
    goal: { k: 'hits', n: 3, t: 'Percuter 3 voitures cibles' }, target: 1200,
    cars: [stunt(0, 0), cible(-30, -4, 0.3), cible(-36, 3, -0.4, 4), cible(-44, -1, 1.2, 2), cible(-52, 4, 0.1, 5)],
    props: [], unlock: 'carton',
  },
  {
    name: 'Le mur de cartons',
    brief: 'Construisez un mur avec les cartons (F pour les porter), puis foncez dedans.',
    goal: { k: 'cartons', n: 12, t: 'Faire voler 12 cartons' }, target: 900,
    cars: [stunt(0, 3)], props: [...pile(92, 4, 3, 2), ...pile(92, -7, 3, 1)], unlock: 'vrille',
  },
  {
    name: 'Le tonneau',
    brief: 'Le tremplin vrille fait tourner la voiture en l\'air. Au moins 80 km/h pour faire un tour complet.',
    goal: { k: 'roll', n: 1, t: 'Faire un tonneau en l\'air' }, target: 1100,
    cars: [stunt(0, 4)], props: [p('vrille', 95, 6)], unlock: 'baril',
  },
  {
    name: 'Barils explosifs',
    brief: 'Six barils rouges. Ils explosent au moindre choc. Disposez-les bien, et restez loin.',
    goal: { k: 'booms', n: 4, t: 'Faire exploser 4 barils' }, target: 1500,
    cars: [stunt(0, 1)], props: row('baril', 6, 92, 3, 0, 1.3), unlock: 'nitro',
  },
  {
    name: 'Fusée sur le toit',
    brief: 'Une fusée est fixée sur la voiture : Maj pour l\'allumer (3 secondes de carburant). Visez les 200 km/h : prenez de l\'élan avant de l\'allumer.',
    goal: { k: 'kmh', n: 200, t: 'Atteindre 200 km/h' }, target: 1300,
    cars: [stunt(0, 5, { rocket: true })], props: [p('nitro', 95, 6, 0)], unlock: 'grande',
  },
  {
    name: 'Saut de voitures',
    brief: 'Trois voitures garées en travers de la piste. Sautez par-dessus avec le méga-tremplin (110 km/h minimum).',
    goal: { k: 'air', n: 30, t: 'Faire un saut de 30 m' }, target: 1800,
    cars: [stunt(0, 2), cible(10, -2.4, 0, 3), cible(10, 2.4, 0, 4), cible(10, 7.2, 0, 1)],
    props: [p('grande', 94, 6)], unlock: 'trepied',
  },
  {
    name: 'Face à face',
    brief: 'Deux voitures de cascade foncent l\'une vers l\'autre. Faites-les se percuter (sans conducteur, un robot cascadeur fonce tout droit). Un tremplin au milieu ?',
    goal: { k: 'duo', n: 1, t: 'Choc entre les 2 voitures de cascade' }, target: 2200,
    cars: [stunt(0, 0), { x: -55, z: 0, yaw: Math.PI / 2, color: 2, stunt: true }], props: [],
  },
  {
    name: 'Cascade de nuit',
    brief: 'Tournage de nuit : les lampes sont à porter (F). Le cascadeur doit être éjecté de sa voiture. Choc violent obligatoire.',
    goal: { k: 'ejects', n: 1, t: 'Éjecter un cascadeur' }, target: 2000, dark: true,
    lamps: [[95, -4], [95, 4], [60, 0], [20, -6], [-20, 6], [-60, 0]],
    cars: [stunt(0, 3), cible(-40, 0, 1.57, 1)], props: [],
  },
  {
    name: 'Le grand final',
    brief: 'Trois voitures, quatre cibles, tout le hangar. Faites la vidéo la plus explosive de votre carrière.',
    goal: { k: 'booms', n: 2, t: 'Faire exploser 2 barils' }, target: 5000,
    cars: [stunt(-6, 0), stunt(0, 1), stunt(6, 2), cible(-30, -5, 0.4), cible(-34, 5, -0.3, 4), cible(-60, 0, 1.57, 5), cible(-66, 6, 0.8, 2)],
    props: [...row('baril', 4, 90, -6, 0, 1.3), p('rampe', 92, 9)],
  },
];

// Accessoires disponibles au niveau lv : ceux du niveau + un de chaque débloqué avant (rangés devant les hangars)
const BIG = ['rampe', 'vrille', 'grande', 'dosdane'];
export function levelProps(lv) {
  const L = LEVELS[lv];
  const out = [...L.props];
  const unlocked = LEVELS.slice(0, lv).map((l) => l.unlock).filter(Boolean);
  let bi = 0, si = 0;
  for (const t of unlocked) {
    if (BIG.includes(t)) { out.push(p(t, 86 - (bi >> 1) * 10, bi % 2 ? -9 : 9)); bi++; }
    else { out.push(p(t, 107 - (si % 4) * 2.4, -8 - Math.floor(si / 4) * 2.4, 0)); si++; }
  }
  // la caméra sur pied (photo automatique) est toujours là
  if (!out.some((o) => o.type === 'trepied')) out.push(p('trepied', 100, -4, Math.PI));
  return out.map((o) => ({ ...o }));
}
export function unlockedBefore(lv) { return LEVELS.slice(0, lv).map((l) => l.unlock).filter(Boolean); }

// points d'apparition des mannequins (devant les hangars)
export function spawnPoint(i) {
  return { x: 118 - (i % 2) * 2.5, z: -4 + Math.floor(i / 2) * 2.5 + (i % 2) * 4, yaw: Math.PI / 2 };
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
export { barrier };
