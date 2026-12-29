// La conduite des voitures : le moteur de conduite des autres jeux (cascade/src/vehicle.js : ressorts, pneus, moteur,
// boîte auto), réglé ici en propulsion : l'arrière chasse un peu quand on accélère en tournant, le frein à main le fait
// partir en dérapage, et avec les gaz et le volant à fond elle tourne sur place (voir tenir()). Ce monde-ci ne
// contient que ce qui arrête une voiture : le sol et son trou, les rampes, le bouclier ; et ses roues portent aussi
// sur les planchers de la tour. cannon a y en haut et z devant : jeu (x, y, z) = cannon (z, x, y).
import * as CANNON from 'cannon-es';
import * as THREE from 'three/webgpu';
// @ts-expect-error : le fichier des autres jeux, en JavaScript
import { Vehicle } from '../../cascade/src/vehicle.js';
import { DEHORS, HALL } from './carte.ts';
import { RAMPE, type Rampe, Remorque, REMORQUE, torsion } from './engins.ts';
import { CHATEAU } from './jeu.ts';
import { boueEn, terreEn } from './nature.ts';
import { Dummy } from './mannequin.ts';
import { REDRESSE } from './modeles.ts';
import { type City, raycast, VOXEL } from './moteur/world.ts';
import { dansLeTrou, PANS, TROU } from './trou.ts';
import { regrouper } from './regrouper.ts';
import { CarMesh } from './voiture3d.ts';
import { type Obstacle, ou } from './obstacles.ts';
import { pleins, profondeur, ZONE } from './zone.ts';

/** La voiture de cascade (cascade/src/physics.js, VEH.car) : mais plus de grip, et un volant plus vif. */
const V = {
  hx: 0.9, hy: 0.33, hz: 2.05, wheelR: 0.36, rest: 0.35, mass: 1000, spawnY: 0.8,
  wheels: [[-0.8, -0.08, 1.32], [0.8, -0.08, 1.32], [-0.8, -0.08, -1.3], [0.8, -0.08, -1.3]],
  grip: 1.75, drive: [0, 1], brakeShare: [1, 0.6], brakeTorque: 2600, handbrake: 4500, antiRoll: 9000, turningCircle: 9.6,
  comHeight: 0.7, tireHeight: 0.42, dragArea: 0.64,
  engine: { torque: 310, idle: 900, max: 7000, brake: 30, inertia: 0.12, gears: [3.2, 2.05, 1.5, 1.16, 0.93], reverse: 3.4, final: 5.8, shiftUp: 6300, shiftDown: 3200 },
};
export const MASSE = V.mass;
/** Ce qui heurte la tour : longueur, largeur, hauteur (m). */
export const TAILLE = [4.2, 1.9, 1.35];
/** Le milieu de la caisse au-dessus du sol, roues posées (m). */
export const ASSIETTE = 0.7;
/** La poussée de la roquette (m/s²) et sa durée (s) ; l'élan donné par une plaque de boost (m/s). */
export const ROQUETTE = { poussee: 17, duree: 3 } as const;
/** « Le jeu du château » : la petite nitro, à chaque niveau acheté : poussée (m/s²), durée (s) ; elle se recharge en `recharge` s. */
export const NITRO = { poussee: [0, 9, 13], duree: [0, 1.3, 2.2], recharge: 7 } as const;
/**
 * Le dérapage du château, comme dans un jeu de kart : après combien de temps (s) chaque palier, combien de temps pousse
 * le turbo (s), sa force (m/s²), et l'allure où il ne pousse plus (m/s). `angle` : de combien elle se met de travers
 * (rad), volant à contre, lâché ou braqué ; `vire` : de combien sa route tourne (rad/s), pareil. `mou` : la charge
 * quand on ne braque pas vers l'intérieur ; `appui` : après Espace, le temps (s) pour tourner ; `repos` : entre deux
 * dérapages (s) ; `rate` : l'élan gardé si on lâche avant la première flamme.
 */
export const DERAPAGE = { paliers: [0.7, 1.5, 2.5], duree: [0.5, 0.85, 1.3], poussee: [9, 14, 17], plafond: 44, mou: 0.4, appui: 0.3, repos: 0.35, rate: 0.9, angle: [0.36, 0.52, 0.68], vire: [0.22, 0.72, 1.3] } as const;
export const ELAN = 13;
/** Le petit saut (touche A) : l'élan vers le haut (m/s), et au sol, avant de resauter (s). */
export const SAUT = { haut: 4.9, repos: 0.45 } as const;
/**
 * Les pouvoirs de la barre spéciale. Le salto : un tour (s), l'élan vers le haut, vers l'avant et de côté (m/s). La visée :
 * le temps pour choisir (s), à quelle allure elle tourne (rad/s), et l'allure au départ (m/s). Le giga boost : combien de
 * temps (s), sa poussée (m/s²). `plafond` : l'allure qu'aucun ne dépasse (m/s).
 */
export const SPECIAL = { duree: 0.62, haut: 5.6, avant: 18, cote: 13, viser: 3, tourne: 2.4, depart: 42, giga: 1.5, apresVisee: 1, poussee: 48, plafond: 54 } as const;

/** Les propulseurs d'air : ce que donne une bouffée (m/s), le temps entre deux (s), combien par saut. */
export const JET = { cote: 2.1, haut: 1.7, repos: 0.24, combien: 10 } as const;

const [G_VOITURE, G_FIXE, G_RAMPE, G_BOUCLIER] = [1, 8, 16, 32];
const versCannon = (p: { x: number; y: number; z: number }) => new CANNON.Vec3(p.y, p.z, p.x);

/** Le sol, les rampes et le bouclier, pour les voitures. */
export class Circuit {
  readonly world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
  bouclier!: CANNON.Body;
  /** Le sol est gelé (hors des rampes). */
  glace = false;
  /** Au-dessus de la rivière, plus de sol : elle tombe à l'eau. */
  private eau = false;
  noyer(oui: boolean): void {
    if (oui === this.eau) return;
    this.eau = oui;
    for (const s of this.sols) {
      s.position.y += oui ? -500 : 500;
      s.aabbNeedsUpdate = true;
      s.updateAABB();
    }
  }
  /** La voiture est déjà dans le bouclier : il la laisse sortir. */
  dedans = false;
  private murs: CANNON.Body[] = [];
  private sols: CANNON.Body[] = [];
  private obstacles: { corps: CANNON.Body; o: Obstacle }[] = [];
  city: City | null = null;
  private readonly rampes: { corps: CANNON.Body; rampe: Rampe; cle: string; blocs: number }[] = [];

