import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

// Zone jouable (en mètres). Le joueur et les engins ne peuvent pas sortir de cette zone.
export const WORLD_SIZE = 200;
export const WORLD_HALF = WORLD_SIZE / 2 - 2;

// Le sol affiché est plus grand que la zone jouable, pour que la forêt continue à l'horizon.
const GROUND_SIZE = 420;

// Rayon de la clairière (le chantier est au milieu, la forêt commence après).
const SITE_RADIUS = 34;
const FOREST_START = 46;

// Générateur aléatoire "à graine" : le monde est toujours le même à chaque partie
// (pratique pour le multijoueur plus tard, tout le monde aura la même carte).
function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Hauteur du sol à une position (x, z). Collines douces dans la forêt, clairière plate.
export function getGroundHeight(x, z) {
  const hills =
    Math.sin(x * 0.05) * Math.cos(z * 0.04) * 2.5 +
    Math.sin(x * 0.013 + 1.7) * Math.sin(z * 0.017 + 0.3) * 4 +
    Math.sin((x + z) * 0.11) * 0.3;
  const d = Math.sqrt(x * x + z * z);
  const flat = THREE.MathUtils.smoothstep(d, SITE_RADIUS + 4, 70);
  return hills * flat;
}

// --- Réglages du coucher de soleil (tu peux jouer avec !) ---
export const SUNSET = {
  skyElevation: 3.5, // hauteur du soleil dans le ciel (degrés) : plus bas = plus orange
  lightElevation: 11, // hauteur de la lumière qui fait les ombres (un peu plus haut pour ne pas tout noyer dans l'ombre)
  azimuth: -35, // direction du soleil (degrés)
  sunColor: 0xff9a50,
  sunIntensity: 3.2,
  exposure: 0.5,
};

function sunDirection(elevationDeg) {
  const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
  const theta = THREE.MathUtils.degToRad(SUNSET.azimuth);
  // le soleil se trouve vers -Z (devant le joueur au départ), un peu à gauche
  return new THREE.Vector3().setFromSphericalCoords(1, phi, theta + Math.PI);
}

/**
 * Construit le monde : ciel de fin de journée, terrain, forêt et chantier.
 * Retourne :
 *  - colliders : boîtes contre lesquelles le joueur et les engins butent
 *  - liftables : objets que la grue peut soulever
 *  - update(focus) : à appeler à chaque image (fait suivre l'ombre du soleil)
 */
