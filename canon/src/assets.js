import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WORLD, heightAt, isForest, mulberry32, distToRoad } from './world.js';
import { windUniforms } from './environment.js';

// Textures (Poly Haven, libres CC0) et modèles 3D sous licence (Imersa).
// Les modèles sous licence ne sont PAS sur GitHub : s'ils manquent, le jeu
// garde ses arbres et rochers faits à la main.

export function loadTextures(renderer) {
  const L = new THREE.TextureLoader();
  const out = {};
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  for (const name of ['sol_foret', 'sol_aiguilles', 'feuilles_mortes', 'roche', 'beton', 'metal_rouille', 'tole', 'brique']) {
    const map = L.load(`textures/${name}_couleur.jpg`, undefined, undefined, () => {});
    const normal = L.load(`textures/${name}_relief.jpg`, undefined, undefined, () => {});
    for (const t of [map, normal]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; }
    map.colorSpace = THREE.SRGBColorSpace;
    out[name] = { map, normal };
  }
  return out;
}

// Sol : détails photo (aiguilles, terre, feuilles, roche selon la pente) par-dessus les couleurs
export function applyGroundTextures(mesh, tex) {
  const mat = mesh.material;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tSol = { value: tex.sol_foret.map };
    sh.uniforms.tAig = { value: tex.sol_aiguilles.map };
    sh.uniforms.tFeu = { value: tex.feuilles_mortes.map };
    sh.uniforms.tRoc = { value: tex.roche.map };
    sh.vertexShader = 'varying vec3 vWPos; varying vec3 vWN;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);`);
    sh.fragmentShader = 'uniform sampler2D tSol, tAig, tFeu, tRoc; varying vec3 vWPos; varying vec3 vWN;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec2 uv = vWPos.xz * 0.16;
        vec3 a = texture2D(tSol, uv).rgb, b = texture2D(tAig, uv * 0.9 + 0.37).rgb, c = texture2D(tFeu, uv * 0.7 + 0.71).rgb;
        float n1 = smoothstep(0.3, 0.7, sin(vWPos.x * 0.021 + sin(vWPos.z * 0.017) * 2.0) * 0.5 + 0.5);
        float n2 = smoothstep(0.55, 0.85, sin(vWPos.z * 0.031 + vWPos.x * 0.011) * 0.5 + 0.5);
        vec3 t = mix(mix(a, b, n1), c, n2 * 0.7);
        vec3 r = texture2D(tRoc, vWPos.xz * 0.07 + vWPos.y * 0.04).rgb;
        float slope = 1.0 - clamp(vWN.y, 0.0, 1.0);
        t = mix(t, r, smoothstep(0.22, 0.45, slope));
        float fade = smoothstep(260.0, 30.0, length(vWPos - cameraPosition));
        diffuseColor.rgb *= mix(vec3(1.0), t * 2.3, 0.8 * fade);
      }`);
  };
  mat.needsUpdate = true;
}

const glbCache = new Map();
const loader = new GLTFLoader();
export function loadGLB(name, cb) {
  if (!glbCache.has(name)) {
    glbCache.set(name, new Promise((res) => {
      fetch(`assets-licence/${name}`, { method: 'HEAD' }).then((r) => {
        if (!r.ok || !/gltf|octet|model/.test(r.headers.get('content-type') || 'model')) { res(null); return; }
        loader.load(`assets-licence/${name}`, (g) => res(g.scene), undefined, () => res(null));
      }).catch(() => res(null));
    }));
  }
  glbCache.get(name).then((scene) => { if (scene && cb) cb(scene.clone(true)); });
}

// fusionne un modèle en une géométrie (un groupe par matériau) pour l'instancier
function mergeModel(root, height) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const sc = height ? height / (box.max.y - box.min.y) : 1;
  const geos = [], mats = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    let g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    g.translate(0, -box.min.y, 0); g.scale(sc, sc, sc);
    const keep = {}; for (const k of ['position', 'normal', 'uv']) if (g.attributes[k]) keep[k] = g.attributes[k];
    const ng = new THREE.BufferGeometry(); for (const k in keep) ng.setAttribute(k, keep[k]); ng.setIndex(g.index);
    if (!ng.attributes.uv) ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
    if (!ng.attributes.normal) ng.computeVertexNormals();
    geos.push(ng.index ? ng.toNonIndexed() : ng);
    mats.push(o.material);
  });
  const merged = mergeGeometries(geos, true);
  return { geo: merged, mats };
}

function windify(mat, start = 3) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = windUniforms.uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float ph = instanceMatrix[3].x * 0.07 + instanceMatrix[3].z * 0.05;
        float sway = max(transformed.y - ${start.toFixed(1)}, 0.0) * 0.03;
        transformed.x += sin(uTime * 0.9 + ph) * sway; transformed.z += cos(uTime * 0.7 + ph * 1.3) * sway * 0.6;
      #endif`);
  };
  return mat;
}
function convertMat(m) {
  const alpha = /branch|leaf|grass|bush|needle|foliage/i.test(m.name || '') || m.transparent || m.alphaTest > 0;
  const out = new THREE.MeshLambertMaterial({ map: m.map || null, color: m.color ? m.color.clone() : new THREE.Color('#fff'), alphaTest: alpha ? 0.45 : 0, side: alpha ? THREE.DoubleSide : THREE.FrontSide });
  if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
  out.color.multiplyScalar(alpha ? 0.75 : 0.9);
  return out;
}

