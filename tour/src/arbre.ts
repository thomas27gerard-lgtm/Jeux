// Le magasin du château, en arbre : la voiture au milieu, une branche par famille. On ne voit que ce qu'on a et ce qu'on peut
// prendre ensuite ; juste derrière, un « ? » ; le reste n'apparaît qu'en avançant. (Prix, règles et achats : boutique.ts.)
import { A_BOUCLIER, A_GEL, achats, ARBRE, ARTICLES, avantDe, bloque, BULLDOZER, ditDe, GRANDE_RAMPE, GROS_BULLDOZER, ouvertes, prix, REMORQUES } from './boutique.ts';

interface Branche {
  /** Sa couleur, et où est chacune de ses cases (en cases, depuis la voiture ; y vers le bas). */
  c: string;
  cases: [number, number][];
  /** Le nom court de chaque case ; sinon celui de l'article. */
  noms?: string[];
}
const [BOOST, BLEU, GLACE, AUTO, ENGIN, ARC] = ['#ff9a4d', '#5aa6ff', '#86e6ff', '#ffd45a', '#b9e05a', '#c98bff'];
export const BRANCHES: Record<number, Branche> = {
  19: { c: BOOST, cases: [[1.15, 0], [2.2, 0], [3.25, 0], [4.3, 0]], noms: ['Traverse le bois', 'Boost plus long', 'Boost visé', 'Boost en l’air'] },
  [A_BOUCLIER]: { c: BLEU, cases: [[1.15, -1.1]], noms: ['Bouclier'] },
  20: { c: BLEU, cases: [[2.2, -1.1], [3.25, -1.1], [4.3, -1.1], [4.3, -2.2], [3.25, -2.2]], noms: ['Plus long', 'Plus solide', '1 allié', '2 alliés', '3 alliés'] },
  [A_GEL]: { c: GLACE, cases: [[1.15, 1.1]], noms: ['Zone de gel'] },
  21: { c: GLACE, cases: [[2.2, 1.1], [3.25, 1.1], [4.3, 1.1]], noms: ['Plus long', 'Plus grand', 'Éclats de glace'] },
  17: { c: ARC, cases: [[0, -1.1], [0, -2.2]], noms: ['Synergie à 3', 'Synergie à 4'] },
  0: { c: AUTO, cases: [[-1.15, 0], [-2.2, 0]], noms: ['Nitro', 'Nitro longue'] },
  4: { c: AUTO, cases: [[-1.15, -1.1], [-2.2, -1.1]], noms: ['Blindage', 'Blindage lourd'] },
  [BULLDOZER]: { c: ENGIN, cases: [[0, 1.1]] },
  [REMORQUES]: { c: ENGIN, cases: [[-1.15, 1.35], [-2.2, 1.35]], noms: ['Rampe mobile', '2e rampe mobile'] },
  [GRANDE_RAMPE]: { c: ENGIN, cases: [[-1.7, 2.3]] },
  [GROS_BULLDOZER]: { c: ENGIN, cases: [[-0.4, 2.3]] },
  18: { c: ENGIN, cases: [[0.85, 2.3]] },
};
export type Etat = 'prise' | 'possible' | 'cachee';
export interface Noeud {
  k: number;
  n: number;
  au: [number, number];
  /** D'où vient son trait ; la voiture, au milieu, si rien. */
  de: [number, number];
  etat: Etat;
}
/** La case d'où part l'article `k` : celle qu'il demande, sinon la voiture. */
const racine = (k: number): number | undefined => ARTICLES[k].apres ?? (k === GRANDE_RAMPE ? REMORQUES : undefined);
/** Ce qu'on voit de l'arbre en ce moment. */
export function noeuds(): Noeud[] {
  const l: Noeud[] = [];
  for (const [cle, { cases }] of Object.entries(BRANCHES)) {
    const k = +cle;
    const enVente = ARBRE.etal.includes(k);
    const r = racine(k);
    cases.forEach((au, n) => {
      const de = n ? cases[n - 1] : r !== undefined && achats[r] + +ARBRE.etal.includes(r) ? BRANCHES[r].cases[0] : [0, 0];
      const etat = n < achats[k] ? 'prise' : !enVente ? null : n === achats[k] && avantDe(k) === null ? 'possible' : n === achats[k] + 1 && avantDe(k) === null ? 'cachee' : n === 0 && avantDe(k) === r && r !== undefined && avantDe(r) === null ? 'cachee' : null;
      if (etat) l.push({ k, n, au, de: de as [number, number], etat });
    });
  }
  return l;
}
export const nomDe = (k: number, n: number): string => BRANCHES[k]?.noms?.[n] ?? ARTICLES[k].nom;

