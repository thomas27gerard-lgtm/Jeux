// Les accessoires de cascade : tremplins, dos d'âne, taches d'huile, glace, cartons, barils, plaque nitro, caméra sur pied.
// Repère local : z = sens de passage de la voiture (le tremplin monte vers +z), x = largeur, y = haut.
// Les mêmes données servent à la physique (hôte), à l'affichage et aux collisions du mannequin.
import * as THREE from 'three';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import * as T from './textures.js';

// profil (z, y) extrudé sur la largeur W -> liste de sommets 3D
const extrude = (prof, W) => prof.flatMap(([z, y]) => [[-W / 2, y, z], [W / 2, y, z]]);

//  big  : gros accessoire (chariot, grue, ou à pousser) ; il devient fixe quand la prise commence
//  flat : posé au sol, les voitures roulent dessus (pas de collision) ; effet : surface (adhérence) ou boost
//  hx, hz, top : encombrement (pour le mannequin) ; min : vitesse conseillée (panneau)
export const PROPS = {
  rampe: { name: 'Tremplin', big: true, mass: 350, W: 4.2, prof: [[-3, 0], [3, 0], [3, 1.5]], hx: 2.1, hz: 3, top: 1.5, min: 90 },
  grande: { name: 'Méga-tremplin', big: true, mass: 600, W: 4.6, prof: [[-4.5, 0], [4.5, 0], [4.5, 2.9]], hx: 2.3, hz: 4.5, top: 2.9, min: 110 },
  dosdane: { name: 'Dos d\'âne', big: true, mass: 250, W: 7, prof: [[-1.2, 0], [-0.5, 0.3], [0.5, 0.3], [1.2, 0]], hx: 3.5, hz: 1.2, top: 0.3, min: 130 },
  vrille: {
    name: 'Tremplin vrille', big: true, mass: 380, hx: 2.2, hz: 3.25, top: 2.4, min: 80,
    pts: [[-2.2, 0, -3.25], [2.2, 0, -3.25], [-2.2, 0, 3.25], [2.2, 0, 3.25], [2.2, 2.4, 3.25], [-2.2, 0.15, 3.25]],
  },
  bloc: { name: 'Bloc de béton', big: true, mass: 900, W: 2.4, prof: [[-1.2, 0], [1.2, 0], [1.2, 1.2], [-1.2, 1.2]], hx: 1.2, hz: 1.2, top: 1.2 },
  pyro: { name: 'Feu d\'artifice', mass: 6, box: [0.25, 0.35, 0.25], hx: 0.25, hz: 0.25, top: 0.7 },
  clap: { name: 'Clap', mass: 2, box: [0.3, 0.05, 0.25], hx: 0.3, hz: 0.25, top: 0.1 },
  carton: { name: 'Carton', mass: 8, box: [0.4, 0.4, 0.4], hx: 0.4, hz: 0.4, top: 0.8 },
  baril: { name: 'Baril explosif', mass: 30, box: [0.3, 0.45, 0.3], hx: 0.3, hz: 0.3, top: 0.9 },
  trepied: { name: 'Caméra sur pied', mass: 15, box: [0.35, 0.85, 0.35], hx: 0.35, hz: 0.35, top: 1.7 },
  huile: { name: 'Tache d\'huile', flat: true, r: 2.2, surface: 0.12, spin: 2.2 },
  glace: { name: 'Plaque de glace', flat: true, fx: 2.2, fz: 3, surface: 0.22 },
  nitro: { name: 'Plaque nitro', flat: true, fx: 1.4, fz: 1.6, boost: 9 },
};
export const isBig = (t) => !!PROPS[t]?.big;