// sapins détaillés (vrai modèle) près du joueur, sapins simples au loin (dans la brume)
export function upgradeForest(forest, scene) {
  const ctl = { radius: 130, update() {} };
  loadGLB('VEG_Pine_B.glb', (root) => {
    const far = forest.group.children[0];
    if (!far?.isInstancedMesh) return;
    const { geo, mats } = mergeModel(root, 21);
    const MAX = 1800;
    const near = new THREE.InstancedMesh(geo, mats.map((m) => windify(convertMat(m), 4)), MAX);
    near.count = 0; near.frustumCulled = false; scene.add(near);
    // index des sapins : position + matrice d'origine
    const list = [];
    const m4 = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < far.count; i++) { far.getMatrixAt(i, m4); list.push({ i, x: m4.elements[12], z: m4.elements[14], m: m4.clone(), near: false }); }
    const trunkOf = new Map(); for (const t of forest.trunks) if (t[3] === far) trunkOf.set(t[4], t);
    let last = new THREE.Vector3(1e9, 0, 0);
    ctl.update = (pos) => {
      if (Math.hypot(pos.x - last.x, pos.z - last.z) < 8) return;
      last.copy(pos);
      const R2 = ctl.radius * ctl.radius; let n = 0;
      for (const e of list) {
        const t = trunkOf.get(e.i);
        const want = !(t && t[5]) && (e.x - pos.x) ** 2 + (e.z - pos.z) ** 2 < R2 && n < MAX;
        if (want) near.setMatrixAt(n++, e.m);
        if (want !== e.near) { e.near = want; far.setMatrixAt(e.i, want ? zero : e.m); far.instanceMatrix.needsUpdate = true; }
      }
      near.count = n; near.instanceMatrix.needsUpdate = true;
    };
  });
  scatterProps(scene);
  return ctl;
}

