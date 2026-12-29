// Les engins du chantier : le bulldozer (sa lame monte et descend), la grue mobile (flèche qui tourne, monte et
// s'allonge, crochet), les rampes de saut et le mannequin de crash test (le joueur à pied). Le bulldozer et la grue
// sont les modèles 3D des autres jeux (modeles.ts) ; sans eux, ceux en cubes prennent leur place.
import { type Forme, type Modele, monteeEn } from './formes.ts';
import * as THREE from 'three/webgpu';
import { CHATEAU } from './jeu.ts';
import { uniform } from 'three/tsl';
import { hazardTex, textTex } from './textures.ts';
import { Dummy } from './mannequin.ts';
import { regrouper } from './regrouper.ts';
import { copie, MODELES, Piece, X, Y } from './modeles.ts';
import { type Cells, type Finish, type Look, pack, voxelMesh } from './moteur/car.ts';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const fini = (colour: number, rough = 0.5, metal = 0.2, glow = 0): Finish => ({ colour, rough, metal, glow });
const JAUNE = fini(0xf0b41c, 0.4, 0.2);
const JAUNE_OMBRE = fini(0xb98512, 0.5, 0.2);
const NOIR = fini(0x17181a, 0.7, 0.3);
const ACIER = fini(0x8d9298, 0.35, 0.85);
const VITRE = fini(0x101a22, 0.08, 0.6);
const PHARE = fini(0xfff1cf, 0.3, 0, 1);
const ROUGE = fini(0xd0281c, 0.45, 0.1);
const BLANC = fini(0xf3efe4, 0.5, 0.1);
const ORANGE = fini(0xff7a1a, 0.45, 0.1);
const VIOLET = fini(0x8a3ff0, 0.45, 0.1);

/** Taille d'un cube des engins (m) : le double de celui des voitures. */
const C = 0.125;
const ECHELLE = 2;
const neutre = (): Look => ({ brake: uniform(0.12), reverse: uniform(0), wear: uniform(0) }) as unknown as Look;
type Boite = [number, number, number, number, number, number];
const remplir = (cells: Cells, [x0, y0, z0, x1, y1, z1]: Boite, f: Finish | ((x: number, y: number, z: number) => Finish | null)) => {
  for (let z = z0; z < z1; z++)
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const c = typeof f === 'function' ? f(x, y, z) : f;
        if (c) cells.set(pack(x, y, z), c);
      }
};
function maille(cells: Cells, origine: [number, number, number], look: Look): THREE.Mesh {
  const m = voxelMesh(cells, origine, look);
  m.scale.setScalar(ECHELLE);
  return m;
}
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Ce que tout engin sait faire (la voiture aussi : moteur/car.ts). */
export abstract class Engin {
  readonly object = new THREE.Group();
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector2();
  heading = 0;
  yawRate = 0;
  protected readonly avant = new THREE.Vector3();
  protected capAvant = 0;
  private readonly sub = new THREE.Vector3();
  private subCap = 0;

  place(x: number, y: number, cap: number): void {
    this.position.set(x, y, 0);
    this.avant.copy(this.position);
    this.heading = this.capAvant = cap;
    this.velocity.set(0, 0);
    this.yawRate = 0;
  }
  get forward(): THREE.Vector2 {
    return new THREE.Vector2(Math.cos(this.heading), Math.sin(this.heading));
  }
  get speed(): number {
    return this.velocity.dot(this.forward);
  }
  begin(): void {
    this.avant.copy(this.position);
    this.capAvant = this.heading;
  }
  /** Conduite sur chenilles : `gaz` et `tourne` de -1 à 1, vitesse au plus `max` (m/s). */
  avancer(dt: number, gaz: number, tourne: number, max: number, virage: number): void {
    this.sub.copy(this.position);
    this.subCap = this.heading;
    let v = this.speed;
    const veut = gaz * (gaz < 0 ? max * 0.7 : max);
    v += Math.max(-9 * dt, Math.min(9 * dt, veut - v));
    this.yawRate += (tourne * virage - this.yawRate) * Math.min(1, dt * 6);
    this.heading += this.yawRate * dt;
    this.velocity.copy(this.forward).multiplyScalar(v);
    this.position.x += this.velocity.x * dt;
    this.position.y += this.velocity.y * dt;
  }
  undo(): void {
    this.position.copy(this.sub);
    this.heading = this.subCap;
    this.velocity.multiplyScalar(-0.1);
    this.yawRate = 0;
  }
  draw(alpha: number): void {
    this.object.position.lerpVectors(this.avant, this.position, alpha);
    this.object.rotation.set(0, 0, this.capAvant + angle(this.heading - this.capAvant) * alpha);
  }
}

