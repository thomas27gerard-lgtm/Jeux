// Les autres bâtiments à démolir : la maison de briques, le château de glace, les tours jumelles. En cubes de 25 cm ;
// Mat.Rouge : le métal, très solide ; Mat.Jaune : le point faible (casse.ts le peint déjà abîmé).
import { CHATEAU, ESSAI, type Plan, PLANS, SIMULATEUR } from './jeu.ts';
import { Mat, type WorldBuilder } from './moteur/world.ts';

type Pose = (x: number, y: number, z: number, m: Mat, c?: number) => void;
/** Un objet centré en (cx, cy) (cubes), de demi-côté C : ses cubes se posent autour de (0, 0). */
function centre(w: WorldBuilder, cx: number, cy: number, C: number, haut: number, remplir: (put: Pose, chaque: (dx: number, dy: number, f: (x: number, y: number) => void) => void) => void): void {
  w.place(cx - C, cy - C, 2 * C, 2 * C, haut, (put0) =>
    remplir(
      (x, y, z, m, c) => put0(Math.floor(x + C), Math.floor(y + C), z, m, c),
      (dx, dy, f) => {
        for (let y = -dy + 0.5; y < dy; y++) for (let x = -dx + 0.5; x < dx; x++) f(x, y);
      },
    ),
  );
}

/** La maison de briques (12 x 10 m, cinq étages) : des briques, un toit à deux pentes, une cheminée. */
export function maison(w: WorldBuilder): void {
  const [X, Y, ETAGE, N] = [24, 21, 12, 5];
  const H = ETAGE * N;
  centre(w, 0, 0, 34, H + 26, (put, chaque) => {
    for (let z = 0; z < H; z++) {
      const k = z % ETAGE;
      const e = Math.floor(z / ETAGE);
      chaque(X, Y, (x, y) => {
        const [dx, dy] = [X - Math.abs(x), Y - Math.abs(y)];
        const d = Math.min(dx, dy);
        if (d >= 2) {
          if (k === 0) put(x, y, z, z ? Mat.Wood : Mat.Concrete, z ? 0xb08a5c : undefined);
          else if (Math.abs(Math.abs(x) - 11) < 1 && Math.abs(Math.abs(y) - 9) < 1) put(x, y, z, e === 2 ? Mat.Jaune : Mat.Rouge);
          else if (Math.abs(x) < 1 && Math.abs(y) > 6) put(x, y, z, Mat.Plaster, 0xefe6d4);
          return;
        }
        const a = dy <= dx ? x : y;
        const travee = ((((a + 5) % 10) + 10) % 10) - 5;
        const coin = Math.max(Math.abs(x) - X, Math.abs(y) - Y) > -2 && Math.min(dx, dy) < 2 && Math.max(dx, dy) < 3;
        const porte = e === 0 && Math.abs(a) < 2.5 && k > 0 && k < 9;
        if (porte) return;
        if (!coin && Math.abs(travee) < 3 && k >= 4 && k < 10) {
          if (d >= 1) put(x, y, z, (e * 7 + Math.floor((a + 45) / 10)) % 3 ? Mat.Glass : Mat.LitGlass);
          return;
        }
        // Le deuxième étage, là où arrive un saut, est fragile : des blocs jaunes entre les fenêtres
        if (e === 2 && k >= 4 && k < 10) return put(x, y, z, Mat.Jaune);
        put(x, y, z, k === 0 || k === ETAGE - 1 ? Mat.Trim : Mat.Brick, k === 0 || k === ETAGE - 1 ? 0xf1ead8 : (Math.floor(z / 2) + Math.floor((a + 60) / 3)) % 5 ? 0xb4573c : 0x9d4730);
      });
    }
    // Le plafond, puis le toit : deux pentes de tuiles et leurs pignons
    chaque(X, Y, (x, y) => put(x, y, H, Mat.Wood, 0xb08a5c));
    for (let k = 0; k < 19; k++) {
      const demi = Y + 2 - k * 1.4;
      if (demi < 0) break;
      chaque(X + 2, Y + 3, (x, y) => {
        const v = Math.abs(y);
        if (v > demi) return;
        if (v > demi - 2.8) put(x, y, H + 1 + k, Mat.Steel, k % 3 ? 0x8d3428 : 0x7a2b21);
        else if (Math.abs(x) < X && Math.abs(x) > X - 2) put(x, y, H + 1 + k, Mat.Plaster, 0xefe6d4);
      });
    }
    chaque(3, 3, (x, y) => {
      if (Math.max(Math.abs(x), Math.abs(y)) > 1.5) for (let z = H + 1; z < H + 24; z++) put(x + 14, y + 8, z, Mat.Brick, 0x8a4030);
    });
  });
}

