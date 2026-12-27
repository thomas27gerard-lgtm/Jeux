// Le siège de « Spécial château » : 40 archers sur les tours, leurs flèches, les rampes qui cassent bloc par bloc, et
// les hordes de cavaliers. L'hôte décide (qui tire, qui meurt, où courent les chevaux) ; chacun dessine, et celui qui
// conduit une voiture compte lui-même les flèches qu'elle reçoit : ce qu'il a esquivé chez lui est esquivé.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARCHERS, FORT } from './batiments.ts';
import { RAMPE } from './engins.ts';
import { type City, voxelAt } from './moteur/world.ts';
import { ENGINS, type Parc } from './parc.ts';
import type { Message } from './reseau.ts';
import { TROU } from './trou.ts';

/** Leur portée (m) sur les voitures et sur les rampes ; le temps entre deux flèches (s) ; la vitesse d'une flèche (m/s). */
export const TIR = { voiture: 105, rampe: 78, recharge: 2.6, vitesse: 62, blesse: 0.055 } as const;
/** Les hordes : la première (s), puis combien de temps après, au hasard ; leur vitesse (m/s) ; au plus. */
const HORDE = { premiere: [22, 50], apres: [16, 62], vitesse: [9, 14.5], max: 24 } as const;
const hasard = ([a, b]: readonly [number, number] | readonly number[]) => a + Math.random() * (b - a);
const FLECHES = 420;
const G = 9.81;

export interface MondeSiege {
  city(): City;
  parc: Parc;
  hote(): boolean;
  joueurs(): number;
  conduit(i: number): boolean;
  maitre(i: number): boolean;
  /** À tous les autres. */
  envoyer(m: Message): void;
  /** L'engin (ou le joueur) `i` perd `d` de sa santé (0 à 1). */
  blesser(i: number, d: number, par: 'fleche' | 'cavalier'): void;
  /** Le dernier archer est tombé. */
  ouvert(): void;
  annoncer(t: string): void;
  son: { fleche(d: number): void; pique(d: number, metal: boolean): void; corne(): void; sabots(d: number, n: number): void; };
  poussiere(at: number[], force: number): void;
  /** Un cavalier ou un archer meurt ; `v` : l'élan reçu, de l'engin `i` (-1 : aucun). */
  choc(qui: 'cavalier' | 'archer', at: THREE.Vector3, cap: number, v: number[], i: number): void;
}
interface Cavalier {
  id: number;
  x: number;
  y: number;
  cap: number;
  /** Où il est dessiné, et sa foulée. */
  vx: number;
  vy: number;
  pas: number;
  frappe: number;
  /** Son allure, par quel côté il contourne le château, et ce qu'il attaque (0 : rampes, puis grue, puis joueurs). */
  vit: number;
  sens: number;
  gout: number;
}

