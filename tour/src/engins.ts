// Les engins du chantier : le bulldozer (sa lame monte et descend), la grue mobile (flèche qui tourne, monte et
// s'allonge, crochet), les rampes de saut et le mannequin de crash test (le joueur à pied). Le bulldozer et la grue
// sont les modèles 3D des autres jeux (modeles.ts) ; sans eux, ceux en cubes prennent leur place.
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { hazardTex } from './textures.ts';
import { Dummy } from './mannequin.ts';
import { copie, MODELES, Piece, X, Y } from './modeles.ts';
import { type Cells, type Finish, type Look, pack, voxelMesh } from './moteur/car.ts';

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

/** Le bulldozer : son corps, et sa lame (m, dans son repère : milieu et taille de chaque boîte pour la physique). */
export const BULL = {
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
} as const;

/** L'angle des bras de la lame (rad), en bas et en haut. */
const LAME = [0.08, 0.62];

export class Bulldozer extends Engin {
  private readonly lame = new THREE.Group();
  private readonly ailes = new THREE.Group();
  private readonly piston: Piece | null = null;
  /** La lame : 0 au sol, 1 tout en haut. */
  leve = 0;
  private secoue = 0;
  constructor(couleur: number, teinte?: number) {
    super();
    if (MODELES.bulldozer) {
      // Élargi : il a la taille de l'ancien engin en cubes
      const m = copie(MODELES.bulldozer, [2.45, 1.75, 1.75], teinte);
      this.object.add(m, this.ailes);
      this.rallonges(couleur);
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
  }
  /** La lame tremble un peu quand elle pousse. */
  vibrer(t: number, effort: number): void {
    this.secoue = Math.sin(t * 40) * 0.004 * effort;
  }
  override draw(alpha: number): void {
    super.draw(alpha);
    this.ailes.position.z = this.leve * BULL.leve + this.secoue * 4;
    this.lame.position.z = 0.05 + this.leve * BULL.leve + this.secoue * 4;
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

export class Rampe {
  readonly object = new THREE.Group();
  readonly position = new THREE.Vector3();
  heading = 0;
  /** Ses 32 blocs (8 le long, 4 en travers) : un bit à 1, il est là. Les archers du château les cassent. */
  blocs = 0xffffffff;
  private vus = 0xffffffff;
  private readonly entiere: THREE.Mesh;
  private morceaux: THREE.Mesh[] | null = null;
  private readonly cells: Cells;
  constructor() {
    const cells: Cells = (this.cells = new Map());
    const [L, W] = [RAMPE.long / C, RAMPE.large / C];
    for (let x = 0; x < L; x++) {
      const h = Math.max(1, Math.round(((x + 1) / L) * (RAMPE.haut / C)));
      for (let y = 0; y < W; y++) {
        const bord = y < 2 || y >= W - 2;
        // Le dessus : des flèches vers le haut entre deux bandes
        const fleche = (((x + Math.abs(y - W / 2 + 0.5)) % 22) + 22) % 22 < 6;
        const dessus = bord ? (Math.floor(x / 6) % 2 ? NOIR : JAUNE) : fleche ? BLANC : ORANGE;
        for (let k = Math.max(0, h - 2); k < h; k++) cells.set(pack(x, y, k), dessus);
        // Dessous, une charpente : des montants sur les côtés et au bout
        if (bord && (x % 14 < 2 || x >= L - 3)) for (let k = 0; k < h - 2; k++) cells.set(pack(x, y, k), ACIER);
        if (x >= L - 2 && (y % 10 < 2 || h < 4)) for (let k = 0; k < h - 2; k++) cells.set(pack(x, y, k), ACIER);
        if (bord) cells.set(pack(x, y, 0), ACIER);
      }
    }
    this.object.add((this.entiere = maille(cells, [L / 2, W / 2, 0], neutre())));
  }
  /** Le bloc à (u, v) m de son milieu est encore là. */
  private la(u: number, v: number): boolean {
    if (this.blocs === 0xffffffff) return true;
    const i = Math.max(0, Math.min(7, Math.floor((u / RAMPE.long + 0.5) * 8)));
    const j = Math.max(0, Math.min(3, Math.floor((v / RAMPE.large + 0.5) * 4)));
    return ((this.blocs >>> (i * 4 + j)) & 1) === 1;
  }
  /** Assez de blocs sous les roues d'une voiture (u, v : son milieu ; a : jusqu'aux essieux, signé). */
  porte(u: number, v: number, a: number): boolean {
    return [a, -a].reduce((n, x) => n + (this.la(u + x, v - 0.8) ? 1 : 0) + (this.la(u + x, v + 0.8) ? 1 : 0), 0) >= 2;
  }
  /** Le dessus d'un bloc, dans le monde (m). */
  ouBloc(b: number): [number, number, number] {
    const [u, v] = [((b >> 2) + 0.5 - 4) * (RAMPE.long / 8), ((b & 3) + 0.5 - 2) * (RAMPE.large / 4)];
    const [c, s] = [Math.cos(this.heading), Math.sin(this.heading)];
    return [this.position.x + u * c - v * s, this.position.y + u * s + v * c, this.position.z + (u + RAMPE.long / 2) * PENTE];
  }
  /** Abîmée, elle se dessine bloc par bloc. */
  private montrer(): void {
    if (this.vus === this.blocs) return;
    this.vus = this.blocs;
    const tout = this.blocs === 0xffffffff;
    this.entiere.visible = tout;
    if (!this.morceaux && !tout) {
      const [L, W] = [RAMPE.long / C, RAMPE.large / C];
      const lots: Cells[] = Array.from({ length: 32 }, () => new Map());
      for (let x = 0; x < L; x++) for (let y = 0; y < W; y++) for (let z = 0; z < RAMPE.haut / C + 1; z++) {
        const f = this.cells.get(pack(x, y, z));
        if (f) lots[Math.floor((x * 8) / L) * 4 + Math.floor((y * 4) / W)].set(pack(x, y, z), f);
      }
      this.morceaux = lots.map((l) => maille(l, [L / 2, W / 2, 0], neutre()));
      this.object.add(...this.morceaux);
    }
    this.morceaux?.forEach((m, b) => (m.visible = !tout && ((this.blocs >>> b) & 1) === 1));
  }
  place(x: number, y: number, cap: number, z = 0): void {
    this.position.set(x, y, z);
    this.heading = cap;
  }
  /** La hauteur de la rampe posée sous (x, y), ou 0 à côté. */
  hauteur(x: number, y: number): number {
    if (this.position.z > 0.3) return 0;
    const [c, s] = [Math.cos(this.heading), Math.sin(this.heading)];
    const [dx, dy] = [x - this.position.x, y - this.position.y];
    const [u, v] = [dx * c + dy * s, -dx * s + dy * c];
    if (Math.abs(u) > RAMPE.long / 2 || Math.abs(v) > RAMPE.large / 2 + 0.4 || !this.la(u, v)) return 0;
    return (u + RAMPE.long / 2) * PENTE;
  }
  /** Son plan incliné, comme une boîte pour la physique : milieu, quaternion (xyzw), taille. */
  boite(): { au: number[]; q: number[]; taille: number[] } {
    const t = -Math.atan(PENTE);
    // (Détruite, elle ne retient plus les cubes)
    const bas = this.blocs ? 0 : -60;
    const h = this.heading / 2;
    const [cy, sy, cz, sz] = [Math.cos(t / 2), Math.sin(t / 2), Math.cos(h), Math.sin(h)];
    return { au: [this.position.x, this.position.y, this.position.z + RAMPE.haut / 2 - 0.15 + bas], q: [-sz * sy, cz * sy, sz * cy, cz * cy], taille: [Math.hypot(RAMPE.long, RAMPE.haut), RAMPE.large, 0.25] };
  }
  draw(): void {
    this.montrer();
    this.object.position.lerp(this.position, 0.35);
    this.object.rotation.z += angle(this.heading - this.object.rotation.z) * 0.35;
  }
}
