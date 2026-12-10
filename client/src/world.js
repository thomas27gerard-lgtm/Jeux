import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { makeSpot, makeStars, makeFireflies, glowMaterial } from './effects.js';

// Zone jouable (en mètres). Le joueur et les engins ne peuvent pas sortir de cette zone.
export const WORLD_SIZE = 200;
export const WORLD_HALF = WORLD_SIZE / 2 - 2;

// Le sol affiché est plus grand que la zone jouable, pour que la forêt continue à l'horizon.
const GROUND_SIZE = 420;

// La clairière est carrée : SITE_HALF mètres autour du centre. Pas de clôture :
// c'est le joueur qui construit ses murs. La forêt commence après FOREST_START.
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

// Hauteur du sol à une position (x, z). Collines douces dans la forêt, clairière plate.
export function getGroundHeight(x, z) {
  const hills =
    Math.sin(x * 0.05) * Math.cos(z * 0.04) * 2.5 +
    Math.sin(x * 0.013 + 1.7) * Math.sin(z * 0.017 + 0.3) * 4 +
    Math.sin((x + z) * 0.11) * 0.3;
  const flat = THREE.MathUtils.smoothstep(sq(x, z), SITE_HALF + 6, 70);
  return hills * flat;
}

// --- Réglages de l'ambiance (tu peux jouer avec !) ---
// La nuit pendant les vagues, le jour pendant la préparation.
export const NIGHT = {
  sunElevation: -7, // nuit noire (le soleil est loin sous l'horizon)
  sunAzimuth: -35,
  moonColor: 0x8fa6e8, // lumière de la lune, bleutée
  moonIntensity: 1.0,
  hemi: 0.75,
  exposure: 0.6,
  fogColor: 0x0e1424,
  fogDensity: 0.011,
  lampColor: 0xffc27a, // lampadaires (orange chaud)
  floodColor: 0xe8f0ff, // projecteurs de chantier (blanc froid)
};
export const DAY = {
  sunElevation: 32,
  sunAzimuth: -35,
  sunColor: 0xfff0d8,
  sunIntensity: 2.6,
  hemi: 1.1,
  exposure: 0.42,
  fogColor: 0xaebccb,
  fogDensity: 0.0045,
};

function dirFromAngles(elevationDeg, azimuthDeg) {
  const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
  const theta = THREE.MathUtils.degToRad(azimuthDeg) + Math.PI;
  return new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
}

