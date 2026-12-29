// Les ennemis à pied de « L'arène » : l'archer qui marche, le porteur de bouclier (de face, il arrête une voiture ; de côté,
// par derrière ou en boost, il tombe) et le costaud (plusieurs chocs, et une massue qu'il lève avant de frapper).
// L'hôte les mène ; chacun les dessine, là où l'hôte les dit.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Archers } from './cavalier.ts';
import { Voiture } from './conduite.ts';
import { REGLAGE, viePour } from './vagues.ts';
import { BULL_I, ENGINS, GENRES, GROS_BULL_I, type Parc, VOITURES } from './parc.ts';

export type Sorte = 'archer' | 'porteur' | 'costaud';
const SORTES: Sorte[] = ['archer', 'porteur', 'costaud'];
/**
 * L'allure (m/s), la vie (en chocs), à quelle distance il s'arrête (m) et ce qu'il blesse. `face` : jusqu'à quel angle (rad) le
 * bouclier couvre ; `rapide` : au-delà (m/s), il ne suffit plus. `leve` : le temps (s) que le costaud garde sa massue en l'air ;
 * `rond` : jusqu'où elle frappe (m).
 */
const SOLDAT = {
  archer: { allure: 4.2, vie: 1, arret: 36, large: 0 },
  porteur: { allure: 3.6, vie: 1, arret: 3, large: 0.3 },
  costaud: { allure: 3.1, vie: 5, arret: 5.5, large: 1.2 },
} as const;
const [FACE, RAPIDE, LEVE, ROND, MAX] = [1.05, 34, 0.95, 8.5, 80];
/** La taille du costaud, à côté d'un archer. */
const GRAND = 2;

interface Soldat {
  id: number;
  s: number;
  x: number;
  y: number;
  cap: number;
  vx: number;
  vy: number;
  vie: number;
  pas: number;
  recharge: number;
  /** Le dernier choc reçu ; sonné jusque-là ; sa massue tombe à (s ; -1 : baissée). */
  touche: number;
  sonne: number;
  coup: number;
  /** De quel côté il contourne une tour. */
  sens: number;
  gele?: number;
}
export interface MondeTroupe {
  parc: Parc;
  proies(): number[];
  longer(x: number, y: number, bx: number, by: number, cote: number): [number, number];
  tirer(x: number, y: number, cap: number, i: number): void;
  blesser(i: number, d: number): void;
  /** Donne ce coup de vitesse (m/s) à l'engin `i`. */
  pousser(i: number, vx: number, vy: number): void;
  /** À tous, moi compris : 0 un bouclier arrête l'engin `i`, 1 la massue tombe, 2 le costaud encaisse. */
  dire(quoi: number, x: number, y: number, i: number): void;
  tuer(id: number, v: number[], i: number): void;
}
type Boite = (l: number, w: number, h: number, c: number, x: number, y: number, z: number, ry?: number) => THREE.BufferGeometry;

export class Troupe {
  soldats: Soldat[] = [];
  private temps = 0;
  private readonly monde: MondeTroupe;
  private readonly corps: THREE.InstancedMesh[];
  private readonly massues: THREE.InstancedMesh;

