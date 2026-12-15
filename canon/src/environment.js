import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WORLD, ROADS, heightAt, distToRoad, isForest, mulberry32, fbm, plateauHeight } from './world.js';

// Shader de vent partagé (les arbres se balancent doucement)
export const windUniforms = { uTime: { value: 0 }, uGust: { value: new THREE.Vector4(0, 0, 0, -10) } }; // x,z source · y force · w temps

function colorize(geo, color) {
  const c = new THREE.Color(color);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function prep(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  return colorize(g, color);
}

// ---------------------------------------------------------------------------
// Sol
export function createTerrain() {
  const S = WORLD.size, N = 220;
  const geo = new THREE.PlaneGeometry(S, S, N, N);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color('#2f4a3a'), cMoss = new THREE.Color('#3d5a35');
  const cRock = new THREE.Color('#6b5a52'), cDirt = new THREE.Color('#7a5236');
  const cHill = new THREE.Color('#566b45'), cSnow = new THREE.Color('#8b97b4');
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    const n = fbm(x * 0.05, z * 0.05, 2);
    tmp.copy(cGrass).lerp(cMoss, n);
    if (h > 25) tmp.lerp(cHill, Math.min(1, (h - 25) / 20));
    if (h > 60 && z < 0) tmp.lerp(cRock, Math.min(1, (h - 60) / 25));
    if (h > 110) tmp.lerp(cSnow, Math.min(1, (h - 110) / 30));
    const dr = distToRoad(x, z);
    if (dr < 5) tmp.lerp(cDirt, 1 - Math.max(0, (dr - 2.5) / 2.5));
    col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

// ---------------------------------------------------------------------------
// Forêt (des milliers d'arbres en « instancing » : un seul appel de dessin par modèle)
function pineGeometry() {
  const parts = [];
  const trunk = new THREE.CylinderGeometry(0.35, 0.6, 10, 6); trunk.translate(0, 5, 0);
  parts.push(prep(trunk, '#4a3226'));
  const tiers = [[4.4, 6, 10.5], [3.6, 5.5, 13.5], [2.6, 5, 16.5], [1.5, 4, 19.2]];
  const shades = ['#1f3b36', '#24453c', '#2a5042', '#335a48'];
  tiers.forEach(([r, h, y], i) => {
    const cone = new THREE.ConeGeometry(r, h, 7); cone.translate(0, y, 0);
    parts.push(prep(cone, shades[i]));
  });
  return mergeGeometries(parts);
}

function roundTreeGeometry() {
  const parts = [];
  const trunk = new THREE.CylinderGeometry(0.4, 0.65, 12, 6); trunk.translate(0, 6, 0);
  parts.push(prep(trunk, '#4f3628'));
  const blobs = [[0, 13.5, 0, 4.4], [2.4, 12, 1, 3.2], [-2.2, 12.4, -1.2, 3.3], [0.6, 16.2, -0.4, 3]];
  const shades = ['#2c4a3d', '#355444', '#2a4639', '#3d5f49'];
  blobs.forEach(([x, y, z, r], i) => {
    const b = new THREE.IcosahedronGeometry(r, 0); b.translate(x, y, z);
    parts.push(prep(b, shades[i]));
  });
  return mergeGeometries(parts);
}

function windMaterial() {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = windUniforms.uTime; sh.uniforms.uGust = windUniforms.uGust;
    sh.vertexShader = 'uniform float uTime; uniform vec4 uGust;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       #ifdef USE_INSTANCING
         float ph = instanceMatrix[3].x * 0.07 + instanceMatrix[3].z * 0.05;
         float sway = max( transformed.y - 6.0, 0.0 ) * 0.016;
         transformed.x += sin( uTime * 0.9 + ph ) * sway;
         transformed.z += cos( uTime * 0.7 + ph * 1.3 ) * sway * 0.6;
         // souffle du canon : une vague qui couche les arbres en s'éloignant
         vec2 gd = instanceMatrix[3].xz - uGust.xz; float gr = length( gd );
         float front = ( uTime - uGust.w ) * 340.0;
         float g = exp( -pow( ( gr - front ) / 40.0, 2.0 ) ) * uGust.y * 40.0 / ( 40.0 + gr * 0.15 );
         vec2 gdir = gd / max( gr, 1.0 );
         transformed.x += gdir.x * g * sway * 3.0 * ( 1.0 / max( 0.5, length( instanceMatrix[0].xyz ) ) );
         transformed.z += gdir.y * g * sway * 3.0 * ( 1.0 / max( 0.5, length( instanceMatrix[0].xyz ) ) );
       #endif`,
    );
  };
  return mat;
}

