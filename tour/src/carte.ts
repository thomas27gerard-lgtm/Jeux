// Les chantiers : la grande tour aux arches et l'immeuble du coin (celui de la démo d'origine), le terrain
// autour (une rocade et six avenues qui mènent à la tour), et où tout attend au début.
import { buildCity, type City, M, Mat, tree, lamp, type WorldBuilder, worldBuilder } from './moteur/world.ts';
import { TROU } from './trou.ts';

export interface Chantier {
  city: City;
  /** Les objets (indices de city.buildings) à démolir. */
  tours: number[];
}
interface Niveau {
  nom: string;
  /** Part d'un étage à casser avant qu'il cède (structure.ts margin). */
  marge: number;
  construire: () => Chantier;
}

/** La rocade (rayon, m), la largeur des routes, et la limite du terrain. */
export const ROCADE = 150;
export const ROUTE = 18;
export const LIMITE = 172;

/** Où les engins attendent : [x, y, cap]. Les voitures 0 et 1, la grue 2, les bulldozers 3 et 4. */
export const DEPARTS: [number, number, number][] = [
  [136, 4.2, Math.PI],
  [136, -4.2, Math.PI],
  [56, 21, Math.PI],
  [-24, -36, Math.PI / 2],
  [24, -36, Math.PI / 2],
];
/** Où les deux rampes sont livrées : à côté de la grue, à installer. */
export const RAMPES: [number, number, number][] = [
  [68, 30, Math.PI / 2],
  [54, 33, Math.PI / 2],
];

export const NIVEAUX: Niveau[] = [
  { nom: 'La tour aux arches', marge: 2.6, construire: tourAuxArches },
  {
    nom: 'L’immeuble du coin',
    marge: 1.5,
    construire: () => ({ city: buildCity(), tours: [0] }),
  },
];

/** Pierre claire, pierre sombre, cuivre, dorures. */
const PIERRE = 0xd9c7a2;
const PIERRE_OMBRE = 0xb89f78;
const CUIVRE = 0x3f8f7a;
const OR = 0xe0a92e;

/**
 * La tour aux arches (58 m) : quatre piles reliées par quatre grandes arches qui se croisent en voûte (on passe
 * dessous en voiture), une corniche avec quatre clochetons, un fût de huit étages à fenêtres en arc, une horloge
 * sur chaque face, un beffroi ouvert avec sa cloche, et une flèche en cuivre.
 */
