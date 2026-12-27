// Prépare public/modeles/cavalier.bin : le cheval et le chevalier de Polyfork (CC BY 4.0, voir CREDITS.md), réunis,
// réduits à l'essentiel, avec un galop en IMAGES poses et de quoi en faire des pantins (src/cavalier.ts le lit).
//   node scripts/cavalier.mjs <dossier>
// Le dossier contient (de https://polyfork.dev/cdn/<nom>.glb) : chestnut-cavalry-horse-d12395, broad-knight-base,
// lancer-rider-12d854 (pour sa pose à cheval seulement) et heater-shield-c51b76.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const dossier = process.argv[2];
globalThis.self ??= globalThis;
const lire = (nom) => {
  const b = readFileSync(`${dossier}/${nom}.glb`);
  return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '');
};
const [cheval, chevalier, lancier, ecu] = await Promise.all(['chestnut-cavalry-horse-d12395', 'broad-knight-base', 'lancer-rider-12d854', 'heater-shield-c51b76'].map(lire));
const IMAGES = 16;
/** Du modèle (y en haut, z devant) au jeu (z en haut, x devant). */
const JEU = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0));
const os = (g, nom) => g.scene.getObjectByName(nom);

// ---- les os : ceux du cheval, puis ceux du chevalier ; et le bâton du pantin qui les porte (voir carnage.ts)
const PORTE = {
  c: { Neck: 1, Head: 2, Jaw: 2, LeftEar: 2, RightEar: 2, LeftFrontUpLeg: 3, LeftFrontLeg: 4, LeftFrontFoot: 4, RightFrontUpLeg: 5, RightFrontLeg: 6, RightFrontFoot: 6, LeftHindUpLeg: 7, LeftHindLeg: 7, LeftHindHock: 8, LeftHindFoot: 8, RightHindUpLeg: 9, RightHindLeg: 9, RightHindHock: 10, RightHindFoot: 10, Tail: 11, TailTip: 11 },
  h: { Neck: 0, Head: 0, LeftArm: 2, LeftForeArm: 3, LeftHand: 3, RightArm: 4, RightForeArm: 5, RightHand: 5, LeftUpLeg: 6, LeftLeg: 7, LeftFoot: 7, LeftToeBase: 7, RightUpLeg: 8, RightLeg: 9, RightFoot: 9, RightToeBase: 9 },
};
const liste = [];
for (const [g, q] of [[cheval, 'c'], [chevalier, 'h']]) g.scene.traverse((o) => void (o.isBone && liste.push({ o, porte: q === 'c' ? (PORTE.c[o.name] ?? 0) : 12 + (PORTE.h[o.name] ?? 1) })));
const LANCE = liste.push({ o: os(chevalier, 'Spine2'), porte: 22 }) - 1;
const inverses = liste.map(() => null);

// ---- les sommets
const [pos, nor, cou, ind, poi] = [[], [], [], [], []];
const V = new THREE.Vector3();
const triangles = (geo, matrice, sommet) => {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const nm = new THREE.Matrix3().getNormalMatrix(matrice);
  for (let k = 0; k < g.attributes.position.count; k++) {
    pos.push(...V.fromBufferAttribute(g.attributes.position, k).applyMatrix4(matrice));
    nor.push(...V.fromBufferAttribute(g.attributes.normal, k).applyMatrix3(nm).normalize());
    sommet(g, k);
  }
};
/** `robe` : le poil du cheval, plus brun que roux. */
const couleur = (g, k, m, robe = false) => {
  const c = new THREE.Color(1, 1, 1);
  if (g.attributes.color) c.fromBufferAttribute(g.attributes.color, k);
  if (m) c.multiply(m);
  if (robe) c.setRGB(c.r * 0.62, c.g * 1.25 + c.r * 0.07, c.b * 1.05 + c.r * 0.015);
  cou.push(...c.convertLinearToSRGB().toArray());
};
for (const g of [cheval, chevalier]) {
  g.scene.updateMatrixWorld(true);
  g.scene.traverse((m) => {
    if (!m.isSkinnedMesh) return;
    const vers = m.skeleton.bones.map((b, k) => {
      const n = liste.findIndex((l) => l.o === b);
      inverses[n] ??= m.skeleton.boneInverses[k];
      if (inverses[n].elements.some((v, j) => Math.abs(v - m.skeleton.boneInverses[k].elements[j]) > 1e-3)) throw new Error(`Os ${b.name} : deux poses de repos`);
      return n;
    });
    triangles(m.geometry, m.bindMatrix, (q, k) => {
      const [i, w] = [q.attributes.skinIndex, q.attributes.skinWeight];
      for (let d = 0; d < 4; d++) ind.push(vers[i.getComponent(k, d)]), poi.push(w.getComponent(k, d));
      couleur(q, k, m.material.color, g === cheval && m.name === 'body');
    });
  });
}