/** Le château de glace : quatre tours rondes à toit pointu, des remparts à créneaux, un donjon au milieu. */
export function chateau(w: WorldBuilder): void {
  const [CLAIR, GLACE, BLEU, FONCE] = [0xeaf8ff, 0xb9e2f5, 0x7cc3ea, 0x2f6fae];
  const T = 34; // le milieu des tours
  const [MUR, TOUR, DONJON] = [32, 52, 92];
  const teinte = (x: number, y: number, z: number) => (Math.imul(Math.floor(z / 4) * 31 + Math.floor((x + y + 90) / 5) * 17, 2654435761) >>> 29 < 2 ? CLAIR : GLACE);
  centre(w, 0, 0, 44, DONJON + 40, (put, chaque) => {
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        chaque(9, 9, (x, y) => {
          const r = Math.hypot(x, y);
          for (let z = 0; z < TOUR; z++) {
            if (r > 8.6) break;
            const [px, py] = [sx * T + x, sy * T + y];
            if (r < 1.5) put(px, py, z, Mat.Rouge);
            else if (r > 6.4) {
              const meurtriere = z % 16 > 6 && z % 16 < 12 && (Math.abs(x) < 1 || Math.abs(y) < 1);
              if (!meurtriere) put(px, py, z, z > 28 && z < 36 ? Mat.Jaune : Mat.Plaster, z > 28 && z < 36 ? undefined : z % 16 === 15 ? BLEU : teinte(px, py, z));
            } else if (z % 16 === 15) put(px, py, z, Mat.Concrete, CLAIR);
          }
          for (let k = 0; k < 22; k++) {
            const R = 9 - k * 0.42;
            if (r < R && r > R - 2.4) put(sx * T + x, sy * T + y, TOUR + k, Mat.Steel, k % 5 ? FONCE : BLEU);
          }
        });
    // Les remparts, une porte en arche sur chaque face, un chemin de ronde
    chaque(T + 3, T + 3, (x, y) => {
      const d = Math.max(Math.abs(x), Math.abs(y));
      const a = Math.abs(x) > Math.abs(y) ? y : x;
      if (d < T - 2 || Math.hypot(Math.abs(x) - T, Math.abs(y) - T) <= 8.6) return;
      for (let z = 0; z < MUR; z++) {
        const porte = z < 12 ? Math.abs(a) < 8 : a * a + (z - 12) ** 2 < 64;
        if (!porte) put(x, y, z, z === MUR - 1 ? Mat.Trim : Mat.Plaster, z === MUR - 1 ? CLAIR : teinte(x, y, z));
      }
      if (d > T + 1 && ((Math.floor(a / 3) % 2) + 2) % 2) for (let z = MUR; z < MUR + 4; z++) put(x, y, z, Mat.Trim, CLAIR);
    });
    // Le donjon
    const D = 15;
    for (let z = 0; z < DONJON; z++) {
      const k = z % 14;
      const e = Math.floor(z / 14);
      chaque(D + 1, D + 1, (x, y) => {
        const d = D - Math.max(Math.abs(x), Math.abs(y));
        const a = Math.abs(x) > Math.abs(y) ? y : x;
        if (d < 0) return void (k === 0 && z && put(x, y, z, Mat.Trim, CLAIR));
        if (d >= 2) {
          if (k === 0) put(x, y, z, Mat.Concrete, CLAIR);
          else if (Math.abs(Math.abs(x) - 9) < 1 && Math.abs(Math.abs(y) - 9) < 1) put(x, y, z, Mat.Rouge);
          return;
        }
        const fen = Math.abs(Math.abs(a) - 6);
        if (e > 0 && k > 3 && k < 11 && fen < 2.5) {
          if (d >= 1) put(x, y, z, (e + (a > 0 ? 1 : 0)) % 3 ? Mat.Glass : Mat.LitGlass);
        } else if (e % 3 === 2 && k > 3 && k < 11) put(x, y, z, Mat.Jaune);
        else if (e === 0 && k > 0 && k < 10 && Math.abs(a) < 4) return;
        else put(x, y, z, Mat.Plaster, teinte(x, y, z));
      });
    }
    for (let k = 0; k < 34; k++)
      chaque(D + 2, D + 2, (x, y) => {
        const r = Math.max(Math.abs(x), Math.abs(y));
        const R = (D + 2) * (1 - k / 34) + 0.6;
        if (r < R && (r > R - 2.4 || k === 0)) put(x, y, DONJON + k, Mat.Steel, k % 6 ? FONCE : BLEU);
      });
  });
}

/** Une des deux tours jumelles, haute et fine : couchée, elle tombe sur sa sœur. */
export function jumelle(w: WorldBuilder, cy: number, teinte: number): void {
  const [D, ETAGE, N] = [18, 12, 12];
  const H = ETAGE * N;
  centre(w, 0, cy, D + 2, H + 32, (put, chaque) => {
    for (let z = 0; z < H; z++) {
      const k = z % ETAGE;
      const e = Math.floor(z / ETAGE);
      const fragile = e === 2 || e === 3;
      chaque(D + 1, D + 1, (x, y) => {
        const d = D - Math.max(Math.abs(x), Math.abs(y));
        const a = Math.abs(x) > Math.abs(y) ? y : x;
        if (d < 0) return void (k === 0 && z && put(x, y, z, Mat.Trim, teinte));
        if (d >= 2) {
          if (k === 0) put(x, y, z, Mat.Concrete);
          else if (Math.abs(Math.abs(x) - 10) < 1 && Math.abs(Math.abs(y) - 10) < 1) put(x, y, z, fragile ? Mat.Jaune : Mat.Rouge);
          return;
        }
        const pilier = ((Math.floor(a + 60) % 6) + 6) % 6 < 2 || Math.abs(a) > D - 3;
        if (k > 1 && k < 11 && !pilier) {
          if (d >= 1) put(x, y, z, (Math.imul(e * 13 + Math.floor((a + 60) / 6) * 7 + (Math.abs(x) > Math.abs(y) ? 5 : 0), 2654435761) >>> 28) < 4 ? Mat.LitGlass : Mat.Glass);
        } else if (fragile && k > 1 && k < 11) put(x, y, z, Mat.Jaune);
        else put(x, y, z, k <= 1 || k === 11 ? Mat.Trim : Mat.Plaster, k === 1 ? teinte : 0xe9edf2);
      });
    }
    chaque(D, D, (x, y) => {
      const d = D - Math.max(Math.abs(x), Math.abs(y));
      put(x, y, H, Mat.Concrete);
      if (d < 1) for (let z = 1; z < 4; z++) put(x, y, H + z, Mat.Trim, teinte);
      if (Math.max(Math.abs(x), Math.abs(y)) < 7) for (let z = 1; z < 7; z++) if (Math.max(Math.abs(x), Math.abs(y)) > 5 || z === 6) put(x, y, H + z, Mat.Steel, 0x6d7681);
      if (Math.max(Math.abs(x), Math.abs(y)) < 1) for (let z = 7; z < 30; z++) put(x, y, H + z, Mat.Steel, z % 6 < 3 ? 0xd02a20 : 0xf4f4f4);
    });
  });
}

