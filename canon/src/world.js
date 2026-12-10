// Données de la carte : relief, routes, zones. Tout est déterministe (graine fixe)
// pour que, plus tard en multijoueur, chaque joueur génère exactement la même carte.

export const WORLD = {
  size: 1000, // la carte va de -500 à +500 en X et en Z
  hill: { x: 0, z: 330, radius: 175, height: 72 },
  cannon: { x: 0, z: 318 },
  village: { x: 235, z: 250, radius: 55 },
  forest: { zMin: -470, zMax: 200 },
};

// --- Hasard reproductible ---------------------------------------------------
export function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x, z) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(t) { return t * t * (3 - 2 * t); }

export function valueNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = smooth(x - xi), zf = smooth(z - zi);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi);
  const c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return (a + (b - a) * xf) + ((c + (d - c) * xf) - (a + (b - a) * xf)) * zf;
}

export function fbm(x, z, oct = 4) {
  let v = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { v += amp * valueNoise(x * f, z * f); f *= 2; amp *= 0.5; }
  return v;
}

// --- Routes -----------------------------------------------------------------
// Chaque route est une liste de points (x, z). Elles partent du plateau du canon.
const C = WORLD.cannon;
export const ROADS = [
  // Route nord : lacets qui descendent la colline puis s'enfoncent dans la forêt
  [[C.x, C.z - 22], [-40, 270], [30, 225], [-20, 175], [10, 100], [-30, 20], [20, -80], [-10, -180], [40, -280], [0, -400]],
  // Route ouest : vers le fond de la forêt côté gauche
  [[C.x - 20, C.z - 10], [-90, 290], [-150, 210], [-210, 120], [-250, 0], [-300, -120], [-320, -260], [-360, -380]],
  // Route est : vers le village puis la forêt côté droit
  [[C.x + 20, C.z - 10], [90, 300], [160, 270], [WORLD.village.x - 20, WORLD.village.z], [250, 160], [300, 40], [330, -100], [300, -250], [340, -390]],
  // Traverse au milieu de la forêt
  [[-250, 0], [-120, -60], [-30, 20], [120, -20], [300, 40]],
];

const SEGS = [];
for (const r of ROADS) for (let i = 0; i < r.length - 1; i++) SEGS.push([r[i][0], r[i][1], r[i + 1][0], r[i + 1][1]]);

export function distToRoad(x, z) {
  let best = Infinity;
  for (const [ax, az, bx, bz] of SEGS) {
    const dx = bx - ax, dz = bz - az;
    let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
    t = Math.max(0, Math.min(1, t));
    const px = ax + dx * t - x, pz = az + dz * t - z;
    const d = px * px + pz * pz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

// --- Relief -----------------------------------------------------------------
function rawHeight(x, z) {
  // ondulations douces du sol de la forêt
  let h = (fbm(x * 0.012, z * 0.012) - 0.5) * 12;
  // la colline du canon
  const H = WORLD.hill;
  const dh = Math.hypot(x - H.x, (z - H.z) * 1.15) / H.radius;
  if (dh < 1.6) {
    const k = Math.max(0, 1 - dh);
    h += H.height * smooth(Math.min(1, k * 1.25)) + (fbm(x * 0.04, z * 0.04) - 0.5) * 6 * k;
  }
  // montagnes au loin (nord) pour la silhouette
  if (z < -380) h += Math.pow((-380 - z) / 120, 2) * 55 * (0.6 + fbm(x * 0.01, 3.3));
  // bords de la carte qui remontent
  const edge = Math.max(Math.abs(x), Math.abs(z)) - 440;
  if (edge > 0) h += edge * edge * 0.02;
  return h;
}

const PLATEAU_H = rawHeight(C.x, C.z);

export function heightAt(x, z) {
  let h = rawHeight(x, z);
  // plateau plat sous le canon
  const dc = Math.hypot(x - C.x, z - C.z);
  if (dc < 40) h = PLATEAU_H + (h - PLATEAU_H) * smooth(Math.max(0, (dc - 26) / 14));
  // village sur un replat
  const V = WORLD.village;
  const dv = Math.hypot(x - V.x, z - V.z);
  if (dv < V.radius + 30) {
    const vh = rawHeight(V.x, V.z);
    h = vh + (h - vh) * smooth(Math.max(0, (dv - V.radius) / 30));
  }
  return h;
}

export function plateauHeight() { return PLATEAU_H; }

// Coordonnées affichées aux joueurs : X vers l'est, Y vers le nord (mètres).
export function toGrid(x, z) { return { X: Math.round(x), Y: Math.round(-z) }; }
export function fromGrid(X, Y) { return { x: X, z: -Y }; }

// Est-ce qu'on peut planter un arbre ici ?
export function isForest(x, z) {
  if (Math.abs(x) > 470 || z < WORLD.forest.zMin || z > WORLD.forest.zMax + 60) return false;
  const H = WORLD.hill;
  if (Math.hypot(x - H.x, (z - H.z) * 1.15) < H.radius * 0.95) return false; // colline dégagée
  const V = WORLD.village;
  if (Math.hypot(x - V.x, z - V.z) < V.radius + 12) return false;
  if (distToRoad(x, z) < 7) return false;
  return true;
}
