import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// UV en mètres : chaque triangle reçoit la texture par sa face la plus directe
// (dessus, côté ou devant). Pas besoin de déplier les modèles à la main.
export function uvEnMetres(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    const x = Math.abs(n.x), y = Math.abs(n.y), z = Math.abs(n.z);
    [a, b, c].forEach((v, k) => {
      const [u, w] = y >= x && y >= z ? [v.x, -v.z] : x >= z ? [v.z * Math.sign(-n.x || 1), v.y] : [v.x * Math.sign(n.z || 1), v.y];
      uv[(i + k) * 2] = u; uv[(i + k) * 2 + 1] = w;
    });
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export const placer = (geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) =>
  geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z));

// Bloc aux arêtes biseautées : le biseau accroche la lumière.
export const bloc = (l, h, p, biseau = 0.03) => new RoundedBoxGeometry(l, h, p, 2, biseau);
export const tube = (r1, r2, h, cotes = 16) => new THREE.CylinderGeometry(r1, r2, h, cotes);

// Regroupe toutes les pièces d'un même matériau en un seul objet : beaucoup plus rapide à dessiner.
export class Lot {
  constructor(materiaux) { this.materiaux = materiaux; this.pieces = new Map(); }

  ajouter(nom, geo, ...position) {
    if (position.length) placer(geo, ...position);
    const g = uvEnMetres(geo);
    for (const cle of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(cle)) g.deleteAttribute(cle);
    if (!this.pieces.has(nom)) this.pieces.set(nom, []);
    this.pieces.get(nom).push(g);
  }

  construire(scene) {
    for (const [nom, liste] of this.pieces) {
      const mesh = new THREE.Mesh(mergeGeometries(liste), this.materiaux[nom]);
      mesh.name = nom; mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }
}
