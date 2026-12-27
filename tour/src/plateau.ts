import * as THREE from 'three/webgpu';
import { hazardTex } from './textures.ts';

// Le plateau tournant : le bâtiment tourne sur lui-même. Ses cubes gardent leur place de construction (le repère du
// bâtiment) ; ici, on passe de ce repère au monde. Tourner ne change pas la distance au centre : un point à moins de
// `rayon` m est toujours dans le repère du bâtiment, partout où l'on parle de coups ou de cubes debout.
export const PLATEAU = { actif: false, rayon: 24, angle: 0, vitesse: 0 };

const tourner = (p: ArrayLike<number>, a: number): [number, number, number] => {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]];
};
const dessus = (p: ArrayLike<number>) => PLATEAU.actif && p[0] * p[0] + p[1] * p[1] < PLATEAU.rayon ** 2;
/** Du repère du bâtiment au monde, et retour (un point, m). */
export const versMonde = (p: ArrayLike<number>): [number, number, number] => (dessus(p) ? tourner(p, PLATEAU.angle) : [p[0], p[1], p[2]]);
export const versBatiment = (p: ArrayLike<number>): [number, number, number] => (dessus(p) ? tourner(p, -PLATEAU.angle) : [p[0], p[1], p[2]]);
/** Une direction du monde, dans le repère du bâtiment (dans l'autre sens : `sens` -1). */
export const direction = (d: ArrayLike<number>, sens = 1): [number, number, number] => (PLATEAU.actif ? tourner(d, -PLATEAU.angle * sens) : [d[0], d[1], d[2]]);
/** La vitesse (m/s) d'un point du monde posé sur le plateau. */
export const entraine = (p: ArrayLike<number>): [number, number, number] => (dessus(p) ? [-p[1] * PLATEAU.vitesse, p[0] * PLATEAU.vitesse, 0] : [0, 0, 0]);

/** Le disque d'acier sous le bâtiment, qui tourne avec lui. */
export class Disque {
  readonly object = new THREE.Group();
  constructor() {
    const acier = new THREE.MeshStandardMaterial({ color: 0x6d747c, roughness: 0.45, metalness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const raye = new THREE.MeshStandardMaterial({ map: hazardTex(30, 1), roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    const plat = new THREE.Mesh(new THREE.CircleGeometry(11.4, 64), acier);
    plat.position.z = 0.025;
    const g = new THREE.RingGeometry(11.4, 12.4, 96, 1);
    for (let k = 0; k < g.attributes.uv.count; k++) g.attributes.uv.setXY(k, (k % 97) / 96, k < 97 ? 0 : 1);
    const bord = new THREE.Mesh(g, raye);
    bord.position.z = 0.03;
    const nervure = new THREE.MeshStandardMaterial({ color: 0x3f454c, roughness: 0.6, metalness: 0.6 });
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8;
      const n = new THREE.Mesh(new THREE.BoxGeometry(4, 0.18, 0.05), nervure);
      n.position.set(Math.cos(a) * 9.2, Math.sin(a) * 9.2, 0.05);
      n.rotation.z = a;
      this.object.add(n);
    }
    this.object.add(plat, bord);
    this.object.traverse((o) => (o.receiveShadow = true));
    this.object.visible = false;
  }
  image(): void {
    this.object.visible = PLATEAU.actif;
    this.object.rotation.z = PLATEAU.angle;
  }
}