function tourAuxArches(): Chantier {
  const w = worldBuilder(23);
  const C = 40; // le milieu de la grille
  const BASE = 34; // demi-largeur des piles
  const [ARC, NAISSANCE] = [21, 27]; // l'arche : demi-ouverture, hauteur où elle commence à tourner
  const CORNICHE = 54;
  const FUT = 21;
  const ETAGE = 12;
  const ETAGES = 8;
  const HAUT = CORNICHE + 2 + ETAGES * ETAGE;
  const BEFFROI = 26;
  const FLECHE = 50;
  const H = HAUT + BEFFROI + FLECHE + 6;

  /** Ouvert sous l'arche, à `a` du milieu de la face et à la hauteur z. */
  const sousArche = (a: number, z: number, demi: number, naissance: number) => (z < naissance ? Math.abs(a) < demi : a * a + (z - naissance) ** 2 < demi * demi);
  const socle = (x: number, y: number, z: number) => z >= 0 && z < CORNICHE && Math.max(Math.abs(x), Math.abs(y)) < BASE && !sousArche(x, z, ARC, NAISSANCE) && !sousArche(y, z, ARC, NAISSANCE);

  w.place(-C, -C, 2 * C, 2 * C, H, (put0) => {
    const put = (x: number, y: number, z: number, m: Mat, c?: number) => put0(Math.floor(x + C), Math.floor(y + C), z, m, c);
    const chaque = (demi: number, f: (x: number, y: number) => void) => {
      for (let y = -demi + 0.5; y < demi; y++) for (let x = -demi + 0.5; x < demi; x++) f(x, y);
    };
    // Le socle : creux, ses parois épaisses de deux cubes, un liseré sombre le long des arches, des assises marquées
    for (let z = 0; z < CORNICHE; z++)
      chaque(BASE, (x, y) => {
        if (!socle(x, y, z)) return;
        const bord = !socle(x + 2, y, z) || !socle(x - 2, y, z) || !socle(x, y + 2, z) || !socle(x, y - 2, z) || (z >= 2 && !socle(x, y, z - 2)) || z >= CORNICHE - 1;
        // Un plancher dans les piles, pour les tenir
        if (!bord && z % 16 !== 15) return;
        const face = Math.max(Math.abs(x), Math.abs(y)) > BASE - 1;
        const a = Math.abs(x) > Math.abs(y) ? y : x;
        const lisere = face && sousArche(a, z, ARC + 3, NAISSANCE);
        const joint = z % 8 === 7;
        put(x, y, z, lisere ? Mat.Trim : Mat.Plaster, lisere ? 0xf1e6cc : joint ? PIERRE_OMBRE : PIERRE);
      });
    // La corniche, et une balustrade
    for (let z = CORNICHE; z < CORNICHE + 2; z++) chaque(BASE + 2, (x, y) => put(x, y, z, Mat.Concrete, 0xe6dcc4));
    chaque(BASE + 2, (x, y) => {
      const d = BASE + 2 - Math.max(Math.abs(x), Math.abs(y));
      if (d < 1) {
        const a = Math.floor(Math.abs(x) > Math.abs(y) ? y : x);
        if (((a % 3) + 3) % 3 === 0) for (let k = 2; k < 5; k++) put(x, y, CORNICHE + k, Mat.Trim);
        put(x, y, CORNICHE + 5, Mat.Trim);
      }
    });
    // Quatre clochetons aux coins
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        const c = BASE - 5;
        for (let k = 0; k < 30; k++) {
          const demi = k < 16 ? 4 : Math.max(0.6, 4.6 - (k - 16) * 0.32);
          for (let y = -5 + 0.5; y < 5; y++)
            for (let x = -5 + 0.5; x < 5; x++) {
              const r = Math.max(Math.abs(x), Math.abs(y));
              if (r > demi || (r < demi - 1.6 && k < 26)) continue;
              const porte = k < 16 && r > demi - 1 && sousArche(Math.abs(x) > Math.abs(y) ? y : x, k, 1.6, 10) && k > 2;
              if (!porte) put(sx * c + x, sy * c + y, CORNICHE + 2 + k, k < 16 ? Mat.Plaster : Mat.Steel, k < 16 ? PIERRE : CUIVRE);
            }
        }
      }
    // Le fût : murs de deux cubes, une grande fenêtre en arc par travée, pilastres, planchers, colonnes
    for (let z = CORNICHE + 2; z < HAUT; z++) {
      const e = Math.floor((z - CORNICHE - 2) / ETAGE);
      const k = (z - CORNICHE - 2) % ETAGE;
      chaque(FUT + 1, (x, y) => {
        const d = FUT - Math.max(Math.abs(x), Math.abs(y));
        const a = Math.abs(x) > Math.abs(y) ? y : x;
        const pilastre = Math.abs(a) > FUT - 3 || Math.abs(Math.abs(a) - 7) < 1;
        if (d < 0) {
          if (k === 0 || (pilastre && Math.abs(a) < FUT + 1)) put(x, y, z, Mat.Trim, 0xeadfc6);
          return;
        }
        if (d >= 2) {
          if (k === 0) put(x, y, z, Mat.Concrete);
          else if ((Math.abs(Math.abs(x) - 9) < 1 && Math.abs(Math.abs(y) - 9) < 1) || (Math.max(Math.abs(x), Math.abs(y)) < 4 && Math.max(Math.abs(x), Math.abs(y)) > 2.6)) put(x, y, z, Mat.Concrete);
          return;
        }
        // Une horloge à l'avant-dernier niveau, haute de deux étages
        const hz = z - (CORNICHE + 2 + (ETAGES - 1) * ETAGE);
        const r = Math.hypot(a, hz);
        if (r < 9.5) {
          const aiguille = (Math.abs(a) < 1 && hz > 0 && hz < 7) || (Math.abs(hz) < 1 && a > 0 && a < 5);
          const heure = r > 7 && r < 8.6 && (Math.abs(a) < 1 || Math.abs(hz) < 1);
          put(x, y, z, Mat.Plaster, r > 8.6 ? OR : d < 1 && (aiguille || heure) ? 0x1b1d22 : 0xf6f0de);
          return;
        }
        const travee = Math.abs(a) < 6 ? a : Math.abs(a) - 13;
        const fenetre = k > 1 && !pilastre && sousArche(travee, k, Math.abs(a) < 6 ? 4.2 : 3.2, 7);
        if (fenetre) {
          if (d >= 1) put(x, y, z, (Math.imul(e * 31 + Math.floor((a + 40) / 8) * 7 + (Math.abs(x) > Math.abs(y) ? 3 : 0), 2654435761) >>> 29) < 2 ? Mat.LitGlass : Mat.Glass);
        } else put(x, y, z, Mat.Plaster, k === ETAGE - 1 ? PIERRE_OMBRE : PIERRE);
      });
    }
    // Le beffroi : une dalle, quatre grandes arches ouvertes, la cloche pendue à une poutre
    for (let z = HAUT; z < HAUT + 2; z++) chaque(FUT + 2, (x, y) => put(x, y, z, Mat.Trim, 0xeadfc6));
    for (let k = 2; k < BEFFROI; k++)
      chaque(FUT - 3, (x, y) => {
        const d = FUT - 3 - Math.max(Math.abs(x), Math.abs(y));
        const a = Math.abs(x) > Math.abs(y) ? y : x;
        if (k >= BEFFROI - 2) put(x, y, HAUT + k, Mat.Concrete, 0xe6dcc4);
        else if (d < 3 && !sousArche(a, k, 10, 11)) put(x, y, HAUT + k, Mat.Plaster, sousArche(a, k, 12, 11) ? 0xf1e6cc : PIERRE);
        else {
          const r = Math.hypot(x, y);
          if (k > 17 && r < 1.5) put(x, y, HAUT + k, Mat.Wood);
          const cloche = 3 + (17 - k) * 0.35;
          if (k >= 8 && k <= 17 && r < cloche && (r > cloche - 1.6 || k === 17)) put(x, y, HAUT + k, Mat.Steel, OR);
        }
      });
    // La flèche
    for (let k = 0; k < FLECHE; k++) {
      const demi = (FUT - 1) * (1 - k / FLECHE) ** 1.25 + 0.6;
      chaque(FUT, (x, y) => {
        const r = Math.max(Math.abs(x), Math.abs(y));
        if (r < demi && (r > demi - 2.2 || k % 12 === 0)) put(x, y, HAUT + BEFFROI + k, Mat.Steel, k % 6 === 0 ? 0x357c6a : CUIVRE);
      });
    }
    for (let k = 0; k < 6; k++) put(0.5, 0.5, HAUT + BEFFROI + FLECHE + k, Mat.Steel, OR);
  });
  decor(w);
  return { city: w.finish({ pitch: 46, street: 16, blocks: 0 }), tours: [0] };
}