/** Le manège : une tour ronde de fête foraine qui tourne. Un quart de ses étages est en blocs jaunes, le reste est blindé de rouge. */
export function manege(w: WorldBuilder): void {
  const [R, ETAGE, N] = [27, 12, 9];
  const [BLANC, TURQUOISE, OR, NUIT] = [0xfaf4e6, 0x1f9e9a, 0xe0a92e, 0x24386b];
  const H = ETAGE * N;
  centre(w, 0, 0, 36, H + 56, (put, chaque) => {
    chaque(35, 35, (x, y) => {
      const r = Math.hypot(x, y);
      const a = Math.atan2(y, x);
      // Le côté fragile regarde vers +x au départ
      const faible = Math.abs(a) < 0.8;
      const travee = ((a / (2 * Math.PI)) * 16 + 16) % 1;
      const pilier = travee < 0.26 || travee > 0.74;
      const rayure = Math.floor((a / (2 * Math.PI)) * 16 + 16) % 2;
      for (let z = 0; z < H; z++) {
        const [e, k] = [Math.floor(z / ETAGE), z % ETAGE];
        const visee = e >= 2 && e <= 5;
        if (r > R) {
          if (r < R + 1.5 && k === 0 && z) put(x, y, z, Mat.Trim, e % 2 ? OR : BLANC);
          continue;
        }
        if (r < R - 2) {
          if (k === 0) put(x, y, z, Mat.Concrete);
          else if (r < 3) put(x, y, z, Mat.Rouge);
          else if (r > 14 && r < 17 && Math.abs(travee - 0.5) < 0.2 && Math.floor((a / (2 * Math.PI)) * 16 + 16) % 4 === 1) put(x, y, z, visee && faible ? Mat.Jaune : Mat.Rouge);
          continue;
        }
        if (e === 0 && k > 0 && k < 10 && !pilier) continue;
        if (visee && k > 0 && k < 11) {
          if (faible) put(x, y, z, Mat.Jaune);
          else if (pilier) put(x, y, z, Mat.Rouge);
          else if (k < 4 || k > 9) put(x, y, z, Mat.Plaster, rayure ? TURQUOISE : BLANC);
          else if (r > R - 1) put(x, y, z, Mat.LitGlass);
          continue;
        }
        if (!pilier && k > 3 && k < 10) {
          if (r > R - 1) put(x, y, z, (e * 5 + rayure) % 3 ? Mat.Glass : Mat.LitGlass);
        } else put(x, y, z, Mat.Plaster, k === 11 ? OR : rayure ? TURQUOISE : BLANC);
      }
      // Le chapiteau rayé, sa boule dorée et son drapeau
      for (let k = 0; k < 34; k++) {
        const demi = 34 * (1 - k / 34) ** 1.35 + 0.8;
        if (r < demi && (r > demi - 2.6 || k === 0)) put(x, y, H + k, Mat.Steel, k < 3 ? OR : rayure ? TURQUOISE : BLANC);
      }
      if (r < 1.5) for (let k = 34; k < 50; k++) put(x, y, H + k, Mat.Steel, k < 38 ? OR : NUIT);
      if (y > 0 && y < 9 && Math.abs(x) < 1) for (let k = 44; k < 50; k++) put(x, y, H + k, Mat.Plaster, 0xffc400);
    });
  });
}

