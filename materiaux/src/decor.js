import * as THREE from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { creerHasard } from './bruit.js';
import { Lot, bloc, tube, placer } from './geometrie.js';
import { creerBougies } from './bougies.js';
import { creerSlime, creerBulles } from './slime.js';
import { creerOr } from './or.js';

// Repères de la scène, en mètres. Le sol est à y = 0, l'autel au fond (z négatif).
export const LIEU = {
  grille: 2, rigole: 2.5,                     // demi-côtés du carré de la grille et de la rigole
  piliers: { x: 4.7, z: [-7.6, -2.6, 2.4] },
  cuve: { x: -3.75, z: -3.9, rayon: 1, haut: 1.25 },
  autel: { z: -6.3, marche: 0.36, haut: 1.3 },
  fond: -9.4,
};
const { PI } = Math;

export function construireDecor(scene, materiaux) {
  const alea = creerHasard(41);
  const lot = new Lot(materiaux);
  const bougies = []; // remplie par les fonctions ci-dessous, dessinée à la fin

  solEtGrille(lot);
  for (const z of LIEU.piliers.z) {
    for (const cote of [-1, 1]) pilier(lot, cote * LIEU.piliers.x, z);
    arche(lot, z);
  }
  murs(lot, alea);
  autel(lot, bougies, alea);
  cuve(lot);
  rocherFendu(lot, alea);
  grappesAuSol(lot, bougies, alea);
  projecteur(lot);
  lot.construire(scene);

  scene.add(vitrail());
  scene.add(...slimes());
  const bulles = creerBulles([
    { x: LIEU.cuve.x, y: LIEU.cuve.haut - 0.05, z: LIEU.cuve.z, rx: 0.8, rz: 0.8, rond: true },
    { x: LIEU.cuve.x, y: LIEU.cuve.haut - 0.05, z: LIEU.cuve.z, rx: 0.8, rz: 0.8, rond: true },
    { x: -2.25, y: -0.12, z: 0, rx: 0.16, rz: 2.2 }, { x: 0, y: -0.12, z: 2.25, rx: 2.2, rz: 0.16 },
  ], 60, alea);
  scene.add(bulles, creerBougies(bougies, alea));
  return { avancer: (dt) => bulles.userData.avancer(dt), pret: buste(scene) };
}

// ---------- sol, grille, rigole ----------
function solEtGrille(lot) {
  const { grille: g, rigole: r } = LIEU;
  // le sol : une grande dalle percée d'un trou carré
  const forme = new THREE.Shape([[-12, -12], [12, -12], [12, 12], [-12, 12]].map(([x, y]) => new THREE.Vector2(x, y)));
  forme.holes.push(new THREE.Path([[-r, -r], [-r, r], [r, r], [r, -r]].map(([x, y]) => new THREE.Vector2(x, y))));
  lot.ajouter('dalle', new THREE.ShapeGeometry(forme), 0, 0, 0, -PI / 2);

  for (let k = 0; k < 4; k++) {
    const a = k * PI / 2, s = Math.sin(a), c = Math.cos(a);
    const cote = (nom, geo, d, y) => lot.ajouter(nom, geo, s * d, y, c * d, 0, a);
    cote('pierre', bloc(r * 2 + 0.2, 0.7, 0.2, 0.02), r + 0.1, -0.37);        // bord extérieur de la rigole
    cote('rouille', bloc(g * 2 + 0.1, 0.8, 0.1, 0.015), g + 0.02, -0.38);     // bord intérieur, qui porte la grille
    // plaques antidérapantes, à la limite entre le sol et la grille
    for (let i = -1; i <= 1; i++) {
      const l = (r * 2 + 0.6) / 3;
      lot.ajouter('antiderapant', bloc(l - 0.03, 0.05, 0.6, 0.012), s * (r + 0.3) + c * i * l, 0.02, c * (r + 0.3) - s * i * l, 0, a);
      for (const v of [-1, 1]) for (const w of [-1, 1]) {
        const x = i * l + v * (l / 2 - 0.1), d = r + 0.3 + w * 0.22;
        lot.ajouter('rouille', new THREE.SphereGeometry(0.026, 8, 5), s * d + c * x, 0.045, c * d - s * x);
      }
    }
  }
  // la grille : barreaux porteurs + traverses
  for (let i = 0; i <= 32; i++) lot.ajouter('rouille', bloc(0.028, 0.1, g * 2, 0.006), -g + (i * g * 2) / 32, -0.05, 0);
  for (let i = 0; i <= 8; i++) lot.ajouter('rouille', bloc(g * 2, 0.045, 0.04, 0.006), 0, -0.03, -g + (i * g * 2) / 8);
  for (const d of [-0.67, 0.67]) lot.ajouter('rouille', bloc(0.14, 0.22, g * 2, 0.02), d, -0.21, 0);
}