/** Une boîte d'un engin, dans son repère (m) : son milieu et sa taille. */
interface BoiteBull {
  au: readonly [number, number, number];
  taille: readonly [number, number, number];
}
export interface MesuresBull {
  taille: readonly [number, number, number];
  boites: readonly BoiteBull[];
  leve: number;
  devant: { au: number; long: number; large: number };
  corps: readonly [number, number, number];
  lame: readonly [number, number, number];
  modele: [number, number, number];
  /** L'emprise au sol : arrière, avant, demi-largeur (m). */
  rect: readonly [number, number, number];
}
/** Le grand, de « Démolition à 6 » : une lame rallongée, avec deux joues. */
export const GRAND_BULL: MesuresBull = {
  taille: [7.2, 9.3, 4.4],
  /** Les boîtes : le corps, la lame, ses deux joues (qui montent avec elle). */
  boites: [
    { au: [-0.4, 0, 1.75], taille: [5.4, 5.2, 3.1] },
    { au: [3.05, 0, 1.0], taille: [0.5, 9.3, 2.0] },
    { au: [4.35, 4.55, 0.95], taille: [2.5, 0.25, 1.9] },
    { au: [4.35, -4.55, 0.95], taille: [2.5, 0.25, 1.9] },
  ],
  /** De combien la lame monte (m), et son milieu devant l'engin, longueur et largeur de ce qu'elle touche. */
  leve: 2.2,
  devant: { au: 4.3, long: 3.8, large: 10 },
  /** Ce qui bute contre les murs [milieu devant l'engin, longueur, largeur] ; l'échelle du modèle. */
  corps: [-0.4, 5.4, 5.2],
  lame: [4.2, 2.8, 9.3],
  modele: [2.45, 1.75, 1.75],
  rect: [-3, 5.4, 4.5],
};
/** Celui du « Jeu du château » : petit comme le tout premier, sans les joues. (Les améliorations le feront grandir.) */
const PETIT_BULL: MesuresBull = {
  taille: [5.4, 4.6, 3.3],
  boites: [
    { au: [-0.3, 0, 1.3], taille: [4.2, 3.4, 2.3] },
    { au: [2.35, 0, 0.85], taille: [0.4, 4.6, 1.7] },
    { au: [2.75, 2.2, 0.75], taille: [0.8, 0.2, 1.5] },
    { au: [2.75, -2.2, 0.75], taille: [0.8, 0.2, 1.5] },
  ],
  leve: 1.6,
  devant: { au: 3.1, long: 2.8, large: 5.4 },
  corps: [-0.3, 4.2, 3.4],
  lame: [2.7, 1.2, 4.6],
  modele: [1.6, 1.32, 1.35],
  rect: [-2.4, 3.2, 2.3],
};
/** Le petit avec ses plaques latérales, achetées : la lame dépasse, deux joues gardent les cubes devant. */
export const BULL_PLAQUES: MesuresBull = {
  ...PETIT_BULL,
  taille: [6.2, 6.6, 3.3],
  boites: [
    PETIT_BULL.boites[0],
    { au: [2.35, 0, 0.85], taille: [0.4, 6.6, 1.7] },
    { au: [3.3, 3.2, 0.8], taille: [1.9, 0.22, 1.6] },
    { au: [3.3, -3.2, 0.8], taille: [1.9, 0.22, 1.6] },
  ],
  devant: { au: 3.4, long: 3.2, large: 7.2 },
  lame: [3.2, 2.1, 6.6],
  rect: [-2.4, 4.2, 3.2],
};
/** Le bulldozer : son corps, et sa lame. */
export const BULL = CHATEAU ? PETIT_BULL : GRAND_BULL;

/** L'angle des bras de la lame (rad), en bas et en haut. */
const LAME = [0.08, 0.62];

export class Bulldozer extends Engin {
  private readonly lame = new THREE.Group();
  private readonly ailes = new THREE.Group();
  private readonly piston: Piece | null = null;
  /** La lame : 0 au sol, 1 tout en haut. */
  leve = 0;
  private secoue = 0;
  /** `mesures` : le petit, ou le grand avec sa lame rallongée. */
  mesures: MesuresBull;
  constructor(couleur: number, teinte?: number, mesures: MesuresBull = BULL) {
    super();
    this.mesures = mesures;
    if (MODELES.bulldozer) {
      // Élargi : il a la taille de l'ancien engin en cubes
      const m = copie(MODELES.bulldozer, mesures.modele, teinte);
      this.object.add(m, this.ailes);
      if (mesures === GRAND_BULL) this.rallonges(couleur);
      this.piston = new Piece(m, 'Piston');
      return;
    }
    const look = neutre();
    const peint = fini(couleur, 0.4, 0.2);
    const corps: Cells = new Map();
    // Les chenilles, avec leurs patins ; le châssis ; le capot et sa grille ; la cabine
    for (const y of [0, 21]) remplir(corps, [2, y, 0, 38, y + 7, 9], (x, yy, z) => ((x < 4 || x > 35) && (z < 2 || z > 6) ? null : z === 0 || z === 8 ? (x % 3 ? NOIR : ACIER) : (yy === y || yy === y + 6) && z > 2 && z < 6 && x % 6 < 4 ? ACIER : NOIR));
    remplir(corps, [3, 7, 3, 38, 21, 9], JAUNE_OMBRE);
    remplir(corps, [19, 6, 9, 38, 22, 16], (x, _y, z) => (x === 37 ? (z % 2 ? NOIR : peint) : z === 10 ? NOIR : peint));
    remplir(corps, [3, 5, 9, 19, 23, 11], peint);
    remplir(corps, [5, 6, 11, 18, 22, 21], (x, y, z) => ((x < 6 || x > 16) && (y < 7 || y > 20) ? NOIR : z > 11 ? VITRE : peint));
    remplir(corps, [4, 5, 21, 19, 23, 23], peint);
    remplir(corps, [10, 13, 23, 12, 15, 25], ORANGE);
    for (const y of [8, 18]) remplir(corps, [18, y, 21, 20, y + 2, 23], PHARE);
    remplir(corps, [30, 9, 16, 32, 11, 23], NOIR);
    // Les bras de la lame
    for (const y of [2, 24]) remplir(corps, [20, y, 4, 46, y + 2, 6], peint);
    this.object.add(maille(corps, [20, 14, 0], look));
    // La lame en U, large de 6,6 m, ses dents d'acier et ses rayures
    const lame: Cells = new Map();
    remplir(lame, [0, 0, 0, 3, 53, 15], (x, y, z) => (z < 2 ? ACIER : z > 12 ? (Math.floor((y + z) / 4) % 2 ? NOIR : peint) : x === 2 ? ACIER : peint));
    for (const y of [0, 51]) remplir(lame, [3, y, 0, 18, y + 2, 13], (x, _y, z) => (z < 2 ? ACIER : z > 13 - (x - 3) / 3 ? null : peint));
    this.lame.add(maille(lame, [0, 26.5, 0], look));
    this.lame.position.set(2.95, 0, 0.05);
    this.object.add(this.lame);
  }
  /** Les rallonges de la lame : elle dépasse de chaque côté, avec deux grandes joues pour garder les cubes devant. */
  private rallonges(couleur: number): void {
    const acier = new THREE.MeshStandardMaterial({ color: 0x8d9298, roughness: 0.35, metalness: 0.85 });
    const peint = new THREE.MeshStandardMaterial({ color: couleur, roughness: 0.45, metalness: 0.15 });
    const raye = new THREE.MeshStandardMaterial({ map: hazardTex(2.4, 0.35), roughness: 0.55 });
    const met = (t: number[], m: THREE.Material, x: number, y: number, z: number) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(t[0], t[1], t[2]), m);
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      this.ailes.add(o);
    };
    met([0.14, 9.2, 1.5], peint, 3.12, 0, 0.95);
    met([0.24, 9.3, 0.2], acier, 3.2, 0, 0.12);
    met([0.2, 9.3, 0.16], acier, 3.12, 0, 1.75);
    for (const s of [-1, 1]) {
      met([2.5, 0.12, 1.5], peint, 4.3, s * 4.6, 0.95);
      met([2.6, 0.2, 0.18], acier, 4.35, s * 4.6, 0.12);
      met([2.5, 0.16, 0.26], raye, 4.3, s * 4.6, 1.78);
      met([0.9, 0.14, 0.9], acier, 2.6, s * 3.2, 0.8);
    }
    regrouper(this.ailes);
  }
  /** Les plaques latérales du petit : posées à l'achat, rangées à la partie d'après. */
  plaquer(oui: boolean, couleur: number): void {
    if (this.mesures === GRAND_BULL) return;
    this.mesures = oui ? BULL_PLAQUES : BULL;
    if (oui && !this.ailes.children.length) {
      const peint = new THREE.MeshStandardMaterial({ color: couleur, roughness: 0.45, metalness: 0.15 });
      const acier = new THREE.MeshStandardMaterial({ color: 0x8d9298, roughness: 0.35, metalness: 0.85 });
      const raye = new THREE.MeshStandardMaterial({ map: hazardTex(1.9, 0.3), roughness: 0.55 });
      const met = (t: number[], m: THREE.Material, x: number, y: number, z: number) => {
        const o = new THREE.Mesh(new THREE.BoxGeometry(t[0], t[1], t[2]), m);
        o.position.set(x, y, z);
        o.castShadow = o.receiveShadow = true;
        this.ailes.add(o);
      };
      met([0.12, 6.5, 1.2], peint, 2.42, 0, 0.8);
      met([0.2, 6.6, 0.18], acier, 2.5, 0, 0.11);
      met([0.18, 6.6, 0.14], acier, 2.42, 0, 1.45);
      for (const s of [-1, 1]) {
        met([1.9, 0.12, 1.2], peint, 3.35, s * 3.24, 0.8);
        met([2, 0.18, 0.16], acier, 3.4, s * 3.24, 0.11);
        met([1.9, 0.15, 0.24], raye, 3.35, s * 3.24, 1.48);
      }
      regrouper(this.ailes);
      if (!this.ailes.parent) this.object.add(this.ailes);
    }
    this.ailes.visible = oui;
  }
  /** La lame tremble un peu quand elle pousse. */
  vibrer(t: number, effort: number): void {
    this.secoue = Math.sin(t * 40) * 0.004 * effort;
  }
  override draw(alpha: number): void {
    super.draw(alpha);
    this.ailes.position.z = this.leve * this.mesures.leve + this.secoue * 4;
    this.lame.position.z = 0.05 + this.leve * this.mesures.leve + this.secoue * 4;
    this.piston?.tourner(X, -(LAME[0] + this.leve * (LAME[1] - LAME[0]) + this.secoue));
  }
}

