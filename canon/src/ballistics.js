// Balistique commune : types d'obus, charges de poudre, calcul de la hausse.
// La table de tir du bunker et le canon utilisent exactement les mêmes formules :
// une lecture juste de la table touche la cible (à la dispersion près).

export const GRAVITY = 9.81;
export const BARREL_LEN = 7.4;
export const PIVOT_H = 2.8 + 1.0; // tourillons au-dessus de la base

export const CHARGES = { 1: 70, 2: 95, 3: 120 }; // vitesse à la bouche (m/s)

// Obus du canon. Chaque ennemi a sa munition (consignes affichées dans le bunker).
export const SHELLS = {
  AP: { id: 'AP', name: 'Perforant', short: 'PERF', color: '#3b3f45', band: '#d23a2a', speed: 1.04, radius: 7, desc: 'Perce la carapace de la Bête. Petit rayon (7 m).' },
  HE: { id: 'HE', name: 'Explosif', short: 'EXPL', color: '#5d6a3a', band: '#f0c419', speed: 1.0, radius: 18, desc: 'Gros rayon (18 m). Contre les Rampants. Ricoche sur la carapace.' },
  SH: { id: 'SH', name: 'Shrapnel', short: 'SHRA', color: '#3a5a78', band: '#7fd0ff', speed: 0.98, radius: 26, desc: 'Éclate en l’air (20 m) : contre les Volants.' },
  FU: { id: 'FU', name: 'Fumigène', short: 'FUMI', color: '#8a8a8a', band: '#ffffff', speed: 0.95, radius: 0, desc: 'Colonne de fumée orange : montre l’impact de loin.' },
};
export const SHELL_IDS = ['AP', 'HE', 'SH', 'FU'];

export const deg = (r) => (r * 180) / Math.PI;
export const rad = (d) => (d * Math.PI) / 180;

// azimut (degrés, 0 = nord, sens horaire) et distance horizontale
export function azimuthTo(from, x, z) {
  const dx = x - from.x, dz = z - from.z;
  let az = deg(Math.atan2(dx, -dz)); if (az < 0) az += 360;
  return { az, dist: Math.hypot(dx, dz) };
}

// hausse (degrés) pour toucher à « dist » mètres avec une différence de hauteur dh
// (cible − tourillons). Tir tendu (petite hausse). null si hors de portée.
export function elevationFor(dist, dh, charge, shell = 'HE') {
  const v = CHARGES[charge] * SHELLS[shell].speed, g = GRAVITY, L = BARREL_LEN + 0.6;
  let pitch = 0.1;
  for (let it = 0; it < 6; it++) {
    const dd = dist - Math.cos(pitch) * L;
    const dy = dh - Math.sin(pitch) * L;
    const disc = v ** 4 - g * (g * dd * dd + 2 * dy * v * v);
    if (disc < 0) return null;
    pitch = Math.atan((v * v - Math.sqrt(disc)) / (g * dd));
  }
  if (pitch > rad(45) || pitch < rad(-8)) return null;
  const time = (dist - Math.cos(pitch) * L) / (v * Math.cos(pitch));
  return { el: deg(pitch), time };
}

// petit générateur aléatoire reproductible (même dispersion chez tous les joueurs)
export function seeded(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function gauss(rng) { return Math.sqrt(-2 * Math.log(rng() + 1e-9)) * Math.cos(2 * Math.PI * rng()); }
