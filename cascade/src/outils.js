// Les cinq outils des moines, tenus en main : métal rouillé, bois noirci, bandelettes, laiton terni.
// Chaque outil regroupe ses pièces par matière (peu de dessins à l'écran). Les mains sont marquées userData.main :
// elles ne servent qu'à la première personne.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTex } from './textures.js';
import { cuir, refletsPrets, rouiller } from './matieres.js';
import { bureMat, gantGeo } from './moine.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const boite = (l, h, p, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(l, h, p).translate(x, y, z);
const tubeZ = (r0, r1, l, x = 0, y = 0, z = 0, n = 14) => new THREE.CylinderGeometry(r0, r1, l, n).rotateX(-Math.PI / 2).translate(x, y, z); // r0 = côté avant (-z)
const tubeY = (r0, r1, l, y = 0, n = 12) => new THREE.CylinderGeometry(r0, r1, l, n).translate(0, y, 0);
const courbe = (pts, r, n = 20, c = 8) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, r, c);
const piece = (parent, mat, geos) => { const m = new THREE.Mesh(mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g))), mat); parent.add(m); return m; };
const rivets = (pts, r = 0.007) => pts.map(([x, y, z]) => new THREE.IcosahedronGeometry(r, 1).translate(x, y, z));
// des bandelettes enroulées autour d'un manche (axe y)
function bandelettes(r, y0, y1, tours) {
  const pts = []; for (let k = 0; k <= tours * 10; k++) { const a = k / 10 * Math.PI * 2; pts.push(V(Math.cos(a) * r, y0 + (y1 - y0) * k / (tours * 10), Math.sin(a) * r)); }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), tours * 14, (y1 - y0) / tours * 0.56, 5).scale(1, 1, 1);
}
// une pointe forgée et courbée, à quatre faces, qui part vers +z
function pic(l, r, tombe) {
  const g = new THREE.CylinderGeometry(0.0035, r, l, 4, 8).rotateY(Math.PI / 4).translate(0, l / 2, 0).rotateX(Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const f = p.getZ(i) / l; p.setY(i, p.getY(i) * 1.15 - tombe * f * f); }
  g.computeVertexNormals(); return g;
}

let M = null;
function matieres() {
  if (M) return M;
  const S = (o) => new THREE.MeshStandardMaterial({ roughness: 0.8, emissive: o.color, emissiveIntensity: 0.08, ...o });
  M = {
    fer: rouiller(S({ color: 0x5a3220, emissiveIntensity: 0, side: THREE.DoubleSide }), { taille: 0.4, gain: 1.9, lueur: 0.1 }),
    bois: S({ color: 0x5a3c24, roughness: 0.78 }), bande: S({ color: 0x8d7b5d, roughness: 0.95 }), cuir: cuir(S({ color: 0x3a2618, emissiveIntensity: 0 }), { taille: 0.3, gain: 1.7, lueur: 0.1 }),
    laiton: S({ color: 0x8a6a34, metalness: 0.8, roughness: 0.42, envMap: refletsPrets(), envMapIntensity: 0.6 }),
    verre: new THREE.MeshBasicMaterial({ color: 0x4fe04a }), noir: S({ color: 0x0e0d0d }),
    parchemin: S({ color: 0xb59c6a, roughness: 0.95, side: THREE.DoubleSide, map: canvasTex(64, 128, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#3a2a1a'; for (let y = 26; y < h - 8; y += 9) g.fillRect(8, y, 30 + (y * 7) % 19, 3); }) }),
    sceau: S({ color: 0x7a1512, roughness: 0.4 }),
    cadran: new THREE.MeshBasicMaterial({ color: 0xb8a878, map: canvasTex(64, 64, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64); g.translate(32, 32); g.strokeStyle = '#222'; g.lineWidth = 3; for (let k = 0; k < 9; k++) { const a = 2.4 + k * 0.56; g.beginPath(); g.moveTo(Math.cos(a) * 22, Math.sin(a) * 22); g.lineTo(Math.cos(a) * 28, Math.sin(a) * 28); g.stroke(); } g.strokeStyle = '#a01810'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 0); g.lineTo(15, -14); g.stroke(); }) }),
  };
  return M;
}
// l'œil de Lindomitus et ses rayons, gravés dans le métal
let gravure = null;
const gravureTex = () => (gravure ||= canvasTex(128, 128, (g) => {
  g.translate(64, 64); g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 6; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-34, 0); g.quadraticCurveTo(0, -30, 34, 0); g.quadraticCurveTo(0, 30, -34, 0); g.stroke();
  g.beginPath(); g.arc(0, 0, 8, 0, 7); g.fill();
  for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; if (Math.abs(Math.sin(a)) < 0.3) continue; g.beginPath(); g.moveTo(Math.cos(a) * 40, Math.sin(a) * 38); g.lineTo(Math.cos(a) * 54, Math.sin(a) * 54); g.stroke(); }
}));