export function createForest() {
  const rng = mulberry32(1337);
  const spots = [];
  const step = 8.5;
  for (let x = -470; x <= 470; x += step) {
    for (let z = WORLD.forest.zMin; z <= WORLD.forest.zMax + 60; z += step) {
      const px = x + (rng() - 0.5) * step * 0.9;
      const pz = z + (rng() - 0.5) * step * 0.9;
      if (!isForest(px, pz)) { rng(); continue; }
      // forêt un peu moins dense à la lisière près de la colline
      if (pz > WORLD.forest.zMax && rng() < 0.6) continue;
      spots.push([px, pz, rng()]);
    }
  }
  // quelques arbres épars sur les flancs de la colline
  for (let i = 0; i < 160; i++) {
    const a = rng() * Math.PI * 2, r = WORLD.hill.radius * (0.55 + rng() * 0.45);
    const px = WORLD.hill.x + Math.cos(a) * r, pz = WORLD.hill.z + Math.sin(a) * r / 1.15;
    if (distToRoad(px, pz) < 8 || Math.hypot(px - WORLD.cannon.x, pz - WORLD.cannon.z) < 50) continue;
    if (Math.hypot(px - WORLD.village.x, pz - WORLD.village.z) < WORLD.village.radius + 10) continue;
    spots.push([px, pz, rng()]);
  }

  const pines = spots.filter((s) => s[2] < 0.72);
  const rounds = spots.filter((s) => s[2] >= 0.72);
  const mat = windMaterial();
  const group = new THREE.Group();
  const trunks = []; // pour les collisions : [x, z, rayon]
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const sc = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();

  for (const [list, geo] of [[pines, pineGeometry()], [rounds, roundTreeGeometry()]]) {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach(([x, z, r], i) => {
      const s = 0.9 + ((r * 977) % 1) * 0.7;
      e.set(0, ((r * 7919) % 1) * Math.PI * 2, 0);
      q.setFromEuler(e);
      sc.set(s, s * (0.9 + ((r * 31) % 1) * 0.35), s);
      p.set(x, heightAt(x, z) - 0.3, z);
      m4.compose(p, q, sc);
      im.setMatrixAt(i, m4);
      c.setHSL(0.36 + ((r * 13) % 1) * 0.12, 0.25, 0.42 + ((r * 53) % 1) * 0.25);
      im.setColorAt(i, c.multiplyScalar(2.2));
      trunks.push([x, z, 0.7 * s, im, i]);
    });
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
  }
  return { group, trunks };
}

// Grille spatiale pour trouver vite les troncs proches
export class TrunkGrid {
  constructor(trunks, cell = 10) {
    this.cell = cell; this.map = new Map();
    for (const t of trunks) {
      const k = this.key(t[0], t[1]);
      if (!this.map.has(k)) this.map.set(k, []);
      this.map.get(k).push(t);
    }
  }
  key(x, z) { return Math.floor(x / this.cell) + ',' + Math.floor(z / this.cell); }
  near(x, z) {
    const out = [];
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const l = this.map.get((cx + i) + ',' + (cz + j));
      if (l) out.push(...l);
    }
    return out;
  }
}

// ---------------------------------------------------------------------------
// Village, lanternes, feu de camp
function house(rng) {
  const g = new THREE.Group();
  const w = 6 + rng() * 3, d = 5 + rng() * 3, h = 3.5 + rng() * 1.5;
  const wallCols = ['#8a6a4e', '#9b7b58', '#7d6150', '#a08262'];
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
    new THREE.MeshLambertMaterial({ color: wallCols[Math.floor(rng() * 4)], flatShading: true }));
  body.position.y = h / 2; g.add(body);
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-w / 2 - 0.5, 0); roofShape.lineTo(0, 2.6); roofShape.lineTo(w / 2 + 0.5, 0);
  const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(roofShape, { depth: d + 1, bevelEnabled: false }),
    new THREE.MeshLambertMaterial({ color: rng() < 0.5 ? '#9c4a35' : '#5a4a6e', flatShading: true }));
  roof.position.set(0, h, -d / 2 - 0.5); g.add(roof);
  const winMat = new THREE.MeshBasicMaterial({ color: '#ffb35c' });
  for (const sx of [-w / 4, w / 4]) {
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.1), winMat);
    win.position.set(sx, h * 0.55, d / 2 + 0.02); g.add(win);
  }
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2, 0.8), new THREE.MeshLambertMaterial({ color: '#5b5450' }));
  chimney.position.set(w * 0.25, h + 1.8, 0); g.add(chimney);
  return g;
}