// ---- les poses : le galop du cheval, et le chevalier en selle
const pose = (g, clip, t) => {
  const m = new THREE.AnimationMixer(g.scene);
  if (clip) m.clipAction(clip).play();
  m.setTime(t);
  g.scene.updateMatrixWorld(true);
};
const clip = (g, nom) => THREE.AnimationClip.findByName(g.animations, nom);
const course = clip(cheval, 'Run');
const selle = clip(lancier, 'Ride');
const reposHanches = os(cheval, 'Spine').getWorldPosition(new THREE.Vector3());
const enSelle = (t) => {
  pose(lancier, selle, t);
  chevalier.scene.traverse((o) => {
    if (!o.isBone) return;
    const l = os(lancier, o.name);
    if (l) o.quaternion.copy(l.quaternion);
  });
  const h = os(chevalier, 'Hips');
  h.position.copy(os(lancier, 'Hips').position);
  h.position.y += 0.06;
  // Il suit le dos du cheval
  const dos = os(cheval, 'Spine').getWorldPosition(new THREE.Vector3()).sub(reposHanches);
  h.position.y += dos.y * 0.8;
  chevalier.scene.updateMatrixWorld(true);
};
// La pose de départ des pantins : cheval debout, chevalier en selle
enSelle(0);
{
  // La lance, couchée sous le bras droit ; l'écu, contre le bras gauche
  const main = os(chevalier, 'RightHand').getWorldPosition(new THREE.Vector3());
  const versRepos = (n) => liste[n].o.matrixWorld.clone().multiply(inverses[n]).invert();
  inverses[LANCE] = inverses[liste.findIndex((l) => l.o === liste[LANCE].o)];
  const morceau = (geo, matrice, n, c) => triangles(geo, versRepos(n).multiply(matrice), (g, k) => {
    ind.push(n, 0, 0, 0);
    poi.push(1, 0, 0, 0);
    couleur(g, k, c);
  });
  const lance = new THREE.Matrix4().makeRotationX(Math.PI / 2 - 0.04).setPosition(main.x - 0.02, main.y + 0.02, main.z);
  const bois = new THREE.Color(0x8a5a2c);
  morceau(new THREE.CylinderGeometry(0.022, 0.04, 3.4, 8).translate(0, 0.95, 0), lance, LANCE, bois);
  morceau(new THREE.ConeGeometry(0.13, 0.26, 10).translate(0, 0.27, 0), lance, LANCE, new THREE.Color(0xb8bec6));
  morceau(new THREE.ConeGeometry(0.05, 0.34, 6).translate(0, 2.8, 0), lance, LANCE, new THREE.Color(0xd9dde2));
  const fanion = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 2.6, 0, 0, 2.25, 0, 0, 1.75, 0.2, 0, 2.6, 0, 0, 1.75, 0.2, 0, 2.25, 0], 3));
  fanion.computeVertexNormals();
  morceau(fanion, lance, LANCE, new THREE.Color(0xa81c16));
  const bras = liste.findIndex((l) => l.o === os(chevalier, 'LeftForeArm'));
  const coude = os(chevalier, 'LeftForeArm').getWorldPosition(new THREE.Vector3());
  const place = new THREE.Matrix4().makeRotationY(1.05).scale(new THREE.Vector3(1.15, 1.15, 1.15)).setPosition(coude.x + 0.14, coude.y - 0.5, coude.z + 0.12);
  ecu.scene.updateMatrixWorld(true);
  ecu.scene.traverse((m) => void (m.isMesh && morceau(m.geometry, place.clone().multiply(m.matrixWorld), bras, m.material.color)));
}
const matrices = () => liste.flatMap((l, n) => {
  const m = JEU.clone().multiply(l.o.matrixWorld).multiply(inverses[n] ?? new THREE.Matrix4()).elements;
  return [m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14]].map((v) => Math.round(v * 1e5) / 1e5);
});
const ou = (g, nom, dx = 0, dy = 0, dz = 0) => os(g, nom).getWorldPosition(new THREE.Vector3()).applyMatrix4(JEU).add(new THREE.Vector3(dx, dy, dz)).toArray().map((v) => Math.round(v * 1e4) / 1e4);
const main = ou(chevalier, 'RightHand');
const tete = {
  images: IMAGES,
  os: liste.length,
  porte: liste.map((l) => l.porte),
  repos: matrices(),
  cheval: [
    ou(cheval, 'Hips', 0, 0, -0.1), ou(cheval, 'Chest'), ou(cheval, 'Head'), ou(cheval, 'Head', 0.42, 0, -0.32),
    ou(cheval, 'LeftFrontLeg'), ou(cheval, 'RightFrontLeg'), ou(cheval, 'LeftHindHock'), ou(cheval, 'RightHindHock'),
    ...['LeftFrontFoot', 'RightFrontFoot', 'LeftHindFoot', 'RightHindFoot'].map((n) => { const p = ou(cheval, n); return [p[0], p[1], 0.06]; }), ou(cheval, 'TailTip'),
  ],
  chevalier: [
    ou(chevalier, 'Head', 0.02, 0, 0.12), ou(chevalier, 'Neck'), ou(chevalier, 'Hips'), ou(chevalier, 'LeftForeArm'), ou(chevalier, 'LeftHand'), ou(chevalier, 'RightForeArm'), ou(chevalier, 'RightHand'),
    ou(chevalier, 'LeftLeg'), ou(chevalier, 'LeftFoot'), ou(chevalier, 'RightLeg'), ou(chevalier, 'RightFoot'), [main[0] - 0.7, main[1], main[2]], [main[0] + 2.9, main[1], main[2] + 0.12],
  ],
  galop: [],
};
for (let k = 0; k < IMAGES; k++) {
  pose(cheval, course, (k / IMAGES) * course.duration);
  enSelle((k / IMAGES) * selle.duration);
  tete.galop.push(matrices());
}

// ---- le fichier : longueur de l'en-tête, en-tête JSON, puis par sommet 6 o de position (0,1 mm), 3 de normale, 3 de couleur, 4 os, 4 poids
const n = pos.length / 3;
tete.sommets = n;
let j = Buffer.from(JSON.stringify(tete));
j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 32)]);
const long = Buffer.alloc(4);
long.writeUInt32LE(j.length);
const h = (T, l, f) => { const a = T.from(l, f); return Buffer.from(a.buffer, a.byteOffset, a.byteLength); };
const corps = [h(Int16Array, pos, (v) => Math.round(v * 1e4)), h(Int8Array, nor, (v) => Math.round(v * 127)), h(Uint8Array, cou, (v) => Math.round(v * 255)), h(Uint8Array, ind), h(Uint8Array, poi, (v) => Math.round(v * 255))];
mkdirSync('public/modeles', { recursive: true });
writeFileSync('public/modeles/cavalier.bin', Buffer.concat([long, j, ...corps]));
console.log(n / 3, 'triangles,', liste.length, 'os', Math.max(...pos.map(Math.abs)).toFixed(2), 'm au plus,', tete.cheval, tete.chevalier);
