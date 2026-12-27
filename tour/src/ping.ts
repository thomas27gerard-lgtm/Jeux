// Montrer un endroit aux autres : une balise de la couleur du joueur, avec son nom, qu'on voit à travers les murs.
import * as THREE from 'three/webgpu';
import { textTex } from './textures.ts';

export const COULEURS = ['#ff5b4d', '#4da3ff', '#ffd21a', '#5fdc7a', '#ff8ae2', '#ff9d3c'];
const DUREE = 6;
interface Balise {
  g: THREE.Group;
  onde: THREE.Mesh;
  nom: THREE.Sprite;
  age: number;
}
export class Pings {
  readonly object = new THREE.Group();
  private readonly balises = new Map<number, Balise>();

  montrer(at: number[], place: number, nom: string): void {
    this.oter(place);
    const couleur = COULEURS[((place % 6) + 6) % 6];
    const g = new THREE.Group();
    g.position.set(at[0], at[1], at[2]);
    const m = (opacity: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(couleur).multiplyScalar(1.6), transparent: true, opacity, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const fleche = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.7, 4).rotateX(-Math.PI / 2).translate(0, 0, 1.4), m(0.95));
    const mat = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 12, 6).rotateX(Math.PI / 2).translate(0, 0, 8), m(0.4));
    const onde = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40), m(0.9));
    onde.position.z = 0.1;
    const carte = new THREE.Sprite(new THREE.SpriteMaterial({ map: textTex(nom, { w: 256, h: 64, bg: 'rgba(10,11,15,0.75)', fg: couleur }), depthTest: false, depthWrite: false, transparent: true, sizeAttenuation: false, fog: false }));
    carte.scale.set(0.16, 0.04, 1);
    carte.position.z = 4.2;
    g.add(mat, fleche, onde, carte);
    g.traverse((o) => (o.renderOrder = 20));
    this.object.add(g);
    this.balises.set(place, { g, onde, nom: carte, age: 0 });
  }
  private oter(place: number): void {
    const b = this.balises.get(place);
    if (!b) return;
    b.g.removeFromParent();
    b.g.traverse((o) => {
      const { geometry, material } = o as THREE.Mesh;
      if (o !== b.nom) geometry?.dispose();
      else b.nom.material.map?.dispose();
      (material as THREE.Material | undefined)?.dispose();
    });
    this.balises.delete(place);
  }
  image(dt: number, oeil: THREE.Vector3): void {
    for (const [place, b] of this.balises) {
      b.age += dt;
      if (b.age > DUREE) {
        this.oter(place);
        continue;
      }
      // De loin, la balise grossit pour rester lisible
      const e = Math.max(1, oeil.distanceTo(b.g.position) / 45);
      b.g.scale.setScalar(e);
      b.g.children[1].position.z = Math.abs(Math.sin(b.age * 4)) * 0.7;
      b.onde.scale.setScalar(0.5 + ((b.age * 1.4) % 1) * 3.5);
      (b.onde.material as THREE.Material).opacity = 0.9 * (1 - ((b.age * 1.4) % 1));
    }
  }
}
