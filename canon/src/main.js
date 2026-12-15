import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { FOG, installHeightFog } from './fog.js';
import { createSky, MOON_DIR } from './sky.js';
import { WORLD, LANDMARKS, heightAt, toGrid, plateauHeight, riverInfo, inWater, surfaceHeight, RIVER_W } from './world.js';
import { createTerrain, createForest, createVillage, createLanterns, createCampfire, TrunkGrid, windUniforms } from './environment.js';
import { Halos, createMushrooms, createFireflies, createSearchlight, lightUniforms, makeBeam } from './lights.js';
import { createLandmarks } from './landmarks.js';
import { Particles, spawnSmoke, spawnFire, spawnSparks, rand } from './particles.js';
import { Cannon, MAX_AMMO, typedShell } from './cannon.js';
import { GRAVITY, SHELLS, SHELL_IDS, deg } from './ballistics.js';
import { Quad } from './quad.js';
import { Monster } from './monster.js';
import { Character, walkHeight } from './player.js';
import { Flyers, Crawlers } from './enemies.js';
import { initAudio, updateListener, boom, beep, clank, Loop, radioCrackle, Music, setVolumes } from './audio.js';
import { PaperMap } from './papermap.js';
import { createBunker, FiringTable } from './bunker.js';
import { createRiver } from './river.js';
import { Craters, Tracks, Flares, SmokeColumns, Shockwaves, SkyLife } from './fxextra.js';
import { Net } from './net.js';
import { Voice } from './voice.js';
import { settings, createSettingsMenu } from './settings.js';
import { loadTextures, loadGLB, upgradeForest, createUndergrowth, applyGroundTextures } from './assets.js';

installHeightFog();

// ---------------------------------------------------------------------------
// Rendu
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(FOG.color, FOG.density);
scene.background = FOG.color.clone();
const BASE_FOV = 68;
const camera = new THREE.PerspectiveCamera(BASE_FOV, window.innerWidth / window.innerHeight, 0.05, 6000);
scene.add(camera);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.75, 0.55, 0.82);
composer.addPass(bloom);
composer.addPass(new OutputPass());

scene.add(new THREE.HemisphereLight('#4a5c94', '#1c1512', 1.1));
const moon = new THREE.DirectionalLight('#9fb2ea', 0.9);
moon.position.copy(MOON_DIR).multiplyScalar(500); scene.add(moon);
const sky = createSky(); scene.add(sky.mesh);
const skyLife = new SkyLife(sky);

// ---------------------------------------------------------------------------
// Monde
const textures = loadTextures(renderer);
const terrainMesh = createTerrain(); scene.add(terrainMesh);
applyGroundTextures(terrainMesh, textures);
const forest = createForest(); scene.add(forest.group);
const pineLOD = upgradeForest(forest, scene);
const undergrowth = createUndergrowth(scene);
const extraColliders = [];
for (const l of LANDMARKS) {
  const r = { bigtree: 3.6, tower: 4.4, mill: 4.2, cabin: 4.4 }[l.type];
  if (r) extraColliders.push([l.x, l.z, r]);
}
const village = createVillage(); scene.add(village.group);
village.houses.forEach((h) => extraColliders.push([h.position.x, h.position.z, 3.8]));
const lanterns = createLanterns(); scene.add(lanterns.group);
const campfire = createCampfire(); scene.add(campfire.group);

const halos = new Halos(scene);
lanterns.positions.forEach((p) => halos.add(p, '#ffb35c', 9, 0.12));
village.houses.forEach((h) => halos.add(h.position.clone().add(new THREE.Vector3(0, 2.5, 0)), '#ffa64d', 16, 0.05));
halos.add(campfire.group.position.clone().add(new THREE.Vector3(0, 1.2, 0)), '#ff8a3a', 14, 0.35);
const landmarks = createLandmarks(scene, halos);
createMushrooms(scene, halos);
createFireflies(scene);
const searchlight = createSearchlight(scene, halos);
const river = createRiver(scene, loadGLB);
extraColliders.push(...river.logColliders);

const C = WORLD.cannon;
const RACK = new THREE.Vector3(C.x - 6, walkHeight(C.x - 6, C.z + 13), C.z + 13);
const bunker = createBunker(scene, halos, textures);
const rackGroup = buildRifleRack(); scene.add(rackGroup);
// balise verticale au-dessus de la colline : on la voit de la forêt pour s'orienter
const beacon = makeBeam({ length: 260, radius: 0.9, color: '#ffcf8a', opacity: 0.16 });
beacon.rotation.x = -Math.PI / 2; beacon.position.set(C.x + 10, plateauHeight(), C.z + 6); scene.add(beacon);
const trunkGrid = new TrunkGrid([...forest.trunks, ...extraColliders]);
halos.build();

const lightSpots = [...lanterns.positions, ...landmarks.lightSpots, bunker.pos.clone().add(new THREE.Vector3(5.6, 2.8, 0))];
const lampPool = [];
for (let i = 0; i < 6; i++) { const l = new THREE.PointLight('#ffb35c', 0, 28, 1.8); scene.add(l); lampPool.push(l); }
let lampTimer = 0;
function updateLampPool(dt, from) {
  lampTimer -= dt; if (lampTimer > 0) return; lampTimer = 0.4;
  const sorted = lightSpots.map((p) => [p, p.distanceToSquared(from)]).sort((a, b) => a[1] - b[1]);
  lampPool.forEach((l, i) => { const s = sorted[i]; if (!s) { l.intensity = 0; return; } l.position.copy(s[0]); l.intensity = 90; });
}

// Effets
const smoke = new Particles(scene, { max: 6000 });
const glow = new Particles(scene, { max: 3500, additive: true });
let shakeAmt = 0;
const fx = {
  smoke, glow,
  shake: (a) => { shakeAmt = Math.min(2, shakeAmt + a); },
  spawnShell: (pos, vel, spec) => spawnShell(pos, vel, spec),
  listener: () => camera.position,
  onShot: (m, dir, charge) => onCannonShot(m, dir, charge),
};
const craters = new Craters(scene);
const tracks = new Tracks(scene, trunkGrid);
const flares = new Flares(scene, halos);
const smokeCols = new SmokeColumns();
const shockwaves = new Shockwaves(scene);
const paper = new PaperMap();

const cannon = new Cannon(scene, fx);
const quad = new Quad(scene, fx, trunkGrid);
const monster = new Monster(scene, fx);
monster.onStep = (p, h, side) => { tracks.step(p, h, side); };
const flyers = new Flyers(scene, fx);
const crawlers = new Crawlers(scene, fx);
const table = new FiringTable(paper, cannon, (sol) => noteSolution(sol));

// ---------------------------------------------------------------------------
// Les 4 personnages (un par joueur ; en solo on passe de l'un à l'autre avec Tab)
const SLOTS = [
  { name: 'Joueur bleu', color: '#3a6ea5', icon: '🔵' },
  { name: 'Joueur vert', color: '#4a9a5a', icon: '🟢' },
  { name: 'Joueur rouge', color: '#a5553a', icon: '🔴' },
  { name: 'Joueur jaune', color: '#b59a3a', icon: '🟡' },
];
const START = [
  () => ({ x: C.x - 2, z: C.z + 11 }),
  () => ({ x: C.x + 2, z: C.z + 11 }),
  () => ({ x: C.x + 6, z: C.z + 10 }),
  () => ({ x: C.x - 6, z: C.z + 9 }),
];
const chars = SLOTS.map((s, i) => { const p = START[i](); const c = new Character(scene, { name: s.name, color: s.color, x: p.x, z: p.z, yaw: 0 }); c.slot = i; c.heldType = null; c.litT = 0; c.ptt = false; return c; });

const net = new Net();
let mySlot = 2;
const me = () => chars[mySlot];
const posOf = (c) => (c.mode === 'quad' ? quad.pos : c.pos);
const occupied = (i) => net.solo || net.roster.some((p) => p.slot === i && p.online);
const owned = (c) => net.solo || c.slot === net.slot;

// demandes au « chef » de partie (l'hôte) : qui conduit le quad, qui est au canon, qui a le fusil
const claims = { quadD: -1, quadP: -1, seat: -1, rifle: -1, light: -1 };
const lightCtl = { yaw: 0, pitch: -0.16, on: true };
let pending = null;

function buildRifleRack() {
  const g = new THREE.Group(); g.position.copy(RACK);
  const wood = new THREE.MeshLambertMaterial({ color: '#5a3c28', flatShading: true });
  for (const sx of [-0.6, 0.6]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.4, 0.1), wood); leg.position.set(sx, 0.7, 0); g.add(leg); }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.1), wood); bar.position.y = 1.2; g.add(bar);
  const r = rifleModel(1.2); r.rotation.set(-1.3, 0, 0); r.position.set(0, 0.7, 0.1); g.add(r);
  g.userData.rifle = r;
  return g;
}

// Fusil de précision : crosse, canon, lunette, culasse mobile et chargeur
function rifleModel(scale = 1) {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: '#7a4b2a', roughness: 0.55 });
  const metal = new THREE.MeshStandardMaterial({ color: '#2d3133', metalness: 0.8, roughness: 0.35 });
  const glass = new THREE.MeshBasicMaterial({ color: '#4a7fb0' });
  const add = (geo, mat, x, y, z, rx = 0, parent = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; parent.add(m); return m; };
  add(new THREE.BoxGeometry(0.07, 0.13, 0.62), wood, 0, -0.03, 0.12);
  add(new THREE.BoxGeometry(0.06, 0.2, 0.26), wood, 0, -0.09, 0.5);
  add(new THREE.BoxGeometry(0.05, 0.12, 0.08), wood, 0, -0.12, 0.2, -0.4); // poignée
  add(new THREE.CylinderGeometry(0.017, 0.022, 0.95, 10), metal, 0, 0.03, -0.6, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 10), metal, 0, 0.03, -1.07, Math.PI / 2); // frein de bouche
  add(new THREE.BoxGeometry(0.06, 0.07, 0.3), metal, 0, 0.04, 0.02); // boîtier
  // lunette
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.34, 12), metal, 0, 0.13, -0.02, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.042, 0.032, 0.07, 12), metal, 0, 0.13, -0.21, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.038, 0.03, 0.06, 12), metal, 0, 0.13, 0.17, Math.PI / 2);
  add(new THREE.CircleGeometry(0.03, 12), glass, 0, 0.13, 0.201);
  for (const z of [-0.08, 0.08]) add(new THREE.BoxGeometry(0.02, 0.06, 0.03), metal, 0, 0.09, z);
  // culasse mobile (levier sur le côté droit)
  const bolt = new THREE.Group(); bolt.position.set(0.035, 0.06, 0.12); g.add(bolt);
  add(new THREE.CylinderGeometry(0.012, 0.012, 0.09, 6), metal, 0.045, 0, 0, 0, bolt).rotation.z = Math.PI / 2;
  add(new THREE.SphereGeometry(0.02, 8, 6), metal, 0.09, 0, 0, 0, bolt);
  // chargeur
  const mag = add(new THREE.BoxGeometry(0.045, 0.11, 0.09), metal, 0, -0.1, -0.06);
  g.userData.bolt = bolt; g.userData.mag = mag;
  g.scale.setScalar(scale);
  return g;
}

// Objets tenus en main (vue à la 1re personne)
const viewModels = {
  sniper: (() => { const r = rifleModel(1); r.position.set(0.22, -0.22, -0.45); return r; })(),
  scope: (() => {
    const g = new THREE.Group();
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.4), new THREE.MeshStandardMaterial({ color: '#c8a35a', metalness: 0.8, roughness: 0.3, side: THREE.DoubleSide }));
    dish.rotation.x = Math.PI / 2; g.add(dish);
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 6), new THREE.MeshStandardMaterial({ color: '#333' })); antenna.rotation.x = Math.PI / 2; antenna.position.z = -0.1; g.add(antenna);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.06), new THREE.MeshStandardMaterial({ color: '#3a2a20' })); handle.position.set(0, -0.14, 0.12); g.add(handle);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.07), new THREE.MeshBasicMaterial({ color: '#6fd1ff' })); screen.position.set(0, 0.0, 0.17); g.add(screen);
    g.scale.setScalar(0.7); g.position.set(0.3, -0.26, -0.6); g.userData.screen = screen;
    return g;
  })(),
  compass: (() => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 20), new THREE.MeshStandardMaterial({ color: '#b8893b', metalness: 0.8, roughness: 0.3 })); g.add(body);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.062, 20), new THREE.MeshBasicMaterial({ color: '#efe4c8' })); face.rotation.x = -Math.PI / 2; face.position.y = 0.011; g.add(face);
    const needle = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.004, 0.1), new THREE.MeshBasicMaterial({ color: '#c0281c' })); needle.position.y = 0.014; g.add(needle);
    g.position.set(0.12, -0.22, -0.35); g.rotation.x = 0.7; g.userData.needle = needle;
    return g;
  })(),
};
const shellVM = {};
for (const id of SHELL_IDS) { const s = typedShell(id, 1.0); s.rotation.set(-0.15, 1.25, Math.PI / 2); s.position.set(0.2, -0.38, -0.7); shellVM[id] = s; }
const vmHolder = new THREE.Group(); camera.add(vmHolder);