// sommets du gros accessoire (repère local, le bas à y = 0)
export function propPoints(type) {
  const P = PROPS[type];
  return P.pts || extrude(P.prof, P.W);
}
// enveloppe convexe : sommets et faces (sens inverse des aiguilles vu de dehors), pour cannon-es
export function hullData(type) {
  const pts = propPoints(type).map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const hull = new ConvexHull().setFromPoints(pts);
  const verts = [], faces = [], key = (v) => `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`, idx = new Map();
  const id = (v) => { const k = key(v); if (!idx.has(k)) { idx.set(k, verts.length); verts.push([v.x, v.y, v.z]); } return idx.get(k); };
  for (const f of hull.faces) {
    const loop = []; let e = f.edge;
    do { loop.push(id(e.head().point)); e = e.next; } while (e !== f.edge);
    faces.push(loop);
  }
  return { verts, faces };
}
// hauteur du dessus d'un gros accessoire au point local (x, z) (pour marcher dessus)
export function topAt(type, lx, lz) {
  const P = PROPS[type];
  if (Math.abs(lx) > P.hx || Math.abs(lz) > P.hz) return -1;
  if (type === 'vrille') { const k = (lz + P.hz) / (2 * P.hz), side = (lx + P.hx) / (2 * P.hx); return k * (0.15 + (2.4 - 0.15) * side); }
  const pr = P.prof;
  for (let i = 0; i < pr.length - 1; i++) {
    const [z0, y0] = pr[i], [z1, y1] = pr[i + 1];
    if (z1 !== z0 && lz >= Math.min(z0, z1) && lz <= Math.max(z0, z1) && (y0 > 0 || y1 > 0)) return y0 + (y1 - y0) * ((lz - z0) / (z1 - z0));
  }
  return P.top;
}

// ---------- affichage ----------
const mat = (o) => new THREE.MeshStandardMaterial(o);
let M = null;
function mats() {
  if (M) return M;
  M = {
    wood: mat({ map: T.planksTex(), roughness: 0.85 }),
    hazard: mat({ map: T.hazardTex(2, 0.5), roughness: 0.6 }),
    metal: mat({ color: 0x8a9099, metalness: 0.6, roughness: 0.4 }),
    dark: mat({ color: 0x1b1d22, metalness: 0.4, roughness: 0.5 }),
    asphalt: mat({ color: 0x2a2a2e, roughness: 0.9 }),
    yellow: mat({ color: 0xffc61a, roughness: 0.5 }),
    carton: mat({ map: T.cartonTex(), roughness: 0.95 }),
    barrel: mat({ map: T.barrelTex(), roughness: 0.4, metalness: 0.3 }),
    oil: new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.92, polygonOffset: true, polygonOffsetFactor: -2 }),
    ice: new THREE.MeshStandardMaterial({ color: 0xa8e4ff, roughness: 0.02, metalness: 0.15, transparent: true, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -2 }),
    nitro: new THREE.MeshStandardMaterial({ map: T.nitroTex(), emissive: 0x30a0ff, emissiveMap: T.nitroTex(), emissiveIntensity: 1.2, polygonOffset: true, polygonOffsetFactor: -2 }),
  };
  return M;
}

