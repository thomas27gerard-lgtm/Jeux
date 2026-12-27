// Le bouclier bleu au pied de la tour : ni voiture, ni bulldozer, ni grue n'y entre (les joueurs à pied, si).
export const ZONE = { x0: -13, x1: 13, y0: -13, y1: 13, haut: 7 };
/** De combien (m) un point est dans la zone, agrandie de `marge` (négatif : dehors). */
export const profondeur = (x: number, y: number, marge = 0): number => Math.min(x - ZONE.x0, ZONE.x1 - x, y - ZONE.y0, ZONE.y1 - y) + marge;
