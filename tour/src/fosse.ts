// Le trou : un puits rond dans le sol, tout noir au fond, son bord jaune et noir, et le tourbillon qui aspire les
// cubes : des traînées claires qui tournent au sol et descendent en spirale, plus vives quand il avale.
import * as THREE from 'three/webgpu';
import { atan, float, fract, length, log, mix, positionLocal, smoothstep, uniform, vec3 } from 'three/tsl';
import { hazardTex } from './textures.ts';
import { ASPIRE, TROU } from './trou.ts';

export class Fosse {
  readonly object = new THREE.Group();
  private readonly tour = uniform(0);
  private readonly force = uniform(0.3);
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
    const profil = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => new THREE.Vector2(0.5 + (demi - 0.6) * (k / 8), -fond * 0.6 * (1 - k / 8) ** 1.6 - 0.15));
    const entonnoir = new THREE.Mesh(
      new THREE.LatheGeometry(profil, 72).rotateX(Math.PI / 2),
      matiere(trait(5, 2.2, 0.9, 0.35).mul(0.6).add(trait(3, 3.1, 0.6, 0.6).mul(0.5)).mul(smoothstep(float(0.4), float(3), r)).mul(this.force) as unknown as THREE.Node<'float'>, vec3(0.35, 0.55, 1) as unknown as THREE.Node<'vec3'>),
    );
    const large = smoothstep(float(ASPIRE), float(demi + 1.2), r).mul(smoothstep(float(demi + 0.8), float(demi + 1.6), r));
    const sol = new THREE.Mesh(new THREE.RingGeometry(demi + 0.8, ASPIRE, 96, 6), matiere(trait(9, 4, 1.1, 0.72).mul(large).mul(0.5).mul(this.force) as unknown as THREE.Node<'float'>, vec3(0.75, 0.85, 1) as unknown as THREE.Node<'vec3'>));
    sol.position.z = 0.05;
    this.object.add(tube, noir, bord, entonnoir, sol);
  }
  /** Il vient d'avaler `n` cubes. */
  avaler(n: number): void {
    this.force.value = Math.min(1.5, this.force.value + 0.12 * Math.sqrt(n));
  }
  image(dt: number): void {
    this.force.value += (0.32 - this.force.value) * (1 - Math.exp(-dt * 1.4));
    this.tour.value += dt * (0.5 + this.force.value);
  }
}
