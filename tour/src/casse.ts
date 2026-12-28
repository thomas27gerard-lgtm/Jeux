// La règle de casse, la même partout au château : la matière dit combien c'est solide, la couleur dit combien c'est
// abîmé (jaune, orange, rouge, puis ça casse, avec des fissures), et une grande croix blanche marque le point faible.
import { type City, type Fragile, Mat, type Solide, State } from './moteur/world.ts';

/** Un coup normal vaut 3 points ; trop lent, 0 ; lancé par le booster ou un saut, le double. Le pare-chocs en ajoute. */
export const COUP = 3;
/** Sous cette vitesse (m/s), un choc n'abîme rien. */
export const TROP_LENT = 9;
/** Ce que chaque matière encaisse : le bois 3 coups, la pierre grise 6 (2, celle des petits châteaux : un bon saut) ; la pierre cerclée de métal, seulement la bombe, et la porte, le bélier. */
export const SOLIDE: Record<Solide, number> = { bois: 3 * COUP, muret: 2 * COUP, pierre: 6 * COUP, metal: 3 * COUP, porte: 4 * COUP };
/** Un morceau cassé pour de bon. */
export const CASSE = 255;
export const part = (f: Fragile, s: number): number => Math.min(1, f.niveaux[s] / SOLIDE[f.matieres[s]]);
/** Combien de coups normaux il tient encore. */
export const encore = (f: Fragile, s: number): number => Math.max(0, Math.ceil((SOLIDE[f.matieres[s]] - f.niveaux[s]) / COUP));
/** Ce qu'abîme chaque genre de coup (parc.ts Coup) : 1 une voiture qui explose, 2 des débris qui tombent, 3 le bélier, 7 la voiture piégée. */
export function force(genre: number, m: Solide, belier = 0): number {
  if (genre === 7) return m === 'porte' ? 0 : 99;
  if (genre === 3) return m === 'metal' ? 0 : m === 'porte' ? COUP + belier : 2 * COUP;
  if (m === 'metal' || m === 'porte') return 0;
  return genre === 1 ? COUP : genre === 2 ? (m === 'bois' ? COUP : 1) : 0;
}

const [JAUNE, ORANGE, ROUGE] = [0xffcf1a, 0xf5760f, 0xd81a14];
/** La croix, et le panneau sombre où elle est peinte. */
export const [BLANC, PANNEAU] = [0xffffff, 0x33363d];
/** Ce que la croix peint à (u, w) cubes de son milieu, `demi` étant la moitié de sa hauteur. */
export const surCroix = (u: number, w: number, demi: number): boolean => Math.max(Math.abs(u), Math.abs(w)) <= demi && Math.abs(Math.abs(u) - Math.abs(w)) < 1.35;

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
  // (La croix reste blanche : c'est son panneau qui change de couleur)
  const [x, y, z] = [0, 1, 2].map((a) => city.position[3 * v + a]);
  if (Math.abs(bruit(x * 1.1 + 40, y * 1.1 + 40, z * 1.1) - 0.5) < 0.012 + 0.055 * p) return 0x140d0a;
  if (base === BLANC) return base;
  const teinte = p < 0.34 ? JAUNE : p < 0.67 ? ORANGE : ROUGE;
  const clair = (((base >> 16) & 255) * 0.3 + ((base >> 8) & 255) * 0.6 + (base & 255) * 0.1) / 255;
  const f = 0.62 + 0.42 * clair;
  return [16, 8, 0].reduce((n, d) => n | (Math.min(255, Math.round(((teinte >> d) & 255) * f)) << d), 0);
}

/** Où est la croix d'une tour en pierre : de quel côté (rad), à quelle distance de l'axe et à quelle hauteur est son milieu, sa demi-taille (cubes). */
export interface Croix {
  face: number;
  z: number;
  demi: number;
  rayon: number;
}
/** Un bâtiment en pierre, découpé en morceaux de 3 m ; le premier est sa croix, ou sa grande porte. */
export function decouperPierre(city: City, i: number, matiere: Solide, rang: number, coupe: number, croix?: Croix): Fragile {
  const sections: number[][] = [[]];
  const matieres: Solide[] = [croix ? matiere : 'porte'];
  const de = new Map<number, number>();
  const numeros = new Map<string, number>();
  const b = city.buildings[i];
  const [x, y] = [(b.x0 + b.w / 2) / 4, (b.y0 + b.d / 2) / 4];
  let rayon = 0;
  for (const v of b.cells) {
    if (v < 0) continue;
    const [dx, dy, z] = [(city.position[3 * v] - x) * 4, (city.position[3 * v + 1] - y) * 4, Math.floor(city.position[3 * v + 2] * 4)];
    const r = Math.hypot(dx, dy);
    rayon = Math.max(rayon, r / 4);
    if (city.material[v] === Mat.Obsidienne) continue;
    const chene = city.material[v] === Mat.Porte;
    let s = 0;
    if (croix || !chene) {
      const u = croix ? Math.atan2(Math.sin(Math.atan2(dy, dx) - croix.face), Math.cos(Math.atan2(dy, dx) - croix.face)) * r : 99;
      const w = croix ? z - croix.z : 99;
      if (croix && r > croix.rayon - 3.5 && r < croix.rayon + 6 && Math.abs(u) <= croix.demi + 0.5 && Math.abs(w) <= croix.demi) {
        // (Peinte à même la pierre, et même sur les cercles de métal)
        city.color[v] = surCroix(u, w, croix.demi) ? BLANC : PANNEAU;
        city.material[v] = Mat.Plaster;
      } else {
        const cle = `${chene}${Math.floor((dx + 6) / 12)},${Math.floor((dy + 6) / 12)},${Math.floor((z - 2) / 12)}`;
        s = numeros.get(cle) ?? 0;
        if (!s) {
          numeros.set(cle, (s = sections.length));
          sections.push([]);
          matieres.push(chene ? 'porte' : matiere);
        }
      }
    }
    sections[s].push(v);
    de.set(v, s);
  }
  const dir: [number, number] = croix ? [Math.cos(croix.face), Math.sin(croix.face)] : [1, 0];
  return { sections, de, niveaux: new Uint8Array(sections.length), x, y, dir, coupe, rang, matieres, rayon, croix: !!croix };
}

/** Les autres niveaux : le point faible y porte les mêmes croix blanches, sur des planches. */
export function peindreCroix(city: City): void {
  for (const b of city.buildings) {
    const jaune = (c: number) => c >= 0 && c < b.cells.length && b.cells[c] >= 0 && city.material[b.cells[c]] === Mat.Jaune;
    const etage = b.w * b.d;
    b.cells.forEach((v, c) => {
      // (Certaines sont déjà peintes par leur plan)
      if (!jaune(c) || city.state[v] !== State.Fixed || city.color[v] === BLANC || city.color[v] === PANNEAU) return;
      let [bas, haut] = [0, 0];
      while (jaune(c - (bas + 1) * etage)) bas++;
      while (jaune(c + (haut + 1) * etage)) haut++;
      const h = bas + haut + 1;
      const [x, y] = [c % b.w, Math.floor((c % etage) / b.w)];
      const u = city.exposed[v] & 3 ? y + b.y0 : x + b.x0;
      const P = Math.max(h, 6);
      // (Trop bas pour une croix : des rayures, qui se voient sur un mur clair)
      const blanc = h < 5 ? (((u + bas) % 4) + 4) % 4 < 2 : surCroix(((u % P) + P) % P - (P - 1) / 2, bas - (h - 1) / 2, P);
      city.color[v] = blanc ? BLANC : PANNEAU;
    });
  }
}
