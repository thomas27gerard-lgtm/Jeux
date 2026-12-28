// Ce qu'une voiture porte au château, un seul à la fois (touche X) : la lame chasse-neige, le leurre qui attire toutes les
// flèches, ou les barils de la voiture piégée.
import * as THREE from 'three/webgpu';
import { regrouper } from './regrouper.ts';

export const [RIEN, LAME, LEURRE, BOMBE] = [0, 1, 2, 3];
export const NOMS_EQUIPEMENT = ['Rien sur la voiture', 'Lame chasse-neige : pousse les cubes dans le trou', 'Leurre : toutes les flèches sont pour toi, roule vite !', 'Voiture piégée : fonce, et ton passager appuie sur le gros bouton'];
/** La lame (m) : devant le milieu de la voiture, sa hauteur, sa largeur selon son niveau, et la longueur de ses ailes. */
export const PELLE = { au: 2.75, haut: 1.05, demi: 2.6, aile: 1.3, large: [0, 3.2, 4.2, 5.2] } as const;

export class Equipement {
  readonly object = new THREE.Group();
  private readonly lames: THREE.Group[] = [];
  private readonly leurre = new THREE.Group();
  private readonly bombe = new THREE.Group();
  private readonly tourne = new THREE.Group();
  private readonly voyant: THREE.MeshStandardMaterial;
  private readonly gyro: THREE.MeshStandardMaterial;
  constructor() {
    const mat = (color: number, roughness = 0.5, metalness = 0.2) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const [jaune, noir, acier, rouge, blanc, bois] = [mat(0xffb81c), mat(0x1b1d21), mat(0x8c949e, 0.35, 0.8), mat(0xd3261b), mat(0xf4f0e6), mat(0x7a5230, 0.85)];
    this.voyant = new THREE.MeshStandardMaterial({ color: 0xff2010, emissive: 0xff2010, emissiveIntensity: 1 });
    this.gyro = new THREE.MeshStandardMaterial({ color: 0xff7a10, emissive: 0xff5a00, emissiveIntensity: 2 });
    const met = (vers: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      vers.add(o);
      return o;
    };
    // (z = 0 : 0,7 m au-dessus du sol)
    const sol = -0.68;
    for (const large of PELLE.large.slice(1)) {
      const g = new THREE.Group();
      const n = Math.round(large / 0.4);
      for (let k = 0; k < n; k++) met(g, new THREE.BoxGeometry(0.12, large / n - 0.01, PELLE.haut), k % 2 ? noir : jaune, PELLE.au, ((k + 0.5) / n - 0.5) * large, sol + PELLE.haut / 2);
      met(g, new THREE.BoxGeometry(0.26, large, 0.12), acier, PELLE.au + 0.06, 0, sol + 0.07);
      met(g, new THREE.BoxGeometry(0.2, large, 0.1), acier, PELLE.au + 0.02, 0, sol + PELLE.haut);
      for (const s of [-1, 1]) {
        met(g, new THREE.BoxGeometry(PELLE.aile, 0.1, PELLE.haut * 0.85), jaune, PELLE.au + PELLE.aile / 2, (s * large) / 2, sol + PELLE.haut * 0.43);
        met(g, new THREE.BoxGeometry(0.9, 0.12, 0.12), acier, PELLE.au - 0.5, s * 0.6, sol + 0.42);
      }
      this.lames.push(g);
    }
    // Le leurre : un mât, une cible qui tourne, un gyrophare, des fanions
    const l = this.leurre;
    met(l, new THREE.CylinderGeometry(0.06, 0.08, 1.5, 8).rotateX(Math.PI / 2), acier, -0.35, 0, 1.45);
    this.tourne.position.set(-0.35, 0, 2.75);
    [[0.95, rouge], [0.72, blanc], [0.48, rouge], [0.22, blanc]].forEach(([r, m], k) => met(this.tourne, new THREE.CylinderGeometry(r as number, r as number, 0.1 + 0.03 * k, 28).rotateZ(Math.PI / 2), m as THREE.Material, 0, 0, 0));
    l.add(this.tourne);
    met(l, new THREE.SphereGeometry(0.17, 14, 10), this.gyro, -0.35, 0, 3.85);
    for (const s of [-1, 1]) met(l, new THREE.BoxGeometry(0.5, 0.03, 0.34), rouge, -1.6, s * 0.7, 1.2);
    for (const s of [-1, 1]) met(l, new THREE.CylinderGeometry(0.02, 0.02, 1, 6).rotateX(Math.PI / 2), acier, -1.35, s * 0.7, 0.9);
    // Les barils : trois sur le capot, trois sur le toit, des bâtons de dynamite, un voyant
    const b = this.bombe;
    const baril = (x: number, y: number, z: number) => {
      met(b, new THREE.CylinderGeometry(0.27, 0.27, 0.72, 16).rotateX(Math.PI / 2), rouge, x, y, z);
      for (const h of [-0.22, 0.22]) met(b, new THREE.CylinderGeometry(0.29, 0.29, 0.06, 16).rotateX(Math.PI / 2), noir, x, y, z + h);
      met(b, new THREE.BoxGeometry(0.02, 0.2, 0.2), jaune, x + 0.28, y, z);
    };
    for (const y of [-0.58, 0, 0.58]) baril(1.5, y, 0.72);
    for (const y of [-0.45, 0.15]) baril(-0.55, y, 1.13);
    met(b, new THREE.BoxGeometry(0.8, 1.7, 0.08), bois, 1.45, 0, 0.36);
    for (let k = 0; k < 5; k++) met(b, new THREE.CylinderGeometry(0.06, 0.06, 0.62, 8).rotateZ(Math.PI / 2), rouge, -0.05, 0.42 + 0.1 * (k % 3), 0.84 + 0.1 * Math.floor(k / 3));
    met(b, new THREE.SphereGeometry(0.11, 12, 8), this.voyant, -0.05, -0.55, 0.9);
    this.object.add(...this.lames, l, b);
    regrouper(this.object, [...this.lames, l, this.tourne, b]);
  }
  montrer(quoi: number, niveau: number, t: number, charge: number): void {
    this.lames.forEach((g, k) => (g.visible = quoi === LAME && k === Math.max(1, niveau) - 1));
    this.leurre.visible = quoi === LEURRE;
    this.bombe.visible = quoi === BOMBE;
    this.bombe.scale.setScalar(1 + 0.06 * charge);
    this.tourne.rotation.z = t * 2.2;
    this.gyro.emissiveIntensity = Math.sin(t * 11) > 0 ? 6 : 0.4;
    this.voyant.emissiveIntensity = t % 0.7 < 0.18 ? 8 : 0.3;
  }
}
