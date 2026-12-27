// Les engins 3D de Thomas (bulldozer et grue mobile), avec leurs pièces articulées. Ils ne sont pas sur GitHub :
// cascade/scripts/copier-assets.mjs les copie depuis son PC. S'ils manquent, le jeu garde ses engins en cubes.
import * as THREE from 'three/webgpu';
import { type GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export const MODELES: { bulldozer?: GLTF; grue?: GLTF } = {};
export async function chargerModeles(): Promise<void> {
  const l = new GLTFLoader();
  await Promise.all(
    (
      [
        ['bulldozer', 'bulldozer.glb'],
        ['grue', 'minigrue.glb'],
      ] as const
    ).map(async ([nom, fichier]) => {
      try {
        const r = await fetch(`../assets/models/${fichier}`);
        if (!r.ok || !/gltf|octet|binary/.test(r.headers.get('content-type') ?? '')) return;
        MODELES[nom] = await l.parseAsync(await r.arrayBuffer(), '');
      } catch {
        // Pas de modèle : les engins en cubes
      }
    }),
  );
}
/** Les modèles ont y en haut et z devant ; le jeu, z en haut et x devant. */
export const REDRESSE = new THREE.Quaternion(0.5, 0.5, 0.5, 0.5);
export function copie(g: GLTF, echelle: [number, number, number], teinte?: number): THREE.Group {
  const m = SkeletonUtils.clone(g.scene) as THREE.Group;
  m.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    if (teinte !== undefined) {
      const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
      mat.color.multiply(new THREE.Color(teinte));
      mesh.material = mat;
    }
  });
  const groupe = new THREE.Group();
  groupe.quaternion.copy(REDRESSE);
  groupe.scale.set(...echelle);
  groupe.add(m);
  return groupe;
}
export const X = new THREE.Vector3(1, 0, 0);
export const Y = new THREE.Vector3(0, 1, 0);

/** Une pièce mobile (un « os ») : elle tourne et glisse selon les axes du modèle (X côté, Y haut, Z avant). */
export class Piece {
  readonly os: THREE.Object3D;
  private readonly p0: THREE.Vector3;
  private readonly q0: THREE.Quaternion;
  private readonly inv: THREE.Quaternion;
  constructor(modele: THREE.Group, nom: string) {
    const os = modele.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(nom));
    if (!os) throw new Error(`Pièce « ${nom} » introuvable`);
    this.os = os;
    this.p0 = os.position.clone();
    this.q0 = os.quaternion.clone();
    // Sa rotation dans le modèle (sans les échelles du groupe)
    const q = os.quaternion.clone();
    for (let o = os.parent; o && o !== modele; o = o.parent) q.premultiply(o.quaternion);
    this.inv = q.invert();
  }
  tourner(axe: THREE.Vector3, a: number, axe2?: THREE.Vector3, b = 0): void {
    const v = axe.clone().applyQuaternion(this.inv);
    this.os.quaternion.copy(this.q0).multiply(new THREE.Quaternion().setFromAxisAngle(v, a));
    if (axe2) this.os.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(axe2.clone().applyQuaternion(this.inv), b));
  }
  /** Glisse dans son propre repère de départ (le long de l'os). */
  glisser(d: number): void {
    this.os.position.copy(this.p0);
    this.os.position.y += d;
  }
}
