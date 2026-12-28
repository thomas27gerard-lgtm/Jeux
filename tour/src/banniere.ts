// La grande bannière du camp : un mât de 17 m qu'on voit de partout. Les cavaliers viennent parfois la brûler ; elle se
// troue à mesure, et si elle tombe, le camp est perdu.
import * as THREE from 'three/webgpu';
import { BANNIERE } from './carte.ts';
import type { Flammes } from './effets.ts';

const [MAT, LONG, HAUT, NX, NY] = [17, 8.5, 5.5, 16, 8];

export class Banniere {
  readonly object = new THREE.Group();
  private readonly tout = new THREE.Group();
  private readonly drap: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private readonly toile: CanvasRenderingContext2D;
  private readonly jauge: { x: CanvasRenderingContext2D; s: THREE.Sprite };
  private trous = 0;
  private vue = 1;
  private secoue = 0;
  private chute = 0;
  private brule = 0;
  constructor() {
    const bois = new THREE.MeshStandardMaterial({ color: 0x6b4526, roughness: 0.8 });
    const or = new THREE.MeshStandardMaterial({ color: 0xe2ac2e, roughness: 0.3, metalness: 0.7 });
    const pierre = new THREE.MeshStandardMaterial({ color: 0x9a9da3, roughness: 0.9, flatShading: true });
    const met = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, vers: THREE.Object3D = this.tout) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      vers.add(o);
      return o;
    };
    this.object.position.set(BANNIERE[0], BANNIERE[1], 0);
    // Le socle reste debout ; le mât et le drap tombent
    met(new THREE.CylinderGeometry(2.6, 3, 0.8, 10).rotateX(Math.PI / 2), pierre, 0, 0, 0.4, this.object);
    met(new THREE.CylinderGeometry(1.5, 1.9, 0.8, 10).rotateX(Math.PI / 2), pierre, 0, 0, 1.2, this.object);
    met(new THREE.CylinderGeometry(0.2, 0.34, MAT, 12).rotateX(Math.PI / 2), bois, 0, 0, MAT / 2);
    for (const z of [2.4, 6, 10.4]) met(new THREE.CylinderGeometry(0.36, 0.36, 0.25, 12).rotateX(Math.PI / 2), or, 0, 0, z);
    met(new THREE.SphereGeometry(0.55, 16, 12), or, 0, 0, MAT + 0.3);
    met(new THREE.ConeGeometry(0.28, 1.3, 8).rotateX(Math.PI / 2), or, 0, 0, MAT + 1.3);
    const c = Object.assign(document.createElement('canvas'), { width: 512, height: 330 });
    this.toile = c.getContext('2d')!;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.drap = met(new THREE.PlaneGeometry(LONG, HAUT, NX, NY).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25 })) as never;
    this.drap.position.set(0, 0, 0);
    this.drap.frustumCulled = false;
    this.object.add(this.tout);
    const j = Object.assign(document.createElement('canvas'), { width: 256, height: 56 });
    const tj = new THREE.CanvasTexture(j);
    tj.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tj, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false, fog: false }));
    s.scale.set(0.17, 0.037, 1);
    s.position.z = MAT + 4;
    s.renderOrder = 19;
    this.object.add(s);
    this.jauge = { x: j.getContext('2d')!, s };
    this.neuve();
  }
  neuve(): void {
    this.object.position.set(BANNIERE[0], BANNIERE[1], 0);
    const x = this.toile;
    x.globalCompositeOperation = 'source-over';
    x.clearRect(0, 0, 512, 330);
    x.fillStyle = '#b01e18';
    x.beginPath();
    x.moveTo(0, 0), x.lineTo(512, 0), x.lineTo(430, 165), x.lineTo(512, 330), x.lineTo(0, 330);
    x.fill();
    x.lineWidth = 16;
    x.strokeStyle = '#f0b93a';
    x.beginPath();
    x.moveTo(0, 8), x.lineTo(498, 8), x.lineTo(420, 165), x.lineTo(498, 322), x.lineTo(0, 322);
    x.stroke();
    // Une masse de démolition et une roue : les armes des démolisseurs
    x.fillStyle = '#f0b93a';
    x.beginPath();
    x.arc(205, 165, 92, 0, 7);
    x.arc(205, 165, 66, 0, 7, true);
    x.fill();
    x.save();
    x.translate(205, 165);
    x.rotate(-0.7);
    x.fillRect(-11, -50, 22, 150);
    x.fillRect(-50, -86, 100, 48);
    x.restore();
    this.drap.material.map!.needsUpdate = true;
    this.trous = this.chute = this.secoue = this.brule = 0;
    this.vue = 1;
    this.tout.rotation.set(0, 0, 0);
    this.jauger(1);
  }
  private jauger(v: number): void {
    const { x, s } = this.jauge;
    x.clearRect(0, 0, 256, 56);
    x.fillStyle = 'rgba(8,9,13,.8)';
    x.beginPath();
    x.roundRect(0, 0, 256, 56, 14);
    x.fill();
    x.fillStyle = 'rgba(255,255,255,.18)';
    x.fillRect(14, 14, 228, 28);
    x.fillStyle = v > 0.5 ? '#ffc14a' : '#ff4d3a';
    x.fillRect(14, 14, 228 * v, 28);
    s.material.map!.needsUpdate = true;
    s.visible = v < 0.999;
  }
  /** Un coup d'épée ou de torche. */
  toucher(): void {
    this.secoue = 1;
    this.brule = 2.5;
  }
  image(dt: number, t: number, vie: number, flammes: Flammes): void {
    // Elle se troue et noircit à mesure
    const veut = Math.floor((1 - vie) * 26);
    if (veut > this.trous) {
      const x = this.toile;
      for (; this.trous < veut; this.trous++) {
        const [a, b, r] = [120 + Math.random() * 390, Math.random() * 330, 14 + Math.random() * 34];
        x.globalCompositeOperation = 'source-atop';
        x.fillStyle = 'rgba(16,8,5,.9)';
        x.beginPath();
        x.arc(a, b, r * 1.45, 0, 7);
        x.fill();
        x.globalCompositeOperation = 'destination-out';
        x.beginPath();
        for (let k = 0; k < 9; k++) x.lineTo(a + Math.cos(k * 0.7) * r * (0.7 + Math.random() * 0.6), b + Math.sin(k * 0.7) * r * (0.7 + Math.random() * 0.6));
        x.fill();
      }
      this.drap.material.map!.needsUpdate = true;
    }
    if (Math.abs(vie - this.vue) > 0.004 || (vie >= 1 && this.vue < 1)) this.jauger((this.vue = vie));
    this.secoue = Math.max(0, this.secoue - dt * 1.6);
    this.brule = Math.max(0, this.brule - dt);
    this.chute = vie <= 0 ? Math.min(1, this.chute + dt * (0.15 + this.chute * 1.4)) : 0;
    this.tout.rotation.set(Math.sin(t * 34) * 0.035 * this.secoue, Math.sin(t * 27) * 0.03 * this.secoue + this.chute * 1.5, 0);
    const e = 0.17 * (1 + 0.35 * this.secoue);
    this.jauge.s.scale.set(e, e * 0.218, 1);
    // Le vent : le drap ondule, de plus en plus fort vers son bout
    const p = this.drap.geometry.attributes.position;
    for (let j = 0, k = 0; j <= NY; j++)
      for (let i = 0; i <= NX; i++, k++) {
        const u = i / NX;
        const o = Math.sin(t * 3.4 - u * 7 + j * 0.25) * 0.55 * u + Math.sin(t * 5.3 - u * 12) * 0.16 * u;
        p.setXYZ(k, 0.2 + u * LONG * 0.97, o, MAT - 0.4 - (j / NY) * HAUT - u * u * 0.5);
      }
    p.needsUpdate = true;
    this.drap.geometry.computeVertexNormals();
    if (this.brule > 0 || vie < 0.35) for (let k = 0; k < 4; k++) flammes.ajouter(new THREE.Vector3(1.5 + k * 1.7, 0, MAT - 5.5 + (k % 2) * 2).applyQuaternion(this.tout.quaternion).add(this.object.position), 1.3, k * 3);
  }
}