// ---------------------------------------------------------------------------
// Obus et explosions
const shells = [];
const shellGeo = new THREE.CapsuleGeometry(0.16, 0.6, 3, 8); shellGeo.rotateX(Math.PI / 2);
const shellMat = new THREE.MeshBasicMaterial({ color: '#ffd38a' });
let shellCam = false;

function spawnShell(pos, vel, spec) {
  const m = new THREE.Mesh(shellGeo, shellMat); m.position.copy(pos); scene.add(m);
  shells.push({ mesh: m, vel: vel.clone(), t: 0, spec, apex: false });
}

const flashPool = [];
for (let i = 0; i < 3; i++) { const l = new THREE.PointLight('#ff9a40', 0, 160, 1.5); scene.add(l); flashPool.push(l); }

// explosion visible chez tout le monde ; l'hôte calcule les dégâts
function explode(p, spec, air = false) {
  const type = spec?.type || 'HE';
  const l = flashPool.find((x) => x.intensity < 50) || flashPool[0];
  l.position.copy(p).add(new THREE.Vector3(0, 6, 0));
  if (type === 'FU') {
    l.intensity = 3000; l.color.set('#ff9a40');
    smokeCols.add(p);
    spawnSmoke(smoke, p, 40, { spread: 4, up: 4, size: 4, life: 6, color: '#ff8a3a', alpha: 0.6 });
    boom(p, camera.position, { big: 0.5 });
  } else {
    const big = type === 'HE' ? 1.6 : type === 'SH' ? 1.1 : 1.0;
    l.intensity = 22000 * big; l.color.set(type === 'SH' ? '#ffd0a0' : '#ff9a40');
    spawnFire(glow, p.clone().add(new THREE.Vector3(0, 2, 0)), Math.round(60 * big), { spread: 4 * big, speed: 20 * big, size: 4 * big, life: 0.9, gravity: -4 });
    spawnSparks(glow, p.clone().add(new THREE.Vector3(0, 1, 0)), air ? 160 : 70, { speed: air ? 55 : 40, life: 1.8 });
    spawnSmoke(smoke, p.clone().add(new THREE.Vector3(0, 3, 0)), Math.round(50 * big), { spread: 4, up: 9, size: 6, life: 7, color: '#4a4440', alpha: 0.55 });
    if (!air) {
      spawnSmoke(smoke, p, 40, { spread: 8, up: 2, size: 4, life: 4, color: '#6e5c46', alpha: 0.5 });
      craters.add(p, type === 'HE' ? 10 : 7);
      // débris de terre
      for (let i = 0; i < 30; i++) smoke.emit({ pos: p.clone().add(new THREE.Vector3(0, 1, 0)), vel: new THREE.Vector3(rand(-14, 14), rand(10, 26), rand(-14, 14)), life: 1.6, size: 0.6, grow: 0, color: new THREE.Color('#3a2c1e'), alpha: 0.9, drag: 0.3, gravity: 18 });
    }
    boom(p, camera.position, { big });
    shockwaves.add(p, 0.25);
  }
  const d = camera.position.distanceTo(p);
  setTimeout(() => fx.shake(Math.max(0, 1.6 - d / 120)), (d / 340) * 1000);
  paper.addImpact(p, type);
  if (net.isHost) hostImpact(p, spec, air);
}

function updateShells(dt) {
  for (let i = shells.length - 1; i >= 0; i--) {
    const s = shells[i];
    let hit = false, air = false;
    for (let k = 0; k < 4; k++) {
      const h = dt / 4;
      s.vel.y -= GRAVITY * h;
      s.mesh.position.addScaledVector(s.vel, h);
      const p = s.mesh.position;
      const gh = heightAt(p.x, p.z);
      // shrapnel : éclate en l'air à ~20 m du sol en descendant
      if (s.spec?.type === 'SH' && s.vel.y < 0 && p.y - gh < 20 && s.t > 1) { hit = true; air = true; break; }
      if (p.y <= gh + 0.2) { hit = true; break; }
    }
    s.t += dt;
    s.mesh.lookAt(s.mesh.position.clone().add(s.vel));
    if (Math.random() < 0.9) glow.emit({ pos: s.mesh.position.clone(), vel: new THREE.Vector3(), life: 0.5, size: 1.1, grow: -1.5, color: new THREE.Color(SHELLS[s.spec?.type || 'HE'].band), alpha: 0.8, drag: 0 });
    if (Math.random() < 0.6) smoke.emit({ pos: s.mesh.position.clone(), vel: new THREE.Vector3(rand(-0.3, 0.3), 0.3, rand(-0.3, 0.3)), life: 2.5, size: 0.8, grow: 1.2, color: new THREE.Color('#8e8e98'), alpha: 0.25, drag: 0.5 });
    if (hit || s.t > 30) {
      const p = s.mesh.position.clone(); if (!air) p.y = heightAt(p.x, p.z);
      s.mesh.removeFromParent(); shells.splice(i, 1);
      if (hit) explode(p, s.spec, air);
    }
  }
  flashPool.forEach((l) => (l.intensity *= Math.exp(-dt * 7)));
}

// le canon vient de tirer : onde de choc, arbres qui ploient, caméra cinéma
let cine = 0;
function onCannonShot(m, dir, charge) {
  shockwaves.add(m.clone().setY(m.y - 3), 0.6 + charge * 0.2);
  windUniforms.uGust.value.set(m.x, 0.6 + charge * 0.35, m.z, windUniforms.uTime.value);
  // anneau de fumée qui sort de la bouche
  const side = new THREE.Vector3(dir.z, 0, -dir.x).normalize(), up = new THREE.Vector3().crossVectors(side, dir).normalize();
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const r = side.clone().multiplyScalar(Math.cos(a)).add(up.clone().multiplyScalar(Math.sin(a)));
    smoke.emit({ pos: m.clone().addScaledVector(dir, 2).addScaledVector(r, 0.4), vel: dir.clone().multiplyScalar(9).addScaledVector(r, 3.2), life: 4, size: 1.6, grow: 1.4, color: new THREE.Color('#c9c6cf'), alpha: 0.45, drag: 0.9 });
  }
}

// ---------------------------------------------------------------------------
// HÔTE : dégâts des obus et état de la partie
const ROUNDS = [
  { emerge: 160, speed: 1.6, flyRate: 1, flyMax: 4, crawlRate: 0 },
  { emerge: 140, speed: 1.9, flyRate: 1.3, flyMax: 5, crawlRate: 1 },
  { emerge: 120, speed: 2.2, flyRate: 1.6, flyMax: 6, crawlRate: 1.5 },
];
const G = { status: 'lobby', round: 0, vhp: 100, score: 0, shots: 0, t: 0, interT: 0, stats: { flyers: 0, crawlers: 0, hits: 0, nests: 0, kills: 0, friendly: 0 }, lastAim: null };

function hostImpact(p, spec, air) {
  const type = spec?.type || 'HE';
  const res = { x: p.x, y: p.y, z: p.z, type, kf: [], kc: [], msg: '', by: spec?.by };
  if (type !== 'FU' && G.status === 'playing') {
    const R = SHELLS[type].radius;
    if (monster.alive && monster.inNest) {
      const dn = Math.hypot(p.x - monster.nestPos.x, p.z - monster.nestPos.z);
      if (dn < 16 && type !== 'SH') { monster.destroyNest(); res.msg = 'nest'; G.stats.nests++; addScore(800); roundWon(); }
      else res.msg = 'miss';
      res.dist = Math.round(dn);
    } else if (monster.alive) {
      const d = Math.hypot(p.x - monster.pos.x, p.z - monster.pos.z);
      res.dist = Math.round(d);
      if (type === 'AP' && d < 7) {
        if (monster.armored) { monster.breakArmor(); res.msg = 'armor'; addScore(150); }
        else { monster.hit(1); res.msg = monster.alive ? 'hit' : 'kill'; G.stats.hits++; addScore(monster.alive ? 150 : 500); }
      } else if (type === 'HE' && d < R) {
        if (monster.armored) res.msg = 'ricochet';
        else { monster.hit(1); res.msg = monster.alive ? 'hit' : 'kill'; G.stats.hits++; addScore(monster.alive ? 150 : 500); }
      } else res.msg = 'miss';
      if (!monster.alive) { G.stats.kills++; roundWon(); }
    }
    // volants (shrapnel en l'air, ou souffle d'un explosif)
    const fr = type === 'SH' ? 26 : type === 'HE' ? 10 : 0;
    if (fr) for (const id of flyers.inRadius(p, fr)) { flyers.kill(id); res.kf.push(id); G.stats.flyers++; addScore(50); }
    const cr = type === 'HE' ? 18 : type === 'AP' ? 7 : type === 'SH' && !air ? 8 : 0;
    if (cr) for (const id of crawlers.inRadius(p, cr)) { crawlers.kill(id); res.kc.push(id); G.stats.crawlers++; addScore(20); }
    // tir ami : un équipier trop près
    if (!air && type !== 'SH') for (const c of chars) {
      if (!occupied(c.slot) || c.ko > 0) continue;
      const cp = posOf(c);
      if (Math.hypot(cp.x - p.x, cp.z - p.z) < 15) { net.broadcast('hurt', { s: c.slot, x: p.x, y: p.y + 1, z: p.z, ff: 1 }); G.stats.friendly++; }
    }
  }
  if (G.lastAim) res.off = Math.round(Math.hypot(p.x - G.lastAim.x, p.z - G.lastAim.z));
  net.broadcast('impact', res);
}
function addScore(n) { G.score += n; }

function roundWon() {
  if (G.status !== 'playing') return;
  addScore(Math.round(G.vhp * 5));
  if (G.round >= ROUNDS.length - 1) { G.status = 'won'; net.broadcast('end', { win: true, g: gameSummary() }); }
  else { G.status = 'inter'; G.interT = 25; net.broadcast('round', { done: G.round + 1, g: gameSummary() }); }
}
function gameSummary() { return { round: G.round, vhp: G.vhp, score: G.score, shots: G.shots, stats: { ...G.stats } }; }

function startRound(r) {
  G.round = r; G.status = 'playing';
  const R = ROUNDS[r];
  monster.remote = false;
  monster.reset({ speed: R.speed, emerge: R.emerge });
  flyers.reset(); crawlers.reset();
  net.broadcast('rstart', { r, nx: monster.nestPos.x, nz: monster.nestPos.z });
}

function hostRestart() {
  Object.assign(G, { status: 'playing', round: 0, vhp: 100, score: 0, shots: 0, t: 0, stats: { flyers: 0, crawlers: 0, hits: 0, nests: 0, kills: 0, friendly: 0 } });
  cannon.setRack(['HE', 'AP']);
  net.broadcast('restart', {});
  startRound(0);
}