  /** La remorque que tire cette voiture : elle ne la gêne pas. La dernière rampe trouvée sous elle. */
  sans: Rampe | null = null;
  sous: Rampe | null = null;
  constructor(rampes: Rampe[]) {
    const w = this.world;
    w.broadphase = new CANNON.SAPBroadphase(w);
    w.allowSleep = false;
    w.defaultContactMaterial.friction = 0.25;
    w.defaultContactMaterial.restitution = 0.15;
    (w.solver as CANNON.GSSolver).iterations = 10;
    this.niveau([], false);
    for (const rampe of rampes) {
      const corps = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, collisionFilterGroup: G_RAMPE, collisionFilterMask: G_VOITURE });
      this.world.addBody(corps);
      this.rampes.push({ corps, rampe, cle: '', blocs: -1 });
    }
  }
  /** La forme d'une rampe : le plan incliné, son dos et ses flancs ; abîmée, un morceau par suite de blocs dans chaque rangée. */
  private former(corps: CANNON.Body, blocs: number, vrille: boolean, taille: Rampe['taille']): void {
    for (const s of [...corps.shapes]) corps.removeShape(s);
    const [L, l, H] = [taille.long, taille.large, taille.haut];
    if (vrille) {
      // Pour qui arrive par le côté, un mur ; dans l'axe, la voiture suit le ruban (voir vriller())
      for (let i = 0; i < 8; i++) {
        if (!((blocs >>> (4 * i)) & 15)) continue;
        const s = (i + 0.5) / 8;
        const [w, h] = [(l / 2) * Math.cos(torsion(s)) + 0.25, s * H + 0.1];
        corps.addShape(new CANNON.Box(new CANNON.Vec3(w, h / 2, L / 16)), versCannon({ x: (s - 0.5) * L, y: 0, z: h / 2 }));
      }
      return;
    }
    if (blocs === 0xffffffff) {
      const coins = [
        [-L / 2, -l / 2, 0], [L / 2, -l / 2, 0], [L / 2, l / 2, 0], [-L / 2, l / 2, 0], [L / 2, -l / 2, H], [L / 2, l / 2, H],
      ].map(([x, y, z]) => versCannon({ x, y, z }));
      corps.addShape(new CANNON.ConvexPolyhedron({ vertices: coins, faces: [[0, 3, 2, 1], [0, 4, 5, 3], [1, 2, 5, 4], [0, 1, 4], [3, 5, 2]] }));
      return;
    }
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 8; i++) {
        if (!((blocs >>> (i * 4 + j)) & 1)) continue;
        let fin = i + 1;
        while (fin < 8 && (blocs >>> (fin * 4 + j)) & 1) fin++;
        const [u0, u1, v0, v1] = [(i / 8 - 0.5) * L, (fin / 8 - 0.5) * L, (j / 4 - 0.5) * l, ((j + 1) / 4 - 0.5) * l];
        const [h0, h1, b] = [(i / 8) * H, (fin / 8) * H, -0.6];
        // (Chaque morceau autour de son propre milieu : cannon le veut)
        const m = { x: (u0 + u1) / 2, y: (v0 + v1) / 2, z: (b + (h0 + h1) / 2) / 2 };
        const coins = [[u0, v0, b], [u1, v0, b], [u1, v1, b], [u0, v1, b], [u0, v0, h0], [u1, v0, h1], [u1, v1, h1], [u0, v1, h0]].map(([x, y, z]) => versCannon({ x: x - m.x, y: y - m.y, z: z - m.z }));
        corps.addShape(new CANNON.ConvexPolyhedron({ vertices: coins, faces: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [3, 0, 4, 7]] }), versCannon(m));
        i = fin;
      }
  }
  private fixe(taille: number[], au: number[], cap = 0): CANNON.Body {
    const b = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, collisionFilterGroup: G_FIXE, collisionFilterMask: G_VOITURE });
    b.addShape(new CANNON.Box(new CANNON.Vec3(taille[1] / 2, taille[2] / 2, taille[0] / 2)));
    b.position.set(au[1], au[2], au[0]);
    b.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), cap);
    this.world.addBody(b);
    return b;
  }
  /** Le sol, autour du trou de ce terrain (bouché tant qu'il est fermé). */
  creuser(): void {
    for (const s of this.sols) this.world.removeBody(s);
    this.eau = false;
    this.sols = PANS.dalles(420).map(([x0, y0, x1, y1]) => this.fixe([x1 - x0, y1 - y0, 6], [(x0 + x1) / 2, (y0 + y1) / 2, -3]));
    for (const { x, y, cap, long, large } of PANS.coins()) this.sols.push(this.fixe([long, large, 6], [x, y, -3], cap));
    if (!TROU.ouvert) this.sols.push(this.fixe([2 * PANS.demi, 2 * PANS.demi, 6], [TROU.x, TROU.y, -3]));
  }
  /** Le bouclier (un cube, ou quatre faces percées et un toit) et les obstacles de ce niveau. */
  niveau(obstacles: Obstacle[], glace: boolean): void {
    this.glace = glace;
    this.creuser();
    // Les murs du hall (ou le bout du terrain)
    for (const m of this.murs) this.world.removeBody(m);
    const mur = HALL.demi;
    this.murs = [-1, 1].flatMap((s) => [this.fixe([4, 2 * mur, 60], [s * (mur + 2), 0, 30]), this.fixe([2 * mur, 4, 60], [0, s * (mur + 2), 30])]);
    if (this.bouclier) this.world.removeBody(this.bouclier);
    const b = (this.bouclier = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, collisionFilterGroup: G_BOUCLIER, collisionFilterMask: G_VOITURE }));
    const [l, h] = [ZONE.x1 - ZONE.x0, ZONE.haut];
    const boite = (t: number[], au: number[]) => b.addShape(new CANNON.Box(new CANNON.Vec3(t[1] / 2, t[2] / 2, t[0] / 2)), new CANNON.Vec3(au[1], au[2], au[0]));
    if (ZONE.sorte !== 'cage') boite([l, l, h], [0, 0, h / 2]);
    else {
      boite([l, l, 0.8], [0, 0, h - 0.4]);
      for (const [a0, a1, z0, z1] of pleins())
        for (const s of [-1, 1]) {
          boite([0.8, a1 - a0, z1 - z0], [s * (l / 2 - 0.4), (a0 + a1) / 2, (z0 + z1) / 2]);
          boite([a1 - a0, 0.8, z1 - z0], [(a0 + a1) / 2, s * (l / 2 - 0.4), (z0 + z1) / 2]);
        }
    }
    b.position.set((ZONE.y0 + ZONE.y1) / 2, ZONE.bas, (ZONE.x0 + ZONE.x1) / 2);
    this.world.addBody(b);
    for (const o of this.obstacles) this.world.removeBody(o.corps);
    this.obstacles = obstacles.map((o) => ({ o, corps: this.fixe(o.taille, [o.x, o.y, o.taille[2] / 2], o.cap) }));
  }
  /** Les rampes sont où la grue les a mises ; en l'air, elles ne gênent pas. */
  suivre(): void {
    const b = this.bouclier;
    b.position.y = ZONE.bas;
    b.velocity.y = ZONE.vz;
    b.aabbNeedsUpdate = true;
    b.updateAABB();
    for (const { o, corps } of this.obstacles) {
      if (!o.course) continue;
      const [x, y, vx, vy] = ou(o);
      corps.position.set(y, o.taille[2] / 2, x);
      corps.velocity.set(vy, 0, vx);
      corps.aabbNeedsUpdate = true;
      corps.updateAABB();
    }
    for (const r of this.rampes) {
      const p = r.rampe.position;
      if (r.blocs !== r.rampe.blocs) {
        r.blocs = r.rampe.blocs;
        r.cle = '';
        this.former(r.corps, r.blocs, r.rampe.vrille, r.rampe.taille);
      }
      const cle = `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(1)},${r.rampe.heading.toFixed(3)},${r.rampe === this.sans}`;
      if (cle === r.cle) continue;
      r.cle = cle;
      r.corps.position.copy(p.z > 0.3 || r.rampe === this.sans ? new CANNON.Vec3(0, -500, 0) : versCannon(p));
      r.corps.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), r.rampe.heading);
      r.corps.aabbNeedsUpdate = true;
      r.corps.updateAABB();
    }
  }
  /**
   * La hauteur de rampe (m) sous les deux essieux d'une voiture engagée dessus, ou null. Au bout, la pente se
   * prolonge pour l'essieu avant tant que l'arrière la touche : la voiture décolle droit.
   */
  sousEssieux(p: THREE.Vector3, cap: number): [number, number] | null {
    for (const { rampe } of this.rampes) {
      const r = rampe.position;
      if (rampe === this.sans || rampe.vrille || r.z > 0.3 || Math.hypot(p.x - r.x, p.y - r.y) > rampe.taille.long) continue;
      const [c, s] = [Math.cos(rampe.heading), Math.sin(rampe.heading)];
      const [dx, dy] = [p.x - r.x, p.y - r.y];
      const [u, v] = [dx * c + dy * s, -dx * s + dy * c];
      if (Math.abs(v) > rampe.taille.large / 2 + 0.6) continue;
      const a = 1.31 * Math.cos(cap - rampe.heading);
      if (!rampe.porte(u, v, a)) continue;
      const h = (w: number) => Math.max(0, (w + rampe.taille.long / 2) * rampe.pente);
      if (Math.min(u + a, u - a) > rampe.taille.long / 2 || Math.max(u + a, u - a) < -rampe.taille.long / 2) continue;
      const l: [number, number] = [h(u + a), h(u - a)];
      if (p.z < (l[0] + l[1]) / 2 - 0.9) continue;
      this.sous = rampe;
      return l;
    }
    return null;
  }
  /** La rampe vrillée où une voiture s'engage de face : où elle en est (m, de son milieu), sinon null. */
  entreeVrille(p: THREE.Vector3, cap: number, v: number): { rampe: Rampe; u: number; v: number } | null {
    if (v < 3.5 || p.z > 0.6) return null;
    for (const { rampe } of this.rampes) {
      if (!rampe.vrille || !rampe.blocs || rampe.position.z > 0.3 || Math.cos(cap - rampe.heading) < 0.8) continue;
      const [u, w] = rampe.local(p.x, p.y);
      if (Math.abs(w) < 1.9 && u > -RAMPE.long / 2 - 2.4 - v * 0.02 && u < -RAMPE.long / 2 + 0.4) return { rampe, u, v: w };
    }
    return null;
  }
  /** Le rayon d'une roue : le monde cannon, puis les planchers et les murs encore debout de la tour. */
  raycastClosest(de: CANNON.Vec3, a: CANNON.Vec3, options: CANNON.RayOptions, r: CANNON.RaycastResult): boolean {
    this.world.raycastClosest(de, a, { ...options, collisionFilterMask: G_FIXE | G_RAMPE | (this.dedans ? 0 : G_BOUCLIER) }, r);
    if (!this.city || !this.presDunMur(this.city, de.z, de.x)) return r.hasHit;
    const d = a.vsub(de);
    const long = d.length();
    const h = raycast(this.city, [de.z, de.x, de.y], [d.z / long, d.x / long, d.y / long], r.hasHit ? r.distance : long);
    if (!h || h.voxel < 0 || h.t <= 0 || h.normal[2] < 0.5) return r.hasHit;
    r.hasHit = true;
    r.distance = h.t;
    r.hitPointWorld.set(de.x + (d.x / long) * h.t, de.y + (d.y / long) * h.t, de.z + (d.z / long) * h.t);
    r.hitNormalWorld.set(h.normal[1], h.normal[2], h.normal[0]);
    r.body = null;
    return true;
  }
  private presDunMur(city: City, x: number, y: number): boolean {
    if (!DEHORS) return Math.abs(y) <= 50 && Math.abs(x) <= 36;
    return city.buildings.some((b) => x > b.x0 * VOXEL - 1 && x < (b.x0 + b.w) * VOXEL + 1 && y > b.y0 * VOXEL - 1 && y < (b.y0 + b.d) * VOXEL + 1);
  }
}