const peindre = (g: THREE.BufferGeometry, couleur: number): THREE.BufferGeometry => {
  const c = new THREE.Color(couleur);
  const n = g.attributes.position.count;
  const l = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) l.set([c.r, c.g, c.b], 3 * k);
  g.setAttribute('color', new THREE.BufferAttribute(l, 3));
  g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
};
const boite = (l: number, w: number, h: number, c: number, x: number, y: number, z: number, ry = 0) => peindre(new THREE.BoxGeometry(l, w, h).rotateY(ry).translate(x, y, z), c);
const boule = (r: number, c: number, x: number, y: number, z: number) => peindre(new THREE.SphereGeometry(r, 10, 8).translate(x, y, z), c);
/** Un archer (il regarde vers x) : tunique rouge, capuche, un grand arc bandé devant lui, un carquois. */
function archer(): THREE.BufferGeometry {
  const [TUNIQUE, SOMBRE, PEAU, BOIS] = [0xb3261e, 0x3a2a20, 0xe0ac82, 0x7a4a22];
  const arc = new THREE.TorusGeometry(0.62, 0.03, 6, 16, Math.PI * 0.8).rotateZ(-Math.PI * 0.4).rotateX(Math.PI / 2).translate(0.12, 0.12, 1.32);
  return mergeGeometries([
    boite(0.2, 0.16, 0.8, SOMBRE, 0, 0.12, 0.4), boite(0.2, 0.16, 0.8, SOMBRE, 0, -0.12, 0.4),
    boite(0.3, 0.46, 0.72, TUNIQUE, 0, 0, 1.12), boite(0.34, 0.5, 0.1, 0xd9b13b, 0, 0, 0.86),
    boule(0.15, PEAU, 0.02, 0, 1.64), peindre(new THREE.ConeGeometry(0.21, 0.4, 10).rotateX(Math.PI / 2).translate(-0.04, 0, 1.78), TUNIQUE),
    boite(0.6, 0.11, 0.11, TUNIQUE, 0.36, 0.14, 1.34), boite(0.34, 0.11, 0.11, TUNIQUE, 0.1, -0.26, 1.34),
    peindre(arc, BOIS), boite(0.14, 0.14, 0.6, BOIS, -0.24, -0.08, 1.24, 0.3), boite(0.7, 0.02, 0.02, 0xd8c7a0, 0.4, 0.1, 1.36),
  ])!;
}
/** Un cheval caparaçonné et son chevalier (vers x), sans les jambes. */
function monture(): THREE.BufferGeometry {
  const [ROBE, DRAP, OR, ACIER] = [0x5a3a22, 0x7a1f1a, 0xd9b13b, 0x9aa2ab];
  return mergeGeometries([
    boite(1.75, 0.6, 0.66, ROBE, 0, 0, 1.25), boite(1.5, 0.7, 0.5, DRAP, -0.08, 0, 1.2), boite(1.52, 0.72, 0.08, OR, -0.08, 0, 0.98),
    boite(0.36, 0.34, 0.95, ROBE, 0.98, 0, 1.72, 0.55), boite(0.66, 0.28, 0.3, ROBE, 1.4, 0, 2.05, 0.35), boite(0.1, 0.1, 0.7, 0x20150e, 0.8, 0, 1.95, 0.55),
    boite(0.5, 0.1, 0.12, 0x20150e, -1.05, 0, 1.3, -0.9),
    boite(0.36, 0.52, 0.72, ACIER, -0.08, 0, 2.0), boite(0.4, 0.4, 0.5, DRAP, -0.06, 0, 1.85), boule(0.18, ACIER, -0.05, 0, 2.55), boite(0.12, 0.08, 0.26, DRAP, -0.1, 0, 2.8),
    boite(0.18, 0.18, 0.7, ACIER, 0.1, 0.36, 1.55, -0.4), boite(0.18, 0.18, 0.7, ACIER, 0.1, -0.36, 1.55, -0.4),
    boite(0.08, 0.5, 0.66, OR, 0.2, 0.42, 2.0), boite(2.7, 0.07, 0.07, 0x7a4a22, 0.95, -0.42, 2.0), boite(0.32, 0.1, 0.1, 0xd9dde2, 2.35, -0.42, 2.0),
  ])!;
}
const jambe = () => mergeGeometries([boite(0.18, 0.17, 0.95, 0x4a2f1b, 0, 0, -0.45), boite(0.22, 0.2, 0.14, 0x18120d, 0.02, 0, -0.9)])!;
const fleche = () => mergeGeometries([boite(1.5, 0.05, 0.05, 0xb98a55, -0.6, 0, 0), boite(0.24, 0.1, 0.1, 0x30343a, 0.22, 0, 0), boite(0.34, 0.02, 0.2, 0xf4f0e6, -1.2, 0, 0), boite(0.34, 0.2, 0.02, 0xd0281c, -1.2, 0, 0)])!;