// ---------- piliers et arches ----------
function pilier(lot, x, z) {
  const H = 5.2;
  lot.ajouter('pierre', bloc(1.6, 0.35, 1.6, 0.05), x, 0.17, z);
  lot.ajouter('pierre', bloc(1.36, 0.4, 1.36, 0.07), x, 0.54, z);
  lot.ajouter('pierre', tube(0.58, 0.66, 0.2, 8), x, 0.83, z, 0, PI / 8);
  lot.ajouter('pierre', tube(0.44, 0.44, H - 0.9, 8), x, (H + 0.9) / 2, z, 0, PI / 8);
  for (let k = 0; k < 4; k++) { // colonnettes gothiques aux quatre faces
    const a = k * PI / 2;
    lot.ajouter('pierre', tube(0.15, 0.15, H - 0.9, 12), x + Math.cos(a) * 0.45, (H + 0.9) / 2, z + Math.sin(a) * 0.45);
  }
  for (const y of [1.5, 3.9]) { // cerclages de fer rivetés
    lot.ajouter('rouille', tube(0.65, 0.65, 0.24, 16), x, y, z);
    for (const d of [-0.12, 0.12]) lot.ajouter('rouille', new THREE.TorusGeometry(0.655, 0.025, 6, 16), x, y + d, z, PI / 2);
    for (let k = 0; k < 16; k++) {
      const a = ((k + 0.5) / 16) * PI * 2;
      lot.ajouter('rouille', new THREE.SphereGeometry(0.036, 8, 6), x + Math.cos(a) * 0.65, y, z + Math.sin(a) * 0.65);
    }
  }
  lot.ajouter('pierre', tube(0.78, 0.5, 0.42, 8), x, H + 0.05, z, 0, PI / 8); // chapiteau
  lot.ajouter('pierre', bloc(1.5, 0.24, 1.3, 0.05), x, H + 0.38, z);
  // tuyau qui descend le long du pilier, côté allée
  const tx = x - Math.sign(x) * 0.62;
  lot.ajouter('rouille', tube(0.07, 0.07, 4.9, 10), tx, 2.6, z + 0.45);
  for (const y of [0.75, 2.6, 4.4]) lot.ajouter('rouille', tube(0.11, 0.11, 0.1, 10), tx, y, z + 0.45);
}

// Arche en ogive : deux arcs de cercle, chacun centré près du pilier d'en face.
function arche(lot, z) {
  const demi = LIEU.piliers.x, R = demi * 2 * 0.84, cx = R - demi, y0 = 5.5;
  const fin = Math.acos(cx / R), n = 11;
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * fin, l = (R * fin) / n;
    const pose = (r) => [s * (Math.cos(a) * r - cx), y0 + Math.sin(a) * r, z, 0, 0, s * a];
    lot.ajouter('pierre', bloc(0.62, l * 1.02, 0.95, 0.05), ...pose(R));       // claveau de pierre
    lot.ajouter('rouille', bloc(0.12, l * 0.97, 0.36, 0.02), ...pose(R - 0.35)); // nervure de fer
    for (const d of [-0.11, 0.11]) lot.ajouter('rouille', new THREE.SphereGeometry(0.035, 6, 5), pose(R - 0.42)[0], pose(R - 0.42)[1], z + d);
  }
}