export function makePropMesh(type) {
  const P = PROPS[type], m = mats();
  const g = new THREE.Group();
  if (type === 'bloc') {
    // bloc de béton à emboîter : cube gris avec des plots dessus (on empile les structures dessus avec la grue)
    const conc = mat({ color: 0x9a9890, roughness: 0.95 });
    g.add(new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, 2.4).translate(0, 0.6, 0), conc));
    for (const x of [-0.6, 0.6]) for (const z of [-0.6, 0.6]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.1, 14), conc); st.position.set(x, 1.25, z); g.add(st); }
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.18, 2.42), m.hazard); band.position.y = 0.12; g.add(band);
  } else if (P.prof) {
    // tremplin : planches sur le dessus, bandes de danger sur les côtés
    const shape = new THREE.Shape(P.prof.map(([z, y]) => new THREE.Vector2(z, y)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: P.W, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(P.W / 2, 0, 0);
    const mesh = new THREE.Mesh(geo, [m.hazard, m.wood]);
    g.add(mesh);
    if (type !== 'dosdane') {
      // poutres de support
      const L = P.hz * 2;
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, P.top, 0.12), m.dark); post.position.set(sx * (P.hx - 0.1), P.top / 2, P.hz - 0.08); g.add(post);
      }
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.55), new THREE.MeshBasicMaterial({ map: T.textTex([`MIN ${P.min}`, 'km/h'], { w: 256, h: 110, bg: '#fff', fg: '#c00', border: '#c00' }) }));
      sign.position.set(P.hx + 0.02, Math.min(0.6, P.top * 0.35), -L * 0.2); sign.rotation.y = Math.PI / 2; g.add(sign);
      const s2 = sign.clone(); s2.position.x = -P.hx - 0.02; s2.rotation.y = -Math.PI / 2; g.add(s2);
    } else {
      // dos d'âne : jaune et noir
      mesh.material = [m.hazard, m.yellow];
    }
  } else if (P.pts) {
    const geo = new ConvexGeometry(propPoints(type).map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const mesh = new THREE.Mesh(geo, mat({ color: 0xc8892e, roughness: 0.8, flatShading: true })); g.add(mesh);
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x3a2410 })); g.add(edge);
    // flèche peinte qui montre le côté qui monte
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 6.4), m.hazard); stripe.position.set(1.6, 0.95, 0); stripe.rotation.x = -0.3; g.add(stripe);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.55), new THREE.MeshBasicMaterial({ map: T.textTex([`MIN ${P.min}`, 'km/h'], { w: 256, h: 110, bg: '#fff', fg: '#c00', border: '#c00' }) }));
    sign.position.set(-2.22, 0.5, -1); sign.rotation.y = -Math.PI / 2; g.add(sign);
  } else if (type === 'pyro') {
    // batterie de feux d'artifice : un tube rouge à bandes, une mèche
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.7, 14), mat({ color: 0xc81e1e, roughness: 0.6 })); g.add(tube);
    for (const y of [-0.2, 0.15]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.07, 14), mat({ color: 0xffd21a })); r.position.y = y; g.add(r); }
    const top = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.25, 14), mat({ color: 0x2a5cff })); top.position.y = 0.47; g.add(top);
  } else if (type === 'clap') {
    // clap de cinéma : ardoise noire, barre rayée noir et blanc
    const slate = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.06, 0.45), mat({ color: 0x151515, roughness: 0.7 })); g.add(slate);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.1), mat({ map: T.hazardTex(6, 1), color: 0xffffff })); bar.position.set(0, 0.07, -0.2); bar.rotation.x = -0.35; g.add(bar);
    const txt = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.3), new THREE.MeshBasicMaterial({ map: T.textTex(['SCÈNE 1', 'PRISE 1'], { w: 256, h: 150, bg: '#151515', fg: '#fff', border: '#fff' }) }));
    txt.rotation.x = -Math.PI / 2; txt.position.set(0, 0.035, 0.04); g.add(txt);
  } else if (type === 'carton') {
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), m.carton));
  } else if (type === 'baril') {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 18), m.barrel); g.add(b);
    for (const y of [-0.3, 0.3]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.305, 0.02, 6, 20), m.dark); r.rotation.x = Math.PI / 2; r.position.y = y; g.add(r); }
  } else if (type === 'trepied') {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.7, 6), m.dark);
      leg.position.set(Math.sin(a) * 0.3, -0.05, Math.cos(a) * 0.3); leg.rotation.set(Math.cos(a) * 0.36, 0, -Math.sin(a) * 0.36); g.add(leg);
    }
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.28, 0.46), mat({ color: 0xe8e8e8, roughness: 0.4 })); body.position.y = 0.85; g.add(body);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.28, 16), m.dark); lens.rotation.x = Math.PI / 2; lens.position.set(0, 0.85, 0.36); g.add(lens);
    const rec = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2020 })); rec.position.set(0.1, 1.01, 0.18); g.add(rec);
    g.userData.lensY = 0.85;
  } else if (type === 'huile') {
    // flaque irrégulière
    const sh = new THREE.Shape(); const n = 18;
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, r = P.r * (0.75 + 0.25 * Math.sin(i * 2.7) * Math.cos(i * 1.3)); const x = Math.cos(a) * r, y = Math.sin(a) * r; i ? sh.lineTo(x, y) : sh.moveTo(x, y); }
    const d = new THREE.Mesh(new THREE.ShapeGeometry(sh), m.oil); d.rotation.x = -Math.PI / 2; d.position.y = 0.012; g.add(d);
    const bid = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.42, 12), mat({ color: 0x1a4d9e, roughness: 0.5 })); bid.position.set(P.r * 0.8, 0.21, 0.2); bid.rotation.z = 1.4; g.add(bid);
  } else if (type === 'glace') {
    const d = new THREE.Mesh(new THREE.BoxGeometry(P.fx * 2, 0.03, P.fz * 2), m.ice); d.position.y = 0.015; g.add(d);
  } else if (type === 'nitro') {
    const d = new THREE.Mesh(new THREE.BoxGeometry(P.fx * 2, 0.04, P.fz * 2), m.nitro); d.position.y = 0.02; g.add(d);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = !P.flat; o.receiveShadow = true; } });
  return g;
}
