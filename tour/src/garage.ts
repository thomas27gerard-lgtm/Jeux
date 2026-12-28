// Le mini garage du camp : un portique vert qu'on traverse. L'engin qui passe dans sa zone est réparé (parc.ts), des croix
// vertes montent autour de lui, et sa tôle se redresse à mesure que sa vie remonte.
import * as THREE from 'three/webgpu';

/** Où il est (m), et la zone qui répare : longueur, largeur. Un niveau le place par son plan. */
export const GARAGE = { actif: false, x: 0, y: 0, cap: 0, long: 10, large: 7.4, soin: 0.55 };
export function reglerGarage(ou: [number, number, number] | null): void {
  GARAGE.actif = !!ou;
  if (ou) [GARAGE.x, GARAGE.y, GARAGE.cap] = ou;
}
export function auGarage(x: number, y: number): boolean {
  if (!GARAGE.actif) return false;
  const [c, s, dx, dy] = [Math.cos(GARAGE.cap), Math.sin(GARAGE.cap), x - GARAGE.x, y - GARAGE.y];
  return Math.abs(dx * c + dy * s) < GARAGE.long / 2 && Math.abs(-dx * s + dy * c) < GARAGE.large / 2;
}
const croix = (s: number) => {
  const f = new THREE.Shape();
  const [a, b] = [s * 0.32, s];
  ([[-a, -b], [a, -b], [a, -a], [b, -a], [b, a], [a, a], [a, b], [-a, b], [-a, a], [-b, a], [-b, -a], [-a, -a]] as const).forEach(([x, y], k) => (k ? f.lineTo(x, y) : f.moveTo(x, y)));
  return f;
};
const COMBIEN = 70;

export class Garage {
  readonly object = new THREE.Group();
  private readonly portique = new THREE.Group();
  private readonly zone: THREE.MeshBasicMaterial;
  private readonly enseigne: THREE.Mesh;
  private readonly bulles: THREE.InstancedMesh;
  private readonly l: { p: THREE.Vector3; t: number }[] = [];
  constructor() {
    const mat = (color: number, rough = 0.6) => new THREE.MeshStandardMaterial({ color, roughness: rough });
    const [bois, vert, blanc] = [mat(0x7a5230, 0.9), mat(0x2f9e4f), mat(0xf4f1e6)];
    const met = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      this.portique.add(o);
      return o;
    };
    const L = GARAGE.large / 2 + 0.3;
    for (const x of [-3, 3]) {
      for (const y of [-L, L]) met(new THREE.BoxGeometry(0.42, 0.42, 5.2), bois, x, y, 2.6);
      met(new THREE.BoxGeometry(0.42, 2 * L + 0.9, 0.42), bois, x, 0, 5.2);
    }
    // Un toit à deux pentes, rayé vert et blanc
    for (const s of [-1, 1]) for (let k = 0; k < 6; k++) {
      const o = met(new THREE.BoxGeometry(1.32, 4.9, 0.14), k % 2 ? blanc : vert, -3.3 + k * 1.32, s * 2.2, 6.1);
      o.rotation.x = -s * 0.42;
    }
    const lueur = new THREE.MeshStandardMaterial({ color: 0x39e06a, emissive: 0x1fd455, emissiveIntensity: 1.6 });
    this.enseigne = met(new THREE.ExtrudeGeometry(croix(0.85), { depth: 0.3, bevelEnabled: false }).translate(0, 0, -0.15).rotateX(Math.PI / 2), lueur, 0, 0, 8.6);
    this.zone = new THREE.MeshBasicMaterial({ color: 0x35e070, transparent: true, opacity: 0.3, depthWrite: false });
    const sol = new THREE.Mesh(new THREE.PlaneGeometry(GARAGE.long, GARAGE.large), this.zone);
    sol.position.z = 0.09;
    const signe = new THREE.Mesh(new THREE.ShapeGeometry(croix(1.7)), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false }));
    signe.position.z = 0.12;
    signe.renderOrder = 1;
    this.portique.add(sol, signe);
    this.bulles = new THREE.InstancedMesh(new THREE.ShapeGeometry(croix(0.2)), new THREE.MeshBasicMaterial({ color: 0x8bffb0, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide, fog: false }), COMBIEN);
    this.bulles.frustumCulled = false;
    this.object.add(this.portique, this.bulles);
    this.object.visible = false;
  }
  placer(): void {
    this.object.visible = GARAGE.actif;
    this.portique.position.set(GARAGE.x, GARAGE.y, 0);
    this.portique.rotation.z = GARAGE.cap;
    this.l.length = 0;
  }
  /** `soignes` : les engins qui se réparent en ce moment. */
  image(dt: number, t: number, camera: THREE.Camera, soignes: THREE.Vector3[]): void {
    if (!GARAGE.actif) return;
    this.enseigne.rotation.z = t * 1.2;
    this.zone.opacity = soignes.length ? 0.5 + 0.2 * Math.sin(t * 14) : 0.24 + 0.08 * Math.sin(t * 2.4);
    for (const p of soignes) if (this.l.length < COMBIEN && Math.random() < dt * 45) this.l.push({ p: new THREE.Vector3(p.x + (Math.random() - 0.5) * 5, p.y + (Math.random() - 0.5) * 3.6, 0.3 + Math.random() * 1.2), t: 0 });
    const [m, e] = [new THREE.Matrix4(), new THREE.Vector3()];
    for (let k = this.l.length - 1; k >= 0; k--) {
      const b = this.l[k];
      b.t += dt / 1.1;
      b.p.z += dt * 2.6;
      if (b.t >= 1) this.l.splice(k, 1);
    }
    this.l.forEach((b, k) => this.bulles.setMatrixAt(k, m.compose(b.p, camera.quaternion, e.setScalar(Math.sin(Math.PI * b.t) * 1.3))));
    this.bulles.count = this.l.length;
    this.bulles.visible = this.l.length > 0;
    this.bulles.instanceMatrix.needsUpdate = true;
  }
}
