// « Le jeu du château » : un jeu à part entière, à sa propre adresse (/chateau/), découpé en petits niveaux d'après la
// planche de Thomas. Il partage tout le moteur de « Démolition à 6 » ; ici, seulement ce qui lui est propre : ses plans.

/** On est dans « Le jeu du château » (et pas dans « Démolition à 6 »). */
export const CHATEAU = (globalThis.location?.pathname ?? '').startsWith('/chateau');

/** [x, y, cap (rad)] : +x va du château vers le camp ; cap PI, on regarde le château. */
type Pose = [number, number, number];
/** Une étape de la partie : ce qu'il faut faire, et ce qui la termine. */
export type Etape = 'tour' | 'trou' | 'colis' | 'debris' | 'chateau';
/** Le plan d'un niveau, tel que Thomas l'a dessiné (en mètres, le château au même endroit que FORT). */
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
  /** Les arbres un par un, et les bosquets. */
  arbres: [number, number][];
  forets: [number, number][];
  /** Les flaques de boue. */
  boue: [number, number][];
  /** Des murets de pierre : des lignes de points. */
  murs: [number, number][][];
  /** Où le trou s'ouvrira, où le bulldozer est livré, et d'où sortent les cavaliers. */
  trou?: [number, number];
  bulldozer?: [number, number];
  cavaliers?: [number, number];
  etapes: Etape[];
}
const PI = Math.PI;
const rad = (d: number) => (d * PI) / 180;
/** Une ligne de la planche ([à droite, vers le camp], depuis le milieu du château), en mètres du jeu. */
const ligne = (l: [number, number][]) => l.map(([droite, camp]): [number, number] => [camp, droite + 14]);

export const PLANS: Plan[] = [
  {
    nom: 'La première tour',
    but: 'Casse la tour, puis le petit château.',
    dur: 1,
    limite: 150,
    chateau: { tours: [55, -55], echelle: 0.8 },
    tours: [[40, 14]],
    archers: [[0, 'normal']],
    camp: [116, 14],
    departs: [[100, 5], [100, 23]],
    rampes: [[66, 14, PI], [32, 41, PI + rad(30)], [26, -5, PI - rad(25)]],
    arbres: [[43, 3], [61, 26], [83, 5]],
    forets: [[45, -40], [20, 74], [97, -38], [62, 64]],
    boue: [[26, 13]],
    murs: [],
    etapes: ['tour', 'chateau'],
  },
  {
    nom: 'Les deux tours',
    but: 'Casse les deux tours, puis le château. Pousse les débris dans le trou pour ouvrir le magasin.',
    dur: 1,
    limite: 180,
    chateau: { tours: [60, 180, -60], echelle: 0.95 },
    tours: [[62, -38], [34, 13]],
    archers: [],
    camp: [143, -36],
    departs: [[123, -46], [123, -25]],
    rampes: [[89, -37, PI]],
    arbres: [],
    forets: [],
    boue: [],
    murs: [
      ligne([[-38, 13], [-39, 21], [-41, 28], [-39, 36], [-36, 43], [-32, 50], [-27, 55], [-24, 58]]),
      ligne([[29, 69], [33, 62], [35, 53], [36, 46], [35, 39]]),
      ligne([[-111, 61], [-110, 50], [-111, 41], [-112, 30], [-113, 15], [-111, 3], [-109, -4], [-103, -11]]),
    ],
    trou: [88, -69],
    bulldozer: [127, -3],
    cavaliers: [-9, -14],
    etapes: ['tour', 'trou', 'colis', 'debris', 'tour', 'chateau'],
  },
];
/** Ceux d'après : on les voit, on ne peut pas encore y jouer. */
export const EN_CHANTIER = ['La rivière', 'Sous les flèches', 'La grue arrive', 'La corne de brume', 'Feu et glace', 'La voiture piégée', 'L’escorte', 'Le roi'];
