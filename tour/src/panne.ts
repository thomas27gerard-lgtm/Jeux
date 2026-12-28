// La panne de courant : tout est noir. Les voitures ont leurs phares, et le premier joueur à pied tient le gros
// projecteur, qui éclaire là où il regarde. Personne à pied ? Un projecteur de secours balaie la tour.
import * as THREE from 'three/webgpu';
import { ENGINS, type Parc, VOITURES } from './parc.ts';
import { horloge } from './zone.ts';

export class Panne {
  readonly object = new THREE.Group();
  private readonly phares = [0, 1, 2, 3, 4].map(() => this.lampe(0xfff0d0, 260, 0.42));
  private readonly projecteur = this.lampe(0xeaf4ff, 45, 0.33, 0.4);
  private readonly faisceau: THREE.Mesh;
  constructor() {
    const cone = new THREE.ConeGeometry(1, 1, 40, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2);
    this.faisceau = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: 0xcfe4ff, transparent: true, opacity: 0.035, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
    this.object.add(this.faisceau);
    this.object.visible = false;
  }
  private lampe(couleur: number, force: number, angle: number, baisse = 1): THREE.SpotLight {
    const l = new THREE.SpotLight(couleur, force, 190, angle, 0.45, baisse);
    this.object.add(l, l.target);
    return l;
  }
  image(parc: Parc, moi: number, conduit: (i: number) => boolean): void {
    if (!this.object.visible) return;
    // Les phares : une lampe par voiture, et une pour l'engin de chantier où je suis
    for (const [k, l] of this.phares.entries()) {
      const voiture = k < VOITURES;
      const i = voiture ? k : moi >= VOITURES && moi < ENGINS ? moi : -1;
      const m = i < 0 ? null : parc.tous[i];
      l.intensity = m && !parc.etats[i].mort ? (voiture && !conduit(i) ? 25 : 260) : 0;
      if (!m) continue;
      const f = m.forward;
      const p = m.object.position;
      const devant = voiture ? 2.3 : 4.5;
      const haut = voiture ? 0.1 : 3;
      l.position.set(p.x + f.x * devant, p.y + f.y * devant, p.z + haut);
      const nez = voiture ? parc.voitures[k].arriere.negate() : new THREE.Vector3(f.x, f.y, -0.05);
      l.target.position.copy(l.position).addScaledVector(nez, 20);
    }
    const j = parc.pietons.findIndex((_, k) => conduit(ENGINS + k));
    const l = this.projecteur;
    if (j >= 0) {
      const p = parc.pietons[j];
      const [c, s] = [Math.cos(p.vise[0]), Math.sin(p.vise[0])];
      const [h, v] = [Math.cos(p.vise[1]), Math.sin(p.vise[1])];
      l.position.set(p.object.position.x + c * 0.5 + s * 0.35, p.object.position.y + s * 0.5 - c * 0.35, p.object.position.z + 1.5);
      l.target.position.copy(l.position).add(new THREE.Vector3(c * h, s * h, v).multiplyScalar(30));
    } else {
      l.position.set(70, 62, 24);
      l.target.position.set(9 * Math.sin(horloge.t * 0.5), -9 * Math.sin(horloge.t * 0.5), 16 + 13 * Math.sin(horloge.t * 0.31));
    }
    const long = 95;
    const r = Math.tan(l.angle * 0.8) * long;
    this.faisceau.position.copy(l.position);
    this.faisceau.lookAt(l.position.clone().multiplyScalar(2).sub(l.target.position));
    this.faisceau.scale.set(r, r, long);
    this.object.updateMatrixWorld(true);
  }
}