  constructor(monde: MondeTroupe, archers: Archers, boite: Boite, habiller: (g: THREE.BufferGeometry, c: number) => THREE.BufferGeometry, lot: (g: THREE.BufferGeometry, n: number) => THREE.InstancedMesh) {
    this.monde = monde;
    // (Le dernier membre, c'est l'arc : eux n'en ont pas)
    const nu = mergeGeometries(archers.membres.slice(0, -1).map((g) => (g.index ? g.toNonIndexed() : g)))!;
    const casque = boite(0.36, 0.36, 0.2, 0x8d9298, 0.02, 0, 2.14);
    const porteur = mergeGeometries([
      habiller(nu, 0x3f6fd8), casque,
      boite(0.12, 1.5, 1.75, 0x2b4fa8, 0.85, 0, 1.1),
      ...[-1, 1].flatMap((k) => [boite(0.16, 0.12, 1.85, 0xc9ccd0, 0.86, 0.75 * k, 1.1), boite(0.16, 1.6, 0.12, 0xc9ccd0, 0.86, 0, 1.1 + 0.88 * k)]),
      boite(0.2, 0.42, 0.42, 0xd9a92e, 0.92, 0, 1.15),
    ])!;
    const costaud = mergeGeometries([habiller(nu, 0x9a34d0), casque, ...[-1, 1].map((k) => boite(0.12, 0.12, 0.34, 0xf1e6cc, 0.02, 0.24 * k, 2.32)), ...[-1, 1].map((k) => boite(0.42, 0.34, 0.2, 0x30343a, 0, 0.36 * k, 1.78))])!.scale(GRAND, GRAND, GRAND);
    this.corps = [habiller(archers.corps, 0x49b84a), porteur, costaud].map((g) => lot(g, MAX));
    // La massue, le long de x depuis son épaule
    this.massues = lot(mergeGeometries([boite(2.6, 0.22, 0.22, 0x5a3a20, 1.3, 0, 0), boite(1.1, 0.7, 0.7, 0x30343a, 2.7, 0, 0), ...[-1, 1].map((k) => boite(0.3, 0.3, 1.05, 0xc9ccd0, 2.7 + 0.25 * k, 0, 0))])!, 8);
    for (const i of [...this.corps, this.massues]) i.setColorAt(0, new THREE.Color(1, 1, 1));
  }
  vider(): void {
    this.soldats = [];
    this.temps = 0;
  }
  compter(s: Sorte): number {
    const k = SORTES.indexOf(s);
    return this.soldats.reduce((n, c) => n + (c.s === k ? 1 : 0), 0);
  }
  ajouter(id: number, sorte: Sorte, x: number, y: number): void {
    if (this.soldats.length >= MAX) return;
    this.soldats.push({ id, s: SORTES.indexOf(sorte), x, y, cap: Math.atan2(-y, -x), vx: 0, vy: 0, vie: viePour(SOLDAT[sorte].vie), pas: Math.random() * 6, recharge: 1 + 2 * Math.random(), touche: -9, sonne: -9, coup: -1, sens: Math.random() < 0.5 ? -1 : 1 });
  }
  estGele(c: Soldat): boolean {
    return (c.gele ?? -1) > this.temps;
  }
  /** Ceux qui sont dans ce rond sont figés `duree` s. */
  geler(x: number, y: number, r: number, duree: number): void {
    for (const c of this.soldats) if (Math.hypot(c.x - x, c.y - y) < r) [c.gele, c.coup] = [this.temps + duree, -1];
  }
  /** (Hôte) La glace éclate avec ce qu'elle tient ; un costaud y laisse trois chocs. */
  eclater(dans: (x: number, y: number) => boolean): void {
    for (const c of [...this.soldats]) if (dans(c.x, c.y) && (c.vie -= 3) < (c.s === 2 ? 1 : 9)) this.monde.tuer(c.id, [(Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, 4], -1);
  }
  /** Il n'est plus là : rend où il était, pour son pantin. */
  retirer(id: number): { sorte: Sorte; x: number; y: number; cap: number } | null {
    const c = this.soldats.find((o) => o.id === id);
    if (!c) return null;
    this.soldats = this.soldats.filter((o) => o !== c);
    return { sorte: SORTES[c.s], x: c.x, y: c.y, cap: c.cap };
  }

  /** Chez tous : le temps passe, et chez un invité, ils avancent entre deux messages. */
  avancer(dt: number, hote: boolean): void {
    this.temps += dt;
    for (const c of this.soldats) {
      if (this.estGele(c)) continue;
      if (!hote) [c.x, c.y] = [c.x + c.vx * dt, c.y + c.vy * dt];
      if (Math.hypot(c.vx, c.vy) > 0.5) c.pas += dt * [9, 8, 5][c.s];
    }
  }
  /** (Hôte) Ils marchent vers le joueur le plus proche, et l'attaquent chacun à leur façon. */
  mener(dt: number): void {
    const { parc } = this.monde;
    const proies = this.monde.proies().map((i) => ({ i, p: parc.tous[i].position }));
    for (const c of [...this.soldats]) {
      const { allure, arret } = SOLDAT[SORTES[c.s]];
      if (this.heurter(c)) continue;
      const [x0, y0] = [c.x, c.y];
      [c.vx, c.vy] = [0, 0];
      if (this.estGele(c) || this.temps < c.sonne) continue;
      let [but, d] = [null as (typeof proies)[number] | null, Infinity];
      for (const q of proies) {
        const l = Math.hypot(q.p.x - c.x, q.p.y - c.y);
        if (l < d) [but, d] = [q, l];
      }
      if (!but) continue;
      if (c.coup >= 0) {
        if (this.temps >= c.coup) this.frapper(c);
        continue;
      }
      const loin = d > arret;
      const [dx, dy] = loin ? this.monde.longer(c.x, c.y, but.p.x, but.p.y, c.sens) : [but.p.x - c.x, but.p.y - c.y];
      // (Le porteur se tourne lentement : on a le temps de le prendre de côté)
      const tour = Math.atan2(Math.sin(Math.atan2(dy, dx) - c.cap), Math.cos(Math.atan2(dy, dx) - c.cap));
      const vire = [4, 1.15, 1.7][c.s] * dt;
      c.cap += Math.max(-vire, Math.min(vire, tour));
      let [sx, sy] = [0, 0];
      const large = c.s === 2 ? 4 : 1.9;
      for (const o of this.soldats) {
        const [ex, ey] = [c.x - o.x, c.y - o.y];
        if (o === c || Math.abs(ex) > large || Math.abs(ey) > large) continue;
        const l = Math.hypot(ex, ey);
        if (l < large) [sx, sy] = [sx + (ex / (l + 0.1)) * (large - l), sy + (ey / (l + 0.1)) * (large - l)];
      }
      const v = loin && Math.abs(tour) < 1.3 ? allure * REGLAGE.vitesse : 0;
      c.x += (Math.cos(c.cap) * v + sx * 1.5) * dt;
      c.y += (Math.sin(c.cap) * v + sy * 1.5) * dt;
      [c.vx, c.vy] = [(c.x - x0) / dt, (c.y - y0) / dt];
      c.recharge -= dt;
      if (c.recharge > 0 || but.p.z > 4) continue;
      if (c.s === 0 && d < 58) {
        c.recharge = 3.2 * (0.8 + 0.5 * Math.random());
        this.monde.tirer(c.x, c.y, c.cap, but.i);
      } else if (c.s === 1 && d < arret + 0.8) {
        c.recharge = 1.3;
        this.monde.blesser(but.i, but.i >= ENGINS ? 0.34 : 0.03);
      } else if (c.s === 2 && d < arret + 1.5) {
        c.recharge = 2.6;
        c.coup = this.temps + LEVE;
      }
    }
  }
  /** La massue tombe : tout ce qui est autour est secoué. */
  private frapper(c: Soldat): void {
    const { parc } = this.monde;
    c.coup = -1;
    c.sonne = this.temps + 0.5;
    const [x, y] = [c.x + Math.cos(c.cap) * 3, c.y + Math.sin(c.cap) * 3];
    this.monde.dire(1, x, y, -1);
    parc.tous.forEach((m, i) => {
      const [dx, dy] = [m.position.x - x, m.position.y - y];
      const d = Math.hypot(dx, dy);
      if (d > ROND || m.position.z > 3 || parc.etats[i].mort || (i >= ENGINS && !this.monde.proies().includes(i))) return;
      const f = 1 - 0.5 * (d / ROND);
      this.monde.blesser(i, i >= ENGINS ? 1 : 0.16 * f);
      if (i < VOITURES) this.monde.pousser(i, (dx / (d + 0.1)) * 13 * f, (dy / (d + 0.1)) * 13 * f);
    });
  }
  /** (Le mode expert) Il a encore de la vie : il encaisse, sonné, un peu plus loin. Vrai s'il en meurt. */
  private achever(c: Soldat, m: { velocity: THREE.Vector2 }, elan: number[], i: number): boolean {
    if (c.vie > 1) {
      if (this.temps - c.touche < 0.7) return false;
      c.vie--;
      c.touche = this.temps;
      c.sonne = this.temps + 0.6;
      const v = m.velocity.length() || 1;
      [c.x, c.y] = [c.x + (m.velocity.x / v) * 2.5, c.y + (m.velocity.y / v) * 2.5];
      this.monde.dire(3, c.x, c.y, i);
      return false;
    }
    this.monde.tuer(c.id, elan, i);
    return true;
  }
  /** Un engin lui rentre dedans. Vrai s'il en meurt. */
  private heurter(c: Soldat): boolean {
    const { parc } = this.monde;
    const { large } = SOLDAT[SORTES[c.s]];
    for (let i = 0; i < ENGINS; i++) {
      const m = parc.tous[i];
      const [dx, dy] = [c.x - m.position.x, c.y - m.position.y];
      if (Math.abs(dx) > 9 || Math.abs(dy) > 9) continue;
      const v = m.velocity.length();
      if (parc.etats[i].mort || m.position.z > (c.s === 2 ? 4 : 2.4) || v < (i < VOITURES ? 5 : 1.5)) continue;
      const [cs, sn] = [Math.cos(m.heading), Math.sin(m.heading)];
      const [a, b] = [Math.abs(dx * cs + dy * sn), Math.abs(-dx * sn + dy * cs)];
      const [l, w] = GENRES[i] === 'bull' ? (i === GROS_BULL_I ? [6, 5] : [4, 2.8]) : [2.9, 1.6];
      if (a > l + large || b > w + large) continue;
      const elan = [m.velocity.x, m.velocity.y, 1.6 + v * 0.07];
      const giga = m instanceof Voiture && (m.giga > 0 || m.perce > 0 || m.salto === 8);
      const fort = giga || i === BULL_I || i === GROS_BULL_I || v > RAPIDE || (m instanceof Voiture && (m.turbo > 0 || m.niveauTurbo > 0 || (m.allumee && m.roquette > 0)));
      const gele = this.estGele(c);
      if (c.s === 0 || (c.s === 1 && (fort || gele))) {
        if (this.achever(c, m, elan, i)) return true;
        continue;
      }
      if (c.s === 1) {
        const de = Math.atan2(-dy, -dx) - c.cap;
        if (Math.abs(Math.atan2(Math.sin(de), Math.cos(de))) > FACE) {
          if (this.achever(c, m, elan, i)) return true;
          continue;
        }
        if (this.temps - c.touche < 0.6) continue;
        // De face : le bouclier tient, la voiture rebondit, et lui recule d'un pas
        c.touche = this.temps;
        c.sonne = this.temps + 0.45;
        [c.x, c.y] = [c.x + (m.velocity.x / v) * 1.3, c.y + (m.velocity.y / v) * 1.3];
        this.monde.pousser(i, -1.4 * m.velocity.x, -1.4 * m.velocity.y);
        this.monde.dire(0, c.x, c.y, i);
        continue;
      }
      if (this.temps - c.touche < 0.7) continue;
      c.touche = this.temps;
      c.vie -= gele || giga ? 3 : fort ? 2 : 1;
      if (c.vie <= 0) return this.monde.tuer(c.id, elan, i), true;
      c.sonne = this.temps + 1.1;
      c.coup = -1;
      [c.x, c.y] = [c.x + (m.velocity.x / v) * 2, c.y + (m.velocity.y / v) * 2];
      if (!giga && i < VOITURES) this.monde.pousser(i, -1.35 * m.velocity.x, -1.35 * m.velocity.y);
      this.monde.dire(2, c.x, c.y, i);
    }
    return false;
  }

  // ---------------------------------------------------------------- réseau
  etat(): number[][] {
    const dix = (v: number) => Math.round(v * 100) / 100;
    return this.soldats.map((c) => [c.id, c.s, dix(c.x), dix(c.y), dix(c.cap), c.vie, c.coup >= 0 ? 1 : 0]);
  }
  prendre(l: number[][]): void {
    const avant = new Map(this.soldats.map((c) => [c.id, c]));
    this.soldats = l.map(([id, s, x, y, cap, vie, leve]) => {
      const c = avant.get(id);
      if (!c || Math.hypot(c.x - x, c.y - y) > 8) return { id, s, x, y, cap, vie, vx: 0, vy: 0, pas: Math.random() * 6, recharge: 2, touche: -9, sonne: -9, coup: -1, sens: id % 2 ? 1 : -1 };
      if (vie < c.vie) c.touche = this.temps;
      const coup = leve ? (c.coup >= 0 ? c.coup : this.temps + LEVE) : -1;
      return Object.assign(c, { vx: (x - c.x) * 8 + c.vx * 0.2, vy: (y - c.y) * 8 + c.vy * 0.2, cap, vie, coup });
    });
  }

  // ---------------------------------------------------------------- le dessin
  image(): void {
    const [m, q, p, un] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(1, 1, 1)];
    const e = new THREE.Euler(0, 0, 0, 'ZYX');
    const teinte = new THREE.Color();
    const n = [0, 0, 0];
    let massues = 0;
    for (const c of this.soldats) {
      // Il se dandine en marchant ; sonné, il part en arrière
      const sonne = Math.max(0, Math.min(1, (c.sonne - this.temps) * 2));
      const saut = [0.12, 0.1, 0.22][c.s] * Math.abs(Math.sin(c.pas));
      q.setFromEuler(e.set(0.07 * Math.sin(c.pas), -0.28 * sonne, c.cap));
      this.corps[c.s].setMatrixAt(n[c.s], m.compose(p.set(c.x, c.y, saut), q, un));
      // (Un éclair blanc quand il encaisse)
      const eclair = Math.max(0, 1 - (this.temps - c.touche) * 5);
      this.corps[c.s].setColorAt(n[c.s]++, teinte.setScalar(1 + 2.5 * eclair));
      if (c.s !== 2 || massues >= 8) continue;
      const leve = c.coup >= 0 ? 1 - Math.max(0, c.coup - this.temps) / LEVE : 0;
      const tape = c.coup < 0 && this.temps < c.sonne && this.temps - c.touche > 0.7;
      const angle = tape ? 0.75 : -0.75 - 1.35 * Math.min(1, leve * 2);
      q.setFromEuler(e.set(0, angle, c.cap));
      this.massues.setMatrixAt(massues, m.compose(p.set(c.x + Math.sin(c.cap) * 1.1 + Math.cos(c.cap) * 0.4, c.y - Math.cos(c.cap) * 1.1 + Math.sin(c.cap) * 0.4, saut + 3), q, un));
      this.massues.setColorAt(massues++, teinte.setRGB(1 + 1.8 * leve, 1, 1));
    }
    for (const [i, combien] of [...this.corps.map((o, k) => [o, n[k]] as const), [this.massues, massues] as const]) {
      if (!combien) i.setMatrixAt(0, m.makeScale(0, 0, 0));
      i.count = Math.max(1, combien);
      i.instanceMatrix.needsUpdate = true;
      if (i.instanceColor) i.instanceColor.needsUpdate = true;
    }
  }
}