/** La place d'une case à l'écran (px), et de quoi loger tout l'arbre. */
const [PX, PY] = [122, 96];
const [GAUCHE, HAUT, LARGE, GRAND] = [2.2 * PX + 66, 2.2 * PY + 34, 6.5 * PX + 132, 4.5 * PY + 90];
const deja = new Set<string>();
/** Dessine l'arbre dans `e`. `dire` : la case survolée (null : aucune). */
export function dessinerArbre(e: HTMLElement, or: number, prendre: (k: number) => void, dire: (b: HTMLElement | null, k: number) => void): void {
  const touches = ouvertes();
  const l = noeuds();
  const x = (v: number) => Math.round(GAUCHE + v * PX);
  const y = (v: number) => Math.round(HAUT + v * PY);
  const traits = l.map(({ k, au, de, etat }) => `<line x1="${x(de[0])}" y1="${y(de[1])}" x2="${x(au[0])}" y2="${y(au[1])}" class="${etat}" style="--c:${BRANCHES[k].c}"/>`).join('');
  const cases = l.map(({ k, n, au, etat }) => {
    const a = ARTICLES[k];
    const neuf = deja.size && !deja.has(`${k}.${n}.${etat}`) ? ' neuf' : '';
    const place = `style="--c:${BRANCHES[k].c};left:${x(au[0])}px;top:${y(au[1])}px"`;
    if (etat === 'cachee') return `<span class="noeud cachee${neuf}" ${place}><i>?</i></span>`;
    if (etat === 'prise') return `<span class="noeud prise${neuf}" data-de="${k}.${n}" ${place}><i>${a.signe}</i><b>${nomDe(k, n)}</b></span>`;
    const p = prix(k)!;
    const t = touches.indexOf(k) + 1;
    return `<button type="button" class="noeud possible ${p <= or && !bloque(k) ? 'peut' : ''}${neuf}" data-k="${k}" data-de="${k}.${n}" ${place}><i>${a.signe}</i>${t ? `<kbd>${t}</kbd>` : ''}<b>${nomDe(k, n)}</b><strong>${p ? p.toLocaleString('fr') : 'gratuit'}</strong></button>`;
  }).join('');
  deja.clear();
  for (const { k, n, etat } of l) deja.add(`${k}.${n}.${etat}`);
  const f = Math.min(1.15, (Math.min(1120, innerWidth * 0.96) - 60) / LARGE, Math.max(0.62, (innerHeight * 0.94 - 238) / GRAND));
  e.innerHTML = `<div class="arbre" style="width:${LARGE * f}px;height:${GRAND * f}px"><div style="width:${LARGE}px;height:${GRAND}px;transform:scale(${f})"><svg width="${LARGE}" height="${GRAND}">${traits}</svg><span class="noeud centre" style="left:${x(0)}px;top:${y(0)}px"><i>🚗</i></span>${cases}</div></div>`;
  for (const b of e.querySelectorAll<HTMLElement>('[data-de]')) {
    const [k, n] = b.dataset.de!.split('.').map(Number);
    b.onpointerenter = () => {
      dire(b, k);
      document.getElementById('detail')!.innerHTML = `<b>${nomDe(k, n)} :</b> ${ditDe(k, n)}`;
    };
    b.onpointerleave = () => dire(null, k);
    if (b.dataset.k) b.onclick = () => (b.blur(), prendre(k));
  }
}