function hostUpdate(dt) {
  if (G.status === 'playing' || G.status === 'inter') G.t += dt;
  const R = ROUNDS[G.round] || ROUNDS[0];
  if (G.status === 'inter') { G.interT -= dt; if (G.interT <= 0) startRound(G.round + 1); }
  const playing = G.status === 'playing';
  if (playing || monster.dying > 0) monster.update(dt, G.t);
  const origin = playing && monster.alive ? (monster.inNest ? monster.nestPos : monster.pos) : null;
  const targets = chars.filter((c) => occupied(c.slot) && c.ko <= 0 && inForest(c)).map((c) => ({ slot: c.slot, pos: posOf(c), lit: c.litT > 0 || (c.mode === 'quad' && quad.headlights) }));
  flyers.update(dt, { origin, targets, lures: claims.light >= 0 && lightCtl.on ? [...flares.lures, searchlight.target()] : flares.lures, rate: R.flyRate, max: R.flyMax, onHit: (slot, p) => net.broadcast('hurt', { s: slot, x: p.x, y: p.y, z: p.z }) });
  crawlers.update(dt, {
    origin: playing && monster.alive && !monster.inNest ? monster.pos : (playing && G.round > 0 && monster.alive ? monster.nestPos : null),
    targets: chars.filter((c) => occupied(c.slot) && c.ko <= 0).map((c) => ({ slot: c.slot, pos: posOf(c) })),
    village: { x: WORLD.village.x, z: WORLD.village.z, r: WORLD.village.radius }, rate: R.crawlRate,
    onHit: (slot, p) => net.broadcast('hurt', { s: slot, x: p.x, y: p.y + 0.5, z: p.z }),
    onVillage: () => { G.vhp = Math.max(0, G.vhp - 8); net.broadcast('village', { vhp: G.vhp }); },
  });
  if (playing && ((monster.alive && !monster.inNest && monster.distToVillage() <= 0) || G.vhp <= 0)) {
    G.status = 'lost'; net.broadcast('end', { win: false, g: gameSummary() });
  }
  // libère ce que tient un joueur parti, ou une place « fantôme » (le joueur n'y est plus)
  for (const k of Object.keys(claims)) {
    const s = claims[k];
    if (s < 0) { staleT[k] = 0; continue; }
    if (!occupied(s)) { claims[k] = -1; staleT[k] = 0; sendClaims(); continue; }
    const c = chars[s]; const mode = owned(c) ? c.mode : c.net?.md;
    const held = owned(c) ? c.held : c.net?.hd;
    const ok = k === 'seat' ? mode === 'seat' : k === 'light' ? mode === 'light' : k === 'rifle' ? held === 'sniper' : mode === 'quad';
    staleT[k] = ok ? 0 : (staleT[k] || 0) + dt;
    if (staleT[k] > 3) { claims[k] = -1; staleT[k] = 0; sendClaims(); }
  }
}

function sendClaims() { net.broadcast('claims', { c: { ...claims } }); }

// actions des joueurs (validées par l'hôte)
net.on('act', (m) => {
  if (!net.isHost) return;
  const s = m.slot;
  switch (m.a) {
    case 'claim': {
      if (m.on && (claims[m.what] === -1 || claims[m.what] === s)) {
        if (m.what === 'quadD' && (quad.flipped)) break;
        for (const k of Object.keys(claims)) if (claims[k] === s && k !== m.what && (m.what === 'quadD' || m.what === 'quadP' || m.what === 'seat' || m.what === 'light')) { if (k !== 'rifle') claims[k] = -1; }
        claims[m.what] = s;
      } else if (!m.on && claims[m.what] === s) claims[m.what] = -1;
      sendClaims();
      break;
    }
    case 'rack': if (cannon.rack.length < MAX_AMMO) { cannon.addAmmo(m.type); net.broadcast('rack', { r: cannon.rack }); } break;
    case 'aim': net.broadcast('caim', { az: m.az, el: m.el }); G.lastAim = m.target || null; break;
    case 'fire': {
      if (G.status !== 'playing' && G.status !== 'inter') { net.broadcast('cmsg', { s, text: 'La partie n’a pas commencé.' }); break; }
      if (cannon.phase !== 'ready') { net.broadcast('cmsg', { s, text: 'Le canon recharge…' }); break; }
      if (cannon.isAiming) { net.broadcast('cmsg', { s, text: 'Attends, le canon pivote…' }); break; }
      if (!cannon.rack.includes(m.type)) { net.broadcast('cmsg', { s, text: `Pas d’obus ${SHELLS[m.type].name.toUpperCase()} dans le râtelier !` }); break; }
      G.shots++;
      net.broadcast('cfire', { type: m.type, charge: m.charge, seed: (Math.random() * 1e9) | 0, yaw: cannon.targetYaw, pitch: cannon.targetPitch, by: s });
      break;
    }
    case 'kill': if (m.kind === 'f' ? flyers.kill(m.id) : crawlers.kill(m.id)) { if (m.kind === 'f') G.stats.flyers++; else G.stats.crawlers++; addScore(m.kind === 'f' ? 50 : 20); net.broadcast('killed', { kind: m.kind, id: m.id }); } break;
    case 'flare': { const now = performance.now(); if (now - (hostFlareT || 0) > 15000) { hostFlareT = now; net.broadcast('flare', { x: m.x, z: m.z }); } else net.broadcast('cmsg', { s, text: 'Le mortier refroidit…' }); break; }
    case 'qright': net.broadcast('qright', {}); break;
    case 'restart': if (G.status === 'won' || G.status === 'lost' || G.status === 'lobby') hostRestart(); break;
    case 'start': if (G.status === 'lobby') hostRestart(); break;
  }
});
let hostFlareT = 0;
const staleT = {};

// ---------------------------------------------------------------------------
// Événements reçus (tout le monde)
net.on('claims', (m) => { Object.assign(claims, m.c); applyClaims(); });
net.on('rack', (m) => cannon.setRack(m.r));
net.on('caim', (m) => { cannon.aimDegrees(m.az, m.el); });
net.on('cfire', (m) => {
  cannon.fire({ type: m.type, charge: m.charge, seed: m.seed, yaw: m.yaw, pitch: m.pitch, by: m.by });
  if (m.by === mySlot && me().mode === 'seat') { ui.status.textContent = 'Chargement…'; if (settings.cinema) cine = 3.2; }
});
net.on('cmsg', (m) => { if (m.s === mySlot) { ui.status.textContent = m.text; flashMsg(m.text, 2.5); beep(220, 0.2); } });
net.on('impact', (m) => {
  if (!net.isHost) { m.kf.forEach((id) => flyers.kill(id)); m.kc.forEach((id) => crawlers.kill(id)); }
  const p = new THREE.Vector3(m.x, m.y, m.z);
  const d = camera.position.distanceTo(p);
  const off = m.off != null ? ` (à ${m.off} m du point visé)` : '';
  setTimeout(() => {
    const T = {
      nest: 'Le nid s’effondre… la bête est ensevelie !', armor: 'CRAC ! La carapace vole en éclats ! Maintenant : perforant ou explosif.',
      hit: 'Un rugissement dans la forêt… TOUCHÉ !', kill: 'Un dernier rugissement… LA BÊTE EST ABATTUE !', ricochet: 'L’explosif ricoche sur la carapace ! Il faut un PERFORANT.',
    }[m.msg];
    let txt = T || (m.type === 'FU' ? `Fumigène au sol${off}` : `Impact${off}… aucun rugissement.`);
    if (m.kf.length) txt += ` · ${m.kf.length} volant(s) abattu(s)`;
    if (m.kc.length) txt += ` · ${m.kc.length} rampant(s) détruit(s)`;
    flashMsg(txt, T ? 5 : 3);
    if (me().mode === 'seat') ui.status.textContent = txt;
  }, (d / 340) * 1000 + 300);
});
net.on('hurt', (m) => {
  const c = chars[m.s]; const p = new THREE.Vector3(m.x, m.y, m.z);
  spawnSparks(glow, p, 40, { color: '#ff4a2a', speed: 15 });
  if (owned(c)) hurtChar(c, m.ff);
});
net.on('killed', (m) => { if (!net.isHost) (m.kind === 'f' ? flyers : crawlers).kill(m.id); });
net.on('mark', (m) => showMark(m));
net.on('radio', (m) => radioReceive(m));
net.on('flare', (m) => flares.launch(bunker.mortarPos.clone().add(new THREE.Vector3(0, 1.2, 0)), new THREE.Vector3(m.x, 0, m.z)));
net.on('qright', () => { quad.unflip(); });
net.on('village', (m) => { G.vhp = m.vhp; flashMsg(`Des rampants attaquent le village ! (${m.vhp}%)`, 3); radioCrackle(0.3); });
net.on('shot', (m) => { if (m.from !== net.id) remoteShot(m); });
net.on('ptt', (m) => { const p = net.roster.find((r) => r.id === m.from); if (p) chars[p.slot].ptt = m.on; if (m.on) radioCrackle(0.15, 0.06); });
net.on('rstart', (m) => {
  if (!net.isHost) { G.round = m.r; G.status = 'playing'; monster.reset({ nest: { x: m.nx, z: m.nz }, speed: ROUNDS[m.r].speed, emerge: ROUNDS[m.r].emerge }); }
  tracks.clear();
  $('end').classList.add('hidden');
  flashMsg(m.r === 0 ? 'Quelque chose gronde sous la terre… trouvez le nid !' : `MANCHE ${m.r + 1} — le sol tremble à nouveau…`, 5);
  music?.setGlobal(0.06);
});
net.on('round', (m) => { G.status = 'inter'; showScore(`MANCHE ${m.done} RÉUSSIE`, 'Prochaine manche dans 25 secondes… Rechargez le râtelier !', m.g, false); music?.setGlobal(0.35); });
net.on('end', (m) => {
  G.status = m.win ? 'won' : 'lost';
  if (m.win) { skyLife.auroraTarget = 1; music?.setGlobal(0.5); }
  setTimeout(() => showScore(m.win ? 'LE VILLAGE EST SAUVÉ' : 'LE VILLAGE EST TOMBÉ', m.win ? 'Les trois bêtes sont vaincues. Une aurore danse au-dessus de la forêt.' : 'La forêt a gagné cette nuit…', m.g, true), m.win ? 3500 : 800);
});
net.on('restart', () => {
  flyers.reset(); crawlers.reset(); craters.clear(); flares.clear(); smokeCols.clear(); tracks.clear(); paper.clear(); marks.length = 0; renderMarks();
  markObjs.forEach((o) => o.obj.removeFromParent()); markObjs.length = 0;
  skyLife.auroraTarget = 0;
  for (const c of chars) if (owned(c)) { c.hp = 3; c.ko = 0; }
  $('end').classList.add('hidden');
});
// un joueur rejoint en cours de partie : l'hôte lui envoie tout
net.on('need-sync', (m) => {
  if (!net.isHost) return;
  net.to(m.id, 'full', { g: { ...G }, claims: { ...claims }, rack: cannon.rack, marks, m: monster.snapshot(), q: quadState() });
});
net.on('full', (m) => {
  Object.assign(G, m.g); Object.assign(claims, m.claims); cannon.setRack(m.rack);
  marks.length = 0; m.marks.forEach((k) => marks.push(k)); renderMarks();
  monster.remote = true; monster.applySnapshot(m.m);
  if (m.q) quad.applyNet(m.q);
  applyClaims();
});
net.on('host', () => { monster.remote = !net.isHost; if (net.isHost && !net.solo) flashMsg('Tu es maintenant l’hôte de la partie.', 3); });
net.on('status', (s) => {
  ui.net.classList.toggle('hidden', s === 'ok');
  ui.net.textContent = s === 'reconnexion' ? 'Connexion perdue… reconnexion' : s === 'perdu' ? 'Connexion perdue. Recharge la page pour revenir.' : '';
});

// état reçu de l'hôte (≈ 12 fois par seconde)
net.on('s', (m) => {
  if (net.isHost) return;
  monster.remote = true; monster.applySnapshot(m.m);
  flyers.applySnapshot(m.f); crawlers.applySnapshot(m.cr);
  cannon.setRack(m.r);
  if (m.cl) { const before = JSON.stringify(claims); Object.assign(claims, m.cl); if (before !== JSON.stringify(claims)) applyClaims(); }
  G.status = m.g.status; G.round = m.g.round; G.vhp = m.g.vhp; G.score = m.g.score; G.t = m.g.t; G.interT = m.g.interT;
  if (Math.abs(cannon.targetYaw - m.cy[0]) > 0.01 || Math.abs(cannon.targetPitch - m.cy[1]) > 0.01) { cannon.targetYaw = m.cy[0]; cannon.targetPitch = m.cy[1]; }
});
// position des autres joueurs
net.on('p', (m) => {
  const c = chars[m.s]; if (!c || owned(c)) return;
  c.net = m;
  if (m.q && claims.quadD === m.s) quad.applyNet(m.q);
  if (m.sl && claims.light === m.s) { lightCtl.yaw = m.sl[0]; lightCtl.pitch = m.sl[1]; lightCtl.on = !!m.sl[2]; }
});

function quadState() { return [+quad.pos.x.toFixed(2), +quad.pos.y.toFixed(2), +quad.pos.z.toFixed(2), +quad.heading.toFixed(3), +quad.speed.toFixed(2), +quad.pitch.toFixed(3), +quad.roll.toFixed(3), quad.headlights ? 1 : 0, quad.flipped ? 1 : 0, +quad.steer.toFixed(2)]; }

