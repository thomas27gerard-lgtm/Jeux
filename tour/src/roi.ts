// Le roi : quand tout est par terre, il est éjecté des ruines, se relève et détale en hurlant. On l'attrape à pied, ou
// on lui roule dessus. L'hôte décide où il court ; les autres le suivent.
import * as THREE from 'three/webgpu';
import { FORT } from './batiments.ts';
import { LIMITE } from './carte.ts';
import { BELIER_I, ENGINS, type Parc, VOITURES } from './parc.ts';
import { dansLeTrou, TROU } from './trou.ts';

/** absent, il vole, il est sonné, il court, il est par terre (il a trébuché), attrapé, renversé */
export type Phase = 0 | 1 | 2 | 3 | 4 | 5 | 6;
const VITE = 8.3;
const G = 9.81;

export class Roi {
  readonly object = new THREE.Group();
  phase: Phase = 0;
  readonly position = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private cap = 0;
  private t = 0;
  private quandTombe = 0;
  private evite = 0;
  private cible = new THREE.Vector3();
  private readonly corps = new THREE.Group();
  private readonly membres: THREE.Group[] = [];
  private readonly couronne: THREE.Group;
  private readonly balise: THREE.Mesh;
  private readonly etoiles = new THREE.Group();
  private pas_ = 0;
  private tourne = 0;
  private readonly vc = new THREE.Vector3();
  private lachee = false;
  /** Il change d'état (chez tous). */
  onPhase: (p: Phase) => void = () => {};
  /** (Hôte) Attrapé par le joueur ou l'engin `i`. */
  onPris: (i: number) => void = () => {};