/** La grue mobile : où pivote la flèche, sa portée (m), et la taille du porteur. */
export const GRUE = { taille: [9.4, 4.4, 2.6], portee: [7, 20], tete: 15, haut: 5.6 } as const;

export class Grue extends Engin {
  /** La flèche : son angle par rapport au porteur (rad), sa portée (m), la hauteur du crochet (m). */
  fleche = 0;
  portee = 12;
  crochet = 9;
  /** La rampe accrochée, ou -1. */
  tient = -1;
  private readonly tourelle = new THREE.Group();
  private readonly modele: GrueArticulee | null = null;
  private readonly bras: THREE.Mesh | null = null;
  private readonly cable: THREE.Mesh;
  private readonly bloc: THREE.Mesh;

  constructor() {
    super();
    const noir = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.6 });
    this.cable = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1), noir);
    this.bloc = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.8), new THREE.MeshStandardMaterial({ color: 0xd0281c, roughness: 0.5 }));
    this.bloc.castShadow = this.cable.castShadow = true;
    this.tourelle.add(this.cable, this.bloc);
    this.object.add(this.tourelle);
    if (MODELES.grue) {
      this.modele = new GrueArticulee(copie(MODELES.grue, [1.2, 1.2, 1.2]));
      this.object.add(this.modele.groupe);
      return;
    }
    const look = neutre();
    const porteur: Cells = new Map();
    remplir(porteur, [0, 2, 5, 60, 22, 9], (x, y) => (y === 2 || y === 21 ? (Math.floor(x / 4) % 2 ? NOIR : JAUNE) : JAUNE));
    for (const x of [4, 14, 36, 48]) for (const y of [0, 20]) remplir(porteur, [x, y, 0, x + 8, y + 4, 8], (xx, _y, z) => (Math.hypot(xx - x - 3.5, z - 3.5) > 4.1 ? null : Math.hypot(xx - x - 3.5, z - 3.5) < 2 ? ACIER : NOIR));
    remplir(porteur, [48, 3, 9, 60, 21, 19], (x, _y, z) => (z > 12 && z < 18 && x > 50 ? VITRE : JAUNE));
    for (const y of [4, 18]) remplir(porteur, [59, y, 9, 60, y + 2, 11], PHARE);
    // Les stabilisateurs
    for (const x of [1, 43]) for (const y of [-6, 25]) remplir(porteur, [x, y, 0, x + 3, y + 4, 2], ACIER);
    for (const x of [1, 43]) remplir(porteur, [x, -5, 5, x + 3, 28, 7], ACIER);
    this.object.add(maille(porteur, [30, 12, 0], look));
    const cabine: Cells = new Map();
    remplir(cabine, [0, 0, 0, 24, 18, 3], JAUNE_OMBRE);
    remplir(cabine, [0, 2, 3, 8, 16, 12], (_x, _y, z) => (z % 3 === 0 ? NOIR : JAUNE));
    remplir(cabine, [14, 0, 3, 23, 6, 15], (_x, _y, z) => (z > 5 && z < 14 ? VITRE : JAUNE));
    this.tourelle.add(maille(cabine, [12, 9, 0], look));
    this.tourelle.children.at(-1)!.position.set(0, 0, 1.15);
    // La flèche en treillis, étirée du pivot à la tête ; le câble ; le crochet
    const bras: Cells = new Map();
    remplir(bras, [0, 0, 0, 96, 7, 7], (x, y, z) => {
      const coin = (y === 0 || y === 6) && (z === 0 || z === 6);
      const p = x % 12;
      const croix = (y === 0 || y === 6 ? Math.abs((p < 6 ? p : 12 - p) - z) < 1 : false) || (z === 0 || z === 6 ? Math.abs((p < 6 ? p : 12 - p) - y) < 1 : false);
      return coin || croix ? (Math.floor(x / 24) % 2 ? BLANC : ROUGE) : null;
    });
    this.bras = maille(bras, [0, 3.5, 3.5], look);
    this.tourelle.add(this.bras);
  }

  /** Où pend le crochet (m, monde). */
  auCrochet(): THREE.Vector3 {
    const a = this.heading + this.fleche;
    return new THREE.Vector3(this.position.x + Math.cos(a) * this.portee, this.position.y + Math.sin(a) * this.portee, this.crochet);
  }
  override draw(alpha: number): void {
    super.draw(alpha);
    this.tourelle.rotation.z = this.fleche;
    // La flèche se couche en s'allongeant
    const tete = [this.portee, GRUE.tete - ((this.portee - GRUE.portee[0]) / (GRUE.portee[1] - GRUE.portee[0])) * 3];
    if (this.bras) {
      const base = [1, 2.55];
      const l = Math.hypot(tete[0] - base[0], tete[1] - base[1]);
      this.bras.position.set(base[0], 0, base[1]);
      this.bras.rotation.set(0, -Math.atan2(tete[1] - base[1], tete[0] - base[0]), 0);
      this.bras.scale.x = (ECHELLE * l) / (96 * C);
    }
    this.modele?.poser(this.fleche, tete[0], tete[1], this.roule, this.yawRate, this.calme);
    const z = this.crochet;
    this.bloc.position.set(this.portee, 0, z);
    this.cable.position.set(this.portee, 0, (tete[1] + z) / 2);
    // (Le câble du modèle pend du bout de la flèche, un peu plus haut)
    const bout = tete[1] + (this.modele ? 0.2 : 0);
    this.cable.position.z = (z + bout) / 2;
    this.cable.scale.z = bout - z;
  }
  private roule = 0;
  private calme = 0;
  /** Les roues tournent, et les stabilisateurs sortent quand elle ne roule plus. */
  animer(dt: number): void {
    this.roule += (this.speed / 0.94) * dt;
    this.calme += ((Math.abs(this.speed) < 0.15 ? 1 : 0) - this.calme) * Math.min(1, dt * 2.5);
  }
}

