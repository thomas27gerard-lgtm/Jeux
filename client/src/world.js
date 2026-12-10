import * as THREE from 'three';

// Taille du terrain (en mètres). Le joueur ne peut pas sortir de cette zone.
export const WORLD_SIZE = 200;
export const WORLD_HALF = WORLD_SIZE / 2 - 2;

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

// Hauteur du sol à une position (x, z). Collines douces, zone centrale plate.
export function getGroundHeight(x, z) {
  const hills =
    Math.sin(x * 0.05) * Math.cos(z * 0.04) * 2.5 +
    Math.sin(x * 0.013 + 1.7) * Math.sin(z * 0.017 + 0.3) * 4 +
    Math.sin((x + z) * 0.11) * 0.3;
  // On aplatit le centre (le "chantier") pour avoir une zone de départ propre.
  const d = Math.sqrt(x * x + z * z);
  const flat = THREE.MathUtils.smoothstep(d, 18, 40);
  return hills * flat;
}

function makeCrateTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#9a6b3a';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#5e3d1c';
  g.lineWidth = 10;
  g.strokeRect(5, 5, 118, 118);
  g.lineWidth = 8;
  g.beginPath();
  g.moveTo(8, 8);
  g.lineTo(120, 120);
  g.stroke();
  for (let i = 0; i < 6; i++) {
    g.fillStyle = 'rgba(0,0,0,0.08)';
    g.fillRect(0, i * 22, 128, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStripeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#f5b400';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#222';
  for (let i = -64; i < 128; i += 32) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 16, 0);
    g.lineTo(i + 16 + 64, 64);
    g.lineTo(i + 64, 64);
    g.closePath();
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Construit le monde : lumière, ciel, terrain et obstacles.
 * Retourne la liste des "colliders" (boîtes) contre lesquelles le joueur bute.
 */
export function createWorld(scene) {
  const colliders = [];
  const rand = mulberry32(12345);

  // --- Ciel et lumière ---
  scene.background = new THREE.Color(0x9fd3ff);
  scene.fog = new THREE.Fog(0x9fd3ff, 60, 180);

  scene.add(new THREE.HemisphereLight(0xdff3ff, 0x5a4a30, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(40, 80, 25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const s = 70;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 200 });
  scene.add(sun);

  // --- Terrain ---
  const segments = 120;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = [];
  const grass = new THREE.Color(0x5f9e3a);
  const dirt = new THREE.Color(0xa07a4a);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getGroundHeight(x, z);
    pos.setY(i, y);
    // Terre au centre (chantier), herbe autour, avec un peu de variation.
    const d = Math.sqrt(x * x + z * z);
    const t = THREE.MathUtils.smoothstep(d, 22, 34);
    tmp.copy(dirt).lerp(grass, t);
    const n = (rand() - 0.5) * 0.06;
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

  // --- Obstacles ---
  const crateMat = new THREE.MeshStandardMaterial({ map: makeCrateTexture(), roughness: 0.9 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x9a9a95, roughness: 1 });
  const stripeMat = new THREE.MeshStandardMaterial({ map: makeStripeTexture(), roughness: 0.7 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f7a32, roughness: 1, flatShading: true });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x7d7468, roughness: 1, flatShading: true });

  // Ajoute un bloc solide posé sur le sol.
  // yOffset permet d'empiler un bloc sur un autre.
  function addBlock(x, z, w, h, d, material, yOffset = 0) {
    const y = getGroundHeight(x, z) + yOffset;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    mesh.updateMatrixWorld();
    colliders.push(new THREE.Box3().setFromObject(mesh));
    return mesh;
  }

  // Caisses empilées autour du chantier
  for (let i = 0; i < 14; i++) {
    const a = rand() * Math.PI * 2;
    const r = 8 + rand() * 18;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const size = 1 + rand() * 0.6;
    addBlock(x, z, size, size, size, crateMat);
    if (rand() < 0.4) {
      // une deuxième caisse par-dessus
      addBlock(x, z, size * 0.8, size * 0.8, size * 0.8, crateMat, size);
    }
  }

  // Blocs de béton (murets) qu'on peut escalader en sautant
  const walls = [
    [12, 0, 6, 1.2, 1.5],
    [-10, 12, 1.5, 1.2, 8],
    [0, -14, 10, 1.2, 1.5],
    [-16, -6, 1.5, 2.2, 6],
  ];
  for (const [x, z, w, h, d] of walls) addBlock(x, z, w, h, d, concreteMat);

  // Barrières de chantier rayées jaune/noir
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3;
    addBlock(Math.cos(a) * 30, Math.sin(a) * 30, 3, 1, 0.4, stripeMat);
  }

  // Une grande plateforme avec des marches pour monter dessus
  addBlock(20, 18, 8, 3, 8, concreteMat);
  addBlock(14.5, 18, 1, 1, 3, concreteMat);
  addBlock(15.5, 18, 1, 2, 3, concreteMat);

  // Arbres et rochers dans la zone d'herbe
  for (let i = 0; i < 60; i++) {
    const a = rand() * Math.PI * 2;
    const r = 40 + rand() * 50;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = getGroundHeight(x, z);
    if (rand() < 0.7) {
      const h = 2 + rand() * 1.5;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, h, 6), trunkMat);
      trunk.position.set(x, y + h / 2, z);
      const leaves = new THREE.Mesh(new THREE.ConeGeometry(1.6 + rand(), 3.5 + rand() * 2, 7), leafMat);
      leaves.position.set(x, y + h + 1.5, z);
      for (const m of [trunk, leaves]) {
        m.castShadow = m.receiveShadow = true;
        scene.add(m);
      }
      // Collision seulement sur le tronc
      colliders.push(
        new THREE.Box3(new THREE.Vector3(x - 0.35, y - 1, z - 0.35), new THREE.Vector3(x + 0.35, y + h + 4, z + 0.35))
      );
    } else {
      const rs = 0.8 + rand() * 1.4;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rs, 0), rockMat);
      rock.position.set(x, y + rs * 0.4, z);
      rock.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      rock.castShadow = rock.receiveShadow = true;
      scene.add(rock);
      rock.updateMatrixWorld();
      const box = new THREE.Box3().setFromObject(rock);
      box.expandByScalar(-rs * 0.2);
      colliders.push(box);
    }
  }

  return { colliders };
}