export interface Pilotage {
  gaz: number;
  tourne: number;
  frein: boolean;
}
interface Controleur {
  simulate(inp: object, dt: number): void;
  surface: number;
  reset(): void;
  skid(): number;
  frontSteer(): number;
  rpm: number;
  gear: number;
  brake: number;
  speedForward: number;
  wheels: { isGrounded: boolean; shownAngularVelocity: number }[];
}

export class Voiture {
  readonly object = new THREE.Group();
  /** Le point au sol sous son milieu ; sa vitesse à plat ; sa vitesse verticale. */
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector2();
  vz = 0;
  heading = 0;
  yawRate = 0;
  readonly q = new THREE.Quaternion();
  steer = 0;
  skid = 0;
  revs = 0;
  gear = 1;
  roll = 0;
  auSol = true;
  freine = false;
  /** Roquette sur le toit : le carburant qui reste (s), 0 sans roquette ; allumée ou non. */
  roquette = 0;
  allumee = false;
  /** Ce que donne la nitro ou la roquette (m/s²) ; ce que pousse la synergie, et jusqu'à quelle allure (m/s). */
  poussee: number = ROQUETTE.poussee;
  synergie = 0;
  plafond = 40;
  /** Le dérapage : depuis quand il charge (s), les étincelles gagnées (0 à 3), le turbo qui reste (s), son niveau. */
  private charge = 0;
  /** De quel côté elle dérape (1 : à gauche, -1 : à droite, 0 : non), tant qu'Espace est tenu. */
  private kart = 0;
  /** Depuis quand Espace est tenu (s), le repos qui reste avant de pouvoir redéraper (s), son élan au pas d'avant. */
  private appui = 0;
  private repos = 0;
  private readonly elan = new THREE.Vector2();
  /** Ce qu'on voit chez tous : 0, rien ; 1 et 2, elle dérape à gauche ou à droite ; 3, Espace sans tourner. */
  patin = 0;
  /** Pour l'œil seulement : le petit bond au départ (0 à 1), la caisse qui se couche (rad). */
  bond = 0;
  couche = 0;
  etincelle = 0;
  /** La charge sans marche d'escalier, de 0 à 3 (seulement chez celui qui conduit). */
  get jauge(): number {
    const p = [0, ...DERAPAGE.paliers];
    return this.etincelle > 2 ? 3 : this.etincelle + (this.charge - p[this.etincelle]) / (p[this.etincelle + 1] - p[this.etincelle]);
  }
  turbo = 0;
  niveauTurbo = 0;
  /** Le pouvoir en cours : 0 aucun, 1 salto avant, 2 arrière, 3 à gauche, 4 à droite, 7 elle vise, 8 giga boost ; un court instant, 5 : elle saute. */
  salto = 0;
  private saltoReste = 0;
  /** Ce qu'il reste à viser, et de giga boost (s). */
  vise = 0;
  giga = 0;
  /** Depuis quand elle a sauté (s) ; avant de resauter (s) ; son salto a déjà cogné ; il est fini depuis (s) ; les appuis déjà vus. */
  private readonly bondir = { depuis: 99, dusol: false, repos: 0, touche: false, fini: 99, saut: undefined as number | undefined, special: undefined as number | undefined, tenu: 0 };
  /** Pour l'œil seulement : le salto dessiné (lequel, où il en est de 0 à 1), et de combien il la soulève (m). */
  readonly tour = { quoi: 0, u: 0 };
  leve = 0;
  /** Prise dans la glace : 0 (non) à 1 (elle se traîne). */
  gel = 0;
  /** Sur la rampe vrillée : laquelle, où (m), à quelle allure (m/s). */
  private ruban: { rampe: Rampe; u: number; v: number; vit: number } | null = null;
  /** Où en est le dérapage : 0, elle accroche ; 1, elle glisse. */
  derive = 0;
  readonly corps: CANNON.Body;
  /** Elle vient de cogner le bouclier (m/s). */
  cogne = 0;
  private engagee = false;
  private tremplin: Remorque | null = null;
  /** Elle vient de décoller d'une remorque. */
  saute = false;
  private readonly circuit: Circuit;
  private readonly controle: Controleur;
  readonly mesh: InstanceType<typeof CarMesh>;
  private readonly pilote: Dummy;
  private readonly fusee: THREE.Group;
  private readonly avant = new THREE.Vector3();
  private readonly qAvant = new THREE.Quaternion();
  private readonly vu = { p: new THREE.Vector3(), v: new THREE.Vector2() };