/** La grue 3D : sa tourelle pivote, sa flèche se lève et ses deux tronçons coulissent, les roues tournent. */
class GrueArticulee {
  readonly groupe: THREE.Group;
  private readonly tour: Piece;
  private readonly genou: Piece;
  private readonly troncons: Piece[];
  private readonly roues: { p: Piece; avant: boolean }[];
  private readonly pieds: Piece[];
  /** Au repos, dans le modèle (haut, avant) : le pivot de la flèche, son angle et sa longueur. */
  private readonly pivot: THREE.Vector3;
  /** De là, le bout de la flèche au repos, et de combien il avance pour 1 m de coulisse. */
  private readonly bout: THREE.Vector2;
  private readonly axe: THREE.Vector2;
  constructor(groupe: THREE.Group) {
    this.groupe = groupe;
    this.tour = new Piece(groupe, 'tower');
    this.genou = new Piece(groupe, 'knee_1');
    this.troncons = ['knee_2', 'knee_3'].map((n) => new Piece(groupe, n));
    this.roues = ['wheel_front.L', 'wheel_front.R', 'wheel.L', 'wheel.R'].map((n) => ({ p: new Piece(groupe, n), avant: n.includes('front') }));
    this.pieds = ['support_front_2.L', 'support_front_2.R', 'support_2.L', 'support_2.R'].map((n) => new Piece(groupe, n));
    groupe.updateMatrixWorld(true);
    const ou = (p: THREE.Object3D) => groupe.worldToLocal(p.getWorldPosition(new THREE.Vector3()));
    const crochet = new Piece(groupe, 'hook').os;
    this.pivot = ou(this.genou.os);
    const tete = () => {
      groupe.updateMatrixWorld(true);
      const p = ou(crochet).sub(this.pivot);
      return new THREE.Vector2(p.z, p.y);
    };
    this.bout = tete();
    for (const t of this.troncons) t.glisser(0.5);
    this.axe = tete().sub(this.bout);
    for (const t of this.troncons) t.glisser(0);
    // Le câble et le crochet du modèle : les nôtres pendent à leur place
    groupe.traverse((o) => {
      if (/hook|rope/i.test(o.name) && (o as THREE.Mesh).isMesh) o.visible = false;
    });
    crochet.scale.setScalar(0.001);
  }
  /** La tête de flèche à `portee` m du pivot de la tourelle et `haut` m du sol. */
  poser(fleche: number, portee: number, haut: number, roule: number, vire: number, calme: number): void {
    const e = this.groupe.scale.x;
    const [dy, dz] = [haut / e - this.pivot.y, portee / e - this.pivot.z];
    this.tour.tourner(Y, fleche);
    // Elle s'allonge en coulissant, puis un peu en s'étirant
    const veut = Math.hypot(dy, dz);
    const { bout, axe } = this;
    const [a, b, c] = [axe.lengthSq(), axe.dot(bout), bout.lengthSq() - veut * veut];
    const sort = Math.max(0, Math.min(6.4, (-b + Math.sqrt(Math.max(0, b * b - a * c))) / a));
    const o = bout.clone().addScaledVector(axe, sort);
    this.genou.os.scale.setScalar(veut / o.length());
    this.genou.tourner(X, -(Math.atan2(dy, dz) - Math.atan2(o.y, o.x)));
    this.troncons.forEach((t) => t.glisser(sort / 2));
    for (const { p, avant } of this.roues) p.tourner(Y, avant ? Math.max(-0.5, Math.min(0.5, vire * 0.8)) : 0, X, roule);
    for (const p of this.pieds) p.glisser(calme * 0.4);
  }
}

