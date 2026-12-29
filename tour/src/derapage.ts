// Le dérapage du château, à la manière d'un jeu de kart : les étincelles qui jaillissent des roues, d'abord dorées,
// puis de la couleur du palier gagné. Un seul paquet de petits traits, réutilisés en boucle.
import * as THREE from 'three/webgpu';

/** Sans palier encore (doré), puis bleu, orange, violet. */
export const TEINTES = [[3.2, 2.1, 0.7], [0.4, 1.5, 3.6], [3.6, 1.2, 0.15], [2.8, 0.5, 3.4]] as const;
const MAX = 700;

export class Etincelles {
  readonly object: THREE.InstancedMesh;
  private readonly l = Array.from({ length: MAX }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), avec: new THREE.Vector3(), reste: 0, vie: 1, t: 0, g: 1 }));
  private suivante = 0;
  private vivantes = false;

  constructor() {
    const m = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.object = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.03, 0.03), m, MAX);
    this.object.frustumCulled = false;
    this.object.setColorAt(0, new THREE.Color());
    this.object.count = 0;
  }
  /** `n` étincelles de la teinte `t`, lancées de `p` vers `v` (m/s), emportées par l'élan `avec` de la voiture. */
  lancer(p: THREE.Vector3, v: THREE.Vector3, avec: THREE.Vector3, n: number, t: number, disperse = 2.2, g = 1): void {
    const h = () => (Math.random() - 0.5) * 2 * disperse;
    for (let k = 0; k < n; k++) {
      const e = this.l[this.suivante];
      this.suivante = (this.suivante + 1) % MAX;
      e.p.copy(p);
      e.avec.copy(avec);
      e.v.set(v.x + h(), v.y + h(), v.z + Math.abs(h()) * 0.8);
      e.vie = e.reste = 0.22 + Math.random() * 0.3;
      e.t = t;
      e.g = g * (0.7 + 0.6 * Math.random());
    }
    this.vivantes = true;
  }
  image(dt: number): void {
    if (!this.vivantes) return;
    const [m, q, e, d, x, c] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(1, 0, 0), new THREE.Color()];
    let n = 0;
    for (const s of this.l) {
      if (s.reste <= 0) continue;
      s.reste -= dt;
      s.v.z -= 13 * dt;
      s.p.addScaledVector(s.v, dt).addScaledVector(s.avec, dt);
      if (s.p.z < 0.04 && s.v.z < 0) s.v.z *= -0.4;
      const f = Math.max(0, s.reste / s.vie);
      const vite = s.v.length();
      q.setFromUnitVectors(x, d.copy(s.v).divideScalar(vite || 1));
      this.object.setMatrixAt(n, m.compose(s.p, q, e.set(Math.min(0.6, 0.1 + vite * 0.04) * s.g, s.g, s.g)));
      const [r, v, b] = TEINTES[s.t];
      this.object.setColorAt(n++, c.setRGB(r, v, b).multiplyScalar(0.3 + f));
    }
    this.object.count = n;
    this.vivantes = n > 0;
    this.object.instanceMatrix.needsUpdate = this.object.instanceColor!.needsUpdate = true;
  }
}
