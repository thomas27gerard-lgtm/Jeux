import * as THREE from 'three';
import { createWorld, getGroundHeight } from './world.js';
import { Player } from './player.js';
import { loadAssets } from './assets.js';
import { Bulldozer, RoadRoller, TowerCrane, ReachStacker, Breaker, DumpTruck } from './vehicles.js';
import { Industry } from './industry.js';
import { BlockSystem } from './blocks.js';
import { Combat } from './combat.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// --- Rendu ---
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 600);

// L'"oreille" du joueur : les sons positionnels sont entendus depuis la caméra
const listener = new THREE.AudioListener();
camera.add(listener);

const overlay = document.getElementById('overlay');
const startEl = document.querySelector('#overlay .start');
const promptEl = document.getElementById('prompt');
const helpEl = document.getElementById('help');
const toastEl = document.getElementById('toast');
const posEl = document.getElementById('pos');

// --- Post-traitement : le "bloom" fait rayonner tout ce qui est très lumineux
// (néons, phares, gyrophares, lucioles…). Réglages : force, rayon, seuil.
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
// Sécurité : un pixel "infini" ou invalide (le ciel en produit parfois) rendrait tout l'écran noir avec le bloom
composer.addPass(
  new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
      void main() {
        vec4 c = texture2D(tDiffuse, vUv);
        if (any(isnan(c.rgb)) || any(isinf(c.rgb))) c.rgb = vec3(0.0);
        gl_FragColor = vec4(clamp(c.rgb, 0.0, 40.0), c.a);
      }`,
  })
);
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.85, 0.55, 1.0);
composer.addPass(bloom);
composer.addPass(new OutputPass());

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
});

let toastTimer = 0;
function toast(text) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
}

async function start() {
  // --- Chargement des modèles et des sons ---
  let assets;
  try {
    assets = await loadAssets((f) => (startEl.textContent = `Chargement… ${Math.round(f * 100)} %`));
  } catch (e) {
    startEl.innerHTML =
      `Impossible de charger les modèles 3D.<br><small>${e.message}<br>` +
      `Vérifie que les packs sont dans C:\\JEUX\\Asset 3D et C:\\JEUX\\Sound, puis relance le jeu.</small>`;
    throw e;
  }

  // --- Monde ---
  const world = createWorld(scene, renderer, assets);
  const { colliders } = world;

  // --- Blocs de béton "Lego" : une réserve de 12 blocs à côté de la grue ---
  const blocks = new BlockSystem(scene, colliders);
  for (let layer = 0; layer < 2; layer++) {
    for (const x of [8.4, 10.8, 13.2]) for (const z of [-1.8, -0.6]) blocks.spawn(x, z, 0);
  }

  // --- Engins ---
  const common = { listener, sounds: assets.sounds, scene };
  const bulldozer = new Bulldozer({ ...common, gltf: assets.models.bulldozer, position: new THREE.Vector3(-4, 0, 14), heading: 2.6 });
  const roller = new RoadRoller({ ...common, gltf: assets.models.roller, position: new THREE.Vector3(9, 0, 10), heading: -2.6 });
  const crane = new TowerCrane({
    ...common,
    gltf: assets.models.crane,
    position: new THREE.Vector3(0, 0, -14),
    heading: 0.5,
    scale: 1.6,
    liftables: world.liftables,
    blocks,
    colliders,
  });
  const stacker = new ReachStacker({
    ...common,
    gltf: assets.models.stacker,
    position: new THREE.Vector3(-13, 0, 5.5),
    heading: -Math.PI / 2,
    containers: world.containers,
    colliders,
  });
  // --- Chaîne de production : gisements → brise-roche → camion → fabrique de blocs ---
  const industry = new Industry({ scene, assets, colliders, blocks, listener });
  const breaker = new Breaker({ ...common, gltf: assets.models.breaker, position: new THREE.Vector3(-17, 0, -28), heading: Math.PI / 2 });
  breaker.industry = industry;
  const truck = new DumpTruck({ ...common, gltf: assets.models.truck, position: new THREE.Vector3(9, 0, 26), heading: -Math.PI / 2 });
  truck.onDelivered = (n) => toast(`${n} pierre${n > 1 ? 's' : ''} livrée${n > 1 ? 's' : ''} à la fabrique (3 pierres = 1 bloc)`);
  const vehicles = [bulldozer, roller, crane, stacker, breaker, truck];
  for (const v of vehicles) {
    scene.add(v.root);
    v.update(0, new Set(), colliders);
    colliders.push(v.collider);
  }

  // --- Ambiance sonore ---
  const ambience = new THREE.Audio(listener);
  if (assets.sounds.ambience_site) {
    ambience.setBuffer(assets.sounds.ambience_site);
    ambience.setLoop(true);
    ambience.setVolume(0.12);
  }
  // Le groupe électrogène ronronne (son positionnel : approche-toi pour l'entendre)
  if (world.generator && assets.sounds.engine_idle_2) {
    const hum = new THREE.PositionalAudio(listener);
    hum.setBuffer(assets.sounds.engine_idle_2);
    hum.setLoop(true);
    hum.setRefDistance(2.5);
    hum.setVolume(0.6);
    hum.setPlaybackRate(1.4);
    hum.position.y = 0.6;
    world.generator.add(hum);
    ambience.userData.hum = hum;
  }

  // --- Joueur ---
  const player = new Player(camera, document.body, colliders);
  player.position.set(0, getGroundHeight(0, 26), 26);
  scene.add(player.controls.object);

  let driving = null; // l'engin qu'on conduit (ou null si on marche)
  // --- Combat : clouteuse, vagues d'ennemis ---
  const bannerEl = document.getElementById('banner');
  const hpEl = document.querySelector('#vitals .fill');
  const ammoEl = document.querySelector('#vitals .ammo');
  const hurtEl = document.getElementById('hurt');
  const hud = {
    banner(title, sub) {
      bannerEl.firstElementChild.textContent = title;
      bannerEl.lastElementChild.textContent = sub;
      bannerEl.classList.toggle('wave', title.startsWith('VAGUE'));
    },
    update(c) {
      hpEl.style.width = `${Math.max(0, c.hp)}%`;
      ammoEl.innerHTML = c.reloading > 0 ? 'recharge…' : `${c.ammo} <small>clous</small>`;
      hurtEl.style.opacity = c.hurt;
    },
  };
  const combat = new Combat({ scene, camera, player, colliders, listener, hud, toast, crane, isDriving: () => !!driving });

  // --- Menu / verrouillage de la souris ---
  startEl.textContent = 'Clique pour jouer';
  overlay.classList.add('ready');
  overlay.addEventListener('click', () => {
    player.controls.lock();
    listener.context.resume();
    if (ambience.buffer && !ambience.isPlaying) {
      ambience.play();
      ambience.userData.hum?.play();
    }
  });
  player.controls.addEventListener('lock', () => overlay.classList.add('hidden'));
  player.controls.addEventListener('unlock', () => overlay.classList.remove('hidden'));

  // --- Conduite ---
  const orbit = { yaw: 0, pitch: 0.3, distance: 10 };

  function enter(v) {
    driving = v;
    v.enter();
    player.controls.enabled = false; // la souris tourne autour de l'engin au lieu de tourner la tête
    orbit.yaw = 0;
    orbit.pitch = v.camera.pitch;
    orbit.distance = v.camera.distance;
    helpEl.innerHTML = HELP[v.constructor.name];
    helpEl.classList.add('show');
    document.body.classList.add('driving');
  }

  function exit() {
    const v = driving;
    v.exit();
    driving = null;
    const p = v.exitPoint();
    player.position.set(p.x, getGroundHeight(p.x, p.z), p.z);
    player.velocity.set(0, 0, 0);
    // on regarde dans la direction de la caméra de conduite
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    camera.quaternion.setFromEuler(new THREE.Euler(0, Math.atan2(-dir.x, -dir.z), 0, 'YXZ'));
    player.controls.enabled = true;
    helpEl.classList.remove('show');
    document.body.classList.remove('driving');
  }

  addEventListener('keydown', (e) => {
    if (!player.locked || e.repeat) return;
    if (e.code === 'KeyE') {
      if (driving) exit();
      else {
        const v = nearestVehicle();
        if (v) enter(v);
      }
    }
    if (e.code === 'Space' && driving === crane) toast(crane.toggleGrab());
    if (e.code === 'Space' && driving === stacker) toast(stacker.toggleGrab());
    if (e.code === 'Space' && driving === truck) {
      const msg = truck.dump(industry);
      if (msg) toast(msg);
    }
    if (e.code === 'KeyX' && driving) {
      if (driving.engineOn) driving.stopEngine();
      else driving.enter();
    }
  });

  addEventListener('mousemove', (e) => {
    if (!driving || !player.locked) return;
    orbit.yaw -= e.movementX * 0.0025;
    orbit.pitch = THREE.MathUtils.clamp(orbit.pitch + e.movementY * 0.0025, -0.1, 1.3);
  });
  addEventListener('wheel', (e) => {
    if (!driving) return;
    orbit.distance = THREE.MathUtils.clamp(orbit.distance * (e.deltaY > 0 ? 1.1 : 0.9), 4, 60);
  });

  function nearestVehicle() {
    let best = null;
    let bestD = 2.5;
    for (const v of vehicles) {
      const d = v.distanceTo(player.position);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  // Caméra "à la 3e personne" derrière l'engin
  const target = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  function updateDriveCamera(dt) {
    const v = driving;
    v.cameraTarget(target);
    // la grue : la caméra suit la flèche ; les engins : la caméra est derrière
    const base = v === crane ? v.heading + v.slew + Math.PI + 0.35 : v.heading + Math.PI;
    const yaw = base + orbit.yaw;
    const cp = Math.cos(orbit.pitch);
    camPos.set(Math.sin(yaw) * cp, Math.sin(orbit.pitch), Math.cos(yaw) * cp).multiplyScalar(orbit.distance).add(target);
    camPos.y = Math.max(camPos.y, getGroundHeight(camPos.x, camPos.z) + 0.8);
    camera.position.lerp(camPos, 1 - Math.exp(-dt * 10));
    camera.lookAt(target);
    player.position.copy(v.root.position);
  }

  // --- Boucle de jeu ---
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    for (const v of vehicles) v.update(dt, player.keys, colliders);
    industry.update(dt, [truck]);

    if (driving) updateDriveCamera(dt);
    else player.update(dt);
    combat.update(dt);
    combat.applyShake(dt);

    // Message "Appuie sur E"
    if (driving) {
      promptEl.textContent = `E : descendre ${driving.label.replace(/^le /, "du ").replace(/^la /, "de la ")}`;
      promptEl.classList.add('show');
    } else {
      const v = player.locked && nearestVehicle();
      promptEl.textContent = v ? `E : monter dans ${v.label}` : '';
      promptEl.classList.toggle('show', !!v);
    }

    world.update(player.position, clock.elapsedTime);
    const p = player.position;
    posEl.textContent = `${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`;
    composer.render();
  });

  // Accès pratique depuis la console du navigateur (F12) pour déboguer
  window.game = { combat, industry, blocks, scene, camera, player, vehicles, renderer, enter, exit, world, composer, bloom };
}

const HELP = {
  Bulldozer: `<b>Bulldozer</b><br>Z / S : avancer / reculer<br>Q / D : tourner (même sur place)<br>R / F : monter / baisser la lame<br>X : couper / démarrer le moteur<br>Souris : tourner la caméra · Molette : zoom`,
  RoadRoller: `<b>Rouleau compresseur</b><br>Z / S : avancer / reculer<br>Q / D : tourner<br>X : couper / démarrer le moteur<br>Souris : tourner la caméra · Molette : zoom`,
  ReachStacker: `<b>Porte-conteneurs</b><br>Z / S : avancer / reculer<br>Q / D : tourner<br>R / F : monter / baisser la flèche<br>T / G : allonger / rentrer la flèche<br>Espace : prendre / poser un conteneur<br>X : couper / démarrer le moteur<br>Souris : tourner la caméra · Molette : zoom`,
  Breaker: `<b>Brise-roche</b><br>Z / S : avancer / reculer<br>Q / D : tourner<br>R / F : lever / baisser le bras<br>Espace (maintenu) : taper avec le marteau<br>Tape sur les rochers violets pour détacher des pierres<br>X : couper / démarrer le moteur`,
  DumpTruck: `<b>Camion benne</b><br>Z / S : avancer / reculer<br>Q / D : tourner<br>Passe à côté des pierres : elles sautent dans la benne<br>Espace : vider la benne (dans le cercle orange de la fabrique)<br>X : couper / démarrer le moteur`,
  TowerCrane: `<b>Grue</b><br>Q / D : tourner la flèche<br>Z / S : avancer / reculer le chariot<br>R / F : monter / descendre le crochet<br>Espace : accrocher / lâcher un bloc ou une palette<br>La grue gagne un étage à chaque vague repoussée<br>X : couper / démarrer le moteur<br>Souris : tourner la caméra · Molette : zoom`,
};

start();