/** Le joueur à pied : le mannequin de crash test, avec sa pelle large pour pousser les blocs. */
export const PIETON = { taille: [0.8, 0.8, 1.8], marche: 5.5, course: 9.5, pelle: { au: 1.05, long: 0.3, large: 2.6, haut: 1.3 } } as const;
export class Pieton extends Engin {
  readonly slot: number;
  /** Penché en avant : il pousse. Et le temps restant de son grand coup de pelle. */
  coup = 0;
  enLair = false;
  /** Où il regarde (cap, hauteur, en radians) : le projecteur de la panne de courant éclaire là. */
  readonly vise: [number, number] = [0, 0.2];
  private readonly mannequin: Dummy;
  private readonly pelle = new THREE.Group();
  constructor(slot: number) {
    super();
    this.slot = slot;
    const corps = new THREE.Group();
    corps.quaternion.set(0.5, 0.5, 0.5, 0.5);
    this.object.add(corps);
    this.mannequin = new Dummy(corps, slot, '');
    const metal = new THREE.MeshStandardMaterial({ color: 0xb9c0c8, metalness: 0.7, roughness: 0.35 });
    const jaune = new THREE.MeshStandardMaterial({ color: 0xffc61a, roughness: 0.5 });
    const noir = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.6 });
    const { long, large, haut } = PIETON.pelle;
    const ajoute = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, ry = 0) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.rotation.y = ry;
      o.castShadow = true;
      this.pelle.add(o);
    };
    ajoute(new THREE.BoxGeometry(0.06, large, haut * 0.8), metal, 0, 0, haut * 0.4 + 0.04);
    ajoute(new THREE.BoxGeometry(0.1, large, 0.1), jaune, 0.02, 0, 0.09);
    ajoute(new THREE.BoxGeometry(0.1, large, 0.08), jaune, 0, 0, haut * 0.8 + 0.06);
    for (const y of [-0.3, 0.3]) ajoute(new THREE.CylinderGeometry(0.03, 0.03, 0.95, 8).rotateZ(Math.PI / 2), noir, -0.42, y, 0.92, 0.25);
    void long;
    regrouper(this.pelle);
    this.pelle.position.x = PIETON.pelle.au;
    this.object.add(this.pelle);
  }
  /** Vue de ses yeux : on ne voit que sa pelle. */
  set interieur(oui: boolean) {
    this.mannequin.group.visible = !oui;
  }
  nommer(nom: string): void {
    this.mannequin.nommer(nom);
  }
  animer(dt: number): void {
    const v = this.velocity.length();
    this.mannequin.pose(this.enLair && v > 11 ? 'fly' : 'walk', dt, v);
    // Les mains sur la pelle
    for (const [b, s] of [[this.mannequin.armL, 1], [this.mannequin.armR, -1]] as const) {
      b.sh.rotation.set(-0.95, 0, s * 0.12);
      b.el.rotation.x = -0.35;
    }
    this.coup = Math.max(0, this.coup - dt);
    this.pelle.position.x = PIETON.pelle.au + Math.sin(Math.min(1, this.coup / 0.3) * Math.PI) * 0.7;
  }
}

/** Une rampe (m) : longueur, largeur, hauteur du bout. */
export const RAMPE = { long: 11, large: 5, haut: 4.2 } as const;
export const PENTE = RAMPE.haut / RAMPE.long;
const ENTIERE = 0xffffffff;
/** La rampe vrillée se tord : de combien (rad) elle penche à `s` (0 à 1) de sa longueur ; un quart de tour au bout. */
export const torsion = (s: number) => {
  const t = Math.max(0, Math.min(1, (s - 0.2) / 0.8));
  return (Math.PI / 2) * t * t * (3 - 2 * t);
};
const texteFantome = (l: string[]) => textTex(l, { w: 768, h: 192, bg: 'rgba(8,20,34,0.82)', fg: '#8fe0ff', border: '#4fc3ff' as never });

