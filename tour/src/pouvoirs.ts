// Les pouvoirs qu'on voit autour de la voiture : la bulle du bouclier, et la zone de gel (son disque et ses cristaux au
// sol, un bloc de glace autour de chaque ennemi pris). Les règles sont dans conduite.ts (SPECIAL), forces.ts, parc.ts et siege.ts.
import * as THREE from 'three/webgpu';
import { abs, cameraPosition, float, fract, normalWorld, positionLocal, positionWorld, smoothstep, uniform, vec3 } from 'three/tsl';

/** Un cube de tour gelé : bleu glacier, avec sa couleur d'avant qu'on devine encore (les dégâts restent lisibles). */
export function givrer(hex: number): number {
  const glace = [84, 178, 255];
  return [16, 8, 0].reduce((n, d, k) => n | (Math.round(((hex >> d) & 255) * 0.32 + glace[k] * 0.68) << d), 0);
}

const [ZONES, PICS, BLOCS] = [6, 60, 60];
interface Bulle {
  m: THREE.Mesh;
  force: { value: number };
  choc: { value: number };
  taille: number;
}
export class Pouvoirs {
  readonly object = new THREE.Group();
  private readonly bulles: Bulle[];
  private readonly temps = uniform(0);
  private readonly zones: { x: number; y: number; t: number; r: number; duree: number; disque: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>; pics: number[][] }[];
  private readonly iPics: THREE.InstancedMesh;
  private readonly iBlocs: THREE.InstancedMesh;

  constructor(voitures: number) {
    this.bulles = Array.from({ length: voitures }, () => {
      const [force, choc] = [uniform(0), uniform(0)];
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
      const bord = float(1).sub(abs(cameraPosition.sub(positionWorld).normalize().dot(normalWorld))).pow(2.2);
      const bande = smoothstep(float(0.86), float(1), fract(positionLocal.z.mul(1.4).sub(this.temps.mul(0.9))));
      m.colorNode = vec3(0.2, 1.5, 1.15).add(vec3(1.4, 1.2, 0.9).mul(choc)) as unknown as THREE.Node<'color'>;
      m.opacityNode = float(0.07).add(bord.mul(0.6)).add(bande.mul(0.14)).add(choc.mul(0.35)).mul(force).clamp(0, 0.9);
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), m);
      mesh.frustumCulled = false;
      mesh.scale.setScalar(0.001);
      this.object.add(mesh);
      return { m: mesh, force, choc, taille: 0 };
    });
    this.zones = Array.from({ length: ZONES }, () => {
      const disque = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.45, 1, 1.7), transparent: true, opacity: 0, depthWrite: false, fog: false }));
      disque.scale.setScalar(0.001);
      disque.renderOrder = 2;
      this.object.add(disque);
      return { x: 0, y: 0, t: -99, r: 10, duree: 6, disque, pics: [] };
    });
    const lot = (g: THREE.BufferGeometry, n: number, opacity: number) => {
      const i = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xa8e4ff, emissive: 0x2a86c0, emissiveIntensity: 0.6, roughness: 0.12, transparent: true, opacity, flatShading: true }), n);
      i.frustumCulled = false;
      i.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0));
      i.count = 1;
      this.object.add(i);
      return i;
    };
    this.iPics = lot(new THREE.ConeGeometry(0.32, 1, 5).rotateX(Math.PI / 2).translate(0, 0, 0.5), ZONES * PICS, 0.85);
    this.iBlocs = lot(new THREE.IcosahedronGeometry(1, 0), BLOCS, 0.5);
  }
  vider(): void {
    for (const z of this.zones) z.t = -99;
    for (const b of this.bulles) b.taille = 0;
  }
  /** La bulle de la voiture `i` arrête un coup. */
  parer(i: number): void {
    if (this.bulles[i]) this.bulles[i].choc.value = 1;
  }
  geler(x: number, y: number, t: number, rayon: number, duree: number): void {
    const z = this.zones.reduce((a, b) => (b.t < a.t ? b : a));
    // Une couronne de pointes au bord, d'autres semées dedans
    const pics = Array.from({ length: PICS }, (_, k) => {
      const [a, r] = k < 36 ? [(k / 36) * 2 * Math.PI, rayon * (0.94 + 0.08 * Math.random())] : [Math.random() * 2 * Math.PI, rayon * (0.3 + 0.6 * Math.sqrt(Math.random()))];
      return [x + Math.cos(a) * r, y + Math.sin(a) * r, 0.4 + 0.9 * Math.random(), a, r / rayon];
    });
    Object.assign(z, { x, y, t, r: rayon, duree, pics });
  }
  /** `voitures` : où est chacune, ce qu'il reste à sa bulle (s), et si on est assis dedans ; `geles` : les ennemis pris. */
  image(t: number, dt: number, voitures: { p: THREE.Vector3; bulle: number; dedans: boolean }[], geles: { x: number; y: number; z: number; gros: number }[]): void {
    this.temps.value = t;
    voitures.forEach(({ p, bulle, dedans }, i) => {
      const b = this.bulles[i];
      b.taille += ((bulle > 0 ? 1 : 0) - b.taille) * (1 - Math.exp(-dt * 11));
      b.choc.value *= Math.exp(-dt * 6);
      // (Elle clignote quand elle va lâcher)
      const fin = bulle > 0 && bulle < 1.5 ? 0.55 + 0.45 * Math.sin(t * 22) : 1;
      b.force.value = b.taille * fin * (dedans ? 0.3 : 1);
      b.m.position.set(p.x, p.y, p.z + 0.4);
      const r = b.taille < 0.02 ? 0.001 : b.taille * (1 + 0.05 * b.choc.value);
      b.m.scale.set(3.1 * r, 3.1 * r, 2.3 * r);
    });
    const [m, q, p, s] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3()];
    let n = 0;
    for (const z of this.zones) {
      const age = t - z.t;
      const la = age >= 0 && age < z.duree;
      const pousse = la ? Math.min(1, age / 0.28) : 0;
      const reste = la ? Math.min(1, (z.duree - age) / 0.6) : 0;
      z.disque.position.set(z.x, z.y, 0.09);
      z.disque.scale.setScalar(la ? z.r * (1 - (1 - pousse) ** 3) : 0.001);
      z.disque.material.opacity = 0.34 * reste;
      if (!la) continue;
      for (const [x, y, h, a, d] of z.pics) {
        const k = Math.max(0, Math.min(1, (age - 0.22 * d) / 0.16)) * reste;
        q.setFromAxisAngle(p.set(-Math.sin(a), Math.cos(a), 0), 0.35);
        this.iPics.setMatrixAt(n++, m.compose(p.set(x, y, -0.05), q, s.set(k, k, h * k)));
      }
    }
    this.poser(this.iPics, n);
    geles.slice(0, BLOCS).forEach((g, k) => {
      q.setFromAxisAngle(p.set(0, 0, 1), g.x * 3 + g.y);
      this.iBlocs.setMatrixAt(k, m.compose(p.set(g.x, g.y, g.z + 0.85 * g.gros), q, s.set(0.75 * g.gros, 0.75 * g.gros, 1.15 * g.gros)));
    });
    this.poser(this.iBlocs, Math.min(BLOCS, geles.length));
  }
  /** (Toujours un au moins, invisible : la carte graphique est prête au premier gel.) */
  private poser(i: THREE.InstancedMesh, n: number): void {
    if (!n) i.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0));
    i.count = Math.max(1, n);
    i.instanceMatrix.needsUpdate = true;
  }
}