let sendT = 0, snapT = 0;
function netSend(dt) {
  if (net.solo || !net.online) return;
  sendT -= dt;
  if (sendT <= 0) {
    sendT = 0.05;
    const c = me(); const p = c.pos;
    const msg = { t: 'p', s: mySlot, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), yw: +c.yaw.toFixed(3), pt: +c.pitch.toFixed(3), md: c.mode, qs: c.quadSeat || 0, hd: c.held, ht: c.heldType, hp: c.hp, ko: +c.ko.toFixed(1), lit: c.litT > 0 ? 1 : 0 };
    if (claims.quadD === mySlot) msg.q = quadState();
    if (c.mode === 'light') msg.sl = [+lightCtl.yaw.toFixed(3), +lightCtl.pitch.toFixed(3), lightCtl.on ? 1 : 0];
    net.send(msg);
    net.touchSaved();
  }
  if (net.isHost) {
    snapT -= dt;
    if (snapT <= 0) {
      snapT = 0.08;
      net.send({ t: 's', m: monster.snapshot(), f: flyers.snapshot(), cr: crawlers.snapshot(), r: cannon.rack, cl: claims, cy: [+cannon.targetYaw.toFixed(4), +cannon.targetPitch.toFixed(4)], g: { status: G.status, round: G.round, vhp: G.vhp, score: G.score, t: +G.t.toFixed(1), interT: +G.interT.toFixed(1) } });
    }
  }
}

// ---------------------------------------------------------------------------
// Marques au laser (partagées avec toute l'équipe)
const raycaster = new THREE.Raycaster();
const markObjs = [];
const marks = [];

function laserMark() {
  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  raycaster.far = 240;
  const hits = raycaster.intersectObjects([monster.root, monster.nest, terrainMesh], true).filter((h) => h.distance > 2);
  me().litT = 6; // le laser attire les volants
  if (!hits.length) { flashMsg('Télémètre : trop loin (240 m max)'); beep(220, 0.2); return; }
  const p = hits[0].point;
  const g = toGrid(p.x, p.z);
  const from = me().mode === 'quad' ? quad.root.localToWorld(new THREE.Vector3(0, 1.8, 0)) : camera.position.clone().add(new THREE.Vector3(0, -0.2, 0));
  net.broadcast('mark', { X: g.X, Y: g.Y, x: p.x, y: p.y, z: p.z, fx: from.x, fy: from.y, fz: from.z, s: mySlot });
}
function showMark(m) {
  const p = new THREE.Vector3(m.x, m.y, m.z);
  if (m.s === mySlot) { beep(1320, 0.08); setTimeout(() => beep(1760, 0.1), 90); flashMsg(`Cible marquée : X ${m.X} · Y ${m.Y}`); }
  else { radioCrackle(0.25); }
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(m.fx, m.fy, m.fz), p]), new THREE.LineBasicMaterial({ color: '#ff3030' }));
  scene.add(line); setTimeout(() => line.removeFromParent(), 600);
  const flare = new THREE.Group(); flare.position.set(p.x, heightAt(p.x, p.z), p.z);
  const pillar = makeBeam({ length: 140, radius: 1.6, color: '#ff3b3b', opacity: 0.5 }); pillar.rotation.x = -Math.PI / 2; flare.add(pillar);
  scene.add(flare); markObjs.push({ obj: flare, t: 0 });
  if (markObjs.length > 4) markObjs.shift().obj.removeFromParent();
  marks.push({ X: m.X, Y: m.Y, by: m.s });
  if (marks.length > 6) marks.shift();
  renderMarks();
  radioLog(SLOTS[m.s].name, `Cible : X ${m.X} · Y ${m.Y}`);
}
function renderMarks() {
  paper.setMarks(marks);
  ui.marks.innerHTML = marks.length ? '' : '<li class="empty">Aucune marque</li>';
  marks.slice().reverse().forEach((k) => { const li = document.createElement('li'); li.textContent = `X ${k.X} · Y ${k.Y}`; ui.marks.appendChild(li); });
  if (table.open) table.renderMarks();
}

// ---------------------------------------------------------------------------
// Radio : messages rapides (T) — corrections du tir façon artilleur
const RADIO = [
  'Trop court !', 'Trop long !', 'Trop à gauche !', 'Trop à droite !', 'AU BUT ! Feu à volonté !',
  'La bête bouge, nouvelle marque', 'Besoin d’obus !', 'Volants sur nous !', 'Rampants ! Danger proche !', 'Fusée éclairante, vite !',
];
let radioOpen = false;
function radioMenu(on = !radioOpen) {
  radioOpen = on; ui.radioMenu.classList.toggle('hidden', !on);
  if (on) ui.radioMenu.innerHTML = '<b>RADIO</b> (chiffre pour envoyer)' + RADIO.map((t, i) => `<div>${(i + 1) % 10} · ${t}</div>`).join('');
}
function radioSend(i) { net.broadcast('radio', { s: mySlot, i }); radioMenu(false); }
function radioReceive(m) {
  radioCrackle(0.4);
  radioLog(SLOTS[m.s].name, RADIO[m.i]);
}
function radioLog(who, txt) {
  const d = document.createElement('div'); d.innerHTML = `<b>${who}</b> : ${txt}`;
  ui.radioLog.appendChild(d);
  while (ui.radioLog.children.length > 6) ui.radioLog.firstChild.remove();
  setTimeout(() => { d.style.opacity = 0; setTimeout(() => d.remove(), 1000); }, 14000);
}

// ---------------------------------------------------------------------------
// Monter / descendre, s'asseoir, porter
function enterQuad(c, seat) {
  c.mode = 'quad'; c.quad = quad; c.quadSeat = seat;
  if (seat === 0) quad.driver = c;
  if (c.held === 'scope' || c.held === 'compass') setHeld(c, null);
  beep(500, 0.06, 0.06);
}
function exitQuad(c, release = true) {
  const seat = c.quadSeat;
  c.mode = 'foot'; if (quad.driver === c) quad.driver = null;
  const left = new THREE.Vector3(-Math.cos(quad.heading), 0, Math.sin(quad.heading)).multiplyScalar(seat === 1 ? -1.6 : 1.6);
  c.pos.copy(quad.pos).add(left); c.pos.y = walkHeight(c.pos.x, c.pos.z);
  c.yaw = quad.heading; c.pitch = 0;
  if (release && owned(c)) freeClaim(seat === 1 ? 'quadP' : 'quadD', c.slot);
}
function sitCannon(c) { c.mode = 'seat'; cannon.gunnerSeated = c; seatLook.yaw = 0; seatLook.pitch = -0.32; if (document.pointerLockElement) document.exitPointerLock(); }
function standCannon(c, release = true) {
  c.mode = 'foot'; cannon.gunnerSeated = null;
  const p = cannon.turret.localToWorld(new THREE.Vector3(-3.7, 0, 2.1));
  c.pos.set(p.x, walkHeight(p.x, p.z), p.z); c.yaw = cannon.yaw; c.pitch = 0;
  if (release && owned(c)) freeClaim('seat', c.slot);
}
// je quitte une place : je la libère tout de suite chez moi, et je préviens le chef de partie
// (sinon on voit « quelqu'un est déjà là » le temps que la réponse arrive)
function freeClaim(what, slot) { if (claims[what] === slot) claims[what] = -1; net.act('claim', { what, on: false, slot }); }
function useLight(c) {
  c.mode = 'light'; c.pos.copy(searchlight.operator); c.pos.y = walkHeight(c.pos.x, c.pos.z);
  lightCtl.on = true;
  if (c === me()) { const e = new THREE.Euler().setFromQuaternion(searchlight.head.getWorldQuaternion(new THREE.Quaternion()), 'YXZ'); lightCtl.yaw = e.y; lightCtl.pitch = e.x; }
}
function leaveLight(c, release = true) {
  c.mode = 'foot'; c.pos.copy(searchlight.operator).add(new THREE.Vector3(0, 0, 1)); c.pos.y = walkHeight(c.pos.x, c.pos.z); c.pitch = 0;
  if (release && owned(c)) net.act('claim', { what: 'light', on: false, slot: c.slot });
}
// demande au chef de partie ; l'action se fait quand il accepte
function request(what, then) { pending = { what, then, slot: net.solo ? mySlot : net.slot, t: performance.now() }; net.act('claim', { what, on: true, slot: mySlot }); }
function applyClaims() {
  if (pending && claims[pending.what] === pending.slot) { const p = pending; pending = null; p.then(); applyModeUI(); }
  else if (pending && claims[pending.what] !== -1 && claims[pending.what] !== pending.slot) { pending = null; flashMsg('Quelqu’un a été plus rapide !', 2); }
  // on m'a retiré une place (déconnexion, conflit…)
  for (const c of chars) {
    if (!owned(c)) continue;
    if (c.mode === 'quad' && claims[c.quadSeat === 1 ? 'quadP' : 'quadD'] !== c.slot) exitQuad(c, false);
    if (c.mode === 'seat' && claims.seat !== c.slot) standCannon(c, false);
    if (c.mode === 'light' && claims.light !== c.slot) leaveLight(c, false);
    if (c.held === 'sniper' && claims.rifle !== c.slot) setHeld(c, null);
  }
  quad.driver = claims.quadD >= 0 ? chars[claims.quadD] : null;
  if (!quad.driver) quad.engineOff?.();
}

let righting = 0;
function currentInteraction() {
  const c = me();
  if (c.ko > 0) return null;
  if (c.mode === 'quad') return { label: 'Descendre du quad', run: () => exitQuad(c) };
  if (c.mode === 'seat') return { label: 'Se lever', run: () => standCannon(c) };
  if (c.mode === 'light') return { label: 'Lâcher le projecteur', run: () => leaveLight(c) };
  const p = c.pos;
  const near = (v, r) => Math.hypot(v.x - p.x, v.z - p.z) < r;
  const busy = c.held === 'shell' || c.held === 'sniper';
  if (c.held === 'shell' && near(cannon.loadPointWorld(), 3.2)) {
    return cannon.rack.length >= MAX_AMMO
      ? { label: 'Râtelier plein', run: () => beep(220, 0.15) }
      : { label: `Ranger l’obus ${SHELLS[c.heldType].name.toUpperCase()} dans le râtelier (${cannon.rack.length}/${MAX_AMMO})`, run: () => { net.act('rack', { type: c.heldType }); setHeld(c, null); } };
  }
  for (const cr of bunker.cratePos) {
    if (!near(cr.pos, 1.3)) continue;
    if (!c.held || c.held === 'compass' || c.held === 'scope') return { label: `Prendre un obus ${SHELLS[cr.id].name.toUpperCase()}`, run: () => { setHeld(c, 'shell', cr.id); clank(cr.pos, 1.4); } };
    if (c.held === 'shell') return { label: 'Reposer l’obus', run: () => setHeld(c, null) };
  }
  if (near(bunker.tableWorld, 2.6)) return { label: 'Lire la table de tir', run: () => openTable() };
  if (near(bunker.mortarPos, 2.2)) {
    const tgt = marks.length ? marks[marks.length - 1] : null;
    return { label: tgt ? `Tirer une fusée éclairante sur la dernière marque (X ${tgt.X} · Y ${tgt.Y})` : 'Tirer une fusée éclairante devant le canon', run: () => fireFlare() };
  }
  if (near(RACK, 2.4)) {
    if (!busy && claims.rifle === -1) return { label: 'Prendre le fusil de précision', run: () => request('rifle', () => { setHeld(c, 'sniper'); clank(RACK, 2); }) };
    if (c.held === 'sniper') return { label: 'Reposer le fusil', run: () => { setHeld(c, null); freeClaim('rifle', c.slot); } };
  }
  if (quad.flipped && near(quad.pos, 3.2)) return { label: 'Maintiens E pour remettre le quad sur ses roues', hold: true };
  if (near(quad.pos, 2.8)) {
    if (busy) return { label: 'Pose d’abord ce que tu portes', run: () => beep(220, 0.15) };
    if (claims.quadD === -1) return { label: 'Conduire le quad', run: () => request('quadD', () => enterQuad(c, 0)) };
    if (claims.quadP === -1) return { label: 'Monter derrière (passager : laser, écouteur)', run: () => request('quadP', () => enterQuad(c, 1)) };
  }
  if (claims.seat === -1 && near(cannon.seatWorld(), 2.4)) {
    if (busy) return { label: 'Pose d’abord ce que tu portes', run: () => beep(220, 0.15) };
    return { label: 'S’asseoir au poste de tir', run: () => request('seat', () => sitCannon(c)) };
  }
  if (near(searchlight.operator, 2.4)) {
    if (busy) return { label: 'Pose d’abord ce que tu portes', run: () => beep(220, 0.15) };
    if (claims.light === -1) return { label: 'Piloter le projecteur', run: () => request('light', () => useLight(c)) };
    if (claims.light !== c.slot) return { label: `Projecteur piloté par ${SLOTS[claims.light].name}`, run: () => beep(220, 0.15) };
  }
  if (claims.seat >= 0 && claims.seat !== c.slot && near(cannon.seatWorld(), 2.4)) return { label: `Poste de tir occupé par ${SLOTS[claims.seat].name}`, run: () => beep(220, 0.15) };
  return null;
}