/** La rampe améliorée du « Jeu du château » : plus haute et plus longue. */
export const GRANDE = { long: 15, large: 6, haut: 5.6 } as const;
export class Rampe {
  /** Son profil (formes.ts), et si elle pousse les voitures. */
  readonly forme: Forme;
  readonly boost: boolean;
  readonly object = new THREE.Group();
  readonly position = new THREE.Vector3();
  heading = 0;
  /** Elle se tord et couche la voiture sur le flanc. */
  readonly vrille: boolean;
  /** Ses 32 blocs (8 le long, 4 en travers) : un bit à 1, il est là. Les archers du château les cassent. */
  blocs = ENTIERE;
  private vus = ENTIERE;
  private readonly entiere: THREE.Mesh;
  private morceaux: THREE.Mesh[] | null = null;
  private readonly cells: Cells;
  /** Le bloc de chaque petit cube. */
  private readonly bloc = new Map<number, number>();
  /** Détruite : sa silhouette bleue, et ce qu'il faut faire, en toutes lettres. */
  private readonly fantome = new THREE.Group();
  private readonly voile: THREE.MeshBasicMaterial;
  private readonly aretes: THREE.LineBasicMaterial;
  private readonly carte: THREE.Sprite;
  private ecrit = -1;
  /** La flèche au-dessus de l'endroit où elle va revenir. */
  private doigt: THREE.Mesh | null = null;
  /** Un coup vient de la toucher : elle tremble (s). */
  tremble = 0;
  /** Ses dimensions (m), et sa pente. */
  readonly taille: { readonly long: number; readonly large: number; readonly haut: number };
  readonly pente: number;
  constructor(vrille = false, taille: Rampe['taille'] = RAMPE, modele?: Modele) {
    this.vrille = vrille;
    this.forme = modele?.forme ?? 'droite';
    this.boost = !!modele?.boost;
    const dessus = modele ? fini(modele.couleur, 0.45, 0.1) : vrille ? VIOLET : ORANGE;
    this.taille = taille;
    this.pente = taille.haut / taille.long;
    const cells: Cells = (this.cells = new Map());
    const [L, W] = [this.taille.long / C, this.taille.large / C];
    const poser = (x: number, y: number, z: number, f: Finish, b: number) => {
      if (z < 0) return;
      cells.set(pack(x, y, z), f);
      this.bloc.set(pack(x, y, z), b);
    };
    const quel = (x: number, y: number) => Math.min(7, Math.floor((x * 8) / L)) * 4 + Math.max(0, Math.min(3, Math.floor((y * 4) / W)));
    // Le dessus : des flèches vers le haut entre deux bandes
    const peinture = (x: number, y: number) => (y < 2 || y >= W - 2 ? (Math.floor(x / 6) % 2 ? NOIR : JAUNE) : (((x + Math.abs(y - W / 2 + 0.5)) % 22) + 22) % 22 < 6 ? BLANC : dessus);
    for (let x = 0; x < L; x++) {
      if (vrille) {
        const s = (x + 0.5) / L;
        const [h, a] = [s * this.taille.haut, torsion(s)];
        const [c, n] = [Math.cos(a), Math.sin(a)];
        for (let k = 0; k < 3 * W; k++) {
          const v = (k / (3 * W) - 0.5) * this.taille.large;
          const y = Math.min(W - 1, Math.floor(k / 3));
          for (const e of [0.06, 0.18, 0.3]) poser(x, Math.floor((v * c + e * n) / C + W / 2), Math.floor((h + v * n - e * c) / C), e < 0.1 ? peinture(x, y) : ACIER, quel(x, y));
        }
        // Des poteaux sous l'arête du milieu, un socle qui s'écarte
        if (x % 14 < 2 || x >= L - 2) for (let z = 0; z < h / C - 3; z++) for (const y of [W / 2 - 1, W / 2]) poser(x, y, z, z % 8 < 4 ? JAUNE : NOIR, quel(x, y));
        for (const y of [W / 2 - 9, W / 2 + 8]) poser(x, y, 0, ACIER, quel(x, y));
        if (x % 14 < 2) for (let y = W / 2 - 9; y < W / 2 + 9; y++) poser(x, y, 0, ACIER, quel(x, y));
        continue;
      }
      for (let y = 0; y < W; y++) {
        const h = Math.max(1, Math.round(monteeEn(this.forme, (x + 1) / L, (y + 0.5) / W - 0.5) * (this.taille.haut / C)));
        // (La joue entre les deux voies)
        if (this.forme === 'double' && y === W / 2) for (let k = Math.floor(h / 2); k < h - 2; k++) poser(x, y, k, k % 8 < 4 ? JAUNE : NOIR, quel(x, y));
        const bord = y < 2 || y >= W - 2;
        for (let k = Math.max(0, h - 2); k < h; k++) poser(x, y, k, peinture(x, y), quel(x, y));
        // Dessous, une charpente : des montants sur les côtés et au bout
        if (bord && (x % 14 < 2 || x >= L - 3)) for (let k = 0; k < h - 2; k++) poser(x, y, k, ACIER, quel(x, y));
        if (x >= L - 2 && (y % 10 < 2 || h < 4)) for (let k = 0; k < h - 2; k++) poser(x, y, k, ACIER, quel(x, y));
        if (bord) poser(x, y, 0, ACIER, quel(x, y));
      }
    }
    this.object.add((this.entiere = maille(cells, [L / 2, W / 2, 0], neutre())));
    // Le fantôme
    const [N, K] = [22, 4];
    const g = new THREE.PlaneGeometry(1, 1, N, K);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) p.setXYZ(k, ...this.surface(p.getX(k) * this.taille.long, p.getY(k) * this.taille.large));
    this.voile = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.9, 1.9), transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, fog: false });
    this.aretes = new THREE.LineBasicMaterial({ color: new THREE.Color(0.7, 1.8, 3), transparent: true, opacity: 0.9, depthWrite: false, fog: false });
    const traits: THREE.Vector3[] = [];
    const ligne = (a: number[], b: number[]) => void traits.push(new THREE.Vector3(...a), new THREE.Vector3(...b));
    for (let k = 0; k < N; k++) for (const v of [-0.5, 0, 0.5]) ligne(this.surface((k / N - 0.5) * this.taille.long, v * this.taille.large), this.surface(((k + 1) / N - 0.5) * this.taille.long, v * this.taille.large));
    for (let k = 0; k <= 8; k++) ligne(this.surface((k / 8 - 0.5) * this.taille.long, -this.taille.large / 2), this.surface((k / 8 - 0.5) * this.taille.long, this.taille.large / 2));
    for (const v of [-0.5, 0.5]) if (!vrille) ligne(this.surface(this.taille.long / 2, v * this.taille.large), [this.taille.long / 2, v * this.taille.large, 0]);
    this.carte = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false, fog: false }));
    this.carte.scale.set(0.3, 0.075, 1);
    this.carte.position.z = taille.haut + 3.2;
    this.carte.renderOrder = 19;
    this.fantome.add(new THREE.Mesh(g, this.voile), new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(traits), this.aretes), this.carte);
    this.fantome.visible = false;
    this.object.add(this.fantome);
    if (taille.large > 3.5) return;
    // La petite rampe : une zone au sol, et une flèche qui flotte et la montre du doigt
    const lueur = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.5, 2.6), transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, fog: false });
    const [a, b] = [taille.long / 2 + 0.8, taille.large / 2 + 0.8];
    const cadre = new THREE.Shape([[-a, -b], [a, -b], [a, b], [-a, b]].map(([x, y]) => new THREE.Vector2(x, y)));
    cadre.holes.push(new THREE.Path([[-a + 0.25, -b + 0.25], [-a + 0.25, b - 0.25], [a - 0.25, b - 0.25], [a - 0.25, -b + 0.25]].map(([x, y]) => new THREE.Vector2(x, y))));
    const zone = new THREE.Mesh(new THREE.ShapeGeometry(cadre), lueur);
    const fond = new THREE.Mesh(new THREE.PlaneGeometry(2 * a - 0.5, 2 * b - 0.5), new THREE.MeshBasicMaterial({ color: 0x3fb8ff, transparent: true, opacity: 0.16, depthWrite: false, fog: false }));
    [zone.position.z, fond.position.z] = [0.12, 0.1];
    this.doigt = new THREE.Mesh(mergeGeometries([new THREE.ConeGeometry(0.75, 1.1, 4).rotateX(-Math.PI / 2).translate(0, 0, 0.55).toNonIndexed(), new THREE.BoxGeometry(0.5, 0.5, 1.2).translate(0, 0, 1.6).toNonIndexed()])!, lueur);
    this.fantome.add(zone, fond, this.doigt);
  }
  /** Un point du dessus, à (u, v) m de son milieu, dans son repère. */
  surface(u: number, v: number): [number, number, number] {
    const s = Math.max(0, u / this.taille.long + 0.5);
    if (!this.vrille) return [u, v, this.montee(u, v)];
    const a = torsion(s);
    return [u, v * Math.cos(a), s * this.taille.haut + v * Math.sin(a)];
  }
  /** La hauteur du dessus à (u, v) m de son milieu ; au-delà du bout, la pente se prolonge. */
  montee(u: number, v: number): number {
    const [s, w] = [u / this.taille.long + 0.5, v / this.taille.large];
    const h = (x: number) => monteeEn(this.forme, x, w) * this.taille.haut;
    return s <= 1 ? h(s) : h(1) + ((s - 1) * (h(1) - h(0.96))) / 0.04;
  }
  /** Le bloc à (u, v) m de son milieu est encore là. */
  la(u: number, v: number): boolean {
    if (this.blocs === ENTIERE) return true;
    const i = Math.max(0, Math.min(7, Math.floor((u / this.taille.long + 0.5) * 8)));
    const j = Math.max(0, Math.min(3, Math.floor((v / this.taille.large + 0.5) * 4)));
    return ((this.blocs >>> (i * 4 + j)) & 1) === 1;
  }
  /** Assez de blocs sous les roues d'une voiture (u, v : son milieu ; a : jusqu'aux essieux, signé). */
  porte(u: number, v: number, a: number): boolean {
    return [a, -a].reduce((n, x) => n + (this.la(u + x, v - 0.8) ? 1 : 0) + (this.la(u + x, v + 0.8) ? 1 : 0), 0) >= 2;
  }
  /** Ce qu'il en reste, de 0 à 1. */
  get vie(): number {
    let n = 0;
    for (let b = this.blocs; b; b = (b & (b - 1)) >>> 0) n++;
    return n / 32;
  }
  /** Le dessus d'un bloc, dans le monde (m). */
  ouBloc(b: number): [number, number, number] {
    const [u, v, z] = this.surface(((b >> 2) + 0.5 - 4) * (this.taille.long / 8), ((b & 3) + 0.5 - 2) * (this.taille.large / 4));
    const [c, s] = [Math.cos(this.heading), Math.sin(this.heading)];
    return [this.position.x + u * c - v * s, this.position.y + u * s + v * c, this.position.z + z];
  }
  /** Abîmée, elle se dessine bloc par bloc. */
  protected montrer(): void {
    if (this.vus === this.blocs) return;
    this.vus = this.blocs;
    const tout = this.blocs === ENTIERE;
    this.entiere.visible = tout;
    if (!this.morceaux && !tout) {
      const [L, W] = [this.taille.long / C, this.taille.large / C];
      const lots: Cells[] = Array.from({ length: 32 }, () => new Map());
      for (const [k, f] of this.cells) lots[this.bloc.get(k)!].set(k, f);
      this.morceaux = lots.map((l) => maille(l.size ? l : new Map([[pack(0, 0, 0), ACIER]]), [L / 2, W / 2, 0], neutre()));
      this.object.add(...this.morceaux);
    }
    this.morceaux?.forEach((m, b) => (m.visible = !tout && ((this.blocs >>> b) & 1) === 1));
  }
  /** La silhouette : tant qu'elle est détruite, ou qu'on la répare à la grue. */
  montrerFantome(t: number, tenue: boolean, retour = 0): void {
    const vie = this.vie;
    const la = Math.abs(this.position.x) < 600 && (vie === 0 || (tenue && vie < 1));
    const petite = this.taille !== RAMPE;
    if (this.doigt) {
      // Le compte à rebours flotte au-dessus de la flèche, à sa vraie taille : petit de loin
      this.doigt.position.z = 2.9 + 0.35 * Math.sin(t * 3.2);
      this.doigt.rotation.z = t * 1.4;
      this.carte.position.z = 6.4;
      this.carte.material.sizeAttenuation = true;
    }
    this.fantome.visible = la;
    if (!la) return;
    const bat = 0.5 + 0.5 * Math.sin(t * 4);
    this.voile.opacity = tenue ? 0.22 : 0.18 + 0.24 * bat;
    this.aretes.opacity = 0.45 + 0.55 * bat;
    this.carte.scale.set(0.3, 0.075, 1).multiplyScalar((this.doigt ? 15 : petite ? 1.35 : 1) * (1 + 0.05 * bat));
    const dit = petite ? 200 + Math.ceil(retour) : tenue ? Math.floor(vie * 10) : 100;
    if (dit === this.ecrit) return;
    this.ecrit = dit;
    this.carte.material.map?.dispose();
    this.carte.material.map = texteFantome(tenue ? [`RÉPARATION ${dit * 10} %`, 'Garde-la au crochet'] : petite ? (retour > 0 ? [`${Math.ceil(retour)} s`, 'La mini-rampe revient ici'] : ['PLACE OCCUPÉE', 'Dégage d’ici pour qu’elle revienne']) : ['RAMPE DÉTRUITE', 'Soulève-la avec la grue pour la réparer']) as unknown as THREE.Texture;
    this.carte.material.needsUpdate = true;
  }
  place(x: number, y: number, cap: number, z = 0): void {
    this.position.set(x, y, z);
    this.heading = cap;
  }
  /** (x, y) du monde dans son repère. */
  local(x: number, y: number): [number, number] {
    const [c, s] = [Math.cos(this.heading), Math.sin(this.heading)];
    const [dx, dy] = [x - this.position.x, y - this.position.y];
    return [dx * c + dy * s, -dx * s + dy * c];
  }
  /** La hauteur de la rampe posée sous (x, y), ou 0 à côté. */
  hauteur(x: number, y: number): number {
    if (this.position.z > 0.3) return 0;
    const [u, v] = this.local(x, y);
    if (Math.abs(u) > this.taille.long / 2 || Math.abs(v) > this.taille.large / 2 + 0.4 || !this.la(u, v)) return 0;
    if (!this.vrille) return this.montee(u, v);
    // (Trop penchée au-delà du milieu : on n'y marche plus)
    return u < 0 ? this.surface(u, v)[2] : 0;
  }
  /** Un engin de chantier ne la traverse pas. */
  occupe(x: number, y: number): boolean {
    if (this.position.z > 0.3 || !this.blocs) return false;
    const [u, v] = this.local(x, y);
    return u > -this.taille.long / 2 + 1.3 && u < this.taille.long / 2 && Math.abs(v) < this.taille.large / 2 + 0.4 && this.la(u, v);
  }
  /** Son plan incliné, comme une boîte pour la physique : milieu, quaternion (xyzw), taille. */
  boite(): { au: number[]; q: number[]; taille: number[] } {
    const t = -Math.atan(this.pente);
    // (Détruite, elle ne retient plus les cubes)
    const bas = this.blocs ? 0 : -60;
    const h = this.heading / 2;
    const [cy, sy, cz, sz] = [Math.cos(t / 2), Math.sin(t / 2), Math.cos(h), Math.sin(h)];
    return { au: [this.position.x, this.position.y, this.position.z + this.taille.haut / 2 - 0.15 + bas], q: [-sz * sy, cz * sy, sz * cy, cz * cy], taille: [Math.hypot(this.taille.long, this.taille.haut), this.vrille ? 3 : this.taille.large, 0.25] };
  }
  draw(): void {
    this.montrer();
    this.tremble = Math.max(0, this.tremble - 1 / 60);
    if (this.object.position.distanceTo(this.position) > 30) this.object.position.copy(this.position);
    this.object.position.lerp(this.position, 0.35);
    this.object.position.z += Math.sin(this.tremble * 70) * 0.12 * this.tremble;
    this.object.rotation.z += angle(this.heading - this.object.rotation.z) * 0.35;
  }
}

