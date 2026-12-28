// « Le jeu du château » : un jeu à part entière, à sa propre adresse (/chateau/), découpé en petits niveaux d'après la
// planche de Thomas. Il partage tout le moteur de « Démolition à 6 » ; ici, seulement ce qui lui est propre : ses plans.

/** On est dans « Le jeu du château » (et pas dans « Démolition à 6 »). */
export const CHATEAU = (globalThis.location?.pathname ?? '').startsWith('/chateau');

/** Le simulateur de tours : une seule page d'essai, avec son propre terrain (simulateur.ts). */
export const SIMULATEUR = CHATEAU && new URLSearchParams(globalThis.location?.search ?? '').has('simulateur');

/** [x, y, cap (rad)] : +x va du château vers le camp ; cap PI, on regarde le château. */
type Pose = [number, number, number];
/** Une étape de la partie : ce qu'il faut faire, et ce qui la termine. */
export type Etape = 'tour' | 'trou' | 'magasin' | 'colis' | 'debris' | 'chateau';
/** Le plan d'un niveau, tel que Thomas l'a dessiné (en mètres, le château au même endroit que FORT : tout au fond, à x = -80). */
export interface Plan {
  nom: string;
  but: string;
  dur: number;
  /** Rayon du terrain (m). */
  limite: number;
  /** Le petit château : ses tours (angle en degrés, 0 vers le camp), et l'échelle. */
  chateau: { tours: number[]; echelle: number };
  /** Les tours en bois, dans l'ordre où il faut les casser. */
  tours: [number, number][];
  /** Les archers, sur les tours du château : [numéro de la tour, genre de flèches]. */
  archers: [number, 'normal' | 'feu' | 'glace'][];
  /** Le campement (sa bannière et ses tentes), et d'où partent les voitures. */
  camp: [number, number];
  departs: [number, number][];
  /** Les rampes permanentes : rien ne les détruit. */
  rampes: Pose[];
  /** Les rampes pour ressortir du fossé, entre le château et sa muraille : vers où (degrés, 0 vers le camp). */
  sorties: number[];
  /** Les arbres un par un, et les bosquets. */
  arbres: [number, number][];
  forets: [number, number][];
  /** Les flaques de boue. */
  boue: [number, number][];
  /** Des murets de pierre : des lignes de points. */
  murs: [number, number][][];
  /** Des archers à pied, qui gardent le chemin du château : on leur roule dessus. */
  gardes: [number, number][];
  /** Ceux qui surgissent sur le chemin du trou, quand il faut y pousser les débris. */
  embuscade?: [number, number][];
  /** Où le trou s'ouvrira, où le bulldozer est livré, et d'où sortent les cavaliers. */
  trou?: [number, number];
  bulldozer?: [number, number];
  cavaliers?: [number, number];
  etapes: Etape[];
}
const PI = Math.PI;
const rad = (d: number) => (d * PI) / 180;
/** Une ligne de la planche ([à droite, vers le camp], depuis le milieu du château), en mètres du jeu. */
const ligne = (l: [number, number][]) => l.map(([droite, camp]): [number, number] => [camp - 20, droite + 14]);

/** Le terrain du simulateur : la tour en bois à gauche ; celle en pierre, un morceau du petit château, à droite. */
export const ESSAI = { bois: [26, -6], pierre: [26, 34] } as const;
const PLAN_ESSAI: Plan = {
  nom: 'Simulateur de tours',
  but: 'Lance des voitures, change les réglages, recommence.',
  dur: 1,
  limite: 160,
  chateau: { tours: [], echelle: 0 },
  tours: [[...ESSAI.bois]],
  archers: [],
  gardes: [],
  camp: [122, 14],
  departs: [[106, -6], [106, 34]],
  rampes: [[52, -6, PI], [52, 34, PI]],
  sorties: [],
  arbres: [],
  forets: [],
  boue: [],
  murs: [],
  etapes: ['chateau'],
};

export const PLANS: Plan[] = SIMULATEUR ? [PLAN_ESSAI] : [
  {
    nom: 'La première tour',
    but: 'Casse la tour, puis le petit château.',
    dur: 1,
    limite: 160,
    chateau: { tours: [55, -55], echelle: 0.8 },
    tours: [[26, 14]],
    archers: [[0, 'normal'], [1, 'normal'], [2, 'normal']],
    gardes: [],
    camp: [122, 14],
    departs: [[106, 5], [106, 23]],
    rampes: [[52, 14, PI], [-48, 41, PI + rad(33.7)], [-54, -5, PI - rad(25)], [-48, 14, PI]],
    sorties: [125, -125],
    arbres: [[29, 1], [47, 28], [83, 3]],
    forets: [[10, -48], [-20, 78], [92, -42], [55, 66]],
    boue: [[4, 13]],
    murs: [],
    etapes: ['tour', 'chateau'],
  },
  {
    nom: 'Les deux tours',
    but: 'Casse les deux tours, puis saute par-dessus les murailles avec la petite rampe mobile.',
    dur: 1,
    limite: 185,
    chateau: { tours: [60, 180, -60], echelle: 0.95 },
    tours: [[45, -37], [-10, 13]],
    archers: [],
    gardes: [[-30, 4], [-33, 9], [-30, 14], [-34, 19], [-30, 24], [-37, 13], [-38, 5], [-39, 22], [-42, 9], [-42, 17], [-34, -1], [-33, 30], [-44, 2], [-45, 25], [-40, -4], [-38, 31], [-46, 13], [-29, 34]],
    embuscade: [[54, -13], [48, -11], [60, -12], [51, -6], [57, -5], [45, -4], [64, -5], [54, 0], [48, 1], [61, 1]],
    camp: [146, -36],
    departs: [[127, -46], [127, -28]],
    rampes: [[72, -37, PI]],
    sorties: [120, -120],
    arbres: [],
    forets: [],
    boue: [],
    murs: [
      ligne([[-38, 13], [-39, 21], [-41, 28], [-39, 36], [-36, 43], [-32, 50], [-27, 55], [-24, 58]]),
      ligne([[29, 69], [33, 62], [35, 53], [36, 46], [35, 39]]),
      ligne([[-111, 61], [-110, 50], [-111, 41], [-112, 30], [-113, 15], [-111, 3], [-109, -4], [-103, -11]]),
    ],
    trou: [60, 17],
    bulldozer: [127, -3],
    etapes: ['tour', 'trou', 'magasin', 'colis', 'debris', 'tour', 'chateau'],
  },
];
/** Ceux d'après : on les voit, on ne peut pas encore y jouer. */
export const EN_CHANTIER = ['La rivière', 'Sous les flèches', 'La grue arrive', 'La corne de brume', 'Feu et glace', 'La voiture piégée', 'L’escorte', 'Le roi'];