function setHeld(c, what, type = null) {
  c.held = what; c.heldType = what === 'shell' ? type : null;
  let small = null;
  if (what === 'shell') { small = typedShell(type, 1.0); small.rotation.x = Math.PI / 2; }
  else if (what === 'sniper') small = rifleModel(1);
  else if (what === 'scope') { small = viewModels.scope.clone(); small.position.set(0, 0, 0); }
  c.setHeldMesh(small);
  if (c === me()) applyModeUI();
}

function fireFlare() {
  const tgt = marks.length ? marks[marks.length - 1] : null;
  const x = tgt ? tgt.X : C.x - Math.sin(cannon.yaw) * 300, z = tgt ? -tgt.Y : C.z - Math.cos(cannon.yaw) * 300;
  net.act('flare', { x, z });
  clank(bunker.mortarPos, 0.8);
}

function openTable() {
  table.toggle(true);
  if (document.pointerLockElement) document.exitPointerLock();
}
function noteSolution(sol) {
  notebook = sol;
  const best = [2, 3, 1].map((c) => ['AP', 'HE', 'SH', 'FU'].map((t) => sol.rows[t + c])).flat();
  ui.notebook.textContent = `Cible X ${sol.X} · Y ${sol.Y}\nAZ ${sol.az.toFixed(1)}° · ${Math.round(sol.dist)} m\n` + SHELL_IDS.map((t) => `${SHELLS[t].short} : ` + [1, 2, 3].map((c) => sol.rows[t + c] ? `C${c} ${sol.rows[t + c].el.toFixed(1)}°` : `C${c} —`).join(' · ')).join('\n');
  void best;
  flashMsg('Solution notée dans le carnet du tireur', 2);
  clank(bunker.tableWorld, 3);
  // la position visée sert à dire « à combien de mètres » est tombé l'obus
  pendingTarget = table.pin ? { x: table.pin.x, z: table.pin.z } : null;
}
let notebook = null, pendingTarget = null;

// ---------------------------------------------------------------------------
// Fusil de précision : visée, souffle, culasse, balle avec temps de vol
const rifle = { mag: 5, cool: 0, bolt: 0, reload: 0, ads: 0, breath: 1, holding: false, kick: 0, swayT: 0 };
const bullets = [];
const casings = [];
function shootRifle() {
  if (rifle.cool > 0 || rifle.reload > 0) return;
  if (rifle.mag <= 0) { beep(300, 0.05); flashMsg('Chargeur vide : R pour recharger', 1.5); return; }
  rifle.mag--; rifle.cool = 1.2; rifle.bolt = 1; rifle.kick = 1;
  const origin = camera.position.clone();
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  bullets.push({ pos: origin.clone(), vel: dir.clone().multiplyScalar(850), t: 0, mine: true, line: makeTracer() });
  const muzzle = viewModels.sniper.localToWorld(new THREE.Vector3(0, 0.03, -1.1));
  spawnFire(glow, muzzle, 10, { spread: 0.1, speed: 3, size: 0.4, life: 0.12 });
  spawnSmoke(smoke, muzzle, 6, { spread: 0.1, up: 0.3, size: 0.4, life: 1.5, color: '#bbb', alpha: 0.3 });
  boom(origin, origin, { big: 0.35, delayed: false });
  fx.shake(0.12);
  me().pitch = Math.min(1.4, me().pitch + 0.035);
  net.broadcast('shot', { ox: origin.x, oy: origin.y, oz: origin.z, dx: dir.x, dy: dir.y, dz: dir.z });
  applyModeUI();
}
function remoteShot(m) {
  const o = new THREE.Vector3(m.ox, m.oy, m.oz), d = new THREE.Vector3(m.dx, m.dy, m.dz);
  bullets.push({ pos: o, vel: d.multiplyScalar(850), t: 0, mine: false, line: makeTracer() });
  boom(o, camera.position, { big: 0.35 });
}
function makeTracer() {
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: '#ffe0a0', transparent: true, opacity: 0.9, fog: false }));
  l.frustumCulled = false; scene.add(l); return l;
}
function updateBullets(dt) {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i]; b.t += dt;
    const step = b.vel.clone().multiplyScalar(dt); const len = step.length();
    const dir = step.clone().divideScalar(len);
    if (b.mine) {
      const hf = flyers.raycast(b.pos, dir, len, 2.4), hc = crawlers.raycast(b.pos, dir, len);
      const h = hf && (!hc || hf.dist < hc.dist) ? { kind: 'f', ...hf } : hc ? { kind: 'c', ...hc } : null;
      if (h) {
        const hp = b.pos.clone().addScaledVector(dir, h.dist);
        spawnSparks(glow, hp, 30, { color: '#ff6a3a', speed: 12 });
        net.act('kill', { kind: h.kind, id: h.id });
        flashMsg(h.kind === 'f' ? 'Volant abattu !' : 'Rampant abattu !', 1.2);
        b.t = 99;
      }
    }
    b.vel.y -= 9.81 * dt;
    const a = b.pos.clone(); b.pos.add(step);
    b.line.geometry.setFromPoints([a.lerp(b.pos, 0.2), b.pos.clone()]);
    if (b.t > 1.6 || b.pos.y < heightAt(b.pos.x, b.pos.z)) { b.line.removeFromParent(); bullets.splice(i, 1); }
  }
  for (let i = casings.length - 1; i >= 0; i--) {
    const c = casings[i]; c.t += dt; c.v.y -= 9.81 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += dt * 14;
    if (c.t > 1.2) { c.m.removeFromParent(); casings.splice(i, 1); }
  }
}
function updateRifle(dt, c) {
  rifle.cool = Math.max(0, rifle.cool - dt);
  rifle.kick *= Math.exp(-dt * 9);
  const vm = viewModels.sniper, bolt = vm.userData.bolt;
  // cycle de culasse : lever, reculer (éjection), avancer, baisser
  if (rifle.bolt > 0) {
    rifle.bolt = Math.max(0, rifle.bolt - dt / 0.9);
    const k = 1 - rifle.bolt;
    const up = k < 0.2 ? k / 0.2 : k > 0.8 ? (1 - k) / 0.2 : 1;
    const back = k < 0.2 ? 0 : k < 0.5 ? (k - 0.2) / 0.3 : k < 0.8 ? 1 - (k - 0.5) / 0.3 : 0;
    bolt.rotation.z = up * 1.2; bolt.position.z = 0.12 + back * 0.09;
    if (k > 0.45 && !rifle.ejected) {
      rifle.ejected = true;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 6), new THREE.MeshStandardMaterial({ color: '#c9a043', metalness: 0.9, roughness: 0.3 }));
      m.position.copy(vm.localToWorld(new THREE.Vector3(0.05, 0.06, 0.1))); scene.add(m);
      const right = new THREE.Vector3(1, 0.6, 0.2).applyQuaternion(camera.quaternion);
      casings.push({ m, v: right.multiplyScalar(2.2), t: 0 });
      clank(camera.position, 3.5);
    }
  } else { rifle.ejected = false; bolt.rotation.z = 0; bolt.position.z = 0.12; }
  // rechargement : le chargeur descend puis remonte
  if (rifle.reload > 0) {
    rifle.reload = Math.max(0, rifle.reload - dt);
    const k = 1 - rifle.reload / 2.2;
    vm.userData.mag.position.y = -0.1 - (k < 0.5 ? k * 0.6 : (1 - k) * 0.6);
    vm.rotation.z = Math.sin(k * Math.PI) * 0.5;
    if (rifle.reload === 0) { rifle.mag = 5; clank(camera.position, 2.8); applyModeUI(); }
  } else vm.rotation.z = 0;
  // visée (clic droit) et souffle (Maj)
  const wantAds = zoom && c.held === 'sniper' && rifle.reload === 0;
  rifle.ads += ((wantAds ? 1 : 0) - rifle.ads) * Math.min(1, dt * 9);
  rifle.holding = wantAds && (keys.ShiftLeft || keys.ShiftRight) && rifle.breath > 0;
  rifle.breath = rifle.holding ? Math.max(0, rifle.breath - dt / 4) : Math.min(1, rifle.breath + dt / 3);
  rifle.swayT += dt;
  ui.breath.style.setProperty('--b', `${rifle.breath * 100}%`);
}

// ---------------------------------------------------------------------------
// Écouteur (comme le « signalscope » d'Outer Wilds)
const scopeSounds = { growl: null, engine: null };
const bearingTimer = { t: 0 };
const scopeRowsEl = document.getElementById('scope-rows');
const SCOPE_FREQS = [
  { id: 'growl', label: 'Grondement', color: '#5affd6' },
  { id: 'engine', label: 'Moteur du quad', color: '#ffb35c' },
  { id: 'screech', label: 'Cris (volants)', color: '#ff4a3a' },
  { id: 'crawl', label: 'Grattements (rampants)', color: '#ff9a2a' },
];
scopeRowsEl.innerHTML = SCOPE_FREQS.map((f) => `<div class="row"><span>${f.label}</span><div class="meter"><div id="sc-${f.id}" style="background:${f.color}"></div></div></div>`).join('');

function signalStrength(from, fwd, target, width = 0.22) {
  const dx = target.x - from.x, dz = target.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d < 1) return 1;
  const cos = (dx * fwd.x + dz * fwd.z) / (d * (Math.hypot(fwd.x, fwd.z) || 1));
  const ang = Math.acos(Math.max(-1, Math.min(1, cos)));
  const align = Math.exp(-(ang * ang) / (2 * width * width));
  const fall = Math.max(0.25, 1 - d / 1400);
  return Math.min(1, align * fall * (0.92 + Math.random() * 0.12));
}
function updateScope(dt) {
  const c = me();
  const on = started && (c.mode === 'foot' || (c.mode === 'quad' && c.quadSeat === 1)) && c.held === 'scope';
  ui.scopeHud.classList.toggle('hidden', !on);
  if (!scopeSounds.growl && on) { scopeSounds.growl = new Loop('growl'); scopeSounds.engine = new Loop('engine'); }
  if (!on) { scopeSounds.growl?.set(0); scopeSounds.engine?.set(0); return; }
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
  const from = camera.position;
  const src = monster.alive ? (monster.inNest ? monster.nestPos : monster.pos) : null;
  const sGrowl = src ? signalStrength(from, fwd, src) : 0;
  const sEngine = quad.driver && c.mode !== 'quad' ? signalStrength(from, fwd, quad.pos) * (0.3 + Math.min(0.7, Math.abs(quad.speed) / 10)) : 0;
  let sScreech = 0, sCrawl = 0;
  flyers.list.forEach((f) => (sScreech = Math.max(sScreech, signalStrength(from, fwd, f.mesh.position, 0.3))));
  crawlers.list.forEach((k) => (sCrawl = Math.max(sCrawl, signalStrength(from, fwd, k.mesh.position, 0.3) * 0.8)));
  const vals = { growl: sGrowl, engine: sEngine, screech: sScreech, crawl: sCrawl };
  SCOPE_FREQS.forEach((f) => (document.getElementById('sc-' + f.id).style.width = `${Math.round(vals[f.id] * 100)}%`));
  ui.scopeBearing.textContent = `${Math.round(bearingOf(fwd))}°`;
  scopeSounds.growl.set(sGrowl * sGrowl * 0.9, 36);
  scopeSounds.engine.set(sEngine * 0.25, 50 + Math.abs(quad.speed) * 3, 900);
  viewModels.scope.userData.screen.material.color.setHSL(0.52, 0.8, 0.12 + sGrowl * 0.3);
  bearingTimer.t -= dt;
  if (sGrowl > 0.65 && bearingTimer.t <= 0) { bearingTimer.t = 0.6; paper.addBearing(from, fwd, '#1a7a66'); }
}
const bearingOf = (fwd) => ((deg(Math.atan2(fwd.x, -fwd.z)) + 360) % 360);

// ---------------------------------------------------------------------------
// Entrées
const keys = {};
const input = { forward: false, back: false, left: false, right: false, boost: false, jump: false };
let started = false;
let zoom = false;
const lookQuad = { yaw: 0, pitch: 0.25, idle: 9 };
const seatLook = { yaw: 0, pitch: -0.32 };
let mapOpen = false;
let ePress = 0;
const settingsMenu = createSettingsMenu((s) => applySettings(s));

