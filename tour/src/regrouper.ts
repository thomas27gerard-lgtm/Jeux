// Moins de dessins : chaque petit morceau d'un engin coûtait un envoi à la carte graphique (deux avec son ombre), et le
// processeur passait l'image à ça. Ici tout ce qui bouge ensemble devient une seule forme par matière.
import * as THREE from 'three/webgpu';
import { attribute } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Une seule matière pour tous les morceaux unis : leur couleur, leur grain et leur part de métal sont dans la forme. */
const UNIE = new THREE.MeshStandardNodeMaterial({ vertexColors: true });
UNIE.roughnessNode = (attribute('grain', 'vec2') as unknown as THREE.Node<'vec2'>).x;
UNIE.metalnessNode = (attribute('grain', 'vec2') as unknown as THREE.Node<'vec2'>).y;

const estUnie = (m: THREE.Material): m is THREE.MeshStandardMaterial => {
  const s = m as THREE.MeshStandardMaterial;
  return m.type === 'MeshStandardMaterial' && !m.userData.seule && !m.transparent && !m.vertexColors && m.side === THREE.FrontSide && !s.flatShading && !s.wireframe && s.emissive.getHex() === 0 && !s.map && !s.normalMap && !s.roughnessMap && !s.metalnessMap && !s.aoMap && !s.alphaMap && !s.alphaTest;
};
/**
 * Regroupe les morceaux de `racine`, ombre comprise. `mobiles` : ce qui bouge, se cache ou change tout seul, et reste donc
 * à part (chacun regroupe ce qu'il porte). Ce qui est déformé par un squelette, répété ou caché ne change pas.
 */
export function regrouper(racine: THREE.Object3D, mobiles: Iterable<THREE.Object3D> = []): void {
  const libres = new Set<THREE.Object3D>([racine, ...mobiles]);
  racine.updateMatrixWorld(true);
  const tas = new Map<string, { vers: THREE.Object3D; matiere: THREE.Material; modele: THREE.Mesh; formes: THREE.BufferGeometry[]; pris: THREE.Mesh[] }>();
  const visiter = (o: THREE.Object3D, vers: THREE.Object3D, m: THREE.Matrix4) => {
    // (Déjà regroupé, avec ses pièces mobiles à lui)
    if (o.userData.regroupe) return;
    for (const e of o.children) {
      const libre = libres.has(e);
      e.updateMatrix();
      const la = libre ? new THREE.Matrix4() : m.clone().multiply(e.matrix);
      const f = e as THREE.Mesh;
      if (f.isMesh && !(f as unknown as THREE.SkinnedMesh).isSkinnedMesh && !(f as unknown as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(f.material) && f.visible && !libre && la.determinant() > 0) {
        const unie = estUnie(f.material);
        const cle = [vers.uuid, unie ? '' : f.material.uuid, f.castShadow, f.receiveShadow, f.renderOrder].join();
        let t = tas.get(cle);
        if (!t) tas.set(cle, (t = { vers, matiere: unie ? UNIE : f.material, modele: f, formes: [], pris: [] }));
        t.formes.push(forme(f, la, unie));
        t.pris.push(f);
      }
      // (Un groupe caché se montrera d'un bloc : il fallait le donner dans `mobiles`)
      visiter(e, libre ? e : vers, la);
    }
  };
  visiter(racine, racine, new THREE.Matrix4());
  for (const { vers, matiere, modele, formes, pris } of tas.values()) {
    if (pris.length < 2 && matiere !== UNIE) continue;
    const g = mergeGeometries(formes);
    if (!g) continue;
    const un = new THREE.Mesh(g, matiere);
    [un.castShadow, un.receiveShadow, un.renderOrder] = [modele.castShadow, modele.receiveShadow, modele.renderOrder];
    for (const f of pris) {
      // (Ce qu'il portait de mobile reste accroché là où il était)
      if (f.children.length) f.geometry = VIDE;
      else f.removeFromParent();
    }
    vers.add(un);
  }
  racine.userData.regroupe = true;
}
/** Les troupes répétées dont il n'y a personne en scène ne se dessinent plus, une fois la carte graphique prête. */
export function assoupir(...groupes: THREE.Object3D[]): void {
  for (const g of groupes) {
    if (!g.visible) continue;
    for (const o of g.children) {
      const m = o as THREE.InstancedMesh;
      if (!m.isInstancedMesh) continue;
      const t = m.instanceMatrix.array;
      const vide = m.count <= 1 && !t[0] && !t[1] && !t[2] && !t[5] && !t[10];
      if (vide && m.visible && (m.userData.pret = (m.userData.pret ?? 0) + 1) < 40) continue;
      m.visible = !vide;
    }
  }
}
const VIDE = new THREE.BufferGeometry();
VIDE.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
VIDE.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(9), 3));

/** La forme d'un morceau, posée où il est, avec les mêmes attributs que les autres. */
function forme(f: THREE.Mesh, m: THREE.Matrix4, unie: boolean): THREE.BufferGeometry {
  const de = f.geometry;
  const g = new THREE.BufferGeometry();
  const n = de.attributes.position.count;
  for (const nom of unie ? ['position', 'normal'] : ['position', 'normal', 'uv']) {
    const a = de.attributes[nom];
    const t = nom === 'uv' ? 2 : 3;
    const v = new Float32Array(n * t);
    if (a) for (let i = 0; i < n; i++) for (let k = 0; k < t; k++) v[i * t + k] = a.getComponent(i, k);
    g.setAttribute(nom, new THREE.BufferAttribute(v, t));
  }
  if (!de.attributes.normal) g.computeVertexNormals();
  g.setIndex(de.index ? Array.from(de.index.array) : Array.from({ length: n }, (_, i) => i));
  if (unie) {
    const { color, roughness, metalness } = f.material as THREE.MeshStandardMaterial;
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(3 * n).map((_, i) => [color.r, color.g, color.b][i % 3]), 3));
    g.setAttribute('grain', new THREE.BufferAttribute(new Float32Array(2 * n).map((_, i) => (i % 2 ? metalness : roughness)), 2));
  }
  return g.applyMatrix4(m);
}
