// La rivière d'un niveau du « Jeu du château » : une ligne qui serpente, large de deux fois `demi` m. Une voiture ne la
// traverse pas : elle saute par-dessus, ou elle tombe dedans et revient au camp. Ici, seulement ses mesures (sans three).
/** `points` : la ligne lissée ; `boite` : [x0, y0, x1, y1] autour d'elle ; `rive` : le contour de l'autre rive. */
export const RIVIERE = { actif: false, demi: 8, points: [] as [number, number][], boite: [0, 0, 0, 0], rive: [] as [number, number][] };
/** L'eau (m, sous le sol) ; plus bas que NOYE, un engin est perdu. */
export const EAU = -0.6;
export const NOYE = -2;

/** Une courbe qui passe par tous les points (Catmull-Rom), un point tous les `n`. */
function lisser(l: [number, number][], n = 5): [number, number][] {
  const r: [number, number][] = [];
  for (let k = 0; k < l.length - 1; k++) {
    const [a, b, c, d] = [l[Math.max(0, k - 1)], l[k], l[k + 1], l[Math.min(l.length - 1, k + 2)]];
    for (let j = 0; j < n; j++) {
      const t = j / n;
      const f = (i: 0 | 1) => 0.5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t ** 3);
      r.push([f(0), f(1)]);
    }
  }
  r.push(l[l.length - 1]);
  return r;
}
/** La rivière du niveau (aucune : `null`) ; `coin` : les points, loin dehors, qui ferment le contour de l'autre rive. */
export function reglerRiviere(q?: { ligne: [number, number][]; demi: number; coin: [number, number][] }): void {
  RIVIERE.actif = !!q;
  RIVIERE.points = q ? lisser(q.ligne) : [];
  if (!q) return;
  RIVIERE.demi = q.demi;
  const [x, y] = [0, 1].map((a) => RIVIERE.points.map((p) => p[a]));
  RIVIERE.boite = [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
  RIVIERE.rive = [...RIVIERE.points, ...q.coin];
}
/** À combien de mètres du milieu de l'eau est (x, y). */
export function loinDeLEau(x: number, y: number): number {
  let d = Infinity;
  const l = RIVIERE.points;
  for (let k = 1; k < l.length; k++) {
    const [ax, ay] = l[k - 1];
    const [ux, uy] = [l[k][0] - ax, l[k][1] - ay];
    const t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy)));
    d = Math.min(d, (x - ax - t * ux) ** 2 + (y - ay - t * uy) ** 2);
  }
  return Math.sqrt(d);
}
/** Un point (m) au-dessus de l'eau, la rivière élargie de `marge`. */
export function dansLaRiviere(x: number, y: number, marge = 0): boolean {
  if (!RIVIERE.actif) return false;
  const [r, b] = [RIVIERE.demi + marge, RIVIERE.boite];
  return x > b[0] - r && y > b[1] - r && x < b[2] + r && y < b[3] + r && loinDeLEau(x, y) < r;
}
/** La vase des berges : de combien de mètres elle déborde de l'eau. */
export const VASE = 9;
/** Combien on s'embourbe en (x, y) en roulant vers l'eau dans la direction (vx, vy) : 0 (non) à 1 (au ras de l'eau). */
export function vaseEn(x: number, y: number, vx: number, vy: number): number {
  if (!dansLaRiviere(x, y, VASE)) return 0;
  const d = loinDeLEau(x, y);
  const v = Math.hypot(vx, vy) || 1;
  // (On ressort sans peine : seul celui qui fonce vers l'eau s'enfonce)
  if (loinDeLEau(x + vx / v, y + vy / v) > d - 0.15) return 0;
  return Math.max(0, Math.min(1, (RIVIERE.demi + VASE - d) / (VASE * 0.6)));
}
/** De quel côté on est : 0 celui du camp, 1 l'autre rive. */
export function rive(x: number, y: number): 0 | 1 {
  if (!RIVIERE.actif) return 0;
  let dedans = false;
  const l = RIVIERE.rive;
  for (let i = 0, j = l.length - 1; i < l.length; j = i++) {
    const [[ax, ay], [bx, by]] = [l[i], l[j]];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) dedans = !dedans;
  }
  return dedans ? 1 : 0;
}
/** Ses deux bords, à `r` m du milieu : [gauche, droite] à chaque point. */
export function bords(r: number): [[number, number], [number, number]][] {
  const l = RIVIERE.points;
  return l.map(([x, y], k) => {
    const [a, b] = [l[Math.max(0, k - 1)], l[Math.min(l.length - 1, k + 1)]];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [nx, ny] = [(-(b[1] - a[1]) / d) * r, ((b[0] - a[0]) / d) * r];
    return [[x + nx, y + ny], [x - nx, y - ny]];
  });
}
