// Une tour blessée penche : un cisaillement au-dessus de son socle, dessiné par la carte graphique (les cubes,
// eux, ne bougent pas dans le calcul tant qu'elle n'est pas tombée). `rang` 0 : ce qui ne penche jamais.
import * as THREE from 'three/webgpu';
import { float, select, uniformArray } from 'three/tsl';

/** Par rang : [penche en x, en y (m par m de haut), milieu x, y]. */
export const PENCHES = Array.from({ length: 24 }, () => new THREE.Vector4());
export const penchesTSL = uniformArray(PENCHES);
/** Par rang : combien la tour rougeoie (0 à 1) ; elle va tomber au prochain choc. */
export const LUEURS: number[] = Array.from({ length: 24 }, () => 0);
export const lueursTSL = uniformArray(LUEURS, 'float');
/** Sous cette hauteur (m), rien ne bouge : le socle des tours en bois, puis, à partir du rang 11, celui des tours en pierre. */
const [BAS, HAUT, PIERRE] = [2.25, 3.5, 11];
export const depuisTSL = (rang: THREE.Node<'int'>) => select(rang.lessThan(PIERRE), float(BAS), float(HAUT));
/** Où se retrouve un point (m) de la tour `rang`. */
export function pencher(rang: number, x: number, y: number, z: number): [number, number, number] {
  const p = PENCHES[rang];
  const h = Math.max(0, z - (rang < PIERRE ? BAS : HAUT));
  return [x + p.x * h, y + p.y * h, z - (h > 0 ? (x - p.z) * p.x + (y - p.w) * p.y : 0)];
}