/** La remorque mini-rampe : la barre d'attelage devant (m), et jusqu'où elle envoie une voiture (m). */
export const REMORQUE = CHATEAU ? ({ long: 6.4, large: 3, haut: 1.85, barre: 1.1, saut: 5.4 } as const) : ({ long: 5.5, large: 3, haut: 1.4, barre: 1.1, saut: 3.8 } as const);
/** De l'essieu de la voiture au milieu de la remorque : le crochet, puis la barre et la moitié du plateau. */
const CROCHET = 2.15;
const BARRE = REMORQUE.barre + REMORQUE.long / 2;
export class Remorque extends Rampe {
  /** La voiture qui la tire, ou -1. */
  par = -1;
  /** Détruite, elle revient au camp dans `retour` s ; -1 : elle est là. */
  retour = -1;
  /** Livrée par avion : à combien de mètres du sol elle pend encore ; -1 : l'avion n'est pas là, on ne la voit pas. */
  air = 0;
  /** Sa barre, ses roues, ses feux : cachés tant qu'elle n'est qu'un fantôme. */
  private readonly chassis = new THREE.Group();
  /** Son allure (m/s). */
  readonly vitesse = new THREE.Vector2();
  private roule = 0;
  private readonly roues: THREE.Mesh[] = [];
  private readonly avant = new THREE.Vector3();
  get avantX(): number {
    return this.avant.x;
  }
  get avantY(): number {
    return this.avant.y;
  }
  private capAvant = 0;
  constructor() {
    super(false, REMORQUE);
    const acier = new THREE.MeshStandardMaterial({ color: 0x3a3e46, roughness: 0.45, metalness: 0.7 });
    const pneu = new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.9 });
    const jante = new THREE.MeshStandardMaterial({ color: 0xd9dce0, roughness: 0.3, metalness: 0.8 });
    const feu = new THREE.MeshStandardMaterial({ color: 0xff2a18, emissive: 0xff2a18, emissiveIntensity: 1.6 });
    const met = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      this.chassis.add(o);
      return o;
    };
    const { long, large, barre } = REMORQUE;
    // La barre en V, son anneau, la roulette de devant
    for (const v of [-1, 1]) met(new THREE.BoxGeometry(barre + 0.7, 0.1, 0.12), acier, long / 2 + barre / 2 - 0.2, v * 0.3, 0.42).rotation.z = -v * 0.36;
    met(new THREE.TorusGeometry(0.13, 0.045, 8, 16), acier, long / 2 + barre, 0, 0.42);
    met(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 8).rotateX(Math.PI / 2), acier, long / 2 + 0.3, 0, 0.25);
    for (const v of [-1, 1]) {
      const y = v * (large / 2 + 0.17);
      this.roues.push(met(new THREE.CylinderGeometry(0.42, 0.42, 0.26, 20), pneu, 0.7, y, 0.42));
      this.roues.at(-1)!.add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 0.12), jante), new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.34), jante));
      met(new THREE.BoxGeometry(1.15, 0.34, 0.06), acier, 0.7, y, 0.9);
      met(new THREE.BoxGeometry(0.08, 0.3, 0.12), feu, -long / 2 + 0.5, v * (large / 2 + 0.02), 0.22);
    }
    regrouper(this.chassis, this.roues);
    this.object.add(this.chassis);
  }
  /** Où est l'anneau. */
  anneau(): THREE.Vector2 {
    return new THREE.Vector2(this.position.x + Math.cos(this.heading) * BARRE, this.position.y + Math.sin(this.heading) * BARRE);
  }
  begin(): void {
    this.avant.copy(this.position);
    this.capAvant = this.heading;
  }
  /** Accrochée, elle suit le crochet : son essieu traîne derrière, sans jamais se mettre en portefeuille. */
  tirer(p: THREE.Vector3, cap: number, dt: number): void {
    const [hx, hy] = [p.x - Math.cos(cap) * CROCHET, p.y - Math.sin(cap) * CROCHET];
    const d = Math.max(-0.95, Math.min(0.95, angle(Math.atan2(hy - this.position.y, hx - this.position.x) - cap)));
    this.heading = angle(cap + d);
    this.position.set(hx - Math.cos(this.heading) * BARRE, hy - Math.sin(this.heading) * BARRE, this.position.z + (Math.max(-9, p.z) - this.position.z) * (1 - Math.exp(-dt * 14)));
  }
  dessiner(alpha: number): void {
    this.montrer();
    this.chassis.visible = this.blocs !== 0;
    this.tremble = Math.max(0, this.tremble - 1 / 60);
    const loin = this.avant.distanceTo(this.position) > 6;
    this.object.position.lerpVectors(this.avant, this.position, loin ? 1 : alpha);
    this.object.position.z += Math.sin(this.tremble * 70) * 0.1 * this.tremble + Math.max(0, this.air);
    this.object.visible = this.air >= 0;
    this.object.rotation.z = this.capAvant + angle(this.heading - this.capAvant) * (loin ? 1 : alpha);
    const v = (this.position.x - this.avant.x) * Math.cos(this.heading) + (this.position.y - this.avant.y) * Math.sin(this.heading);
    if (!loin) this.roule += v / 0.42;
    for (const o of this.roues) o.rotation.y = this.roule;
  }
}
