// Le parc d'engins : 2 voitures, 1 grue, 2 bulldozers et 2 rampes. Chacun est conduit par un seul ordinateur (celui
// de son conducteur, ou l'hôte s'il est vide), les autres le suivent. Tout ce qui roule est aussi une boîte dans le
// solveur, pour bousculer les gravats.
import * as THREE from 'three/webgpu';
import { DEPARTS, LIMITE, RAMPES } from './carte.ts';
import { BULL, Bulldozer, Grue, GRUE, PENTE, RAMPE, Rampe } from './engins.ts';
import { Car, CAR_MASS, CAR_SIZE, CLEARANCE, type Drive, sweep } from './moteur/car.ts';
import { Flames } from './moteur/flames.ts';
import type { CityPhysics } from './moteur/physics.ts';
import { SkidMarks } from './moteur/skids.ts';
import { type City, isGlass, Mat, State, VOXEL, voxelAt } from './moteur/world.ts';
import { dansLeTrou, TROU } from './trou.ts';

export type Genre = 'voiture' | 'grue' | 'bull';
export const GENRES: Genre[] = ['voiture', 'voiture', 'grue', 'bull', 'bull'];
export const NOMS = ['Voiture rouge', 'Voiture bleue', 'Grue', 'Bulldozer jaune', 'Bulldozer orange'];
const COULEURS = [0xd8322a, 0x2b7de0];
/** Rayon d'encombrement (m), pour que les engins se poussent entre eux. */
const RAYON = [1.9, 1.9, 3.4, 3, 3];

/** Ce que veut le conducteur, de -1 à 1. `a`/`b` : la grue (tourner, allonger). */
export interface Commandes {
  gaz: number;
  tourne: number;
  frein: boolean;
  boost: boolean;
  a: number;
  b: number;
}
export const REPOS: Commandes = { gaz: 0, tourne: 0, frein: false, boost: false, a: 0, b: 0 };

/** Un choc, tel qu'il voyage : x, y, z, rayon, poussée (m/s), part réduite en poussière, genre (0 choc, 1 explosion, 2 chute). */
export type Coup = [number, number, number, number, number, number, number];
/** L'état d'un engin, tel qu'il voyage. */
export type Pose = { i: number; e: number[]; m?: number };

export interface Monde {
  city: City;
  tours: number[];
  physics: CityPhysics;
  /** L'engin casse quelque chose. */
  frapper(coups: Coup[], i: number): void;
  /** Un choc encaissé (vitesse, m/s), pour le son et les étincelles. */
  heurt(i: number, at: THREE.Vector3, vitesse: number, passe: boolean): void;
  lourd(i: number): void;
  exploser(i: number, at: THREE.Vector3): void;
  avale(i: number): void;
  /** Un engin d'un autre joueur est bousculé. */
  bousculer(i: number, dx: number, dy: number, vx: number, vy: number): void;
  maitre(i: number): boolean;
}

