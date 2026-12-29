// Ce que donne chaque pouvoir spécial selon ses améliorations achetées (`n` : combien de cases, dans l'ordre du magasin).

/** Le giga boost : son temps (s), la demi-largeur de son tunnel (m), s'il vise d'abord, et s'il part en l'air. */
export const gigaDe = (n: number) => ({ tunnel: n >= 1 ? 1.95 : 1.2, duree: n >= 2 ? 2.4 : 1.4, visee: n >= 3, enLair: n >= 4 });
/** Le bouclier : son temps (s), les dégâts qu'il encaisse avant de casser (1 : toute la vie d'une voiture), combien d'alliés il couvre aussi, et à quelle distance (m). */
export const bouclierDe = (n: number) => ({ duree: n >= 1 ? 10 : 6, solide: n >= 2 ? 0.8 : 0.3, allies: Math.max(0, Math.min(3, n - 2)), loin: 14 });
/** La zone de gel : son temps (s), son rayon (m), et si la glace fait des dégâts en éclatant à la fin. */
export const gelDe = (n: number) => ({ duree: n >= 1 ? 4.5 : 3, rayon: n >= 2 ? 15 : 10, degats: n >= 3 });
/** La glace part de la voiture et met ce temps (s) à atteindre le bord ; où en est la vague (0 à 1) à cet âge (s). */
export const ETALE = 0.55;
export const vagueDeGel = (age: number): number => Math.max(0, Math.min(1, age / ETALE)) ** 0.8;
/** Une tour gelée : les voitures y cassent tant de fois plus de blocs. */
export const FRAGILE = 1.8;
/** Et le tunnel du giga boost y est plus large d’autant. */
export const TUNNEL_GELE = 1.45;