// ---------- murs de roche et mur du fond ----------
const perlin = new ImprovedNoise();
function paroi(l, h, graine) {
  const g = new THREE.PlaneGeometry(l, h, Math.round(l * 1.8), Math.round(h * 1.8)), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const gros = Math.abs(perlin.noise(x * 0.28, y * 0.34, graine)), fin = perlin.noise(x * 0.95, y * 0.8, graine + 5);
    p.setXYZ(i, x + fin * 0.25, y + gros * 0.3, gros * 2.8 + fin * 0.75);
  }
  const f = g.toNonIndexed(); f.computeVertexNormals(); // facettes franches : cassures de roche
  return f;
}

// Bloc de roche : une boîte rabotée par des plans au hasard.
// `coupe` ajoute une cassure nette dont la face est renvoyée à part.
function rocher(l, h, p, alea, coupe = null) {
  const g = new THREE.BoxGeometry(l, h, p, 18, 14, 14).toNonIndexed(), pos = g.attributes.position;
  const plans = Array.from({ length: 15 }, () => {
    const n = new THREE.Vector3(alea() * 2 - 1, alea() * 2 - 1, alea() * 2 - 1).normalize();
    const appui = (Math.abs(n.x) * l + Math.abs(n.y) * h + Math.abs(n.z) * p) / 2;
    return new THREE.Plane(n, -appui * (0.66 + alea() * 0.16));
  });
  const v = new THREE.Vector3(), surCoupe = [];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    for (let tour = 0; tour < 3; tour++) for (const pl of plans) { const d = pl.distanceToPoint(v); if (d > 0) v.addScaledVector(pl.normal, -d); }
    const b = perlin.noise(v.x * 2.3, v.y * 2.3, v.z * 2.3) * 0.07;
    v.multiplyScalar(1 + b);
    if (coupe) {
      const d = coupe.distanceToPoint(v);
      if (d > 0) v.addScaledVector(coupe.normal, -d);
      surCoupe[i] = d > -1e-4;
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  const croute = [], face = [];
  for (let i = 0; i < pos.count; i += 3) {
    const dans = surCoupe[i] && surCoupe[i + 1] && surCoupe[i + 2] ? face : croute;
    for (let k = 0; k < 9; k++) dans.push(pos.array[i * 3 + k]);
  }
  return [croute, face].map((t) => {
    const r = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(t, 3));
    r.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((t.length / 3) * 2), 2));
    r.computeVertexNormals();
    return r;
  });
}

function murs(lot, alea) {
  lot.ajouter('roche', paroi(24, 12, 2.3), -8.2, 5.2, 0, 0, PI / 2);
  lot.ajouter('roche', paroi(24, 12, 8.8), 8.2, 5.2, 0, 0, -PI / 2);
  lot.ajouter('roche', paroi(20, 14, 14.1), 0, 6, LIEU.fond - 1.4);
  for (const [x, z, t] of [[-6.5, -5.2, 1.3], [-6.7, 0.2, 1], [6.4, -5, 1.4], [6.6, -0.6, 0.9], [6.2, 4.5, 1.2], [-6.3, 4.4, 1.1]]) {
    lot.ajouter('roche', rocher(t * 1.7, t * 1.2, t * 1.4, alea)[0], x, t * 0.35, z, 0, alea() * 6);
    lot.ajouter('roche', rocher(t * 0.6, t * 0.5, t * 0.7, alea)[0], x - Math.sign(x) * t * 0.75, t * 0.14, z + 0.7, 0, alea() * 6);
  }
  // encadrement du vitrail
  const z = LIEU.fond + 0.35, d = 1.75;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) lot.ajouter('pierre', bloc(0.55, 0.88, 0.8, 0.05), s * (d + 0.2), 2.4 + i * 0.9, z);
    for (let i = 0; i < 6; i++) {
      const a = ((i + 0.5) / 6) * (PI / 3), R = d * 2 + 0.2;
      lot.ajouter('pierre', bloc(0.5, 0.63, 0.8, 0.05), s * (Math.cos(a) * R - d), 6.4 + Math.sin(a) * R, z, 0, 0, s * a);
    }
  }
  lot.ajouter('pierre', bloc(4.6, 0.4, 1, 0.06), 0, 1.8, z);
}