// une main gantée et sa manche. axe = direction du manche tenu ('y' ou 'z')
function main(slot, axe, x, y, z, s = 1) {
  const m = matieres(), g = new THREE.Group(); g.userData.main = true;
  const manche = new THREE.CylinderGeometry(0.068, 0.12, 0.42, 14, 1, true).translate(0, -0.27, 0).rotateX(Math.PI);
  g.add(new THREE.Mesh(gantGeo(1), m.cuir), new THREE.Mesh(manche, bureMat(slot)));
  if (axe === 'y') g.rotation.set(Math.PI / 2 + 0.35, 0, 0); else g.rotation.set(0.5, 0, Math.PI - 0.25);
  g.position.set(x, y, z); g.scale.setScalar(s); return g;
}

// 1. petit marteau-pic et 2. masse : même groupe, on montre l'un ou l'autre. Le manche suit y, la face plate regarde -z.
export function marteaux(slot, matGravure) {
  const m = matieres(), racine = new THREE.Group();
  matGravure.map = gravureTex(); matGravure.transparent = true; matGravure.polygonOffset = true; matGravure.polygonOffsetFactor = -2;
  const plaque = (parent, t, x) => { for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(t, t), matGravure); p.rotation.y = s * Math.PI / 2; p.position.x = s * x; parent.add(p); } };

  const petit = new THREE.Group(), tp = new THREE.Group(); tp.position.y = 0.5;
  piece(petit, m.bois, [courbe([V(0, -0.14, 0.012), V(0, 0.05, -0.004), V(0, 0.3, 0.004), V(0, 0.56, 0)], 0.022)]);
  piece(petit, m.bande, [bandelettes(0.019, -0.1, 0.1, 8), bandelettes(0.02, 0.36, 0.42, 3)]);
  piece(petit, m.fer, [new THREE.SphereGeometry(0.032, 10, 8).translate(0, -0.15, 0.014)]);
  piece(tp, m.fer, [boite(0.075, 0.1, 0.09), tubeZ(0.03, 0.036, 0.07, 0, 0, -0.075, 8), tubeZ(0.05, 0.046, 0.055, 0, 0, -0.13, 8), pic(0.3, 0.046, 0.075).translate(0, 0, 0.04), tubeY(0.034, 0.034, 0.02, 0.058, 8), ...rivets([[0.039, 0.036, 0.03], [0.039, -0.036, 0.03], [-0.039, 0.036, 0.03], [-0.039, -0.036, 0.03]])]);
  plaque(tp, 0.075, 0.0385); petit.add(tp, main(slot, 'y', 0, 0.02, 0.035, 1.25));

  const masse = new THREE.Group(), tm = new THREE.Group(); tm.position.y = 0.52;
  piece(masse, m.bois, [tubeY(0.026, 0.031, 0.78, 0.19)]);
  piece(masse, m.bande, [bandelettes(0.027, -0.14, 0.06, 7), bandelettes(0.026, 0.24, 0.34, 4)]);
  piece(masse, m.fer, [tubeY(0.04, 0.034, 0.05, -0.2, 8), tubeY(0.036, 0.036, 0.09, 0.4, 8)]);
  const octo = (r, l, z) => new THREE.CylinderGeometry(r, r, l, 8).rotateY(Math.PI / 8).rotateX(Math.PI / 2).translate(0, 0, z);
  const boulons = []; for (const z of [-0.082, 0.082]) for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; boulons.push([Math.cos(a) * 0.082, Math.sin(a) * 0.082, z]); }
  piece(tm, m.fer, [octo(0.074, 0.2, 0), octo(0.086, 0.045, -0.13), octo(0.086, 0.045, 0.13), octo(0.078, 0.02, -0.162), octo(0.078, 0.02, 0.162), octo(0.082, 0.028, -0.082), octo(0.082, 0.028, 0.082), tubeY(0.042, 0.042, 0.03, 0.08, 8), ...rivets(boulons, 0.009)]);
  plaque(tm, 0.1, 0.0705);
  // un sceau de cire et son parchemin : la bénédiction de l'outil
  piece(tm, m.parchemin, [new THREE.PlaneGeometry(0.045, 0.15, 1, 5).rotateZ(0.1).translate(0.02, -0.12, 0.112)]);
  piece(tm, m.sceau, [new THREE.CylinderGeometry(0.024, 0.027, 0.014, 12).rotateX(Math.PI / 2).translate(0.014, -0.052, 0.117)]);
  masse.add(tm, main(slot, 'y', 0, -0.04, 0.035, 0.95));
  racine.add(petit, masse); masse.visible = false;
  return { racine, petit, masse, tetes: [tp, tm] };
}

