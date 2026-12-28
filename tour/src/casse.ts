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
/** Seul, une tour tombe un peu plus tôt ; à quatre et plus, un peu plus tard. */
const EQUIPE = [0.7, 0.7, 0.9, 1.1, 1.3, 1.45, 1.6];
/** Le mur, puis le pilier du milieu : la part d'une rangée à casser pour qu'ils ne portent plus rien. */
const PILIER = 0.4;
/** Une brèche tant de fois plus large suffit, même si la voiture n'a jamais atteint le pilier. */
const LARGE = 1.45;
/** Le rayon du pilier du milieu (m). */
const PILE = 0.6;
/** Ce bloc est un bout de plancher, entre le pilier et le mur. */
export function plancher(f: Fragile, s: number): boolean {
  const d = Math.hypot(f.milieux[3 * s] - f.x, f.milieux[3 * s + 1] - f.y);
  return d >= PILE && d < f.creux;
}
/** Le tour d'une tour, coupé en tranches ; et combien de rangées à la suite comptent ensemble (une voiture est haute de trois). */
const [TRANCHES, BANDE] = [28, 3];
/** Pour chaque tour : la case (rangée, tranche ; la dernière, le pilier du milieu) de chaque bloc, le poids des cases, et le dernier compte. */
const plans = new WeakMap<Fragile, { cases: Int32Array; poids: Float32Array; casses: number; l: [number, number][] }>();
/** Ce qui manque à chaque hauteur, sur trois rangées à la suite : [part du mur, part du pilier du milieu] (0 : entier, 1 : plus rien). Une tranche percée à l'une des trois ne porte plus. */
function manque(f: Fragile): [number, number][] {
  const n = TRANCHES + 1;
  let p = plans.get(f);
  if (!p) {
    p = { cases: new Int32Array(f.niveaux.length), poids: new Float32Array(n * f.pleines.length), casses: -1, l: [] };
    for (let s = 0; s < f.niveaux.length; s++) {
      const [x, y] = [f.milieux[3 * s] - f.x, f.milieux[3 * s + 1] - f.y];
      p.cases[s] = -1;
      // (Les planchers ne portent rien)
      if (plancher(f, s)) continue;
      const t = Math.hypot(x, y) < PILE ? TRANCHES : Math.min(TRANCHES - 1, Math.floor(((Math.atan2(y, x) / (2 * Math.PI) + 1) % 1) * TRANCHES));
      p.cases[s] = n * f.rangees[s] + t;
      p.poids[p.cases[s]] += f.sections[s].length;
    }
    plans.set(f, p);
  }
  let casses = 0;
  for (const v of f.niveaux) if (v === CASSE) casses++;
  if (casses === p.casses) return p.l;
  p.casses = casses;
  const perdu = new Float32Array(p.poids.length);
  f.niveaux.forEach((v, s) => v === CASSE && p.cases[s] >= 0 && (perdu[p.cases[s]] += f.sections[s].length));
  // (Les rangées maigres, au-dessus du toit, ne portent rien ; sans pilier, le mur porte tout)
  const pleines = f.pleines.filter((v) => v).sort((x, y) => x - y);
  const gros = 0.6 * (pleines[pleines.length >> 1] ?? 0);
  p.l = f.pleines.map((_, r) => {
    const bande = Array.from({ length: BANDE }, (_, k) => r + k).filter((q) => (f.pleines[q] ?? 0) > gros);
    if (!bande.length) return [0, 0];
    const part = (t: number) => {
      const la = bande.filter((q) => p.poids[n * q + t]);
      return la.length ? Math.max(...la.map((q) => perdu[n * q + t] / p.poids[n * q + t])) : -1;
    };
    const mur = Array.from({ length: TRANCHES }, (_, t) => part(t)).filter((v) => v >= 0);
    const pilier = part(TRANCHES);
    return [mur.reduce((x, y) => x + y, 0) / Math.max(1, mur.length), pilier < 0 ? 1 : pilier];
  });
  return p.l;
}
/** Où en est une tour : 1 et plus, plus rien ne la porte. Il faut avoir percé le mur ET cassé le pilier du milieu, à peu près à la même hauteur (ou ouvert une brèche moitié plus large) ; c'est la rangée la plus creusée qui décide. */
export function sape(f: Fragile, joueurs: number): number {
  const e = EQUIPE[Math.min(6, joueurs)];
  const tient = f.seuil * e;
  return Math.max(0, ...manque(f).map(([m, p]) => (m ? Math.max(0.7 * Math.min(1, m / tient) + 0.3 * Math.min(1, p / (PILIER * e)), Math.min(1, m / (LARGE * tient))) : 0)));
}
/** Le mur est percé, il ne reste que le pilier du milieu ; ou le contraire. */
export function tientEncore(f: Fragile, joueurs: number): 'pilier' | 'mur' | null {
  const e = EQUIPE[Math.min(6, joueurs)];
  const tient = f.seuil * e;
  const [m, p] = manque(f).reduce((x, y) => (y[0] / tient + y[1] > x[0] / tient + x[1] ? y : x), [0, 0]);
  return m >= tient * 0.8 && p < PILIER * e ? 'pilier' : p >= PILIER * e && m < tient && m > 0 ? 'mur' : null;
}
/**
 * Ce qui part en plus, là où la tour tient encore. Le mur est bien entamé : le choc atteint le pilier du milieu, même si la
 * voiture reste au bord. Le pilier a cédé : il élargit la brèche de deux blocs, même si la voiture est passée dedans.
 */
