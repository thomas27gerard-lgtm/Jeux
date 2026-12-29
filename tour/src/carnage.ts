// Ce qui arrive à un chevalier (ou à un archer) qu'une voiture percute : un pantin articulé, fait de points reliés par
// des bâtons (Verlet), qui s'écroule, roule sur le capot et traîne par terre ; plus le choc est fort, plus des membres
// s'arrachent. Avec le sang qui gicle, ses flaques, et ses taches sur la carrosserie. Du dessin seulement : chacun le
// calcule chez soi, rien ne passe par le réseau.
import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { type Archers, type Cavaliers, TAILLE, TAILLE_ARCHER } from './cavalier.ts';
import { type City, VOXEL, voxelAt } from './moteur/world.ts';
import { ENGINS, GENRES, type Parc, VOITURES } from './parc.ts';
import { dansLeTrou } from './trou.ts';

const [CORPS, PIECES, GOUTTES, FLAQUES, TACHES] = [46, 1300, 1600, 1500, 70];
/** Les premières places sont pour les grandes flaques : les gouttelettes ne les effacent pas. */
const GRANDES = 400;
const G = 14;
const H = 1 / 60;
/** [point a, point b, épaisseur, largeur, couleur, dépasse aux bouts] ; les bâtons `lien` ne se voient pas. */
type Baton = { a: number; b: number; l: number; e: number; w: number; c: number; bout: number; coupe: boolean; lien: boolean; raide: number; /** Le dessus du membre : il tourne avec lui. */ h?: THREE.Vector3 };
interface Pantin {
  p: Float32Array;
  o: Float32Array;
  n: number;
  batons: Baton[];
  /** De quel côté est la largeur du corps : la différence de ces deux points. */
  travers: [number, number];
  tete: number;
  /** Le premier de ses membres dessinés (voir cavalier.ts), ou -1 : des boîtes. */
  membres: number;
  casque: number;
  echelle: number;
  /** Les plaies ouvertes : le point, et combien de temps elles giclent encore (s). */
  plaies: { k: number; t: number }[];
  sang: number;
  dort: number;
  t: number;
  trace: number;
}
export type Sorte = 'cavalier' | 'cheval' | 'archer';

const [ACIER, ROBE, CUIR, PEAU, OR, BOIS, SANG] = [0x9aa2ab, 0x6b4527, 0x3a2a20, 0xe0ac82, 0xd9b13b, 0x7a4a22, 0x5c0404];

/** Le cheval : croupe, garrot, tête, museau, genoux et sabots (avant g, d, arrière g, d), queue. L'homme : tête, cou, bassin, coude et main gauches, droits, genou et pied gauches, droits, puis sa lance ou son arc. */

