// L'arbre de compétences du château : chaque cube poussé dans le trou est un point. Les paliers s'ouvrent avec les phases
// de l'assaut, et certaines cases demandent celle d'avant. L'hôte encaisse, tous appliquent ; les points qui restent se
// déduisent de ce qui a été acheté : rien d'autre à synchroniser.
import { CHATEAU } from './jeu.ts';
import { AMELIORATIONS, type Parc } from './parc.ts';

export interface Article {
  nom: string;
  signe: string;
  dit: string;
  /** Le prix de chaque niveau ; `sansFin` : autant qu'on veut, au premier prix. */
  prix: number[];
  sansFin?: boolean;
  cle?: keyof typeof AMELIORATIONS;
  /** La phase qui l'ouvre, et la case qu'il faut avoir avant. */
  palier: number;
  apres?: number;
  /** Une petite scène en boucle (public/apercus/<film>.webm), montrée quand la souris passe dessus. */
  /** Ce qu'apporte chaque case, l'une après l'autre (sinon, `dit`). */
  cases?: string[];
  apercu?: { film: string; dit: string };
}
/** Combien de débris (cubes) dans le trou paient la petite rampe mobile, qui ouvre la suite. */
export const DEBRIS = 2000;
export const ARTICLES: Article[] = [
  CHATEAU
    ? { nom: 'Petite nitro', signe: '🔥', dit: 'Maj : un petit coup d’accélérateur, qui se recharge tout seul', prix: [600, 1500], cle: 'booster', palier: 1 }
    : { nom: 'Booster', signe: '🚀', dit: 'Maj : une fusée au dos de toutes les voitures', prix: [250], cle: 'booster', palier: 2 },
  { nom: 'Propulseurs d’air', signe: '💨', dit: 'En plein saut, les flèches poussent', prix: [350], cle: 'air', palier: 2, apres: 0 },
  { nom: 'Rampe en plus', signe: '📐', dit: 'Livrée au camp, à installer à la grue', prix: [400, 700], palier: 2 },
  { nom: 'Réparer les rampes', signe: '🔧', dit: 'Toutes remises à neuf', prix: [250], sansFin: true, palier: 2 },
  { nom: 'Blindage', signe: '🛡️', dit: 'Les voitures encaissent mieux les flèches', prix: CHATEAU ? [1500, 3000] : [300, 700, 1200], cle: 'blindage', palier: 1 },
  { nom: 'Pare-chocs lourds', signe: '💥', dit: 'Chaque choc abîme un tiers de plus', prix: [500, 900, 1400], cle: 'chocs', palier: 2 },
  { nom: 'Moteur de bulldozer', signe: '🚜', dit: 'Les bulldozers vont plus vite', prix: [300, 600], cle: 'bull', palier: 1, apres: 9 },
  { nom: 'Bélier renforcé', signe: '🪵', dit: 'Il résiste mieux et frappe plus fort', prix: [500, 1000], cle: 'belier', palier: 4 },
  { nom: CHATEAU ? 'Petite rampe mobile' : 'Remorque-rampe', signe: '🛞', dit: CHATEAU ? 'F : l’accrocher à ta voiture ou la lâcher là où il faut sauter. P : la rappeler au camp' : 'F : l’accrocher ; un ami saute dessus', prix: CHATEAU ? [DEBRIS, 500] : [150, 500], palier: 1, apercu: { film: 'rampe', dit: 'Elle se joue à deux : une voiture tire la rampe vers la cible, une autre arrive derrière à fond, monte dessus et saute. Seul, lâche-la (F) à quatre voitures du mur, recule, et fonce.' } },
  { nom: 'Chasse-neige', signe: '🧹', dit: 'X : une lame devant ta voiture', prix: [150, 450, 900], cle: 'lame', palier: 1 },
  { nom: 'Voiture piégée', signe: '🧨', dit: 'X : l’un fonce, son passager fait tout sauter', prix: [200], cle: 'bombe', palier: 3 },
  { nom: 'Grosse charge', signe: '☢️', dit: 'La voiture piégée explose plus loin', prix: [500, 1000], cle: 'charge', palier: 3, apres: 10 },
  { nom: 'Leurre', signe: '🎯', dit: 'X : ta voiture attire toutes les flèches', prix: [150], cle: 'leurre', palier: 4 },
  { nom: 'Moteur du bélier', signe: '⚙️', dit: 'Il avance plus vite', prix: [350, 700], cle: 'allure', palier: 4, apres: 7 },
  { nom: 'Rampe améliorée', signe: '📐', dit: 'La grande rampe, plus haute et plus longue, posée face à la deuxième tour', prix: [400], palier: 1 },
  { nom: 'Bulldozer', signe: '🚜', dit: 'Gratuit ! Un avion le largue au camp : il pousse les débris dans le trou', prix: [0], palier: 1 },
  { nom: 'Gros bulldozer', signe: '🚧', dit: 'Un deuxième bulldozer, bien plus large : il ramasse tout sur son passage', prix: [2500], palier: 1 },
  { nom: 'Synergie', signe: '⚡', dit: 'L’arc électrique relie 3 voitures, puis 4 : plus vite, et des combos plus forts', prix: [700, 1400], cle: 'synergie', palier: 1 },
  { nom: 'Plaques latérales', signe: '🧱', dit: 'La lame du petit bulldozer s’élargit, avec deux grandes joues : il ne perd plus de cubes', prix: [2000], cle: 'plaques', palier: 1 },
  { nom: 'Giga boost', signe: '🚀', dit: 'Le pouvoir de la barre, en mieux', cases: ['Plus fort : un tunnel bien plus large dans la tour', 'Plus long : il pousse 2,4 s au lieu de 1,4', 'Visée : garde la touche, tourne, lâche pour partir', 'En l’air : il part aussi en plein saut'], prix: [800, 1300, 2000, 2800], cle: 'giga', palier: 1 },
  { nom: 'Bouclier', signe: '🛡️', dit: 'Le pouvoir de la barre, en mieux', cases: ['Plus long : 10 s au lieu de 6', 'Plus solide : il encaisse presque trois fois plus', 'Il couvre aussi 1 allié proche', 'Il couvre 2 alliés proches', 'Il couvre 3 alliés proches'], prix: [600, 1000, 1500, 2100, 2800], cle: 'bouclier', palier: 1 },
  { nom: 'Zone de gel', signe: '❄️', dit: 'Le pouvoir de la barre, en mieux', cases: ['Plus long : 4,5 s au lieu de 3', 'Plus grand : 15 m autour de toi au lieu de 10', 'Dégâts : à la fin, la glace éclate avec ce qu’elle tient'], prix: [800, 1500, 2600], cle: 'gel', palier: 1 },
];
/** Ce que vend « Le jeu du château » : le bulldozer d'abord, puis la petite rampe et la rampe améliorée. */
export const PETIT_MAGASIN = [15, 8, 0, 17, 14];
export const BULLDOZER = 15;
export const GRANDE_RAMPE = 14;
export const GROS_BULLDOZER = 16;
/** Les améliorations des trois pouvoirs, en vente partout où il y a un magasin. */
export const MIEUX = [19, 20, 21];
/** Ce qu'apporte la case `n` de l'article `k`. */
export const ditDe = (k: number, n = achats[k]): string => ARTICLES[k].cases?.[Math.min(n, ARTICLES[k].prix.length - 1)] ?? ARTICLES[k].dit;
const vendu = (k: number) => (CHATEAU ? ARBRE.etal.includes(k) : k < GRANDE_RAMPE);
/** Les cinq phases de l'assaut. */
export const PHASES = ['Les tourelles', 'Les tours en pierre', 'Les tours du château', 'L’escorte du bélier', 'Le roi'];
/** L'article des remorques ; de quoi s'offrir une première case dès le départ. */
export const REMORQUES = 8;
export const DEPART = CHATEAU ? 0 : 150;
/** La phase en cours (1 à 5) ; et si le magasin est ouvert (« Le jeu du château » le débloque en route). */
export const ARBRE = { phase: 1, magasin: true, etal: PETIT_MAGASIN };
export const achats = ARTICLES.map(() => 0);

