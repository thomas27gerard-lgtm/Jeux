// « Le jeu du château » : un jeu à part entière, à sa propre adresse (/chateau/), découpé en petits niveaux d'après la
// planche de Thomas. Il partage tout le moteur de « Démolition à 6 » ; ici, seulement ce qui lui est propre : ses plans.

import { MODELES } from './formes.ts';

/** On est dans « Le jeu du château » (et pas dans « Démolition à 6 »). */
export const CHATEAU = (globalThis.location?.pathname ?? '').startsWith('/chateau');

/** Le simulateur de tours : une seule page d'essai, avec son propre terrain (simulateur.ts). */
export const SIMULATEUR = CHATEAU && new URLSearchParams(globalThis.location?.search ?? '').has('simulateur');

/** [x, y, cap (rad)] : +x va du château vers le camp ; cap PI, on regarde le château. */
type Pose = [number, number, number];
/** Une étape de la partie : ce qu'il faut faire, et ce qui la termine. */
export type Etape = 'riviere' | 'tour' | 'trou' | 'cavaliers' | 'charrettes' | 'magasin' | 'colis' | 'debris' | 'chateau';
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
  /** Combien d'archers sur chaque tour en bois (en haut, à l'étage), et sur chaque tour du château. */
  garnison?: { bois: [number, number]; chateau: number };
  /** Le mini garage qui répare : [x, y, cap] ; sans rien, entre les deux premières places du camp. */
  garage?: [number, number, number];
  /** Le campement (sa bannière et ses tentes), et d'où partent les voitures. */
  camp: [number, number];
  departs: [number, number][];
  /** Les rampes permanentes : rien ne les détruit. */
  rampes: Pose[];
  /** Les rampes pour ressortir du château, le long de sa muraille : à quel angle (degrés, 0 vers le camp). On les prend dans le sens des aiguilles d'une montre. */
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
  /** Les vagues de cavaliers : à partir de quelle étape (la première : 1 ; sans rien, après la scène des cavaliers), combien à la première et au plus (seul ; un de plus par joueur en plus), et le temps entre deux (s). */
  vagues?: { quand?: number; base: number; max: number; apres: [number, number] };
  /** Les charrettes d'archers, après leur scène : combien à la fois (seul), et le temps entre deux (s). */
  charrettes?: { max: number; apres: [number, number] };
  /** Les tours en bois se cassent dans l'ordre qu'on veut. */
  libre?: boolean;
  /** Sous les arbres des bosquets, les archers des tours ne voient plus les voitures. */
  couvert?: boolean;
  /** Le deuxième bulldozer, le gros, une fois acheté. */
  bulldozer2?: [number, number];
  /** La rivière : sa ligne, sa demi-largeur (m), les points très loin qui ferment l'autre rive ; et le survol du début : [x, y, z] de l'œil et de ce qu'il regarde. */
  riviere?: { ligne: [number, number][]; demi: number; coin: [number, number][]; survol: { oeil: number[][]; regard: number[][] } };
  /** Les chemins de terre, quand la ligne droite ne va pas : des lignes de points. */
  chemins?: [number, number][][];
  /** Ce que vend le magasin (numéros des articles) ; ce qu'on a déjà, gardé du niveau d'avant ; et l'article qui termine l'étape des débris. */
  etal?: number[];
  deja?: Record<number, number>;
  cle?: number;
  /** Un terrain d'essai : les mécaniques à deux qu'il allume (deux.ts), les engins que le jeu conduit, les panneaux. */
  essai?: {
    mecaniques: ('chaine' | 'aspiration' | 'lame')[];
    robots: { i: number; role: 'chaine' | 'mener' | 'lame'; ou: [number, number][] }[];
    panneaux: { x: number; y: number; dit: string[] }[];
  };
  /** « L'arène » : des vagues sans fin (vagues.ts) qui entrent par ces portes, des tours isolées qui se relèvent, sans château ni muraille ; `pierres` : les deux tours de pierre, en plus de celle du milieu ; `relever` : au bout de combien de temps (s) une tour tombée revient. */
  arene?: { pierres: [number, number][]; portes: [number, number][]; relever: number; panneaux: { x: number; y: number; dit: string[] }[] };
  etapes: Etape[];
}
/** Un terrain à part : ni numéro, ni niveau d'après, ni progrès gardés. */
export const aPart = (p?: Plan): boolean => !!(p?.essai || p?.arene);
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