// Vitrail aveugle : rétroéclairé en vert. Un moine au karcher, en morceaux de verre et plomb.
function vitrail() {
  const L = 256, H = 560, c = document.createElement('canvas'); c.width = L; c.height = H;
  const x = c.getContext('2d'), img = x.createImageData(L, H), alea = creerHasard(7);
  const pts = Array.from({ length: 330 }, () => [alea() * L, alea() * H, alea()]);
  const dansMoine = (u, v) => { // u : -1..1, v : 0 en haut..1 en bas
    const capuche = v > 0.26 && v < 0.43 && Math.abs(u) < Math.sqrt(v - 0.26) * 0.68;
    const robe = v >= 0.41 && v < 0.92 && Math.abs(u) < 0.3 + (v - 0.41) * 0.55;
    return capuche || robe;
  };
  for (let j = 0; j < H; j++) for (let i = 0; i < L; i++) {
    let d1 = 1e9, d2 = 1e9, p1 = pts[0];
    for (const p of pts) {
      const d = (p[0] - i) ** 2 + (p[1] - j) ** 2;
      if (d < d1) { d2 = d1; d1 = d; p1 = p; } else if (d < d2) d2 = d;
    }
    const bordure = Math.sqrt(d2) - Math.sqrt(d1);
    const U = (i / L) * 2 - 1, V = j / H; // les grandes formes suivent un contour net, pas les morceaux
    const halo = Math.hypot(U, (V - 0.35) * 4.3), moine = dansMoine(U, V);
    const jet = U > 0.3 && Math.abs(V - 0.56 + (U - 0.3) * 0.08) < 0.012 + (U - 0.3) * 0.035;
    const visage = Math.hypot(U, (V - 0.37) * 4.3) < 0.2;
    const plomb = [[0.03, 0], [-0.03, 0], [0, 0.007], [0, -0.007]].some(([a, b]) => dansMoine(U + a, V + b) !== moine) || Math.abs(halo - 0.68) < 0.025;
    let col = [22, 120, 26];
    if (halo < 0.68) col = [150, 205, 60];
    if (moine) col = [20, 84, 44];
    if (visage) col = [2, 8, 3];
    if (Math.hypot(Math.abs(U) - 0.08, (V - 0.37) * 4.3) < 0.035) col = [230, 255, 150]; // les yeux
    if (jet) col = [150, 255, 190];
    const k = (0.55 + p1[2] * 0.6) * (0.75 + 0.25 * perlin.noise(i * 0.03, j * 0.03, 1)) * Math.min(1, Math.max(0, (bordure - 1.3) / 1.4)) * (plomb ? 0.05 : 1);
    img.data.set([col[0] * k, col[1] * k, col[2] * k, 255], (j * L + i) * 4);
  }
  x.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;

  const d = 1.75, forme = new THREE.Shape();
  forme.moveTo(-d, 0); forme.lineTo(d, 0); forme.lineTo(d, 4.4);
  forme.absarc(-d, 4.4, d * 2, 0, PI / 3, false);
  forme.absarc(d, 4.4, d * 2, (PI * 2) / 3, PI, false);
  const g = new THREE.ShapeGeometry(forme, 20), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (d * 2) + 0.5, p.getY(i) / 7.45);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.15, 1.15, 1.15) }));
  mesh.position.set(0, 2, LIEU.fond + 0.3);
  mesh.name = 'vitrail';
  return mesh;
}

