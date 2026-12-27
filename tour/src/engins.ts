// Les engins du chantier, en cubes comme les voitures : le bulldozer (sa lame en U retient ce qu'elle pousse), la
// grue mobile (flèche qui tourne et s'allonge, crochet), et les rampes de saut.
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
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
abstract class Engin {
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
  taille: [5, 3.6, 2.6],
  /** Les boîtes : le corps, la lame, ses deux joues. */
  boites: [
    { au: [-0.2, 0, 1.35], taille: [4.6, 3.4, 2.4] },
    { au: [3.1, 0, 0.92], taille: [0.4, 6.6, 1.8] },
    { au: [4.2, 3.15, 0.92], taille: [2.0, 0.3, 1.8] },
    { au: [4.2, -3.15, 0.92], taille: [2.0, 0.3, 1.8] },
  ],
  /** Ce que la lame casse ou réveille : le milieu devant l'engin (m), longueur et largeur. */
  devant: { au: 4.1, long: 3.4, large: 7.4 },
} as const;

export class Bulldozer extends Engin {
  private readonly lame: THREE.Group;
  constructor(couleur: number) {
    super();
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
    this.lame = new THREE.Group();
    this.lame.add(maille(lame, [0, 26.5, 0], look));
    this.lame.position.set(2.95, 0, 0.05);
    this.object.add(this.lame);
  }
  /** La lame tremble un peu quand elle pousse. */
  vibrer(t: number, effort: number): void {
    this.lame.position.z = 0.05 + Math.sin(t * 40) * 0.015 * effort;
  }
}

/** La grue mobile : où pivote la flèche, sa portée (m), et la taille du porteur. */
export const GRUE = { taille: [7.6, 3, 2.4], portee: [7, 22], tete: 15, haut: 5.6 } as const;

export class Grue extends Engin {
  /** La flèche : son angle par rapport au porteur (rad), sa portée (m), la hauteur du crochet (m). */
  fleche = 0;
  portee = 12;
  crochet = 9;
  /** La rampe accrochée, ou -1. */
  tient = -1;
  private readonly tourelle = new THREE.Group();
  private readonly bras: THREE.Mesh;
  private readonly cable: THREE.Mesh;
  private readonly bloc: THREE.Mesh;

  constructor() {
    super();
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
    this.tourelle.position.set(-1.2, 0, 1.15);
    this.object.add(this.tourelle);
    // La flèche en treillis, étirée du pivot à la tête ; le câble ; le crochet
    const bras: Cells = new Map();
    remplir(bras, [0, 0, 0, 96, 7, 7], (x, y, z) => {
      const coin = (y === 0 || y === 6) && (z === 0 || z === 6);
      const p = x % 12;
      const croix = (y === 0 || y === 6 ? Math.abs((p < 6 ? p : 12 - p) - z) < 1 : false) || (z === 0 || z === 6 ? Math.abs((p < 6 ? p : 12 - p) - y) < 1 : false);
      return coin || croix ? (Math.floor(x / 24) % 2 ? BLANC : ROUGE) : null;
    });
    this.bras = maille(bras, [0, 3.5, 3.5], look);
    const noir = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.6 });
    this.cable = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1), noir);
    this.bloc = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.8), new THREE.MeshStandardMaterial({ color: 0xd0281c, roughness: 0.5 }));
    this.bloc.castShadow = this.cable.castShadow = true;
    this.tourelle.add(this.bras, this.cable, this.bloc);
  }

  /** Où pend le crochet (m, monde). */
  auCrochet(): THREE.Vector3 {
    const f = this.forward;
    const a = this.heading + this.fleche;
    return new THREE.Vector3(this.position.x - 1.2 * f.x + Math.cos(a) * this.portee, this.position.y - 1.2 * f.y + Math.sin(a) * this.portee, this.crochet);
  }
  override draw(alpha: number): void {
    super.draw(alpha);
    this.tourelle.rotation.z = this.fleche;
    const base = [1, 1.4];
    const tete = [this.portee, GRUE.tete - 1.15];
    const l = Math.hypot(tete[0] - base[0], tete[1] - base[1]);
    this.bras.position.set(base[0], 0, base[1]);
    this.bras.rotation.set(0, -Math.atan2(tete[1] - base[1], tete[0] - base[0]), 0);
    this.bras.scale.x = (ECHELLE * l) / (96 * C);
    const z = this.crochet - 1.15;
    this.bloc.position.set(this.portee, 0, z);
    this.cable.position.set(this.portee, 0, (tete[1] + z) / 2);
    this.cable.scale.z = tete[1] - z;
  }
}

/** Une rampe (m) : longueur, largeur, hauteur du bout. */
export const RAMPE = { long: 11, large: 5, haut: 4.2 } as const;
export const PENTE = RAMPE.haut / RAMPE.long;

export class Rampe {
  readonly object = new THREE.Group();
  readonly position = new THREE.Vector3();
  heading = 0;
  constructor() {
    const cells: Cells = new Map();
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
    this.object.add(maille(cells, [L / 2, W / 2, 0], neutre()));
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
    if (Math.abs(u) > RAMPE.long / 2 || Math.abs(v) > RAMPE.large / 2 + 0.4) return 0;
    return (u + RAMPE.long / 2) * PENTE;
  }
  /** Son plan incliné, comme une boîte pour la physique : milieu, quaternion (xyzw), taille. */
  boite(): { au: number[]; q: number[]; taille: number[] } {
    const t = -Math.atan(PENTE);
    const h = this.heading / 2;
    const [cy, sy, cz, sz] = [Math.cos(t / 2), Math.sin(t / 2), Math.cos(h), Math.sin(h)];
    return { au: [this.position.x, this.position.y, this.position.z + RAMPE.haut / 2 - 0.15], q: [-sz * sy, cz * sy, sz * cy, cz * cy], taille: [Math.hypot(RAMPE.long, RAMPE.haut), RAMPE.large, 0.25] };
  }
  draw(): void {
    this.object.position.lerp(this.position, 0.35);
    this.object.rotation.z += angle(this.heading - this.object.rotation.z) * 0.35;
  }
}