type Machine = Car | Grue | Bulldozer;
interface Etat {
  /** Vitesse verticale, en l'air ou non, inclinaison. */
  vz: number;
  vol: boolean;
  boost: number;
  /** Hors jeu jusqu'à (s) : explosé ou avalé. */
  mort: number;
  tombe: boolean;
  slots: number[];
  /** Cubes devant la lame à la dernière lecture. */
  charge: number;
  effort: number;
  /** Suivi d'un engin conduit ailleurs : où il va. */
  cible: { p: THREE.Vector3; v: THREE.Vector3; cap: number; w: number; tilt: number; vieux: number } | null;
  dernierLourd: number;
}
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const borne = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class Parc {
  readonly voitures = COULEURS.map((c) => new Car(c));
  readonly grue = new Grue();
  readonly bulls = [new Bulldozer(0xf0b41c), new Bulldozer(0xf06a1c)];
  readonly tous: Machine[] = [...this.voitures, this.grue, ...this.bulls];
  readonly rampes = RAMPES.map(() => new Rampe());
  readonly etats: Etat[] = this.tous.map(() => ({ vz: 0, vol: false, boost: 1, mort: 0, tombe: false, slots: [], charge: 0, effort: 0, cible: null, dernierLourd: -9 }));
  readonly flammes = this.voitures.map((v) => new Flames(v.exhausts().at.length));
  readonly traces = this.voitures.map(() => new SkidMarks(2));
  readonly object = new THREE.Group();
  temps = 0;
  private slotsRampes: number[] = [];
  /** Où étaient les rampes au pas d'avant (leur boîte dans le solveur glisse de là à maintenant). */
  private readonly avantRampes: number[][] = [];
  monde!: Monde;

  constructor() {
    for (const m of this.tous) this.object.add(m.object);
    for (const v of this.voitures) this.object.add(v.bits.object);
    for (const r of this.rampes) this.object.add(r.object);
    for (const f of [...this.flammes, ...this.traces]) this.object.add(f.object);
  }

  /** Tout au départ, dans un solveur neuf. */
  installer(monde: Monde): void {
    this.monde = monde;
    const { physics } = monde;
    this.tous.forEach((_, i) => {
      this.etats[i].slots = this.boites(i).map((b) => physics.vehicle(b.taille, b.au));
      this.auDepart(i);
      this.etats[i].cible = null;
    });
    this.rampes.forEach((r, k) => {
      const [x, y, cap] = RAMPES[k];
      r.place(x, y, cap);
      r.object.position.copy(r.position);
      r.object.rotation.z = cap;
      this.slotsRampes[k] = physics.vehicle(r.boite().taille, r.boite().au);
      this.avantRampes[k] = r.boite().au;
    });
    this.grue.tient = -1;
    for (const t of this.traces) t.clear();
  }
  auDepart(i: number): void {
    const [x, y, cap] = DEPARTS[i];
    const m = this.tous[i];
    const e = this.etats[i];
    m.place(x, y, cap);
    m.object.visible = true;
    m.object.scale.setScalar(1);
    if (m instanceof Car) {
      m.repair();
      m.object.rotation.set(0, 0, cap);
    }
    if (m instanceof Grue) Object.assign(m, { fleche: 0.6, portee: 12, crochet: 9 });
    Object.assign(e, { vz: 0, vol: false, boost: 1, mort: 0, tombe: false, charge: 0, cible: null });
  }

  /** Les boîtes d'un engin dans le monde (milieu, taille). */
  private boites(i: number): { au: number[]; taille: number[] }[] {
    const m = this.tous[i];
    const [c, s] = [Math.cos(m.heading), Math.sin(m.heading)];
    const p = m.position;
    if (m instanceof Bulldozer) return BULL.boites.map(({ au, taille }) => ({ au: [p.x + au[0] * c - au[1] * s, p.y + au[0] * s + au[1] * c, p.z + au[2]], taille: [...taille] }));
    const taille: number[] = m instanceof Car ? CAR_SIZE : [...GRUE.taille];
    return [{ au: [p.x, p.y, p.z + CLEARANCE + taille[2] / 2], taille }];
  }

  /** Le sol sous un point : la rampe, un plancher encore debout, la terre, ou le fond du trou. */
  private sol(x: number, y: number, z: number): number {
    let h = dansLeTrou(x, y) ? -TROU.fond : 0;
    for (const r of this.rampes) {
      const haut = r.hauteur(x, y);
      if (haut > 0) h = Math.max(h, haut);
    }
    // Un plancher de la tour juste dessous (on peut atterrir dedans)
    if (z > 0.8) for (let k = 0; k < 4; k++) if (voxelAt(this.monde.city, x, y, z + 0.1 - k * VOXEL) >= 0) return Math.max(h, (Math.floor((z + 0.1 - k * VOXEL) / VOXEL) + 1) * VOXEL);
    return h;
  }

  pas(dt: number, commandes: (i: number) => Commandes): void {
    this.temps += dt;
    const { monde } = this;
    for (const [i, m] of this.tous.entries()) {
      const e = this.etats[i];
      const avant = this.boites(i).map((b) => b.au);
      const [cap0, tilt0] = [m.heading, m instanceof Car ? m.tilt : 0];
      m.begin();
      if (e.mort > 0) {
        if (monde.maitre(i) && this.temps > e.mort) this.auDepart(i);
      } else if (!monde.maitre(i)) this.suivre(i, dt);
      else {
        e.cible = null;
        if (m instanceof Car) this.voiture(i, m, e, dt, commandes(i));
        else if (m instanceof Bulldozer) this.bull(i, m, e, dt, commandes(i));
        else this.conduireGrue(i, m, e, dt, commandes(i));
        this.limites(i, m, e, dt);
      }
      // Sa boîte dans le solveur glisse d'où il était à où il est ; hors jeu, elle attend loin dessous
      const [q0, tilt] = [m.heading - cap0, m instanceof Car ? m.tilt : 0];
      this.boites(i).forEach((b, k) => {
        if (e.slots[k] < 0) return;
        const [a, n] = [avant[k], b.au];
        if (e.mort > 0) return monde.physics.drive(e.slots[k], [500 + 20 * i, 500 + 12 * k, -300], [0, 0, 0, 1], [0, 0, 0], [0, 0, 0]);
        const loin = Math.hypot(n[0] - a[0], n[1] - a[1], n[2] - a[2]) > 3;
        const [h, t] = [cap0 / 2, -tilt0 / 2];
        const q = [-Math.sin(h) * Math.sin(t), Math.cos(h) * Math.sin(t), Math.sin(h) * Math.cos(t), Math.cos(h) * Math.cos(t)];
        const cote = [-Math.sin(cap0), Math.cos(cap0)];
        const dTilt = -(tilt - tilt0) / dt;
        monde.physics.drive(e.slots[k], loin ? n : a, q, loin ? [0, 0, 0] : n.map((v, j) => (v - a[j]) / dt), [cote[0] * dTilt, cote[1] * dTilt, loin ? 0 : angle(q0) / dt]);
      });
    }
    this.entreEux(dt);
    this.rampes.forEach((r, k) => {
      if (this.slotsRampes[k] < 0) return;
      const b = r.boite();
      const a = this.avantRampes[k];
      const loin = Math.hypot(b.au[0] - a[0], b.au[1] - a[1]) > 3;
      monde.physics.drive(this.slotsRampes[k], loin ? b.au : a, b.q, loin ? [0, 0, 0] : b.au.map((v, j) => (v - a[j]) / dt), [0, 0, 0]);
      this.avantRampes[k] = b.au;
    });
  }

  /** Une voiture : au sol sa conduite, sur une rampe elle monte, au bout elle s'envole. */
  private voiture(i: number, c: Car, e: Etat, dt: number, k: Commandes): void {
    const boost = k.boost && e.boost > 0 && k.gaz > 0;
    e.boost = borne(e.boost + (boost ? -dt * 0.2 : dt * 0.1), 0, 1);
    const d: Drive = { throttle: k.gaz, steer: k.tourne, handbrake: k.frein, boost };
    const vite = Math.hypot(c.velocity.length(), e.vz);
    const n = Math.max(1, Math.ceil((vite * dt) / 0.33));
    const h = dt / n;
    let dedans = sweep(this.monde.city, c.position.x, c.position.y, c.heading, CAR_SIZE, c.position.z).length;
    for (let part = 0; part < n; part++) {
      const z0 = c.position.z;
      if (e.vol) {
        c.fly(h);
        // Un peu de contrôle en l'air
        c.yawRate += (k.tourne * 0.7 - c.yawRate) * Math.min(1, h * 1.5);
        e.vz -= 9.81 * h;
      } else c.step(h, d);
      const { x, y } = c.position;
      const sol = this.sol(x, y, z0);
      if (sol - z0 > 0.6) {
        // Le flanc ou le dos d'une rampe, le bord du trou : ça bloque
        c.undo(0.25);
        this.blesser(i, c, Math.max(0, vite - 8) * 0.004, new THREE.Vector3(x, y, z0 + 0.5));
        break;
      }
      if (e.vol) {
        c.position.z = z0 + e.vz * h;
        if (c.position.z <= sol) {
          if (e.vz < -5) this.monde.heurt(i, new THREE.Vector3(x, y, sol), -e.vz * 0.6, true);
          this.blesser(i, c, Math.max(0, -e.vz - 15) * 0.012, new THREE.Vector3(x, y, sol + 0.3));
          c.position.z = sol;
          e.vz = 0;
          e.vol = false;
        }
      } else if (sol >= z0 - Math.max(0.12, 1.3 * PENTE * Math.abs(c.speed) * h)) {
        c.position.z = sol;
        e.vz = (sol - z0) / h;
      } else {
        // Plus rien dessous : elle part avec la montée qu'elle avait
        e.vol = true;
        e.vz = borne(e.vz, 0, PENTE * Math.abs(c.speed) * 1.05);
        c.position.z = z0 + e.vz * h;
      }
      const pente = e.vol ? Math.atan2(e.vz, Math.max(6, c.velocity.length())) * 0.6 : Math.atan(borne(e.vz / Math.max(1, c.velocity.length()), -PENTE, PENTE)) * Math.sign(c.speed || 1);
      c.tilt += (pente - c.tilt) * Math.min(1, h * (e.vol ? 2 : 14));
      const touche = sweep(this.monde.city, c.position.x, c.position.y, c.heading, CAR_SIZE, c.position.z);
      if (touche.length && touche.length <= dedans) {
        dedans = touche.length;
        continue;
      }
      if (touche.length && !this.percuter(i, c, e, touche)) {
        c.undo(0.2);
        break;
      }
    }
    if (c.position.z < -3) this.perdre(i, e);
  }

  /** La voiture rentre dans des cubes debout : elle passe à travers si elle a assez d'élan. */
  private percuter(i: number, c: Car, e: Etat, touche: number[]): boolean {
    const { city } = this.monde;
    const v = Math.hypot(c.velocity.length(), e.vz);
    let masse = 0;
    const nez = new THREE.Vector3();
    for (const u of touche) {
      const m = city.material[u];
      masse += isGlass(m) ? 6 : m === Mat.Leaf ? 2 : 24;
      nez.x += city.position[3 * u] / touche.length;
      nez.y += city.position[3 * u + 1] / touche.length;
      nez.z += city.position[3 * u + 2] / touche.length;
    }
    const garde = CAR_MASS / (CAR_MASS + 0.55 * masse);
    if (v * garde < 3.5) {
      if (v > 2) this.monde.heurt(i, nez, v, false);
      this.blesser(i, c, Math.max(0, v - 5) * 0.011, nez);
      return false;
    }
    // Plus elle va vite, plus le trou est gros
    const f = c.velocity.clone().normalize();
    const gros = 0.95 + borne((v - 10) / 32, 0, 1) * 1.15;
    const cm = (a: number) => Math.round(a * 100) / 100;
    const coups: Coup[] = [[cm(nez.x), cm(nez.y), cm(nez.z), cm(gros), cm(v * 0.5), 0.15, 0]];
    for (const o of [-0.8, 0.8]) coups.push([cm(nez.x - f.y * o), cm(nez.y + f.x * o), cm(nez.z), cm(Math.max(0.9, gros * 0.75)), cm(v * 0.45), 0.12, 0]);
    this.monde.frapper(coups, i);
    this.monde.heurt(i, nez, v, true);
    c.velocity.multiplyScalar(garde);
    e.vz *= garde;
    this.blesser(i, c, v * (1 - garde) * 0.008, nez);
    return e.mort === 0;
  }

  blesser(i: number, c: Car, part: number, at: THREE.Vector3): void {
    const e = this.etats[i];
    if (e.mort > 0 || c.health <= 0 || part < 0.01) return;
    c.hurt(part, at);
    if (c.health > 0) return;
    this.hors(i, 3);
    this.monde.exploser(i, new THREE.Vector3(c.position.x, c.position.y, c.position.z + 0.7));
  }
  private perdre(i: number, e: Etat): void {
    if (e.mort > 0) return;
    this.hors(i, 2);
    this.monde.avale(i);
  }
  /** Hors jeu un moment, puis retour au départ. */
  hors(i: number, duree: number): void {
    this.etats[i].mort = this.temps + duree;
    this.tous[i].object.visible = false;
    if (i === 2) this.lacher();
  }

  private bull(i: number, b: Bulldozer, e: Etat, dt: number, k: Commandes): void {
    const { city, tours } = this.monde;
    // Chargé, il ralentit
    const force = 1 / (1 + e.charge / 700);
    const boite = (de: number, long: number, large: number) => {
      const f = b.forward;
      return sweep(city, b.position.x + f.x * de, b.position.y + f.y * de, b.heading, [long, large, 2.3], b.position.z);
    };
    const debout = () => [...boite(-0.2, 4.6, 3.4), ...boite(4, 2.2, 6.6)];
    const dedans = debout().length;
    b.avancer(dt, k.gaz, k.tourne, (k.boost ? 10 : 8) * force, 1.05);
    e.effort = Math.min(1, e.charge / 300) * Math.min(1, Math.abs(b.speed) / 2);
    const chute = this.sol(b.position.x, b.position.y, b.position.z);
    if (chute < b.position.z - 0.3) {
      e.vz -= 9.81 * dt;
      b.position.z += e.vz * dt;
      if (b.position.z < -3) return this.perdre(i, e);
    } else {
      e.vz = 0;
      if (chute - b.position.z > 0.4 || this.surRampe(b.position, b.heading, 5, 3)) return b.undo();
      b.position.z = Math.max(0, chute);
    }
    const touche = debout();
    if (!touche.length || touche.length <= dedans) return;
    // Il ne pousse qu'une colonne aussi haute que lui : la tour est trop lourde
    const haut = Math.ceil(BULL.taille[2] / VOXEL);
    const lourd = touche.some((v) => {
      const o = city.building[v];
      if (!tours.includes(o)) return false;
      const { w, d, h, cells } = city.buildings[o];
      let n = 0;
      for (let c = city.cell[v] % (w * d); n <= haut && c < w * d * h; c += w * d) if (cells[c] >= 0 && city.state[cells[c]] === State.Fixed) n++;
      return n > haut;
    });
    if (lourd) {
      if (Math.abs(b.speed) > 0.3 && this.temps - e.dernierLourd > 2.5) {
        e.dernierLourd = this.temps;
        this.monde.lourd(i);
      }
      return b.undo();
    }
    const coups: Coup[] = [];
    for (const v of touche) {
      const p = [0, 1, 2].map((a) => city.position[3 * v + a]);
      if (coups.length < 10 && !coups.some((c) => Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]) < 0.6)) coups.push([p[0], p[1], p[2], 0.7, 3, 0, 0]);
    }
    this.monde.frapper(coups, i);
  }

  private conduireGrue(i: number, g: Grue, e: Etat, dt: number, k: Commandes): void {
    const long = GRUE.taille[0];
    const dedans = sweep(this.monde.city, g.position.x, g.position.y, g.heading, [...GRUE.taille]).length;
    g.avancer(dt, k.gaz, k.tourne, 6.5, 0.7);
    if (dansLeTrou(g.position.x, g.position.y)) {
      e.vz -= 9.81 * dt;
      g.position.z += e.vz * dt;
      if (g.position.z < -3) this.perdre(i, e);
      return;
    }
    if (sweep(this.monde.city, g.position.x, g.position.y, g.heading, [...GRUE.taille]).length > dedans || this.surRampe(g.position, g.heading, long, 3)) g.undo();
    g.fleche = angle(g.fleche + k.a * dt * 0.8);
    g.portee = borne(g.portee + k.b * dt * 7, GRUE.portee[0], GRUE.portee[1]);
    const veut = g.tient >= 0 ? RAMPE.haut + 3.2 : 7;
    g.crochet += borne(veut - g.crochet, -7 * dt, 7 * dt);
    if (g.tient >= 0) {
      const p = g.auCrochet();
      const r = this.rampes[g.tient];
      r.position.set(p.x, p.y, Math.max(0, g.crochet - RAMPE.haut - 0.6));
      r.heading += g.yawRate * dt + k.a * dt * 0.8;
    }
  }
  /** Espace : accrocher la rampe sous le crochet, ou poser celle qu'on tient. */
  crocheter(): 'prise' | 'posée' | 'rien' | 'non' {
    const g = this.grue;
    if (g.tient >= 0) {
      const { x, y } = this.rampes[g.tient].position;
      if (dansLeTrou(x, y, 4) || Math.hypot(x, y) > LIMITE - 6) return 'non';
      const autre = this.rampes[1 - g.tient];
      if (Math.hypot(autre.position.x - x, autre.position.y - y) < RAMPE.large) return 'non';
      this.lacher();
      return 'posée';
    }
    const p = g.auCrochet();
    let proche = -1;
    let d = 5;
    this.rampes.forEach((r, k) => {
      const l = Math.hypot(r.position.x - p.x, r.position.y - p.y);
      if (l < d) [proche, d] = [k, l];
    });
    if (proche < 0) return 'rien';
    g.tient = proche;
    g.crochet = RAMPE.haut + 0.6;
    return 'prise';
  }
  private lacher(): void {
    if (this.grue.tient < 0) return;
    const r = this.rampes[this.grue.tient];
    r.position.z = 0;
    if (dansLeTrou(r.position.x, r.position.y, 4)) r.place(...RAMPES[this.grue.tient]);
    this.grue.tient = -1;
  }

  /** Une rampe posée sous l'emprise d'un engin (long × large). */
  private surRampe(p: THREE.Vector3, cap: number, long: number, large: number): boolean {
    const [c, s] = [Math.cos(cap), Math.sin(cap)];
    for (const u of [-0.5, 0, 0.5]) for (const v of [-0.5, 0.5]) for (const r of this.rampes) if (r.hauteur(p.x + u * long * c - v * large * s, p.y + u * long * s + v * large * c) > 0.5) return true;
    return false;
  }

  private limites(i: number, m: Machine, e: Etat, dt: number): void {
    const { x, y } = m.position;
    const r = Math.hypot(x, y);
    if (r > LIMITE) {
      m.position.x *= LIMITE / r;
      m.position.y *= LIMITE / r;
      m.velocity.multiplyScalar(Math.exp(-dt * 6));
    }
    // Près du bord, le trou noir tire un peu
    const [dx, dy] = [TROU.x - x, TROU.y - y];
    const d = Math.hypot(dx, dy);
    if (d < TROU.demi + 5 && i < 2 && !e.vol) {
      m.position.x += (dx / d) * 1.5 * dt;
      m.position.y += (dy / d) * 1.5 * dt;
    }
  }

  /** Les engins ne se traversent pas : chacun s'écarte, et la vitesse passe de l'un à l'autre. */
  private entreEux(dt: number): void {
    for (let i = 0; i < this.tous.length; i++)
      for (let j = 0; j < this.tous.length; j++) {
        if (i === j || !this.monde.maitre(i) || this.etats[i].mort || this.etats[j].mort) continue;
        const [a, b] = [this.tous[i], this.tous[j]];
        const [dx, dy] = [a.position.x - b.position.x, a.position.y - b.position.y];
        const d = Math.hypot(dx, dy) || 0.01;
        const trop = RAYON[i] + RAYON[j] - d;
        if (trop <= 0 || Math.abs(a.position.z - b.position.z) > 2.2) continue;
        const part = i < 2 ? (j < 2 ? 0.5 : 1) : j < 2 ? 0 : 0.5;
        if (!part) continue;
        const [ux, uy] = [dx / d, dy / d];
        a.position.x += ux * trop * part;
        a.position.y += uy * trop * part;
        const choc = (a.velocity.x - b.velocity.x) * ux + (a.velocity.y - b.velocity.y) * uy;
        if (choc >= 0) continue;
        a.velocity.x -= ux * choc * 0.7;
        a.velocity.y -= uy * choc * 0.7;
        if (choc < -4) this.monde.heurt(i, new THREE.Vector3((a.position.x + b.position.x) / 2, (a.position.y + b.position.y) / 2, a.position.z + 0.7), -choc, false);
        if (j < 2) this.monde.bousculer(j, -ux * trop * 0.3, -uy * trop * 0.3, ux * choc * 0.5, uy * choc * 0.5);
        void dt;
      }
  }
  bousculer(i: number, dx: number, dy: number, vx: number, vy: number): void {
    const m = this.tous[i];
    m.position.x += borne(dx, -0.5, 0.5);
    m.position.y += borne(dy, -0.5, 0.5);
    m.velocity.x += borne(vx, -25, 25);
    m.velocity.y += borne(vy, -25, 25);
  }

  // ---------------------------------------------------------------- réseau
  pose(i: number): Pose {
    const m = this.tous[i];
    const e = this.etats[i];
    const r = (v: number) => Math.round(v * 1000) / 1000;
    const vals = [m.position.x, m.position.y, m.position.z, m.heading, m.velocity.x, m.velocity.y, e.vol ? e.vz : 0, m.yawRate];
    if (m instanceof Car) vals.push(m.tilt, m.health, m.steer, m.skid, m.revs, e.boost);
    if (m instanceof Grue) vals.push(m.fleche, m.portee, m.crochet, m.tient);
    if (m instanceof Bulldozer) vals.push(e.effort);
    return e.mort > 0 ? { i, e: vals.map(r), m: r(e.mort - this.temps) } : { i, e: vals.map(r) };
  }
  recevoir(p: Pose, tout = false): void {
    const m = this.tous[p.i];
    const e = this.etats[p.i];
    if (!m || (!tout && this.monde.maitre(p.i))) return;
    const [x, y, z, cap, vx, vy, vz, w] = p.e;
    if (p.m) {
      if (!e.mort) this.hors(p.i, p.m);
      e.mort = this.temps + p.m + 1;
      return;
    }
    if (e.mort > 0) {
      e.mort = 0;
      m.object.visible = true;
      if (m instanceof Car) m.repair();
      m.place(x, y, cap);
    }
    if (tout || Math.hypot(m.position.x - x, m.position.y - y) > 12) {
      m.place(x, y, cap);
      m.position.z = z;
      m.begin();
    }
    e.cible = { p: new THREE.Vector3(x, y, z), v: new THREE.Vector3(vx, vy, vz), cap, w, tilt: 0, vieux: 0 };
    if (m instanceof Car) {
      e.cible.tilt = p.e[8];
      const sante = p.e[9];
      if (sante < m.health - 0.01) m.hurt(m.health - sante, new THREE.Vector3(m.position.x + Math.cos(cap) * 2, m.position.y + Math.sin(cap) * 2, m.position.z + 0.6));
      else if (sante > m.health + 0.01) m.repair();
      [m.steer, m.skid, m.revs, e.boost] = p.e.slice(10);
      e.vol = vz !== 0;
    } else if (m instanceof Grue) [m.fleche, m.portee, m.crochet, m.tient] = p.e.slice(8);
    else e.effort = p.e[8];
  }
  private suivre(i: number, dt: number): void {
    const { cible } = this.etats[i];
    const m = this.tous[i];
    if (!cible) return;
    cible.vieux += dt;
    // On prolonge son élan entre deux messages, un quart de seconde au plus
    if (cible.vieux < 0.25) {
      cible.p.addScaledVector(cible.v, dt);
      cible.cap += cible.w * dt;
    }
    const k = 1 - Math.exp(-dt * 14);
    m.position.addScaledVector(cible.v, cible.vieux < 0.25 ? dt : 0).lerp(cible.p, k);
    m.heading += cible.w * (cible.vieux < 0.25 ? dt : 0);
    m.heading += angle(cible.cap - m.heading) * k;
    m.velocity.set(cible.v.x, cible.v.y);
    m.yawRate = cible.w;
    if (m instanceof Car) {
      m.tilt += (cible.tilt - m.tilt) * k;
      m.roll += (m.speed / 0.34) * dt;
    }
    if (m instanceof Grue && m.tient >= 0) {
      const p = m.auCrochet();
      const r = this.rampes[m.tient];
      r.position.set(p.x, p.y, Math.max(0, m.crochet - RAMPE.haut - 0.6));
    }
  }
  dessiner(alpha: number): void {
    for (const m of this.tous) m.draw(alpha);
    for (const [k, b] of this.bulls.entries()) b.vibrer(this.temps, this.etats[3 + k].effort);
    for (const r of this.rampes) r.draw();
  }

  /** Les gravats posés sous le nez des engins qui roulent, à réveiller pour qu'ils soient poussés. */
  gravatsDevant(physics: CityPhysics): number[] {
    const zones = this.tous
      .map((m, i) => ({ m, i, bull: m instanceof Bulldozer }))
      .filter(({ m, i }) => !this.etats[i].mort && (m.velocity.length() > 0.4 || Math.abs(m.yawRate) > 0.1))
      .map(({ m, bull, i }) => {
        const v = i < 2 ? Math.min(3.5, m.velocity.length() * 0.12) : 0.4;
        return bull ? { m, bull, u0: -2.9, u1: BULL.devant.au + BULL.devant.long / 2, v: BULL.devant.large / 2, z: BULL.taille[2] } : { m, bull, u0: i < 2 ? -2.6 : -4.2, u1: (i < 2 ? 2.6 : 4.2) + v, v: i < 2 ? 1.4 : 1.9, z: 1.6 };
      });
    const out: number[] = [];
    if (!zones.length) return out;
    for (const u of physics.rubble) {
      const [x, y, z] = [physics.rest[7 * u], physics.rest[7 * u + 1], physics.rest[7 * u + 2]];
      for (const { m, u0, u1, v, z: haut } of zones) {
        const [dx, dy, dz] = [x - m.position.x, y - m.position.y, z - m.position.z];
        if (dx * dx + dy * dy > 90 || dz < -0.4 || dz > haut) continue;
        const [c, s] = [Math.cos(m.heading), Math.sin(m.heading)];
        const [a, b] = [dx * c + dy * s, -dx * s + dy * c];
        if (a > u0 && a < u1 && Math.abs(b) < v) {
          out.push(u);
          break;
        }
      }
    }
    return out;
  }
  /** Compte les cubes libres devant chaque lame (`data` : 12 nombres par cube, positions d'abord). */
  peser(data: Float32Array): void {
    this.bulls.forEach((b, k) => {
      let n = 0;
      const [c, s] = [Math.cos(b.heading), Math.sin(b.heading)];
      for (let o = 0; o < data.length; o += 12) {
        const [dx, dy] = [data[o] - b.position.x, data[o + 1] - b.position.y];
        const a = dx * c + dy * s;
        if (a > 2.5 && a < 8 && Math.abs(-dx * s + dy * c) < 3.6 && data[o + 2] > -0.5 && data[o + 2] < 4) n++;
      }
      this.etats[3 + k].charge = n;
    });
  }
}
