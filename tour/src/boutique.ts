// La boutique du château : l'or des cubes poussés dans le trou paie des rampes et des améliorations. L'hôte encaisse,
// tous appliquent. L'or qui reste se déduit de ce qui a été acheté : rien d'autre à synchroniser.
import { AMELIORATIONS, type Parc } from './parc.ts';

export interface Article {
  nom: string;
  signe: string;
  dit: string;
  /** Le prix de chaque niveau ; null : autant qu'on veut, au premier prix. */
  prix: number[];
  sansFin?: boolean;
  cle?: keyof typeof AMELIORATIONS;
}
export const ARTICLES: Article[] = [
  { nom: 'Booster', signe: '🚀', dit: 'Maj : une fusée au dos de toutes les voitures', prix: [250], cle: 'booster' },
  { nom: 'Propulseurs d’air', signe: '💨', dit: 'En plein saut, les flèches donnent de petites poussées', prix: [350], cle: 'air' },
  { nom: 'Rampe en plus', signe: '📐', dit: 'Livrée au camp, à installer à la grue', prix: [400, 700] },
  { nom: 'Réparer les rampes', signe: '🔧', dit: 'Toutes les rampes sont remises à neuf', prix: [250], sansFin: true },
  { nom: 'Blindage', signe: '🛡️', dit: 'Les voitures encaissent mieux les flèches', prix: [400, 800, 1300], cle: 'blindage' },
  { nom: 'Pare-chocs lourds', signe: '💥', dit: 'Chaque choc fait un plus gros trou', prix: [500, 900, 1400], cle: 'chocs' },
  { nom: 'Moteur de bulldozer', signe: '🚜', dit: 'Les bulldozers vont plus vite', prix: [300, 600], cle: 'bull' },
  { nom: 'Bélier renforcé', signe: '🪵', dit: 'La voiture-bélier résiste mieux et frappe plus large', prix: [500, 1000], cle: 'belier' },
  { nom: 'Remorque-rampe', signe: '🛞', dit: 'F : l’accrocher à ta voiture ; un ami saute dessus par derrière', prix: [350, 700] },
];
/** L'article des remorques. */
export const REMORQUES = 8;
export const achats = ARTICLES.map(() => 0);

export const prix = (k: number): number | null => ARTICLES[k].prix[ARTICLES[k].sansFin ? 0 : achats[k]] ?? null;
export const depense = (): number => ARTICLES.reduce((a, { prix: p, sansFin }, k) => a + (sansFin ? p[0] * achats[k] : p.slice(0, achats[k]).reduce((x, y) => x + y, 0)), 0);

/** Une nouvelle partie : au château, tout s'achète ; ailleurs, le booster est donné. */
export function remettre(siege: boolean, parc: Parc, deja: number[] = []): void {
  Object.assign(AMELIORATIONS, { booster: siege ? 0 : 1, air: 0, blindage: 0, chocs: 0, bull: 0, belier: 0 });
  achats.fill(0);
  deja.forEach((n, k) => {
    for (let j = 0; j < n; j++) acheter(k, parc, false);
  });
}
/** Chez tous : l'article `k` est acheté. */
export function acheter(k: number, parc: Parc, neuf = true): void {
  const n = achats[k]++;
  const { cle } = ARTICLES[k];
  if (cle) AMELIORATIONS[cle] = achats[k];
  if (k === REMORQUES) parc.livrerRemorque(n);
  if (!neuf) return;
  if (k === 0) for (const c of parc.voitures) c.roquette = 3;
  if (k === 2) parc.livrer(n);
  if (k === 3) for (const r of parc.rampes) r.blocs = 0xffffffff;
}
