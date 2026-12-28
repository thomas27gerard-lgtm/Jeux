// Prépare public/modeles/archer.bin : le garde de Polyfork (CC BY 4.0, voir CREDITS.md) en tunique rouge, un grand arc
// bandé dans les mains et un carquois au dos, avec de quoi en faire un pantin (src/cavalier.ts le lit).
//   node scripts/archer.mjs <dossier>
// Le dossier contient (de https://polyfork.dev/cdn/<nom>.glb) : village-guard-5f0f6f et quiver-722a40.
import { readFileSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const dossier = process.argv[2];
globalThis.self ??= globalThis;
const lire = (nom) => {
  const b = readFileSync(`${dossier}/${nom}.glb`);
  return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '');
};
const [garde, carquois] = await Promise.all(['village-guard-5f0f6f', 'quiver-722a40'].map(lire));
/** Du modèle (y en haut, z devant) au jeu (z en haut, x devant). */
const JEU = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0));
const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const os = (nom) => garde.scene.getObjectByName(nom);
const ou = (nom) => os(nom).getWorldPosition(vec());
/** Tourne l'os `a` (en place dans le monde) de la rotation `r`. */
const tourner = (a, r) => {
  const p = os(a).parent.getWorldQuaternion(new THREE.Quaternion());
  os(a).quaternion.premultiply(p.clone().invert().multiply(r).multiply(p));
  garde.scene.updateMatrixWorld(true);
};
/** L'os `a` pointe son enfant `b` vers `dir`. */
const viser = (a, b, dir) => tourner(a, new THREE.Quaternion().setFromUnitVectors(ou(b).sub(ou(a)).normalize(), dir.clone().normalize()));
const lacet = (d) => new THREE.Quaternion().setFromAxisAngle(vec(0, 1, 0), (d * Math.PI) / 180);

// ---- la pose : de trois quarts, le bras gauche tendu vers la cible, la main droite à la joue
garde.scene.updateMatrixWorld(true);
tourner('Hips', lacet(-28));
tourner('Spine1', lacet(-34));
tourner('Head', lacet(58));
viser('LeftUpLeg', 'LeftLeg', vec(0.06, -1, 0.3));
viser('LeftLeg', 'LeftFoot', vec(0.02, -1, 0.02));
viser('RightUpLeg', 'RightLeg', vec(-0.14, -1, -0.16));
viser('RightLeg', 'RightFoot', vec(-0.06, -1, -0.34));
for (const c of ['Left', 'Right']) viser(`${c}Foot`, `${c}ToeBase`, vec(c === 'Left' ? 0.1 : -0.75, -0.1, 1));
viser('LeftArm', 'LeftForeArm', vec(-0.06, 0.02, 1));
viser('LeftForeArm', 'LeftHand', vec(-0.1, 0.03, 1));
const joue = ou('Head').add(vec(-0.1, -0.03, 0.12));
{
  // Le coude se place pour que la main arrive à la joue
  const e = ou('RightArm');
  const [l1, l2] = [ou('RightForeArm').distanceTo(e), ou('RightHand').distanceTo(ou('RightForeArm'))];
  const d = Math.min(l1 + l2 - 0.01, e.distanceTo(joue));
  const u = joue.clone().sub(e).normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const dehors = vec(-0.6, 0.35, -0.7).addScaledVector(u, -vec(-0.6, 0.35, -0.7).dot(u)).normalize();
  viser('RightArm', 'RightForeArm', e.clone().addScaledVector(u, a).addScaledVector(dehors, Math.sqrt(Math.max(0, l1 * l1 - a * a))).sub(e));
  viser('RightForeArm', 'RightHand', joue.clone().sub(ou('RightForeArm')));
}

