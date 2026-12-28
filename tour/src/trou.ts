// Le trou où finissent les gravats : un rond de rayon `demi` m autour de (x, y). Il change de place d'un terrain à l'autre.
// `ouvert` : au « Jeu du château », le sol est plein à cet endroit tant qu'il ne s'est pas ouvert.
export const TROU = { x: 0, y: -36, demi: 8, fond: 9, ouvert: true };
/** Jusqu'où (m, du milieu) il aspire les cubes : le bulldozer s'arrête bien avant le bord. */
export const ASPIRE = 14.5;

/** Un point (m) au-dessus du trou, agrandi de `marge`. */
export const dansLeTrou = (x: number, y: number, marge = 0): boolean => TROU.ouvert && Math.hypot(x - TROU.x, y - TROU.y) < TROU.demi + marge;

/** Le sol autour, pour la physique : un octogone au plus près du rond, fait de quatre dalles et de quatre coins à 45°. */
const demi = 7.75;
export const PANS = {
  demi,
  /** Quatre dalles [x0, y0, x1, y1] en moulinet autour d'un carré, jusqu'à `loin` m. */
  dalles: (loin: number): [number, number, number, number][] => {
    const [x0, x1, y0, y1] = [TROU.x - demi, TROU.x + demi, TROU.y - demi, TROU.y + demi];
    return [
      [-loin, y1, x1, loin],
      [x1, y0, loin, loin],
      [x0, -loin, loin, y0],
      [-loin, -loin, x0, y1],
    ];
  },
  /** Et quatre coins. */
  coins: () => [1, 3, 5, 7].map((k) => {
    const cap = (k * Math.PI) / 4;
    const [long, large] = [4, 8];
    return { x: TROU.x + Math.cos(cap) * (demi + long / 2), y: TROU.y + Math.sin(cap) * (demi + long / 2), cap, long, large };
  }),
};