// ---------- autel et buste ----------
function autel(lot, bougies, alea) {
  const { z, marche, haut } = LIEU.autel;
  lot.ajouter('pierre', bloc(5.4, 0.18, 3, 0.03), 0, 0.09, z + 0.1);
  lot.ajouter('pierre', bloc(4.6, 0.18, 2.3, 0.03), 0, 0.27, z);
  lot.ajouter('pierre', bloc(2.7, 0.72, 0.95, 0.04), 0, marche + 0.36, z);
  lot.ajouter('pierre', bloc(3.1, 0.2, 1.2, 0.05), 0, haut - 0.1, z);
  for (const s of [-1, 1]) {
    lot.ajouter('rouille', bloc(0.16, 0.76, 1.02, 0.02), s * 1.2, marche + 0.37, z);
    for (let i = 0; i < 4; i++) lot.ajouter('rouille', new THREE.SphereGeometry(0.03, 8, 6), s * 1.2, marche + 0.12 + i * 0.17, z + 0.52);
  }
  for (let i = -3; i <= 3; i++) if (i) lot.ajouter('rouille', bloc(0.06, 0.6, 0.06, 0.01), i * 0.25, marche + 0.36, z + 0.49);
  lot.ajouter('pierre', bloc(0.95, 0.24, 0.72, 0.04), 0, haut + 0.12, z); // socle du buste
  lot.ajouter('rouille', bloc(1.0, 0.05, 0.77, 0.01), 0, haut + 0.05, z);

  // livre de prière, relié en cuir
  const lx = 0.78, ly = haut + 0.05, lz = z + 0.38;
  lot.ajouter('cuir', bloc(0.36, 0.09, 0.27, 0.015), lx, ly, lz, 0, -0.3);
  lot.ajouter('rouille', bloc(0.05, 0.1, 0.28, 0.008), lx + 0.1, ly, lz + 0.03, 0, -0.3);

  for (const s of [-1, 1]) for (let i = 0; i < 13; i++) { // sur l'autel, de chaque côté
    const x = s * (0.66 + alea() * 0.82), dz = -0.45 + alea() * (s > 0 && x < 1.05 ? 0.5 : 0.92);
    serrer(bougies, { x, y: haut, z: z + dz, grappe: s < 0 ? 0 : 1 });
  }
  for (let i = 0; i < 22; i++) { // sur les marches
    const s = i % 2 ? 1 : -1;
    serrer(bougies, { x: s * (0.75 + alea() * 1.75), y: 0.18, z: z + 1.25 + alea() * 0.26, grappe: s < 0 ? 0 : 1 });
  }
}

// Ajoute une bougie seulement si elle n'en touche pas une autre.
function serrer(bougies, b) {
  if (bougies.every((o) => Math.hypot(o.x - b.x, o.z - b.z) > 0.125)) bougies.push(b);
}

// La vraie tête de la statue de Thomas, coupée aux épaules et recouverte d'or ancien.
function buste(scene) {
  const url = Object.values(import.meta.glob('./modeles/idole.glb', { eager: true, query: '?url', import: 'default' }))[0];
  if (!url) { console.warn('src/modeles/idole.glb est absent : la scène s\'affiche sans le buste.'); return Promise.resolve(); }
  return new GLTFLoader().loadAsync(url).then((gltf) => {
    let source; gltf.scene.traverse((o) => { if (o.isMesh) source = o; });
    const coupe = 0.655, cou = 0.742, g = source.geometry.index ? source.geometry.toNonIndexed() : source.geometry;
    const p = g.attributes.position, garder = [];
    for (let i = 0; i < p.count; i += 3) if (Math.max(p.getY(i), p.getY(i + 1), p.getY(i + 2)) > coupe) garder.push(i, i + 1, i + 2);
    const tri = g.clone(); tri.setIndex(garder);
    const g2 = toCreasedNormals(tri.toNonIndexed(), 0.7); // adoucit les facettes du modèle, garde les arêtes vives
    const mesh = new THREE.Mesh(g2, creerOr({ source: source.material, cou }));
    const taille = 4.6;
    mesh.scale.setScalar(taille);
    mesh.position.set(0, LIEU.autel.haut + 0.2 - coupe * taille, LIEU.autel.z);
    mesh.castShadow = mesh.receiveShadow = true; mesh.name = 'buste';
    scene.add(mesh);
  });
}

