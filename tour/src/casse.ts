// La règle de casse, la même partout au château : la matière dit combien c'est solide, la couleur dit combien c'est
// abîmé (jaune, orange, rouge, puis ça casse, avec des fissures). On creuse par petits blocs de 50 cm, du dehors vers le
// dedans : un choc n'abîme que ce qu'il touche, et la tour ne tombe que quand il ne reste presque plus rien pour la porter.
import { type City, type Fragile, Mat, type Solide, State } from './moteur/world.ts';

/** Un choc casse net les blocs pris de plein fouet (`NET` ; `front`), et use leurs voisins de 3 points : une couleur pour le bois, une demie pour la pierre. Le pare-chocs en ajoute ; trop lent, rien. */
export const COUP = 3;
export const NET = 99;
/** Sous cette vitesse (m/s), un choc n'abîme rien. */
export const TROP_LENT = 9;
/** Ce que chaque matière encaisse : le bois 3 coups, la pierre grise 6 (3, celle des petits châteaux) ; la pierre cerclée de métal, seulement la bombe, et la porte, le bélier. */
export const SOLIDE: Record<Solide, number> = { bois: 3 * COUP, muret: 3 * COUP, pierre: 6 * COUP, metal: 3 * COUP, porte: 4 * COUP };
/** Un morceau cassé pour de bon. */
export const CASSE = 255;
export const part = (f: Fragile, s: number): number => Math.min(1, f.niveaux[s] / SOLIDE[f.matieres[s]]);
/** Ce qu'abîme chaque genre de coup (parc.ts Coup) : 1 une voiture qui explose, 2 des débris qui tombent, 3 le bélier, 7 la voiture piégée. */
export function force(genre: number, m: Solide, belier = 0): number {
  if (genre === 7) return m === 'porte' ? 0 : 99;
  if (genre === 3) return m === 'metal' ? 0 : m === 'porte' ? COUP + belier : 2 * COUP;
  if (m === 'metal' || m === 'porte') return 0;
  return genre === 1 ? COUP : genre === 2 ? (m === 'bois' ? COUP : 1) : 0;
}

const [JAUNE, ORANGE, ROUGE] = [0xffcf1a, 0xf5760f, 0xd81a14];

const alea = (x: number, y: number, z: number) => (Math.imul((x * 73856093) ^ (y * 19349663) ^ (z * 83492791), 2654435761) >>> 0) / 2 ** 32;
/** Un bruit lisse, dont les lignes de niveau font les fissures. */
function bruit(x: number, y: number, z: number): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [a, b, c] = [x - i, y - j, z - k].map((t) => t * t * (3 - 2 * t));
  let n = 0;
  for (let e = 0; e < 8; e++) n += alea(i + (e & 1), j + ((e >> 1) & 1), k + (e >> 2)) * (e & 1 ? a : 1 - a) * ((e >> 1) & 1 ? b : 1 - b) * (e >> 2 ? c : 1 - c);
  return n;
}
/** La couleur du cube `v` abîmé à `p` (0 à 1) : la teinte des dégâts, qui laisse deviner ses pierres, et des fissures de plus en plus larges. */
export function abime(city: City, v: number, p: number): number {
  const base = city.base![v];
  if (p <= 0) return base;
  const [x, y, z] = [0, 1, 2].map((a) => city.position[3 * v + a]);
  if (Math.abs(bruit(x * 1.1 + 40, y * 1.1 + 40, z * 1.1) - 0.5) < 0.012 + 0.055 * p) return 0x140d0a;
  const teinte = p < 0.34 ? JAUNE : p < 0.67 ? ORANGE : ROUGE;
  const clair = (((base >> 16) & 255) * 0.3 + ((base >> 8) & 255) * 0.6 + (base & 255) * 0.1) / 255;
  const f = 0.62 + 0.42 * clair;
  return [16, 8, 0].reduce((n, d) => n | (Math.min(255, Math.round(((teinte >> d) & 255) * f)) << d), 0);
}

