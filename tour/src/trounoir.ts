// Le trou noir : une fosse carrée, une boule parfaitement noire au milieu et son disque de matière qui tourne.
import * as THREE from 'three/webgpu';
import { atan, float, mix, mx_noise_float, positionLocal, sin, smoothstep, uniform, vec3 } from 'three/tsl';
import { TROU } from './trou.ts';

export class TrouNoir {
  readonly object = new THREE.Group();
  private readonly temps = uniform(0);
  /** Monte quand il avale, puis retombe. */
  private readonly faim = uniform(0);
  private readonly boule: THREE.Mesh;
  private readonly disque: THREE.Mesh;

  constructor() {
    this.object.position.set(TROU.x, TROU.y, 0);
    const d = TROU.demi;
    // La fosse
    const mur = new THREE.MeshStandardNodeMaterial({ roughness: 1, side: THREE.BackSide });
    const profondeur = smoothstep(float(-TROU.fond), float(0), positionLocal.z.sub(TROU.fond / 2));
    mur.colorNode = mix(vec3(0.004, 0.002, 0.012), vec3(0.2, 0.16, 0.13), profondeur.pow(2)) as unknown as THREE.Node<'color'>;
    const boite = new THREE.BoxGeometry(2 * d, 2 * d, TROU.fond);
    // (sans son couvercle)
    boite.setIndex(Array.from(boite.index!.array).filter((_, k) => Math.floor(k / 6) !== 4));
    const fosse = new THREE.Mesh(boite, mur);
    fosse.position.z = -TROU.fond / 2;
    this.object.add(fosse);
    // La boule
    this.boule = new THREE.Mesh(new THREE.SphereGeometry(2.7, 48, 32), new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }));
    this.boule.position.z = -2.6;
    this.object.add(this.boule);
    // Le disque : des bandes de feu qui s'enroulent, plus vite près du centre
    const feu = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, fog: false });
    const p = positionLocal;
    const r = p.xy.length();
    const a = atan(p.y, p.x);
    const tourne = a.add(this.temps.mul(9).div(r.max(1)));
    const spirale = sin(tourne.mul(3).add(r.mul(1.1))).mul(0.5).add(0.5);
    const grain = mx_noise_float(vec3(sin(tourne).mul(2.4), sin(tourne.add(1.57)).mul(2.4), r.mul(1.7))).mul(0.5).add(0.5);
    const bord = smoothstep(float(2.9), float(3.5), r).mul(smoothstep(float(7.6), float(5), r));
    const eclat = bord.mul(spirale.mul(0.6).add(0.25)).mul(grain.add(0.35)).mul(this.faim.mul(1.6).add(1));
    const chaud = mix(vec3(1.5, 0.35, 0.08), vec3(2, 1.4, 0.9), smoothstep(float(5.4), float(3), r));
    feu.colorNode = mix(chaud, vec3(0.4, 0.12, 1.3), smoothstep(float(5), float(7.4), r).mul(0.75)) as unknown as THREE.Node<'color'>;
    feu.opacityNode = eclat.clamp(0, 1);
    this.disque = new THREE.Mesh(new THREE.RingGeometry(2.8, 7.6, 96, 12), feu);
    this.disque.position.z = -2.4;
    this.disque.rotation.x = 0.1;
    this.object.add(this.disque);
    // Le bord : des bandes jaunes et noires, au ras du sol
    const jaune = new THREE.MeshStandardMaterial({ color: 0xf0b41c, roughness: 0.6 });
    const noir = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.7 });
    const n = 16;
    for (let c = 0; c < 4; c++)
      for (let k = 0; k < n; k++) {
        const m = new THREE.Mesh(new THREE.BoxGeometry((2 * d) / n, 0.5, 0.06), k % 2 ? noir : jaune);
        const u = -d + ((k + 0.5) * 2 * d) / n;
        const rot = (c * Math.PI) / 2;
        m.position.set(u * Math.cos(rot) - (d + 0.25) * Math.sin(rot), u * Math.sin(rot) + (d + 0.25) * Math.cos(rot), 0.03);
        m.rotation.z = rot;
        m.receiveShadow = true;
        this.object.add(m);
      }
  }
  avaler(n: number): void {
    this.faim.value = Math.min(1.6, this.faim.value + n * 0.02);
  }
  image(dt: number): void {
    this.temps.value += dt;
    this.faim.value *= Math.exp(-dt * 1.5);
    this.boule.scale.setScalar(1 + this.faim.value * 0.12 + Math.sin(this.temps.value * 2) * 0.015);
    this.disque.rotation.y = Math.sin(this.temps.value * 0.5) * 0.06;
  }
}