export function createVillage() {
  const rng = mulberry32(42);
  const g = new THREE.Group();
  const V = WORLD.village;
  const houses = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rng() * 0.3, r = 14 + rng() * 26;
    const x = V.x + Math.cos(a) * r, z = V.z + Math.sin(a) * r;
    if (distToRoad(x, z) < 8) continue;
    const hs = house(rng);
    hs.position.set(x, heightAt(x, z), z);
    hs.rotation.y = -a + Math.PI / 2;
    g.add(hs); houses.push(hs);
  }
  // puits / place centrale avec une lumière chaude
  const light = new THREE.PointLight('#ffae5c', 900, 90, 1.6);
  light.position.set(V.x, heightAt(V.x, V.z) + 8, V.z);
  g.add(light);
  return { group: g, houses, light };
}

export function createLanterns() {
  const g = new THREE.Group();
  const postMat = new THREE.MeshLambertMaterial({ color: '#3b2c22' });
  const glowMat = new THREE.MeshBasicMaterial({ color: '#ffc070' });
  const postGeo = new THREE.CylinderGeometry(0.12, 0.15, 3, 5);
  const glowGeo = new THREE.SphereGeometry(0.35, 8, 6);
  const lights = [];
  // lanternes le long des routes, tous les ~35 m
  ROADS.forEach((road, ri) => {
    let acc = 0;
    for (let i = 0; i < road.length - 1; i++) {
      const [ax, az] = road[i], [bx, bz] = road[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      for (let t = 0; t < len; t += 1) {
        acc += 1;
        if (acc % 38 !== 0) continue;
        const k = t / len;
        const nx = -(bz - az) / len, nz = (bx - ax) / len;
        const x = ax + (bx - ax) * k + nx * 4.5, z = az + (bz - az) * k + nz * 4.5;
        const y = heightAt(x, z);
        const post = new THREE.Mesh(postGeo, postMat); post.position.set(x, y + 1.5, z); g.add(post);
        const glow = new THREE.Mesh(glowGeo, glowMat); glow.position.set(x, y + 3.1, z); g.add(glow);
        lights.push(new THREE.Vector3(x, y + 3.1, z));
      }
    }
  });
  return { group: g, positions: lights };
}

export function createCampfire() {
  const g = new THREE.Group();
  const x = WORLD.cannon.x - 14, z = WORLD.cannon.z + 12;
  const y = plateauHeight();
  g.position.set(x, y, z);
  const stoneMat = new THREE.MeshLambertMaterial({ color: '#6d6662', flatShading: true });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.35, 0), stoneMat);
    s.position.set(Math.cos(a) * 1.1, 0.2, Math.sin(a) * 1.1); g.add(s);
  }
  const logMat = new THREE.MeshLambertMaterial({ color: '#5a3a26', flatShading: true });
  for (let i = 0; i < 4; i++) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.6, 5), logMat);
    l.rotation.z = Math.PI / 2.6; l.rotation.y = (i / 4) * Math.PI * 2; l.position.y = 0.4; g.add(l);
  }
  const flames = [];
  const fMat = new THREE.MeshBasicMaterial({ color: '#ff9a3c', transparent: true, opacity: 0.9 });
  for (let i = 0; i < 5; i++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.3, 5), fMat.clone());
    f.position.set((Math.random() - 0.5) * 0.5, 0.8, (Math.random() - 0.5) * 0.5);
    g.add(f); flames.push(f);
  }
  const light = new THREE.PointLight('#ff8a3a', 260, 45, 1.7);
  light.position.y = 1.6; g.add(light);
  // bûches pour s'asseoir
  for (const a of [0.6, 2.4, 4.2]) {
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 2, 6), logMat);
    seat.rotation.z = Math.PI / 2; seat.rotation.y = a;
    seat.position.set(Math.cos(a) * 3, 0.3, Math.sin(a) * 3); g.add(seat);
  }
  return {
    group: g,
    update(t) {
      flames.forEach((f, i) => {
        const k = 0.75 + 0.35 * Math.sin(t * 9 + i * 2.1) * Math.sin(t * 5.3 + i);
        f.scale.set(1, k, 1);
        f.material.color.setHSL(0.07 + 0.03 * Math.sin(t * 7 + i), 1, 0.55);
      });
      light.intensity = 230 + 50 * Math.sin(t * 13) * Math.sin(t * 7.7);
    },
  };
}
