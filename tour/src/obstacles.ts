// Le parcours d'obstacles : sur chaque piste, deux murets en chicane, puis un gros bloc qui va et vient. Tout se
// calcule depuis le temps du niveau : chaque ordinateur voit la même chose sans rien s'envoyer.
import * as THREE from 'three/webgpu';
import { hazardTex } from './textures.ts';
import { horloge } from './zone.ts';

export interface Obstacle {
  /** Son milieu, le cap de sa piste, sa taille (le long de la piste, en travers, haut). */
  x: number;
  y: number;
  cap: number;
  taille: [number, number, number];
  /** Il va et vient en travers de la piste : de combien (m), en combien de temps (s), avec quel décalage. */
  course: number;
  periode: number;
  phase: number;
}
export const PARCOURS: Obstacle[] = [0, 1, 2, 3, 4, 5].flatMap((k) => {
  const cap = (k * Math.PI) / 3;
  const au = (r: number, v: number, taille: Obstacle['taille'], course = 0, periode = 1): Obstacle => ({ x: Math.cos(cap) * r - Math.sin(cap) * v, y: Math.sin(cap) * r + Math.cos(cap) * v, cap, taille, course, periode, phase: k * 1.7 });
  return [au(104, 4.7, [1.4, 9, 1.5]), au(90, -4.7, [1.4, 9, 1.5]), au(62, 0, [2, 6, 2.6], 6.5, 6 + (k % 3))];
});
/** Où il est maintenant, et sa vitesse (m/s) : [x, y, vx, vy]. */
export function ou(o: Obstacle): [number, number, number, number] {
  if (!o.course) return [o.x, o.y, 0, 0];
  const w = (2 * Math.PI) / o.periode;
  const a = horloge.t * w + o.phase;
  const [d, v] = [Math.sin(a) * o.course, Math.cos(a) * o.course * w];
  const [nx, ny] = [-Math.sin(o.cap), Math.cos(o.cap)];
  return [o.x + nx * d, o.y + ny * d, nx * v, ny * v];
}

export class Obstacles {
  readonly object = new THREE.Group();
  private liste: Obstacle[] = [];
  private readonly objets: THREE.Group[] = [];
  constructor() {
    const beton = new THREE.MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.85 });
    const raye = new THREE.MeshStandardMaterial({ map: hazardTex(5, 1), roughness: 0.6 });
    const rouge = new THREE.MeshStandardMaterial({ color: 0xc8281c, roughness: 0.5, metalness: 0.2 });
    const lampe = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.2, 0.2) });
    for (const o of PARCOURS) {
      const g = new THREE.Group();
      g.rotation.z = o.cap;
      const [l, w, h] = o.taille;
      const bloc = (t: number[], m: THREE.Material, x: number, y: number, z: number) => {
        const b = new THREE.Mesh(new THREE.BoxGeometry(t[0], t[1], t[2]), m);
        b.position.set(x, y, z);
        b.castShadow = b.receiveShadow = true;
        g.add(b);
      };
      bloc([l, w, h], o.course ? rouge : beton, 0, 0, h / 2);
      // La bande rayée, des deux côtés
      for (const s of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, 0.7), raye);
        p.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, s, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(s, 0, 0)));
        p.position.set(s * (l / 2 + 0.03), 0, h * 0.6);
        g.add(p);
      }
      if (o.course) for (const s of [-1, 1]) bloc([0.4, 0.4, 0.35], lampe, 0, s * (w / 2 - 0.5), h + 0.17);
      this.objets.push(g);
      this.object.add(g);
    }
  }
  poser(liste: Obstacle[]): void {
    this.liste = liste;
    this.object.visible = liste.length > 0;
    this.image();
  }
  image(): void {
    this.liste.forEach((o, k) => {
      const [x, y] = ou(o);
      this.objets[k].position.set(x, y, 0);
    });
  }
}