/** Les tours de l'arène : deux en bois, deux en pierre, et la grande au milieu (là où est FORT). */
const [BOIS_1, BOIS_2, PIERRE_1, PIERRE_2, MILIEU]: [number, number][] = [[90, -75], [90, 103], [-60, -120], [-60, 148], [-80, 14]];
/** Où est posée chaque rampe de formes.ts : la tour qu'elle vise, et de quel côté (degrés, 0 vers le camp). */
const VISEES: [[number, number], number][] = [[BOIS_1, 45], [BOIS_1, -150], [BOIS_2, -45], [BOIS_2, 150], [MILIEU, 0], [MILIEU, 180], [PIERRE_1, 20], [PIERRE_1, 180], [PIERRE_2, -20], [PIERRE_2, 180]];
const RAMPES_ARENE = VISEES.map(([[x, y], d], k): Pose => {
  const loin = MODELES[k].vol + MODELES[k].taille.long / 2;
  return [x + Math.cos(rad(d)) * loin, y + Math.sin(rad(d)) * loin, rad(d) + PI];
});
const ARENE: Plan = {
  nom: 'L’arène',
  but: 'Des vagues sans fin, des tours qui se relèvent, dix rampes : essaie tout !',
  dur: 3,
  limite: 240,
  chateau: { tours: [], echelle: 0 },
  tours: [BOIS_1, BOIS_2],
  archers: [],
  garnison: { bois: [4, 2], chateau: 3 },
  gardes: [],
  camp: [204, 14],
  departs: [[184, 5], [184, 23]],
  rampes: RAMPES_ARENE,
  sorties: [],
  arbres: [],
  forets: [],
  boue: [],
  murs: [],
  bulldozer: [196, -14],
  bulldozer2: [196, 44],
  cavaliers: [-212, 14],
  chemins: [[[200, 14], MILIEU], [BOIS_1, BOIS_2], [BOIS_2, PIERRE_2], [PIERRE_2, PIERRE_1], [PIERRE_1, BOIS_1]],
  // (Tout est déjà acheté, au maximum)
  etal: [4, 8, 0, 17, 18],
  deja: { 0: 9, 4: 9, 8: 9, 15: 1, 16: 1, 17: 9, 18: 9, 19: 9, 20: 9, 21: 9 },
  arene: {
    pierres: [PIERRE_1, PIERRE_2],
    portes: [[-212, 14], [30, -206], [30, 212], [150, -146], [150, 158]],
    relever: 20,
    // (À droite de chaque rampe, là où on s'élance)
    panneaux: RAMPES_ARENE.map(([x, y, cap], k) => {
      const [u, v] = [-MODELES[k].taille.long / 2, -MODELES[k].taille.large / 2 - 5];
      return { x: x + Math.cos(cap) * u - Math.sin(cap) * v, y: y + Math.sin(cap) * u + Math.cos(cap) * v, dit: [MODELES[k].nom, MODELES[k].dit] };
    }),
  },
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
    archers: [],
    garnison: { bois: [6, 4], chateau: 4 },
    vagues: { quand: 2, base: 2, max: 3, apres: [75, 100] },
    gardes: [],
    camp: [122, 14],
    departs: [[106, 5], [106, 23]],
    rampes: [[52, 14, PI], [-48, 41, PI + rad(33.7)], [-54, -5, PI - rad(25)], [-48, 14, PI]],
    sorties: [180, 95],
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
    garnison: { bois: [7, 5], chateau: 5 },
    vagues: { quand: 6, base: 3, max: 6, apres: [65, 90] },
    gardes: [[-30, 4], [-33, 9], [-30, 14], [-34, 19], [-30, 24], [-37, 13], [-38, 5], [-39, 22], [-42, 9], [-42, 17], [-34, -1], [-33, 30], [-44, 2], [-45, 25], [-40, -4], [-38, 31], [-46, 13], [-29, 34]].flatMap(([x, y]): [number, number][] => [[x, y], [x + 1.9, y + 2.3]]),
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
  {
    // (La planche, à 3,2 m l'unité : le château en (50, 20), le camp en (50, 105))
    nom: 'La rivière',
    but: 'Saute par-dessus la rivière avec la rampe, casse les quatre tours, puis le château.',
    dur: 2,
    limite: 220,
    // (La tour du fond à droite est ramenée vers le camp : derrière elle, la rivière ne laisse pas la place de s’élancer)
    chateau: { tours: [45, 115, -135, -45], echelle: 1.1 },
    tours: [[3, -37], [-35, -88], [-99, 131], [-133, 116]],
    archers: [],
    garnison: { bois: [7, 4], chateau: 5 },
    vagues: { base: 5, max: 11, apres: [48, 70] },
    gardes: [],
    camp: [186, 14],
    departs: [[164, 5], [164, 23]],
    rampes: [[66, 123, PI], [-42, 14, PI]],
    sorties: [75, -90],
    arbres: [],
    forets: [[96, -74], [84, 62], [-62, -160], [-30, 178]],
    boue: [],
    murs: [],
    trou: [20, -103],
    bulldozer: [160, 50],
    bulldozer2: [160, -26],
    cavaliers: [-63, -24],
    riviere: {
      ligne: [[-60, 430], [-42, 300], [-14, 205], [8, 163], [28, 155], [43, 143], [49, 123], [50, 104], [43, 87], [33, 76], [20, 70], [7, 68], [-6, 69], [-21, 74], [-42, 77], [-61, 77], [-80, 73], [-100, 66], [-120, 59], [-131, 49], [-136, 35], [-136, 15], [-133, -6], [-128, -27], [-124, -47], [-123, -77], [-123, -108], [-122, -141], [-128, -230], [-150, -430]],
      demi: 8,
      coin: [[-900, -900], [-900, 900]],
      survol: {
        oeil: [[168, 60, 46], [96, 150, 30], [10, 172, 34], [-60, 60, 52], [-30, -70, 40]],
        regard: [[60, 110, 0], [20, 115, 0], [-105, 124, 8], [-90, 60, 4], [-60, 0, 6]],
      },
    },
    chemins: [[[182, 16], [122, 123], [64, 123]], [[182, 12], [3, -37], [20, -103]], [[20, 123], [-99, 131]], [[70, 14], [-40, 14]]],
    etal: [8, 0, 17, 14, 16],
    deja: { 15: 1, 8: 1 },
    cle: 16,
    etapes: ['riviere', 'tour', 'trou', 'cavaliers', 'tour', 'debris', 'tour', 'tour', 'chateau'],
  },
  {
    // (La planche, à 3,2 m l'unité ; le trou est rapproché : à 170 m des tours, on n'en finissait pas)
    nom: 'Sous les flèches',
    but: 'Casse les cinq tours malgré les archers. Cache-toi sous les arbres, puis achète le blindage.',
    dur: 2,
    limite: 240,
    chateau: { tours: [36, 108, 180, -108, -36], echelle: 1.1 },
    tours: [[10, 14], [22, -56], [22, 84], [-48, -82], [-48, 110]],
    archers: [],
    garnison: { bois: [7, 5], chateau: 4 },
    vagues: { base: 6, max: 13, apres: [45, 65] },
    charrettes: { max: 1, apres: [30, 50] },
    libre: true,
    couvert: true,
    gardes: [[-1, -46], [0, 72], [-34, 8], [-36, 20]].flatMap(([x, y]): [number, number][] => [[x, y], [x + 1.9, y + 2.3], [x - 2.2, y + 3.1], [x + 0.6, y - 2.8]]),
    embuscade: [[44, 38], [40, 44], [50, 34], [38, 36], [46, 46], [34, 42], [52, 40], [42, 50]],
    camp: [186, 14],
    departs: [[164, 5], [164, 23]],
    rampes: [[37, 14, PI], [-47.8, 34.1, PI + rad(32)], [-47.8, -6.1, PI - rad(32)]],
    sorties: [72, -72],
    arbres: [],
    forets: [[96, -18], [104, 84], [62, -90], [20, -122], [30, 128]],
    boue: [[-10, 40]],
    murs: [],
    trou: [66, 54],
    bulldozer: [160, 50],
    bulldozer2: [160, -26],
    cavaliers: [-44, 14],
    etal: [4, 18, 8, 0, 17, 14],
    deja: { 15: 1, 8: 1, 16: 1 },
    cle: 4,
    etapes: ['tour', 'trou', 'debris', 'tour', 'charrettes', 'tour', 'cavaliers', 'tour', 'tour', 'chateau'],
  },
  {
    nom: 'Essai : jouer à deux',
    but: 'Trois idées à essayer : la chaîne à gauche, l’aspiration à droite, la lame bouclier au milieu.',
    dur: 1,
    limite: 175,
    chateau: { tours: [60, -60], echelle: 0.8 },
    tours: [[30, -58], [-22, -58], [12, 20]],
    archers: [],
    garnison: { bois: [6, 4], chateau: 2 },
    gardes: [],
    camp: [136, 14],
    departs: [[116, 5], [116, 23]],
    rampes: [[39, 20, PI], [-44, 14, PI]],
    sorties: [90, -90],
    arbres: [],
    forets: [],
    boue: [],
    murs: [],
    trou: [60, 40],
    bulldozer: [100, -4],
    chemins: [[[132, 14], [84, 14], [39, 20]], [[110, 10], [80, -58], [-60, -58]], [[-5, 16], [-44, 14]], [[110, 20], [98, 84], [25, 112], [-48, 84], [25, 57], [98, 84]]],
    etal: [0, 17],
    deja: { 15: 1 },
    essai: {
      mecaniques: ['chaine', 'aspiration', 'lame'],
      robots: [
        { i: 1, role: 'chaine', ou: [[86, -52]] },
        { i: 2, role: 'mener', ou: [[98, 85], [82, 104], [55, 112], [25, 114], [-5, 112], [-32, 104], [-48, 85], [-32, 66], [-5, 58], [25, 56], [55, 58], [82, 66]] },
        { i: 7, role: 'lame', ou: [[84, 6], [34, 8]] },
      ],
      panneaux: [
        { x: 74, y: -72, dit: ['1. LA CHAÎNE', 'X près de la voiture bleue : la chaîne vous relie', 'Passez chacun d’un côté de la tour pour la scier'] },
        { x: 110, y: 66, dit: ['2. L’ASPIRATION', 'Colle-toi derrière la voiture qui tourne', 'La nitro se remplit : Maj pour la doubler'] },
        { x: 92, y: -14, dit: ['3. LA LAME BOUCLIER', 'Le bulldozer lève sa lame contre les flèches', 'Avance caché derrière lui'] },
      ],
    },
    etapes: ['tour', 'trou', 'tour', 'tour', 'chateau'],
  },
  ARENE,
];
/** Ceux d'après : on les voit, on ne peut pas encore y jouer. */
export const EN_CHANTIER = ['La grue arrive', 'La corne de brume', 'Feu et glace', 'La voiture piégée', 'L’escorte', 'Le roi'];