  constructor() {
    const m = (c: number, r = 0.75, k = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: k, flatShading: true });
    const [rouge, blanc, noir, peau, or, barbe, sombre, violet] = [m(0xb01e2a), m(0xf4f0e6), m(0x1c1c22), m(0xf0b48c), m(0xffc62e, 0.25, 0.8), m(0xd8d4cc), m(0x4a2f1b), m(0x5a2a8a)];
    const met = (g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, vers: THREE.Object3D) => {
      const o = new THREE.Mesh(g, mat);
      o.position.set(x, y, z);
      o.castShadow = true;
      vers.add(o);
      return o;
    };
    const c = this.corps;
    // Un gros ventre, un manteau rouge bordé d'hermine, une ceinture dorée
    met(new THREE.SphereGeometry(0.52, 14, 10).scale(1, 1.05, 1.1), violet, 0.02, 0, 1.12, c);
    met(new THREE.CylinderGeometry(0.42, 0.6, 0.62, 14).rotateX(Math.PI / 2), rouge, -0.03, 0, 0.86, c);
    met(new THREE.TorusGeometry(0.6, 0.09, 6, 18), blanc, -0.03, 0, 0.58, c);
    met(new THREE.TorusGeometry(0.53, 0.06, 6, 18), or, 0.02, 0, 1.02, c);
    met(new THREE.TorusGeometry(0.33, 0.12, 6, 16), blanc, 0, 0, 1.55, c);
    for (let k = 0; k < 7; k++) met(new THREE.SphereGeometry(0.035, 6, 5), noir, Math.cos(k * 0.9) * 0.67 - 0.03, Math.sin(k * 0.9) * 0.67, 0.6, c);
    // La cape
    const cape = met(new THREE.PlaneGeometry(1.15, 1.45, 5, 5).rotateY(-Math.PI / 2).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xb01e2a, roughness: 0.8, side: THREE.DoubleSide }), -0.62, 0, 0.95, c);
    cape.rotation.y = 0.35;
    // La tête : gros nez, barbe, yeux ronds
    const tete = new THREE.Group();
    tete.position.z = 1.86;
    c.add(tete);
    met(new THREE.SphereGeometry(0.3, 14, 10), peau, 0, 0, 0, tete);
    met(new THREE.SphereGeometry(0.09, 8, 6), peau, 0.31, 0, 0, tete);
    met(new THREE.ConeGeometry(0.25, 0.5, 9).rotateX(-Math.PI / 2), barbe, 0.14, 0, -0.32, tete);
    for (const s of [-1, 1]) {
      met(new THREE.SphereGeometry(0.075, 8, 6), blanc, 0.25, s * 0.11, 0.08, tete);
      met(new THREE.SphereGeometry(0.035, 6, 5), noir, 0.315, s * 0.11, 0.08, tete);
      met(new THREE.BoxGeometry(0.04, 0.13, 0.035), barbe, 0.29, s * 0.12, 0.19, tete).rotation.x = s * -0.5;
      met(new THREE.SphereGeometry(0.1, 7, 5).scale(1, 1, 0.45), barbe, 0.28, s * 0.09, -0.1, tete);
    }
    met(new THREE.SphereGeometry(0.075, 8, 6), noir, 0.27, 0, -0.17, tete);
    this.couronne = new THREE.Group();
    met(new THREE.CylinderGeometry(0.29, 0.26, 0.2, 14, 1, true).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffc62e, roughness: 0.25, metalness: 0.8, side: THREE.DoubleSide }), 0, 0, 0.1, this.couronne);
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      met(new THREE.ConeGeometry(0.07, 0.2, 5).rotateX(Math.PI / 2), or, Math.cos(a) * 0.28, Math.sin(a) * 0.28, 0.27, this.couronne);
      met(new THREE.SphereGeometry(0.035, 6, 5), rouge, Math.cos(a) * 0.29, Math.sin(a) * 0.29, 0.1, this.couronne);
    }
    this.couronne.position.z = 0.2;
    tete.add(this.couronne);
    // Les bras (0, 1), les jambes (2, 3)
    for (const s of [1, -1]) {
      const b = new THREE.Group();
      b.position.set(0, s * 0.5, 1.45);
      met(new THREE.CylinderGeometry(0.11, 0.14, 0.62, 8).rotateX(Math.PI / 2), rouge, 0, 0, -0.3, b);
      met(new THREE.SphereGeometry(0.12, 8, 6), peau, 0, 0, -0.68, b);
      c.add(b);
      this.membres.push(b);
    }
    for (const s of [1, -1]) {
      const j = new THREE.Group();
      j.position.set(0, s * 0.2, 0.62);
      met(new THREE.CylinderGeometry(0.11, 0.1, 0.5, 8).rotateX(Math.PI / 2), blanc, 0, 0, -0.25, j);
      met(new THREE.BoxGeometry(0.36, 0.18, 0.14), sombre, 0.08, 0, -0.54, j);
      c.add(j);
      this.membres.push(j);
    }
    for (let k = 0; k < 4; k++) met(new THREE.OctahedronGeometry(0.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 1.7, 0.4) }), Math.cos(k * 1.57) * 0.6, Math.sin(k * 1.57) * 0.6, 0, this.etoiles);
    c.scale.setScalar(1.35);
    this.balise = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.7, 4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.6, 0.2), transparent: true, opacity: 0.95, depthTest: false, fog: false }));
    this.balise.renderOrder = 20;
    this.object.add(c, this.balise, this.etoiles);
    this.object.visible = false;
  }
  get actif(): boolean {
    return this.phase > 0;
  }
  installer(): void {
    this.phase = 0;
    this.t = this.tourne = this.evite = 0;
    this.lachee = false;
    this.object.visible = false;
    this.corps.children.find((o) => o.children.length > 8)?.add(this.couronne);
    this.couronne.position.set(0, 0, 0.2);
    this.couronne.rotation.set(0, 0, 0);
  }
  private passer(p: Phase): void {
    if (p === this.phase) return;
    this.phase = p;
    this.t = 0;
    this.onPhase(p);
  }
  /** (Hôte) Le donjon l'éjecte, par-dessus la porte. */
  ejecter(): void {
    this.position.set(FORT.x + 8, FORT.y, 20);
    this.v.set(15, (Math.random() - 0.5) * 5, 15);
    this.cap = 0;
    this.passer(1);
  }
  /** (Hôte) */
  pas(dt: number, parc: Parc, conduit: (i: number) => boolean): void {
    if (!this.phase) return;
    this.t += dt;
    const p = this.position;
    if (this.phase === 1 || this.phase === 6) {
      this.v.z -= G * dt;
      p.addScaledVector(this.v, dt);
      if (p.z < 0) {
        p.z = 0;
        if (this.v.z < -4) {
          this.v.set(this.v.x * 0.45, this.v.y * 0.45, -this.v.z * 0.3);
          return;
        }
        this.v.multiplyScalar(Math.exp(-dt * 5)).setZ(0);
        if (this.phase === 1 && this.v.length() < 1) this.passer(2);
      }
      return;
    }
    if (this.phase === 2) return void (this.t > 2.6 && ((this.quandTombe = 7), this.passer(3)));
    if (this.phase === 5) return;
    // Attrapé ?
    for (let i = 0; i < parc.tous.length; i++) {
      if (parc.etats[i].mort || !conduit(i)) continue;
      const m = parc.tous[i];
      const [dx, dy] = [p.x - m.position.x, p.y - m.position.y];
      if (i >= ENGINS) {
        if (Math.hypot(dx, dy) < 2.2 && Math.abs(m.position.z) < 2) return this.pris(i, false);
        continue;
      }
      const [c, s] = [Math.cos(m.heading), Math.sin(m.heading)];
      const [a, b] = [Math.abs(dx * c + dy * s), Math.abs(-dx * s + dy * c)];
      const [l, w] = i < VOITURES ? [2.8, 1.5] : i === BELIER_I ? [5.4, 2] : [5.6, 3.8];
      if (a < l && b < w && m.position.z < 2 && m.velocity.length() > 2) {
        this.v.set(m.velocity.x * 0.8, m.velocity.y * 0.8, 5 + m.velocity.length() * 0.28);
        return this.pris(i, true);
      }
    }
    if (this.phase === 4) return void (this.t > 1.5 && ((this.quandTombe = 6 + Math.random() * 6), this.passer(3)));
    // Il fuit le plus proche, zigzague, et longe le bord du terrain et le trou
    let [fx, fy, pres] = [0, 0, Infinity];
    parc.tous.forEach((m, i) => {
      if (parc.etats[i].mort || !conduit(i)) return;
      const [dx, dy] = [p.x - m.position.x, p.y - m.position.y];
      const d = Math.hypot(dx, dy) || 1;
      pres = Math.min(pres, d);
      const f = 60 / Math.max(4, d) ** 1.6;
      [fx, fy] = [fx + (dx / d) * f, fy + (dy / d) * f];
      // Une voiture lui fonce dessus : au dernier moment, il saute de côté
      if (i < ENGINS && d < 15 && m.velocity.length() > 9 && this.evite <= 0) {
        const vers = (m.velocity.x * dx + m.velocity.y * dy) / (d * m.velocity.length());
        if (vers > 0.9 && Math.random() < 0.55) this.evite = (m.velocity.x * dy - m.velocity.y * dx > 0 ? 1 : -1) * 0.7;
      }
    });
    const r = Math.hypot(p.x - FORT.x, p.y - FORT.y) || 1;
    const dedans = Math.max(0, (r - (LIMITE - 60)) / 25);
    const dehors = Math.max(0, (48 - r) / 8);
    [fx, fy] = [fx + ((p.x - FORT.x) / r) * (dehors - dedans), fy + ((p.y - FORT.y) / r) * (dehors - dedans)];
    const [tx, ty] = [p.x - TROU.x, p.y - TROU.y];
    const rt = Math.hypot(tx, ty) || 1;
    if (rt < TROU.demi + 8) [fx, fy] = [fx + (tx / rt) * 4, fy + (ty / rt) * 4];
    let veut = Math.hypot(fx, fy) > 0.05 ? Math.atan2(fy, fx) : this.cap;
    veut += Math.sin(this.t * 2.3) * 0.7;
    this.cap += Math.max(-5 * dt, Math.min(5 * dt, Math.atan2(Math.sin(veut - this.cap), Math.cos(veut - this.cap))));
    const v = VITE * (pres > 45 ? 0.55 : 1);
    p.x += Math.cos(this.cap) * v * dt;
    p.y += Math.sin(this.cap) * v * dt;
    if (this.evite) {
      const s = Math.sign(this.evite);
      p.x += -Math.sin(this.cap) * s * 9 * dt;
      p.y += Math.cos(this.cap) * s * 9 * dt;
      this.evite = s * Math.max(0, Math.abs(this.evite) - dt * 1.6);
    }
    if (dansLeTrou(p.x, p.y, 1)) p.x += (tx / rt) * 3, (p.y += (ty / rt) * 3);
    if ((this.quandTombe -= dt) < 0) this.passer(4);
  }
  private pris(i: number, renverse: boolean): void {
    this.passer(renverse ? 6 : 5);
    this.onPris(i);
  }
  etat(): number[] | null {
    return this.phase ? [this.phase, ...[this.position.x, this.position.y, this.position.z, this.cap].map((v) => Math.round(v * 100) / 100)] : null;
  }
  /** (Invité) */
  prendre(e: number[] | null | undefined): void {
    if (!e) return;
    if (!this.phase || Math.hypot(this.position.x - e[1], this.position.y - e[2]) > 12) this.position.set(e[1], e[2], e[3]);
    this.cible.set(e[1], e[2], e[3]);
    this.cap = e[4];
    this.passer(e[0] as Phase);
  }
  image(dt: number, temps: number, oeil: THREE.Vector3, hote: boolean): void {
    this.object.visible = this.phase > 0;
    if (!this.phase) return;
    if (!hote) this.position.lerp(this.cible, 1 - Math.exp(-dt * 11)), (this.t += dt);
    const c = this.corps;
    const q = this.phase;
    this.object.position.copy(this.position);
    this.pas_ += dt * (q === 3 ? 17 : 0);
    const tombe = q === 1 || q === 6;
    this.tourne = tombe && this.position.z > 0.1 ? this.tourne + dt * 9 : 0;
    const couche = tombe ? 1 : q === 2 ? Math.max(0, 1 - this.t / 2.2) : q === 4 ? Math.min(1, this.t * 6) * Math.max(0, Math.min(1, (1.5 - this.t) * 3)) : 0;
    c.rotation.set(0, couche * 1.45 + this.tourne, 0);
    c.position.z = couche * 0.55 + (q === 3 ? Math.abs(Math.sin(this.pas_)) * 0.2 : 0);
    this.object.rotation.z = this.cap;
    c.rotation.x = q === 3 ? Math.sin(this.pas_) * 0.12 : 0;
    // Les bras en l'air, il panique ; attrapé, il se rend
    const agite = tombe ? temps * 16 : temps * 13;
    this.membres[0].rotation.set(-2.6 + Math.sin(agite) * 0.5, Math.cos(agite) * 0.5, 0);
    this.membres[1].rotation.set(2.6 - Math.sin(agite + 1) * 0.5, Math.cos(agite + 1) * 0.5, 0);
    if (q === 2) this.membres[0].rotation.set(-0.2, 0.4, 0), this.membres[1].rotation.set(0.2, 0.4, 0);
    const j = q === 3 ? Math.sin(this.pas_) * 1.1 : tombe ? Math.sin(agite) * 0.8 : 0;
    this.membres[2].rotation.y = j;
    this.membres[3].rotation.y = -j;
    this.etoiles.visible = q === 2 || q === 4 || (tombe && this.position.z < 0.3);
    this.etoiles.position.z = 1.5 + (1 - couche) * 1.6;
    this.etoiles.rotation.z = temps * 5;
    // Sa couronne roule par terre
    if (q >= 5 && !this.lachee) {
      this.lachee = true;
      const w = this.couronne.getWorldPosition(new THREE.Vector3());
      this.object.parent?.add(this.couronne);
      this.couronne.position.copy(w);
      this.vc.set(Math.cos(this.cap) * 4 + 1, Math.sin(this.cap) * 4, 6);
    }
    if (this.lachee) {
      this.vc.z -= G * dt;
      this.couronne.position.addScaledVector(this.vc, dt);
      if (this.couronne.position.z < 0.35) {
        this.couronne.position.z = 0.35;
        this.vc.set(this.vc.x * 0.98, this.vc.y * 0.98, Math.abs(this.vc.z) * 0.45);
      }
      this.couronne.rotation.set(Math.PI / 2, 0, 0);
      this.couronne.rotateZ(temps * 6);
    }
    const e = Math.max(1, oeil.distanceTo(this.position) / 40);
    this.balise.visible = q < 5;
    this.balise.scale.setScalar(e);
    this.balise.position.z = 3.6 + e * (1 + Math.abs(Math.sin(temps * 5)) * 0.6);
  }
}