// ---- les sommets, posés, et le membre de chaque triangle : 0 tête, 1 tronc, bras gauche et droit, jambes, 10 l'arc
const PORTE = { Neck: 0, Head: 0, LeftArm: 2, LeftForeArm: 3, LeftHand: 3, RightArm: 4, RightForeArm: 5, RightHand: 5, LeftUpLeg: 6, LeftLeg: 7, LeftFoot: 7, LeftToeBase: 7, RightUpLeg: 8, RightLeg: 9, RightFoot: 9, RightToeBase: 9 };
const [pos, nor, cou, mem] = [[], [], [], []];
const V = vec();
const peindre = (c) => {
  // Le bleu du village devient le rouge du château
  if (c.b > c.r * 1.25 && c.b > c.g * 1.1) c.setRGB(c.b * 1.15, c.r * 0.28, c.r * 0.22);
  cou.push(...c.convertLinearToSRGB().toArray());
};
garde.scene.traverse((m) => {
  if (!m.isSkinnedMesh) return;
  const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
  const [si, sw] = [g.attributes.skinIndex, g.attributes.skinWeight];
  const mats = m.skeleton.bones.map((b, k) => b.matrixWorld.clone().multiply(m.skeleton.boneInverses[k]));
  const nms = mats.map((x) => new THREE.Matrix3().getNormalMatrix(x));
  const n = g.attributes.position.count;
  for (let k = 0; k < n; k++) {
    const [p, q] = [vec(), vec()];
    for (let j = 0; j < 4; j++) {
      const w = sw.getComponent(k, j);
      if (!w) continue;
      const i = si.getComponent(k, j);
      p.addScaledVector(V.fromBufferAttribute(g.attributes.position, k).applyMatrix4(m.bindMatrix).applyMatrix4(mats[i]), w);
      q.addScaledVector(V.fromBufferAttribute(g.attributes.normal, k).applyMatrix3(nms[i]), w);
    }
    pos.push(p);
    nor.push(q.normalize());
    const c = new THREE.Color(1, 1, 1);
    if (g.attributes.color) c.fromBufferAttribute(g.attributes.color, k);
    peindre(c.multiply(m.material.color));
    if (k % 3) continue;
    const voix = new Map();
    for (let s = k; s < k + 3; s++) for (let j = 0; j < 4; j++) {
      const de = PORTE[m.skeleton.bones[si.getComponent(s, j)].name] ?? 1;
      voix.set(de, (voix.get(de) ?? 0) + sw.getComponent(s, j));
    }
    mem.push([...voix].reduce((x, y) => (y[1] > x[1] ? y : x))[0]);
  }
});
const morceau = (geo, matrice, membre, couleur) => {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const nm = new THREE.Matrix3().getNormalMatrix(matrice);
  for (let k = 0; k < g.attributes.position.count; k++) {
    pos.push(vec().fromBufferAttribute(g.attributes.position, k).applyMatrix4(matrice));
    nor.push(vec().fromBufferAttribute(g.attributes.normal, k).applyMatrix3(nm).normalize());
    const c = new THREE.Color(1, 1, 1);
    if (g.attributes.color) c.fromBufferAttribute(g.attributes.color, k);
    cou.push(...c.multiply(couleur).convertLinearToSRGB().toArray());
    if (k % 3 === 0) mem.push(membre);
  }
};
// ---- l'arc long, sa corde, la flèche encochée
const poing = ou('LeftHand').add(ou('LeftHand').sub(ou('LeftForeArm')).normalize().multiplyScalar(0.09));
const encoche = ou('RightHand').add(ou('RightHand').sub(ou('RightForeArm')).normalize().multiplyScalar(0.07));
const devant = poing.clone().sub(encoche).normalize();
const haut = vec(0, 1, 0).addScaledVector(devant, -devant.y).normalize();
const pointe = (s) => poing.clone().addScaledVector(haut, s * 0.8).addScaledVector(devant, -0.3);
const un = new THREE.Matrix4();
const bois = new THREE.Color(0x7a4a22);
const courbe = new THREE.CatmullRomCurve3([pointe(-1), poing.clone().addScaledVector(haut, -0.46).addScaledVector(devant, -0.04), poing.clone(), poing.clone().addScaledVector(haut, 0.46).addScaledVector(devant, -0.04), pointe(1)]);
morceau(new THREE.TubeGeometry(courbe, 14, 0.021, 6), un, 10, bois);
morceau(new THREE.TubeGeometry(new THREE.LineCurve3(poing.clone().addScaledVector(haut, -0.08), poing.clone().addScaledVector(haut, 0.08)), 1, 0.03, 6), un, 10, new THREE.Color(0x2e1c10));
for (const s of [-1, 1]) morceau(new THREE.TubeGeometry(new THREE.LineCurve3(pointe(s), encoche), 1, 0.006, 4), un, 10, new THREE.Color(0xe8dfc8));
const fut = poing.clone().addScaledVector(devant, 0.16);
morceau(new THREE.TubeGeometry(new THREE.LineCurve3(encoche, fut), 1, 0.011, 5), un, 10, new THREE.Color(0xb98a55));
morceau(new THREE.ConeGeometry(0.028, 0.1, 5), new THREE.Matrix4().compose(fut.clone().addScaledVector(devant, 0.04), new THREE.Quaternion().setFromUnitVectors(vec(0, 1, 0), devant), vec(1, 1, 1)), 10, new THREE.Color(0x9aa2ab));
// ---- le carquois, en travers du dos
{
  carquois.scene.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(carquois.scene);
  const [t, c] = [b.getSize(vec()), b.getCenter(vec())];
  console.log('carquois', t.toArray().map((v) => +v.toFixed(2)));
  const e = 0.62 / Math.max(t.x, t.y, t.z);
  const dos = os('Spine2').getWorldQuaternion(new THREE.Quaternion());
  const place = new THREE.Matrix4().compose(ou('Spine2').add(vec(-0.05, 0.08, -0.21).applyQuaternion(dos)), dos.clone().multiply(new THREE.Quaternion().setFromAxisAngle(vec(0, 0, 1), 0.45)), vec(e, e, e)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
  carquois.scene.traverse((m) => void (m.isMesh && morceau(m.geometry, place.clone().multiply(m.matrixWorld), 1, m.material.color)));
}

const bas = Math.min(...pos.map((p) => p.y));
const pointsDe = (p) => p.clone().setY(p.y - bas).applyMatrix4(JEU).toArray().map((v) => Math.round(v * 1e4) / 1e4);
for (const p of pos) p.setY(p.y - bas).applyMatrix4(JEU);
for (const q of nor) q.applyMatrix4(JEU);
const n = pos.length;
const tete = {
  sommets: n,
  points: [ou('Head').add(vec(0, 0.12, 0.02)), ou('Neck'), ou('Hips'), ou('LeftForeArm'), ou('LeftHand'), ou('RightForeArm'), ou('RightHand'), ou('LeftLeg'), ou('LeftFoot'), ou('RightLeg'), ou('RightFoot'), pointe(-1), pointe(1)].map(pointsDe),
};
let j = Buffer.from(JSON.stringify(tete));
j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 32)]);
const long = Buffer.alloc(4);
long.writeUInt32LE(j.length);
const h = (T, l, f) => { const a = T.from(l, f); return Buffer.from(a.buffer, a.byteOffset, a.byteLength); };
writeFileSync('public/modeles/archer.bin', Buffer.concat([long, j, h(Int16Array, pos.flatMap((p) => p.toArray()), (v) => Math.round(v * 1e4)), h(Int8Array, nor.flatMap((p) => p.toArray()), (v) => Math.round(v * 127)), h(Uint8Array, cou, (v) => Math.round(Math.min(1, v) * 255)), h(Uint8Array, mem)]));
console.log(n / 3, 'triangles', tete.points.map((p) => p.map((v) => +v.toFixed(2)).join(' ')).join(' | '));
