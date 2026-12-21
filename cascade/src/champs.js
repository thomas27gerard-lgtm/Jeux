// La carte du mode Tank : une grande campagne perdue au milieu des champs, la nuit.
// Mêmes données pour la physique (hôte), le décor et la police : parcelles, chemins, ferme, bottes de foin…
function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

export const CH = 150; // demi-taille de la carte (300 m x 300 m)
export const ROADS = [
  { x0: -CH, x1: CH, z0: -33, z1: -27 }, // le chemin est-ouest
  { x0: 37, x1: 43, z0: -CH, z1: CH }, // le chemin nord-sud
];
const onRoad = (x, z, m = 0) => ROADS.some((r) => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m);

let cache = null;
export function champsLayout() {
  if (cache) return cache;
  const r = rng(424242);
  // parcelles : blé, herbe, terre labourée, colza
  const KINDS = ['ble', 'ble', 'vert', 'labour', 'colza', 'ble', 'vert', 'labour'];
  const parcels = [];
  const N = 6, S = (CH * 2) / N;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    parcels.push({ x0: -CH + i * S, x1: -CH + (i + 1) * S, z0: -CH + j * S, z1: -CH + (j + 1) * S, kind: KINDS[Math.floor(r() * KINDS.length)], rot: r() < 0.5 ? 0 : 1 });
  }
  const boxes = [];
  const B = (kind, x, z, hx, hy, hz, rotY = 0) => boxes.push({ kind, x, y: hy, z, hx, hy, hz, rotY });
  // la ferme
  B('house', -58, 44, 5, 3.2, 4);
  B('barn', -38, 54, 9, 4.5, 6);
  B('silo', -50, 67, 2.6, 7, 2.6);
  B('silo', -44, 68, 2.2, 6, 2.2);
  B('shed', -66, 62, 4, 2.2, 3);
  B('shed', 60, -62, 5, 2.4, 3.5, 0.4); // un hangar à tracteur, de l'autre côté
  // bottes de foin rondes (en tas)
  const bale = (x, z) => B('bale', x, z, 0.85, 0.85, 0.85, r() * 3);
  for (const [cx, cz, n] of [[-20, 30, 5], [25, 60, 4], [70, 20, 6], [-80, -60, 5], [10, -70, 4], [-100, 10, 4], [95, 95, 5], [-30, -100, 4], [110, -20, 3], [-60, 110, 4]]) {
    for (let k = 0; k < n; k++) bale(cx + (k % 3) * 2.1 + (r() - 0.5) * 0.4, cz + Math.floor(k / 3) * 2.1);
  }
  // poteaux électriques le long du chemin
  for (let x = -CH + 15; x < CH - 10; x += 26) if (Math.abs(x - 40) > 8) B('pole', x, -24.5, 0.18, 4.5, 0.18);
  // quelques grands arbres isolés
  let tries = 0, trees = 0;
  while (trees < 16 && tries++ < 400) {
    const x = (r() * 2 - 1) * (CH - 12), z = (r() * 2 - 1) * (CH - 12);
    if (Math.hypot(x, z) < 30 || onRoad(x, z, 4) || boxes.some((b) => Math.abs(b.x - x) < b.hx + 8 && Math.abs(b.z - z) < b.hz + 8)) continue;
    B('tree', x, z, 0.5, 3, 0.5); trees++;
  }
  // petits tufts de blé / colza (décor seulement)
  const tufts = [];
  for (let k = 0; k < 4200; k++) {
    const p = parcels[Math.floor(r() * parcels.length)];
    if (p.kind !== 'ble' && p.kind !== 'colza') continue;
    const x = p.x0 + 1 + r() * (p.x1 - p.x0 - 2), z = p.z0 + 1 + r() * (p.z1 - p.z0 - 2);
    if (onRoad(x, z, 1.5) || Math.hypot(x, z) < 14) continue;
    tufts.push([x, z, p.kind === 'colza' ? 1 : 0, 0.6 + r() * 0.6, r() * 6.28]);
  }
  return (cache = { parcels, boxes, tufts });
}
export { onRoad };
