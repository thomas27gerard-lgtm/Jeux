import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { makeSpot, makeStars, makeFireflies, glowMaterial } from './effects.js';

// Zone jouable (en mètres). Le joueur et les engins ne peuvent pas sortir de cette zone.
export const WORLD_SIZE = 200;
export const WORLD_HALF = WORLD_SIZE / 2 - 2;

// Le sol affiché est plus grand que la zone jouable, pour que la forêt continue à l'horizon.
const GROUND_SIZE = 420;

// L'arène est carrée : la clôture est à SITE_HALF mètres du centre, la forêt commence après.
export const SITE_HALF = 32;
const FOREST_START = 44;

// "Distance carrée" depuis le centre (le plus grand des deux écarts) : donne des formes carrées
const sq = (x, z) => Math.max(Math.abs(x), Math.abs(z));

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

// Hauteur du sol à une position (x, z). Collines douces dans la forêt, arène plate.
export function getGroundHeight(x, z) {
  const hills =
    Math.sin(x * 0.05) * Math.cos(z * 0.04) * 2.5 +
    Math.sin(x * 0.013 + 1.7) * Math.sin(z * 0.017 + 0.3) * 4 +
    Math.sin((x + z) * 0.11) * 0.3;
  const flat = THREE.MathUtils.smoothstep(sq(x, z), SITE_HALF + 6, 70);
  return hills * flat;
}

// --- Réglages de l'ambiance (tu peux jouer avec !) ---
export const NIGHT = {
  sunElevation: -0.8, // le soleil vient de se coucher (négatif = sous l'horizon)
  sunAzimuth: -35, // côté où il s'est couché : il reste une lueur orange là-bas
  moonColor: 0x9db4ff, // lumière de la lune, bleutée
  moonIntensity: 1.1,
  exposure: 0.7,
  fogColor: 0x1f2b45,
  fogDensity: 0.0095,
  neonColor: 0x29ffd8, // néons de l'arène (cyan fluo)
  lampColor: 0xffc27a, // lampadaires (orange chaud)
  floodColor: 0xe8f0ff, // projecteurs de chantier (blanc froid)
};

function dirFromAngles(elevationDeg, azimuthDeg) {
  const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
  const theta = THREE.MathUtils.degToRad(azimuthDeg) + Math.PI;
  return new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
}

/**
 * Construit le monde : ciel du début de nuit, terrain, forêt et chantier éclairé.
 * Retourne :
 *  - colliders : boîtes contre lesquelles le joueur et les engins butent
 *  - liftables : objets que la grue peut soulever
 *  - update(focus, time) : à appeler à chaque image
 */
