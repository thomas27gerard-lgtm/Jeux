// Une tour qui ne tient plus qu'à un fil le montre de loin : elle rougeoie par ses fissures (moteur/render.ts), elle tremble,
// elle fume (main.ts `fragilites`), et une flèche au-dessus dit de foncer. La voiture passe alors au travers.
import * as THREE from 'three/webgpu';
import { textTex } from './textures.ts';

const COMBIEN = 6;
export class Mures {
  readonly object = new THREE.Group();
  private readonly cartes: THREE.Sprite[];
  constructor() {
    const map = textTex(['FONCE DEDANS !', 'Elle ne tient plus : tu passes au travers'], { w: 768, h: 192, bg: 'rgba(150,34,4,0.9)', fg: '#ffe9b0', border: '#ffb020' as never }) as unknown as THREE.Texture;
    this.cartes = Array.from({ length: COMBIEN }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false, fog: false }));
      s.renderOrder = 18;
      s.visible = false;
      this.object.add(s);
      return s;
    });
  }
  /** `la` : le milieu de chacune (m) et la hauteur de son toit ; `oeil` : de très loin, la carte s'efface. */
  image(t: number, la: { x: number; y: number; z: number }[], oeil: THREE.Vector3): void {
    this.cartes.forEach((s, k) => {
      const q = la[k];
      s.visible = !!q && Math.hypot(oeil.x - q.x, oeil.y - q.y) < 190;
      if (!s.visible) return;
      const bat = 1 + 0.07 * Math.sin(t * 7);
      s.scale.set(0.24 * bat, 0.06 * bat, 1);
      s.position.set(q.x, q.y, q.z + 3 + 0.6 * Math.abs(Math.sin(t * 3.5)));
    });
  }
}
