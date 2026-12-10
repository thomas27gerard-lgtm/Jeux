import * as THREE from 'three';
import { createWorld, getGroundHeight } from './world.js';
import { Player } from './player.js';
import { loadAssets } from './assets.js';
import { Net } from './net.js';
import { setupMultiplayer } from './multiplayer.js';
import { Loader, RoadRoller, TowerCrane, ReachStacker, Breaker, DumpTruck, Grapple } from './vehicles.js';
import { Industry } from './industry.js';
import { BlockSystem } from './blocks.js';
import { Combat } from './combat.js';
import { Tracks } from './tracks.js';
import { BuildTool } from './build.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// --- Rendu ---
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); // au-delà, beaucoup plus lourd pour peu de différence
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
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.45, 0.4, 1.4);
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

  // --- Blocs de béton "Lego" : une réserve de 16 blocs à côté de la grue ---
  const blocks = new BlockSystem(scene, colliders, { listener, sounds: assets.sounds });
  for (let layer = 0; layer < 2; layer++) {
    for (const x of [9.6, 14.4]) for (const z of [-3.6, -1.2, 1.2, 3.6]) blocks.spawn(x, z, 0);
  }

  // --- Engins ---
  const common = { listener, sounds: assets.sounds, scene };
  const bulldozer = new Loader({ ...common, gltf: assets.models.loader, position: new THREE.Vector3(-4, 0, 14), heading: 2.6 }); // le chariot télescopique (remplace le bulldozer)
  bulldozer.blocks = blocks;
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
  bulldozer.stones = industry.stones; // fourches baissées, il pousse les morceaux de rocher
  const breaker = new Breaker({ ...common, gltf: assets.models.breaker, position: new THREE.Vector3(-17, 0, -28), heading: Math.PI / 2 });
  breaker.industry = industry;
  const truck = new DumpTruck({ ...common, gltf: assets.models.truck, position: new THREE.Vector3(9, 0, 26), heading: -Math.PI / 2 });
  truck.onDelivered = (n) => toast(`${n} pierre${n > 1 ? 's' : ''} livrée${n > 1 ? 's' : ''} à la fabrique (3 pierres = 1 bloc)`);
  // la pelle à grappin : elle attrape les morceaux de rocher et les met dans le camion
  const grapple = new Grapple({ ...common, gltf: assets.models.grapple, position: new THREE.Vector3(-12, 0, -18), heading: Math.PI });
  grapple.industry = industry;
  grapple.trucks = [truck];
  const vehicles = [bulldozer, roller, crane, stacker, breaker, truck, grapple];
  // traces au sol : largeur des roues / chenilles de chaque engin
  const tracks = new Tracks(scene);
  for (const v of [bulldozer, roller, stacker, breaker, truck]) {
    const [x0, x1, z0, z1] = v.footprint();
    v.trackMarks = { halfWidth: (x1 - x0) * 0.36, width: v === roller ? 0.9 : 0.5, axles: [z0 * 0.55], treads: false };
  }
  roller.trackMarks.halfWidth = 0; // le rouleau fait une seule large bande lisse
  roller.trackMarks.width = 1.8;
  for (const v of vehicles) {
    scene.add(v.root);
    v.update(0, new Set(), colliders);
    colliders.push(...v.bodyBoxes);
  }

  // --- Musique d'ambiance : calme pendant le travail, rapide pendant la vague ---
  const music = {};
  for (const [k, name, vol] of [
    ['prep', 'music_work', 0.32],
    ['wave', 'music_wave', 0.38],
  ]) {
    const a = new THREE.Audio(listener);
    if (assets.sounds[name]) {
      a.setBuffer(assets.sounds[name]);
      a.setLoop(true);
      a.setVolume(0);
    }
    music[k] = { audio: a, max: vol, level: 0 };
  }
  function updateMusic(dt, phase) {
    for (const [k, m] of Object.entries(music)) {
      if (!m.audio.buffer || !musicStarted) continue;
      const target = k === phase ? m.max : 0;
      m.level += Math.sign(target - m.level) * Math.min(Math.abs(target - m.level), dt * 0.25);
      if (m.level > 0.001 && !m.audio.isPlaying) m.audio.play();
      if (m.level <= 0.001 && m.audio.isPlaying) m.audio.pause();
      m.audio.setVolume(m.level);
    }
  }
  let musicStarted = false;

  // --- Joueur ---
  const player = new Player(camera, document.body, colliders);
  player.position.set(0, getGroundHeight(0, 26), 26);
  scene.add(player.controls.object);

  let driving = null; // l'engin qu'on conduit (ou null si on marche)
  // --- Combat : lance-pieux, vagues d'ennemis ---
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
      ammoEl.innerHTML = !c.equipped ? '' : c.reloading > 0 ? 'recharge…' : `${c.ammo} <small>pieux</small>`;
      hurtEl.style.opacity = c.hurt;
    },
  };
  const combat = new Combat({ scene, camera, player, colliders, listener, hud, toast, crane, world, sounds: assets.sounds, isDriving: () => !!driving });
  // la caméra tremble un peu quand un gros bloc tombe près de nous
  blocks.onLanded = (o, s) => (combat.shake = Math.max(combat.shake, (0.05 + s * 0.1) / Math.max(1, o.position.distanceTo(camera.position) / 8)));
  blocks.onBroken = (p) => {
    combat.shake = Math.max(combat.shake, 0.2 / Math.max(1, p.distanceTo(camera.position) / 8));
    toast('Le bloc s’est cassé : il était lâché de trop haut !');
  };

  // --- Outil de construction (touche 2) ---
  const build = new BuildTool({ scene, camera, player, blocks, colliders, toast, hud, world, isBusy: () => !!driving });
  const toolbarEl = document.getElementById('toolbar');
  function equip(tool) {
    build.active = tool === 2;
    combat.equipped = tool === 1;
    combat.firing = false;
    toolbarEl.classList.toggle('build', build.active);
  }
  equip(1);

  // --- Partie à 2 : si le serveur de partie tourne, on s'y connecte (sinon on joue seul) ---
  const net = new Net();
  const mp = setupMultiplayer({ net, scene, player, camera, vehicles, blocks, combat, crane, industry, world, toast, getDriving: () => driving });
  net.connect().then(async (ok) => {
    if (!ok) return;
    // chez l'hôte : le code à donner à son ami, affiché en haut à droite
    try {
      const { code } = await (await fetch('/code')).json();
      if (code) {
        const el = document.createElement('div');
        el.id = 'party-code';
        el.innerHTML = `Code de la partie<b>${code}</b>`;
        el.style.cssText = 'position:fixed;top:12px;right:14px;z-index:5;background:rgba(10,12,18,.75);border:2px solid #f2a516;border-radius:10px;padding:6px 14px;color:#ccc;font:13px system-ui;text-align:center;pointer-events:none';
        el.querySelector('b').style.cssText = 'display:block;color:#f2a516;font-size:26px;letter-spacing:6px';
        document.body.appendChild(el);
      }
    } catch {
      /* pas de code (invité, ou jeu lancé sans serveur) */
    }
    toast(net.isHost ? 'Partie ouverte : un ami peut te rejoindre avec le même lien !' : 'Tu as rejoint la partie de ton ami !');
  });

  // --- Menu / verrouillage de la souris ---
  startEl.textContent = 'Clique pour jouer';
  overlay.classList.add('ready');
  overlay.addEventListener('click', () => {
    player.controls.lock();
    listener.context.resume();
    musicStarted = true;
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
    // (on reconnaît l'engin à sa classe : le nom des classes peut changer dans la version finale)
    helpEl.innerHTML = HELP[Object.entries({ Loader, RoadRoller, TowerCrane, ReachStacker, Breaker, DumpTruck, Grapple }).find(([, C]) => v instanceof C)?.[0]] ?? '';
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
        if (combat.nearButton(player.position)) combat.startWave();
        else {
          const v = nearestVehicle();
          if (v) enter(v);
        }
      }
    }
    if (e.code === 'Space' && driving === crane) toast(crane.toggleGrab());
    if (e.code === 'Space' && driving === bulldozer) toast(bulldozer.toggleGrab());
    if (e.code === 'Space' && driving === grapple) toast(grapple.toggleGrab());
    if (e.code === 'Space' && driving === stacker) toast(stacker.toggleGrab());
    if (e.code === 'Space' && driving === truck) {
      const msg = truck.dump(industry);
      if (msg) toast(msg);
    }
    if (e.code === 'KeyL' && driving) toast(driving.toggleLights());
    if (e.code === 'Digit1' || e.code === 'Numpad1') equip(1);
    if (e.code === 'Digit2' || e.code === 'Numpad2') equip(2);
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
      if (mp.isTaken(v)) continue; // l'autre joueur est dedans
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
    mp.update(dt);
    industry.update(dt, [truck]);
    tracks.update(dt, vehicles);

    if (driving) updateDriveCamera(dt);
    else player.update(dt);
    combat.update(dt);
    // aperçu (fantôme vert / rouge) de l'endroit où le bloc tenu va se poser
    blocks.preview(driving?.load?.userData?.isBlock ? driving.load : null, dt);
    blocks.update(dt);
    updateMusic(dt, combat.phase);
    build.update();
    toolbarEl.querySelector('.pieces').textContent = build.hudText();
    combat.applyShake(dt);

    // Message "Appuie sur E"
    if (driving) {
      promptEl.textContent = `E : descendre ${driving.label.replace(/^le /, "du ").replace(/^la /, "de la ")}`;
      promptEl.classList.add('show');
    } else {
      const button = player.locked && combat.nearButton(player.position);
      const v = !button && player.locked && nearestVehicle();
      promptEl.textContent = button ? `E : lancer la vague ${combat.wave + 1}` : v ? `E : monter dans ${v.label}` : '';
      promptEl.classList.toggle('show', !!(v || button));
    }

    world.update(player.position, clock.elapsedTime, dt);
    // le jour, le ciel est très lumineux : on réduit le halo (bloom) pour éviter l'éblouissement
    bloom.strength = THREE.MathUtils.lerp(0.45, 0.06, world.daylight);
    bloom.threshold = THREE.MathUtils.lerp(1.4, 6, world.daylight);
    const p = player.position;
    posEl.textContent = `${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`;
    composer.render();
  });

  // Accès pratique depuis la console du navigateur (F12) pour déboguer
  window.game = { net, mp, build, assets, combat, industry, blocks, scene, camera, player, vehicles, renderer, enter, exit, world, composer, bloom };
}