export const prix = (k: number): number | null => ARTICLES[k].prix[ARTICLES[k].sansFin ? 0 : achats[k]] ?? null;
/** Ce qui empêche de l'acheter : sa phase, la case d'avant, ou il est au maximum. */
export function bloque(k: number): 'phase' | 'avant' | 'plein' | null {
  const { palier, apres } = ARTICLES[k];
  return !vendu(k) || !ARBRE.magasin || palier > ARBRE.phase ? 'phase' : CHATEAU && k !== BULLDOZER && !achats[BULLDOZER] ? 'avant' : CHATEAU && k === GRANDE_RAMPE && !achats[REMORQUES] ? 'avant' : apres !== undefined && !achats[apres] ? 'avant' : prix(k) === null ? 'plein' : null;
}
/** Les cases qu'on peut viser, dans l'ordre des touches 1 à 9. */
export const ouvertes = (): number[] => rangees().flat().filter((k) => !bloque(k)).slice(0, 9);
/** L'arbre, palier par palier : chaque case suivie de celles qui en dépendent. */
export const rangees = (): number[][] =>
  CHATEAU ? [ARBRE.etal.filter((k) => !MIEUX.includes(k)), ARBRE.etal.filter((k) => MIEUX.includes(k))] : [1, 2, 3, 4].map((p) => ARTICLES.map((_, k) => k).filter((k) => vendu(k) && ARTICLES[k].palier === p && ARTICLES[k].apres === undefined).flatMap((k) => [k, ...ARTICLES.map((_, j) => j).filter((j) => ARTICLES[j].apres === k)]));
export const depense = (): number => ARTICLES.reduce((a, { prix: p, sansFin }, k) => a + (sansFin ? p[0] * achats[k] : p.slice(0, achats[k]).reduce((x, y) => x + y, 0)), 0);

/** Une nouvelle partie : au château, tout s'achète ; ailleurs, le booster est donné. */
export function remettre(siege: boolean, parc: Parc, deja: number[] = []): void {
  for (const c of Object.keys(AMELIORATIONS) as (keyof typeof AMELIORATIONS)[]) AMELIORATIONS[c] = 0;
  AMELIORATIONS.booster = siege ? 0 : 1;
  achats.fill(0);
  parc.elargir(false);
  deja.forEach((n, k) => {
    for (let j = 0; j < n; j++) acheter(k, parc, false);
  });
}
/** Chez tous : l'article `k` est acheté. */
export function acheter(k: number, parc: Parc, neuf = true): void {
  const n = achats[k]++;
  const { cle } = ARTICLES[k];
  if (cle) AMELIORATIONS[cle] = achats[k];
  if (k === REMORQUES) parc.livrerRemorque(n, CHATEAU && neuf && !n);
  if (k === GRANDE_RAMPE) parc.grandir();
  if (cle === 'plaques') parc.elargir(true);
  if (!neuf) return;
  if (k === 0) for (const c of parc.voitures) c.roquette = CHATEAU ? 1.3 : 3;
  if (k === 2) parc.livrer(n);
  if (k === 3) for (const r of [...parc.rampes, ...parc.remorques]) r.blocs = 0xffffffff;
}