/** Un bloc de tour : sa hauteur, sa largeur, et l'épaisseur d'une couche (cubes) ; un bloc de mur est plus gros. */
const [BLOC, COUCHE, MUR] = [2, 2, 6];
interface Decoupe {
  matiere: Solide;
  rang: number;
  coupe: number;
  /** Une tour : son rayon (cubes), et la part d'une rangée à creuser pour qu'elle tombe. */
  tour?: { rayon: number; seuil: number };
  /** De quel côté elle tombe, si rien ne le dit. */
  face?: number;
}
/** Un bâtiment découpé en blocs : en couches et en secteurs de 50 cm pour une tour, en cubes de 1,5 m pour un mur. La grande porte est d'un seul tenant (le bloc 0). */
export function decouper(city: City, i: number, { matiere, rang, coupe, tour, face = 0 }: Decoupe): Fragile {
  const sections: number[][] = [];
  const matieres: Solide[] = [];
  const rangees: number[] = [];
  const pleines: number[] = [];
  const de = new Map<number, number>();
  const numeros = new Map<string, number>();
  const b = city.buildings[i];
  const [x, y] = [(b.x0 + b.w / 2) / 4, (b.y0 + b.d / 2) / 4];
  if (!tour && b.cells.some((v) => v >= 0 && city.material[v] === Mat.Porte)) {
    numeros.set('porte', 0);
    sections.push([]);
    matieres.push('porte');
    rangees.push(0);
  }
  let rayon = 0;
  const haut = tour ? BLOC : MUR;
  for (const v of b.cells) {
    if (v < 0) continue;
    const [dx, dy, z] = [(city.position[3 * v] - x) * 4, (city.position[3 * v + 1] - y) * 4, Math.floor(city.position[3 * v + 2] * 4)];
    const r = Math.hypot(dx, dy);
    rayon = Math.max(rayon, r / 4);
    const rangee = Math.floor(z / haut);
    pleines[rangee] = (pleines[rangee] ?? 0) + 1;
    if (city.material[v] === Mat.Obsidienne) continue;
    const chene = city.material[v] === Mat.Porte;
    let cle: string;
    if (chene && !tour) cle = 'porte';
    else if (tour) {
      const couche = Math.max(0, Math.floor((tour.rayon + 1.5 - r) / COUCHE));
      const n = r < 4 ? 1 : Math.max(4, Math.round((2 * Math.PI * (tour.rayon - COUCHE * couche)) / BLOC));
      cle = `${chene}${couche},${Math.floor(((Math.atan2(dy, dx) - face) / (2 * Math.PI)) * n + 2 * n + 0.5) % n},${rangee}`;
    } else cle = `${Math.floor((dx + 300) / MUR)},${Math.floor((dy + 300) / MUR)},${rangee}`;
    let s = numeros.get(cle);
    if (s === undefined) {
      numeros.set(cle, (s = sections.length));
      sections.push([]);
      matieres.push(chene ? 'porte' : matiere);
      rangees.push(rangee);
    }
    sections[s].push(v);
    de.set(v, s);
  }
  const milieux = new Float32Array(3 * sections.length);
  sections.forEach((l, s) => l.forEach((v) => [0, 1, 2].forEach((a) => (milieux[3 * s + a] += city.position[3 * v + a] / l.length))));
  const niveaux = new Uint8Array(sections.length);
  return { sections, de, niveaux, x, y, dir: [Math.cos(face), Math.sin(face)], coupe, rang, matieres, rayon, creux: tour ? tour.rayon / 4 - 0.85 : 0, tour: !!tour, rangees: Uint8Array.from(rangees), pleines, milieux, seuil: tour?.seuil ?? 1 };
}
/** Un mur que rien ne casse. */
export const eternel = (city: City, i: number): Fragile => ({ ...decouper(city, i, { matiere: 'metal', rang: 0, coupe: 0 }), sections: [], de: new Map(), matieres: [], niveaux: new Uint8Array(0), rangees: new Uint8Array(0) });
/** Le rayon du pilier du milieu (m). */
const PILE = 0.6;
/** Ce bloc est un bout de plancher, entre le pilier et le mur. */
export function plancher(f: Fragile, s: number): boolean {
  const d = Math.hypot(f.milieux[3 * s] - f.x, f.milieux[3 * s + 1] - f.y);
  return d >= PILE && d < f.creux;
}
/** Plus on est nombreux, plus une tour tient. */
const EQUIPE = [1, 1, 1.15, 1.3, 1.45, 1.55, 1.65];
/** Comment une tour casse et s'effondre. Le simulateur (simulateur.ts) les change en direct. */
export interface Reglage {
  /** Les blocs qu'une voiture casse par choc, jusqu'à `largeur` m de son nez ; ceux en plus par 10 km/h au-delà de 70, et avec la roquette. */
  blocs: number;
  largeur: number;
  vitesse: number;
  roquette: number;
  /** Les coups de plein fouet qu'un bloc encaisse, les couleurs que prennent ceux d'autour, et les points qu'ôtent des débris (9 : cassé). */
  coups: number;
  autour: number;
  debris: number;
  /** Un bloc sans rien dessous tient encore à moins de `vide` m d'un appui, puis il tombe. */
  vide: number;
  /** Quand il manque cette part (%) du tour à une hauteur, ce qui est au-dessus tombe, `attente` s après. Dessous, rien ne bouge. */
  trou: number;
  attente: number;
  /** Abattue quand il en reste moins que ça (%). */
  reste: number;
}
export const REGLAGES: Record<'bois' | 'pierre' | 'chateau', Reglage> = {
  // Bois et pierre : les réglages « optimaux » de Thomas (28 décembre 2026, 20 h 43), à ne pas changer sans lui
  // (Partis des réglages de Thomas au simulateur, puis un peu plus rapides à sa demande, 2026-12-28)
  bois: { blocs: 17, largeur: 3.4, vitesse: 1.5, roquette: 8, coups: 1, autour: 1, debris: 3, vide: 0.9, trou: 45, attente: 0.7, reste: 40 },
  pierre: { blocs: 21, largeur: 3.4, vitesse: 1.5, roquette: 8, coups: 1, autour: 1, debris: 1, vide: 0.9, trou: 42, attente: 0.7, reste: 46 },
  // Les tours du château lui-même, à la fin d'un niveau : bien plus faciles à abattre (un niveau peut les durcir, voir Plan.chateau)
  chateau: { blocs: 27, largeur: 3.8, vitesse: 1.5, roquette: 8, coups: 1, autour: 1, debris: 3, vide: 0.9, trou: 30, attente: 0.7, reste: 62 },
};
export const reglageDe = (f?: Fragile): Reglage => REGLAGES[f?.fort ? 'chateau' : f?.matieres[0] === 'bois' ? 'bois' : 'pierre'];
/** Ce qui touche quoi, une fois pour toutes : [voisin, 0 il me porte · 1 à côté · 2 il est au-dessus, distance (m)] pour chaque bloc ; `base` : son appui quand tout est neuf. */
interface Plan {
  voisins: [number, number, number][][];
  sol: Uint8Array;
  base: Float32Array;
  /** Par rangée : ce que pèse le mur. */
  poids: Float32Array;
}
const plans = new WeakMap<Fragile, Plan>();
/** À combien de mètres de vide chaque bloc est de ce qui le porte (infini : rien). */
function appuis(p: Plan, debout: Uint8Array): Float32Array {
  const d = new Float32Array(debout.length).fill(Infinity);
  // (Les distances sont petites : des seaux de 5 cm suffisent à les parcourir dans l'ordre)
  const seaux: number[][] = [[]];
  debout.forEach((oui, s) => oui && p.sol[s] && ((d[s] = 0), seaux[0].push(s)));
  for (let k = 0; k < seaux.length; k++) for (let n = 0; n < (seaux[k]?.length ?? 0); n++) {
    const s = seaux[k][n];
    if (Math.floor(d[s] * 20) !== k) continue;
    for (const [o, quoi, l] of p.voisins[s]) {
      if (!debout[o]) continue;
      const v = d[s] + (quoi === 2 ? 0 : quoi === 1 ? l : 1.5 * l);
      if (v >= d[o] - 1e-4) continue;
      d[o] = v;
      const q = Math.floor(v * 20);
      (seaux[q] ??= []).push(o);
    }
  }
  return d;
}
function planDe(f: Fragile, city: City): Plan {
  let p = plans.get(f);
  if (p) return p;
  const n = f.sections.length;
  const vus = new Map<number, number>();
  p = { voisins: Array.from({ length: n }, () => []), sol: new Uint8Array(n), base: new Float32Array(n), poids: new Float32Array(f.pleines.length) };
  const m = f.milieux;
  for (const [v, s] of f.de) {
    const b = city.buildings[city.building[v]];
    const [c, plan] = [city.cell[v], b.w * b.d];
    if (c < plan) p.sol[s] = 1;
    for (const [pas, haut] of [[1, 0], [-1, 0], [b.w, 0], [-b.w, 0], [plan, 1], [-plan, -1]]) {
      const u = b.cells[c + pas] ?? -1;
      if (u < 0) continue;
      const o = f.de.get(u);
      // (La pierre noire du socle porte tout ce qui la touche)
      if (o === undefined) p.sol[s] = 1;
      else if (o !== s) {
        const quoi = haut === 1 ? 2 : haut === -1 ? 0 : 1;
        const cle = s * n + o;
        const deja = vus.get(cle);
        // (Posé dessus compte avant à côté)
        if (deja === undefined) {
          vus.set(cle, p.voisins[s].length);
          p.voisins[s].push([o, quoi, Math.max(0.25, Math.hypot(m[3 * s] - m[3 * o], m[3 * s + 1] - m[3 * o + 1]))]);
        } else if (quoi === 2) p.voisins[s][deja][1] = 2;
      }
    }
  }
  p.base = appuis(p, new Uint8Array(n).fill(1));
  f.sections.forEach((l, s) => !plancher(f, s) && (p!.poids[f.rangees[s]] += l.length));
  plans.set(f, p);
  return p;
}
/** Les blocs encore debout : ni cassés, ni déjà tombés. */
const deboutDe = (f: Fragile, city: City): Uint8Array => Uint8Array.from(f.niveaux, (v, s) => (v !== CASSE && 2 * f.sections[s].reduce((n, u) => n + (city.state[u] === State.Fixed ? 1 : 0), 0) > f.sections[s].length ? 1 : 0));
/** Ce qu'il manque du mur à la hauteur la plus creusée qui porte encore quelque chose : [part, rangée]. */
function breche(f: Fragile, p: Plan, debout: Uint8Array): [number, number] {
  const la = new Float32Array(p.poids.length);
  debout.forEach((oui, s) => oui && !plancher(f, s) && (la[f.rangees[s]] += f.sections[s].length));
  const plein = [...p.poids].filter((v) => v).sort((x, y) => x - y)[p.poids.length >> 1] ?? 0;
  let [pire, ou, dessus] = [0, -1, 0];
  for (let r = p.poids.length - 1; r >= 0; r--) {
    if (dessus > plein && p.poids[r] > 0.5 * plein && 1 - la[r] / p.poids[r] > pire) [pire, ou] = [1 - la[r] / p.poids[r], r];
    dessus += la[r];
  }
  return [pire, ou];
}
/**
 * Une tour demande un vrai combo d'équipe (Thomas, 29 décembre 2026), en plus de ses réglages : `tient`, il doit manquer
 * tant de fois plus de son tour pour qu'elle tombe ; `choc`, la part de ses `blocs` qu'une voiture seule casse.
 */