  constructor(circuit: Circuit, couleur: number, id: number) {
    this.circuit = circuit;
    const b = (this.corps = new CANNON.Body({ mass: V.mass, angularDamping: 0.08, linearDamping: 0.005, collisionFilterGroup: G_VOITURE, collisionFilterMask: G_FIXE | G_RAMPE | G_BOUCLIER }));
    b.addShape(new CANNON.Box(new CANNON.Vec3(V.hx, 0.28, V.hz)), new CANNON.Vec3(0, 0.13, 0));
    b.addShape(new CANNON.Box(new CANNON.Vec3(0.78, 0.25, 1)), new CANNON.Vec3(0, 0.66, -0.2));
    b.addEventListener('collide', (e: { body: CANNON.Body; contact: CANNON.ContactEquation }) => {
      if (e.body === circuit.bouclier) this.cogne = Math.max(this.cogne, Math.abs(e.contact.getImpactVelocityAlongNormal()));
    });
    circuit.world.addBody(b);
    this.controle = new Vehicle(circuit, b, V) as Controleur;
    this.mesh = new CarMesh(this.object, { hex: couleur }, id);
    this.mesh.group.quaternion.copy(REDRESSE);
    this.pilote = new Dummy(this.mesh.group, id, '');
    this.pilote.pose('sit', 0, 0, true);
    this.pilote.group.position.set(0.42, -0.05, 0);
    this.pilote.group.visible = false;
    this.fusee = roquette3D();
    this.fusee.position.set(-0.45, 0, 1.36);
    this.object.add(this.fusee);
  }
  /** Vue de l'intérieur : le mannequin du conducteur s'efface. */
  set interieur(oui: boolean) {
    this.dansLaVoiture = oui;
    this.mesh.dedans(oui);
  }
  private dansLaVoiture = false;
  set conducteur(la: boolean) {
    this.pilote.group.visible = la && !this.dansLaVoiture;
  }
  get forward(): THREE.Vector2 {
    return new THREE.Vector2(Math.cos(this.heading), Math.sin(this.heading));
  }
  get speed(): number {
    return this.velocity.dot(this.forward);
  }
  place(x: number, y: number, cap: number, z = 0): void {
    const b = this.corps;
    b.position.copy(versCannon({ x, y, z: z + ASSIETTE }));
    b.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), cap);
    b.velocity.setZero();
    b.angularVelocity.setZero();
    b.force.setZero();
    b.torque.setZero();
    this.controle.reset();
    this.cogne = this.derive = this.salto = this.saltoReste = this.vise = this.giga = 0;
    Object.assign(this.bondir, { depuis: 99, dusol: false, repos: 0, touche: false, fini: 99 });
    this.tour.quoi = 0;
    this.ruban = null;
    this.lire();
    this.avant.copy(this.position);
    this.qAvant.copy(this.q);
  }
  lancer(vx: number, vy: number, vz = 0): void {
    this.corps.velocity.set(vy, vz, vx);
    this.lire();
  }
  /** Du monde cannon vers le jeu. */
  private lire(): void {
    const { position: p, quaternion: q, velocity: v, angularVelocity: w } = this.corps;
    this.position.set(p.z, p.x, p.y - ASSIETTE);
    this.q.set(q.z, q.x, q.y, q.w);
    this.velocity.set(v.z, v.x);
    this.vz = v.y;
    this.yawRate = w.y;
    const f = new THREE.Vector3(1, 0, 0).applyQuaternion(this.q);
    if (Math.hypot(f.x, f.y) > 0.05) this.heading = Math.atan2(f.y, f.x);
    this.vu.p.copy(this.position);
    this.vu.v.copy(this.velocity);
  }
  /** Ce que le jeu a changé (un choc, la limite du terrain) passe dans le monde cannon. */
  ecrire(): void {
    const { position: p, velocity: v } = this.corps;
    p.z += this.position.x - this.vu.p.x;
    p.x += this.position.y - this.vu.p.y;
    p.y += this.position.z - this.vu.p.z;
    v.z += this.velocity.x - this.vu.v.x;
    v.x += this.velocity.y - this.vu.v.y;
    this.vu.p.copy(this.position);
    this.vu.v.copy(this.velocity);
  }
  /** Prête à avancer d'un pas : la conduite (gaz, volant, frein à main), la roquette. */
  piloter(dt: number, k: Pilotage, conduite: boolean): void {
    // (Au château, Espace gaz à fond sans déraper ne fait pas glisser : elle accroche)
    const lancee = CHATEAU && conduite && k.frein && k.gaz > 0 && this.speed > 9;
    this.ecrire();
    const b = this.corps;
    if (this.vriller(dt, k)) return;
    if (this.viser(dt, k)) return;
    this.tournoyer(dt);
    // Engagée sur une rampe, seules ses roues la touchent ; par le côté ou par derrière, c'est un mur
    const loin = new THREE.Vector3(this.position.x + this.velocity.x * 0.05, this.position.y + this.velocity.y * 0.05, this.position.z);
    const etait = this.engagee;
    this.engagee = !!(this.circuit.sousEssieux(this.position, this.heading) ?? this.circuit.sousEssieux(loin, this.heading));
    // Elle quitte la mini-rampe d'une remorque : un petit saut, le même qu'elle soit garée ou en train de rouler
    if (this.engagee) this.tremplin = this.circuit.sous instanceof Remorque ? this.circuit.sous : null;
    else if (etait && this.tremplin && this.position.z > 0.7) {
      const r = this.tremplin;
      const v = this.velocity.x * Math.cos(r.heading) + this.velocity.y * Math.sin(r.heading);
      const plus = Math.sqrt(2 * 9.82 * Math.max(0.1, REMORQUE.saut - this.position.z));
      if (v > 4) {
        b.velocity.y = Math.min(plus, v * r.pente * (CHATEAU ? 1.45 : 1));
        // En l'air, le nez redescend juste ce qu'il faut pour retomber sur ses roues
        b.angularVelocity.copy(b.quaternion.vmult(new CANNON.Vec3(1, 0, 0)).scale((0.32 * 9.82) / (2 * b.velocity.y + 1)));
      }
      r.tremble = 0.5;
      this.saute = true;
      this.tremplin = null;
    }
    // Au-dessus du bouclier (ou déjà dedans) : il ne porte pas, elle passe au travers
    this.circuit.dedans = profondeur(this.position.x, this.position.y) > 0 || (this.position.z > ZONE.bas + ZONE.haut - 0.4 && profondeur(this.position.x, this.position.y, 4) > 0);
    b.collisionFilterMask = (this.engagee ? G_FIXE : G_FIXE | G_RAMPE) | (this.circuit.dedans ? 0 : G_BOUCLIER);
    if (CHATEAU) this.deraper(dt, k, conduite);
    if (lancee && !this.kart) k = { ...k, frein: false };
    const glace = this.glisse;
    // (La terre du château glisse un peu plus que l'herbe, et la boue bien plus)
    this.controle.surface = glace ? 0.36 : this.kart ? 0.2 : (1 - 0.5 * this.derive) * (DEHORS ? 1 - Math.max(0.2 * terreEn(this.position.x, this.position.y), 0.42 * boueEn(this.position.x, this.position.y)) : 1);
    this.controle.simulate({ th: k.gaz * (1 - 0.6 * this.gel), brake: 0, hand: k.frein ? ((k.gaz > 0 || this.kart) && conduite ? 0 : 1) : 0, steer: k.tourne, idleBrake: k.gaz === 0 && !k.frein ? (conduite ? 70 : 900) : 0, neutral: !conduite }, dt);
    this.tenir(dt, k);
    // La glace colle aux roues : elle n'avance presque plus
    if (this.gel > 0 && this.auSol) {
      const trop = Math.max(0, 1 - (34 - 24 * this.gel) / Math.max(1, this.velocity.length()));
      const f = 1 - trop * (1 - Math.exp(-dt * 2.6));
      b.velocity.x *= f;
      b.velocity.z *= f;
    }
    if (this.allumee && this.roquette > 0) {
      this.roquette = Math.max(0, this.roquette - dt);
      const f = b.quaternion.vmult(new CANNON.Vec3(0, 0, 1));
      f.y = Math.max(0, f.y);
      b.velocity.vadd(f.scale(this.poussee * dt), b.velocity);
    }
    if (this.synergie && k.gaz > 0 && this.auSol && this.velocity.length() < this.plafond) b.velocity.vadd(b.quaternion.vmult(new CANNON.Vec3(0, 0, 1)).scale(this.synergie * dt), b.velocity);
    if (CHATEAU) this.charger(dt, k);
  }
  /** Espace et le volant braqué ensemble : elle part de ce côté et y reste jusqu'à ce qu'on lâche. */
  private deraper(dt: number, k: Pilotage, conduite: boolean): void {
    const v = this.velocity.length();
    this.repos = Math.max(0, this.repos - dt);
    this.appui = k.frein && !this.repos ? this.appui + dt : 0;
    // Un mur : la charge est perdue
    if (this.kart && (this.elan.length() - v > 5 || this.elan.dot(this.velocity) < 0)) {
      this.kart = this.charge = this.etincelle = 0;
      this.repos = DERAPAGE.repos;
    }
    this.elan.copy(this.velocity);
    const tient = conduite && k.frein && k.gaz >= 0 && !this.renversee && this.gel < 0.5;
    if (!tient || this.engagee || (this.auSol && v < 4.5)) this.kart = 0;
    else if (!this.kart && this.auSol && this.speed > 7 && k.gaz > 0 && Math.abs(k.tourne) >= 0.5 && this.appui > 0 && this.appui <= DERAPAGE.appui) this.kart = Math.sign(k.tourne);
    this.patin = this.kart ? (this.kart > 0 ? 1 : 2) : tient && this.auSol && (v > 2 || k.gaz > 0) && !this.repos && (k.gaz === 0 || v < 9 || this.appui <= DERAPAGE.appui) ? 3 : 0;
  }
  /** Le dérapage lui-même : pas de vraie glisse, sa route tourne et son nez reste en travers, à un angle facile à tenir. */
  private glisserEnKart(dt: number, k: Pilotage, v: number): void {
    const b = this.corps;
    const s = this.kart;
    // (-1 : volant à contre, elle élargit ; 1 : braqué, elle serre)
    const dose = (l: readonly number[]) => (k.tourne * s < 0 ? l[1] + (l[0] - l[1]) * -k.tourne * s : l[1] + (l[2] - l[1]) * k.tourne * s);
    const vire = s * Math.min(dose(DERAPAGE.vire), 32 / Math.max(1, v));
    const route = Math.atan2(b.velocity.x, b.velocity.z) + vire * dt;
    // Elle garde son élan : lente elle reprend, vite elle ne perd presque rien
    const pousse = k.gaz > 0 ? (v < 16 ? 7 : v < 24 ? 1.5 : -3) : -6;
    const vite = Math.max(0, v + pousse * dt);
    b.velocity.x = Math.sin(route) * vite;
    b.velocity.z = Math.cos(route) * vite;
    const f = b.quaternion.vmult(new CANNON.Vec3(0, 0, 1));
    const ecart = route + s * dose(DERAPAGE.angle) - Math.atan2(f.x, f.z);
    const tourne = vire + Math.max(-7, Math.min(7, Math.atan2(Math.sin(ecart), Math.cos(ecart)) * 11));
    b.angularVelocity.y += (tourne - b.angularVelocity.y) * (1 - Math.exp(-dt * 30));
    this.derive = 1;
  }
  /** Tenu, le dérapage gagne des paliers ; dès qu'on lâche Espace, ils partent en turbo. */
  private charger(dt: number, k: Pilotage): void {
    const b = this.corps;
    if (this.turbo > 0) {
      this.turbo = Math.max(0, this.turbo - dt);
      const f = b.quaternion.vmult(new CANNON.Vec3(0, 0, 1));
      f.y = Math.max(0, f.y);
      const reste = Math.max(0, Math.min(1, (DERAPAGE.plafond - this.velocity.length()) / 6));
      b.velocity.vadd(f.scale(DERAPAGE.poussee[this.niveauTurbo - 1] * reste * dt), b.velocity);
      if (!this.turbo) this.niveauTurbo = 0;
    }
    if (this.kart) {
      // Il faut braquer vers l'intérieur du virage : sinon, elle charge bien plus lentement
      if (this.auSol) this.charge += dt * (k.tourne * this.kart >= 0.5 ? 1 : DERAPAGE.mou);
      this.etincelle = DERAPAGE.paliers.filter((t) => this.charge > t).length;
      return;
    }
    if (!this.charge) return;
    if (this.etincelle && k.gaz >= 0 && this.velocity.length() > 5) {
      [this.niveauTurbo, this.turbo] = [this.etincelle, DERAPAGE.duree[this.etincelle - 1]];
      this.derive = 0.1;
    } else if (!this.etincelle && this.auSol && !this.engagee) {
      b.velocity.x *= DERAPAGE.rate;
      b.velocity.z *= DERAPAGE.rate;
    }
    this.repos = DERAPAGE.repos;
    this.charge = this.etincelle = 0;
  }
  /** Une chaîne accrochée à l'arrière tire vers (dx, dy) (unitaire), de `a` m/s² : de travers, elle fait pivoter la voiture. */
  tirer(dx: number, dy: number, a: number, dt: number): void {
    this.ecrire();
    const b = this.corps;
    b.velocity.x += dy * a * dt;
    b.velocity.z += dx * a * dt;
    const [rx, ry] = [-2 * Math.cos(this.heading), -2 * Math.sin(this.heading)];
    b.angularVelocity.y += Math.max(-14, Math.min(14, (rx * dy - ry * dx) * a * 0.24)) * dt;
  }
  /** Dans l'aspiration d'une autre voiture (0 à 1). */
  aspire = 0;
  /** Sur la rampe vrillée, elle suit le ruban comme sur un rail, et s'envole couchée sur le flanc. */
  private vriller(dt: number, k: Pilotage): boolean {
    if (!this.ruban) {
      const la = this.circuit.entreeVrille(this.position, this.heading, this.speed);
      if (la) this.ruban = { ...la, vit: this.speed };
    }
    const r = this.ruban;
    if (!r) return false;
    const b = this.corps;
    const L = RAMPE.long;
    r.vit += (k.gaz * 7 * (1 - 0.6 * this.gel) - 1.2 + (this.allumee && this.roquette > 0 ? this.poussee : 0)) * dt;
    if (this.allumee) this.roquette = Math.max(0, this.roquette - dt);
    r.v = Math.max(-1.3, Math.min(1.3, r.v * Math.exp(-dt * 1.5) + k.tourne * 1.4 * dt));
    r.u += (r.vit * dt) / Math.hypot(1, r.rampe.pente);
    const s = r.u / L + 0.5;
    // Au bout, à l'arrêt, ou plus rien dessous : elle est lâchée comme elle est
    const trou = s > 0.05 && s < 1 && !r.rampe.la(r.u, r.v - 0.6) && !r.rampe.la(r.u, r.v + 0.6);
    const fin = s >= 1.06 || r.vit < 2 || trou || r.rampe.position.z > 0.3;
    const a = torsion(s);
    const pente = Math.atan(r.rampe.pente) * Math.max(0, Math.min(1, (r.u + L / 2 + 1.5) / 3));
    const Z = new THREE.Vector3(0, 0, 1);
    const q = new THREE.Quaternion().setFromAxisAngle(Z, r.rampe.heading).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -pente)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a));
    const [x, y, z] = r.rampe.surface(r.u, r.v);
    const p = new THREE.Vector3(x, y, z).applyAxisAngle(Z, r.rampe.heading).add(r.rampe.position).addScaledVector(new THREE.Vector3(0, 0, 1).applyQuaternion(q), ASSIETTE);
    const f = new THREE.Vector3(1, 0, 0).applyQuaternion(q).multiplyScalar(r.vit);
    b.position.copy(versCannon(p));
    b.quaternion.set(q.y, q.z, q.x, q.w);
    b.velocity.copy(versCannon(f));
    b.angularVelocity.setZero();
    b.collisionFilterMask = 0;
    this.engagee = false;
    this.derive = 0;
    this.lire();
    if (fin) this.ruban = null;
    return true;
  }
  /** La touche de saut (`appuis` : combien de fois, en tout). Rend 1 : elle saute, -1 : interdit ici, 0 : rien. */
  sauter(dt: number, appuis: number | undefined, interdit: () => boolean): number {
    const s = this.bondir;
    const appui = appuis !== undefined && s.saut !== undefined && appuis > s.saut;
    s.saut = appuis;
    s.depuis += dt;
    s.fini += dt;
    s.repos = Math.max(0, s.repos - dt);
    if (this.auSol && s.dusol && s.depuis > 0.15) {
      s.repos = SAUT.repos;
      s.dusol = false;
    }
    if (!appui || !this.auSol || s.depuis < 0.15 || s.repos || this.engagee || !this.peutBondir) return 0;
    if (interdit()) return -1;
    this.ecrire();
    const v = this.corps.velocity;
    v.y = Math.max(0, v.y) + SAUT.haut;
    s.depuis = 0;
    s.dusol = true;
    [this.salto, this.saltoReste] = [5, 0.15];
    this.lire();
    return 1;
  }
  get peutBondir(): boolean {
    return !this.renversee && !this.ruban && this.gel <= 0.5 && !this.vise;
  }
  /**
   * La touche du pouvoir (`appuis` : combien de fois en tout, `tenue` : encore enfoncée). `quoi` : 0 salto, 1 visée, 2 giga
   * boost. Pendant la visée, on part en lâchant la touche si on l'a gardée, sinon en rappuyant. Rend vrai s'il démarre.
   */
  special(dt: number, k: Pilotage, appuis: number | undefined, tenue: boolean, quoi: number): boolean {
    const s = this.bondir;
    const appui = appuis !== undefined && s.special !== undefined && appuis > s.special;
    s.special = appuis;
    if (this.vise) {
      const long = s.tenu > 0.3;
      s.tenu = tenue && s.tenu >= 0 ? s.tenu + dt : long ? s.tenu : -1;
      this.vise = Math.max(0, this.vise - dt);
      if (appui || !this.vise || (long && !tenue) || appuis === undefined) this.partir();
      return false;
    }
    if (!appui || !this.peutBondir) return false;
    this.ecrire();
    const v = this.corps.velocity;
    if (quoi === 1) {
      this.vise = SPECIAL.viser;
      s.tenu = 0;
      this.salto = 7;
      this.saltoReste = this.giga = this.turbo = this.niveauTurbo = 0;
      this.kart = this.charge = this.etincelle = 0;
      return true;
    }
    if (quoi === 2) {
      this.giga = SPECIAL.giga;
      this.salto = 8;
      return true;
    }
    s.touche = false;
    // (Sans rien tenir, il part vers l'avant)
    this.salto = k.tourne > 0.3 ? 3 : k.tourne < -0.3 ? 4 : k.gaz < 0 ? 2 : 1;
    this.saltoReste = SPECIAL.duree;
    const [fx, fy] = [Math.cos(this.heading), Math.sin(this.heading)];
    if (this.salto > 2) {
      const c = this.salto === 3 ? SPECIAL.cote : -SPECIAL.cote;
      v.x += fx * c;
      v.z -= fy * c;
    } else {
      const sens = this.salto === 1 ? 1 : -1;
      const va = (v.z * fx + v.x * fy) * sens;
      const plus = Math.max(0, Math.min(SPECIAL.avant, SPECIAL.plafond - va)) * sens;
      v.x += fy * plus;
      v.z += fx * plus;
    }
    v.y = Math.max(v.y, this.auSol && !this.engagee ? SPECIAL.haut : 3);
    s.depuis = 0;
    this.lire();
    return true;
  }
  /** Fin de la visée : elle part d'un coup, là où pointe son nez. */
  private partir(): void {
    this.vise = 0;
    this.giga = SPECIAL.apresVisee;
    this.salto = 8;
    this.ecrire();
    const f = this.forward;
    this.corps.velocity.set(f.y * SPECIAL.depart, 0.6, f.x * SPECIAL.depart);
    this.lire();
  }
  /** Elle vise : rien ne la bouge, même en l'air ; le volant la fait pivoter sur place. Rend vrai tant que ça dure. */
  private viser(dt: number, k: Pilotage): boolean {
    if (!this.vise) return false;
    const b = this.corps;
    b.quaternion.copy(new CANNON.Quaternion().setFromAxisAngle(new CANNON.Vec3(0, 1, 0), k.tourne * SPECIAL.tourne * dt).mult(b.quaternion));
    b.velocity.setZero();
    b.angularVelocity.setZero();
    b.force.setZero();
    b.position.y += 9.82 * dt * dt;
    return true;
  }
  /** Pendant le salto, sa caisse reste à plat (le tour n'est que dessiné) ; et le giga boost pousse. */
  private tournoyer(dt: number): void {
    const b = this.corps;
    if (this.giga) {
      this.giga = Math.max(0, this.giga - dt);
      const f = this.forward;
      const pousse = SPECIAL.poussee * Math.max(0, Math.min(1, (SPECIAL.plafond - this.velocity.length()) / 5)) * dt;
      b.velocity.x += f.y * pousse;
      b.velocity.z += f.x * pousse;
    }
    if (this.saltoReste) {
      this.saltoReste = Math.max(0, this.saltoReste - dt);
      if (this.salto < 5) {
        const plat = new CANNON.Quaternion().setFromAxisAngle(new CANNON.Vec3(0, 1, 0), this.heading);
        b.quaternion.slerp(plat, 1 - Math.exp(-dt * 12), b.quaternion);
        b.angularVelocity.set(0, b.angularVelocity.y * Math.exp(-dt * 6), 0);
        if (!this.saltoReste) this.bondir.fini = 0;
      }
    }
    if (!this.saltoReste) this.salto = this.giga ? 8 : 0;
  }
  /** Elle tape en plein salto (ou juste après) : une seule fois par salto. */
  taperEnSalto(): boolean {
    const s = this.bondir;
    const oui = !s.touche && ((this.salto > 0 && this.salto < 5) || s.fini < 0.25);
    s.touche = true;
    return oui;
  }
  /** Une bouffée des propulseurs d'air, en plein saut : de côté (1 : à gauche) ou en hauteur (1 : vers le haut). */
  bouffee(cote: number, haut: number): void {
    const [c, s] = [Math.cos(this.heading), Math.sin(this.heading)];
    this.corps.velocity.vadd(new CANNON.Vec3(c * cote * JET.cote, haut * JET.haut, -s * cote * JET.cote), this.corps.velocity);
    this.lire();
  }
  /** Ses roues sont sur la glace. */
  private get glisse(): boolean {
    return this.circuit.glace && !this.engagee && this.position.z < 0.5;
  }
  /** L'aide à la conduite, roues au sol : la voiture va où pointe son nez, et tourne autant que le volant le demande. */
  private tenir(dt: number, k: Pilotage): void {
    const portent = this.controle.wheels.filter((w) => w.isGrounded).length;
    const b = this.corps;
    if (!portent || this.renversee) return;
    const f = b.quaternion.vmult(new CANNON.Vec3(0, 0, 1));
    const cote = b.quaternion.vmult(new CANNON.Vec3(1, 0, 0));
    // Elle ne se couche pas dans les virages : le roulis est ramené à plat
    const penche = Math.asin(Math.max(-1, Math.min(1, cote.y)));
    const roulis = b.angularVelocity.dot(f);
    b.angularVelocity.vadd(f.scale((-penche * 7 - roulis) * (1 - Math.exp(-dt * 10))), b.angularVelocity);
    if (portent < 2) return;
    const [va, vl] = [b.velocity.dot(f), b.velocity.dot(cote)];
    if (this.kart) return this.glisserEnKart(dt, k, Math.hypot(va, vl));
    // Repartir, ou reculer après un choc, se fait tout de suite
    if (DEHORS && k.gaz && !k.frein && !this.glisse && (k.gaz * va < 0 || Math.abs(va) < (k.gaz < 0 ? 9 : 4))) b.velocity.vadd(f.scale(k.gaz * (1 - this.gel) * 11 * dt), b.velocity);
    if (Math.abs(va) + Math.abs(vl) < (k.frein && k.gaz ? -1 : 1.5)) return;
    // Le dérapage : le frein à main le lance ; les gaz et le volant l'entretiennent ; tout lâché, il s'éteint
    const v = Math.hypot(va, vl);
    const angle = Math.atan2(Math.abs(vl), Math.abs(va));
    const tient = k.gaz > 0 && Math.abs(k.tourne) > 0.1 && angle > 0.16 ? 0.72 : 0;
    // (Propulsion : pleins gaz et volant braqué, l'arrière chasse déjà un peu)
    const chasse = k.gaz > 0 && v > 6 && v < 24 ? Math.abs(k.tourne) * 0.5 : 0;
    const vise = k.frein ? 1 : Math.max(tient * Math.min(1, this.derive * 1.6), chasse);
    this.derive += (vise - this.derive) * (1 - Math.exp(-dt * (vise > this.derive ? 9 : 2.6)));
    const d = this.derive;
    // La glisse de côté s'éteint vite quand elle accroche, et rend une part de son élan vers l'avant ; en dérapage, elle dure
    const reste = Math.exp(-dt * (this.glisse ? 0.5 : 5.2 - 3.5 * d));
    b.velocity.vadd(cote.scale(vl * (reste - 1)), b.velocity);
    const rendu = Math.sqrt(va * va + vl * vl * (1 - reste * reste) * (k.gaz > 0 ? 0.86 : 0.6)) - Math.abs(va);
    b.velocity.vadd(f.scale(Math.sign(va || 1) * rendu), b.velocity);
    // Un donut : gaz, volant et frein à main, elle garde juste ce qu'il faut de vitesse pour tourner autour de son nez
    if (k.frein && k.gaz > 0 && Math.abs(k.tourne) > 0.1 && v < 7.5) b.velocity.vadd(f.scale(9 * dt), b.velocity);
    // Le lacet voulu : le cercle du volant à basse vitesse, puis ce que l'adhérence permet ; en dérapage, bien plus
    const accroche = Math.min(Math.abs(va) / (V.turningCircle / 2), (this.glisse ? 20 : 16) / Math.max(1, Math.abs(va)), 2.2);
    const derape = Math.min(k.frein ? 3.1 : 2.3, 34 / Math.max(1, v));
    const max = accroche + (Math.max(accroche, derape) - accroche) * d;
    const veut = k.tourne * max * (k.frein ? 1 : Math.sign(va || 1));
    b.angularVelocity.y += (veut - b.angularVelocity.y) * (1 - Math.exp(-dt * (8 - 3.5 * d)));
  }
  /** Le monde cannon a avancé. */
  apres(dt: number): void {
    const c = this.controle;
    this.lire();
    if (this.engagee) this.monter();
    this.steer = c.frontSteer();
    this.skid = Math.min(1, Math.max(c.skid() / 6, this.auSol && Math.abs(this.speed) + this.velocity.length() > 5 ? (this.derive - 0.25) * 1.3 : 0));
    this.revs = c.rpm / V.engine.max;
    this.gear = c.gear;
    this.auSol = !!this.ruban || c.wheels.some((w) => w.isGrounded);
    this.freine = c.brake > 0.05;
    this.roll += c.wheels[2].shownAngularVelocity * dt;
  }
  /** Sur la rampe, elle ne s'enfonce pas dans la pente : elle la suit sans perdre son élan. */
  private monter(): void {
    const h = this.circuit.sousEssieux(this.position, this.heading);
    if (!h || this.renversee) return;
    const b = this.corps;
    const veut = (h[0] + h[1]) / 2 - 0.04;
    const pente = Math.atan2(h[0] - h[1], 2.62);
    if (this.position.z > veut) return;
    b.position.y += veut - this.position.z;
    const cap = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), this.heading);
    cap.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -pente));
    this.q.slerp(cap, 0.5);
    b.quaternion.set(this.q.y, this.q.z, this.q.x, this.q.w);
    b.angularVelocity.scale(0.5, b.angularVelocity);
    // La vitesse tourne pour suivre la pente (à plat, vers l'avant ou vers l'arrière)
    const { sous } = this.circuit;
    if (sous instanceof Remorque) {
      // Une remorque peut rouler : seul compte l'élan qu'elle a en plus d'elle
      const [ux, uy] = [Math.cos(sous.heading), Math.sin(sous.heading)];
      const rel = (this.velocity.x - sous.vitesse.x) * ux + (this.velocity.y - sous.vitesse.y) * uy;
      b.velocity.y = Math.max(b.velocity.y, rel * sous.pente);
      return this.lire();
    }
    const plat = this.velocity.length();
    const vite = Math.hypot(plat, this.vz);
    const monte = Math.sign(this.speed) * pente;
    if (Math.atan2(this.vz, plat) < monte && plat > 0.5) {
      const k = (vite * Math.cos(monte)) / plat;
      b.velocity.set(b.velocity.x * k, vite * Math.sin(monte), b.velocity.z * k);
    }
    this.lire();
  }
  /** Freinée net par un mur : retour là où elle était, avec un petit rebond. */
  bloquer(p: THREE.Vector3, rebond: number): void {
    this.bondir.touche = true;
    this.giga = 0;
    const b = this.corps;
    b.position.copy(versCannon({ x: p.x, y: p.y, z: p.z + ASSIETTE }));
    b.velocity.scale(-rebond, b.velocity);
    b.angularVelocity.scale(0.3, b.angularVelocity);
    this.lire();
  }
  /** Elle a tapé dans du dur : renvoyée en arrière, le nez qui se lève un peu, puis elle retombe. */
  rebondir(p: THREE.Vector3): void {
    this.bondir.touche = true;
    this.giga = 0;
    const b = this.corps;
    b.position.copy(versCannon({ x: p.x, y: p.y, z: p.z + ASSIETTE }));
    const v = Math.hypot(b.velocity.x, b.velocity.z);
    const k = v > 0.5 ? -Math.min(9, 1.2 + 0.36 * v) / v : 0;
    b.velocity.set(b.velocity.x * k, Math.max(0.09 * v, -0.2 * b.velocity.y), b.velocity.z * k);
    b.angularVelocity.scale(0.25, b.angularVelocity);
    this.lire();
  }
  /** Garde cette part de son élan. */
  ralentir(part: number): void {
    this.corps.velocity.scale(part, this.corps.velocity);
    this.lire();
  }
  /** Suivie de loin : la pose reçue devient la sienne. */
  imposer(): void {
    const b = this.corps;
    b.position.copy(versCannon({ x: this.position.x, y: this.position.y, z: this.position.z + ASSIETTE }));
    b.quaternion.set(this.q.y, this.q.z, this.q.x, this.q.w);
    b.velocity.set(this.velocity.y, this.vz, this.velocity.x);
    b.angularVelocity.setZero();
    this.vu.p.copy(this.position);
    this.vu.v.copy(this.velocity);
  }
  /** Sur le toit ou le flanc. */
  get renversee(): boolean {
    return new THREE.Vector3(0, 0, 1).applyQuaternion(this.q).z < 0.35;
  }
  begin(): void {
    this.avant.copy(this.position);
    this.qAvant.copy(this.q);
  }
  draw(alpha: number): void {
    this.object.position.lerpVectors(this.avant, this.position, alpha);
    this.object.position.z += ASSIETTE;
    this.object.quaternion.slerpQuaternions(this.qAvant, this.q, alpha);
    if (this.bond > 0) this.object.position.z += 0.34 * Math.sin(Math.PI * this.bond);
    this.leve = 0;
    const { quoi, u } = this.tour;
    if (quoi) {
      // (De l'intérieur, juste un coup de tangage : un tour complet donnerait mal au cœur)
      const a = this.dansLaVoiture ? 0.22 * Math.sin(Math.PI * u) : 2 * Math.PI * (u * u * (3 - 2 * u) * 0.5 + u * 0.5);
      const axe = quoi < 3 ? new THREE.Vector3(0, quoi === 1 ? 1 : -1, 0) : new THREE.Vector3(quoi === 3 ? -1 : 1, 0, 0);
      const milieu = new THREE.Vector3(0, 0, 0.35);
      const p = this.object.position;
      p.add(milieu.clone().applyQuaternion(this.object.quaternion));
      this.object.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(axe, a));
      p.sub(milieu.applyQuaternion(this.object.quaternion));
      // Debout sur le nez, elle ne rentre pas dans le sol
      if (!this.dansLaVoiture) this.leve = Math.max(0, Math.abs(Math.sin(a)) * (quoi < 3 ? 2.15 : 1) - Math.max(0, this.position.z) - 0.25);
      p.z += this.leve;
    }
    if (this.couche) this.object.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), this.couche));
    this.mesh.animer(this.roll, this.steer, this.revs, this.freine, this.gear < 0);
    // (La petite nitro du château sort des pots : pas de fusée sur le toit)
    this.fusee.visible = this.roquette > 0 && !CHATEAU;
  }
  point(x: number, y: number, z: number): THREE.Vector3 {
    return new THREE.Vector3(x, y, z).applyQuaternion(this.object.quaternion).add(this.object.position);
  }
  /** Les pneus arrière au sol ; les pots ; la tuyère de la roquette ; et la direction de l'arrière. */
  pneus(): THREE.Vector3[] {
    return [0.8, -0.8].map((y) => this.point(-1.3, y, -ASSIETTE));
  }
  pots(): THREE.Vector3[] {
    return [0.5, -0.5].map((y) => this.point(-2.2, y, -0.18));
  }
  tuyere(): THREE.Vector3[] {
    return [this.point(-1.4, 0, 1.36)];
  }
  get arriere(): THREE.Vector3 {
    return new THREE.Vector3(-1, 0, 0).applyQuaternion(this.object.quaternion);
  }
  /** Une rampe est sous elle. */
  get surRampe(): boolean {
    return this.engagee || !!this.ruban;
  }
  auDessusDuTrou(): boolean {
    return dansLeTrou(this.position.x, this.position.y);
  }
}