// ---------- cuve et slime ----------
function cuve(lot) {
  const { x, z, rayon: r, haut: h } = LIEU.cuve;
  const profil = [[0, 0.12], [r * 0.9, 0.12], [r, 0.25], [r, h], [r - 0.09, h], [r - 0.09, 0.3], [0, 0.3]].map(([a, b]) => new THREE.Vector2(a, b));
  lot.ajouter('rouille', new THREE.LatheGeometry(profil, 40), x, 0, z);
  for (const y of [0.32, h - 0.14]) {
    lot.ajouter('rouille', tube(r + 0.05, r + 0.05, 0.13, 40), x, y, z);
    for (let k = 0; k < 24; k++) { const a = (k / 24) * PI * 2; lot.ajouter('rouille', new THREE.SphereGeometry(0.032, 8, 6), x + Math.cos(a) * (r + 0.05), y, z + Math.sin(a) * (r + 0.05)); }
  }
  for (let k = 0; k < 6; k++) { const a = (k / 6) * PI * 2 + 0.3; lot.ajouter('rouille', bloc(0.12, h - 0.2, 0.12, 0.02), x + Math.cos(a) * (r + 0.03), h / 2, z + Math.sin(a) * (r + 0.03), 0, -a); }
  // tuyau d'arrivée au-dessus de la cuve
  const c = new THREE.CatmullRomCurve3([[-7.5, 3.1, z - 0.4], [-5.2, 3.1, z - 0.4], [-4.5, 3.05, z - 0.3], [-4.15, 2.8, z - 0.25], [-4.1, 2.45, z - 0.25]].map((v) => new THREE.Vector3(...v)));
  lot.ajouter('rouille', new THREE.TubeGeometry(c, 30, 0.17, 14));
  lot.ajouter('rouille', tube(0.22, 0.22, 0.12, 16), -4.1, 2.45, z - 0.25);
  lot.ajouter('rouille', tube(0.23, 0.23, 0.1, 16), -5.4, 3.1, z - 0.4, 0, 0, PI / 2);
}

function slimes() {
  const { cuve: c, rigole: r, grille: g } = LIEU, liste = [];
  const creer = (geo, options) => { const m = new THREE.Mesh(geo, creerSlime(options)); m.name = 'slime'; liste.push(m); };

  // surface de la cuve, un peu bombée car elle déborde
  creer(anneaux(c.rayon - 0.08, 28, 64, (d) => 0.05 * (1 - d * d)).translate(c.x, c.haut - 0.07, c.z), { flux: [0.07, 0, 0.09], relief: 0.09 });

  // jet épais qui tombe du tuyau
  const jet = new THREE.SplineCurve([[0.17, 0], [0.13, 0.2], [0.1, 0.5], [0.11, 0.95], [0.17, 1.26]].map(([a, b]) => new THREE.Vector2(a, b)));
  creer(new THREE.LatheGeometry(jet.getPoints(30), 18).translate(-4.1, c.haut - 0.06, c.z - 0.25), { flux: [0, -0.75, 0], relief: 0.06, echelle: 3.2 });

  // coulures sur le flanc de la cuve, vers la rigole
  const alea = creerHasard(5), gouttes = [];
  for (let i = 0; i < 13; i++) {
    const a = 0.75 + (alea() - 0.5) * 1.7 * (i / 13 + 0.2), e = 0.07 + alea() * 0.07;
    const long = i < 4 ? c.haut - 0.03 : 0.25 + alea() * 0.85;
    const profil = new THREE.SplineCurve([[0.001, -long], [e * 0.85, -long + e * 0.5], [e * 1.15, -long + e * 1.6], [e * 0.95, -long * 0.55], [e * 1.2, -0.06], [e * 0.9, 0.03], [0.001, 0.05]].map(([u, v]) => new THREE.Vector2(u, v)));
    const goutte = new THREE.LatheGeometry(profil.getPoints(36), 14).scale(0.6, 1, 1.35); // aplatie contre la cuve
    gouttes.push(placer(goutte, c.x + Math.cos(a) * (c.rayon + 0.075), c.haut, c.z + Math.sin(a) * (c.rayon + 0.075), 0, -a));
  }
  creer(mergeGeometries(gouttes), { flux: [0, -0.16, 0], relief: 0.05, echelle: 3 });

  // flaque au pied de la cuve, qui rejoint la rigole
  creer(flaque([[c.x + 0.75, c.z + 0.95, 0.95], [-2.65, -2.55, 0.7], [-3.6, -2.0, 0.42], [-2.35, -2.3, 0.42]]), { flux: [0.07, 0, 0.09], relief: 0.035 });

  // la rigole : quatre bras autour de la grille
  const l = r - g + 0.1, bras = [];
  for (let k = 0; k < 4; k++) bras.push(placer(new THREE.PlaneGeometry(r * 2 - l, l, 110, 8).rotateX(-PI / 2).translate(-l / 2, 0, (r + g) / 2), 0, -0.13, 0, 0, (k * PI) / 2));
  creer(mergeGeometries(bras), { flux: [0.1, 0, 0.08], relief: 0.05 });

  // tout au fond, sous la grille : une lueur faible
  creer(new THREE.PlaneGeometry(g * 2, g * 2, 40, 40).rotateX(-PI / 2).translate(0, -1.3, 0), { flux: [0.03, 0, 0.05], lueur: 0.4, echelle: 1.6 });
  return liste;
}