export function createWorld(scene, renderer, assets) {
  const colliders = [];
  const liftables = [];
  const animated = []; // choses qui bougent toutes seules (lucioles, néons qui clignotent…)
  const rand = mulberry32(12345);
  const lib = assets.models.construction.scene;
  lib.updateMatrixWorld(true);

  // Les lampes du pack ont un matériau "emissive" : on le fait briller plus fort la nuit
  lib.traverse((o) => {
    if (o.isMesh) {
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (m.name === 'emissive') m.emissiveIntensity = 6;
      }
    }
  });

  // ---------------------------------------------------------------- Ciel
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = NIGHT.exposure;

  const sky = new Sky();
  sky.scale.setScalar(1000);
  const u = sky.material.uniforms;
  u.turbidity.value = 6;
  u.rayleigh.value = 3.2;
  u.mieCoefficient.value = 0.003;
  u.mieDirectionalG.value = 0.75;
  u.cloudCoverage.value = 0.3;
  u.cloudDensity.value = 0.35;
  u.showSunDisc.value = 0;
  u.sunPosition.value.copy(dirFromAngles(NIGHT.sunElevation, NIGHT.sunAzimuth));
  scene.add(sky);
  scene.add(makeStars());

  // Éclairage d'ambiance calculé à partir du ciel (reflets bleutés sur les engins)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new Sky();
  envSky.scale.setScalar(1000);
  envSky.material.uniforms = THREE.UniformsUtils.clone(u);
  envScene.add(envSky);
  scene.environment = pmrem.fromScene(envScene).texture;
  scene.environmentIntensity = 0.35;

  // Brume bleu nuit : les lumières "percent" dedans
  scene.fog = new THREE.FogExp2(NIGHT.fogColor, NIGHT.fogDensity);

  scene.add(new THREE.HemisphereLight(0x4a5f9a, 0x221a12, 1.1));

  // La lune : lumière froide qui fait les grandes ombres
  const moon = new THREE.DirectionalLight(NIGHT.moonColor, NIGHT.moonIntensity);
  const moonDir = dirFromAngles(38, 140);
  moon.castShadow = true;
  moon.shadow.mapSize.set(4096, 4096);
  const s = 60;
  Object.assign(moon.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 400 });
  moon.shadow.bias = -0.0004;
  moon.shadow.normalBias = 0.04;
  scene.add(moon, moon.target);
  // La lune elle-même, dans le ciel
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(9, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xdfe8ff).multiplyScalar(2.5), fog: false }));
  moonDisc.position.copy(moonDir).multiplyScalar(420);
  moonDisc.lookAt(0, 0, 0);
  scene.add(moonDisc);

  // ---------------------------------------------------------------- Terrain
  const segments = 220;
  const geo = new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = [];
  const dirt = new THREE.Color(0x6b5a48);
  const grass = new THREE.Color(0x4f7030);
  const forest = new THREE.Color(0x34401f);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, getGroundHeight(x, z));
    // terre dans l'arène, herbe autour, sous-bois plus sombre dans la forêt
    const d = sq(x, z) + (rand() - 0.5) * 4;
    tmp.copy(dirt).lerp(grass, THREE.MathUtils.smoothstep(d, SITE_HALF - 2, SITE_HALF + 5));
    tmp.lerp(forest, THREE.MathUtils.smoothstep(d, FOREST_START, FOREST_START + 25));
    const n = (rand() - 0.5) * 0.05;
    colors.push(tmp.r + n, tmp.g + n, tmp.b + n);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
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

  // Beaucoup de copies du même objet (arbres, buissons, rochers) dessinées d'un coup (InstancedMesh).
  // On les range par zones pour que la carte graphique ne dessine que ce qui est visible.
  function scatter(name, matrices) {
    const t = template(name);
    if (!t || !matrices.length) return;
    const inv = t.matrixWorld.clone().invert();
    const zones = new Map();
    const p = new THREE.Vector3();
    for (const m of matrices) {
      p.setFromMatrixPosition(m);
      const key = `${Math.floor(p.x / 60)},${Math.floor(p.z / 60)}`;
      if (!zones.has(key)) zones.set(key, []);
      zones.get(key).push(m);
    }
    t.traverse((m) => {
      if (!m.isMesh) return;
      const local = inv.clone().multiply(m.matrixWorld);
      for (const list of zones.values()) {
        const inst = new THREE.InstancedMesh(m.geometry, m.material, list.length);
        const mat = new THREE.Matrix4();
        list.forEach((mm, i) => inst.setMatrixAt(i, mat.multiplyMatrices(mm, local)));
        inst.castShadow = inst.receiveShadow = true;
        inst.computeBoundingSphere();
        scene.add(inst);
      }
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

  // Point au hasard entre deux "carrés" autour du centre (bords un peu irréguliers)
  function bandPoint(dMin, dMax, limit = 190) {
    for (;;) {
      const x = (rand() * 2 - 1) * limit;
      const z = (rand() * 2 - 1) * limit;
      const wobble = Math.sin(x * 0.15) * 2.5 + Math.cos(z * 0.13) * 2.5;
      const d = sq(x, z) + wobble;
      if (d >= dMin && d <= dMax) return [x, z];
    }
  }

  // ---------------------------------------------------------------- Forêt
  const treeNames = ['tree_001', 'tree_002', 'tree_003', 'tree_004', 'tree_005', 'tree_006', 'tree_007', 'tree_008'];
  const trees = Object.fromEntries(treeNames.map((n) => [n, []]));
  const addTrees = (count, dMin, dMax, solid) => {
    for (let i = 0; i < count; i++) {
      const [x, z] = bandPoint(dMin, dMax);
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
  addTrees(620, FOREST_START, WORLD_HALF + 4, true); // forêt où l'on peut aller
  addTrees(500, WORLD_HALF + 4, 190, false); // forêt lointaine (décor)
  addTrees(16, SITE_HALF + 5, FOREST_START, true); // quelques arbres isolés en bordure
  for (const [name, list] of Object.entries(trees)) scatter(name, list);

  const bushes = { bush_001: [], bush_002: [], bush_003: [], bush_004: [] };
  const bushNames = Object.keys(bushes);
  for (let i = 0; i < 280; i++) {
    const [x, z] = bandPoint(SITE_HALF + 3, 150);
    bushes[bushNames[Math.floor(rand() * 4)]].push(matrixAt(x, z, 0.8 + rand() * 0.7, rand() * 6.28, 0.05));
  }
  for (const [name, list] of Object.entries(bushes)) scatter(name, list);

  const rocks = { stone_003: [], stone_005: [] };
  for (let i = 0; i < 45; i++) {
    const [x, z] = bandPoint(FOREST_START - 6, WORLD_HALF, WORLD_HALF);
    const name = rand() < 0.6 ? 'stone_003' : 'stone_005';
    const scale = 0.25 + rand() * 0.35;
    rocks[name].push(matrixAt(x, z, scale, rand() * 6.28, 0.3));
    const half = (name === 'stone_003' ? 2.0 : 3.6) * scale;
    const y = getGroundHeight(x, z);
    colliders.push(new THREE.Box3(new THREE.Vector3(x - half, y - 1, z - half), new THREE.Vector3(x + half, y + 2.6 * scale, z + half)));
  }
  for (const [name, list] of Object.entries(rocks)) scatter(name, list);

  // Lucioles en bordure de forêt
  const fireflies = makeFireflies(260, () => bandPoint(SITE_HALF + 2, 70, 75), getGroundHeight);
  scene.add(fireflies);
  animated.push((t) => fireflies.userData.update(t));

  // ---------------------------------------------------------------- Arène carrée
  // Clôture grillagée sur les 4 côtés, avec une entrée au sud (là où on apparaît).
  // Tous les 8 m, un poteau avec un tube néon cyan.
  const neonMat = glowMaterial(NIGHT.neonColor, 5);
  const neonTube = new THREE.CylinderGeometry(0.05, 0.05, 2.2, 8);
  const H = SITE_HALF;
  const sides = [
    { dir: [1, 0], start: [-H, -H], rotY: 0 }, // nord
    { dir: [0, 1], start: [H, -H], rotY: Math.PI / 2 }, // est
    { dir: [-1, 0], start: [H, H], rotY: 0 }, // sud (entrée)
    { dir: [0, -1], start: [-H, H], rotY: Math.PI / 2 }, // ouest
  ];
  const neonLights = [];
  sides.forEach((side, si) => {
    for (let i = 0; i < 16; i++) {
      const x = side.start[0] + side.dir[0] * (i * 4 + 2);
      const z = side.start[1] + side.dir[1] * (i * 4 + 2);
      if (side.dir[0] !== 0 ? Math.abs(x) < 5 : Math.abs(z) < 5) continue; // les 4 portes (sud = entrée)
      place('fence_net_001', x, z, { rotY: side.rotY });
    }
    for (let i = 0; i <= 8; i++) {
      const x = side.start[0] + side.dir[0] * i * 8;
      const z = side.start[1] + side.dir[1] * i * 8;
      if (side.dir[0] !== 0 ? Math.abs(x) < 5 : Math.abs(z) < 5) continue;
      const tube = new THREE.Mesh(neonTube, neonMat);
      tube.position.set(x, getGroundHeight(x, z) + 1.3, z);
      scene.add(tube);
      // une vraie petite lumière tous les 16 m (ça éclaire le sol en cyan)
      if (i % 4 === 2) {
        const l = new THREE.PointLight(NIGHT.neonColor, 6, 9, 1.8);
        l.position.set(x, getGroundHeight(x, z) + 1.6, z);
        scene.add(l);
        neonLights.push(l);
      }
    }
  });
  // Entrée : barrières et cônes, avec deux néons orange qui clignotent
  place('road_barrier_004', -6, H + 1, { rotY: 0.2 });
  place('road_barrier_004', 6, H + 1, { rotY: -0.2 });
  for (const x of [-3.2, -1.6, 1.6, 3.2]) place('road_cone_001', x, H + 2.5, { collide: false });
  const blinkMat = glowMaterial(0xff8a1e, 6);
  for (const x of [-4.5, 4.5]) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8), blinkMat);
    b.position.set(x, 1.2, H + 1);
    scene.add(b);
  }
  animated.push((t) => blinkMat.color.setHex(0xff8a1e).multiplyScalar(Math.sin(t * 5) > 0 ? 6 : 0.3));

  // Bandes "glow in the dark" au sol : délimitent la zone où l'on posera les blocs
  const stripMat = glowMaterial(0xb6ff3a, 2.2);
  Object.assign(stripMat, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const zone = { x: -2, z: 4, w: 16, d: 10 };
  const stripGeo = new THREE.PlaneGeometry(1, 1);
  stripGeo.rotateX(-Math.PI / 2);
  for (const [cx, cz, w, d] of [
    [zone.x, zone.z - zone.d / 2, zone.w, 0.2],
    [zone.x, zone.z + zone.d / 2, zone.w, 0.2],
    [zone.x - zone.w / 2, zone.z, 0.2, zone.d],
    [zone.x + zone.w / 2, zone.z, 0.2, zone.d],
  ]) {
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.scale.set(w, 1, d);
    strip.position.set(cx, 0.05, cz);
    scene.add(strip);
  }

  // ---------------------------------------------------------------- Chantier
  // Base vie : bungalows (fenêtres éclairées), toilettes
  place('cabin_002', 22, -8, { rotY: -Math.PI / 2 - 0.5 });
  place('cabin_004', 25.5, 0, { rotY: -Math.PI / 2 - 0.25 });
  const cabinGlow = new THREE.PointLight(0xffd59a, 10, 10, 1.6);
  cabinGlow.position.set(19.5, 2, -4);
  scene.add(cabinGlow);
  place('toilet_001', 21, 9, { rotY: -2 });
  place('toilet_002', 19.5, 10.5, { rotY: -2.2 });
  place('stand_wood_001', 16, -14, { rotY: 0.6 });
  place('table_001', 17, -4, { rotY: 0.3 });

  // Conteneurs de stockage
  // (le porte-conteneurs bleu peut les prendre et les déposer)
  const containers = [];
  for (const [name, x, z, y] of [
    ['container_002', -26, 10, 0],
    ['container_005', -26, 2, 0],
    ['container_003', -26, 2, 2.7],
    ['container_007', -26, -6, 0],
  ]) {
    const c = place(name, x, z, { y });
    if (c) containers.push(c);
  }

  // Tas de sable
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

  // Échafaudage
  place('scaffolding_001', 3, -24, { rotY: 0.1 });
  place('scaffolding_002', 8, -23, { rotY: 0.1 });

  // Fûts (un peu radioactifs…), générateur, outils
  const barrels = ['barrel_001', 'barrel_004', 'barrel_007', 'barrel_009', 'barrel_011'];
  barrels.forEach((b, i) => place(b, -15 + (i % 3) * 0.8, 15 + Math.floor(i / 3) * 0.8, { rotY: i }));
  const toxic = new THREE.PointLight(0x7dff3a, 5, 5, 2);
  toxic.position.set(-14.2, 1.3, 15.4);
  scene.add(toxic);
  const toxicMat = glowMaterial(0x7dff3a, 3);
  for (let i = 0; i < 5; i++) {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.28, 16), toxicMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(-15 + (i % 3) * 0.8, 0.93, 15 + Math.floor(i / 3) * 0.8);
    scene.add(disc);
  }
  animated.push((t) => (toxic.intensity = 4 + Math.sin(t * 1.7) * 1.5));

  const generator = place('generator_001', -12, 17, { rotY: 0.8 });
  place('tires_001', -17, 12);
  place('cart_001', 14, 14, { rotY: 2.3 });
  place('trash_001', 18, 14, { rotY: 2.4 });
  place('box_020', 15, -18, { rotY: 0.2 });
  place('box_024', 13.5, -19.5, { rotY: 0.5 });

  // ---------------------------------------------------------------- Lumières du chantier
  // Lampadaires : lumière orange chaude vers le sol, avec un cône visible dans la brume
  const lamps = [
    [12, 18],
    [-18, -10],
    [17, -20],
    [-8, 27],
    [-24, 22],
    [26, 14],
    [-26, -26],
    [14, -29],
  ];
  for (const [x, z] of lamps) {
    if (!place('lamp_post_001', x, z)) continue;
    const y = getGroundHeight(x, z);
    makeSpot(scene, {
      pos: new THREE.Vector3(x, y + 4.8, z),
      target: new THREE.Vector3(x, y, z),
      color: NIGHT.lampColor,
      intensity: 160,
      distance: 20,
      angle: 0.85,
      cone: 0.12,
      coneLength: 4.8,
    });
  }

  // Tours d'éclairage de chantier (grands projecteurs blancs) qui éclairent la zone de travail
  const towers = [
    { at: [-20, -20], look: [-4, -6], name: 'flashlight_001', shadow: true },
    { at: [22, 20], look: [4, 6], name: 'flashlight_002', shadow: true },
  ];
  for (const t of towers) {
    const [x, z] = t.at;
    const obj = place(t.name, x, z, { rotY: Math.atan2(t.look[0] - x, t.look[1] - z) });
    if (!obj) continue;
    const y = getGroundHeight(x, z);
    makeSpot(scene, {
      pos: new THREE.Vector3(x, y + 7.2, z),
      target: new THREE.Vector3(t.look[0], 0, t.look[1]),
      color: NIGHT.floodColor,
      intensity: 260,
      distance: 60,
      angle: 0.6,
      shadow: t.shadow,
      cone: 0.09,
    });
  }

  // Les lumières néon de la clôture "respirent" doucement
  animated.push((t) => neonLights.forEach((l, i) => (l.intensity = 5 + Math.sin(t * 1.3 + i) * 1.5)));

  // La lune (et son ombre) suit le joueur
  function update(focus, time) {
    moon.target.position.set(focus.x, 0, focus.z);
    moon.position.copy(moon.target.position).addScaledVector(moonDir, 200);
    for (const a of animated) a(time);
  }
  update(new THREE.Vector3(), 0);

  return { colliders, liftables, containers, update, generator, buildZone: zone };
}