// 3. le jet d'eau : lourd, en laiton et en fer, relié par un tuyau. Le jet sort en z = -0.88
export function lance(slot) {
  const m = matieres(), L = new THREE.Group();
  const collier = (z, r) => tubeZ(r, r, 0.022, 0, 0.02, z, 10);
  piece(L, m.fer, [tubeZ(0.05, 0.062, 0.28, 0, 0.02, 0, 12), collier(-0.13, 0.066), collier(0.13, 0.07), collier(0, 0.067), tubeZ(0.03, 0.05, 0.08, 0, 0.02, -0.18), tubeZ(0.019, 0.019, 0.5, 0, 0.02, -0.45), collier(-0.36, 0.031), collier(-0.56, 0.031), tubeZ(0.044, 0.026, 0.13, 0, 0.02, -0.78, 12), tubeZ(0.05, 0.05, 0.02, 0, 0.02, -0.85, 12), boite(0.02, 0.05, 0.13, 0, -0.075, 0.03), ...rivets([0, 1, 2, 3].map((k) => [Math.cos(k * 0.8 + 0.4) * 0.066, 0.02 + Math.sin(k * 0.8 + 0.4) * 0.066, 0]), 0.009)]);
  piece(L, m.laiton, [courbe([V(0.03, 0.06, -0.1), V(0.06, 0.09, -0.22), V(0.045, 0.06, -0.34), V(0.015, 0.03, -0.4)], 0.009), new THREE.CylinderGeometry(0.042, 0.042, 0.026, 18).rotateX(1.15).translate(-0.01, 0.112, 0.06), tubeY(0.012, 0.012, 0.05, 0.085, 8).translate(-0.01, 0, 0.045), new THREE.TorusGeometry(0.032, 0.007, 6, 16).rotateY(Math.PI / 2).translate(0.085, 0.02, -0.02), tubeY(0.007, 0.007, 0.05, 0, 6).rotateZ(Math.PI / 2).translate(0.07, 0.02, -0.02)]);
  const cad = new THREE.Mesh(new THREE.CircleGeometry(0.035, 18), m.cadran); cad.position.set(-0.01, 0.118, 0.0735); cad.rotation.x = 1.15 - Math.PI / 2; L.add(cad);
  piece(L, m.cuir, [tubeY(0.022, 0.026, 0.15, -0.11, 10).rotateX(0.3), tubeZ(0.034, 0.034, 0.12, 0, 0.02, -0.29, 10)]);
  piece(L, m.noir, [courbe([V(0, 0.02, 0.14), V(0.01, 0.0, 0.24), V(0.05, -0.16, 0.3), V(0.09, -0.42, 0.26), V(0.16, -0.7, 0.3)], 0.021, 26)]);
  piece(L, m.bande, [bandelettes(0.02, -0.06, 0.06, 5).rotateX(Math.PI / 2).translate(0, 0.02, -0.46)]);
  L.add(main(slot, 'y', 0, -0.1, 0.05, 1), main(slot, 'z', -0.01, 0.0, -0.29, 0.95));
  const bout = new THREE.Object3D(); bout.position.set(0, 0.02, -0.88); L.add(bout);
  return { racine: L, bout };
}

