// Ce que donne chaque pouvoir spécial selon ses améliorations achetées (`n` : combien de cases, dans l'ordre du magasin).

/** Le giga boost : son temps (s), la demi-largeur de son tunnel (m), s'il vise d'abord, et s'il part en l'air. */
export const gigaDe = (n: number) => ({ tunnel: n >= 1 ? 0.8 : 0.6, duree: n >= 2 ? 2.4 : 1.4, visee: n >= 3, enLair: n >= 4 });
/** Le bouclier : son temps (s), les dégâts qu'il encaisse avant de casser (1 : toute la vie d'une voiture), combien d'alliés il couvre aussi, et à quelle distance (m). */
export const bouclierDe = (n: number) => ({ duree: n >= 1 ? 10 : 6, solide: n >= 2 ? 0.8 : 0.3, allies: Math.max(0, Math.min(3, n - 2)), loin: 14 });
/** La zone de gel : son temps (s), son rayon (m), et si la glace fait des dégâts en éclatant à la fin. */
export const gelDe = (n: number) => ({ duree: n >= 1 ? 4 : 3, rayon: n >= 2 ? 13 : 10, degats: n >= 3 });
/** Une boule de glace grossit sur la voiture (`NAIT`, s), explose, et la vague atteint le bord à `ETALE` (s) ; où elle en est (0 à 1) à cet âge, et l'inverse. */
export const NAIT = 0.18;
export const ETALE = 0.6;
export const vagueDeGel = (age: number): number => Math.max(0, Math.min(1, (age - NAIT) / (ETALE - NAIT))) ** 0.6;
export const quandGele = (part: number): number => NAIT + (ETALE - NAIT) * Math.max(0, Math.min(1, part)) ** (1 / 0.6);
/** Une tour gelée : les voitures y cassent tant de fois plus de blocs. */
export const FRAGILE = 1.5;
/** Et le tunnel du giga boost y est plus large d’autant. */
export const TUNNEL_GELE = 1.2;
/** Quand la glace éclate : la part d’un choc qu’elle casse. */
export const ECLAT = 0.5;