export function createWorld(scene, renderer, assets) {
  const colliders = [];
  const liftables = [];
  const rand = mulberry32(12345);
  const lib = assets.models.construction.scene;
  lib.updateMatrixWorld(true);

  // ---------------------------------------------------------------- Ciel
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = SUNSET.exposure;

  const sky = new Sky();
  sky.scale.setScalar(1000);
  const u = sky.material.uniforms;
  u.turbidity.value = 9;
  u.rayleigh.value = 2.6;
  u.mieCoefficient.value = 0.006;
  u.mieDirectionalG.value = 0.86;
  u.cloudCoverage.value = 0.35;
  u.cloudDensity.value = 0.5;
  const skySunDir = sunDirection(SUNSET.skyElevation);
  u.sunPosition.value.copy(skySunDir);
  scene.add(sky);

  // Éclairage d'ambiance calculé à partir du ciel (reflets chauds sur les engins)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new Sky();
  envSky.scale.setScalar(1000);
  envSky.material.uniforms = THREE.UniformsUtils.clone(u);
  envSky.material.uniforms.showSunDisc.value = 0;
  envScene.add(envSky);
  scene.environment = pmrem.fromScene(envScene).texture;
  scene.environmentIntensity = 0.6;

  // Brume chaude au loin
  scene.fog = new THREE.Fog(0xc98a62, 70, 240);

  scene.add(new THREE.HemisphereLight(0xffb784, 0x3a2c22, 0.6));

  const sun = new THREE.DirectionalLight(SUNSET.sunColor, SUNSET.sunIntensity);
  const lightDir = sunDirection(SUNSET.lightElevation);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const s = 70;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 400 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

  // ---------------------------------------------------------------- Terrain
  const segments = 200;
  const geo = new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = [];
  const dirt = new THREE.Color(0x6b5a48);
  const grass = new THREE.Color(0x58802f);
  const forest = new THREE.Color(0x3d4a24);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, getGroundHeight(x, z));
    // terre au centre (chantier), herbe autour, sous-bois plus sombre dans la forêt
    const d = Math.sqrt(x * x + z * z) + (rand() - 0.5) * 5;
    tmp.copy(dirt).lerp(grass, THREE.MathUtils.smoothstep(d, SITE_RADIUS - 6, SITE_RADIUS + 6));
    tmp.lerp(forest, THREE.MathUtils.smoothstep(d, FOREST_START, FOREST_START + 25));
    const n = (rand() - 0.5) * 0.05;
    colors.push(tmp.r + n, tmp.g + n, tmp.b + n);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true })
  );
  ground.receiveShadow = true;
  scene.add(ground);

  // ---------------------------------------------------------------- Outils de placement
  function template(name) {
    const t = lib.getObjectByName(name);
    if (!t) console.warn(`Objet absent du pack : ${name}`);
    return t;
  }

  // Pose une copie d'un objet du pack "Construction" sur le sol.
  function place(name, x, z, { rotY = 0, scale = 1, y = 0, collide = true, shrink = 0 } = {}) {
    const t = template(name);
    if (!t) return null;
    const obj = t.clone();
    obj.position.set(x, getGroundHeight(x, z) + y, z);
    obj.rotation.set(0, rotY, 0);
    obj.scale.setScalar(scale);
    obj.traverse((m) => {
      if (m.isMesh) m.castShadow = m.receiveShadow = true;
    });
    scene.add(obj);
    obj.updateMatrixWorld(true);
    if (collide) {
      const box = new THREE.Box3().setFromObject(obj);
      if (shrink) box.expandByVector(new THREE.Vector3(-shrink, 0, -shrink));
      colliders.push(box);
      obj.userData.collider = box;
    }
    return obj;
  }

  // Beaucoup de copies du même objet (arbres, buissons, rochers) en une seule fois :
  // c'est beaucoup plus rapide à dessiner (InstancedMesh).
  function scatter(name, matrices) {
    const t = template(name);
    if (!t || !matrices.length) return;
    const inv = t.matrixWorld.clone().invert();
    t.traverse((m) => {
      if (!m.isMesh) return;
      const local = inv.clone().multiply(m.matrixWorld);
      const inst = new THREE.InstancedMesh(m.geometry, m.material, matrices.length);
      const mat = new THREE.Matrix4();
      matrices.forEach((mm, i) => inst.setMatrixAt(i, mat.multiplyMatrices(mm, local)));
      inst.castShadow = inst.receiveShadow = true;
      inst.computeBoundingSphere();
      scene.add(inst);
    });
  }

  const _q = new THREE.Quaternion();
  const _up = new THREE.Vector3(0, 1, 0);
  function matrixAt(x, z, scale, rotY, sink = 0.1) {
    return new THREE.Matrix4().compose(
      new THREE.Vector3(x, getGroundHeight(x, z) - sink, z),
      _q.setFromAxisAngle(_up, rotY),
      new THREE.Vector3(scale, scale, scale)
    );
  }

  // Point au hasard dans un anneau autour du centre
  function ringPoint(rMin, rMax) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rMin * rMin + rand() * (rMax * rMax - rMin * rMin));
    return [Math.cos(a) * r, Math.sin(a) * r];
  }

  // ---------------------------------------------------------------- Forêt
  const treeNames = ['tree_001', 'tree_002', 'tree_003', 'tree_004', 'tree_005', 'tree_006', 'tree_007', 'tree_008'];
  const trees = Object.fromEntries(treeNames.map((n) => [n, []]));
  const addTrees = (count, rMin, rMax, solid) => {
    for (let i = 0; i < count; i++) {
      const [x, z] = ringPoint(rMin, rMax);
      // les grands arbres (005 à 008) sont plus fréquents pour une vraie forêt
      const name = treeNames[rand() < 0.7 ? 4 + Math.floor(rand() * 4) : Math.floor(rand() * 4)];
      const scale = 1.1 + rand() * 0.8;
      trees[name].push(matrixAt(x, z, scale, rand() * Math.PI * 2));
      if (solid) {
        const y = getGroundHeight(x, z);
        const r = 0.35 * scale;
        colliders.push(new THREE.Box3(new THREE.Vector3(x - r, y - 1, z - r), new THREE.Vector3(x + r, y + 8 * scale, z + r)));
      }
    }
  };
  addTrees(560, FOREST_START, WORLD_HALF + 4, true); // forêt où l'on peut aller
  addTrees(450, WORLD_HALF + 4, 190, false); // forêt lointaine (décor)
  addTrees(14, SITE_RADIUS + 3, FOREST_START, true); // quelques arbres isolés en bordure
  for (const [name, list] of Object.entries(trees)) scatter(name, list);

  const bushes = { bush_001: [], bush_002: [], bush_003: [], bush_004: [] };
  const bushNames = Object.keys(bushes);
  for (let i = 0; i < 260; i++) {
    const [x, z] = ringPoint(SITE_RADIUS + 2, 150);
    bushes[bushNames[Math.floor(rand() * 4)]].push(matrixAt(x, z, 0.8 + rand() * 0.7, rand() * 6.28, 0.05));
  }
  for (const [name, list] of Object.entries(bushes)) scatter(name, list);

  const rocks = { stone_003: [], stone_005: [] };
  for (let i = 0; i < 45; i++) {
    const [x, z] = ringPoint(FOREST_START - 6, WORLD_HALF);
    const name = rand() < 0.6 ? 'stone_003' : 'stone_005';
    const scale = 0.25 + rand() * 0.35;
    rocks[name].push(matrixAt(x, z, scale, rand() * 6.28, 0.3));
    const half = (name === 'stone_003' ? 2.0 : 3.6) * scale;
    const y = getGroundHeight(x, z);
    colliders.push(new THREE.Box3(new THREE.Vector3(x - half, y - 1, z - half), new THREE.Vector3(x + half, y + 2.6 * scale, z + half)));
  }
  for (const [name, list] of Object.entries(rocks)) scatter(name, list);

  // ---------------------------------------------------------------- Chantier
  // Clôture grillagée tout autour, avec une entrée côté sud (là où on apparaît)
  const fenceR = SITE_RADIUS;
  const fenceSegs = Math.round((2 * Math.PI * fenceR) / 4);
  for (let i = 0; i < fenceSegs; i++) {
    const a = ((i + 0.5) / fenceSegs) * Math.PI * 2;
    // pas de clôture à l'entrée (vers +Z, angle π/2)
    if (Math.abs(a - Math.PI / 2) < 0.2) continue;
    const x = Math.cos(a) * fenceR;
    const z = Math.sin(a) * fenceR;
    place('fence_net_001', x, z, { rotY: -a + Math.PI / 2 });
  }
  // L'entrée : barrières et cônes
  place('road_barrier_004', -5, fenceR - 1, { rotY: 0.2 });
  place('road_barrier_004', 5, fenceR - 1, { rotY: -0.2 });
  for (const x of [-3.2, -1.6, 1.6, 3.2]) place('road_cone_001', x, fenceR + 1.5, { collide: false });

  // Base vie : bungalows de chantier, toilettes, réservoir d'eau
  place('cabin_002', 22, -8, { rotY: -Math.PI / 2 - 0.5 });
  place('cabin_004', 25.5, 0, { rotY: -Math.PI / 2 - 0.25 });
  place('toilet_001', 21, 9, { rotY: -2 });
  place('toilet_002', 19.5, 10.5, { rotY: -2.2 });
  place('stand_wood_001', 16, -14, { rotY: 0.6 });
  place('table_001', 17, -4, { rotY: 0.3 });

  // Conteneurs de stockage
  place('container_002', -24, 6, { rotY: Math.PI / 2 + 0.3 });
  place('container_005', -22.5, 0, { rotY: Math.PI / 2 + 0.15 });
  place('container_003', -23.5, 3, { rotY: Math.PI / 2 + 0.22, y: 2.7 });

  // Tas de sable (on peut le contourner avec le bulldozer)
  place('sand_002', -14, -16, { rotY: 0.4, scale: 0.8, shrink: 1.5 });

  // Matériaux près de la grue : palettes que la grue peut soulever (Espace)
  const liftable = (name, x, z, rotY = 0) => {
    const o = place(name, x, z, { rotY });
    if (o) liftables.push(o);
  };
  liftable('pallet_brick_001', 5, -6, 0.2);
  liftable('pallet_brick_002', 7, -5, -0.3);
  liftable('pallet_cement_001', 6, -8.5, 0.5);
  liftable('pallet_cement_002', -6, -6, 0.1);
  liftable('pallet_brick_003', -4.5, -9, 0.7);
  liftable('box_031', 12, -10, 0.3);
  liftable('box_030', -13, -1, -0.4);
  place('steel_beam_001', 9, -14, { rotY: 0.2 });
  place('steel_beam_002', 9.3, -14.6, { rotY: 0.25, y: 0.3 });
  place('concrete_plate_001', -2, -15, { rotY: 0.1 });
  place('concrete_plate_001', -2, -15, { rotY: 0.15, y: 0.22 });
  place('pipe_concrete_001', -18, -3, { rotY: 1.2 });
  place('pipe_concrete_002', -16, -6, { rotY: 0.9 });

  // Échafaudage + bloc en construction
  place('scaffolding_001', 3, -24, { rotY: 0.1 });
  place('scaffolding_002', 8, -23, { rotY: 0.1 });

  // Fûts, générateur, outils
  const barrels = ['barrel_001', 'barrel_004', 'barrel_007', 'barrel_009', 'barrel_011'];
  barrels.forEach((b, i) => place(b, -15 + (i % 3) * 0.8, 15 + Math.floor(i / 3) * 0.8, { rotY: i }));
  const generator = place('generator_001', -12, 17, { rotY: 0.8 });
  place('tires_001', -17, 12);
  place('cart_001', 14, 14, { rotY: 2.3 });
  place('trash_001', 18, 14, { rotY: 2.4 });
  place('box_020', 15, -18, { rotY: 0.2 });
  place('box_024', 13.5, -19.5, { rotY: 0.5 });

  // Lampadaires allumés (c'est la fin de la journée)
  const lamps = [
    [10, 16],
    [-18, -10],
    [17, -18],
    [-8, 26],
  ];
  for (const [x, z] of lamps) {
    const lamp = place('lamp_post_001', x, z);
    if (!lamp) continue;
    const light = new THREE.PointLight(0xffb060, 25, 20, 1.6);
    light.position.set(x, getGroundHeight(x, z) + 4.6, z);
    scene.add(light);
  }

  // Le soleil (et son ombre) suit le joueur
  function update(focus) {
    sun.target.position.set(focus.x, 0, focus.z);
    sun.position.copy(sun.target.position).addScaledVector(lightDir, 200);
  }
  update(new THREE.Vector3());

  return { colliders, liftables, update, generator, sunDirection: skySunDir };
}
