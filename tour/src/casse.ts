// La règle de casse, la même partout au château : la matière dit combien c'est solide, la couleur dit combien c'est
// abîmé (jaune, orange, rouge, puis ça casse, avec des fissures). Un point faible est déjà jaune ou rouge. On creuse bloc par
// bloc, du dehors vers le dedans : un choc n'abîme que ce qu'il touche.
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

/** Où est le point faible d'une tour en pierre : de quel côté (rad), à quelle distance de l'axe et à quelle hauteur est son milieu, sa demi-taille (cubes). */
export interface Faible {
  face: number;
  z: number;
  demi: number;
  rayon: number;
}
/** Un bloc : sa hauteur et sa largeur, et l'épaisseur d'une couche (cubes). */
const [BLOC, COUCHE] = [6, 4];
interface Decoupe {
  matiere: Solide;
  rang: number;
  coupe: number;
  /** Une tour : son rayon (cubes), et la part d'une rangée à creuser pour qu'elle tombe. */
  tour?: { rayon: number; seuil: number };
  /** Ce qui est déjà abîmé, et de combien de points. */
  faible?: (v: number, x: number, y: number, z: number) => boolean;
  deja?: number;
  /** De quel côté elle tombe, si rien ne le dit. */
  face?: number;
}
/** Un bâtiment découpé en blocs de 1,5 m : en couches et en secteurs pour une tour, en cubes pour un mur. La grande porte est d'un seul tenant (le bloc 0). */
export function decouper(city: City, i: number, { matiere, rang, coupe, tour, faible, deja = COUP, face = 0 }: Decoupe): Fragile {
  const sections: number[][] = [];
  const matieres: Solide[] = [];
  const rangees: number[] = [];
  const pleines: number[] = [];
  const faibles: number[] = [];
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
  for (const v of b.cells) {
    if (v < 0) continue;
    const [dx, dy, z] = [(city.position[3 * v] - x) * 4, (city.position[3 * v + 1] - y) * 4, Math.floor(city.position[3 * v + 2] * 4)];
    const r = Math.hypot(dx, dy);
    rayon = Math.max(rayon, r / 4);
    const rangee = Math.floor(z / BLOC);
    pleines[rangee] = (pleines[rangee] ?? 0) + 1;
    if (city.material[v] === Mat.Obsidienne) continue;
    const mou = !!faible?.(v, dx, dy, z);
    if (mou && city.material[v] === Mat.Porte) city.material[v] = Mat.Plaster;
    const chene = city.material[v] === Mat.Porte;
    let cle: string;
    if (chene && !tour) cle = 'porte';
    else if (tour) {
      const couche = Math.max(0, Math.floor((tour.rayon + 1.5 - r) / COUCHE));
      const n = r < 4 ? 1 : Math.max(4, Math.round((2 * Math.PI * (tour.rayon - COUCHE * couche)) / BLOC));
      cle = `${mou}${chene}${couche},${Math.floor(((Math.atan2(dy, dx) - face) / (2 * Math.PI)) * n + 2 * n + 0.5) % n},${rangee}`;
    } else cle = `${Math.floor((dx + 300) / BLOC)},${Math.floor((dy + 300) / BLOC)},${rangee}`;
    let s = numeros.get(cle);
    if (s === undefined) {
      numeros.set(cle, (s = sections.length));
      sections.push([]);
      matieres.push(chene ? 'porte' : matiere);
      rangees.push(rangee);
      if (mou) faibles.push(s);
    }
    sections[s].push(v);
    de.set(v, s);
  }
  const milieux = new Float32Array(3 * sections.length);
  sections.forEach((l, s) => l.forEach((v) => [0, 1, 2].forEach((a) => (milieux[3 * s + a] += city.position[3 * v + a] / l.length))));
  const niveaux = new Uint8Array(sections.length);
  for (const s of faibles) niveaux[s] = deja;
  return { sections, de, niveaux, x, y, dir: [Math.cos(face), Math.sin(face)], coupe, rang, matieres, rayon, tour: !!tour, faibles, rangees: Uint8Array.from(rangees), pleines, milieux, seuil: tour?.seuil ?? 1 };
}
/** Un mur que rien ne casse. */
export const eternel = (city: City, i: number): Fragile => ({ ...decouper(city, i, { matiere: 'metal', rang: 0, coupe: 0 }), sections: [], de: new Map(), matieres: [], niveaux: new Uint8Array(0), rangees: new Uint8Array(0) });
/** Les points faibles d'un château se voient dès le début : leurs blocs sont peints comme s'ils avaient déjà pris des coups. */
export function peindreFaibles(city: City): void {
  for (const f of city.fragiles!.values()) for (const s of f.faibles) for (const v of f.sections[s]) city.color[v] = abime(city, v, part(f, s));
}
/** (Moins on est nombreux, moins il faut creuser : une voiture par joueur.) */
const EQUIPE = [0.7, 0.7, 0.85, 1, 1.15, 1.3, 1.4];
/** À quel point une tour est creusée (à 1, elle tombe) : sa pire rangée, ou son point faible. */
export function sape(f: Fragile, joueurs: number): number {
  const perdu = f.pleines.map(() => 0);
  let [mou, mous] = [0, 0];
  for (const s of f.faibles) mous += f.sections[s].length;
  f.niveaux.forEach((n, s) => {
    if (n !== CASSE) return;
    const l = f.sections[s].length;
    perdu[f.rangees[s]] += l;
    if (f.faibles.includes(s)) mou += l;
  });
  // (Les rangées maigres, au-dessus du toit, ne portent rien)
  const gros = 0.25 * Math.max(...f.pleines.map((n) => n ?? 0));
  return Math.max(mous ? mou / (0.95 * mous) : 0, ...perdu.map((n, r) => ((f.pleines[r] ?? 0) > gros ? n / f.pleines[r] / (f.seuil * EQUIPE[Math.min(6, joueurs)]) : 0)));
}
/**
 * Ce qu'une voiture touche de plein fouet (`compte` : bloc, combien de cubes) en arrivant en (x, y, z) vers (dx, dy) : `n`
 * blocs qui cassent net, puis leurs voisins sur la même face. Jamais ce qui est derrière.
 */
export function front(f: Fragile, compte: Map<number, number>, [x, y, z]: number[], [dx, dy]: number[], n: number): { nets: number[]; voisins: number[] } {
  const la = (s: number) => [f.milieux[3 * s] - x, f.milieux[3 * s + 1] - y, f.milieux[3 * s + 2] - z];
  const profond = (s: number) => la(s)[0] * dx + la(s)[1] * dy;
  const loin = (s: number) => Math.hypot(la(s)[0] * -dy + la(s)[1] * dx, la(s)[2]);
  const vus = [...compte.keys()];
  const devant = Math.min(...vus.map(profond));
  const nets = vus.filter((s) => profond(s) < devant + 1).sort((a, b) => loin(a) - loin(b)).slice(0, n);
  const voisins: number[] = [];
  const fond = Math.max(...nets.map(profond)) + 1;
  for (let s = 0; s < f.niveaux.length; s++) {
    if (f.niveaux[s] >= SOLIDE[f.matieres[s]] || nets.includes(s) || profond(s) > fond) continue;
    if (nets.some((o) => Math.hypot(f.milieux[3 * s] - f.milieux[3 * o], f.milieux[3 * s + 1] - f.milieux[3 * o + 1], f.milieux[3 * s + 2] - f.milieux[3 * o + 2]) < 2)) voisins.push(s);
  }
  return { nets, voisins };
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