/** Le château : son milieu et sa demi-largeur (m), qui change d'un niveau à l'autre dans « Le jeu du château ». */
/** (Au « Jeu du château », tout au fond de la carte : de quoi prendre de l'élan.) */
export const FORT = { x: CHATEAU ? -80 : 0, y: 14, demi: 26 };
/** Les deux avant-postes en bois, entre le campement et le château, et les cinq tours de guet autour (m). */
export const AVANT = [[178, FORT.y + 16], [178, FORT.y - 16]] as const;
export const RONDE = [30, 90, 150, 210, 330].map((a) => [Math.round(FORT.x + Math.cos((a * Math.PI) / 180) * 64), Math.round(FORT.y + Math.sin((a * Math.PI) / 180) * 64)] as const);
/** Celles de « Spécial château » : les deux avant-postes, puis huit autres tout autour du château. */
const BOIS_SPECIAL: TourBois[] = [
  ...AVANT.map(([x, y], k): TourBois => ({ x, y, i: 17 + k, archers: [7, 3] })),
  ...[[38, 132], [80, 152], [108, 128], [142, 150], [195, 130], [222, 154], [262, 130], [318, 148]].map(([a, d], k): TourBois => ({ x: Math.round(FORT.x + Math.cos((a * Math.PI) / 180) * d), y: Math.round(FORT.y + Math.sin((a * Math.PI) / 180) * d), i: 24 + k, archers: [3, 2] })),
];
/** Hauteur (cubes) de l'obsidienne au pied des murs ; des planchers des avant-postes ; du sommet des tours de guet. */
export const [SOCLE, ETAGES_AVANT, GUET] = [14, [26, 48], 44] as const;
/** Les tours de l'enceinte : [angle (°), distance au milieu (m), rayon et hauteur (cubes)]. Rien n'est tout à fait régulier. */
const TOURS = [
  [47, 31, 15, 62], [141, 32, 15, 70], [229, 33, 15, 64], [314, 30, 15, 58],
  [95, 28, 10, 50], [184, 29, 10, 54], [272, 27, 10, 48],
].map(([a, d, r, h]) => ({ x: Math.round(Math.cos((a * Math.PI) / 180) * d * 4), y: Math.round(Math.sin((a * Math.PI) / 180) * d * 4), r, h }));
/** La porte, à l'est : deux tours jumelles et un passage entre elles (cubes). */
const PORTE = { x: 116, y: 0, h: 50 } as const;
/** Le donjon : un gros fût et deux tourelles accolées : [x, y, rayon, hauteur] (cubes). */
const DONJON = [[0, 0, 17, 96], [-15, 13, 9, 116], [12, -16, 9, 78]] as const;
/** Quels archers gardent chaque bâtiment (indices de city.buildings) : la moitié d'entre eux ont ces flèches-là. */
export type Trait = 'normal' | 'feu' | 'glace';
const GARDE: Record<number, Trait> = { 0: 'feu', 1: 'glace', 2: 'feu', 3: 'glace', 4: 'normal', 5: 'feu', 6: 'glace', 7: 'normal', 16: 'normal', 17: 'feu', 18: 'glace', 19: 'glace', 20: 'feu', 21: 'glace', 22: 'feu', 23: 'normal', 24: 'glace', 25: 'feu', 26: 'normal', 27: 'glace', 28: 'feu', 29: 'normal', 30: 'glace', 31: 'feu' };
/** Les tours à abattre, phase par phase : en bois, en pierre tout autour, celles du château ; et le donjon. */
const PHASES_SPECIAL = [[17, 18, 24, 25, 26, 27, 28, 29, 30, 31], [19, 20, 21, 22, 23], [0, 1, 2, 3, 4, 5, 6]];
/** La porte, que le bélier enfonce. */
export const PORTE_I = 7;
export const DONJON_I = 16;
/** Ce qui penche avant de tomber, dans l'ordre de penche.ts (0 : rien) : les tours en bois, en pierre, du château, puis le donjon. */
export const rangDe = (i: number): number => [...TOURS_PHASES.flat(), DONJON_I].indexOf(i) + 1;
/** Le tour d'une tour en pierre : de quel côté elle regarde (rad), et son rayon (cubes). */
export function tourDe(i: number): { face: number; rayon: number } {
  if (i === DONJON_I) return { face: 0.25, rayon: DONJON[0][2] };
  const [x, y] = i < 7 ? [TOURS[i].x, TOURS[i].y] : [RONDE[i - 19][0] - FORT.x, RONDE[i - 19][1] - FORT.y];
  return { face: Math.atan2(y, x), rayon: i < 7 ? TOURS[i].r : 9 };
}
/** Le milieu de la porte (m). */
export const LA_PORTE = [29, 14] as const;
/** Les tours en bois du niveau, et celles à abattre à chaque étape : `reglerPlan` les remplit. */
export const BOIS: TourBois[] = [];
export const TOURS_PHASES: number[][] = [];
/** Le petit château d'un plan : ses morceaux [x, y (m), rayon, hauteur (cubes), vers où il regarde (rad)], le donjon en dernier. */
export const PETIT: { i: number; x: number; y: number; r: number; h: number; face: number }[] = [];
/** Les archers : [x, y, hauteur du sol où ils se tiennent] (m) ; et de quel bâtiment (city.buildings) chacun dépend. */
export const ARCHERS: [number, number, number][] = [];
/** (-1 : à pied, par terre ; EMBUSCADE : pareil, mais il ne surgit que plus tard.) */
export const EMBUSCADE = -2;
export const POSTE: number[] = [];
/** Le genre de flèches de chaque archer. */
export const TRAITS: Trait[] = [];
/** La muraille fermée d'un petit château : à combien de cubes de ses tours, et sa hauteur (cubes) : une voiture au sol ne passe pas, un saut de rampe si. */
const [ENCEINTE, MURAILLE] = [30, 12];
/** Les rampes de sortie longent la muraille, à cette distance (m). */
export const LONGE = 5;
/** La part du donjon, en partant du bas, que rien ne casse. */
const PIED_NOIR = 0.15;
/** Le pied noir des petites tours du château (cubes) : on est enfermé avec elles, une voiture au sol doit pouvoir taper juste au-dessus. */
const PIED_BAS = 4;
/** Les tours et les archers du niveau : ceux d'un plan du « Jeu du château », ou ceux de « Spécial château ». */
export function reglerPlan(plan?: Plan): void {
  for (const l of [BOIS, TOURS_PHASES, PETIT, ARCHERS, POSTE, TRAITS] as unknown[][]) l.length = 0;
  if (plan) {
    BOIS.push(...plan.tours.map(([x, y], i): TourBois => ({ x, y, i, archers: [0, 0] })));
    const [n, loin] = [plan.tours.length, 16 * plan.chateau.echelle];
    FORT.demi = Math.round(loin + ENCEINTE / 4);
    plan.chateau.tours.forEach((d, k) => {
      const a = (d * Math.PI) / 180;
      const face = Math.abs(d) > 120 ? a : 0.6 * a;
      PETIT.push({ i: n + k, x: Math.round(4 * (FORT.x + Math.cos(a) * loin)) / 4, y: Math.round(4 * (FORT.y + Math.sin(a) * loin)) / 4, r: 10, h: 42, face });
    });
    if (plan.arene) {
      FORT.demi = 6;
      plan.arene.pierres.forEach(([x, y], k) => PETIT.push({ i: n + k, x, y, r: 10, h: 42, face: Math.atan2(FORT.y - y, FORT.x - x) }));
    }
    PETIT.push(SIMULATEUR ? { i: n, x: ESSAI.pierre[0], y: ESSAI.pierre[1], r: 10, h: 42, face: 0 } : { i: n + PETIT.length, x: FORT.x, y: FORT.y, r: 12, h: 54, face: 0 });
    TOURS_PHASES.push(...plan.tours.map((_, i) => [i]), PETIT.map((t) => t.i));
    if (plan.garnison) {
      const rond = (i: number, x: number, y: number, z: number, n: number, r: number) => {
        for (let k = 0; k < n; k++) {
          const a = (k * 2 * Math.PI) / n + 0.4;
          ARCHERS.push([x + Math.cos(a) * r, y + Math.sin(a) * r, (z + 1) / 4]);
          POSTE.push(i);
          TRAITS.push('normal');
        }
      };
      const { bois, chateau } = plan.garnison;
      for (const b of BOIS) (rond(b.i, b.x, b.y, ETAGES_AVANT[1], bois[0], 2.1), rond(b.i, b.x, b.y, ETAGES_AVANT[0], bois[1], 1.9));
      for (const t of PETIT) rond(t.i, t.x, t.y, t.h, chateau, 1.7);
    }
    for (const [k, trait] of plan.archers) {
      const t = PETIT[k];
      ARCHERS.push([t.x + 1.7 * Math.cos(t.face), t.y + 1.7 * Math.sin(t.face), (t.h + 1) / 4]);
      POSTE.push(t.i);
      TRAITS.push(trait);
    }
    for (const [x, y] of plan.gardes) {
      ARCHERS.push([x, y, 0]);
      POSTE.push(-1);
      TRAITS.push('normal');
    }
    for (const [x, y] of plan.embuscade ?? []) {
      ARCHERS.push([x, y, 0]);
      POSTE.push(EMBUSCADE);
      TRAITS.push('normal');
    }
    return;
  }
  FORT.demi = 26;
  BOIS.push(...BOIS_SPECIAL);
  TOURS_PHASES.push(...PHASES_SPECIAL);
  const rond = (batiment: number, x: number, y: number, z: number, n: number, r: number, de = 0.4) => {
    for (let k = 0; k < n; k++) {
      ARCHERS.push([x + Math.cos((k * 2 * Math.PI) / n + de) * r, y + Math.sin((k * 2 * Math.PI) / n + de) * r, (z + 1) / 4]);
      POSTE.push(batiment);
      TRAITS.push(k % 2 ? 'normal' : GARDE[batiment]);
    }
  };
  TOURS.forEach((t, k) => rond(k, FORT.x + t.x / 4, FORT.y + t.y / 4, t.h, k < 4 ? 5 : 3, k < 4 ? 2.55 : 1.55));
  for (const s of [-1, 1]) rond(7, FORT.x + PORTE.x / 4, FORT.y + (s * 21) / 4, PORTE.h, 2, 1.3);
  rond(16, FORT.x, FORT.y, DONJON[0][3], 7, 3);
  RONDE.forEach(([x, y], k) => rond(19 + k, x, y, GUET, 4, 1.45));
  BOIS.forEach(({ x, y, i, archers: [haut, bas] }) => (rond(i, x, y, ETAGES_AVANT[1], haut, 2.1), rond(i, x, y, ETAGES_AVANT[0], bas, 1.9)));
}
reglerPlan(CHATEAU ? PLANS[0] : undefined);
/** Combien d'archers au plus dans ce jeu. */
export const ARCHERS_MAX = CHATEAU ? 120 : ARCHERS.length;

