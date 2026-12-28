// Le trou : un puits rond dans le sol, tout noir au fond, son bord jaune et noir, et le tourbillon qui aspire les
// cubes : des traînées qui tournent au sol et descendent en spirale, des étincelles qui plongent, une lueur au fond.
// Plus il avale, plus tout s'accélère et vire du bleu à l'or ; chaque cube qui entre lance un anneau de lumière.
import * as THREE from 'three/webgpu';
import { atan, float, fract, length, log, mix, positionLocal, smoothstep, uniform, vec3 } from 'three/tsl';
import { hazardTex } from './textures.ts';
import { ASPIRE, TROU } from './trou.ts';

export class Fosse {
  readonly object = new THREE.Group();
  private readonly tour = uniform(0);
  private readonly force = uniform(0.3);
  private readonly etincelles: THREE.InstancedMesh;
  private readonly grains = Array.from({ length: 260 }, () => ({ a: Math.random() * 6.28, t: Math.random(), v: 0.7 + Math.random() * 0.6 }));
  private readonly anneaux: { m: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number }[] = [];
  private attente = 0;
  constructor() {
    const { x, y, demi, fond } = TROU;
    this.object.position.set(x, y, 0);
    // La paroi, du béton en haut au noir complet
    const paroi = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false });
    const p = smoothstep(float(-fond * 0.6), float(0), positionLocal.z.sub(fond / 2));
    paroi.colorNode = mix(vec3(0, 0, 0), vec3(0.2, 0.21, 0.23), p.pow(1.6)) as unknown as THREE.Node<'color'>;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(demi, demi, fond, 72, 8, true).rotateX(Math.PI / 2), paroi);
    tube.position.z = -fond / 2;
    const noir = new THREE.Mesh(new THREE.CircleGeometry(demi, 72), new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }));
    noir.position.z = -fond * 0.62;
    // Le bord
    const anneau = new THREE.RingGeometry(demi - 0.02, demi + 0.9, 96, 1);
    const uv = anneau.attributes.uv;
    const pos = anneau.attributes.position;
    for (let k = 0; k < uv.count; k++) {
      const a = (k % 97) / 96;
      uv.setXY(k, a, Math.hypot(pos.getX(k), pos.getY(k)) > demi + 0.4 ? 1 : 0);
    }
    const bord = new THREE.Mesh(anneau, new THREE.MeshStandardMaterial({ map: hazardTex(34, 0.6), roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    bord.position.z = 0.02;
    bord.receiveShadow = true;
    // Le tourbillon : un entonnoir dans le puits, et des traînées au sol tout autour
    const r = length(positionLocal.xy);
    const a = atan(positionLocal.y, positionLocal.x).div(Math.PI * 2);
    const trait = (bras: number, serre: number, vite: number, fin: number) => smoothstep(float(fin), float(1), fract(a.mul(bras).add(log(r.max(0.3)).mul(serre)).sub(this.tour.mul(vite))));
    const matiere = (opacite: THREE.Node<'float'>, couleur: THREE.Node<'vec3'>) => {
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
      m.colorNode = couleur as unknown as THREE.Node<'color'>;
      m.opacityNode = opacite;
      return m;
    };
    const chaud = (froid: unknown, or: unknown) => mix(froid as never, or as never, smoothstep(float(0.6), float(1.6), this.force)) as unknown as THREE.Node<'vec3'>;
    const profil = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => new THREE.Vector2(0.5 + (demi - 0.6) * (k / 8), -fond * 0.6 * (1 - k / 8) ** 1.6 - 0.15));
    const entonnoir = new THREE.Mesh(
      new THREE.LatheGeometry(profil, 72).rotateX(Math.PI / 2),
      matiere(trait(5, 2.2, 0.9, 0.35).mul(0.6).add(trait(3, 3.1, 0.6, 0.6).mul(0.5)).mul(smoothstep(float(0.4), float(3), r)).mul(this.force) as unknown as THREE.Node<'float'>, chaud(vec3(0.3, 0.55, 1.1), vec3(1.7, 0.85, 0.25))),
    );
    const large = smoothstep(float(ASPIRE), float(demi + 1.2), r).mul(smoothstep(float(demi + 0.8), float(demi + 1.6), r));
    const sol = new THREE.Mesh(new THREE.RingGeometry(demi + 0.8, ASPIRE, 96, 6), matiere(trait(9, 4, 1.1, 0.72).mul(large).mul(0.5).mul(this.force) as unknown as THREE.Node<'float'>, chaud(vec3(0.65, 0.85, 1.1), vec3(1.5, 1, 0.5))));
    sol.position.z = 0.05;
    // La lueur du fond, et ce qui plonge dedans
    const lueur = new THREE.Mesh(new THREE.CircleGeometry(demi * 0.8, 48), matiere(smoothstep(float(demi * 0.8), float(0), r).pow(2).mul(this.force).mul(0.75) as unknown as THREE.Node<'float'>, chaud(vec3(0.25, 0.45, 1.3), vec3(2.4, 1.1, 0.3))));
    lueur.position.z = -fond * 0.58;
    const eclat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.etincelles = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.05, 0.05), eclat, this.grains.length);
    this.etincelles.frustumCulled = false;
    this.etincelles.setColorAt(0, new THREE.Color());
    for (let k = 0; k < 10; k++) {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
      const m = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 72), mat);
      m.visible = false;
      this.anneaux.push({ m, mat, t: 1 });
      this.object.add(m);
    }
    this.object.add(tube, noir, bord, entonnoir, sol, lueur, this.etincelles);
  }
  /** Le trou a changé de place. */
  placer(): void {
    this.object.position.set(TROU.x, TROU.y, 0);
  }
  /** `n` cubes viennent d'y entrer. */
  avaler(n: number): void {
    this.force.value = Math.min(1.5, this.force.value + 0.1 * Math.sqrt(n));
    if (this.attente > 0) return;
    this.attente = 0.11;
    const libre = this.anneaux.find((q) => q.t >= 1);
    if (libre) libre.t = 0;
  }
  image(dt: number): void {
    this.force.value += (0.32 - this.force.value) * (1 - Math.exp(-dt * 1.4));
    this.tour.value += dt * (0.5 + 1.5 * this.force.value);
    this.attente -= dt;
    const f = this.force.value;
    const { demi, fond } = TROU;
    const c = new THREE.Color();
    // Les anneaux : du bord vers le fond, de plus en plus vite
    for (const q of this.anneaux) {
      q.t = Math.min(1, q.t + dt * 1.5);
      q.m.visible = q.t < 1;
      const u = q.t ** 1.7;
      q.m.scale.setScalar(demi * (1.04 - 0.9 * u));
      q.m.position.z = 0.12 - fond * 0.55 * u ** 1.5;
      q.mat.opacity = (1 - q.t) * 0.9;
      q.mat.color.copy(c.setRGB(0.5 + f, 0.9 + 0.2 * f, 1.5 - 0.5 * f));
    }
    // Les étincelles : elles tournent, se serrent et plongent
    const [m, r] = [new THREE.Matrix4(), new THREE.Matrix4()];
    const visibles = Math.floor(this.grains.length * Math.min(1, 0.25 + f * 0.6));
    this.etincelles.count = visibles;
    for (let k = 0; k < visibles; k++) {
      const g = this.grains[k];
      g.t += dt * g.v * (0.16 + 0.3 * f);
      if (g.t > 1) Object.assign(g, { t: 0, a: Math.random() * 6.28 });
      const rayon = ASPIRE * (1 - g.t) ** 1.25 + 0.4;
      g.a += (dt * (7 + 7 * f)) / Math.max(1.2, rayon) ** 0.75;
      const z = rayon > demi ? 0.25 + 0.35 * g.v : 0.4 - fond * 0.6 * (1 - rayon / demi) ** 1.3;
      const long = 0.3 + 0.9 * f * Math.min(1, 6 / rayon);
      m.makeRotationZ(g.a + Math.PI / 2 + 0.25).multiply(r.makeScale(long, 1, 1)).setPosition(Math.cos(g.a) * rayon, Math.sin(g.a) * rayon, z);
      this.etincelles.setMatrixAt(k, m);
      const fondu = Math.min(1, g.t * 5) * (0.35 + 0.65 * Math.min(1, f));
      this.etincelles.setColorAt(k, c.setRGB(0.5 + 1.1 * f, 0.8 + 0.3 * f, 1.4 - 0.7 * f).multiplyScalar(fondu));
    }
    this.etincelles.instanceMatrix.needsUpdate = true;
    if (this.etincelles.instanceColor) this.etincelles.instanceColor.needsUpdate = true;
  }
}