export const COMBAT = { bois: { tient: 1.5, choc: 0.6 }, pierre: { tient: 1.65, choc: 0.5 }, chateau: { tient: 1.5, choc: 0.55 } };
export const combatDe = (f?: Fragile) => COMBAT[f?.fort ? 'chateau' : f?.matieres[0] === 'bois' ? 'bois' : 'pierre'];
const seuilDe = (f: Fragile, joueurs: number): number => Math.min(0.85, (reglageDe(f).trou / 100) * combatDe(f).tient * EQUIPE[Math.min(6, joueurs)]);
/** Où en est la hauteur la plus creusée : à 1, ce qui est au-dessus tombe. */
export const sape = (f: Fragile, city: City, joueurs: number): number => breche(f, planDe(f, city), deboutDe(f, city))[0] / seuilDe(f, joueurs);
/** À partir de là (`sape`), une tour ne tient plus qu'à un fil : le prochain choc la finit, et la voiture passe au travers. */
export const MURE = 0.7;
/** Ce choc-là la ferait tomber : `nets`, les blocs qu'il casserait. */
export function cede(f: Fragile, city: City, joueurs: number, nets: number[]): boolean {
  const debout = deboutDe(f, city);
  for (const s of nets) debout[s] = 0;
  return breche(f, planDe(f, city), debout)[0] >= seuilDe(f, joueurs);
}
/** Tout ce qui est encore debout, sauf la pierre noire. */
export const restants = (f: Fragile, city: City): number[] => [...deboutDe(f, city).entries()].filter((q) => q[1]).map((q) => q[0]);
/** Les blocs que plus rien ne porte : ils vont tomber. Ce qui est dessous reste. */
export function tombent(f: Fragile, city: City, joueurs: number): number[] {
  const p = planDe(f, city);
  const debout = deboutDe(f, city);
  const e = EQUIPE[Math.min(6, joueurs)];
  const [part, r] = breche(f, p, debout);
  const haut = part >= seuilDe(f, joueurs) ? r : Infinity;
  const d = appuis(p, debout);
  return [...debout.keys()].filter((s) => debout[s] && (f.rangees[s] > haut || d[s] - p.base[s] > reglageDe(f).vide * e));
}
/**
 * Ce que casse une voiture qui arrive le nez en (x, y, z) : les `n` blocs les plus proches, et tout autour des blocs abîmés.
 * Dans une brèche déjà ouverte, elle atteint les bords : la brèche s'élargit à chaque passage.
 */