/** La roquette (m) : pointe rouge, corps blanc, ailerons, sangles. Le long de x. */
export function roquette3D(): THREE.Group {
  const g = new THREE.Group();
  const blanc = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.35, metalness: 0.2 });
  const rouge = new THREE.MeshStandardMaterial({ color: 0xe0281c, roughness: 0.4 });
  const noir = new THREE.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.5, metalness: 0.5 });
  const met = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    g.add(o);
    return o;
  };
  met(new THREE.CylinderGeometry(0.2, 0.2, 1.5, 20).rotateZ(Math.PI / 2), blanc, 0);
  met(new THREE.ConeGeometry(0.2, 0.5, 20).rotateZ(-Math.PI / 2), rouge, 1);
  met(new THREE.CylinderGeometry(0.12, 0.19, 0.2, 16, 1, true).rotateZ(-Math.PI / 2), noir, -0.84);
  for (const x of [-0.35, 0.4]) met(new THREE.CylinderGeometry(0.21, 0.21, 0.12, 20).rotateZ(Math.PI / 2), rouge, x);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2 + Math.PI / 4;
    met(new THREE.BoxGeometry(0.4, 0.03, 0.26), rouge, -0.6, Math.sin(a) * 0.28, Math.cos(a) * 0.28).rotation.x = -a;
  }
  for (const x of [-0.45, 0.35]) met(new THREE.BoxGeometry(0.08, 0.5, 0.2), noir, x, 0, -0.18);
  regrouper(g);
  return g;
}