function anyOverlay() { return table.open || settingsMenu.open || mapOpen; }

addEventListener('keydown', (e) => {
  if (!started) return;
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
  const c = me();
  if (e.code === 'Escape') { if (table.open) table.toggle(false); else if (mapOpen) toggleMap(false); else settingsMenu.toggle(); return; }
  if (table.open) { if (e.code === 'KeyE') table.toggle(false); return; }
  if (settingsMenu.open) return;
  if (radioOpen) {
    const m = e.code.match(/^(?:Digit|Numpad)(\d)$/);
    if (m) { radioSend((+m[1] + 9) % 10); return; }
    if (e.code === 'KeyT') { radioMenu(false); return; }
  }
  if (e.code === 'Tab') { e.preventDefault(); if (net.solo) switchChar(); return; }
  if (e.code === 'KeyV' && !e.repeat) { c.ptt = true; voice.setTalking(true); radioCrackle(0.12, 0.05); }
  if (c.mode === 'seat') {
    const dial = cannon.dial;
    const m = e.code.match(/^(?:Digit|Numpad)(\d)$/);
    if (m) { dial.typeDigit(+m[1]); clank(cannon.seatWorld(), 3); return; }
    if (e.code === 'ArrowLeft' || e.code === 'Backspace') { dial.moveSel(-1); e.preventDefault(); return; }
    if (e.code === 'ArrowRight') { dial.moveSel(1); return; }
    if (e.code === 'ArrowUp') { dial.stepSel(1); clank(cannon.seatWorld(), 3); e.preventDefault(); return; }
    if (e.code === 'ArrowDown') { dial.stepSel(-1); clank(cannon.seatWorld(), 3); e.preventDefault(); return; }
    if (e.code === 'Minus' || e.code === 'NumpadSubtract' || e.code === 'Space') { dial.toggleSign(); clank(cannon.seatWorld(), 2.5); return; }
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { aimFromDial(); return; }
    if (e.code === 'KeyF') { doFire(); return; }
    if (e.code === 'KeyN' && notebook) { dial.setAz(notebook.az); flashMsg('Azimut recopié du carnet', 1.5); return; }
  }
  keys[e.code] = true;
  if (e.code === 'KeyE' && !e.repeat) { ePress = performance.now(); const it = currentInteraction(); if (it && !it.hold) it.run(); applyModeUI(); }
  if (e.code === 'KeyT') radioMenu();
  if (e.code === 'KeyL' && (c.mode === 'foot' || (c.mode === 'quad' && c.quadSeat === 1))) {
    if (!c.held || c.held === 'scope' || c.held === 'compass') setHeld(c, c.held === 'scope' ? null : 'scope');
    else flashMsg('Mains prises : pose d’abord ce que tu portes', 2);
  }
  if (e.code === 'KeyB' && c.mode === 'foot') { if (!c.held || c.held === 'compass' || c.held === 'scope') setHeld(c, c.held === 'compass' ? null : 'compass'); }
  if (e.code === 'KeyH' && c.mode === 'quad' && c.quadSeat === 0) quad.toggleLights();
  if (e.code === 'KeyR' && c.held === 'sniper' && rifle.reload === 0 && rifle.mag < 5) { rifle.reload = 2.2; clank(camera.position, 2.2); }
  if (e.code === 'KeyC') shellCam = !shellCam;
  if (e.code === 'KeyM') toggleMap();
});
addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'KeyV' && started) { me().ptt = false; voice.setTalking(false); radioCrackle(0.08, 0.04); }
});

function toggleMap(on = !mapOpen) { mapOpen = on; ui.paper.classList.toggle('hidden', !on); if (on) paper.draw(ui.paperMap); }

function readInput() {
  const block = me().mode === 'seat' || me().mode === 'light' || anyOverlay() || radioOpen && false;
  input.forward = !block && (keys.KeyW || keys.ArrowUp);
  input.back = !block && (keys.KeyS || keys.ArrowDown);
  input.left = !block && (keys.KeyA || keys.ArrowLeft);
  input.right = !block && (keys.KeyD || keys.ArrowRight);
  input.boost = !block && (keys.ShiftLeft || keys.ShiftRight) && !(me().held === 'sniper' && zoom);
  input.jump = !block && keys.Space;
}

let rightDrag = false;
const mouseNDC = new THREE.Vector2();
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => {
  if (!started || anyOverlay()) return;
  const c = me();
  if (c.mode === 'seat') {
    if (e.button === 2) { rightDrag = true; return; }
    mouseNDC.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(mouseNDC, camera); raycaster.far = 5;
    const hit = raycaster.intersectObjects(cannon.dial.clickables, false)[0];
    if (hit) {
      const a = cannon.dial.click(hit);
      if (a === 'aim') aimFromDial();
      else if (a === 'fire') doFire();
      else if (a === 'drum') clank(cannon.seatWorld(), 3);
    }
    return;
  }
  if (document.pointerLockElement !== canvas) { canvas.requestPointerLock?.(); return; }
  if (e.button === 2) { zoom = true; return; }
  if (e.button === 0) {
    if (c.mode === 'light') { lightCtl.on = !lightCtl.on; clank(searchlight.pos, 1.5); return; }
    if (c.mode === 'quad') laserMark();
    else if (c.held === 'sniper') shootRifle();
    else if (!c.held || c.held === 'scope' || c.held === 'compass') laserMark();
  }
});
addEventListener('mouseup', (e) => { if (e.button === 2) { zoom = false; rightDrag = false; } });
addEventListener('mousemove', (e) => {
  if (!started || anyOverlay()) return;
  const c = me();
  const inv = settings.invertY ? -1 : 1;
  if (c.mode === 'seat') {
    if (rightDrag) { seatLook.yaw -= e.movementX * 0.004 * settings.sens; seatLook.pitch = THREE.MathUtils.clamp(seatLook.pitch - e.movementY * 0.004 * settings.sens * inv, -1.0, 0.9); }
    return;
  }
  if (document.pointerLockElement !== canvas) return;
  const sens = (zoom ? (c.held === 'sniper' ? 0.00035 : 0.0008) : 0.0024) * settings.sens;
  if (c.mode === 'light') {
    lightCtl.yaw -= e.movementX * sens * 0.6;
    lightCtl.pitch = THREE.MathUtils.clamp(lightCtl.pitch - e.movementY * sens * 0.6 * inv, -0.6, 0.5);
    return;
  }
  if (c.mode === 'quad') {
    lookQuad.yaw -= e.movementX * sens;
    lookQuad.pitch = THREE.MathUtils.clamp(lookQuad.pitch + e.movementY * 0.002 * settings.sens * inv, -0.35, 1.1);
    lookQuad.idle = 0;
  } else {
    c.yaw -= e.movementX * sens;
    c.pitch = THREE.MathUtils.clamp(c.pitch - e.movementY * sens * inv, -1.4, 1.4);
  }
});

// ---------------------------------------------------------------------------
// Interface
const $ = (id) => document.getElementById(id);
const ui = {
  hud: $('hud'), role: $('role'), timer: $('timer'), hp: $('hp'), msg: $('msg'), help: $('help'),
  quadHud: $('quad-hud'), sonar: $('sonar-fill'), notebook: $('notebook'),
  gunHud: $('gun-hud'), status: $('gun-status'), marks: $('marks'), prompt: $('prompt'), cross: $('cross'),
  sniper: $('sniper-overlay'), hurt: $('hurt'), breath: $('breath'), radioLog: $('radio-log'), radioMenu: $('radio-menu'),
  net: $('net-status'), compass: $('compass'), compassStrip: $('compass-strip'), paper: $('paper'), paperMap: $('paper-map'),
  scopeHud: $('scope-hud'), scopeBearing: $('scope-bearing'), ammo: $('ammo-hud'), cine: $('cine-bars'),
};
let msgTimer = 0;
function flashMsg(t, dur = 3) { if (!t) return; ui.msg.textContent = t; ui.msg.style.opacity = 1; msgTimer = dur; }
$('gear').addEventListener('click', () => settingsMenu.toggle());
settingsMenu.onMic = async () => { initAudio(); return voice.enable(); };

// boussole : bande graduée qui défile
{
  let html = '';
  for (let k = -2; k < 3; k++) for (let a = 0; a < 360; a += 15) {
    const lab = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SO', 270: 'O', 315: 'NO' }[a];
    html += `<span class="${lab ? 'c' : ''}">${lab || a}</span>`;
  }
  ui.compassStrip.innerHTML = html;
}
function updateCompass(c) {
  const show = started && (c.held === 'compass' || c.mode === 'quad');
  ui.compass.classList.toggle('hidden', !show);
  if (!show) return;
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
  const b = bearingOf(fwd);
  ui.compassStrip.style.left = `${210 - (24 * 30 * 2 + (b / 15) * 30) - 15}px`;
  viewModels.compass.userData.needle.rotation.y = deg2rad(b);
}
const deg2rad = (d) => (d * Math.PI) / 180;

function switchChar() {
  mySlot = (mySlot + 1) % chars.length;
  if (me().mode === 'seat' && document.pointerLockElement) document.exitPointerLock();
  shellCam = false; zoom = false;
  applyModeUI();
  beep(520 + mySlot * 120, 0.08, 0.08);
}

function applyModeUI() {
  const c = me(); const S = SLOTS[c.slot];
  ui.role.textContent = `${S.icon} ${c.name.toUpperCase()} — ${{ foot: 'à pied', light: 'au projecteur', quad: c.quadSeat === 1 ? 'passager du quad' : 'pilote du quad', seat: 'au poste de tir' }[c.mode]}${net.online ? ` · partie ${net.code}${net.isHost ? ' (hôte)' : ''}` : ''}`;
  ui.gunHud.classList.toggle('hidden', c.mode !== 'seat');
  ui.quadHud.classList.toggle('hidden', c.mode !== 'quad');
  const common = `${net.solo ? '<b>Tab</b> autre personnage · ' : '<b>V</b> talkie · '}<b>E</b> interagir · <b>M</b> carte · <b>T</b> radio · <b>Échap</b> réglages`;
  ui.help.innerHTML = {
    light: `${common}<br>Projecteur : souris pour orienter le faisceau · <b>clic</b> allumer / éteindre · <b>clic droit</b> zoom · <b>E</b> lâcher<br>Attention : la lumière attire les volants (pratique pour les éloigner des éclaireurs !)`,
    seat: `${common}<br>Pupitre : tape les chiffres (ou clic sur un tambour) · ←→ choisir · ↑↓ tourner · <b>Espace</b> signe de la hausse · <b>N</b> azimut du carnet<br><b>Entrée</b> ou manivelle : pointer · <b>F</b> ou levier : FEU · clic droit + souris : regarder`,
    quad: c.quadSeat === 1 ? `${common}<br>Passager : souris regarder · <b>clic</b> marquer au laser · <b>L</b> écouteur` : `${common}<br><b>ZQSD</b> conduire · <b>Maj</b> turbo · <b>clic</b> laser · <b>H</b> phares (attirent les volants !)`,
    foot: `${common}<br><b>ZQSD</b> marcher · <b>Maj</b> courir · <b>L</b> écouteur · <b>B</b> boussole · <b>clic</b> ${c.held === 'sniper' ? 'tirer · <b>clic droit</b> viser · <b>Maj</b> retenir son souffle · <b>R</b> recharger' : 'marquer au laser'}`,
  }[c.mode];
  ui.ammo.classList.toggle('hidden', c.held !== 'sniper');
  ui.ammo.textContent = `Balles : ${'▮'.repeat(rifle.mag)}${'▯'.repeat(5 - rifle.mag)}`;
}

function aimFromDial() {
  const d = cannon.dial;
  const az = d.az, el = d.el;
  if (el < -8 || el > 45) { ui.status.textContent = `Hausse ${el.toFixed(1)}° impossible (entre −8° et 45°)`; beep(200, 0.25); return; }
  net.act('aim', { az, el, target: pendingTarget });
  ui.status.textContent = `Pointage : azimut ${az.toFixed(1)}° · hausse ${el.toFixed(1)}°`;
  beep(660, 0.06);
}
function doFire() {
  cannon.dial.pullLever();
  clank(cannon.seatWorld(), 0.7);
  const type = cannon.dial.shell, charge = cannon.dial.charge;
  if (!cannon.rack.length) { ui.status.textContent = 'Râtelier vide ! Il faut des obus du QG.'; flashMsg('Râtelier vide : va chercher des obus au QG', 3); return; }
  if (!cannon.aimed) { ui.status.textContent = 'Règle azimut et hausse puis tourne la manivelle (Entrée)'; return; }
  net.act('fire', { type, charge });
}