export function reste(f: Fragile, joueurs: number, [x, y, z]: number[]): number[] {
  const e = EQUIPE[Math.min(6, joueurs)];
  const tient = f.seuil * e;
  const l = manque(f);
  const note = ([m, p]: [number, number]) => (m ? 0.7 * Math.min(1, m / tient) + 0.3 * Math.min(1, p / (PILIER * e)) : 0);
  const r = l.reduce((k, v, i) => (note(v) > note(l[k]) ? i : k), 0);
  const [m, p] = l[r] ?? [0, 0];
  const pilier = p < PILIER * e;
  if (pilier ? m < 0.6 * tient : m >= tient) return [];
  const { cases } = plans.get(f)!;
  const n = TRANCHES + 1;
  const la = [...f.niveaux.keys()].filter((s) => cases[s] >= 0 && f.rangees[s] >= r && f.rangees[s] < r + BANDE);
  const debout = la.filter((s) => f.niveaux[s] !== CASSE);
  const loin = (s: number) => Math.hypot(f.milieux[3 * s] - x, f.milieux[3 * s + 1] - y, f.milieux[3 * s + 2] - z);
  if (pilier) return debout.filter((s) => cases[s] % n === TRANCHES).sort((u, v) => loin(u) - loin(v)).slice(0, 1);
  // (Pas dans une tranche déjà percée de part en part : cela n'élargirait rien)
  const percees = new Set(la.filter((s) => !debout.some((o) => cases[o] === cases[s])).map((s) => cases[s] % n));
  return debout.filter((s) => cases[s] % n !== TRANCHES && !percees.has(cases[s] % n)).sort((u, v) => loin(u) - loin(v)).slice(0, 2);
}
/**
 * Ce qu'une voiture touche de plein fouet (`compte` : bloc, combien de cubes) en arrivant en (x, y, z) vers (dx, dy) : `n`
 * blocs qui cassent net, puis tout ce qu'elle touche d'autre et leurs voisins, sur la même face. Jamais ce qui est derrière.
 */
export function front(f: Fragile, compte: Map<number, number>, [x, y, z]: number[], [dx, dy]: number[], n: number): { nets: number[]; voisins: number[] } {
  const la = (s: number) => [f.milieux[3 * s] - x, f.milieux[3 * s + 1] - y, f.milieux[3 * s + 2] - z];
  const profond = (s: number) => la(s)[0] * dx + la(s)[1] * dy;
  const loin = (s: number) => Math.hypot(la(s)[0] * -dy + la(s)[1] * dx, la(s)[2]);
  const vus = [...compte.keys()];
  // (Une fois dedans, les planchers partent d'un coup : ils ne font pas barrage devant le pilier)
  const sols = vus.filter((s) => plancher(f, s));
  const durs = vus.filter((s) => !plancher(f, s));
  if (!durs.length) return { nets: sols, voisins: [] };
  const devant = Math.min(...durs.map(profond));
  const la0 = durs.filter((s) => profond(s) < devant + 0.6).sort((a, b) => loin(a) - loin(b));
  // (Les blocs déjà jaunes ne tiennent plus qu'à un fil : deux de plus partent avec)
  const nets = [...la0.slice(0, n), ...la0.slice(n).filter((s) => f.niveaux[s] >= SOLIDE[f.matieres[s]] - 1).slice(0, 2)];
  const voisins: number[] = [];
  const fond = Math.max(...nets.map(profond)) + 0.4;
  for (let s = 0; s < f.niveaux.length; s++) {
    if (f.niveaux[s] >= SOLIDE[f.matieres[s]] || nets.includes(s) || profond(s) > fond) continue;
    if (compte.has(s) || nets.some((o) => Math.hypot(f.milieux[3 * s] - f.milieux[3 * o], f.milieux[3 * s + 1] - f.milieux[3 * o + 1], f.milieux[3 * s + 2] - f.milieux[3 * o + 2]) < 0.95)) voisins.push(s);
  }
  return { nets: [...nets, ...sols.filter((s) => profond(s) < fond + 1)], voisins: voisins.filter((s) => !sols.includes(s)) };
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