// Disque avec assez de points pour onduler. `hauteur(d)` : d = 0 au centre, 1 au bord.
function anneaux(rayon, n, tours, hauteur) {
  const g = new THREE.RingGeometry(0.001, rayon, tours, n).rotateX(-PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, hauteur(Math.hypot(p.getX(i), p.getZ(i)) / rayon));
  g.computeVertexNormals();
  return g;
}

// Flaque : des ronds qui fusionnent (metaballs) sur une grille ; l'épaisseur s'arrondit au bord.
function flaque(ronds) {
  const n = 120, t = 4, x0 = -5, z0 = -4.6, g = new THREE.PlaneGeometry(t, t, n, n).rotateX(-PI / 2).translate(x0 + t / 2, 0, z0 + t / 2);
  const p = g.attributes.position, champ = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    let f = perlin.noise(x * 2.4, z * 2.4, 3) * 0.35;
    for (const [a, b, r] of ronds) f += Math.exp(-((x - a) ** 2 + (z - b) ** 2) / (r * r * 0.55));
    champ[i] = f - 0.42;
    p.setY(i, 0.055 + 0.075 * Math.sqrt(Math.min(1, Math.max(0, champ[i]) * 1.6)) - (champ[i] < 0 ? 0.09 : 0));
  }
  g.setIndex([...Array(g.index.count / 3).keys()].flatMap((i) => {
    const t3 = [0, 1, 2].map((k) => g.index.getX(i * 3 + k));
    return t3.some((s) => champ[s] > 0) ? t3 : [];
  }));
  g.computeVertexNormals();
  return g;
}

// ---------- rocher fendu ----------
// Un bloc allongé posé sur la grille, ouvert en deux : croûte noire dehors, pierre verte dedans.
function rocherFendu(lot, alea) {
  const a = rocher(3, 1.35, 1.7, alea, new THREE.Plane(new THREE.Vector3(0.5, 0.3, 0.8).normalize(), -0.22));
  const b = rocher(1.5, 0.8, 1, alea, new THREE.Plane(new THREE.Vector3(-0.35, 0.85, 0.4).normalize(), -0.08));
  a.forEach((g, i) => lot.ajouter(i ? 'pierreVerte' : 'roche', g, -0.25, 0.5, -0.45, 0, 0.12));
  b.forEach((g, i) => lot.ajouter(i ? 'pierreVerte' : 'roche', g, 0.95, 0.26, 0.95, 0, -0.35, 0));
  for (let i = 0; i < 12; i++) {
    const t = 0.1 + alea() * 0.16;
    lot.ajouter(i % 3 ? 'roche' : 'pierreVerte', rocher(t * 1.5, t, t * 1.2, alea)[0], -1.4 + alea() * 1.7, t * 0.35, 0.75 + alea() * 0.9, 0, alea() * 6);
  }
}