$('restart').addEventListener('click', () => net.act('restart'));

function showScore(title, text, g, final) {
  $('end-title').textContent = title; $('end-text').textContent = text;
  const st = g.stats || {};
  $('score-table').innerHTML = [
    ['Manche', `${(g.round || 0) + 1} / 3`], ['Village', `${g.vhp}%`], ['Obus tirés', g.shots], ['Coups au but (bête)', st.hits || 0], ['Nids détruits', st.nests || 0],
    ['Volants abattus', st.flyers || 0], ['Rampants détruits', st.crawlers || 0], ['Tirs amis', st.friendly || 0], ['SCORE', g.score],
  ].map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('');
  $('restart').classList.toggle('hidden', !final);
  $('end').classList.remove('hidden');
  if (!final) setTimeout(() => { if (G.status === 'playing' || G.status === 'inter') $('end').classList.add('hidden'); }, 9000);
  if (final && document.pointerLockElement) document.exitPointerLock();
}

// blessure d'un personnage (chez son propriétaire)
function hurtChar(c, friendly) {
  if (c.ko > 0) return;
  c.hp -= 1;
  if (c === me()) { fx.shake(0.8); ui.hurt.style.opacity = 1; setTimeout(() => (ui.hurt.style.opacity = 0), 350); if (friendly) flashMsg('Aïe ! Un obus est tombé tout près de toi !', 2.5); }
  if (c.mode === 'quad') quad.speed *= 0.3;
  if (c.hp <= 0) {
    if (c.mode === 'quad') exitQuad(c);
    if (c.mode === 'seat') standCannon(c);
    c.ko = 6;
    if (c.held === 'sniper') freeClaim('rifle', c.slot);
    setHeld(c, null);
    if (c === me()) flashMsg(`${c.name} est à terre ! Retour à la colline…`, 4);
  }
}

// ---------------------------------------------------------------------------
// Caméras
const camPos = new THREE.Vector3(), camTarget = new THREE.Vector3();
let titleT = 0;

function updateCamera(dt) {
  const c = me();
  vmHolder.clear();
  if (!started) {
    titleT += dt;
    const cp = cannon.root.position, a = 0.9 + titleT * 0.05;
    camera.position.lerp(camPos.set(cp.x + Math.sin(a) * 26, cp.y + 9, cp.z + Math.cos(a) * 26), 0.05);
    camera.lookAt(cp.x, cp.y + 4, cp.z - 30);
    return;
  }
  ui.cine.classList.toggle('hidden', !(cine > 0));
  if (cine > 0) {
    // caméra cinéma : plan de côté pendant le tir
    cine -= dt;
    const t = 3.2 - cine;
    const side = new THREE.Vector3(Math.cos(cannon.yaw), 0, -Math.sin(cannon.yaw));
    const fwd = new THREE.Vector3(-Math.sin(cannon.yaw), 0, -Math.cos(cannon.yaw));
    const base = cannon.root.position;
    const p = base.clone().addScaledVector(side, 11 - t * 0.6).addScaledVector(fwd, -2 + t * 1.2).add(new THREE.Vector3(0, 3.2 + t * 0.3, 0));
    camera.position.copy(p);
    camera.lookAt(cannon.muzzleWorld().addScaledVector(fwd, -2));
    c.model.visible = true;
    if (Math.abs(camera.fov - 50) > 0.01) { camera.fov = 50; camera.updateProjectionMatrix(); }
    return;
  }
  if (shellCam && shells.length) {
    const s = shells[shells.length - 1];
    camera.position.lerp(s.mesh.position.clone().add(s.vel.clone().normalize().multiplyScalar(-14)).add(new THREE.Vector3(0, 4, 0)), 0.25);
    camera.lookAt(s.mesh.position);
    return;
  }
  let fov = BASE_FOV;
  if (c.mode === 'seat') {
    const eye = cannon.seatWorld().add(new THREE.Vector3(0, 0.78, 0));
    camera.position.copy(eye);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(seatLook.pitch, cannon.yaw + seatLook.yaw, 0);
    fov = 64;
    c.model.visible = false;
  } else if (c.mode === 'light') {
    camera.position.copy(searchlight.eye());
    camera.rotation.order = 'YXZ';
    camera.rotation.set(lightCtl.pitch, lightCtl.yaw, 0);
    fov = zoom ? 30 : 60;
    c.model.visible = false;
  } else if (c.mode === 'quad') {
    lookQuad.idle += dt;
    if (lookQuad.idle > 1.5 && Math.abs(quad.speed) > 2 && c.quadSeat === 0) lookQuad.yaw *= Math.exp(-dt * 1.5);
    const yaw = quad.heading + lookQuad.yaw;
    const dist = 7.5, cp = Math.cos(lookQuad.pitch);
    camPos.set(quad.pos.x + Math.sin(yaw) * cp * dist, quad.pos.y + 1.6 + Math.sin(lookQuad.pitch) * dist, quad.pos.z + Math.cos(yaw) * cp * dist);
    camPos.y = Math.max(camPos.y, heightAt(camPos.x, camPos.z) + 0.6);
    camera.position.lerp(camPos, Math.min(1, dt * 10));
    camTarget.set(quad.pos.x, quad.pos.y + 1.6, quad.pos.z);
    const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    camera.lookAt(camTarget.clone().addScaledVector(fwd, 6).add(new THREE.Vector3(0, -Math.sin(lookQuad.pitch) * 3 + 0.8, 0)));
    c.model.visible = true;
  } else {
    // à pied : première personne
    const bob = Math.sin(c.walkT * 2) * 0.04 * (1 - rifle.ads);
    camera.position.copy(c.eye).add(new THREE.Vector3(0, bob, 0));
    camera.rotation.order = 'YXZ';
    let sx = 0, sy = 0;
    if (c.held === 'sniper' && rifle.ads > 0.5) {
      // respiration : la lunette dérive en « 8 » ; Maj la stabilise
      const a = rifle.holding ? 0.15 : rifle.breath < 0.05 ? 2.2 : 1;
      sx = Math.sin(rifle.swayT * 0.9) * 0.0045 * a; sy = Math.sin(rifle.swayT * 1.8) * 0.003 * a;
    }
    camera.rotation.set(c.pitch + sy + rifle.kick * 0.02, c.yaw + sx, 0);
    c.model.visible = false;
    const held = c.held === 'shell' ? shellVM[c.heldType] : viewModels[c.held];
    if (held) {
      vmHolder.add(held);
      if (c.held === 'sniper') {
        // de la hanche à l'œil
        const k = rifle.ads;
        held.position.set(THREE.MathUtils.lerp(0.22, 0, k), THREE.MathUtils.lerp(-0.22, -0.13, k) + Math.sin(c.walkT * 2) * 0.01 * (1 - k), THREE.MathUtils.lerp(-0.45, -0.3, k) + rifle.kick * 0.09);
        held.rotation.x = rifle.kick * 0.12;
        held.visible = k < 0.92;
      } else if (c.held === 'shell') {
        held.position.y = -0.38 + Math.sin(c.walkT * 2) * 0.01;
      } else held.position.y = (c.held === 'scope' ? -0.26 : -0.22) + Math.sin(c.walkT * 2) * 0.01;
    }
    if (c.held === 'sniper') fov = THREE.MathUtils.lerp(BASE_FOV, 9, Math.max(0, (rifle.ads - 0.6) / 0.4));
    else if (zoom && c.held === 'scope') fov = 28;
  }
  if (Math.abs(camera.fov - fov) > 0.01) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 14); camera.updateProjectionMatrix(); }
  ui.sniper.classList.toggle('hidden', !(c.held === 'sniper' && c.mode === 'foot' && rifle.ads > 0.92));
  ui.cross.style.display = c.mode === 'seat' || (c.held === 'sniper' && rifle.ads > 0.5) ? 'none' : 'block';
}

// ---------------------------------------------------------------------------
// Collisions à pied
function collide(pos, r) {
  for (const t of trunkGrid.near(pos.x, pos.z)) {
    const [tx, tz, tr] = t; if (!tr) continue;
    const dx = pos.x - tx, dz = pos.z - tz, d = Math.hypot(dx, dz), min = tr + r;
    if (d < min && d > 1e-4) { pos.x = tx + dx / d * min; pos.z = tz + dz / d * min; }
  }
  for (const b of bunker.colliders) boxPush(pos, r, b);
  const cx = cannon.root.position.x, cz = cannon.root.position.z;
  let dx = pos.x - cx, dz = pos.z - cz, d = Math.hypot(dx, dz);
  if (d < 3.3 + r) { pos.x = cx + dx / d * (3.3 + r); pos.z = cz + dz / d * (3.3 + r); }
  dx = pos.x - cx; dz = pos.z - cz; d = Math.hypot(dx, dz);
  const ang = Math.atan2(dx, dz);
  if (Math.abs(ang) > 0.5 && d > 6.9 && d < 8.3) {
    const out = d > 7.6 ? 8.3 : 6.9;
    pos.x = cx + dx / d * out; pos.z = cz + dz / d * out;
  }
  pos.x = THREE.MathUtils.clamp(pos.x, -480, 480); pos.z = THREE.MathUtils.clamp(pos.z, -480, 480);
}
function boxPush(pos, r, [x0, z0, x1, z1]) {
  if (pos.x < x0 - r || pos.x > x1 + r || pos.z < z0 - r || pos.z > z1 + r) return;
  const px = [pos.x - (x0 - r), (x1 + r) - pos.x], pz = [pos.z - (z0 - r), (z1 + r) - pos.z];
  const m = Math.min(px[0], px[1], pz[0], pz[1]);
  if (m === px[0]) pos.x = x0 - r; else if (m === px[1]) pos.x = x1 + r; else if (m === pz[0]) pos.z = z0 - r; else pos.z = z1 + r;
}
quad.extraCollide = (pos, r) => { for (const b of bunker.colliders) boxPush(pos, r, b); };

// ---------------------------------------------------------------------------
// Réglages
function applySettings(s) {
  const q = s.quality;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, q === 'bas' ? 0.85 : q === 'moyen' ? 1.25 : 1.75));
  bloom.enabled = q !== 'bas';
  sky.uniforms.uCloudQuality.value = q === 'bas' ? 0 : 1;
  undergrowth?.setQuality(q);
  if (pineLOD) pineLOD.radius = q === 'bas' ? 75 : q === 'moyen' ? 130 : 180;
  setVolumes({ master: s.master, music: s.music, voice: s.voice });
  resize();
}

// ---------------------------------------------------------------------------
// Salle d'attente : solo, créer, rejoindre
const voice = new Voice(net);
let music = null;
const params = new URLSearchParams(location.search);
$('pname').value = localStorage.getItem('canon-name') || '';
if (params.get('code')) $('jcode').value = params.get('code').toUpperCase();
const lobbyErr = (t) => ($('lobby-err').textContent = t || '');

function beginAudio() {
  initAudio(); applySettings(settings);
  if (!music) music = new Music(campfire.group.position.clone().add(new THREE.Vector3(0, 1.5, 0)));
}
$('solo').addEventListener('click', () => {
  beginAudio();
  net.solo = true; mySlot = 2; net.slot = 2;
  enterGame();
  net.act('start');
});
$('create').addEventListener('click', () => connectTo({ t: 'create' }));
$('join').addEventListener('click', () => connectTo({ t: 'join', code: $('jcode').value.trim().toUpperCase() }));
async function connectTo(what) {
  beginAudio(); lobbyErr('Connexion…');
  if (!Net.available()) { lobbyErr('Ici (aperçu), seul le mode solo marche. Le multijoueur marche sur le site en ligne.'); return; }
  const name = $('pname').value.trim() || 'Joueur'; localStorage.setItem('canon-name', name);
  try {
    await net.connect({ ...what, name, slot: what.t === 'create' ? 2 : undefined });
    lobbyErr('');
    mySlot = net.slot;
    showRoom();
    history.replaceState(null, '', `?code=${net.code}`);
  } catch (e) { lobbyErr(e.message); }
}
function showRoom() {
  $('lobby-home').classList.add('hidden'); $('lobby-room').classList.remove('hidden');
  $('room-code').textContent = net.code;
  $('room-link').value = `${location.origin}${location.pathname}?code=${net.code}`;
  renderSlots();
}
$('copy-link').addEventListener('click', () => { navigator.clipboard?.writeText($('room-link').value); $('copy-link').textContent = 'Copié !'; });
function renderSlots() {
  const box = $('slots'); if (!box) return;
  box.innerHTML = SLOTS.map((s, i) => {
    const p = net.roster.find((r) => r.slot === i);
    return `<div class="slot ${p ? (p.id === net.id ? 'mine' : 'taken') : ''}" data-i="${i}"><b>${s.icon} ${s.name}</b>${p ? `${p.name}${p.online ? '' : ' (déconnecté)'}${p.id === net.hostId ? ' · hôte' : ''}` : '<i>libre</i>'}</div>`;
  }).join('');
  box.querySelectorAll('.slot').forEach((el) => el.addEventListener('click', () => { const i = +el.dataset.i; if (!net.roster.some((r) => r.slot === i)) net.send({ t: 'slot', slot: i }); }));
}
net.on('roster', () => {
  renderSlots();
  const meR = net.roster.find((r) => r.id === net.id);
  if (meR && meR.slot !== net.slot) { net.slot = meR.slot; if (!started) mySlot = net.slot; }
  for (const c of chars) c.model.visible = occupied(c.slot);
  if (started) applyModeUI();
});
$('enter').addEventListener('click', () => {
  mySlot = net.slot; enterGame();
  if (net.isHost) net.act('start');
});

