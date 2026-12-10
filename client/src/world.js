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
// Derrière le chantier (côté +z), une montagne ferme la carte : les ennemis ne viennent que des 3 autres côtés.
export const MOUNTAIN_Z = 37;
export const mountainFactor = (z) => THREE.MathUtils.smoothstep(z, MOUNTAIN_Z, MOUNTAIN_Z + 22);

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
  const m = mountainFactor(z);
  if (m <= 0) return hills * flat;
  // la montagne : une grande crête rocheuse, irrégulière
  const ridge = 30 + Math.sin(x * 0.07) * 6 + Math.sin(x * 0.023 + 1) * 10 + Math.sin(z * 0.05) * 4;
  const rough = Math.sin(x * 0.31 + z * 0.17) * 1.2 + Math.sin(x * 0.13 - z * 0.29) * 1.6 + Math.sin(x * 0.6) * Math.cos(z * 0.5) * 1.5;
  return hills * flat * (1 - m) + m * m * (ridge + rough);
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

// Tapis de feuilles mortes (automne) : jaune, orange, rouge, brun, sur de la terre sombre
function leafTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#3a2a1a';
  g.fillRect(0, 0, size, size);
  const rand = mulberry32(11);
  const cols = ['#a8541c', '#c9781f', '#8a2f14', '#6b4422', '#d9a33a', '#5a3518', '#9c6a2a'];
  for (let i = 0; i < 2600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 3 + rand() * 7;
    const shade = rand() * 0.35;
    for (const [ox, oy] of [[0, 0], [size, 0], [-size, 0], [0, size], [0, -size]]) {
      g.save();
      g.translate(x + ox, y + oy);
      g.rotate(rand() * Math.PI);
      g.fillStyle = cols[Math.floor(rand() * cols.length)];
      g.globalAlpha = 0.85;
      g.beginPath();
      g.ellipse(0, 0, r, r * 0.5, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = `rgba(0,0,0,${shade})`;
      g.fill();
      g.strokeStyle = 'rgba(40,20,8,0.5)';
      g.lineWidth = 0.6;
      g.beginPath();
      g.moveTo(-r, 0);
      g.lineTo(r, 0);
      g.stroke();
      g.restore();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Feuillage d'automne : les feuilles vertes des modèles deviennent jaunes, orange ou rouges
// (chaque arbre a sa propre teinte, calculée à partir de sa position)
function autumnMaterial(mat) {
  const m = mat.clone();
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vAutumn;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n#ifdef USE_INSTANCING\nvAutumn = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);\n#else\nvAutumn = 0.5;\n#endif',
      );
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAutumn;').replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      {
        float green = diffuseColor.g - max(diffuseColor.r, diffuseColor.b);
        float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
        vec3 a1 = vec3(1.0, 0.62, 0.1);
        vec3 a2 = vec3(0.95, 0.3, 0.05);
        vec3 a3 = vec3(0.62, 0.08, 0.03);
        vec3 aut = vAutumn < 0.5 ? mix(a1, a2, vAutumn * 2.0) : mix(a2, a3, vAutumn * 2.0 - 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, aut * lum * 2.1, smoothstep(-0.02, 0.05, green) * (vAutumn > 0.92 ? 0.3 : 0.95));
      }`,
    );
  };
  m.customProgramCacheKey = () => 'autumn';
  return m;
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
  const dirt = new THREE.Color(0xb39572); // terre battue claire de la zone de travail
  const edge = new THREE.Color(0x6a5a3c); // terre et herbe sèche
  const forest = new THREE.Color(0xffffff); // sous-bois : c'est la texture de feuilles mortes qui donne la couleur
  const tmp = new THREE.Color();
  const rock = new THREE.Color();
  const ground2 = []; // par sommet : (feuilles mortes, boue)
  // flaques de boue dans la zone de travail
  const mudBlobs = [];
  for (let i = 0; i < 26; i++) mudBlobs.push([(rand() * 2 - 1) * (SITE_HALF - 2), (rand() * 2 - 1) * (SITE_HALF - 2), 2 + rand() * 4.5]);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, getGroundHeight(x, z));
    const d = sq(x, z) + (rand() - 0.5) * 5;
    tmp.copy(dirt).lerp(edge, THREE.MathUtils.smoothstep(d, SITE_HALF - 2, SITE_HALF + 8));
    tmp.lerp(forest, THREE.MathUtils.smoothstep(d, FOREST_START - 4, FOREST_START + 20));
    const n = (rand() - 0.5) * 0.04;
    let mud = 0;
    for (const [mx, mz, mr] of mudBlobs) {
      const k = 1 - Math.hypot(x - mx, z - mz) / mr;
      if (k > 0) mud = Math.max(mud, Math.min(1, k * 2.2));
    }
    const mf = mountainFactor(z);
    // roche grise sur la montagne
    if (mf > 0) {
      const g = 0.3 + rand() * 0.07 + Math.sin(x * 0.4 + z * 0.3) * 0.05;
      tmp.lerp(rock.setRGB(g, g * 0.96, g * 0.9), THREE.MathUtils.smoothstep(mf, 0.05, 0.4));
    }
    const leaf = THREE.MathUtils.smoothstep(d, FOREST_START - 6, FOREST_START + 6) * (0.75 + rand() * 0.25) * (1 - THREE.MathUtils.smoothstep(mf, 0.02, 0.3));
    const dark = 1 - mud * 0.55;
    colors.push((tmp.r + n) * dark, (tmp.g + n) * dark, (tmp.b + n) * dark * 0.95);
    ground2.push(leaf, mud);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('aGround', new THREE.Float32BufferAttribute(ground2, 2));
  // la texture de terre se répète tous les 6 m
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (GROUND_SIZE / 6), uv.getY(i) * (GROUND_SIZE / 6));
  geo.computeVertexNormals();
  const groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: dirtTexture(), roughness: 0.95 });
  // deux couches en plus de la terre : les feuilles mortes sous les arbres, et la boue humide (qui brille)
  const leafMap = leafTexture();
  groundMat.onBeforeCompile = (sh) => {
    sh.uniforms.leafMap = { value: leafMap };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aGround;\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = aGround;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D leafMap;\nvarying vec2 vGround;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec4 lf = texture2D(leafMap, vMapUv * 0.55);
        float lmask = smoothstep(0.15, 0.85, vGround.x + (lf.r - 0.4) * 0.6);
        diffuseColor.rgb = mix(diffuseColor.rgb, lf.rgb * 0.9, lmask);`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.32, vGround.y);');
  };
  const ground = new THREE.Mesh(geo, groundMat);
  ground.receiveShadow = true;
  scene.add(ground);

  // Flaques d'eau boueuse (elles reflètent un peu les lumières)
  const puddleMat = new THREE.MeshStandardMaterial({ color: 0x24190f, roughness: 0.06, metalness: 0.3, transparent: true, opacity: 0.88, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  for (const [mx, mz, mr] of mudBlobs.slice(0, 10)) {
    const shape = new THREE.Shape();
    const n = 14;
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * Math.PI * 2;
      const rr = mr * (0.3 + rand() * 0.15);
      k === 0 ? shape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr) : shape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    const puddle = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), puddleMat);
    puddle.position.set(mx, getGroundHeight(mx, mz) + 0.035, mz);
    puddle.receiveShadow = true;
    scene.add(puddle);
  }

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
  const autumnCache = new Map();
  function scatter(name, matrices, shadows = true, autumn = true) {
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
        let material = m.material;
        if (autumn) {
          if (!autumnCache.has(material)) autumnCache.set(material, autumnMaterial(material));
          material = autumnCache.get(material);
        }
        const inst = new THREE.InstancedMesh(m.geometry, material, list.length);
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
  // reachable : seulement là où l'on peut aller (pas sur la montagne)
  function bandPoint(dMin, dMax, limit = 190, reachable = false) {
    for (;;) {
      const x = (rand() * 2 - 1) * limit;
      const z = (rand() * 2 - 1) * limit;
      if (z > MOUNTAIN_Z - 3 && (reachable || z < MOUNTAIN_Z + 30)) continue; // pas d'arbre dans la falaise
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
  // cristaux : prismes hexagonaux pointus
  const crystalGeo = new THREE.CylinderGeometry(0, 0.28, 0.5, 6).translate(0, 1.15, 0);
  const crystalBody = new THREE.CylinderGeometry(0.28, 0.32, 1.0, 6).translate(0, 0.5, 0);
  const crystalTip = crystalGeo;
  const bark = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 1 });
  const ring = new THREE.MeshStandardMaterial({ color: 0xc89a62, roughness: 0.9 });
  const pebbleNames = ['stone_013', 'stone_019', 'stone_020', 'stone_014'];
  const occupied = []; // pour ne pas mettre d'arbre sur une ressource
  // halo de lumière posé au sol (dessiné, pas une vraie lampe : ça ne fait pas ramer)
  const haloTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,0.75)');
    grd.addColorStop(0.4, 'rgba(255,255,255,0.25)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const addPebbles = (g, n, rMin, rMax) => {
    for (let k = 0; k < n; k++) {
      const t = template(pebbleNames[Math.floor(rand() * pebbleNames.length)]);
      if (!t) continue;
      const p = t.clone();
      const a = rand() * Math.PI * 2;
      const d = rMin + rand() * (rMax - rMin);
      p.position.set(Math.cos(a) * d, -0.05, Math.sin(a) * d);
      p.rotation.y = rand() * 6.28;
      p.scale.setScalar(1 + rand() * 1.6);
      p.traverse((m) => m.isMesh && (m.castShadow = m.receiveShadow = true));
      g.add(p);
    }
  };
  for (const r of resKinds) {
    const glow = glowMaterial(r.color, 1.6);
    const haloMat = new THREE.MeshBasicMaterial({ map: haloTex, color: new THREE.Color(r.color).multiplyScalar(0.7), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    for (let i = 0; i < r.count; i++) {
      const [x, z] = bandPoint(FOREST_START + 6, WORLD_HALF - 6, WORLD_HALF, true);
      const y = getGroundHeight(x, z);
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = rand() * 6.28;
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(7, 7).rotateX(-Math.PI / 2), haloMat);
      halo.position.y = 0.08;
      g.add(halo);
      if (r.kind === 'cristal') {
        // un rocher d'où sortent des cristaux violets
        const rock = template('stone_003')?.clone();
        if (rock) {
          rock.scale.setScalar(0.42);
          rock.position.y = -0.25;
          rock.traverse((m) => m.isMesh && (m.castShadow = m.receiveShadow = true));
          g.add(rock);
        }
        for (let k = 0; k < 8; k++) {
          const c = new THREE.Group();
          c.add(new THREE.Mesh(crystalBody, glow), new THREE.Mesh(crystalTip, glow));
          const a = (k / 8) * Math.PI * 2 + rand();
          const d = k ? 0.6 + rand() * 0.6 : 0;
          c.position.set(Math.cos(a) * d, 0.35, Math.sin(a) * d);
          c.rotation.set(Math.sin(a) * 0.5 * (k ? 1 : 0.2), rand() * 3, -Math.cos(a) * 0.5 * (k ? 1 : 0.2));
          c.scale.setScalar(k ? 0.6 + rand() * 0.6 : 1.5);
          g.add(c);
        }
        addPebbles(g, 4, 1.6, 2.6);
      } else if (r.kind === 'minerai') {
        // gros rocher avec des filons orange qui brillent
        const rock = template(rand() < 0.5 ? 'stone_005' : 'stone_009')?.clone();
        if (rock) {
          rock.scale.setScalar(0.32);
          rock.position.y = -0.2;
          rock.traverse((m) => m.isMesh && (m.castShadow = m.receiveShadow = true));
          g.add(rock);
        }
        for (let k = 0; k < 9; k++) {
          const v = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16 + rand() * 0.14, 0), glow);
          const a = rand() * Math.PI * 2;
          v.position.set(Math.cos(a) * (1.1 + rand() * 0.2), 0.2 + rand() * 0.8, Math.sin(a) * (1.1 + rand() * 0.2));
          g.add(v);
        }
        addPebbles(g, 5, 1.6, 2.8);
      } else {
        // une souche géante avec de la sève qui brille, et ses cernes
        const stump = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 1.4, 12), bark);
        stump.position.y = 0.7;
        stump.castShadow = true;
        g.add(stump);
        const top = new THREE.Mesh(new THREE.CircleGeometry(1.05, 12).rotateX(-Math.PI / 2), ring);
        top.position.y = 1.405;
        g.add(top);
        for (const rr of [0.85, 0.6, 0.35]) {
          const ringGlow = new THREE.Mesh(new THREE.RingGeometry(rr - 0.04, rr, 24).rotateX(-Math.PI / 2), glow);
          ringGlow.position.y = 1.41;
          g.add(ringGlow);
        }
        for (let k = 0; k < 5; k++) {
          const root = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.3, 2.4, 6), bark);
          const a = (k / 5) * Math.PI * 2 + 0.4;
          root.position.set(Math.cos(a) * 1.45, 0.2, Math.sin(a) * 1.45);
          root.rotation.set(Math.sin(a) * 1.25, 0, -Math.cos(a) * 1.25);
          root.castShadow = true;
          g.add(root);
        }
        // quelques bûches coupées autour
        for (let k = 0; k < 3; k++) {
          const log = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 1.8, 8).rotateZ(Math.PI / 2), bark);
          const a = rand() * Math.PI * 2;
          log.position.set(Math.cos(a) * 2.6, 0.28, Math.sin(a) * 2.6);
          log.rotation.y = rand() * 3;
          log.castShadow = true;
          g.add(log);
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
  const treeNames = ['tree_001', 'tree_002', 'tree_003', 'tree_004', 'tree_005', 'tree_006', 'tree_007', 'tree_008'];
  const trees = Object.fromEntries(treeNames.map((n) => [n, []]));
  const farTrees = Object.fromEntries(treeNames.map((n) => [n, []]));
  const addTrees = (count, dMin, dMax, solid) => {
    for (let i = 0; i < count; i++) {
      const [x, z] = bandPoint(dMin, dMax);
      if (occupied.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < 4)) continue;
      const name = treeNames[Math.floor(rand() * treeNames.length)];
      const scale = (name < 'tree_004' ? 3.0 : 2.3) + rand() * 1.3;
      (solid ? trees : farTrees)[name].push(matrixAt(x, z, scale, rand() * Math.PI * 2));
      if (solid) {
        // seulement le tronc bloque (on peut longer les arbres de près)
        const y = getGroundHeight(x, z);
        const r = 0.16 * scale;
        colliders.push(new THREE.Box3(new THREE.Vector3(x - r, y - 1, z - r), new THREE.Vector3(x + r, y + 6 * scale, z + r)));
      }
    }
  };
  addTrees(640, FOREST_START, WORLD_HALF + 4, true); // forêt où l'on peut aller
  addTrees(420, WORLD_HALF + 4, 190, false); // forêt lointaine (décor, sans ombres)
  addTrees(10, SITE_HALF + 6, FOREST_START, true); // quelques arbres isolés en bordure
  for (const [name, list] of Object.entries(trees)) scatter(name, list, true);
  for (const [name, list] of Object.entries(farTrees)) scatter(name, list, false);

  // Jeunes arbres dans le sous-bois (sans collision : on passe à travers), pour une forêt plus touffue
  const saplings = { tree_001: [], tree_002: [], tree_003: [] };
  const sapNames = Object.keys(saplings);
  for (let i = 0; i < 420; i++) {
    const [x, z] = bandPoint(FOREST_START - 2, 110);
    if (occupied.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < 3.5)) continue;
    saplings[sapNames[Math.floor(rand() * sapNames.length)]].push(matrixAt(x, z, 0.9 + rand() * 0.8, rand() * Math.PI * 2));
  }
  for (const [name, list] of Object.entries(saplings)) scatter(name, list, false);

  // La montagne : un mur invisible au pied de la falaise, et de gros rochers pour l'habiller
  colliders.push(new THREE.Box3(new THREE.Vector3(-400, -5, MOUNTAIN_Z + 1.5), new THREE.Vector3(400, 80, 400)));
  const boulders = { stone_004: [], stone_005: [], stone_007: [], stone_009: [], stone_001: [] };
  const bNames = Object.keys(boulders);
  for (let i = 0; i < 90; i++) {
    const x = (rand() * 2 - 1) * 190;
    const z = MOUNTAIN_Z + 1 + rand() * 26;
    boulders[bNames[Math.floor(rand() * bNames.length)]].push(matrixAt(x, z, 0.35 + rand() * 0.6, rand() * Math.PI * 2, 0.6));
  }
  for (const [name, list] of Object.entries(boulders)) scatter(name, list, true, false);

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

  // ---------------------------------------------------------------- Lampes de chantier (déplaçables)
  // Quatre tours d'éclairage. Avec l'outil de construction (touche 2) on peut les démonter
  // (clic droit) et les reposer ailleurs (molette jusqu'à « Lampe », puis clic gauche).
  // Les lumières sont créées une fois pour toutes : on ne fait que les déplacer / les éteindre.
  const nightLights = []; // { light, base, holder } : éteintes le jour
  const workLights = [];
  const lampTemplate = template('flashlight_001');
  for (const [i, [x, z, lx, lz]] of [
    [-22, -22, -4, -6],
    [22, 22, 4, 6],
    [16, -20, 4, -6],
    [-18, 20, -4, 4],
  ].entries()) {
    const group = new THREE.Group();
    if (lampTemplate) {
      const model = lampTemplate.clone();
      model.position.set(0, 0, 0);
      model.rotation.set(0, 0, 0);
      model.traverse((m) => m.isMesh && (m.castShadow = m.receiveShadow = true));
      group.add(model);
    }
    const spot = makeSpot(group, {
      pos: new THREE.Vector3(0, 6.8, -0.75),
      target: new THREE.Vector3(0, 0, -13),
      color: NIGHT.floodColor,
      intensity: 110,
      distance: 45,
      angle: 0.75,
      shadow: i < 2,
      cone: 0.04,
    });
    spot.bulb.visible = false; // le modèle a déjà ses projecteurs
    scene.add(group);
    const lamp = { group, collider: new THREE.Box3(), stored: false, spot };
    lamp.moveTo = (px, pz, rotY) => {
      group.position.set(px, getGroundHeight(px, pz), pz);
      group.rotation.set(0, rotY, 0);
      group.updateMatrixWorld(true);
      lamp.collider.setFromCenterAndSize(new THREE.Vector3(px, group.position.y + 3.5, pz), new THREE.Vector3(1.2, 7, 1.2));
    };
    lamp.store = (on) => {
      lamp.stored = on;
      group.visible = !on;
      if (on) lamp.collider.makeEmpty();
    };
    // tournée vers le point (lx, lz) : l'avant de la lampe est son côté -Z
    lamp.moveTo(x, z, Math.atan2(x - lx, z - lz));
    group.children[0]?.traverse((o) => (o.userData.workLight = lamp)); // seulement le modèle (pas le faisceau)
    colliders.push(lamp.collider);
    workLights.push(lamp);
    nightLights.push({ ...spot, base: 110, lamp });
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
      const off = l.lamp?.stored;
      l.light.intensity = off ? 0 : l.base * night;
      l.holder.visible = !off && night > 0.05;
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
    workLights,
    lampTemplate,
    refreshLights: () => applyDaylight(),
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
