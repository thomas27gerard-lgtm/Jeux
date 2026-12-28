// Une tour en bois blessée penche : un cisaillement au-dessus de son socle, dessiné par la carte graphique (les cubes,
// eux, ne bougent pas dans le calcul tant qu'elle n'est pas tombée). `rang` 0 : ce qui ne penche jamais.
import * as THREE from 'three/webgpu';
import { uniformArray } from 'three/tsl';

/** Par rang : [penche en x, en y (m par m de haut), milieu x, y]. */
export const PENCHES = Array.from({ length: 12 }, () => new THREE.Vector4());
export const penchesTSL = uniformArray(PENCHES);
/** Sous cette hauteur (m), rien ne bouge. */
export const DEPUIS = 2.25;
/** Où se retrouve un point (m) de la tour `rang`. */
export function pencher(rang: number, x: number, y: number, z: number): [number, number, number] {
  const p = PENCHES[rang];
  const h = Math.max(0, z - DEPUIS);
  return [x + p.x * h, y + p.y * h, z - (h > 0 ? (x - p.z) * p.x + (y - p.w) * p.y : 0)];
}