const [CLAIRE, GRISE, SOMBRE, DRAP, DORE] = [0xc9ccd0, 0xb3b7bd, 0x989da5, 0xa8231c, 0xd9a92e];
/** Le toit d'une tour dit de loin quels archers la gardent : orange, le feu ; bleu glacier, le gel ; ardoise, les autres. */
const TOITS = { normal: [0x39434f, 0x46525f], feu: [0xd9571a, 0xf08a2a], glace: [0x3fa9dc, 0x8fdcf5] } as const;
/** Des assises de pierres grises, pas deux pareilles. */
const pierre = (x: number, y: number, z: number) => {
  const n = Math.imul(Math.floor(z / 3) * 31 + Math.floor((x + y + 400 + (Math.floor(z / 3) % 2) * 3) / 6) * 17, 2654435761) >>> 28;
  return z % 3 === 2 ? SOMBRE : n < 4 ? SOMBRE : n < 9 ? GRISE : CLAIRE;
};
/** Un mur se lit de bas en haut : l'obsidienne que rien ne casse, puis la pierre grise. */
const mur = (put: Pose, x: number, y: number, z: number) => (z < SOCLE ? put(x, y, z, Mat.Obsidienne) : put(x, y, z, Mat.Plaster, pierre(x, y, z)));
/** Le chêne ferré : des planches, une bande de fer tous les cinq cubes. */
const chene = (a: number, z: number) => (z % 5 === 4 ? 0x2b2e33 : Math.floor(a + 60) % 3 ? 0x5a3a20 : 0x452b16);

/**
 * Une tour ronde un peu bossue : un pied qui s'évase, une taille plus fine, une couronne en encorbellement à créneaux,
 * et au milieu de la terrasse une tourelle coiffée d'un toit pointu. `cercle` : la pierre
 * est cerclée de métal, seule une explosion la casse ; `tendre` : un simple poteau de bois au milieu ; `nu` : pas
 * d'obsidienne au pied.
 */
function fut(put: Pose, x: number, y: number, px: number, py: number, R: number, H: number, o: { cercle?: boolean; tendre?: boolean; toit?: number; pied?: 'porte'; graine?: number; teinte?: readonly number[]; nu?: boolean; noir?: number } = {}): void {
  const r = Math.hypot(x, y);
  if (r > R + 6) return;
  const a = Math.atan2(y, x);
  const g = o.graine ?? 0;
  // Pas tout à fait rond
  const bosse = 1 + 0.035 * Math.sin(3 * a + g) + 0.025 * Math.sin(5 * a + 2 * g);
  const [X, Y] = [x + px, y + py];
  const cran = Math.floor(((a / (2 * Math.PI)) * 2 * Math.round(R * 0.8) + 64)) % 2 === 0;
  for (let z = 0; z <= H; z++) {
    const pied = Math.max(0, 1 - z / 16);
    const haut = Math.max(0, (z - H + 9) / 9);
    const rz = R * bosse * (0.94 + 0.06 * Math.min(1, Math.abs(z / H - 0.5) * 2)) + (o.pied ? 1 : 3) * pied * pied + 1.6 * haut * haut + (o.cercle && z > SOCLE && z < H - 3 && z % 9 < 2 ? 0.8 : 0);
    if (r > rz) continue;
    if (z === H) put(X, Y, z, Mat.Wood, 0x8a6238);
    else if (r > rz - 2) {
      const meurtriere = z > 20 && z % 14 > 5 && z % 14 < 11 && Math.abs(((((a + g) / (2 * Math.PI)) * 5 + 10) % 1) - 0.5) * R < 0.9;
      if (meurtriere && r > rz - 2) continue;
      if (z > H - 3) put(X, Y, z, Mat.Trim, GRISE);
      else if (o.pied === 'porte' && z < SOCLE) put(X, Y, z, Mat.Porte, chene(a * R, z));
      else if (o.cercle && z > SOCLE && z % 9 < 2) put(X, Y, z, Mat.Steel, z % 9 && Math.floor(a * R * 0.5 + 60) % 2 ? 0x767d88 : 0x2b2f36);
      else if (z < (o.noir ?? 0)) put(X, Y, z, Mat.Obsidienne);
      else if (o.nu) put(X, Y, z, Mat.Plaster, pierre(X, Y, z));
      else mur(put, X, Y, z);
    } else if (z % 14 === 0 && z && r > R * 0.45) put(X, Y, z, Mat.Wood, 0x8a6238);
    else if (z % 14 === 0 && z && (Math.abs(x) < 1 || Math.abs(y) < 1)) put(X, Y, z, Mat.Wood, 0x6e4a28);
    else if (z < (o.noir ?? 0) && (r < 1.6 || z === (o.noir ?? 0) - 1)) put(X, Y, z, Mat.Obsidienne);
    else if (r < 1.6) put(X, Y, z, z < SOCLE && !o.pied && !o.nu ? Mat.Obsidienne : o.tendre ? Mat.Wood : Mat.Plaster, z < SOCLE && !o.pied && !o.nu ? undefined : o.tendre ? 0x54371d : pierre(X, Y, z));
  }
  const bord = R * bosse + 1.4;
  if (r < bord && r > bord - 1.9) for (let z = H + 1; z < H + (cran ? 6 : 3); z++) put(X, Y, z, Mat.Plaster, pierre(X, Y, z));
  // La tourelle et son toit d'ardoise, qui se creuse comme un chapeau de sorcière
  const T = o.toit ?? 0;
  if (!T) return;
  const t = R * 0.32;
  for (let k = 1; k < 13; k++) if (r < t && r > t - 1.6) put(X, Y, H + k, Mat.Plaster, pierre(X, Y, H + k));
  for (let k = 0; k < T; k++) {
    const rk = (t + 3.4) * (1 - k / T) ** 1.45 + 0.7;
    if (r < rk && (r > rk - 1.8 || k === 0)) put(X, Y, H + 12 + k, Mat.Steel, (o.teinte ?? TOITS.normal)[k % 4 === 3 ? 1 : 0]);
  }
  if (r < 0.8) for (let k = T; k < T + 9; k++) put(X, Y, H + 12 + k, Mat.Steel, k < T + 2 ? DORE : SOMBRE);
  if (y > 0 && y < 7 && x > 0 && x < 1) for (let k = T + 4; k < T + 9 - Math.floor(y / 3); k++) put(X, Y, H + 12 + k, Mat.Plaster, DRAP);
}

/**
 * Le château fort : sept tours rondes toutes différentes, la grande porte à l'est entre deux tours jumelles, des murs
 * qui se bombent, et un donjon fait de trois fûts serrés. Chaque morceau est à part : 17 en tout. Le pied des murs est
 * en obsidienne ; la porte et le pied du donjon sont en chêne ferré, que seule la voiture-bélier enfonce.
 */
