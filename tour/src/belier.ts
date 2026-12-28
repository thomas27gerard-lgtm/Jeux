// La voiture-bélier : une grosse voiture blindée, très lente, avec un tronc d'arbre ferré pendu à une charpente. Elle
// seule enfonce les portes du château ; les archers la visent, et elle avance trop doucement pour les éviter.
import * as THREE from 'three/webgpu';
import { Engin } from './engins.ts';
import { REDRESSE } from './modeles.ts';
import { regrouper } from './regrouper.ts';
import { CarMesh } from './voiture3d.ts';

/** Sa taille (m), son échelle, son allure (m/s), où frappe la tête du tronc (devant, haut), et ce qu'un coup creuse (rayon, m). */
export const BELIER = { taille: [7.6, 3.1, 2.6], milieu: 0.8, echelle: 1.5, vitesse: 6.2, tete: [5.1, 1.75], trou: 1.6, minimum: 1.2 } as const;

export class VoitureBelier extends Engin {
  readonly mesh: InstanceType<typeof CarMesh>;
  /** Elle vient de frapper : elle recule un peu (s). */
  recul = 0;
  /** Quand il a frappé pour la dernière fois (s). */
  quand = -9;
  gel = 0;
  private balance = 0;
  private roule = 0;
  private readonly tronc = new THREE.Group();
  private readonly blindage: THREE.Group[] = [];
  constructor() {
    super();
    const caisse = new THREE.Group();
    caisse.position.z = 0.7 * BELIER.echelle;
    caisse.scale.setScalar(BELIER.echelle);
    this.object.add(caisse);
    this.mesh = new CarMesh(caisse, { hex: 0x4a4f57 }, 7);
    this.mesh.group.quaternion.copy(REDRESSE);
    const bois = new THREE.MeshStandardMaterial({ color: 0x6b4526, roughness: 0.85 });
    const clair = new THREE.MeshStandardMaterial({ color: 0x8a5d35, roughness: 0.8 });
    const fer = new THREE.MeshStandardMaterial({ color: 0x3a3e45, roughness: 0.35, metalness: 0.85 });
    const rouge = new THREE.MeshStandardMaterial({ color: 0xa8231c, roughness: 0.6 });
    const or = new THREE.MeshStandardMaterial({ color: 0xd9a92e, roughness: 0.35, metalness: 0.6 });
    const met = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, vers: THREE.Object3D = this.object) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      vers.add(o);
      return o;
    };
    // La charpente : quatre poteaux, un toit à deux pentes en planches
    for (const x of [-2.1, 2.3]) for (const y of [-1.45, 1.45]) met(new THREE.BoxGeometry(0.2, 0.2, 2.5), bois, x, y, 2.05);
    for (const x of [-2.1, 2.3]) met(new THREE.BoxGeometry(0.2, 3.2, 0.2), bois, x, 0, 3.25);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 7; k++) met(new THREE.BoxGeometry(0.72, 1.95, 0.09), k % 2 ? bois : clair, -2.3 + k * 0.77, s * 0.85, 3.72).rotation.x = -s * 0.5;
      met(new THREE.BoxGeometry(5.2, 0.16, 0.16), fer, 0.05, s * 1.75, 3.25);
      // Des boucliers sur les flancs
      for (const x of [-1.5, 0.1, 1.7]) {
        met(new THREE.CylinderGeometry(0.55, 0.55, 0.1, 20), k3(x) ? rouge : fer, x, s * 1.62, 1.75);
        met(new THREE.SphereGeometry(0.15, 10, 8), or, x, s * 1.68, 1.75);
      }
    }
    // Le tronc, pendu par deux chaînes, avec sa tête de fer
    const t = this.tronc;
    t.position.set(0.9, 0, 3.3);
    const pend = -1.5;
    met(new THREE.CylinderGeometry(0.42, 0.46, 6.4, 14).rotateZ(Math.PI / 2), clair, 0.4, 0, pend, t);
    for (const x of [-2.2, -0.6, 1, 2.6]) met(new THREE.CylinderGeometry(0.48, 0.48, 0.2, 14).rotateZ(Math.PI / 2), fer, x, 0, pend, t);
    met(new THREE.CylinderGeometry(0.62, 0.5, 0.7, 16).rotateZ(-Math.PI / 2), fer, 3.75, 0, pend, t);
    met(new THREE.SphereGeometry(0.62, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ(-Math.PI / 2), fer, 4.1, 0, pend, t);
    for (const s of [-1, 1]) met(new THREE.ConeGeometry(0.13, 0.8, 8), or, 3.9, s * 0.7, pend + 0.45, t).rotation.x = s * 0.6;
    for (const x of [-1.6, 1.6]) for (const s of [-1, 1]) met(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 6).rotateX(Math.PI / 2), fer, x, s * 0.3, pend / 2, t);
    this.object.add(t);
    // Le blindage acheté : des plaques en plus
    for (let k = 0; k < 2; k++) {
      const g = new THREE.Group();
      for (const s of [-1, 1]) met(new THREE.BoxGeometry(5, 0.14, 0.9), k ? or : fer, 0, s * (1.78 + 0.06 * k), 2.55 - k * 1.5, g);
      g.visible = false;
      this.object.add(g);
      this.blindage.push(g);
    }
    regrouper(this.object, [t, ...this.blindage]);
  }
  set renfort(n: number) {
    this.blindage.forEach((g, k) => (g.visible = k < n));
  }
  /** Où frappe la tête du tronc (m, monde). */
  tete(): [number, number, number] {
    const f = this.forward;
    return [this.position.x + f.x * BELIER.tete[0], this.position.y + f.y * BELIER.tete[0], this.position.z + BELIER.tete[1]];
  }
  cogner(): void {
    this.recul = 0.75;
    this.balance = 1;
    this.velocity.copy(this.forward).multiplyScalar(-3.4);
  }
  animer(dt: number): void {
    this.recul = Math.max(0, this.recul - dt);
    this.balance = Math.max(0, this.balance - dt * 0.9);
    this.roule += (this.speed / (0.36 * BELIER.echelle)) * dt;
  }
  override draw(alpha: number): void {
    super.draw(alpha);
    // Le tronc se balance : en arrière quand elle roule, en avant quand il frappe
    const u = 1 - this.balance;
    this.tronc.rotation.y = this.balance > 0 ? -0.22 * Math.cos(u * 9) * this.balance : Math.sin(this.roule * 0.7) * 0.015;
    this.mesh.animer(this.roule, this.yawRate * 0.5, 0.35 + Math.abs(this.speed) * 0.05, false, this.speed < -0.2);
  }
  get arriere(): THREE.Vector3 {
    return new THREE.Vector3(-Math.cos(this.heading), -Math.sin(this.heading), 0);
  }
}
const k3 = (x: number) => Math.round(x * 10) % 3 !== 1;
