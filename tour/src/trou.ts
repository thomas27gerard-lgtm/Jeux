// Le trou où finissent les gravats : un carré de `demi` m de chaque côté de (x, y), entre deux avenues.
export const TROU = { x: 0, y: -36, demi: 8, fond: 9 } as const;

/** Un point (m) au-dessus du trou, agrandi de `marge`. */
export const dansLeTrou = (x: number, y: number, marge = 0): boolean => Math.abs(x - TROU.x) < TROU.demi + marge && Math.abs(y - TROU.y) < TROU.demi + marge;