export function forteresse(w: WorldBuilder): void {
  const [CX, CY] = [FORT.x * 4, FORT.y * 4];
  TOURS.forEach(({ x: tx, y: ty, r: R, h }, k) =>
    centre(w, CX + tx, CY + ty, R + 6, h + 48, (put, chaque) =>
      chaque(R + 6, R + 6, (x, y) => {
        fut(put, x, y, 0, 0, R, h, { cercle: true, toit: k < 4 ? 24 : 18, graine: k * 1.7, teinte: TOITS[GARDE[k]] });
        // De longues bannières rouges, du côté des assaillants
        if (k < 4 && Math.abs(Math.hypot(x, y) - R - 0.8) < 0.7) {
          const a = (Math.atan2(y, x) - Math.atan2(ty, tx) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
          if (Math.abs(a * R) < 3) for (let z = 33; z < h - 8; z++) put(x, y, z, Mat.Plaster, Math.abs(a * R) < 0.9 ? DORE : DRAP);
        }
      }),
    ),
  );
  // La porte
  centre(w, CX + PORTE.x, CY + PORTE.y, 37, PORTE.h + 42, (put, chaque) =>
    chaque(16, 37, (x, y) => {
      for (const s of [-1, 1]) fut(put, x, y - s * 21, 0, s * 21, 9, PORTE.h, { toit: 20, graine: s, teinte: TOITS.normal });
      if (Math.abs(y) >= 13 || Math.abs(x) > 8) return;
      for (let z = 0; z < 40; z++) {
        const arche = z < 12 || y * y + (z - 12) ** 2 < 110;
        if (arche) {
          if (x > 5 && x < 7) put(x, y, z, Mat.Porte, chene(y, z));
        } else if (z === 34) put(x, y, z, Mat.Wood, 0x8a6238);
        else if (Math.abs(x) > 6 && z < 34) mur(put, x, y, z);
        else if (z < 24) mur(put, x, y, z);
        else if (Math.abs(x) > 6 && z > 34 && Math.floor((y + 30) / 3) % 2) put(x, y, z, Mat.Plaster, pierre(x, y, z));
      }
      // Le blason au-dessus de l'arche
      if (x > 7 && x < 8) for (let z = 23; z < 33; z++) if (Math.abs(y) < 5 - Math.max(0, 27 - z)) put(x + 1, y, z, Mat.Plaster, Math.abs(y) < 1 || z === 29 ? DORE : DRAP);
    }),
  );
  // Huit pans de mur, d'une tour à la suivante, un peu bombés vers dehors, la crête qui ondule
  const ronde = [...[0, 4, 1, 5, 2, 6, 3].map((k) => ({ ...TOURS[k] })), { x: PORTE.x, y: PORTE.y - 21, r: 9, h: 0 }, { x: PORTE.x, y: PORTE.y + 21, r: 9, h: 0 }];
  for (let k = 0; k < 8; k++) {
    const [A, B] = k < 7 ? [ronde[k], ronde[k + 1]] : [ronde[8], ronde[0]];
    const [dx, dy] = [B.x - A.x, B.y - A.y];
    const L = Math.hypot(dx, dy);
    const [ux, uy] = [dx / L, dy / L];
    const [mx, my] = [Math.round((A.x + B.x) / 2), Math.round((A.y + B.y) / 2)];
    // Vers dehors
    const s = mx * uy - my * ux > 0 ? 1 : -1;
    const C = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 2) + 10;
    centre(w, CX + mx, CY + my, C, 36, (put, chaque) =>
      chaque(C, C, (x, y) => {
        const long = x * ux + y * uy;
        const demi = L / 2;
        if (long < -demi + A.r + 1.5 || long > demi - B.r - 1.5) return;
        const travers = (x * uy - y * ux) * s - 5 * (1 - (long / demi) ** 2);
        if (travers < -6 || travers > 5) return;
        const crete = 26 + Math.round(2 * Math.sin(long * 0.11 + k * 2));
        const contrefort = ((Math.floor(long + 200) % 14) + 14) % 14 < 3;
        for (let z = 0; z < crete; z++) {
          const e = z < SOCLE ? (1 - z / SOCLE) * 1.8 : 0;
          if (travers > 0 && travers < 2.2 + e) mur(put, x, y, z);
          else if (contrefort && travers >= 2 && travers < 4.4 - z * 0.1) mur(put, x, y, z);
          else if (travers <= 0 && travers > -5 && z === 20) put(x, y, z, Mat.Wood, 0x8a6238);
        }
        if (travers > 1 && travers < 2.2) for (let z = crete; z < crete + (Math.floor((long + 200) / 3) % 2 ? 2 : 5); z++) put(x, y, z, Mat.Plaster, pierre(x, y, z));
      }),
    );
  }
  // Le donjon
  centre(w, CX, CY, 34, 170, (put, chaque) =>
    chaque(34, 34, (x, y) => {
      DONJON.forEach(([px, py, R, H], k) => {
        // Une tourelle ne se pose pas dans le gros fût
        if (k && Math.hypot(x, y) < 17.6) {
          if (H <= DONJON[0][3]) return;
          const f: Pose = (a, b, z, m, c) => void (z > DONJON[0][3] + 6 && put(a, b, z, m, c));
          return fut(f, x - px, y - py, px, py, R, H, { pied: 'porte', toit: 30, graine: 5 });
        }
        fut(put, x - px, y - py, px, py, R, H, { pied: 'porte', toit: k ? [0, 30, 22][k] : 28, graine: 3 + k });
      });
    }),
  );
}