export function front(f: Fragile, [x, y, z]: number[], n: number): { nets: number[]; voisins: number[] } {
  const l: [number, number][] = [];
  for (let s = 0; s < f.niveaux.length; s++) {
    if (f.niveaux[s] >= SOLIDE[f.matieres[s]]) continue;
    const d = Math.hypot(f.milieux[3 * s] - x, f.milieux[3 * s + 1] - y, 1.25 * (f.milieux[3 * s + 2] - z));
    if (d < reglageDe(f).largeur) l.push([d, s]);
  }
  l.sort((p, q) => p[0] - q[0]);
  const nets = l.slice(0, n).map((q) => q[1]);
  const bout = (l[Math.min(n, l.length) - 1]?.[0] ?? 0) + 0.7;
  return { nets, voisins: l.slice(n).filter((q) => q[0] < bout).map((q) => q[1]) };
}
/** Ce qu'une voiture peut casser. */
export const TENDRES: ReadonlySet<Solide> = new Set<Solide>(['bois', 'pierre', 'muret']);
/** Le giga boost amélioré ne traverse que les tours en bois. */
export const traversable = (f: Fragile): boolean => !f.tour || (f.matieres[0] === 'bois' && !f.fort);
/** Le giga boost : les blocs du tunnel de `r` m autour d'une voiture en (x, y, z) qui file vers (dx, dy), et ceux du bord. */
export function tunnel(f: Fragile, [x, y, z]: number[], [dx, dy]: number[], r: number): { nets: number[]; voisins: number[] } {
  const [nets, voisins]: number[][] = [[], []];
  for (let s = 0; s < f.niveaux.length; s++) {
    if (!TENDRES.has(f.matieres[s]) || f.niveaux[s] === CASSE) continue;
    const [ox, oy] = [f.milieux[3 * s] - x, f.milieux[3 * s + 1] - y];
    const long = ox * dx + oy * dy;
    if (long < -2.5 || long > 3) continue;
    const d = Math.hypot(oy * dx - ox * dy, f.milieux[3 * s + 2] - z - 0.9);
    if (d < r) nets.push(s);
    else if (d < r + 0.8) voisins.push(s);
  }
  return { nets, voisins };
}
/** Il ne reste qu'une souche, plus basse que ce qu'un saut peut toucher : sans ça, la tour ne finirait jamais. */
export function souche(f: Fragile): boolean {
  let [bas, haut, debout] = [Infinity, 0, 0];
  f.rangees.forEach((r, s) => {
    [bas, haut] = [Math.min(bas, r), Math.max(haut, r)];
    if (f.niveaux[s] !== CASSE) debout = Math.max(debout, r);
  });
  return debout <= bas + 0.3 * (haut - bas);
}
/** Elle tombera du côté où on l'a creusée. */
export function verser(city: City, f: Fragile): void {
  let [dx, dy] = [0, 0];
  f.niveaux.forEach((n, s) => {
    if (n !== CASSE) return;
    for (const v of f.sections[s]) {
      dx += city.position[3 * v] - f.x;
      dy += city.position[3 * v + 1] - f.y;
    }
  });
  const l = Math.hypot(dx, dy);
  if (l > 1) f.dir = [dx / l, dy / l];
}

/** Les autres niveaux : le point faible est déjà jaune et fissuré, sans dessin. */
export function peindreJaune(city: City): void {
  for (const b of city.buildings)
    for (const v of b.cells) {
      if (v < 0 || city.material[v] !== Mat.Jaune || city.state[v] !== State.Fixed) continue;
      const [x, y, z] = [0, 1, 2].map((a) => city.position[3 * v + a]);
      city.color[v] = Math.abs(bruit(x * 1.1 + 40, y * 1.1 + 40, z * 1.1) - 0.5) < 0.03 ? 0x140d0a : JAUNE;
    }
}
