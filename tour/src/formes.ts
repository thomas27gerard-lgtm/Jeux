// Les formes de rampes : la droite de toujours, et celles de « L'arène », toutes différentes.

/** droite : un plan incliné ; courbe : de plus en plus raide ; palier : elle monte en deux fois ; double : deux voies, une basse à droite, une haute à gauche. */
export type Forme = 'droite' | 'courbe' | 'palier' | 'double';
/** La hauteur du dessus (0 à 1 de celle du bout), à `s` (0 à 1) de sa longueur et `w` (-0,5 à 0,5) de sa largeur. */
export function monteeEn(forme: Forme, s: number, w: number): number {
  s = Math.max(0, Math.min(1, s));
  if (forme === 'courbe') return s ** 1.7;
  if (forme === 'palier') return s < 0.4 ? 1.25 * s : s < 0.6 ? 0.5 : 0.5 + 1.25 * (s - 0.6);
  if (forme === 'double') return w < 0 ? 0.5 * s : s;
  return s;
}
export interface Modele {
  nom: string;
  dit: string;
  forme: Forme;
  taille: { long: number; large: number; haut: number };
  couleur: number;
  /** Elle se tord ; elle pousse la voiture qui monte dessus. */
  vrille?: boolean;
  boost?: boolean;
  /** Du bout de la rampe au milieu de sa tour (m) : elle y envoie une voiture lancée. */
  vol: number;
}
/** Les dix rampes de l'arène, deux par tour. */
export const MODELES: Modele[] = [
  { nom: 'LA LONGUE', dit: 'Basse : tape le pied de la tour', forme: 'droite', taille: { long: 22, large: 6, haut: 4 }, couleur: 0xff7a1a, vol: 15 },
  { nom: 'LA RAIDE', dit: 'Courte : elle envoie tout en haut', forme: 'droite', taille: { long: 8, large: 5, haut: 4.4 }, couleur: 0xe0281c, vol: 20 },
  { nom: 'LA COURBE', dit: 'De plus en plus raide', forme: 'courbe', taille: { long: 14, large: 6, haut: 4.4 }, couleur: 0x2f9be0, vol: 20 },
  { nom: 'LA DOUBLE', dit: 'Voie haute à gauche, basse à droite', forme: 'double', taille: { long: 14, large: 10, haut: 5.6 }, couleur: 0x3fb84f, vol: 18 },
  { nom: 'LA GÉANTE', dit: 'Huit mètres de haut', forme: 'droite', taille: { long: 26, large: 8, haut: 8 }, couleur: 0xe0b41c, vol: 18 },
  { nom: 'LA FUSÉE', dit: 'Courbe, et elle te pousse', forme: 'courbe', taille: { long: 16, large: 6, haut: 4 }, couleur: 0x18c8d8, boost: true, vol: 26 },
  { nom: 'LA TURBO', dit: 'Elle te pousse tout droit', forme: 'droite', taille: { long: 14, large: 6, haut: 4 }, couleur: 0x18c8d8, boost: true, vol: 25 },
  { nom: 'LA LARGE', dit: 'On y monte à trois de front', forme: 'droite', taille: { long: 12, large: 13, haut: 3.6 }, couleur: 0xf06ab0, vol: 17 },
  { nom: 'LA VRILLÉE', dit: 'Elle te couche sur le côté', forme: 'droite', taille: { long: 11, large: 5, haut: 4.2 }, couleur: 0x8a3ff0, vrille: true, vol: 17 },
  { nom: 'LES DEUX MARCHES', dit: 'Elle monte en deux fois', forme: 'palier', taille: { long: 16, large: 6, haut: 5 }, couleur: 0xb07a40, vol: 18 },
];