function enterGame() {
  started = true;
  $('title').classList.add('hidden');
  ui.hud.classList.remove('hidden');
  // position de départ du personnage
  const c = me();
  const st = START[mySlot]();
  if (c.mode === 'foot') { c.pos.set(st.x, walkHeight(st.x, st.z), st.z); }
  applyModeUI();
  try { canvas.requestPointerLock?.(); } catch (e) { /* ignoré */ }
}

// reconnexion automatique si on recharge la page
{
  const saved = Net.savedSession();
  if (saved && Net.available()) {
    lobbyErr('Reconnexion à la partie ' + saved.code + '…');
    net.connect({ t: 'rejoin', code: saved.code, token: saved.token, name: saved.name })
      .then(() => { mySlot = net.slot; showRoom(); lobbyErr(''); })
      .catch(() => lobbyErr(''));
  }
}

// ---------------------------------------------------------------------------
// Boucle
const timer = new THREE.Timer();
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
  const scale = h * renderer.getPixelRatio();
  smoke.setScale(scale); glow.setScale(scale); halos.setScale(scale);
}
addEventListener('resize', resize);
applySettings(settings);

function inForest(c) {
  const p = posOf(c);
  return Math.hypot(p.x - C.x, p.z - C.z) > 140 && p.z < 220;
}

// brouillard qui respire : nappes plus denses par moments
function updateFog(t) {
  const k = 1 + 0.22 * Math.sin(t * 0.045) + 0.12 * Math.sin(t * 0.13 + 1.7);
  scene.fog.density = FOG.density * k;
}

const waterSound = { loop: null };
let fpsAcc = 0, fpsN = 0;

function tick() {
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.05) * (window.__timeScale || 1); // __timeScale : accélère pour les tests
  const t = timer.getElapsed();
  readInput();
  windUniforms.uTime.value = t; lightUniforms.uTime.value = t; sky.uniforms.uTime.value = t;
  updateFog(t);
  skyLife.update(dt, G.t);

  if (net.online && started) mySlot = net.slot; // en ligne, mon personnage = ma place sur le serveur
  const playing = started && (G.status === 'playing' || G.status === 'inter');
  const c = me();
  // le quad : piloté par moi, ou par un autre joueur (on suit sa position)
  if (claims.quadD === mySlot || (net.solo && claims.quadD >= 0)) quad.update(dt, input, playing && c.mode === 'quad' && c.quadSeat === 0 && claims.quadD === mySlot);
  else if (claims.quadD >= 0) quad.remoteUpdate(dt);
  else quad.update(dt, input, false);
  if (quad.justFlipped) {
    quad.justFlipped = false;
    for (const ch of chars) if (ch.mode === 'quad' && owned(ch)) { exitQuad(ch); if (ch === me()) flashMsg('Le quad s’est retourné ! Maintiens E à côté pour le remettre debout.', 4); hurtChar(ch); }
  }
  // remettre le quad sur ses roues (maintenir E)
  const it = playing ? currentInteraction() : null;
  if (it?.hold && keys.KeyE) { righting += dt; if (righting > 2.2) { righting = 0; net.act('qright'); } } else righting = 0;

  for (const ch of chars) {
    if (!owned(ch)) { updateRemoteChar(ch, dt); continue; }
    ch.litT = Math.max(0, ch.litT - dt);
    if (ch.ko > 0) {
      ch.ko -= dt;
      if (ch.ko <= 0) {
        ch.hp = 3; ch.mode = 'foot';
        ch.pos.set(C.x + rand(-4, 4), 0, C.z + 12); ch.pos.y = walkHeight(ch.pos.x, ch.pos.z);
      }
    }
    if (ch.mode === 'foot') {
      const wet = inWater(ch.pos.x, ch.pos.z);
      ch.update(dt, input, playing && ch === c && ch.ko <= 0 && !anyOverlay(), collide, wet ? 0.45 : 1);
    } else if (ch.mode === 'quad') {
      ch.pos.copy(quad.pos);
      ch.sitAt(quad.root.localToWorld(new THREE.Vector3(0, 1.3, ch.quadSeat === 1 ? 0.95 : 0.3)), quad.heading);
    } else if (ch.mode === 'seat') {
      const s = cannon.seatWorld();
      ch.pos.copy(s); ch.sitAt(s.clone().add(new THREE.Vector3(0, 0.55, 0)), cannon.yaw);
    } else if (ch.mode === 'light') {
      ch.yaw = lightCtl.yaw; ch.placeModel(false);
    }
    ch.model.visible = occupied(ch.slot) && (ch !== c || c.mode === 'quad' || cine > 0);
    if (ch.ko > 0 && ch.mode === 'foot') { ch.model.rotation.x = -Math.PI / 2 * Math.min(1, (6 - ch.ko) * 2); ch.model.position.y = ch.pos.y + 0.3; }
  }
  if (c.mode === 'quad' && quad.headlights) c.litT = Math.max(c.litT, 0.5);

  cannon.update(dt, t);
  if (net.isHost) { if (started) hostUpdate(dt); }
  else { monster.update(dt, G.t); flyers.updateRemote(dt); crawlers.updateRemote(dt); }
  updateShells(dt);
  updateBullets(dt);
  if (c.held === 'sniper') updateRifle(dt, c);
  campfire.update(t); searchlight.update(t, claims.light >= 0 ? lightCtl : null); landmarks.update(t, dt, smoke);
  craters.update(dt, smoke); tracks.update(dt); flares.update(dt, smoke); smokeCols.update(dt, smoke); shockwaves.update(dt);
  rackGroup.userData.rifle.visible = claims.rifle === -1;
  smoke.update(dt); glow.update(dt);
  paper.update(dt);
  undergrowth?.update(posOf(c));
  pineLOD.update(started ? posOf(c) : camera.position);
  if (table.open) { table.compute(); }
  if (Math.random() < dt * 2) table.paintTableTexture(bunker.mapTex);

  updateCamera(dt);
  if (shakeAmt > 0.001) {
    camera.position.add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(shakeAmt * 0.25));
    shakeAmt *= Math.exp(-dt * 6);
  }
  sky.mesh.position.copy(camera.position);
  sky.uniforms.uCam.value.copy(camera.position);
  updateLampPool(dt, posOf(c));
  updateListener(camera);
  updateScope(dt);
  updateCompass(c);
  music?.update();
  voice.update((id) => { const r = net.roster.find((p) => p.id === id); return r ? posOf(chars[r.slot]).clone().setY(posOf(chars[r.slot]).y + 1.6) : null; }, (id) => { const r = net.roster.find((p) => p.id === id); return r && chars[r.slot].ptt; });
  // bruit de la rivière au plus près
  if (started) {
    if (!waterSound.loop) waterSound.loop = new Loop('water', new THREE.Vector3());
    const p = posOf(c); const ri = riverInfo(p.x, p.z);
    waterSound.loop.move(new THREE.Vector3(ri.cx, heightAt(ri.cx, ri.cz) + 0.5, ri.cz));
    waterSound.loop.set(ri.dist < 60 ? 0.12 : 0);
  }
  netSend(dt);

  if (started) {
    const src = monster.inNest ? monster.nestPos : monster.pos;
    const dm = src.distanceTo(posOf(c));
    ui.sonar.style.width = `${Math.max(0, Math.min(100, (1 - dm / 180) * 100))}%`;
    if (G.status === 'inter') ui.timer.textContent = `☕ Pause : manche ${G.round + 2} dans ${Math.ceil(G.interT)} s`;
    else if (!monster.alive) ui.timer.textContent = '🏡 Village sauvé';
    else if (monster.inNest) ui.timer.textContent = `Manche ${G.round + 1}/3 · 🕳 La bête remonte : ${Math.floor(monster.emergeT / 60)}:${String(Math.floor(monster.emergeT % 60)).padStart(2, '0')}`;
    else { const eta = monster.distToVillage() / monster.speed; ui.timer.textContent = `Manche ${G.round + 1}/3 · ⏳ La bête atteint le village dans ~${Math.floor(eta / 60)}:${String(Math.floor(eta % 60)).padStart(2, '0')}${monster.pauseT > 0 ? ' · elle s’est arrêtée !' : ''}`; }
    const shellsTxt = cannon.rack.map((s) => SHELLS[s].short[0]).join('') || '—';
    ui.hp.textContent = `${'❤'.repeat(Math.max(0, c.hp))}${'♡'.repeat(3 - Math.max(0, c.hp))} · Village ${G.vhp}% · Râtelier [${shellsTxt}] · Score ${G.score}`;
    if (c.mode === 'seat' && cannon.phase === 'ready' && !cannon.isAiming && cannon.aimed && /Pointage|Chargement/.test(ui.status.textContent)) ui.status.textContent = cannon.rack.length ? `Prêt ! Obus ${SHELLS[cannon.dial.shell].name}, charge ${cannon.dial.charge} — tire le levier` : 'Plus d’obus !';
    ui.prompt.style.display = it && !anyOverlay() && c.mode !== 'seat' ? 'block' : 'none';
    if (it) ui.prompt.textContent = it.hold ? `[E] ${it.label}${righting > 0 ? ` ${'▮'.repeat(Math.ceil(righting / 0.3))}` : ''}` : `[E] ${it.label}`;
    msgTimer -= dt; if (msgTimer <= 0) ui.msg.style.opacity = 0;
    if (mapOpen) paper.draw(ui.paperMap);
  }
  fpsAcc += dt; fpsN++;

  composer.render();
  requestAnimationFrame(tick);
}

// interpolation des personnages des autres joueurs
function updateRemoteChar(c, dt) {
  const m = c.net;
  c.model.visible = occupied(c.slot) && !!m;
  if (!m) return;
  if (m.hd !== c.held || m.ht !== c.heldType) setHeld(c, m.hd, m.ht);
  c.hp = m.hp; c.ko = m.ko; c.litT = m.lit ? 1 : 0;
  if (m.md === 'quad') {
    c.mode = 'quad'; c.quadSeat = m.qs; c.pos.copy(quad.pos);
    c.sitAt(quad.root.localToWorld(new THREE.Vector3(0, 1.3, m.qs === 1 ? 0.95 : 0.3)), quad.heading);
    return;
  }
  if (m.md === 'light') { c.mode = 'light'; c.pos.set(m.x, m.y, m.z); c.yaw = m.yw; c.placeModel(false); return; }
  if (m.md === 'seat') { c.mode = 'seat'; const s = cannon.seatWorld(); c.pos.copy(s); c.sitAt(s.clone().add(new THREE.Vector3(0, 0.55, 0)), cannon.yaw); return; }
  c.mode = 'foot';
  const k = Math.min(1, dt * 10);
  const moved = Math.hypot(m.x - c.pos.x, m.z - c.pos.z);
  if (moved > 30) c.pos.set(m.x, m.y, m.z);
  c.pos.x += (m.x - c.pos.x) * k; c.pos.y += (m.y - c.pos.y) * k; c.pos.z += (m.z - c.pos.z) * k;
  let dy = m.yw - c.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); c.yaw += dy * k;
  c.walkT += moved * 1.6;
  c.placeModel(moved > 0.02);
  if (c.ko > 0) { c.model.rotation.x = -Math.PI / 2; c.model.position.y = c.pos.y + 0.3; }
}

resize();
tick();

// pour déboguer dans la console
window.__game = {
  scene, camera, cannon, quad, monster, flyers, crawlers, chars, G, claims, net, explode, setHeld, sitCannon, enterQuad, exitQuad, seatLook, table, paper, rifle,
  setSlot: (i) => { mySlot = i; applyModeUI(); }, hostRestart, startRound, flares, laserMark,
};