// ---------- grappes au pied des piliers et candélabre ----------
function grappesAuSol(lot, bougies, alea) {
  // à droite, devant : une vieille caisse de pierre couverte de cire
  const px = LIEU.piliers.x, z = 2.4;
  lot.ajouter('pierre', bloc(1.1, 0.5, 0.8, 0.05), px - 1.25, 0.25, z + 0.75, 0, 0.25);
  for (let i = 0; i < 40; i++) serrer(bougies, { x: px - 1.25 + (alea() - 0.5) * 0.85, y: 0.5, z: z + 0.75 + (alea() - 0.5) * 0.5, grappe: 2 });
  for (let i = 0; i < 9; i++) serrer(bougies, { x: px - 2 + alea() * 0.6, y: 0, z: z + 1.3 + alea() * 0.35, grappe: 2 });
  // sur le socle du pilier du milieu, à droite
  for (let i = 0; i < 14; i++) serrer(bougies, { x: px - 0.77 + alea() * 0.07, y: 0.35, z: -2.6 - 0.7 + alea() * 1.4, grappe: 3 });

  // candélabre en fer
  const cx = 2.75, cz = -3.9;
  lot.ajouter('rouille', tube(0.035, 0.05, 1.6, 10), cx, 0.85, cz);
  lot.ajouter('rouille', tube(0.08, 0.32, 0.12, 8), cx, 0.06, cz);
  for (const [r, y, n] of [[0.42, 1.35, 8], [0.22, 1.62, 5]]) {
    lot.ajouter('rouille', new THREE.TorusGeometry(r, 0.022, 6, 28), cx, y, cz, PI / 2);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * PI * 2, x = cx + Math.cos(a) * r, zz = cz + Math.sin(a) * r;
      lot.ajouter('rouille', tube(0.085, 0.03, 0.05, 10), x, y + 0.03, zz);
      lot.ajouter('rouille', bloc(r, 0.025, 0.025, 0.005), cx + Math.cos(a) * r / 2, y, cz + Math.sin(a) * r / 2, 0, -a);
      bougies.push({ x, y: y + 0.05, z: zz, grappe: 3, forme: 4 - (k % 2) });
    }
  }
}

// ---------- projecteur industriel ----------
export const PROJECTEUR = { depuis: new THREE.Vector3(3.55, 4.75, 2.7), vers: new THREE.Vector3(-0.1, 0.3, -0.2) };
function projecteur(lot) {
  const { depuis: d, vers: v } = PROJECTEUR;
  const o = new THREE.Object3D(); o.position.copy(d); o.lookAt(v); o.updateMatrix();
  const poser = (nom, geo) => lot.ajouter(nom, geo.applyMatrix4(o.matrix));
  poser('rouille', new THREE.CylinderGeometry(0.34, 0.2, 0.5, 20, 1, true).rotateX(PI / 2).translate(0, 0, -0.2));
  poser('rouille', new THREE.CylinderGeometry(0.2, 0.2, 0.04, 20).rotateX(PI / 2).translate(0, 0, -0.45));
  poser('rouille', new THREE.TorusGeometry(0.34, 0.03, 8, 24).translate(0, 0, 0.05));
  const bras = new THREE.CatmullRomCurve3([d.clone().add(new THREE.Vector3(0.12, 0.12, 0)), new THREE.Vector3(3.9, 5, 2.6), new THREE.Vector3(4.3, 4.4, 2.4)]);
  lot.ajouter('rouille', new THREE.TubeGeometry(bras, 12, 0.055, 8));
}