/** Autour : des arbres et des lampadaires entre les avenues, loin des lignes de saut et du trou. */
function decor(w: WorldBuilder): void {
  for (const [r, deg, k] of [
    [78, 30, 1],
    [92, 92, 2],
    [70, 150, 3],
    [96, 208, 4],
    [100, 328, 5],
    [110, 148, 6],
  ])
    tree(w, Math.cos((deg * Math.PI) / 180) * r, Math.sin((deg * Math.PI) / 180) * r, k);
  for (const x of [34, 74, 112]) lamp(w, x, 12);
  // Deux piles de caisses, pour le plaisir de les traverser
  for (const [cx, cy] of [
    [-62, 10],
    [36, 60],
  ])
    w.place(Math.round(cx * M), Math.round(cy * M), 16, 8, 16, (put) => {
      for (let e = 0; e < 4; e++) for (let c = 0; c < 4 - e; c++) w.box(put, e * 2 + c * 4, 0, e * 4, e * 2 + c * 4 + 4, 8, e * 4 + 4, Mat.Wood, (c + e) % 2 ? 0xa87c4c : 0x8f6438);
    });
}

/**
 * Le dessin du sol pour render.ts setTrack : par point d'une grille `taille` × `taille` sur ± `etendue` m, la
 * distance au milieu de la route la plus proche, l'avancée le long d'elle (pour les bordures), virage ou non, sens.
 */
export function champ(taille: number, etendue: number): Float32Array {
  const out = new Float32Array(taille * taille * 4);
  for (let j = 0; j < taille; j++)
    for (let i = 0; i < taille; i++) {
      const x = -etendue + ((i + 0.5) * 2 * etendue) / taille;
      const y = -etendue + ((j + 0.5) * 2 * etendue) / taille;
      const r = Math.hypot(x, y);
      const a = Math.atan2(y, x);
      let [d, long, virage] = [Math.abs(r - ROCADE), a * ROCADE, 1];
      // Les six avenues, du centre à la rocade
      const secteur = Math.round(a / (Math.PI / 3)) * (Math.PI / 3);
      const [u, v] = [r * Math.cos(a - secteur), r * Math.sin(a - secteur)];
      if (u < ROCADE && Math.abs(v) < d) [d, long, virage] = [Math.abs(v), u, 0];
      // La place au pied de la tour, et l'esplanade du chantier autour du trou
      const place = Math.min(r - 30, Math.max(Math.abs(x - TROU.x), Math.abs(y - TROU.y) - 6) - 20) + ROUTE / 2;
      if (place < d) [d, long, virage] = [Math.max(0, place), r, 0];
      const o = 4 * (i + taille * j);
      // (Le signe : + à l'intérieur de la rocade, pour que le gravier soit dehors)
      out[o] = virage ? (r < ROCADE ? d : -d) : d;
      out[o + 1] = long;
      out[o + 2] = virage;
      out[o + 3] = 1;
    }
  return out;
}