// Texture de terre battue (fabriquée par le code : grain, cailloux, taches d'humidité)
function dirtTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const rand = mulberry32(7);
  // bruit doux (quelques "octaves" de taches) + grain fin
  const blobs = [];
  for (let i = 0; i < 70; i++) blobs.push([rand() * size, rand() * size, 20 + rand() * 70, (rand() - 0.5) * 0.18]);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = 0.86 + (rand() - 0.5) * 0.12;
      for (const [bx, by, r, k] of blobs) {
        // la texture se répète : on mesure la distance "en boucle"
        const dx = Math.min(Math.abs(x - bx), size - Math.abs(x - bx));
        const dy = Math.min(Math.abs(y - by), size - Math.abs(y - by));
        const d = (dx * dx + dy * dy) / (r * r);
        if (d < 1) v += k * (1 - d);
      }
      const i = (y * size + x) * 4;
      img.data[i] = Math.min(255, v * 255);
      img.data[i + 1] = Math.min(255, v * 238);
      img.data[i + 2] = Math.min(255, v * 220);
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  // petits cailloux
  for (let i = 0; i < 900; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.6 + rand() * 1.8;
    const l = 150 + rand() * 90;
    g.fillStyle = `rgba(${l},${l * 0.95},${l * 0.88},0.8)`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(40,30,20,0.35)';
    g.beginPath();
    g.arc(x + r * 0.4, y + r * 0.5, r, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Construit le monde : ciel, terrain, forêt, clairière du chantier.
 * Retourne :
 *  - colliders : boîtes contre lesquelles le joueur et les engins butent
 *  - update(focus, time, dt) : à appeler à chaque image
 *  - setDaylight(on) : passe en douceur au jour (true) ou à la nuit (false)
 */
export function createWorld(scene, renderer, assets) {
  const colliders = [];
  const liftables = [];
  const animated = []; // choses qui bougent toutes seules (lucioles…)
  const rand = mulberry32(12345);
  const lib = assets.models.construction.scene;
  lib.updateMatrixWorld(true);

  // Les lampes du pack ont un matériau "emissive" : on le fait briller la nuit
  const emissives = [];
  lib.traverse((o) => {
    if (o.isMesh) {
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (m.name === 'emissive') emissives.push(m);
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
  u.rayleigh.value = 2.4;
  u.mieCoefficient.value = 0.003;
  u.mieDirectionalG.value = 0.75;
  u.cloudCoverage.value = 0.3;
  u.cloudDensity.value = 0.35;
  u.showSunDisc.value = 0;
  scene.add(sky);
  const stars = makeStars();
  scene.add(stars);

  // Reflets du ciel sur les engins : une version "nuit" et une version "jour", calculées une fois
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envFor = (elev) => {
    const envScene = new THREE.Scene();
    const envSky = new Sky();
    envSky.scale.setScalar(1000);
    envSky.material.uniforms = THREE.UniformsUtils.clone(u);
    envSky.material.uniforms.sunPosition.value.copy(dirFromAngles(elev, NIGHT.sunAzimuth));
    envScene.add(envSky);
    return pmrem.fromScene(envScene).texture;
  };
  const envNight = envFor(-2);
  const envDay = envFor(DAY.sunElevation);

  scene.fog = new THREE.FogExp2(NIGHT.fogColor, NIGHT.fogDensity);
  const hemi = new THREE.HemisphereLight(0x4a5f9a, 0x221a12, NIGHT.hemi);
  scene.add(hemi);

  // Une seule lumière "astre" : la lune la nuit, le soleil le jour (elle fait les grandes ombres)
  const moonDir = dirFromAngles(38, 140);
  const sunDir = dirFromAngles(DAY.sunElevation + 10, NIGHT.sunAzimuth + 60);
  const astro = new THREE.DirectionalLight(NIGHT.moonColor, NIGHT.moonIntensity);
  astro.castShadow = true;
  astro.shadow.mapSize.set(2048, 2048);
  const s = 55;
  Object.assign(astro.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 400 });
  astro.shadow.bias = -0.0004;
  astro.shadow.normalBias = 0.05;
  scene.add(astro, astro.target);
  const astroDir = new THREE.Vector3();
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(9, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xdfe8ff).multiplyScalar(1.6), fog: false, transparent: true }));
  moonDisc.position.copy(moonDir).multiplyScalar(420);
  moonDisc.lookAt(0, 0, 0);
  scene.add(moonDisc);

  // ---------------------------------------------------------------- Terrain
  const segments = 220;
  const geo = new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = [];
  const dirt = new THREE.Color(0x8a6e52); // terre battue de la clairière
  const edge = new THREE.Color(0x6a5a3c); // terre et herbe sèche
  const forest = new THREE.Color(0x3d3a24); // sous-bois (feuilles mortes)
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, getGroundHeight(x, z));
    const d = sq(x, z) + (rand() - 0.5) * 5;
    tmp.copy(dirt).lerp(edge, THREE.MathUtils.smoothstep(d, SITE_HALF - 2, SITE_HALF + 8));
    tmp.lerp(forest, THREE.MathUtils.smoothstep(d, FOREST_START - 4, FOREST_START + 20));
    const n = (rand() - 0.5) * 0.04;
    colors.push(tmp.r + n, tmp.g + n, tmp.b + n);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  // la texture de terre se répète tous les 6 m
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (GROUND_SIZE / 6), uv.getY(i) * (GROUND_SIZE / 6));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: dirtTexture(), roughness: 0.95 }));
  ground.receiveShadow = true;
  scene.add(ground);

  // ---------------------------------------------------------------- Outils de placement
  function template(name) {
    const t = lib.getObjectByName(name);
    if (!t) console.warn(`Objet absent du pack : ${name}`);
    return t;
  }

  // Pose une copie d'un objet du pack "Construction" sur le sol.
  // shrink : la boîte de collision est réduite de ce nombre de mètres de chaque côté
  function place(name, x, z, { rotY = 0, scale = 1, y = 0, collide = true, shrink = 0.1 } = {}) {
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

  // Beaucoup de copies du même objet (arbres) dessinées d'un coup (InstancedMesh).
  // On les range par zones pour que la carte graphique ne dessine que ce qui est visible.
  function scatter(name, matrices, shadows = true) {
    const t = template(name);
    if (!t || !matrices.length) return;
    const inv = t.matrixWorld.clone().invert();
    const zones = new Map();
    const p = new THREE.Vector3();
    for (const m of matrices) {
      p.setFromMatrixPosition(m);
      const key = `${Math.floor(p.x / 50)},${Math.floor(p.z / 50)}`;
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
        inst.castShadow = shadows;
        inst.receiveShadow = true;
        inst.computeBoundingSphere();
        scene.add(inst);
      }
    });
  }

  const _q = new THREE.Quaternion();
  const _up = new THREE.Vector3(0, 1, 0);
  function matrixAt(x, z, scale, rotY, sink = 0.1) {
    return new THREE.Matrix4().compose(new THREE.Vector3(x, getGroundHeight(x, z) - sink, z), _q.setFromAxisAngle(_up, rotY), new THREE.Vector3(scale, scale, scale));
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

  // ---------------------------------------------------------------- Ressources de la forêt
  // Pour plus tard : le joueur devra agrandir sa base pour aller les chercher dans les bois.
  // Elles brillent un peu pour qu'on les repère la nuit.
  const resources = [];
  const resKinds = [
    { kind: 'cristal', count: 10, color: 0xb04dff },
    { kind: 'minerai', count: 10, color: 0xff8a2a },
    { kind: 'bois', count: 8, color: 0x9cff5a },
  ];
  const crystalGeo = new THREE.OctahedronGeometry(0.5, 0).scale(0.6, 1.8, 0.6);
  const oreRock = new THREE.MeshStandardMaterial({ color: 0x5b534c, roughness: 0.9, flatShading: true });
  const occupied = []; // pour ne pas mettre d'arbre sur une ressource
  for (const r of resKinds) {
    const glow = glowMaterial(r.color, 1.6);
    for (let i = 0; i < r.count; i++) {
      const [x, z] = bandPoint(FOREST_START + 6, WORLD_HALF - 6, WORLD_HALF);
      const y = getGroundHeight(x, z);
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = rand() * 6.28;
      if (r.kind === 'cristal') {
        for (let k = 0; k < 6; k++) {
          const c = new THREE.Mesh(crystalGeo, glow);
          const a = (k / 6) * Math.PI * 2;
          c.position.set(Math.cos(a) * 0.5 * (k ? 1 : 0), 0.6, Math.sin(a) * 0.5 * (k ? 1 : 0));
          c.rotation.set((rand() - 0.5) * 0.9, rand() * 3, (rand() - 0.5) * 0.9);
          c.scale.setScalar(k ? 0.6 + rand() * 0.5 : 1.3);
          g.add(c);
        }
      } else if (r.kind === 'minerai') {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3, 0), oreRock);
        rock.scale.set(1.2, 0.8, 1);
        rock.position.y = 0.6;
        rock.castShadow = true;
        g.add(rock);
        for (let k = 0; k < 7; k++) {
          const v = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.08, 0.6), glow);
          const a = rand() * Math.PI * 2;
          v.position.set(Math.cos(a) * 1.15, 0.5 + rand() * 0.6, Math.sin(a) * 1.0);
          v.lookAt(g.position.x, g.position.y + 0.6, g.position.z);
          g.add(v);
        }
      } else {
        // une souche géante avec de la sève qui brille
        const bark = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 1 });
        const stump = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 1.4, 10), bark);
        stump.position.y = 0.7;
        stump.castShadow = true;
        g.add(stump);
        const top = new THREE.Mesh(new THREE.CircleGeometry(1.05, 10).rotateX(-Math.PI / 2), glow);
        top.position.y = 1.41;
        g.add(top);
        for (let k = 0; k < 4; k++) {
          const root = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, 2.2, 6), bark);
          const a = (k / 4) * Math.PI * 2 + 0.4;
          root.position.set(Math.cos(a) * 1.4, 0.2, Math.sin(a) * 1.4);
          root.rotation.set(Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2);
          g.add(root);
        }
      }
      scene.add(g);
      const box = new THREE.Box3(new THREE.Vector3(x - 1.2, y - 1, z - 1.2), new THREE.Vector3(x + 1.2, y + 1.6, z + 1.2));
      colliders.push(box);
      resources.push({ kind: r.kind, object: g, position: g.position, collider: box });
      occupied.push([x, z]);
    }
  }

  // ---------------------------------------------------------------- Forêt
  // Uniquement de grands arbres, beaucoup plus grands qu'avant (15 à 25 m).
  const treeNames = ['tree_004', 'tree_005', 'tree_006', 'tree_007', 'tree_008'];
  const trees = Object.fromEntries(treeNames.map((n) => [n, []]));
  const farTrees = Object.fromEntries(treeNames.map((n) => [n, []]));
  const addTrees = (count, dMin, dMax, solid) => {
    for (let i = 0; i < count; i++) {
      const [x, z] = bandPoint(dMin, dMax);
      if (occupied.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < 4)) continue;
      const name = treeNames[Math.floor(rand() * treeNames.length)];
      const scale = 2.3 + rand() * 1.3;
      (solid ? trees : farTrees)[name].push(matrixAt(x, z, scale, rand() * Math.PI * 2));
      if (solid) {
        // seulement le tronc bloque (on peut longer les arbres de près)
        const y = getGroundHeight(x, z);
        const r = 0.16 * scale;
        colliders.push(new THREE.Box3(new THREE.Vector3(x - r, y - 1, z - r), new THREE.Vector3(x + r, y + 6 * scale, z + r)));
      }
    }
  };
  addTrees(420, FOREST_START, WORLD_HALF + 4, true); // forêt où l'on peut aller
  addTrees(320, WORLD_HALF + 4, 190, false); // forêt lointaine (décor, sans ombres)
  addTrees(10, SITE_HALF + 6, FOREST_START, true); // quelques arbres isolés en bordure
  for (const [name, list] of Object.entries(trees)) scatter(name, list, true);
  for (const [name, list] of Object.entries(farTrees)) scatter(name, list, false);

  // Lucioles en bordure de forêt (la nuit seulement)
  const fireflies = makeFireflies(140, () => bandPoint(SITE_HALF + 4, 70, 75), getGroundHeight);
  scene.add(fireflies);
  animated.push((t) => fireflies.userData.update(t));

  // ---------------------------------------------------------------- Chantier
  // Base vie : deux bungalows (alignés sur les axes : leur boîte de collision colle à leur forme)
  place('cabin_002', 23, -8, { rotY: -Math.PI / 2 });
  place('cabin_004', 23, 0, { rotY: -Math.PI / 2 });
  const generator = place('generator_001', -12, 17, { rotY: Math.PI / 2 });

  // Conteneurs de stockage (le porte-conteneurs bleu peut les prendre et les déposer)
  const containers = [];
  for (const [name, x, z, y] of [
    ['container_002', -26, 10, 0],
    ['container_005', -26, 2, 0],
    ['container_003', -26, 2, 2.7],
    ['container_007', -26, -6, 0],
  ]) {
    const c = place(name, x, z, { y, shrink: 0.05 });
    if (c) containers.push(c);
  }

  // ---------------------------------------------------------------- Lumières du chantier
  // Quatre lampadaires (orange chaud) et deux tours d'éclairage, assez doux pour garder la nuit.
  const nightLights = []; // { light, base, holder } : éteintes le jour
  for (const [x, z] of [
    [14, 16],
    [-16, -12],
    [16, -20],
    [-18, 22],
  ]) {
    if (!place('lamp_post_001', x, z, { shrink: 0 })) continue;
    const y = getGroundHeight(x, z);
    const spot = makeSpot(scene, {
      pos: new THREE.Vector3(x, y + 4.8, z),
      target: new THREE.Vector3(x, y, z),
      color: NIGHT.lampColor,
      intensity: 70,
      distance: 18,
      angle: 0.85,
      cone: 0.05,
      coneLength: 4.8,
    });
    nightLights.push({ ...spot, base: 70 });
  }
  for (const t of [
    { at: [-22, -22], look: [-4, -6], name: 'flashlight_001' },
    { at: [22, 22], look: [4, 6], name: 'flashlight_002' },
  ]) {
    const [x, z] = t.at;
    const obj = place(t.name, x, z, { rotY: Math.atan2(t.look[0] - x, t.look[1] - z), shrink: 0.3 });
    if (!obj) continue;
    const y = getGroundHeight(x, z);
    const spot = makeSpot(scene, {
      pos: new THREE.Vector3(x, y + 7.2, z),
      target: new THREE.Vector3(t.look[0], 0, t.look[1]),
      color: NIGHT.floodColor,
      intensity: 110,
      distance: 50,
      angle: 0.6,
      shadow: true,
      cone: 0.04,
    });
    nightLights.push({ ...spot, base: 110 });
  }

  // ---------------------------------------------------------------- Jour / nuit
  let daylight = 0; // 0 = nuit, 1 = jour
  let daylightTarget = 0;
  const cNight = { fog: new THREE.Color(NIGHT.fogColor), hemiSky: new THREE.Color(0x4a5f9a), hemiGround: new THREE.Color(0x221a12), astro: new THREE.Color(NIGHT.moonColor) };
  const cDay = { fog: new THREE.Color(DAY.fogColor), hemiSky: new THREE.Color(0xbcd4ff), hemiGround: new THREE.Color(0x5a4a38), astro: new THREE.Color(DAY.sunColor) };
  const lerp = THREE.MathUtils.lerp;
  function applyDaylight() {
    const k = THREE.MathUtils.smoothstep(daylight, 0, 1);
    u.sunPosition.value.copy(dirFromAngles(lerp(NIGHT.sunElevation, DAY.sunElevation, k), NIGHT.sunAzimuth));
    renderer.toneMappingExposure = lerp(NIGHT.exposure, DAY.exposure, k);
    scene.fog.color.copy(cNight.fog).lerp(cDay.fog, k);
    scene.fog.density = lerp(NIGHT.fogDensity, DAY.fogDensity, k);
    hemi.intensity = lerp(NIGHT.hemi, DAY.hemi, k);
    hemi.color.copy(cNight.hemiSky).lerp(cDay.hemiSky, k);
    hemi.groundColor.copy(cNight.hemiGround).lerp(cDay.hemiGround, k);
    astro.color.copy(cNight.astro).lerp(cDay.astro, k);
    astro.intensity = lerp(NIGHT.moonIntensity, DAY.sunIntensity, k);
    astroDir.copy(moonDir).lerp(sunDir, k).normalize();
    scene.environment = k > 0.5 ? envDay : envNight;
    scene.environmentIntensity = lerp(0.25, 0.6, k);
    stars.material.opacity = 0.8 * (1 - k);
    stars.visible = moonDisc.visible = k < 0.95;
    moonDisc.material.opacity = 1 - k;
    fireflies.visible = k < 0.5;
    const night = 1 - THREE.MathUtils.smoothstep(k, 0.2, 0.7);
    for (const l of nightLights) {
      l.light.intensity = l.base * night;
      l.holder.visible = night > 0.05;
    }
    for (const m of emissives) m.emissiveIntensity = 0.3 + 2.5 * night;
  }

  // L'astre (et son ombre) suit le joueur
  function update(focus, time, dt = 0) {
    if (daylight !== daylightTarget) {
      daylight = THREE.MathUtils.clamp(daylight + Math.sign(daylightTarget - daylight) * dt * 0.25, 0, 1); // 4 s
      applyDaylight();
    }
    astro.target.position.set(focus.x, 0, focus.z);
    astro.position.copy(astro.target.position).addScaledVector(astroDir, 200);
    for (const a of animated) a(time);
  }
  applyDaylight();
  update(new THREE.Vector3(), 0);

  return {
    colliders,
    liftables,
    containers,
    resources,
    update,
    generator,
    get daylight() {
      return THREE.MathUtils.smoothstep(daylight, 0, 1);
    },
    get isDay() {
      return daylightTarget > 0.5;
    },
    setDaylight(on, instant = false) {
      daylightTarget = on ? 1 : 0;
      if (instant) {
        daylight = daylightTarget;
        applyDaylight();
      }
    },
  };
}