export class Carnage {
  readonly object = new THREE.Group();
  private readonly parc: Parc;
  private readonly city: () => City;
  private readonly corps: Pantin[] = [];
  private readonly modele: Cavaliers;
  private readonly archers: Archers;
  private readonly iMembres: THREE.InstancedMesh[];
  private readonly iPieces: THREE.InstancedMesh;
  private readonly iTetes: THREE.InstancedMesh;
  private readonly iGouttes: THREE.InstancedMesh;
  private readonly iFlaques: THREE.InstancedMesh;
  private readonly gouttes = Array.from({ length: GOUTTES }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: 0, vit: false }));
  private readonly taches: { m: THREE.InstancedMesh; n: number }[] = [];
  private goutte = 0;
  private flaque = 0;
  private petite = 0;
  private reste = 0;
  /** Une voiture roule sur un corps : laquelle, où, à quelle vitesse. */
  onEcrase: (i: number, at: THREE.Vector3, v: number) => void = () => {};
  private readonly quandEcrase = new Float32Array(ENGINS);
  private temps = 0;

  constructor(parc: Parc, city: () => City, modele: Cavaliers, archers: Archers) {
    this.parc = parc;
    this.modele = modele;
    this.archers = archers;
    this.city = city;
    const lot = (g: THREE.BufferGeometry, m: THREE.Material, n: number, ombre: boolean, vers: THREE.Object3D = this.object) => {
      const i = new THREE.InstancedMesh(g, m, n);
      i.frustumCulled = false;
      i.castShadow = ombre;
      i.receiveShadow = true;
      i.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      i.setColorAt(0, new THREE.Color());
      // (Toujours une au moins, invisible : la carte graphique est prête au premier choc)
      i.setMatrixAt(0, RIEN);
      vers.add(i);
      return i;
    };
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.62 });
    // Chaque membre, ramené au repère de son bâton
    const chair = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
    this.iMembres = [...modele.membres, ...archers.membres].map((g, k) => {
      const cheval = k < 12;
      const l = cheval ? modele.cheval : k < ARCHER ? modele.chevalier : archers.points;
      const [a, b] = (cheval ? OS_CHEVAL : OS_HOMME)[cheval ? k : (k - 12) % 11];
      const u = V.fromArray(l[b]).sub(P.fromArray(l[a]));
      repere(M, u.normalize(), dessus(u, new THREE.Vector3())).setPosition(P.fromArray(l[a]).add(E.fromArray(l[b])).multiplyScalar(0.5 * (k < ARCHER ? TAILLE : TAILLE_ARCHER)));
      return lot(g.clone().applyMatrix4(M.invert()), chair, CORPS, true);
    });
    this.iPieces = lot(new RoundedBoxGeometry(1, 1, 1, 2, 0.16), mat, PIECES, true);
    this.iTetes = lot(new THREE.SphereGeometry(1, 12, 9), mat, 2 * CORPS, true);
    this.iGouttes = lot(new THREE.SphereGeometry(1, 6, 5), new THREE.MeshStandardMaterial({ color: 0x8a0606, roughness: 0.25 }), GOUTTES, false);
    const tache = new THREE.CanvasTexture(eclaboussure());
    tache.colorSpace = THREE.SRGBColorSpace;
    const mouille = () => new THREE.MeshStandardMaterial({ map: tache, transparent: true, depthWrite: false, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide });
    this.iFlaques = lot(new THREE.PlaneGeometry(1, 1), mouille(), FLAQUES, false);
    this.iFlaques.renderOrder = 1;
    for (const c of parc.voitures) this.taches.push({ m: lot(new THREE.PlaneGeometry(1, 1), mouille(), TACHES, false, c.object), n: 0 });
  }

  vider(): void {
    this.corps.length = 0;
    for (const g of this.gouttes) g.vit = false;
    this.flaque = this.petite = 0;
    this.iFlaques.count = 1;
    for (let k = 0; k < FLAQUES; k++) this.iFlaques.setMatrixAt(k, RIEN);
    this.iFlaques.instanceMatrix.needsUpdate = true;
    this.taches.forEach((_, i) => this.laver(i));
    if (!this.endroits.length) this.chercher();
  }
  /** Une voiture neuve est propre. */
  laver(i: number): void {
    const t = this.taches[i];
    t.n = 0;
    t.m.count = 1;
    t.m.setMatrixAt(0, RIEN);
    t.m.instanceMatrix.needsUpdate = true;
  }

  /** `v` : l'élan reçu (m/s) ; `dechire` : 0 (il tombe entier) à 1 (en morceaux). */
  tomber(sorte: Sorte, at: THREE.Vector3, cap: number, v: THREE.Vector3, dechire: number): void {
    const cheval = sorte === 'cheval';
    const modele = cheval ? this.modele.cheval : sorte === 'cavalier' ? this.modele.chevalier : this.archers.points;
    const s = sorte === 'archer' ? TAILLE_ARCHER : TAILLE;
    const l = modele.map((q) => [...q]);
    const batons: Baton[] = [];
    const baton = (a: number, b: number, e: number, w: number, c: number, bout = 0.06, lien = false, raide = 1) =>
      void batons.push({ a, b, l: s * Math.hypot(l[a][0] - l[b][0], l[a][1] - l[b][1], l[a][2] - l[b][2]), e: e * s, w: w * s, c, bout: bout * s, coupe: false, lien, raide });
    if (cheval) {
      baton(0, 1, 0.66, 0.6, ROBE, 0.2);
      baton(1, 2, 0.4, 0.32, ROBE, 0.12);
      baton(2, 3, 0.3, 0.27, ROBE, 0.08);
      for (const k of [0, 1]) baton(1, 4 + k, 0.24, 0.22, ROBE, 0.1), baton(4 + k, 8 + k, 0.16, 0.16, 0x4a2f1b);
      for (const k of [2, 3]) baton(0, 4 + k, 0.28, 0.24, ROBE, 0.1), baton(4 + k, 8 + k, 0.16, 0.16, 0x4a2f1b);
      baton(0, 12, 0.1, 0.12, 0x20150e);
      for (const [a, b, r] of [[0, 2, 0.45], [1, 3, 0.35], [4, 5, 0.6], [6, 7, 0.6], [0, 4, 0.25], [0, 5, 0.25], [1, 6, 0.25], [1, 7, 0.25], [8, 9, 0.05], [10, 11, 0.05]]) baton(a, b, 0, 0, 0, 0, true, r);
    } else {
      const [habit, jambe] = sorte === 'archer' ? [0xb3261e, CUIR] : [ACIER, ACIER];
      baton(0, 1, 0.15, 0.15, PEAU, 0);
      baton(1, 2, 0.32, 0.5, habit, 0.1);
      for (const k of [3, 5]) baton(1, k, 0.15, 0.15, habit, 0.05), baton(k, k + 1, 0.12, 0.12, habit, 0.08);
      for (const k of [7, 9]) baton(2, k, 0.2, 0.19, jambe, 0.06), baton(k, k + 1, 0.16, 0.16, jambe, 0.08);
      for (const [a, b, r] of [[0, 2, 0.5], [3, 5, 0.15], [7, 9, 0.25], [1, 7, 0.15], [1, 9, 0.15], [3, 2, 0.1], [5, 2, 0.1]]) baton(a, b, 0, 0, 0, 0, true, r);
      // Ce qu'il lâche : sa lance, ou son arc
      baton(l.length - 2, l.length - 1, 0.07, 0.07, BOIS);
    }
    const corps: Pantin = { p: new Float32Array(3 * (l.length + 8)), o: new Float32Array(3 * (l.length + 8)), n: l.length, batons, travers: cheval ? [4, 5] : [3, 5], tete: cheval ? -1 : 0, membres: cheval ? 0 : sorte === 'cavalier' ? 12 : ARCHER, casque: 0xb3261e, echelle: s, plaies: [], sang: Math.min(1, 0.25 + dechire), dort: 0, t: 0, trace: 0 };
    const [cs, sn] = [Math.cos(cap), Math.sin(cap)];
    if (corps.membres >= 0) for (const q of batons) if (!q.lien) q.h = dessus(V.fromArray(l[q.b]).sub(P.fromArray(l[q.a])).normalize(), new THREE.Vector3()).applyAxisAngle(Z, cap);
    const roule = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(3 + v.length() * 0.18);
    const vit = Math.hypot(v.x, v.y);
    for (let k = 0; k < l.length; k++) {
      const [x, y, z] = l[k].map((q) => q * s);
      const [wx, wy, wz] = [at.x + x * cs - y * sn, at.y + x * sn + y * cs, at.z + z];
      corps.p.set([wx, wy, wz], 3 * k);
      // Le pare-chocs frappe bas : les jambes partent d'abord, le reste bascule sur le capot
      const bas = vit > 4 ? 1.08 - Math.min(0.5, (at.z < 1 ? wz : z) * 0.24) : 1;
      const f = 0.92 + Math.random() * 0.16;
      const vx = v.x * bas * f + roule.y * z - roule.z * y;
      const vy = v.y * bas * f + roule.z * x - roule.x * z;
      const vz = v.z * (0.6 + z * 0.35) + roule.x * y - roule.y * x;
      corps.o.set([wx - vx * H, wy - vy * H, wz - vz * H], 3 * k);
    }
    // Les membres qui s'arrachent
    const coupables = cheval ? [[1, 0.35], [3, 0.6], [4, 0.5], [5, 0.6], [6, 0.5], [7, 0.6], [8, 0.5], [9, 0.6], [10, 0.5]] : [[0, 0.7], [2, 0.7], [3, 0.6], [4, 0.7], [5, 0.6], [6, 0.65], [7, 0.55], [8, 0.65], [9, 0.55]];
    let coupes = 0;
    for (const [k, p] of coupables.sort(() => Math.random() - 0.5)) if (coupes < 5 && Math.random() < p * dechire) this.arracher(corps, k, v), coupes++;
    if (this.corps.length >= CORPS) this.corps.shift();
    this.corps.push(corps);
  }
  /** Le bâton `k` se détache du côté du corps, et part de son côté. */
  private arracher(c: Pantin, k: number, v: THREE.Vector3): void {
    const b = c.batons[k];
    if (b.coupe || 3 * c.n + 3 > c.p.length) return;
    // (La tête est au bout « a » de son bâton : c'est le cou qui lâche)
    const cote = k === 0 && c.tete === 0 ? 'b' : 'a';
    const vieux = b[cote];
    const bout = cote === 'a' ? b.b : b.a;
    const neuf = c.n++;
    c.p.copyWithin(3 * neuf, 3 * vieux, 3 * vieux + 3);
    c.o.copyWithin(3 * neuf, 3 * vieux, 3 * vieux + 3);
    b[cote] = neuf;
    b.coupe = true;
    // Les liens qui le retenaient lâchent aussi
    const suite = new Set([bout]);
    for (const q of c.batons) if (!q.lien && q !== b && q.a === bout) suite.add(q.b);
    c.batons = c.batons.filter((q) => !q.lien || !(suite.has(q.a) || suite.has(q.b)));
    const e = [v.x * 0.15 + (Math.random() - 0.5) * 9, v.y * 0.15 + (Math.random() - 0.5) * 9, 0.5 + Math.random() * 3.5];
    for (const q of [neuf, ...suite]) for (let d = 0; d < 3; d++) c.o[3 * q + d] -= e[d] * H * (0.8 + Math.random() * 0.4);
    c.plaies.push({ k: vieux, t: 1.6 }, { k: neuf, t: 1.1 });
  }

  /** Une gerbe de sang : `force` 0 à 1. */
  gicler(at: THREE.Vector3, v: THREE.Vector3, force: number): void {
    const n = Math.round(25 + 90 * force);
    const large = 2 + 5 * force;
    for (let k = 0; k < n; k++) {
      const g = Math.random() ** 0.5 * large;
      const [a, h] = [Math.random() * Math.PI * 2, Math.random()];
      const part = 0.25 + Math.random() * 0.95;
      this.une(at.x + (Math.random() - 0.5) * 0.5, at.y + (Math.random() - 0.5) * 0.5, at.z + (Math.random() - 0.5) * 0.6, v.x * part + Math.cos(a) * g, v.y * part + Math.sin(a) * g, h * (2.5 + 4.5 * force), 0.012 + Math.random() ** 3 * 0.05);
    }
    // Et une bruine plus fine, freinée par l'air
    for (let k = 0; k < 50 + 110 * force; k++) {
      const [a, g] = [Math.random() * Math.PI * 2, Math.random() * (1 + 3 * force)];
      const part = Math.random() * 0.6;
      this.une(at.x + (Math.random() - 0.5) * 0.9, at.y + (Math.random() - 0.5) * 0.9, at.z + (Math.random() - 0.4) * 0.9, v.x * part + Math.cos(a) * g, v.y * part + Math.sin(a) * g, Math.random() * 3.5, 0.007 + Math.random() * 0.008);
    }
    // La grosse flaque du choc, étirée dans le sens de la course
    const cap = Math.atan2(v.y, v.x);
    for (let k = 0; k < 2 + 4 * force; k++) this.flaquer(at.x + v.x * 0.05 * k + (Math.random() - 0.5) * 1.2, at.y + v.y * 0.05 * k + (Math.random() - 0.5) * 1.2, 1 + Math.random() * 1.7, cap, 1 + Math.min(2, v.length() * 0.07));
  }
  private une(x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number): void {
    const g = this.gouttes[this.goutte++ % GOUTTES];
    g.p.set(x, y, z);
    g.v.set(vx, vy, vz);
    g.r = r;
    g.vit = true;
  }
  private flaquer(x: number, y: number, taille: number, cap = Math.random() * 6.28, long = 1): void {
    if (dansLeTrou(x, y, 0.6)) return;
    const k = taille * long > 1.7 ? this.flaque++ % GRANDES : GRANDES + (this.petite++ % (FLAQUES - GRANDES));
    M.compose(P.set(x, y, 0.025 + (k % 40) * 0.0004), Q.setFromAxisAngle(Z, cap), E.set(taille * long, taille, 1));
    this.iFlaques.setMatrixAt(k, M);
    this.iFlaques.setColorAt(k, C.setHex(0x8c0400).multiplyScalar(0.7 + Math.random() * 0.6));
    this.iFlaques.count = this.petite ? Math.min(FLAQUES, GRANDES + this.petite) : Math.min(GRANDES, this.flaque);
    this.iFlaques.instanceMatrix.needsUpdate = this.iFlaques.instanceColor!.needsUpdate = true;
  }
  private readonly rayon = new THREE.Raycaster();
  /** Où le sang se pose sur la carrosserie, dans le repère de la voiture : cherché une fois au chargement (12 ms par ennemi écrasé, sinon). Elles ont toutes la même. */
  private endroits: { p: THREE.Vector3; nrm: THREE.Vector3 }[] = [];
  /** L'avant, le capot, le pare-brise, le toit. */
  private chercher(): void {
    const o = this.parc.voitures[0].object;
    o.updateMatrixWorld();
    const cibles: THREE.Object3D[] = [];
    o.traverse((q) => void ((q as THREE.Mesh).isMesh && !(q as THREE.InstancedMesh).isInstancedMesh && q.visible && cibles.push(q)));
    const inverse = o.matrixWorld.clone().invert();
    for (let k = 0; k < 90; k++) {
      // De devant (un peu au-dessus), vers le nez, le capot ou le pare-brise
      const but = new THREE.Vector3(Math.random() * 2.3 - 0.2, (Math.random() - 0.5) * 1.7, 0.1);
      const de = new THREE.Vector3(but.x + (Math.random() < 0.4 ? 3.5 : 1.2), but.y + (Math.random() - 0.5) * 0.6, Math.random() < 0.4 ? 0.2 : 3);
      but.applyMatrix4(o.matrixWorld);
      de.applyMatrix4(o.matrixWorld);
      this.rayon.set(de, but.sub(de).normalize());
      this.rayon.far = 6;
      const h = this.rayon.intersectObjects(cibles, false)[0];
      if (!h?.face) continue;
      const nrm = h.face.normal.clone().transformDirection(h.object.matrixWorld);
      if (nrm.dot(this.rayon.ray.direction) > 0) nrm.negate();
      nrm.transformDirection(inverse);
      this.endroits.push({ p: h.point.clone().applyMatrix4(inverse).addScaledVector(nrm, 0.012), nrm });
    }
  }
  /** Du sang sur la carrosserie. */
  tacher(i: number, n: number): void {
    const t = this.taches[i];
    if (!t || !this.endroits.length) return;
    for (let k = 0; k < n; k++) {
      const { p, nrm } = this.endroits[Math.floor(Math.random() * this.endroits.length)];
      const s = 0.14 + Math.random() ** 2 * 0.42;
      const q = t.n++ % TACHES;
      M.compose(p, Q.setFromUnitVectors(Z, nrm).multiply(new THREE.Quaternion().setFromAxisAngle(Z, Math.random() * 6.28)), E.set(s * (1 + Math.random()), s, 1));
      t.m.setMatrixAt(q, M);
      t.m.setColorAt(q, C.setHex(0x780606).multiplyScalar(0.75 + Math.random() * 0.5));
    }
    t.m.count = Math.max(1, Math.min(TACHES, t.n));
    t.m.instanceMatrix.needsUpdate = t.m.instanceColor!.needsUpdate = true;
  }

  // ---------------------------------------------------------------- la physique
  private pas(): void {
    this.temps += H;
    const { parc } = this;
    // Les engins, en repère local
    const engins = Array.from({ length: ENGINS }, (_, i) => {
      const m = parc.tous[i];
      return { i, x: m.position.x, y: m.position.y, z: m.position.z, cs: Math.cos(m.heading), sn: Math.sin(m.heading), vx: m.velocity.x, vy: m.velocity.y, l: i < VOITURES ? 2.25 : 3.6, w: i < VOITURES ? 1 : GENRES[i] === 'bull' ? 3.6 : GENRES[i] === 'grue' ? 2 : 1.6, mort: parc.etats[i].mort > 0 };
    }).filter((m) => !m.mort);
    const city = this.city();
    for (const c of this.corps) {
      c.t += H;
      const { p, o } = c;
      const pres = engins.filter((m) => Math.hypot(m.x - p[6], m.y - p[7]) < m.l + 4.5);
      if (c.dort > 0.8) {
        if (!pres.some((m) => Math.hypot(m.vx, m.vy) > 1)) continue;
        c.dort = 0;
      }
      let bouge = 0;
      const haut = p[8] > 1.2 && this.pres(city, p[6], p[7]);
      for (let k = 0; k < c.n; k++) {
        const [a, b, d] = [3 * k, 3 * k + 1, 3 * k + 2];
        let [vx, vy, vz] = [(p[a] - o[a]) * 0.998, (p[b] - o[b]) * 0.998, (p[d] - o[d]) * 0.998 - G * H * H];
        const v2 = vx * vx + vy * vy + vz * vz;
        // (Jamais plus de 45 m/s : un bâton coincé ne catapulte rien)
        if (v2 > 0.5625) {
          const f = 0.75 / Math.sqrt(v2);
          [vx, vy, vz] = [vx * f, vy * f, vz * f];
        }
        bouge = Math.max(bouge, vx * vx + vy * vy + (vz + G * H * H) ** 2);
        o[a] = p[a];
        o[b] = p[b];
        o[d] = p[d];
        p[a] += vx;
        p[b] += vy;
        p[d] += vz;
        // Les pierres du château
        if (haut && voxelAt(city, p[a], p[b], p[d]) >= 0) {
          if (voxelAt(city, p[a], p[b], o[d]) < 0) {
            p[d] = o[d];
            p[a] -= vx * 0.3;
            p[b] -= vy * 0.3;
          } else {
            [p[a], p[b], p[d]] = [o[a], o[b], o[d]];
          }
        }
      }
      for (let tour = 0; tour < 5; tour++) {
        for (const q of c.batons) {
          const [a, b] = [3 * q.a, 3 * q.b];
          const [x, y, z] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
          const l = Math.sqrt(x * x + y * y + z * z) || 1e-4;
          const f = ((l - q.l) / l) * 0.5 * q.raide;
          p[a] += x * f;
          p[a + 1] += y * f;
          p[a + 2] += z * f;
          p[b] -= x * f;
          p[b + 1] -= y * f;
          p[b + 2] -= z * f;
        }
        for (let k = 0; k < c.n; k++) {
          const [a, b, d] = [3 * k, 3 * k + 1, 3 * k + 2];
          for (const m of pres) this.pousser(p, o, a, m);
          const r = c.tete < 0 && k < 2 ? 0.3 : k < 3 ? 0.17 : 0.08;
          if (p[d] < r && p[d] > -1.2 && !dansLeTrou(p[a], p[b], -0.2)) {
            const chute = o[d] - p[d];
            p[d] = r;
            // Il racle le sol, il ne glisse pas dessus
            o[a] += (p[a] - o[a]) * 0.11;
            o[b] += (p[b] - o[b]) * 0.11;
            if (tour === 0 && chute > 0.09) {
              o[d] = p[d] + chute * 0.18;
              if (c.sang > 0.3 && Math.random() < 0.5) this.flaquer(p[a], p[b], 0.3 + chute * 5);
            }
          }
        }
      }
      // La traînée de sang de ce qui racle le sol
      c.trace += Math.sqrt(bouge);
      if (c.trace > 0.55 && c.t < 7) {
        c.trace = 0;
        const k = 3 * (Math.random() < 0.6 ? 2 : Math.floor(Math.random() * c.n));
        if (p[k + 2] < 0.4) this.flaquer(p[k], p[k + 1], 0.25 + Math.random() * 0.5 * c.sang, Math.atan2(p[k + 1] - o[k + 1], p[k] - o[k]), 2.2);
      }
      for (const w of c.plaies) {
        if (w.t <= 0) continue;
        w.t -= H;
        const k = 3 * w.k;
        // Par saccades, comme un cœur qui bat
        if (Math.sin(c.t * 22) > -0.2) for (let j = 0; j < 2; j++) this.une(p[k], p[k + 1], p[k + 2], (p[k] - o[k]) * 45 + (Math.random() - 0.5) * 3, (p[k + 1] - o[k + 1]) * 45 + (Math.random() - 0.5) * 3, (p[k + 2] - o[k + 2]) * 45 + Math.random() * 3.2 * w.t, 0.02 + Math.random() * 0.03);
        if (w.t <= 0 && p[k + 2] < 0.6) this.flaquer(p[k], p[k + 1], 1 + Math.random() * 0.8);
      }
      c.dort = bouge < 4e-5 ? c.dort + H : 0;
    }
    for (let k = this.corps.length - 1; k >= 0; k--) if (this.corps[k].p[8] < -9) this.corps.splice(k, 1);
    for (const g of this.gouttes) {
      if (!g.vit) continue;
      g.v.z -= G * H;
      g.p.addScaledVector(g.v, H);
      if (g.p.z > 0.02) continue;
      g.vit = g.p.z > -6 && dansLeTrou(g.p.x, g.p.y);
      if (!g.vit && g.r > 0.03) this.flaquer(g.p.x, g.p.y, g.r * (5 + Math.random() * 6), Math.atan2(g.v.y, g.v.x), 1 + Math.min(1.5, Math.hypot(g.v.x, g.v.y) * 0.1));
    }
  }
  /** Près d'un mur du château : sinon, pas la peine de chercher des pierres. */
  private pres(city: City, x: number, y: number): boolean {
    return city.buildings.some((b) => x > (b.x0 - 6) * VOXEL && x < (b.x0 + b.w + 6) * VOXEL && y > (b.y0 - 6) * VOXEL && y < (b.y0 + b.d + 6) * VOXEL);
  }
  /** Le point `a` est dans l'engin : le pare-chocs l'emporte, le capot le porte ; plus bas, il passe dessous. */
  private pousser(p: Float32Array, o: Float32Array, a: number, m: { i: number; x: number; y: number; z: number; cs: number; sn: number; vx: number; vy: number; l: number; w: number }): void {
    const [dx, dy, z] = [p[a] - m.x, p[a + 1] - m.y, p[a + 2] - m.z];
    const [x, y] = [dx * m.cs + dy * m.sn, -dx * m.sn + dy * m.cs];
    const voiture = m.i < VOITURES;
    const dessus = voiture ? (x > 0.75 ? 1.12 : x > -1.3 ? 1.5 : 1.2) : 2.6;
    if (Math.abs(x) > m.l || Math.abs(y) > m.w || z > dessus || z < -0.3) return;
    const v = Math.hypot(m.vx, m.vy);
    if (voiture && z < 0.42) {
      // Écrasé sous la caisse et les roues
      if (v > 4 && this.temps - this.quandEcrase[m.i] > 0.16) {
        this.quandEcrase[m.i] = this.temps;
        const at = new THREE.Vector3(p[a], p[a + 1], p[a + 2]);
        this.onEcrase(m.i, at, v);
        for (let k = 0; k < 14; k++) this.une(at.x, at.y, 0.2, m.vx * Math.random() * 0.5 + (Math.random() - 0.5) * 5, m.vy * Math.random() * 0.5 + (Math.random() - 0.5) * 5, Math.random() * 3, 0.02 + Math.random() * 0.035);
        this.flaquer(at.x, at.y, 1 + Math.random(), Math.atan2(m.vy, m.vx), 2);
      }
      o[a] = p[a] - m.vx * H * 0.25;
      o[a + 1] = p[a + 1] - m.vy * H * 0.25;
      return;
    }
    const devant = m.l - x;
    if (dessus - z < Math.min(devant, 0.5)) {
      // Sur le capot, il glisse vers l'arrière
      p[a + 2] = m.z + dessus;
      o[a + 2] = Math.max(o[a + 2], p[a + 2] - 0.03);
      o[a] += (p[a] - m.vx * H - o[a]) * 0.05;
      o[a + 1] += (p[a + 1] - m.vy * H - o[a + 1]) * 0.05;
      if (o[a + 2] > p[a + 2]) o[a + 2] = p[a + 2];
      return;
    }
    const cote = m.w - Math.abs(y);
    const [nx, ny] = devant < cote * 1.5 ? [m.l, y] : [x, Math.sign(y || 1) * m.w];
    p[a] = m.x + nx * m.cs - ny * m.sn;
    p[a + 1] = m.y + nx * m.sn + ny * m.cs;
    o[a] = p[a] - m.vx * H * 0.95;
    o[a + 1] = p[a + 1] - m.vy * H * 0.95;
  }

  // ---------------------------------------------------------------- le dessin
  image(dt: number): void {
    this.reste = Math.min(0.06, this.reste + dt);
    for (; this.reste >= H; this.reste -= H) this.pas();
    let [n, t] = [0, 0];
    const [u, w, h, a, b] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const piece = (couleur: number, sang: number, long: number, large: number, haut: number) => {
      if (n >= PIECES) return;
      M.makeBasis(u, w, h).scale(E.set(long, large, haut)).setPosition(P);
      this.iPieces.setMatrixAt(n, M);
      this.iPieces.setColorAt(n++, C.setHex(couleur).lerp(ROUGE, sang));
    };
    const combien = this.iMembres.map(() => 0);
    for (const c of this.corps) {
      const { p } = c;
      let membre = c.membres;
      const lat = V.set(p[3 * c.travers[0]] - p[3 * c.travers[1]], p[3 * c.travers[0] + 1] - p[3 * c.travers[1] + 1], p[3 * c.travers[0] + 2] - p[3 * c.travers[1] + 2]).normalize();
      for (const [k, q] of c.batons.entries()) {
        if (q.lien) continue;
        a.fromArray(p, 3 * q.a);
        b.fromArray(p, 3 * q.b);
        u.subVectors(b, a);
        const l = u.length() || 1e-3;
        u.divideScalar(l);
        // Un membre garde son dessus ; le tronc, lui, suit les épaules
        if (q.h && k > 1) h.copy(q.h).addScaledVector(u, -q.h.dot(u));
        else h.crossVectors(u, lat);
        if (h.lengthSq() < 0.01) h.crossVectors(u, Math.abs(u.z) < 0.9 ? Z : X);
        h.normalize();
        w.crossVectors(h, u);
        P.addVectors(a, b).multiplyScalar(0.5);
        const sale = c.sang * (0.15 + 0.35 * ((k * 0.37) % 1)) + (q.coupe ? 0.25 : 0);
        if (q.h) {
          q.h.copy(h);
          const i = this.iMembres[membre];
          const j = combien[membre++]++;
          if (j < CORPS) {
            i.setMatrixAt(j, M.makeBasis(u, w, h).setPosition(P));
            i.setColorAt(j, C.setHex(0xffffff).lerp(TREMPE, Math.min(0.85, sale * 1.3)));
          }
        } else piece(q.c, sale, l + 2 * q.bout, q.w, q.e);
        // L'encolure pliée ne montre pas le vide du poitrail
        if (k === 0 && c.tete < 0) {
          P.copy(b).addScaledVector(u, 0.08).addScaledVector(h, 0.12);
          piece(ROBE, sale, 0.34, 0.3, 0.5);
        }
        // La ceinture de l'archer
        if (k === 1 && c.membres < 0) piece(OR, sale, l * 0.12, q.w * 1.07, q.e * 1.07);
        if (q.coupe) {
          // La chair à vif, et l'os
          const du = k === 0 && c.tete === 0 ? 1 : -1;
          P.addVectors(a, b).multiplyScalar(0.5).addScaledVector(u, du * (l / 2 + q.bout));
          piece(SANG, 0, 0.06, q.w * 0.92, q.e * 0.92);
          P.addScaledVector(u, du * 0.05);
          piece(0xe8dcc4, 0.15, 0.12, q.w * 0.3, q.e * 0.3);
        }
      }
      if (c.membres < 0 && t + 2 <= 2 * CORPS) {
        const s = c.echelle;
        a.fromArray(p, 0);
        const cou = c.batons[0];
        u.fromArray(p, 3 * cou.b).sub(a).normalize();
        Q.setFromUnitVectors(Z, u.negate());
        this.iTetes.setMatrixAt(t, M.compose(a, Q, E.setScalar(0.15 * s)));
        this.iTetes.setColorAt(t++, C.setHex(PEAU).lerp(ROUGE, 0.35 * c.sang));
        this.iTetes.setMatrixAt(t, M.compose(a.addScaledVector(u, 0.05 * s), Q, E.set(0.18 * s, 0.18 * s, 0.17 * s)));
        this.iTetes.setColorAt(t++, C.setHex(c.casque).lerp(ROUGE, 0.2 * c.sang));
      }
    }
    let g = 0;
    for (const q of this.gouttes) {
      if (!q.vit) continue;
      const v = q.v.length();
      this.iGouttes.setMatrixAt(g++, M.compose(q.p, Q.setFromUnitVectors(X, V.copy(q.v).divideScalar(v || 1)), E.set(q.r * (1 + Math.min(2.2, v * 0.11)), q.r, q.r)));
    }
    for (const [i, k] of [[this.iPieces, n], [this.iTetes, t], [this.iGouttes, g], ...this.iMembres.map((m, j) => [m, Math.min(CORPS, combien[j])] as const)] as const) {
      if (!k) i.setMatrixAt(0, RIEN);
      i.count = Math.max(1, k);
      i.instanceMatrix.needsUpdate = true;
      if (i.instanceColor) i.instanceColor.needsUpdate = true;
    }
  }
}
const [M, P, E, V, C, Q] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Color(), new THREE.Quaternion()];
const RIEN = new THREE.Matrix4().makeScale(0, 0, 0);
const [X, Z, ROUGE] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Color(SANG)];
/** Un membre plein de sang (multiplie ses couleurs). */
const TREMPE = new THREE.Color(0.55, 0.03, 0.02);
/** Le premier membre de l'archer, après ceux du cheval (12) et du chevalier (11). */
const ARCHER = 23;
/** Les bâtons qu'on voit, dans l'ordre de `tomber`. */
const OS_CHEVAL = [[0, 1], [1, 2], [2, 3], [1, 4], [4, 8], [1, 5], [5, 9], [0, 6], [6, 10], [0, 7], [7, 11], [0, 12]];
const OS_HOMME = [[0, 1], [1, 2], [1, 3], [3, 4], [1, 5], [5, 6], [2, 7], [7, 8], [2, 9], [9, 10], [11, 12]];
/** Le dessus d'un membre au repos (corps droit, vers x) : perpendiculaire à `u` et à la largeur du corps. */
const dessus = (u: THREE.Vector3, h: THREE.Vector3) => {
  h.set(-u.z, 0, u.x);
  return (h.lengthSq() < 0.01 ? h.set(-u.y, u.x, 0) : h).normalize();
};
const repere = (m: THREE.Matrix4, u: THREE.Vector3, h: THREE.Vector3) => m.makeBasis(u, new THREE.Vector3().crossVectors(h, u), h);

/** Une éclaboussure (blanche : la couleur vient de chaque tache). */
export function eclaboussure(jets = 15): HTMLCanvasElement {
  const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff';
  const rond = (a: number, d: number, r: number) => {
    x.beginPath();
    x.arc(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, r, 0, 7);
    x.fill();
  };
  for (let k = 0; k < 26; k++) rond(Math.random() * 7, Math.random() * 38, 12 + Math.random() * 20);
  for (let k = 0; k < jets; k++) {
    const a = Math.random() * 7;
    const loin = 55 + Math.random() * 62;
    for (let d = 40; d < loin; d += 4) rond(a, d, 6 * (1 - d / (loin + 25)));
    rond(a, loin, 2 + Math.random() * 5);
  }
  for (let k = 0; k < 40; k++) rond(Math.random() * 7, 45 + Math.random() * 78, 0.8 + Math.random() * 2.6);
  return c;
}