/** Une tour en bois : où elle est (m), son numéro dans city.buildings, ses archers en haut et en bas. */
export interface TourBois {
  x: number;
  y: number;
  i: number;
  archers: [number, number];
}
/** Le point faible de chaque modèle, en cubes : [bas, haut], et vers où il regarde (0 : le campement ; 1 : le château ; 2 : au hasard). */
const FAIBLESSES = [[0, 9, 2], [13, 24, 0], [11, 23, 2], [11, 22, 1], [34, 45, 2]] as const;
const faiblesse = (m: number): readonly [number, number] => (PETIT.length ? [14, 34] : [FAIBLESSES[m][0], FAIBLESSES[m][1]]);
/** Le socle de pierre des tours en bois, et là où elles cassent net quand elles tombent (cubes). */
export const SOCLE_BOIS = 9;
/** Quel modèle, et tourné de combien (rad), pour la tour `k` : ça change d'une partie à l'autre. */
export function modeleDe(k: number, graine: number): [number, number] {
  // (Au « Jeu du château », la plus simple, sans point faible : on la creuse où on veut)
  if (PETIT.length) return [1, 0];
  // Les deux du campement se prennent de face, avec les rampes déjà posées
  if (k < 2) return [(k + graine) % 2 ? 2 : 1, 0];
  const ordre = [0, 4, 3, 1, 2, 0, 4, 3];
  let g = 97 + graine * 7919;
  const hasard = () => (g = (g * 16807 + 11) % 2147483647) / 2147483647;
  for (let j = 0; j < 9; j++) hasard();
  if (graine > 1) for (let j = ordre.length - 1; j > 0; j--) {
    const o = Math.floor(hasard() * (j + 1));
    [ordre[j], ordre[o]] = [ordre[o], ordre[j]];
  }
  const m = ordre[k - 2];
  const t = BOIS[k];
  const vers = Math.atan2(FORT.y - t.y, FORT.x - t.x);
  const camp = Math.atan2(FORT.y - t.y, 300 - t.x);
  const f = FAIBLESSES[m][2];
  return [m, f === 1 ? vers : f === 0 ? camp : vers + Math.PI / 2 + Math.floor(((k * 37 + graine) % 3)) * (Math.PI / 2)];
}
/**
 * Une tour de guet en bois. Un socle de pierre noire que rien ne casse, des morceaux de cette pierre plus haut, jamais aux
 * mêmes endroits, et un seul point faible, au bois déjà jaune. Cinq modèles : 0, une brèche dans le socle ; 1, un flanc sous
 * le premier étage ; 2, le gros mât du milieu, entre les pieds ; 3, le dos, côté château ; 4, tout en haut.
 */
export function tourEnBois(w: WorldBuilder, k: number, graine: number): void {
  const [BRUN, SOMBRE, CLAIR, DRAP] = [0x7a5230, 0x54371d, 0x9a6d40, 0xa8231c];
  const [E1, E2] = ETAGES_AVANT;
  const { x: x0, y: y0, i } = BOIS[k];
  const [modele, face] = modeleDe(k, graine);
  const [z0, z1] = faiblesse(modele);
  const TAU = 2 * Math.PI;
  const alea = (a: number, z: number) => (Math.imul((a + 50) * 73856093 ^ (z + 9) * 19349663 ^ (k * 83 + graine * 7 + 5) * 83492791, 2654435761) >>> 0) / 2 ** 32;
  const roche = (a: number, z: number) => (alea(Math.floor(a), Math.floor(z / 3)) < 0.5 ? 0x24262d : 0x1a1b21);
  // Combien de pieds, et s'ils sont droits ou en étoile
  const pieds = [4, 5, 4, 6, 4][modele];
  centre(w, x0 * 4, y0 * 4, 16, E2 + 40, (put, chaque) =>
    chaque(16, 16, (x, y) => {
      const rond = Math.hypot(x, y);
      if (rond > 15) return;
      const a = Math.atan2(y, x);
      const ecartFace = Math.abs(((a - face + 3 * Math.PI) % TAU + TAU) % TAU - Math.PI);
      const tour = Math.floor((a / TAU) * 24 + 24);
      // (Au modèle 2, la voiture doit passer entre deux pieds pour toucher le mât)
      const secteur = ((a - (modele === 2 ? face + Math.PI / 4 : 0)) / TAU) * pieds + 2 * pieds;
      const pied = Math.abs(secteur - Math.round(secteur)) * (TAU / pieds);
      for (let z = 0; z <= E2; z++) {
        const R = 10.6 + 1.6 * Math.max(0, 1 - z / E1);
        if (z === E1 || z === E2) {
          if (rond < 13) put(x, y, z, Mat.Wood, Math.floor(x + 20) % 3 ? CLAIR : BRUN);
          continue;
        }
        const bande = z >= z0 && z <= z1;
        // La brèche traverse tout le socle : la voiture ressort de l'autre côté
        if (modele === 0 && bande && rond > 1.6 && ecartFace > Math.PI / 2 && Math.abs(Math.sin(a - face)) * rond < 7) continue;
        // Le mât du milieu tient les planchers ; au modèle 2, c'est lui le point faible
        if (rond < (modele === 2 && z < E1 ? 3.6 : 1.6)) {
          if ((modele === 2 || modele === 0) && bande) put(x, y, z, Mat.Jaune, CLAIR);
          else if (z < SOCLE_BOIS) put(x, y, z, Mat.Obsidienne, roche(a * 3, z));
          else put(x, y, z, Mat.Wood, SOMBRE);
          continue;
        }
        const e = z < SOCLE_BOIS ? 1.4 * (1 - z / SOCLE_BOIS) : 0;
        // Un couvercle ferme le socle : quand la tour est tombée, on roule dessus au lieu de tomber dedans
        if (PETIT.length && z === SOCLE_BOIS - 1 && rond < R) {
          put(x, y, z, Mat.Obsidienne, roche(a * R, z));
          continue;
        }
        if (rond > R + 1 + e || rond < R - 1.4) continue;
        // Le point faible : un pan jaune, d'un seul côté
        if (modele !== 2 && !PETIT.length && bande && ecartFace * R < 7) {
          put(x, y, z, Mat.Jaune, tour % 3 ? CLAIR : BRUN);
          continue;
        }
        if (z < SOCLE_BOIS) {
          put(x, y, z, Mat.Obsidienne, roche(a * R, z));
          continue;
        }
        const poteau = pied * R < 1.25;
        // Des morceaux de pierre, au hasard, mais pas contre le point faible ni là où la tour casse
        const pierreIci = !PETIT.length && z > SOCLE_BOIS + 3 && !(z > z0 - 4 && z < z1 + 4 && ecartFace * R < 11) && alea(Math.floor(secteur + 0.5) % pieds, Math.floor(z / 7)) < 0.42;
        if (poteau) put(x, y, z, pierreIci ? Mat.Obsidienne : Mat.Wood, pierreIci ? roche(a * R, z) : SOMBRE);
        else if (rond > R + 0.4 || rond < R - 0.6) continue;
        else if (modele === 1 || modele === 3 ? z < E1 || PETIT.length : modele === 4 && z > E1) {
          // Des planches serrées, une meurtrière ici et là
          if (z % 9 > 4 && z % 9 < 8 && tour % 6 === 0) continue;
          put(x, y, z, Mat.Wood, tour % 3 ? BRUN : z % 7 ? 0x6b4526 : SOMBRE);
        } else {
          // Des croix entre les poteaux
          const u = (secteur % 1) * 13;
          const v = z % 13;
          if (Math.abs(v - u) < 0.8 || Math.abs(13 - v - u) < 0.8) put(x, y, z, Mat.Wood, BRUN);
        }
      }
      // Les parapets en rondins, des boucliers verts pendus dehors (les couleurs vives disent : abîmé)
      for (const e of [E1, E2]) if (rond > 11 && rond < 13) for (let z = e + 1; z < e + (tour % 2 ? 4 : 3); z++) put(x, y, z, Mat.Wood, tour % 6 < 2 ? 0x3f5f3a : SOMBRE);
      if (Math.abs(x) < 1 && Math.abs(y) < 1) for (let z = E2 + 1; z < E2 + 34; z++) put(x, y, z, Mat.Wood, SOMBRE);
      // Le toit pointu : sa couleur dit quels archers la gardent
      for (let n = 0; n < 16; n++) {
        const rk = 11 * (1 - n / 16) ** 1.35 + 0.8;
        if (rond < rk && rond > rk - 1.9) put(x, y, E2 + 11 + n, Mat.Leaf, TOITS[PETIT.length ? 'normal' : GARDE[i]][n % 3 === 2 ? 1 : 0]);
      }
      if (y > 1 && y < 10 && x > 0 && x < 1) for (let z = E2 + 27; z < E2 + 33; z++) put(x, y, z, Mat.Plaster, DRAP);
    }),
  );
}
/** Une tour de guet ronde en pierre, plus petite que celles du château, sur le même pied d'obsidienne : il faut sauter pour la casser. */
export function tourDeGuet(w: WorldBuilder, x0: number, y0: number): void {
  centre(w, x0 * 4, y0 * 4, 15, GUET + 44, (put, chaque) => chaque(15, 15, (x, y) => fut(put, x, y, 0, 0, 9, GUET, { tendre: true, toit: 18, graine: x0, teinte: TOITS[GARDE[19 + RONDE.findIndex(([x, y]) => x === x0 && y === y0)]] })));
}