export class Siege {
  readonly object = new THREE.Group();
  actif = false;
  /** 1 : debout. */
  readonly vivants = new Uint8Array(ARCHERS.length);
  cavaliers: Cavalier[] = [];
  private monde: MondeSiege;
  private readonly recharges = new Float32Array(ARCHERS.length);
  private readonly caps = new Float32Array(ARCHERS.length);
  private temps = 0;
  private prochaine = 0;
  /** (Hôte) La suite d'une horde : quand, combien. */
  private renforts: [number, number][] = [];
  private numero = 0;
  private quandEnvoi = 0;
  private quandRepare = 0;
  private quandSabots = 0;
  private aTirer: number[][] = [];
  /** Les flèches : d'où, vitesse, partie quand, arrive quand, sur quoi (0, 1 : une voiture ; 10, 11 : une rampe). */
  private readonly vols = Array.from({ length: FLECHES }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), t0: -99, t1: -99, fini: true, cible: -1, bloc: 0 }));
  private flecheSuivante = 0;
  private readonly plantees: THREE.Mesh[][] = [[], []];
  private readonly iArchers: THREE.InstancedMesh;
  private readonly iMontures: THREE.InstancedMesh;
  private readonly iJambes: THREE.InstancedMesh;
  private readonly iFleches: THREE.InstancedMesh;

  constructor(monde: MondeSiege) {
    this.monde = monde;
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
    const lot = (g: THREE.BufferGeometry, n: number, ombre = true) => {
      const i = new THREE.InstancedMesh(g, m, n);
      i.frustumCulled = false;
      i.castShadow = ombre;
      i.receiveShadow = true;
      i.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.object.add(i);
      return i;
    };
    this.iArchers = lot(archer().scale(1.25, 1.25, 1.25), ARCHERS.length);
    this.iMontures = lot(monture().scale(1.15, 1.15, 1.15), HORDE.max);
    this.iJambes = lot(jambe().scale(1.15, 1.15, 1.15), 4 * HORDE.max);
    this.iFleches = lot(fleche(), FLECHES, false);
    this.object.visible = false;
  }

  installer(actif: boolean): void {
    this.actif = this.object.visible = actif;
    this.vivants.fill(actif ? 1 : 0);
    this.monde.parc.puissance = 1;
    this.cavaliers = [];
    this.aTirer.length = this.renforts.length = 0;
    this.temps = this.quandEnvoi = this.quandRepare = 0;
    this.prochaine = hasard(HORDE.premiere);
    for (const v of this.vols) Object.assign(v, { t0: -99, t1: -99, fini: true });
    ARCHERS.forEach(([x, y], k) => {
      this.recharges[k] = 1 + Math.random() * TIR.recharge;
      this.caps[k] = Math.atan2(y - FORT.y, x - FORT.x);
    });
    for (const r of this.monde.parc.rampes) r.blocs = 0xffffffff;
    this.monde.parc.voitures.forEach((_, i) => this.nettoyer(i));
  }
  get archers(): number {
    return this.vivants.reduce((a, b) => a + b, 0);
  }
  /** Une voiture neuve n'a plus de flèches plantées. */
  nettoyer(i: number): void {
    for (const f of this.plantees[i].splice(0)) f.removeFromParent();
  }

  // ---------------------------------------------------------------- le temps qui passe
  pas(dt: number): void {
    if (!this.actif) return;
    this.temps += dt;
    this.voler();
    this.galoper(dt);
    if (!this.monde.hote()) return;
    this.tomber();
    this.viser(dt);
    this.mener(dt);
    const t = this.temps;
    if (t - this.quandRepare > 0.25) {
      this.quandRepare = t;
      // Pendue à la grue, la rampe se reconstruit toute seule
      const k = this.monde.parc.grue.tient;
      if (k >= 0) this.reparer(k, 2);
    }
    if (t - this.quandEnvoi > (this.cavaliers.length ? 0.1 : 0.4)) {
      this.quandEnvoi = t;
      const dix = (v: number) => Math.round(v * 100) / 100;
      this.monde.envoyer({ t: 'siege', a: this.etat(), r: this.monde.parc.rampes.map((r) => r.blocs), c: this.cavaliers.map((c) => [c.id, dix(c.x), dix(c.y), dix(c.cap)]) });
    }
    if (this.aTirer.length && t % 0.12 < dt) this.monde.envoyer({ t: 'tirs', l: this.aTirer.splice(0) });
  }

  /** (Hôte) Un archer meurt si une voiture passe sur lui, ou si sa tour ne le porte plus. */
  private tomber(): void {
    const { parc } = this.monde;
    const city = this.monde.city();
    ARCHERS.forEach(([x, y, z], k) => {
      if (!this.vivants[k]) return;
      for (const [i, c] of parc.voitures.entries()) {
        if (parc.etats[i].mort || Math.abs(c.position.z - z) > 2.6 || Math.hypot(c.position.x - x, c.position.y - y) > 2.7) continue;
        return this.tuer(k, [c.velocity.x, c.velocity.y, 2.5], i);
      }
      if (voxelAt(city, x, y, z - 0.12) < 0 && voxelAt(city, x, y, z - 0.37) < 0) this.tuer(k, [(x - FORT.x) * 0.08, (y - FORT.y) * 0.08, 2], -1);
    });
  }
  private tuer(k: number, v: number[], i: number): void {
    this.monde.envoyer({ t: 'mort', q: 'a', k, v, i });
    this.mourir(k, v, i);
  }
  private mourir(k: number, v: number[], i: number): void {
    if (!this.vivants[k]) return;
    this.vivants[k] = 0;
    const [x, y, z] = ARCHERS[k];
    this.monde.choc('archer', new THREE.Vector3(x, y, z), this.caps[k], v, i);
    const n = this.archers;
    if (n === 0) this.monde.ouvert();
    else if (n % 10 === 0) this.monde.annoncer(`Plus que ${n} archers !`);
  }
  readonly oeil = new THREE.Vector3();

  /** (Hôte) Chaque archer rechargé choisit une voiture à portée, ou une rampe, et tire là où elle sera. */
  private viser(dt: number): void {
    const { parc } = this.monde;
    ARCHERS.forEach(([x, y, z], k) => {
      if (!this.vivants[k] || (this.recharges[k] -= dt) > 0) return;
      const l: number[] = [];
      parc.voitures.forEach((c, i) => {
        if (!parc.etats[i].mort && this.monde.conduit(i) && Math.hypot(c.position.x - x, c.position.y - y) < TIR.voiture) l.push(i);
      });
      parc.rampes.forEach((r, i) => {
        if (r.blocs && r.position.z < 0.3 && Math.hypot(r.position.x - x, r.position.y - y) < TIR.rampe) l.push(10 + i);
      });
      if (!l.length) return void (this.recharges[k] = 0.3 + Math.random() * 0.4);
      this.recharges[k] = TIR.recharge * (0.75 + Math.random() * 0.5);
      const cible = l[Math.floor(Math.random() * l.length)];
      const at = new THREE.Vector3();
      let bloc = 0;
      if (cible >= 10) {
        const r = parc.rampes[cible - 10];
        const la = Array.from({ length: 32 }, (_, b) => b).filter((b) => (r.blocs >>> b) & 1);
        bloc = la[Math.floor(Math.random() * la.length)];
        at.set(...r.ouBloc(bloc));
      } else {
        const c = parc.voitures[cible];
        const T = Math.hypot(c.position.x - x, c.position.y - y, c.position.z - z) / TIR.vitesse;
        const v = c.velocity.length();
        const [e, a] = [(0.6 + v * 0.1) * Math.sqrt(Math.random()), Math.random() * Math.PI * 2];
        at.set(c.position.x + c.velocity.x * T + Math.cos(a) * e, c.position.y + c.velocity.y * T + Math.sin(a) * e, Math.max(0, c.auSol ? c.position.z : c.position.z + c.vz * T - (G / 2) * T * T) + 0.6);
      }
      const tir = [k, ...at.toArray().map((v) => Math.round(v * 10) / 10), cible, bloc];
      if (this.monde.joueurs() > 1) this.aTirer.push(tir);
      this.lancer(tir);
    });
  }
  private lancer([k, x, y, z, cible, bloc]: number[]): void {
    const de = ARCHERS[k];
    const f = this.vols[this.flecheSuivante++ % FLECHES];
    f.p.set(de[0], de[1], de[2] + 1.7);
    const T = Math.max(0.15, f.p.distanceTo(new THREE.Vector3(x, y, z)) / TIR.vitesse);
    f.v.set((x - f.p.x) / T, (y - f.p.y) / T, (z - f.p.z) / T + (G * T) / 2);
    Object.assign(f, { t0: this.temps, t1: this.temps + T, fini: false, cible, bloc });
    this.caps[k] = Math.atan2(y - de[1], x - de[0]);
    if (k % 3 === 0) this.monde.son.fleche(this.oeil.distanceTo(f.p));
  }
  /** Les flèches qui arrivent. */
  private voler(): void {
    const { parc } = this.monde;
    for (const f of this.vols) {
      if (f.fini || this.temps < f.t1) continue;
      f.fini = true;
      const T = f.t1 - f.t0;
      const at = f.p.clone().addScaledVector(f.v, T);
      at.z -= (G / 2) * T * T;
      if (f.cible >= 10) {
        const r = parc.rampes[f.cible - 10];
        if (this.monde.hote()) this.casser(f.cible - 10, f.bloc);
        if (Math.hypot(r.position.x - at.x, r.position.y - at.y) < 8) {
          this.monde.poussiere(at.toArray(), 3);
          this.monde.son.pique(this.oeil.distanceTo(at), false);
        }
        f.t0 = -99;
        continue;
      }
      for (const [i, c] of parc.voitures.entries()) {
        const d = at.clone().sub(c.position);
        if (parc.etats[i].mort || Math.hypot(d.x, d.y) > 1.8 || d.z < -0.8 || d.z > 2.4) continue;
        f.t0 = -99;
        this.planter(i, c.object, f.v);
        this.monde.son.pique(this.oeil.distanceTo(at), true);
        if (this.monde.maitre(i)) this.monde.blesser(i, TIR.blesse, 'fleche');
        break;
      }
    }
  }
  private planter(i: number, voiture: THREE.Object3D, v: THREE.Vector3): void {
    const l = this.plantees[i];
    if (l.length > 15) l.shift()!.removeFromParent();
    const m = new THREE.Mesh(this.iFleches.geometry, this.iFleches.material);
    // Sur le toit et le coffre, ou au bout du capot : jamais devant les yeux du conducteur
    const capot = Math.random() < 0.3;
    m.position.set(capot ? 1.7 + Math.random() * 0.2 : -0.7 - Math.random() * 1.1, (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.45), capot ? 0.4 : 0.75);
    m.scale.setScalar(0.7);
    const d = v.clone().normalize().applyQuaternion(voiture.quaternion.clone().invert());
    m.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d);
    voiture.add(m);
    l.push(m);
  }

  // ---------------------------------------------------------------- les rampes
  private casser(k: number, bloc: number): void {
    const r = this.monde.parc.rampes[k];
    if (!((r.blocs >>> bloc) & 1)) return;
    r.blocs = (r.blocs & ~(1 << bloc)) >>> 0;
    if (!r.blocs) this.dire('Une rampe est détruite ! Accroche-la à la grue ou répare-la à pied');
  }
  /** (Hôte) `n` blocs de la rampe reviennent, du bas vers le haut. */
  reparer(k: number, n: number): void {
    const r = this.monde.parc.rampes[k];
    for (let b = 0; b < 32 && n > 0; b++)
      if (!((r.blocs >>> b) & 1)) {
        r.blocs = (r.blocs | (1 << b)) >>> 0;
        n--;
      }
  }
  /** La rampe abîmée la plus proche d'un joueur à pied, ou -1. */
  aReparer(x: number, y: number): number {
    if (!this.actif) return -1;
    return this.monde.parc.rampes.findIndex((r) => r.blocs !== 0xffffffff && r.position.z < 0.3 && Math.hypot(r.position.x - x, r.position.y - y) < RAMPE.long / 2 + 3);
  }
  private dire(x: string): void {
    this.monde.envoyer({ t: 'dire', x });
    this.monde.annoncer(x);
  }

  // ---------------------------------------------------------------- les cavaliers
  /** (Hôte) `n` cavaliers franchissent la porte, serrés ou en désordre ; tous n'ont pas la même idée. */
  private sortir(n: number): void {
    n = Math.min(n, HORDE.max - this.cavaliers.length);
    if (n < 1) return;
    const [front, serre] = [1 + Math.floor(Math.random() * 3), 2.8 + Math.random() * 3];
    const [vit, cote, disperse] = [hasard(HORDE.vitesse), Math.random() < 0.5 ? -1 : 1, Math.random() < 0.45];
    for (let k = 0; k < n; k++) this.cavaliers.push({
      id: ++this.numero, x: FORT.x + 34 - Math.floor(k / front) * serre * (0.8 + Math.random() * 0.4), y: FORT.y + ((k % front) - (front - 1) / 2) * 2.2 + Math.random() - 0.5,
      cap: 0, vx: 0, vy: 0, pas: Math.random() * 6, frappe: 0,
      vit: vit * (0.88 + Math.random() * 0.24), sens: disperse && Math.random() < 0.5 ? -cote : cote, gout: Math.random() < 0.65 ? 0 : 1 + Math.floor(Math.random() * 2),
    });
    this.monde.envoyer({ t: 'horde', n });
    this.sonner(n);
  }
  /** (Hôte) La horde sort par la porte, contourne le château et le trou, et charge. */
  private mener(dt: number): void {
    const { parc } = this.monde;
    if (this.temps > this.prochaine && this.cavaliers.length < 7) {
      // Trois éclaireurs, une horde ou une grande charge ; parfois une seconde vague suit de près
      const j = this.monde.joueurs();
      const de = Math.random();
      const n = Math.round(de < 0.28 ? 2 + Math.random() * 3 : de < 0.78 ? 5 + Math.random() * 5 + j : 10 + Math.random() * 6 + j);
      this.sortir(n);
      if (Math.random() < 0.4) this.renforts.push([this.temps + 4 + Math.random() * 11, 2 + Math.floor(Math.random() * (4 + j))]);
      this.prochaine = this.temps + hasard(HORDE.apres);
    }
    if (this.renforts.length && this.temps > this.renforts[0][0]) this.sortir(this.renforts.shift()![1]);
    // D'abord les rampes, puis la grue, puis les joueurs
    const rampes = parc.rampes.filter((r) => r.blocs && r.position.z < 0.3).map((r) => ({ x: r.position.x, y: r.position.y, rayon: 5, rampe: parc.rampes.indexOf(r), i: -1 }));
    const engin = (i: number) => ({ x: parc.tous[i].position.x, y: parc.tous[i].position.y, rayon: i >= ENGINS ? 1.6 : i < 2 ? 2.8 : 5, rampe: -1, i });
    const joueurs = parc.tous.map((_, i) => i).filter((i) => i !== 2 && this.monde.conduit(i) && !parc.etats[i].mort && parc.tous[i].position.z < 3);
    const ordre = [rampes, parc.etats[2].mort ? [] : [engin(2)], joueurs.map(engin)];
    // D'habitude dans l'ordre ; quelques-uns foncent d'abord sur la grue, ou sur les joueurs
    const selon = [[0, 1, 2], [1, 0, 2], [2, 0, 1]].map((o) => ordre[o.find((k) => ordre[k].length) ?? 0]);
    for (const c of [...this.cavaliers]) {
      if (this.ecrase(c)) continue;
      const buts = selon[c.gout];
      let but = null as (typeof rampes)[number] | null;
      let d = Infinity;
      for (const b of buts) {
        const l = Math.hypot(b.x - c.x, b.y - c.y);
        if (l < d) [but, d] = [b, l];
      }
      if (!but) continue;
      let [dx, dy] = [but.x - c.x, but.y - c.y];
      // Le château et le trou barrent le chemin : on les longe
      for (const [ox, oy, r0] of [[FORT.x, FORT.y, 46], [TROU.x, TROU.y, TROU.demi + 4]]) {
        const r = Math.min(r0, Math.max(5, Math.hypot(but.x - ox, but.y - oy) - 3));
        const [ux, uy] = [c.x - ox, c.y - oy];
        const l = Math.hypot(dx, dy) || 1;
        const t = -(ux * dx + uy * dy) / l;
        if (t <= 0 || t > l) continue;
        const [px, py] = [ux + (dx / l) * t, uy + (dy / l) * t];
        if (Math.hypot(px, py) > r) continue;
        // Pile en face : chacun choisit son côté
        const sens = Math.hypot(px, py) < r * 0.55 ? c.sens : Math.sign(ux * dy - uy * dx) || 1;
        const loin = Math.hypot(ux, uy) || 1;
        const dehors = Math.max(0, (r + 1.5 - loin) * 0.5);
        [dx, dy] = [((-uy * sens) / loin + (ux / loin) * dehors) * l, ((ux * sens) / loin + (uy / loin) * dehors) * l];
      }
      // Ils ne se marchent pas dessus
      let [sx, sy] = [0, 0];
      for (const o of this.cavaliers) {
        const l = Math.hypot(c.x - o.x, c.y - o.y);
        if (o !== c && l < 2.6) [sx, sy] = [sx + ((c.x - o.x) / (l + 0.1)) * (2.6 - l), sy + ((c.y - o.y) / (l + 0.1)) * (2.6 - l)];
      }
      const veut = Math.atan2(dy, dx);
      c.cap += Math.max(-3.2 * dt, Math.min(3.2 * dt, Math.atan2(Math.sin(veut - c.cap), Math.cos(veut - c.cap))));
      const contact = d < but.rayon + 1.6;
      const v = contact ? 0 : c.vit;
      c.x += (Math.cos(c.cap) * v + sx * 4) * dt;
      c.y += (Math.sin(c.cap) * v + sy * 4) * dt;
      c.frappe -= dt;
      if (!contact || c.frappe > 0) continue;
      c.frappe = 1.3;
      if (but.rampe >= 0) {
        const { blocs } = parc.rampes[but.rampe];
        const la = Array.from({ length: 32 }, (_, b) => b).filter((b) => (blocs >>> b) & 1);
        if (la.length) this.casser(but.rampe, la[Math.floor(Math.random() * la.length)]);
      } else this.monde.blesser(but.i, but.i >= ENGINS ? 0.34 : 0.035, 'cavalier');
    }
  }
  /** (Hôte) Un engin lui roule dessus. */
  private ecrase(c: Cavalier): boolean {
    const { parc } = this.monde;
    for (let i = 0; i < ENGINS; i++) {
      const m = parc.tous[i];
      const v = m.velocity.length();
      if (parc.etats[i].mort || m.position.z > 2.6 || v < (i < 2 ? 5 : 1.5)) continue;
      const [cs, sn] = [Math.cos(m.heading), Math.sin(m.heading)];
      const [dx, dy] = [c.x - m.position.x, c.y - m.position.y];
      const [a, b] = [Math.abs(dx * cs + dy * sn), Math.abs(-dx * sn + dy * cs)];
      if (a > (i < 2 ? 3 : 6) || b > (i < 2 ? 1.7 : i === 2 ? 2.8 : 5)) continue;
      this.abattre(c, [m.velocity.x, m.velocity.y, 1.6 + v * 0.07], i);
      return true;
    }
    return false;
  }
  private abattre(c: Cavalier, v: number[], i: number): void {
    this.monde.envoyer({ t: 'mort', q: 'c', k: c.id, v, i });
    this.desarconner(c.id, v, i);
  }
  private desarconner(id: number, v: number[], i: number): void {
    const c = this.cavaliers.find((o) => o.id === id);
    if (!c) return;
    this.cavaliers = this.cavaliers.filter((o) => o !== c);
    this.monde.choc('cavalier', new THREE.Vector3(c.x, c.y, 0), c.cap, v, i);
    if (!this.cavaliers.length) this.monde.annoncer('Horde repoussée !');
  }
  /** (Hôte) Le coup de pelle d'un joueur à pied désarçonne les cavaliers devant lui. */
  pelle(at: number[], cap: number): void {
    if (!this.actif || !this.monde.hote()) return;
    for (const c of [...this.cavaliers]) if (Math.hypot(c.x - at[0] - Math.cos(cap) * 1.5, c.y - at[1] - Math.sin(cap) * 1.5) < 2.8) this.abattre(c, [Math.cos(cap) * 8, Math.sin(cap) * 8, 4], -1);
  }
  private sonner(n: number): void {
    this.monde.son.corne();
    this.monde.annoncer(n < 5 ? (n > 1 ? `${n} éclaireurs sortent du château !` : 'Un cavalier sort du château !') : n > 11 ? `GRANDE CHARGE : ${n} cavaliers ! Roulez-leur dessus !` : `${n} cavaliers sortent du château : roulez-leur dessus !`);
  }
  /** Chez tous : ils avancent entre deux messages, et on les entend. */
  private galoper(dt: number): void {
    const hote = this.monde.hote();
    let proche = Infinity;
    for (const c of this.cavaliers) {
      if (!hote) [c.x, c.y] = [c.x + c.vx * dt, c.y + c.vy * dt];
      c.pas += dt * 11;
      proche = Math.min(proche, Math.hypot(c.x - this.oeil.x, c.y - this.oeil.y));
    }
    if (proche < 90 && this.temps - this.quandSabots > 0.13) {
      this.quandSabots = this.temps;
      this.monde.son.sabots(proche, this.cavaliers.length);
    }
  }

  // ---------------------------------------------------------------- réseau
  /** Pour celui qui arrive en cours de siège : qui est encore debout, sans revoir tomber les autres. */
  etat(): string {
    return Array.from(this.vivants).join('');
  }
  prendre(a: string): void {
    if (!this.actif) return;
    const avant = this.archers;
    for (let k = 0; k < this.vivants.length; k++) this.vivants[k] = a[k] === '1' ? 1 : 0;
    if (avant && !this.archers) this.monde.ouvert();
  }
  recevoir(m: Message): void {
    if (!this.actif) return;
    if (m.t === 'tirs') for (const l of m.l as number[][]) this.lancer(l);
    else if (m.t === 'horde') this.sonner(m.n);
    else if (m.t === 'mort') {
      if (m.q === 'a') this.mourir(m.k, m.v, m.i ?? -1);
      else this.desarconner(m.k, m.v, m.i ?? -1);
    } else if (m.t === 'siege') {
      const a = m.a as string;
      for (let k = 0; k < this.vivants.length; k++) if (this.vivants[k] && a[k] === '0') this.mourir(k, [0, 0, 3], -1);
      this.monde.parc.rampes.forEach((r, k) => (r.blocs = m.r[k] >>> 0));
      const avant = new Map(this.cavaliers.map((c) => [c.id, c]));
      this.cavaliers = (m.c as number[][]).map(([id, x, y, cap]) => {
        const c = avant.get(id);
        if (!c || Math.hypot(c.x - x, c.y - y) > 8) return { id, x, y, cap, vx: 0, vy: 0, pas: Math.random() * 6, frappe: 0, vit: hasard(HORDE.vitesse), sens: id % 2 ? 1 : -1, gout: 0 };
        // Il glisse vers sa vraie place en un dixième de seconde
        return Object.assign(c, { vx: (x - c.x) * 8 + c.vx * 0.2, vy: (y - c.y) * 8 + c.vy * 0.2, cap });
      });
      for (const c of this.cavaliers) this.numero = Math.max(this.numero, c.id);
      if (this.cavaliers.length) this.prochaine = this.temps + HORDE.apres[1];
    }
  }

  // ---------------------------------------------------------------- le dessin
  image(): void {
    if (!this.actif) return;
    const [m, q, un, cache] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1), new THREE.Matrix4().makeScale(0, 0, 0)];
    const Z = new THREE.Vector3(0, 0, 1);
    let [a, h, j] = [0, 0, 0];
    ARCHERS.forEach(([x, y, z], k) => {
      if (!this.vivants[k]) return;
      const recul = Math.max(0, this.recharges[k] - TIR.recharge + 0.4) * 0.4;
      this.iArchers.setMatrixAt(a++, m.compose(new THREE.Vector3(x - Math.cos(this.caps[k]) * recul, y - Math.sin(this.caps[k]) * recul, z), q.setFromAxisAngle(Z, this.caps[k]), un));
    });
    for (const c of this.cavaliers) {
      const saute = Math.abs(Math.sin(c.pas)) * 0.22;
      q.setFromEuler(new THREE.Euler(0, Math.sin(c.pas * 2) * 0.05, c.cap, 'ZYX'));
      const corps = new THREE.Matrix4().compose(new THREE.Vector3(c.x, c.y, saute), q, un);
      this.iMontures.setMatrixAt(h++, corps);
      for (const [n, [x, y]] of [[0.72, 0.24], [0.72, -0.24], [-0.72, 0.24], [-0.72, -0.24]].entries())
        this.iJambes.setMatrixAt(j++, m.makeRotationY(Math.sin(c.pas + (n < 2 ? 0 : 2) + (n % 2) * 0.6) * 0.75).setPosition(x, y, 1.1).premultiply(corps));
    }
    const X = new THREE.Vector3(1, 0, 0);
    this.vols.forEach((f, k) => {
      const t = Math.min(this.temps, f.t1) - f.t0;
      // Plantée au sol, elle reste un moment
      if (f.t0 < 0 || this.temps > f.t1 + 5) return this.iFleches.setMatrixAt(k, cache);
      const p = f.p.clone().addScaledVector(f.v, t);
      p.z -= (G / 2) * t * t;
      this.iFleches.setMatrixAt(k, m.compose(p, q.setFromUnitVectors(X, new THREE.Vector3(f.v.x, f.v.y, f.v.z - G * t).normalize()), un));
    });
    for (const [i, n] of [[this.iArchers, a], [this.iMontures, h], [this.iJambes, j], [this.iFleches, FLECHES]] as const) {
      i.count = n;
      i.visible = n > 0;
      i.instanceMatrix.needsUpdate = true;
    }
  }
}