const HELP = {
  Grapple: `<b>Pelle à grappin</b><br>Z / S : avancer / reculer<br>Q / D : tourner<br>R / F : lever / baisser le bras<br>Espace : fermer la pince sur un morceau de rocher / la rouvrir pour le lâcher<br>Lâche le rocher au-dessus de la benne du camion, ou dans le cercle orange de la fabrique<br>L : phares · Souris : caméra · Molette : zoom`,
  Loader: `<b>Chariot télescopique</b><br>Z / S : avancer / reculer<br>Q / D : tourner<br>R / F : lever / baisser le bras<br>Espace : attraper / poser un bloc (fourches baissées, tout contre le bloc)<br>Fourches baissées et vides : pousse les morceaux de rocher (jusqu’au cercle orange de la fabrique)<br>L : allumer / éteindre les phares<br>Souris : tourner la caméra · Molette : zoom`,
  RoadRoller: `<b>Rouleau compresseur</b><br>Z / S : avancer / reculer<br>Q / D : tourner<br>L : allumer / éteindre les phares<br>Souris : tourner la caméra · Molette : zoom`,
  ReachStacker: `<b>Porte-conteneurs</b><br>Z / S : avancer / reculer<br>Q / D : tourner<br>R / F : monter / baisser la flèche<br>T / G : allonger / rentrer la flèche<br>Espace : prendre / poser un conteneur<br>L : allumer / éteindre les phares<br>Souris : tourner la caméra · Molette : zoom`,
  Breaker: `<b>Brise-roche</b><br>Z / S : avancer / reculer<br>Q / D : tourner<br>R / F : lever / baisser le bras<br>Espace (maintenu) : taper avec le marteau<br>Tape sur les rochers violets pour détacher des pierres<br>L : allumer / éteindre les phares`,
  DumpTruck: `<b>Camion benne</b><br>Z / S : avancer / reculer<br>Q / D : tourner<br>Passe à côté des pierres : elles sautent dans la benne<br>Espace : vider la benne (dans le cercle orange de la fabrique)<br>L : allumer / éteindre les phares`,
  TowerCrane: `<b>Grue</b><br>Q / D : tourner la flèche<br>Z / S : avancer / reculer le chariot<br>R / F : monter / descendre le crochet<br>Espace : accrocher / lâcher un bloc ou une palette<br>T : tourner le bloc accroché d’un quart de tour<br>Descends le bloc presque au sol avant de le lâcher (fantôme vert) : lâché de trop haut (fantôme rouge), il se casse !<br>La grue gagne un étage à chaque vague repoussée<br>L : allumer / éteindre les phares<br>Souris : tourner la caméra · Molette : zoom`,
};

start();
