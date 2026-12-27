// Le bouclier : un cube bleu transparent autour du pied de la tour, qui s'illumine là où on le heurte.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { abs, float, fract, max, normalWorld, positionWorld, smoothstep, uniform, vec3, cameraPosition } from 'three/tsl';
import { pleins, TROUS, ZONE } from './zone.ts';

export class Bouclier {
  readonly object = new THREE.Group();
  private readonly temps = uniform(0);
  private readonly choc = uniform(new THREE.Vector3(0, 0, -99));
  private readonly force = uniform(0);
  private readonly boite: THREE.Mesh;
  private readonly arete: THREE.LineSegments;
  /** Le tour des trous de la cage. */
  private readonly cadres = new THREE.Group();

  constructor() {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const p = positionWorld;
    // Un quadrillage fin, une onde qui monte, le bas et le haut plus marqués, et l'onde du choc
    const trait = (v: ReturnType<typeof float>) => smoothstep(float(0.47), float(0.5), abs(fract(v).sub(0.5)));
    const cote = abs(normalWorld.x).greaterThan(0.5).select(p.y, p.x);
    const mur = abs(normalWorld.z).lessThan(0.5);
    const v = mur.select(p.z, p.y);
    const grille = max(trait(cote.div(1.625) as never), trait(v.div(1.75) as never));
    const onde = smoothstep(float(0.9), float(1), fract(p.z.div(7).sub(this.temps.mul(0.25))));
    const d = p.sub(this.choc).length();
    const rond = smoothstep(float(7), float(0), d).mul(this.force);
    const vue = float(1).sub(abs(cameraPosition.sub(p).normalize().dot(normalWorld))).pow(2);
    m.colorNode = vec3(0.12, 0.45, 1.5).add(vec3(0.6, 0.9, 1.4).mul(rond)) as unknown as THREE.Node<'color'>;
    m.opacityNode = float(0.1).add(grille.mul(0.16)).add(onde.mul(0.1)).add(vue.mul(0.12)).add(rond.mul(0.6)).clamp(0, 0.85);
    this.boite = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m);
    this.arete = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: new THREE.Color(0.5, 1.3, 3) }));
    this.object.add(this.boite, this.arete, this.cadres);
    this.placer();
  }
  /** À la forme du niveau : un cube, ou une cage percée de trous. */
  placer(): void {
    const [l, h] = [ZONE.x1 - ZONE.x0, ZONE.haut - 0.04];
    this.boite.geometry.dispose();
    this.arete.geometry.dispose();
    this.cadres.clear();
    const cube = new THREE.BoxGeometry(l, l, h).translate(0, 0, h / 2);
    this.arete.geometry = new THREE.EdgesGeometry(cube);
    if (ZONE.sorte !== 'cage') this.boite.geometry = cube;
    else {
      const morceaux: THREE.BufferGeometry[] = [new THREE.PlaneGeometry(l, l).translate(0, 0, h)];
      const orange = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.3, 0.15) });
      for (let k = 0; k < 4; k++) {
        const tourne = new THREE.Matrix4().makeRotationZ((k * Math.PI) / 2);
        for (const [a0, a1, z0, z1] of pleins()) morceaux.push(new THREE.PlaneGeometry(a1 - a0, z1 - z0).rotateX(Math.PI / 2).translate((a0 + a1) / 2, -l / 2, (z0 + z1) / 2).applyMatrix4(tourne));
        for (const [m, z, w, ht] of TROUS)
          for (const [bw, bh, x, y] of [[w + 0.3, 0.3, m, z], [w + 0.3, 0.3, m, z + ht], [0.3, ht, m - w / 2, z + ht / 2], [0.3, ht, m + w / 2, z + ht / 2]])
            this.cadres.add(new THREE.Mesh(new THREE.BoxGeometry(bw, 0.3, bh).translate(x, -l / 2, y).applyMatrix4(tourne), orange));
      }
      this.boite.geometry = mergeGeometries(morceaux);
    }
    this.object.position.set((ZONE.x0 + ZONE.x1) / 2, (ZONE.y0 + ZONE.y1) / 2, ZONE.bas);
  }
  frapper(at: THREE.Vector3): void {
    this.choc.value.copy(at);
    this.force.value = 1;
  }
  image(dt: number): void {
    this.object.position.z = ZONE.bas;
    this.temps.value += dt;
    this.force.value *= Math.exp(-dt * 2.5);
  }
}
