// Le trou : un puits rond dans le sol, tout noir au fond, et son bord jaune et noir.
import * as THREE from 'three/webgpu';
import { float, mix, positionLocal, smoothstep, vec3 } from 'three/tsl';
import { hazardTex } from './textures.ts';
import { TROU } from './trou.ts';

export class Fosse {
  readonly object = new THREE.Group();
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
    this.object.add(tube, noir, bord);
  }
}