// rochers, souches, arbres morts, buissons secs dans la forêt (déterministe)
function scatterProps(scene) {
  const rng = mulberry32(4242);
  const spots = (n, minRoad = 6) => {
    const out = [];
    for (let k = 0; k < n * 6 && out.length < n; k++) {
      const x = -460 + rng() * 920, z = WORLD.forest.zMin + rng() * (WORLD.forest.zMax - WORLD.forest.zMin + 40);
      if (!isForest(x, z) || distToRoad(x, z) < minRoad) continue;
      out.push([x, z, rng(), rng()]);
    }
    return out;
  };
  const place = (name, n, height, fallback) => {
    const pts = spots(n);
    const build = (geo, mat) => {
      const im = new THREE.InstancedMesh(geo, mat, pts.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
      pts.forEach(([x, z, a, s], i) => {
        q.setFromEuler(new THREE.Euler(0, a * Math.PI * 2, 0));
        const k = 0.7 + s * 0.7;
        m4.compose(new THREE.Vector3(x, heightAt(x, z) - 0.1, z), q, new THREE.Vector3(k, k, k));
        im.setMatrixAt(i, m4);
      });
      im.computeBoundingSphere(); scene.add(im); return im;
    };
    let fb = build(fallback.geo, fallback.mat);
    loadGLB(name, (root) => {
      const { geo, mats } = mergeModel(root, height);
      fb.removeFromParent();
      fb = build(geo, mats.map((m) => convertMat(m)));
    });
  };
  const rockMat = new THREE.MeshLambertMaterial({ color: '#5d5a55', flatShading: true });
  const woodMat = new THREE.MeshLambertMaterial({ color: '#4a3526', flatShading: true });
  const rock = new THREE.DodecahedronGeometry(1.4, 0); rock.scale(1.3, 0.7, 1); rock.translate(0, 0.4, 0);
  const stump = new THREE.CylinderGeometry(0.5, 0.65, 0.9, 7); stump.translate(0, 0.45, 0);
  const dead = new THREE.CylinderGeometry(0.15, 0.4, 12, 5); dead.translate(0, 6, 0);
  const bush = new THREE.IcosahedronGeometry(1.1, 0); bush.translate(0, 0.6, 0);
  place('RCK_Boulder_M.glb', 160, 2.2, { geo: rock, mat: rockMat });
  place('VEG_Stump.glb', 160, 1.0, { geo: stump, mat: woodMat });
  place('VEG_DeadTree_B.glb', 90, 13, { geo: dead, mat: woodMat });
  place('VEG_Bush_Dry.glb', 200, 1.6, { geo: bush, mat: new THREE.MeshLambertMaterial({ color: '#4a4a2e', flatShading: true }) });
}

// herbes et fougères autour du joueur (elles « suivent » le joueur sans bouger dans le monde)
export function createUndergrowth(scene) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  for (let i = 0; i < 40; i++) {
    const x = 10 + Math.random() * 108, h = 50 + Math.random() * 70, lean = (Math.random() - 0.5) * 30;
    g.strokeStyle = `hsl(${80 + Math.random() * 40}, ${30 + Math.random() * 25}%, ${22 + Math.random() * 20}%)`; g.lineWidth = 2 + Math.random() * 2;
    g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x + lean * 0.3, 128 - h * 0.6, x + lean, 128 - h); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const planes = [];
  for (let k = 0; k < 3; k++) { const p = new THREE.PlaneGeometry(1.6, 1.1); p.translate(0, 0.55, 0); p.rotateY((k / 3) * Math.PI); planes.push(p); }
  const geo = mergeGeometries(planes);
  const mat = windify(new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, color: '#9aa070' }), 0.2);
  const MAX = 2600, L = 70;
  const im = new THREE.InstancedMesh(geo, mat, MAX); im.frustumCulled = false; scene.add(im);
  const rng = mulberry32(99); const base = [];
  for (let i = 0; i < MAX; i++) base.push([rng() * L, rng() * L, rng() * 6.28, 0.6 + rng() * 0.8]);
  let count = 1500, last = new THREE.Vector3(1e9, 0, 0);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  return {
    setQuality(qual) { count = qual === 'bas' ? 500 : qual === 'moyen' ? 1500 : 2600; last.set(1e9, 0, 0); },
    update(pos) {
      if (Math.hypot(pos.x - last.x, pos.z - last.z) < 2) return;
      last.copy(pos);
      let n = 0;
      for (let i = 0; i < count; i++) {
        const [ox, oz, a, k] = base[i];
        const x = pos.x - L / 2 + ((((ox - pos.x) % L) + L) % L);
        const z = pos.z - L / 2 + ((((oz - pos.z) % L) + L) % L);
        if (Math.hypot(x - WORLD.cannon.x, z - WORLD.cannon.z) < 30 || distToRoad(x, z) < 2.5) continue;
        q.setFromEuler(new THREE.Euler(0, a, 0)); s.setScalar(k);
        m4.compose(p.set(x, heightAt(x, z) - 0.05, z), q, s); im.setMatrixAt(n++, m4);
      }
      im.count = n; im.instanceMatrix.needsUpdate = true;
    },
  };
}