/**
 * Le petit château d'un plan : des tours rondes et un donjon reliés par un mur bas, tout en pierre grise, sans obsidienne
 * ni porte ferrée, derrière une muraille fermée que rien ne casse. Puis les murets du terrain.
 */
export function petitChateau(w: WorldBuilder, plan: Plan): void {
  const [CX, CY] = [FORT.x * 4, FORT.y * 4];
  PETIT.forEach(({ i, x: x0, y: y0, r: R, h, face }, k) => {
    const donjon = k === PETIT.length - 1 && !SIMULATEUR;
    const garde = TRAITS[POSTE.indexOf(i)] ?? 'normal';
    centre(w, Math.round(x0 * 4), Math.round(y0 * 4), R + 6, h + 46, (put, chaque) =>
      chaque(R + 6, R + 6, (x, y) => {
        // (Le bas de toutes les tours est en obsidienne, incassable ; celui du donjon et de l'arène est haut : il faut sauter)
        fut(put, x, y, 0, 0, R, h, { nu: true, noir: plan.arene ? SOCLE_BOIS : donjon ? Math.round(h * PIED_NOIR) : PIED_BAS, toit: donjon ? 20 : 14, graine: 2 + k * 1.7, teinte: TOITS[garde] });
        // Une bannière rouge
        const u = Math.atan2(Math.sin(Math.atan2(y, x) - face), Math.cos(Math.atan2(y, x) - face)) * R;
        if (Math.abs(Math.hypot(x, y) - R - 0.8) < 0.7 && Math.abs(u) < 3) for (let z = donjon ? 28 : 9; z < (donjon ? h - 6 : 16); z++) put(x, y, z, Mat.Plaster, Math.abs(u) < 0.9 ? DORE : DRAP);
      }),
    );
  });
  if (SIMULATEUR || plan.arene) return;
  // La muraille : un anneau fermé tout autour du donjon et de ses tours, sans aucune ouverture
  const loin = Math.round(64 * plan.chateau.echelle) + ENCEINTE;
  centre(w, CX, CY, loin + 4, MURAILLE + 3, (put, chaque) =>
    chaque(loin + 4, loin + 4, (x, y) => {
      const r = Math.abs(Math.hypot(x, y) - loin);
      if (r > 2.4) return;
      // (Basse au bout des rampes qui en sortent ; du dehors, une voiture n'y passe toujours pas)
      const bas = plan.sorties.some((d) => {
        const a = Math.atan2(y, x) - (d * Math.PI) / 180 + Math.acos(1 - LONGE / FORT.demi);
        return Math.abs(Math.sin(a)) * loin < 18 && Math.cos(a) > 0;
      });
      const cran = !bas && Math.floor((Math.atan2(y, x) * loin) / 4 + 400) % 2;
      for (let z = 0; z < (bas ? 7 : MURAILLE); z++) if (r < (z < 4 ? 2.4 : 1.7)) put(x, y, z, Mat.Plaster, pierre(x, y, z));
      if (r < 1.7 && cran) for (let z = MURAILLE; z < MURAILLE + 2; z++) put(x, y, z, Mat.Plaster, pierre(x, y, z));
    }),
  );
  for (const l of plan.murs) muret(w, l.map(([x, y]) => [x * 4, y * 4]));
}
/** Un muret de pierre à créneaux qui suit une ligne de points (cubes). */
function muret(w: WorldBuilder, l: number[][]): void {
  const [x0, x1, y0, y1] = [Math.min(...l.map((p) => p[0])), Math.max(...l.map((p) => p[0])), Math.min(...l.map((p) => p[1])), Math.max(...l.map((p) => p[1]))].map(Math.round);
  w.place(x0 - 4, y0 - 4, x1 - x0 + 8, y1 - y0 + 8, 12, (put) => {
    for (let y = y0 - 4; y < y1 + 4; y++)
      for (let x = x0 - 4; x < x1 + 4; x++) {
        let [d, long, avant] = [99, 0, 0];
        for (let k = 1; k < l.length; k++) {
          const [[ax, ay], [bx, by]] = [l[k - 1], l[k]];
          const L = Math.hypot(bx - ax, by - ay);
          const t = Math.max(0, Math.min(1, ((x + 0.5 - ax) * (bx - ax) + (y + 0.5 - ay) * (by - ay)) / (L * L)));
          const e = Math.hypot(x + 0.5 - ax - t * (bx - ax), y + 0.5 - ay - t * (by - ay));
          if (e < d) [d, long] = [e, avant + t * L];
          avant += L;
        }
        if (d > 2.4) continue;
        for (let z = 0; z < 8; z++) if (d < (z < 3 ? 2.2 : 1.6)) put(x - x0 + 4, y - y0 + 4, z, Mat.Plaster, pierre(x, y, z));
        if (d < 1.1) for (let z = 8; z < (Math.floor(long / 3) % 2 ? 11 : 9); z++) put(x - x0 + 4, y - y0 + 4, z, Mat.Plaster, pierre(x, y, z));
      }
  });
}
