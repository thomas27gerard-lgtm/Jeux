// Le bouclier bleu autour de la tour : ni voiture, ni bulldozer, ni grue n'y entre (les joueurs à pied, si). Trois
// sortes : `bas` (un cube au pied de la tour, à sauter), `cage` (sur toute la hauteur, avec des trous à viser) et
// `ascenseur` (il monte et descend : on saute par-dessus, ou on passe dessous).
import { PLATEAU } from './plateau.ts';

export type Sorte = 'bas' | 'cage' | 'ascenseur';
/** `bas` : à quelle hauteur (m) il commence ; `haut` : son épaisseur ; `vz` : sa vitesse (m/s). */
export const ZONE = { x0: -13, x1: 13, y0: -13, y1: 13, haut: 7, bas: 0, vz: 0, sorte: 'bas' as Sorte };
/** Le temps du niveau (s), le même chez tous : le bouclier et les obstacles mobiles en découlent. */
export const horloge = { t: 0 };
/** De combien (m) un point est dans la zone, agrandie de `marge` (négatif : dehors). */
export const profondeur = (x: number, y: number, marge = 0): number => Math.min(x - ZONE.x0, ZONE.x1 - x, y - ZONE.y0, ZONE.y1 - y) + marge;

/** Les trous de la cage, les mêmes sur chaque face : [milieu le long de la face, bas, largeur, hauteur] (m). */
export const TROUS: [number, number, number, number][] = [
  [0, 6.5, 6, 5],
  [-8, 12.5, 5, 4.5],
  [8, 12.5, 5, 4.5],
];
/** L'ascenseur : en bas, il monte, en haut, il redescend (s), et jusqu'où (m). */
const CYCLE = { bas: 6, monte: 3, haut: 6, sommet: 9 } as const;
const doux = (x: number) => x * x * (3 - 2 * x);

/** Le bouclier du niveau : sa sorte, sa hauteur, son milieu et son demi-côté (m). */
export function reglerZone(sorte: Sorte, haut: number, x = 0, y = 0, demi = 13): void {
  Object.assign(ZONE, { sorte, haut, bas: 0, vz: 0, x0: x - demi, x1: x + demi, y0: y - demi, y1: y + demi });
  horloge.t = 0;
}
/** Le bouclier tombe : il ne gêne plus personne (loin sous terre). */
export function ouvrirZone(): void {
  Object.assign(ZONE, { bas: -500, vz: 0, x0: 9000, x1: 9001, y0: 9000, y1: 9001 });
}
/** Le bâtiment tourne à `vitesse` rad/s (0 : il ne bouge pas). */
export function reglerPlateau(vitesse: number): void {
  Object.assign(PLATEAU, { actif: vitesse !== 0, vitesse, angle: 0 });
}
export function avancerZone(dt: number): void {
  horloge.t += dt;
  if (PLATEAU.actif) PLATEAU.angle = horloge.t * PLATEAU.vitesse;
  if (ZONE.sorte !== 'ascenseur') return;
  const { bas, monte, haut, sommet } = CYCLE;
  const t = horloge.t % (bas + haut + 2 * monte);
  const k = t < bas ? 0 : t < bas + monte ? doux((t - bas) / monte) : t < bas + monte + haut ? 1 : 1 - doux((t - bas - monte - haut) / monte);
  const neuf = sommet * k;
  ZONE.vz = dt > 0 ? Math.max(-6, Math.min(6, (neuf - ZONE.bas) / dt)) : 0;
  ZONE.bas = neuf;
}

/** Une face de la cage sans ses trous, en rectangles [a0, a1, z0, z1] le long de la face. */
export function pleins(): [number, number, number, number][] {
  const demi = (ZONE.x1 - ZONE.x0) / 2;
  const coupes = [...new Set([0, ZONE.haut, ...TROUS.flatMap(([, z, , h]) => [z, z + h])])].sort((a, b) => a - b);
  const l: [number, number, number, number][] = [];
  for (let k = 0; k + 1 < coupes.length; k++) {
    const [z0, z1] = [coupes[k], coupes[k + 1]];
    let a = -demi;
    for (const [m, , w] of TROUS.filter(([, z, , h]) => z < z1 && z + h > z0).sort((p, q) => p[0] - q[0])) {
      if (m - w / 2 > a) l.push([a, m - w / 2, z0, z1]);
      a = m + w / 2;
    }
    if (a < demi) l.push([a, demi, z0, z1]);
  }
  return l;
}