// 4. la pelle : une lame creuse et rivetée ; le tas de débris se pose en z = -0.48
export function pelle(slot) {
  const m = matieres(), B = new THREE.Group();
  const lame = new THREE.PlaneGeometry(0.29, 0.36, 8, 8).rotateX(-Math.PI / 2), p = lame.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 0.145, z = p.getZ(i) / 0.18; p.setX(i, p.getX(i) * (z < 0 ? 1 - 0.32 * z * z : 1)); p.setY(i, 0.055 * x * x + (z > 0.6 ? (z - 0.6) * 0.09 : 0)); p.setZ(i, p.getZ(i) - (z < 0 ? 0.05 * (1 - x * x) * -z : 0)); }
  lame.computeVertexNormals(); lame.translate(0, -0.03, -0.49);
  const tete = new THREE.Group(); tete.position.z = -0.31; B.add(tete); piece(tete, m.fer, [lame.translate(0, 0, 0.31)]); // la lame à part : elle grandit avec « Grande pelle »
  piece(B, m.fer, [tubeZ(0.02, 0.028, 0.2, 0, 0, -0.27, 10), boite(0.03, 0.012, 0.2, 0, -0.018, -0.42), tubeZ(0.031, 0.031, 0.02, 0, 0, -0.19, 10), new THREE.TorusGeometry(0.05, 0.011, 6, 14, Math.PI).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0, 0.53), ...rivets([[0.03, -0.018, -0.35], [-0.03, -0.018, -0.35], [0, 0.028, -0.25]], 0.009)]);
  piece(B, m.bois, [tubeZ(0.019, 0.022, 0.75, 0, 0, 0.14, 10), new THREE.CylinderGeometry(0.014, 0.014, 0.12, 8).rotateZ(Math.PI / 2).translate(0, 0, 0.58)]);
  piece(B, m.bande, [bandelettes(0.02, -0.06, 0.06, 5).rotateX(Math.PI / 2).translate(0, 0, -0.08)]);
  B.add(main(slot, 'z', 0, 0.02, 0.1, 0.9));
  return { racine: B, lame: tete };
}

// 5. le scanner : un petit reliquaire de laiton, avec son écran en ogive, sa coupelle et sa fiole verte
export function scanner(slot, matEcran) {
  const m = matieres(), G = new THREE.Group();
  const ogive = (l, h) => { const s = new THREE.Shape(); s.moveTo(-l, -h); s.lineTo(l, -h); s.lineTo(l, h * 0.2); s.quadraticCurveTo(l * 0.8, h * 0.8, 0, h * 1.25); s.quadraticCurveTo(-l * 0.8, h * 0.8, -l, h * 0.2); s.closePath(); return s; };
  const cadre = ogive(0.066, 0.058); cadre.holes.push(ogive(0.05, 0.043));
  const incline = (g) => g.rotateX(-0.75).translate(0, 0.072, 0.045);
  piece(G, m.laiton, [incline(new THREE.ExtrudeGeometry(cadre, { depth: 0.018, bevelEnabled: false, curveSegments: 8 })), boite(0.15, 0.014, 0.24, 0, 0.044, -0.01), boite(0.15, 0.014, 0.24, 0, -0.044, -0.01), new THREE.SphereGeometry(0.085, 18, 8, 0, Math.PI * 2, 0, 1.1).rotateX(Math.PI / 2).scale(1, 1, 0.8).translate(0, 0.01, -0.25), tubeZ(0.004, 0.004, 0.13, 0, 0.01, -0.25, 6), new THREE.SphereGeometry(0.011, 8, 6).translate(0, 0.01, -0.315)]);
  m.laiton.side = THREE.DoubleSide;
  piece(G, m.fer, [boite(0.135, 0.08, 0.22, 0, 0, -0.01), tubeZ(0.02, 0.03, 0.07, 0, 0.01, -0.15, 10), ...rivets([-1, 1].flatMap((s) => [-0.11, 0.09].flatMap((z) => [[s * 0.066, 0.053, z], [s * 0.076, 0.044, z]])), 0.008)]);
  const ecran = new THREE.Mesh(incline(new THREE.ShapeGeometry(ogive(0.05, 0.043), 8).translate(0, 0, 0.006)), matEcran); G.add(ecran);
  piece(G, m.verre, [new THREE.CapsuleGeometry(0.013, 0.09, 4, 10).rotateX(Math.PI / 2).translate(0.092, 0.012, -0.01)]);
  piece(G, m.cuir, [tubeY(0.022, 0.026, 0.14, -0.1, 10).rotateX(0.3)]);
  piece(G, m.parchemin, [new THREE.PlaneGeometry(0.04, 0.12).rotateY(-Math.PI / 2).translate(-0.071, -0.06, 0.03)]);
  piece(G, m.sceau, [new THREE.CylinderGeometry(0.02, 0.022, 0.012, 12).rotateZ(Math.PI / 2).translate(-0.077, -0.004, 0.03)]);
  G.add(main(slot, 'y', 0, -0.1, 0.05, 1));
  return { racine: G };
}
