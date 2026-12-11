import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { FOG, installHeightFog } from './fog.js';
import { createSky, MOON_DIR } from './sky.js';
import { WORLD, LANDMARKS, heightAt, toGrid, plateauHeight, regionName } from './world.js';
import { createTerrain, createForest, createVillage, createLanterns, createCampfire, TrunkGrid, windUniforms } from './environment.js';
import { Halos, createMushrooms, createFireflies, createSearchlight, lightUniforms, makeBeam } from './lights.js';
import { createLandmarks } from './landmarks.js';
import { Particles, spawnSmoke, spawnFire, spawnSparks, rand } from './particles.js';
import { Cannon, GRAVITY, shellGeometry, MAX_AMMO } from './cannon.js';
import { Quad } from './quad.js';
import { Monster, MONSTER_HP } from './monster.js';
import { Character, walkHeight } from './player.js';
import { Flyers } from './enemies.js';
import { initAudio, updateListener, boom, beep, clank, Loop } from './audio.js';
import { Minimap } from './minimap.js';
import { createGame } from './game.js';

installHeightFog();

// ---------------------------------------------------------------------------
// Rendu
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(FOG.color, FOG.density);
scene.background = FOG.color.clone();
const BASE_FOV = 68;
const camera = new THREE.PerspectiveCamera(BASE_FOV, window.innerWidth / window.innerHeight, 0.05, 6000);
scene.add(camera); // pour afficher les objets tenus en main

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.75, 0.55, 0.82);
composer.addPass(bloom);
composer.addPass(new OutputPass());

scene.add(new THREE.HemisphereLight('#4a5c94', '#1c1512', 1.1));
const moon = new THREE.DirectionalLight('#9fb2ea', 0.9);
moon.position.copy(MOON_DIR).multiplyScalar(500); scene.add(moon);
const sky = createSky(); scene.add(sky.mesh);

// ---------------------------------------------------------------------------
// Monde
const terrainMesh = createTerrain(); scene.add(terrainMesh);
const forest = createForest(); scene.add(forest.group);
// obstacles supplémentaires : repères, maisons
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

// Dépôt de munitions et râtelier du fusil, sur le plateau du canon
const C = WORLD.cannon;
const DEPOT = new THREE.Vector3(C.x + 15, walkHeight(C.x + 15, C.z + 16), C.z + 16);
const RACK = new THREE.Vector3(C.x - 6, walkHeight(C.x - 6, C.z + 13), C.z + 13);
const depotGroup = buildDepot(); scene.add(depotGroup);
const rackGroup = buildRifleRack(); scene.add(rackGroup);
extraColliders.push([DEPOT.x, DEPOT.z, 1.4]);
const trunkGrid = new TrunkGrid([...forest.trunks, ...extraColliders]);
halos.add(DEPOT.clone().add(new THREE.Vector3(0.9, 2.6, 0.1)), '#ffc070', 8, 0.1);
halos.build();

const lightSpots = [...lanterns.positions, ...landmarks.lightSpots, DEPOT.clone().add(new THREE.Vector3(0, 2.6, 0))];
const lampPool = [];
for (let i = 0; i < 6; i++) { const l = new THREE.PointLight('#ffb35c', 0, 28, 1.8); scene.add(l); lampPool.push(l); }
let lampTimer = 0;
function updateLampPool(dt, from) {
  lampTimer -= dt; if (lampTimer > 0) return; lampTimer = 0.4;
  const sorted = lightSpots.map((p) => [p, p.distanceToSquared(from)]).sort((a, b) => a[1] - b[1]);
  lampPool.forEach((l, i) => { const s = sorted[i]; if (!s) { l.intensity = 0; return; } l.position.copy(s[0]); l.intensity = 90; });
}

// Effets
const smoke = new Particles(scene, { max: 5000 });
const glow = new Particles(scene, { max: 3000, additive: true });
let shakeAmt = 0;
const fx = {
  smoke, glow,
  shake: (a) => { shakeAmt = Math.min(2, shakeAmt + a); },
  spawnShell: (pos, vel) => spawnShell(pos, vel),
  listener: () => camera.position,
};

const cannon = new Cannon(scene, fx);
const quad = new Quad(scene, fx, trunkGrid);
const monster = new Monster(scene, fx);
const flyers = new Flyers(scene, fx);
const minimap = new Minimap(document.getElementById('minimap'));
const game = createGame({ cannon, monster, quad });

// Personnages : l'éclaireur (sur le quad) et le tireur (à côté du canon)
const scout = new Character(scene, { name: 'Éclaireur', color: '#3a6ea5', x: quad.pos.x, z: quad.pos.z });
const gunner = new Character(scene, { name: 'Tireur', color: '#a5553a', x: C.x + 2, z: C.z + 11, yaw: 0 });
const chars = [scout, gunner];
let ctrl = 1; // on commence au canon
const me = () => chars[ctrl];
enterQuad(scout, true);
quad.rider.visible = false; // le modèle du personnage remplace le pilote intégré

function buildDepot() {
  const g = new THREE.Group(); g.position.copy(DEPOT);
  const wood = new THREE.MeshLambertMaterial({ color: '#6b4a30', flatShading: true });
  const brass = new THREE.MeshStandardMaterial({ color: '#c9a043', metalness: 0.85, roughness: 0.3 });
  for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.7, 0.9), wood); c.position.set((i % 2) * 1.5 - 0.7, 0.35 + Math.floor(i / 2) * 0.72, -0.8); c.rotation.y = 0.05 * i; g.add(c); }
  const open = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 1.0), wood); open.position.set(0, 0.25, 0.6); g.add(open);
  const sg = shellGeometry(1.1);
  for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(sg, brass); s.rotation.x = -Math.PI / 2; s.position.set(-0.6 + i * 0.3, 0.45, 0.6); g.add(s); }
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), wood); post.position.set(0.9, 1.3, 0.1); g.add(post);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffc070' })); bulb.position.set(0.9, 2.6, 0.1); g.add(bulb);
  return g;
}

function rifleModel(scale = 1) {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: '#7a4b2a', roughness: 0.6 });
  const metal = new THREE.MeshStandardMaterial({ color: '#2d3133', metalness: 0.8, roughness: 0.35 });
  const add = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; g.add(m); return m; };
  add(new THREE.BoxGeometry(0.07, 0.14, 0.7), wood, 0, -0.03, 0.15);
  add(new THREE.BoxGeometry(0.06, 0.18, 0.25), wood, 0, -0.08, 0.55);
  add(new THREE.CylinderGeometry(0.018, 0.022, 0.95, 8), metal, 0, 0.03, -0.55, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.035, 0.035, 0.36, 10), metal, 0, 0.12, 0.0, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.045, 0.035, 0.06, 10), metal, 0, 0.12, -0.2, Math.PI / 2);
  add(new THREE.BoxGeometry(0.02, 0.02, 0.08), metal, 0.05, 0.05, 0.12);
  g.scale.setScalar(scale);
  return g;
}

function buildRifleRack() {
  const g = new THREE.Group(); g.position.copy(RACK);
  const wood = new THREE.MeshLambertMaterial({ color: '#5a3c28', flatShading: true });
  for (const sx of [-0.6, 0.6]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.4, 0.1), wood); leg.position.set(sx, 0.7, 0); g.add(leg); }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.1), wood); bar.position.y = 1.2; g.add(bar);
  const r = rifleModel(1.2); r.rotation.set(-1.3, 0, 0); r.position.set(0, 0.7, 0.1); g.add(r);
  g.userData.rifle = r;
  return g;
}

// Objets tenus en main (vue à la 1re personne)
const viewModels = {
  shell: (() => { const m = new THREE.Mesh(shellGeometry(1.0), new THREE.MeshStandardMaterial({ color: '#c9a043', metalness: 0.85, roughness: 0.3 })); m.rotation.set(-0.15, 1.25, 0); m.position.set(0.2, -0.38, -0.7); return m; })(),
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
};
const vmHolder = new THREE.Group(); camera.add(vmHolder);

// ---------------------------------------------------------------------------
// Obus et explosions
const shells = [];
const shellGeo = new THREE.CapsuleGeometry(0.16, 0.6, 3, 8); shellGeo.rotateX(Math.PI / 2);
const shellMat = new THREE.MeshBasicMaterial({ color: '#ffd38a' });
let shellCam = false;

function spawnShell(pos, vel) {
  const m = new THREE.Mesh(shellGeo, shellMat); m.position.copy(pos); scene.add(m);
  shells.push({ mesh: m, vel: vel.clone(), t: 0 });
}

const flashPool = [];
for (let i = 0; i < 3; i++) { const l = new THREE.PointLight('#ff9a40', 0, 160, 1.5); scene.add(l); flashPool.push(l); }
const rings = [];
const ringGeo = new THREE.RingGeometry(0.85, 1, 48); ringGeo.rotateX(-Math.PI / 2);

function explode(p) {
  const l = flashPool.find((x) => x.intensity < 50) || flashPool[0];
  l.position.copy(p).add(new THREE.Vector3(0, 6, 0)); l.intensity = 22000;
  spawnFire(glow, p.clone().add(new THREE.Vector3(0, 2, 0)), 90, { spread: 6, speed: 26, size: 5, life: 0.9, gravity: -4 });
  spawnSparks(glow, p.clone().add(new THREE.Vector3(0, 1, 0)), 70, { speed: 40, life: 1.8 });
  spawnSmoke(smoke, p.clone().add(new THREE.Vector3(0, 3, 0)), 60, { spread: 4, up: 9, size: 6, life: 7, color: '#4a4440', alpha: 0.55 });
  spawnSmoke(smoke, p, 40, { spread: 8, up: 2, size: 4, life: 4, color: '#6e5c46', alpha: 0.5 });
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#ffcf8a', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
  ring.position.copy(p).add(new THREE.Vector3(0, 0.6, 0)); scene.add(ring); rings.push({ mesh: ring, t: 0 });
  boom(p, camera.position, { big: 1.6 });
  const d = camera.position.distanceTo(p);
  setTimeout(() => fx.shake(Math.max(0, 1.6 - d / 120)), (d / 340) * 1000);
  const r = game.onImpact(p);
  minimap.addImpact(p);
  setTimeout(() => {
    if (r.nest) flashMsg('Le nid s’effondre… la bête est ensevelie !', 5);
    else if (r.kill) flashMsg('Un dernier rugissement… LA BÊTE EST ABATTUE !', 5);
    else if (r.hit) flashMsg('Un rugissement dans la forêt… TOUCHÉ !');
    else flashMsg('Impact… aucun rugissement.', 2);
  }, (d / 340) * 1000 + 300);
}

function updateShells(dt) {
  for (let i = shells.length - 1; i >= 0; i--) {
    const s = shells[i];
    let hit = false;
    for (let k = 0; k < 4; k++) {
      const h = dt / 4;
      s.vel.y -= GRAVITY * h;
      s.mesh.position.addScaledVector(s.vel, h);
      const p = s.mesh.position;
      if (p.y <= heightAt(p.x, p.z) + 0.2) { hit = true; break; }
    }
    s.t += dt;
    s.mesh.lookAt(s.mesh.position.clone().add(s.vel));
    if (Math.random() < 0.9) glow.emit({ pos: s.mesh.position.clone(), vel: new THREE.Vector3(), life: 0.5, size: 1.1, grow: -1.5, color: new THREE.Color('#ffb060'), alpha: 0.8, drag: 0 });
    if (Math.random() < 0.6) smoke.emit({ pos: s.mesh.position.clone(), vel: new THREE.Vector3(rand(-0.3, 0.3), 0.3, rand(-0.3, 0.3)), life: 2.5, size: 0.8, grow: 1.2, color: new THREE.Color('#8e8e98'), alpha: 0.25, drag: 0.5 });
    if (hit || s.t > 30) {
      const p = s.mesh.position.clone(); p.y = heightAt(p.x, p.z);
      s.mesh.removeFromParent(); shells.splice(i, 1);
      if (hit) explode(p);
    }
  }
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i]; r.t += dt;
    const sc = 2 + r.t * 70; r.mesh.scale.set(sc, 1, sc); r.mesh.material.opacity = Math.max(0, 0.8 - r.t * 1.4);
    if (r.t > 0.6) { r.mesh.removeFromParent(); rings.splice(i, 1); }
  }
  flashPool.forEach((l) => (l.intensity *= Math.exp(-dt * 7)));
}

// ---------------------------------------------------------------------------
// Télémètre laser (marques)
const raycaster = new THREE.Raycaster();
const markObjs = [];

function laserMark() {
  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  raycaster.far = 220;
  const targets = [monster.root, monster.nest, terrainMesh];
  const hits = raycaster.intersectObjects(targets, true).filter((h) => h.distance > 2);
  if (!hits.length) { flashMsg('Télémètre : trop loin (220 m max)'); beep(220, 0.2); return; }
  const p = hits[0].point;
  const g = toGrid(p.x, p.z);
  game.addMark(g.X, g.Y);
  beep(1320, 0.08); setTimeout(() => beep(1760, 0.1), 90);
  const from = me().mode === 'quad' ? quad.root.localToWorld(new THREE.Vector3(0, 1.8, 0)) : camera.position.clone().add(new THREE.Vector3(0, -0.2, 0));
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([from, p]), new THREE.LineBasicMaterial({ color: '#ff3030' }));
  scene.add(line); setTimeout(() => line.removeFromParent(), 600);
  const flare = new THREE.Group();
  flare.position.set(p.x, heightAt(p.x, p.z), p.z);
  const pillar = makeBeam({ length: 140, radius: 1.6, color: '#ff3b3b', opacity: 0.5 });
  pillar.rotation.x = -Math.PI / 2; flare.add(pillar);
  scene.add(flare);
  markObjs.push({ obj: flare, t: 0 });
  if (markObjs.length > 4) markObjs.shift().obj.removeFromParent();
  flashMsg(`Cible marquée : X ${g.X} · Y ${g.Y}`);
}

// ---------------------------------------------------------------------------
// Monter / descendre, s'asseoir, porter
function enterQuad(c, silent = false) {
  c.mode = 'quad'; c.quad = quad; quad.driver = c;
  if (c.held === 'scope') setHeld(c, null);
  if (!silent) beep(500, 0.06, 0.06);
}
function exitQuad(c) {
  c.mode = 'foot'; quad.driver = null;
  const left = new THREE.Vector3(-Math.cos(quad.heading), 0, Math.sin(quad.heading)).multiplyScalar(1.6);
  c.pos.copy(quad.pos).add(left); c.pos.y = walkHeight(c.pos.x, c.pos.z);
  c.yaw = quad.heading; c.pitch = 0;
}
function sitCannon(c) { c.mode = 'seat'; cannon.gunnerSeated = c; seatLook.yaw = 0; seatLook.pitch = -0.32; if (document.pointerLockElement) document.exitPointerLock(); }
function standCannon(c) {
  c.mode = 'foot'; cannon.gunnerSeated = null;
  const p = cannon.turret.localToWorld(new THREE.Vector3(-3.7, 0, 2.1));
  c.pos.set(p.x, walkHeight(p.x, p.z), p.z); c.yaw = cannon.yaw; c.pitch = 0;
}

let rifleOnRack = true;
let rifleCooldown = 0;

// interaction disponible pour le personnage contrôlé
function currentInteraction() {
  const c = me();
  if (c.ko > 0) return null;
  if (c.mode === 'quad') return { label: 'Descendre du quad', run: () => exitQuad(c) };
  if (c.mode === 'seat') return { label: 'Se lever', run: () => standCannon(c) };
  const p = c.pos;
  const near = (v, r) => Math.hypot(v.x - p.x, v.z - p.z) < r;
  if (c.held === 'shell' && near(cannon.loadPointWorld(), 3.2)) {
    return cannon.ammo >= MAX_AMMO
      ? { label: 'Râtelier plein', run: () => beep(220, 0.15) }
      : { label: `Ranger l’obus dans le râtelier (${cannon.ammo}/${MAX_AMMO})`, run: () => { cannon.addAmmo(); setHeld(c, null); } };
  }
  if (near(DEPOT, 2.8)) {
    if (!c.held) return { label: 'Prendre un obus', run: () => { setHeld(c, 'shell'); clank(DEPOT, 1.4); } };
    if (c.held === 'shell') return { label: 'Reposer l’obus', run: () => setHeld(c, null) };
  }
  if (near(RACK, 2.4)) {
    if (!c.held && rifleOnRack) return { label: 'Prendre le fusil de précision', run: () => { rifleOnRack = false; setHeld(c, 'sniper'); clank(RACK, 2); } };
    if (c.held === 'sniper') return { label: 'Reposer le fusil', run: () => { rifleOnRack = true; setHeld(c, null); } };
  }
  if (!quad.driver && near(quad.pos, 2.8)) {
    if (c.held === 'shell' || c.held === 'sniper') return { label: 'Pose d’abord ce que tu portes', run: () => beep(220, 0.15) };
    return { label: 'Monter sur le quad', run: () => enterQuad(c) };
  }
  if (!cannon.gunnerSeated && near(cannon.seatWorld(), 2.4)) {
    if (c.held === 'shell' || c.held === 'sniper') return { label: 'Pose d’abord ce que tu portes', run: () => beep(220, 0.15) };
    return { label: 'S’asseoir au poste de tir', run: () => sitCannon(c) };
  }
  return null;
}

function setHeld(c, what) {
  c.held = what;
  let small = null;
  if (what === 'shell') { small = new THREE.Mesh(shellGeometry(1.0), viewModels.shell.material); small.rotation.x = Math.PI / 2; }
  else if (what === 'sniper') small = rifleModel(1);
  else if (what === 'scope') { small = viewModels.scope.clone(); small.position.set(0, 0, 0); }
  c.setHeldMesh(small);
}

// ---------------------------------------------------------------------------
// Fusil de précision
let recoilKick = 0;
function shootRifle() {
  if (rifleCooldown > 0) return;
  rifleCooldown = 1.1;
  const origin = camera.position.clone();
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  const hit = flyers.raycast(origin, dir);
  const end = origin.clone().addScaledVector(dir, hit ? hit.dist : 600);
  const muzzle = viewModels.sniper.localToWorld(new THREE.Vector3(0, 0.03, -1.0));
  const tracer = new THREE.Line(new THREE.BufferGeometry().setFromPoints([muzzle, end]), new THREE.LineBasicMaterial({ color: '#ffe0a0', transparent: true, opacity: 0.9 }));
  scene.add(tracer); setTimeout(() => tracer.removeFromParent(), 90);
  spawnFire(glow, muzzle, 8, { spread: 0.1, speed: 3, size: 0.4, life: 0.12 });
  boom(origin, origin, { big: 0.35, delayed: false });
  clank(origin, 2.6);
  fx.shake(0.15);
  recoilKick = 1;
  if (hit) { flyers.kill(hit.index, true); flashMsg('Volant abattu !', 1.2); }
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
  const on = started && c.mode === 'foot' && c.held === 'scope';
  document.getElementById('scope-hud').classList.toggle('hidden', !on);
  if (!scopeSounds.growl && on) { scopeSounds.growl = new Loop('growl'); scopeSounds.engine = new Loop('engine'); }
  if (!on) { scopeSounds.growl?.set(0); scopeSounds.engine?.set(0); return; }
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
  const from = camera.position;
  const src = monster.alive ? (monster.inNest ? monster.nestPos : monster.pos) : null;
  const sGrowl = src ? signalStrength(from, fwd, src) : 0;
  const sEngine = quad.driver ? signalStrength(from, fwd, quad.pos) * (0.3 + Math.min(0.7, Math.abs(quad.speed) / 10)) : 0;
  let sScreech = 0;
  flyers.list.forEach((f) => (sScreech = Math.max(sScreech, signalStrength(from, fwd, f.mesh.position, 0.3))));
  const vals = { growl: sGrowl, engine: sEngine, screech: sScreech };
  SCOPE_FREQS.forEach((f) => (document.getElementById('sc-' + f.id).style.width = `${Math.round(vals[f.id] * 100)}%`));
  const bearing = (((Math.atan2(fwd.x, -fwd.z) * 180) / Math.PI) + 360) % 360;
  document.getElementById('scope-bearing').textContent = `${Math.round(bearing)}°`;
  scopeSounds.growl.set(sGrowl * sGrowl * 0.9, 36);
  scopeSounds.engine.set(sEngine * 0.25, 50 + Math.abs(quad.speed) * 3, 900);
  viewModels.scope.userData.screen.material.color.setHSL(0.52, 0.8, 0.12 + sGrowl * 0.3);
  // trace la direction sur la carte quand le signal est fort
  bearingTimer.t -= dt;
  if (sGrowl > 0.65 && bearingTimer.t <= 0) { bearingTimer.t = 0.6; minimap.addBearing(from, fwd, '#5affd6'); }
  else if (sEngine > 0.6 && bearingTimer.t <= 0) { bearingTimer.t = 0.6; minimap.addBearing(from, fwd, '#ffb35c'); }
}

// ---------------------------------------------------------------------------
// Entrées
const keys = {};
const input = { forward: false, back: false, left: false, right: false, boost: false, jump: false };
let started = false;
let zoom = false;
const lookQuad = { yaw: 0, pitch: 0.25, idle: 9 };
const seatLook = { yaw: 0, pitch: -0.32 };

addEventListener('keydown', (e) => {
  if (!started) return;
  const c = me();
  if (e.code === 'Tab') { e.preventDefault(); switchChar(); return; }
  if (c.mode === 'seat') {
    const dial = cannon.dial;
    const m = e.code.match(/^(?:Digit|Numpad)(\d)$/);
    if (m) { dial.typeDigit(+m[1]); clank(cannon.seatWorld(), 3); return; }
    if (e.code === 'ArrowLeft' || e.code === 'Backspace') { dial.moveSel(-1); e.preventDefault(); return; }
    if (e.code === 'ArrowRight') { dial.moveSel(1); return; }
    if (e.code === 'ArrowUp') { dial.stepSel(1); clank(cannon.seatWorld(), 3); e.preventDefault(); return; }
    if (e.code === 'ArrowDown') { dial.stepSel(-1); clank(cannon.seatWorld(), 3); e.preventDefault(); return; }
    if (e.code === 'Minus' || e.code === 'NumpadSubtract' || e.code === 'Equal' || e.code === 'NumpadAdd' || e.code === 'Space') { dial.toggleSign(); clank(cannon.seatWorld(), 2.5); return; }
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { aimFromDial(); return; }
    if (e.code === 'KeyF') { doFire(); return; }
  }
  keys[e.code] = true;
  if (e.code === 'KeyE') { const it = currentInteraction(); if (it) it.run(); applyModeUI(); }
  if (e.code === 'KeyL' && c.mode === 'foot') {
    if (!c.held || c.held === 'scope') setHeld(c, c.held === 'scope' ? null : 'scope');
    else flashMsg('Mains prises : pose d’abord ce que tu portes', 2);
    applyModeUI();
  }
  if (e.code === 'KeyH' && c.mode === 'quad') quad.toggleLights();
  if (e.code === 'KeyR' && c.mode === 'quad') quad.reset();
  if (e.code === 'KeyC') shellCam = !shellCam;
  if (e.code === 'KeyM') minimap.toggleSize();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });

function readInput() {
  const seat = me().mode === 'seat';
  input.forward = !seat && (keys.KeyW || keys.ArrowUp);
  input.back = !seat && (keys.KeyS || keys.ArrowDown);
  input.left = !seat && (keys.KeyA || keys.ArrowLeft);
  input.right = !seat && (keys.KeyD || keys.ArrowRight);
  input.boost = keys.ShiftLeft || keys.ShiftRight;
  input.jump = keys.Space;
}

let rightDrag = false;
const mouseNDC = new THREE.Vector2();
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => {
  if (!started) return;
  const c = me();
  if (c.mode === 'seat') {
    if (e.button === 2) { rightDrag = true; return; }
    // clic sur le pupitre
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
    if (c.mode === 'quad') laserMark();
    else if (c.held === 'sniper') shootRifle();
    else if (!c.held || c.held === 'scope') laserMark();
  }
});
addEventListener('mouseup', (e) => { if (e.button === 2) { zoom = false; rightDrag = false; } });
addEventListener('mousemove', (e) => {
  if (!started) return;
  const c = me();
  if (c.mode === 'seat') {
    if (rightDrag) { seatLook.yaw -= e.movementX * 0.004; seatLook.pitch = THREE.MathUtils.clamp(seatLook.pitch - e.movementY * 0.004, -1.0, 0.9); }
    return;
  }
  if (document.pointerLockElement !== canvas) return;
  const sens = zoom ? 0.0006 : 0.0024;
  if (c.mode === 'quad') {
    lookQuad.yaw -= e.movementX * sens;
    lookQuad.pitch = THREE.MathUtils.clamp(lookQuad.pitch + e.movementY * 0.002, -0.35, 1.1);
    lookQuad.idle = 0;
  } else {
    c.yaw -= e.movementX * sens;
    c.pitch = THREE.MathUtils.clamp(c.pitch - e.movementY * sens, -1.4, 1.4);
  }
});

// ---------------------------------------------------------------------------
// Interface
const $ = (id) => document.getElementById(id);
const ui = {
  hud: $('hud'), role: $('role'), timer: $('timer'), hp: $('hp'), msg: $('msg'), help: $('help'),
  quadHud: $('quad-hud'), gps: $('gps-xy'), sonar: $('sonar-fill'),
  gunHud: $('gun-hud'), status: $('gun-status'), marks: $('marks'), prompt: $('prompt'), cross: $('cross'),
  sniper: $('sniper-overlay'), hurt: $('hurt'),
};
let msgTimer = 0;
function flashMsg(t, dur = 3) { if (!t) return; ui.msg.textContent = t; ui.msg.style.opacity = 1; msgTimer = dur; }

function switchChar() {
  ctrl = (ctrl + 1) % chars.length;
  if (me().mode === 'seat' && document.pointerLockElement) document.exitPointerLock();
  shellCam = false; zoom = false;
  applyModeUI();
  beep(ctrl === 1 ? 520 : 780, 0.08, 0.08);
}

function applyModeUI() {
  const c = me();
  ui.role.textContent = `${c === scout ? '🧭' : '🎯'} ${c.name.toUpperCase()} — ${{ foot: 'à pied', quad: 'en quad', seat: 'au poste de tir' }[c.mode]}`;
  ui.gunHud.classList.toggle('hidden', c.mode !== 'seat');
  ui.quadHud.classList.toggle('hidden', c.mode === 'seat');
  const common = '<b>Tab</b> autre personnage · <b>E</b> interagir · <b>M</b> carte · <b>C</b> suivre l’obus';
  ui.help.innerHTML = {
    seat: `${common}<br>Pupitre : tape les chiffres (ou clic haut/bas sur un tambour) · ←→ choisir · ↑↓ tourner · <b>Espace</b> ou <b>−</b> signe · <b>Entrée</b> ou manivelle : pointer · <b>F</b> ou levier : FEU · clic droit + souris : regarder`,
    quad: `${common}<br><b>ZQSD</b> conduire · <b>Maj</b> turbo · souris : regarder · <b>clic</b> marquer au laser · <b>H</b> phares · <b>R</b> replacer`,
    foot: `${common}<br><b>ZQSD</b> marcher · <b>Maj</b> courir · <b>Espace</b> sauter · <b>L</b> écouteur · <b>clic</b> ${c.held === 'sniper' ? 'tirer · <b>clic droit</b> lunette' : 'marquer au laser'}${c.held === 'scope' ? ' · <b>clic droit</b> zoom' : ''}`,
  }[c.mode];
}

function aimFromDial() {
  const X = cannon.dial.value(0), Y = cannon.dial.value(1);
  const s = cannon.aimAt(X, -Y);
  if (!s.ok) { ui.status.textContent = `X ${X} · Y ${Y} : ${s.reason}`; beep(200, 0.25); return; }
  ui.status.textContent = `Pointage X ${X} · Y ${Y} — ${Math.round(s.dist)} m, vol ${s.time.toFixed(1)} s`;
  beep(660, 0.06);
}

function doFire() {
  cannon.dial.pullLever();
  clank(cannon.seatWorld(), 0.7);
  if (cannon.ammo <= 0) { ui.status.textContent = 'Plus d’obus ! Va en chercher à la caisse.'; flashMsg('Râtelier vide : va chercher des obus à la caisse', 3); return; }
  if (game.fire()) ui.status.textContent = 'Chargement…';
  else if (cannon.isAiming) ui.status.textContent = 'Attends, le canon pivote…';
  else if (!cannon.aimed) ui.status.textContent = 'Encode X et Y puis tourne la manivelle (Entrée)';
}

game.on('marks', (marks) => {
  ui.marks.innerHTML = '';
  if (!marks.length) { ui.marks.innerHTML = '<li class="empty">Aucune marque</li>'; return; }
  marks.slice().reverse().forEach((m) => { const li = document.createElement('li'); li.textContent = `X ${m.X} · Y ${m.Y}`; ui.marks.appendChild(li); });
  minimap.setMarks(marks);
});

$('start').addEventListener('click', start);
$('restart').addEventListener('click', restart);

function start() {
  initAudio();
  started = true;
  $('title').classList.add('hidden');
  ui.hud.classList.remove('hidden');
  $('minimap').classList.remove('hidden');
  applyModeUI();
  try { canvas.requestPointerLock?.(); } catch (e) { /* ignoré */ }
  flashMsg('Quelque chose gronde sous la terre… trouvez le nid !', 5);
}

function restart() {
  monster.reset(); quad.reset(); game.reset(); flyers.reset();
  markObjs.forEach((m) => m.obj.removeFromParent()); markObjs.length = 0;
  minimap.clear();
  for (const c of chars) { c.hp = 3; c.ko = 0; }
  cannon.ammo = 2; cannon.syncRack();
  $('end').classList.add('hidden');
  flashMsg('Le sol tremble à nouveau…', 3);
}

game.on('end', (win) => {
  setTimeout(() => {
    $('end-title').textContent = win ? 'LE VILLAGE EST SAUVÉ' : 'LE VILLAGE EST TOMBÉ';
    $('end-text').textContent = win
      ? (game.state.nest ? `Le nid a été détruit avant que la bête ne sorte (${game.state.shots} tir(s)). Bravo !` : `La bête est abattue après ${game.state.shots} tir(s). Les lanternes du village brillent encore.`)
      : 'La bête a atteint les maisons. Il fallait la trouver plus vite…';
    $('end').classList.remove('hidden');
    if (document.pointerLockElement) document.exitPointerLock();
  }, win ? 3500 : 500);
});

// Les volants touchent un personnage
function onFlyerHit(c, pos) {
  spawnSparks(glow, pos, 40, { color: '#ff4a2a', speed: 15 });
  boom(pos, camera.position, { big: 0.3 });
  if (c.ko > 0) return;
  c.hp -= 1;
  if (c === me()) { fx.shake(0.8); ui.hurt.style.opacity = 1; setTimeout(() => (ui.hurt.style.opacity = 0), 350); }
  if (c.mode === 'quad') quad.speed *= 0.3;
  if (c.hp <= 0) {
    if (c.mode === 'quad') exitQuad(c);
    c.ko = 5;
    if (c.held === 'sniper') rifleOnRack = true;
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
  } else if (c.mode === 'quad') {
    lookQuad.idle += dt;
    if (lookQuad.idle > 1.5 && Math.abs(quad.speed) > 2) lookQuad.yaw *= Math.exp(-dt * 1.5);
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
    const bob = Math.sin(c.walkT * 2) * 0.04;
    camera.position.copy(c.eye).add(new THREE.Vector3(0, bob, 0));
    camera.rotation.order = 'YXZ';
    camera.rotation.set(c.pitch, c.yaw, 0);
    c.model.visible = false;
    if (c.held && viewModels[c.held]) {
      const vm = viewModels[c.held];
      vmHolder.add(vm);
      vm.position.y = (c.held === 'sniper' ? -0.22 : c.held === 'scope' ? -0.26 : -0.38) + Math.sin(c.walkT * 2) * 0.01;
      if (c.held === 'sniper') vm.position.z = -0.45 + recoilKick * 0.08;
      vm.visible = !(c.held === 'sniper' && zoom);
    }
    if (zoom && c.held === 'sniper') fov = 9;
    else if (zoom && c.held === 'scope') fov = 28;
  }
  if (Math.abs(camera.fov - fov) > 0.01) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 12); camera.updateProjectionMatrix(); }
  ui.sniper.classList.toggle('hidden', !(zoom && c.held === 'sniper' && c.mode === 'foot'));
  ui.cross.style.display = c.mode === 'seat' ? 'none' : 'block';
}

// ---------------------------------------------------------------------------
// Collisions à pied
function collide(pos, r) {
  for (const [tx, tz, tr] of trunkGrid.near(pos.x, pos.z)) {
    const dx = pos.x - tx, dz = pos.z - tz, d = Math.hypot(dx, dz), min = tr + r;
    if (d < min && d > 1e-4) { pos.x = tx + dx / d * min; pos.z = tz + dz / d * min; }
  }
  // tourelle du canon
  const cx = cannon.root.position.x, cz = cannon.root.position.z;
  let dx = pos.x - cx, dz = pos.z - cz, d = Math.hypot(dx, dz);
  if (d < 3.3 + r) { pos.x = cx + dx / d * (3.3 + r); pos.z = cz + dz / d * (3.3 + r); }
  // sacs de sable (ouverts à l'arrière, vers le sud)
  dx = pos.x - cx; dz = pos.z - cz; d = Math.hypot(dx, dz);
  const ang = Math.atan2(dx, dz); // 0 = vers +z (arrière)
  if (Math.abs(ang) > 0.5 && d > 6.9 && d < 8.3) {
    const out = d > 7.6 ? 8.3 : 6.9;
    pos.x = cx + dx / d * out; pos.z = cz + dz / d * out;
  }
  pos.x = THREE.MathUtils.clamp(pos.x, -480, 480); pos.z = THREE.MathUtils.clamp(pos.z, -480, 480);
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
addEventListener('resize', resize); resize();

function inForest(c) {
  const p = c.mode === 'quad' ? quad.pos : c.pos;
  return Math.hypot(p.x - C.x, p.z - C.z) > 140 && p.z < 220;
}

function tick() {
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.05);
  const t = timer.getElapsed();
  readInput();
  windUniforms.uTime.value = t; lightUniforms.uTime.value = t; sky.uniforms.uTime.value = t;

  const playing = started && game.state.status === 'playing';
  const c = me();
  quad.update(dt, input, playing && c.mode === 'quad' && quad.driver === c);
  for (const ch of chars) {
    if (ch.ko > 0) {
      ch.ko -= dt;
      if (ch.ko <= 0) { // réapparaît sur la colline
        ch.hp = 3; ch.mode = 'foot';
        ch.pos.set(C.x + rand(-4, 4), 0, C.z + 12); ch.pos.y = walkHeight(ch.pos.x, ch.pos.z);
        if (!quad.driver && Math.hypot(quad.pos.x - C.x, quad.pos.z - C.z) > 60) quad.reset();
      }
    }
    if (ch.mode === 'foot') ch.update(dt, input, playing && ch === c && ch.ko <= 0, collide);
    else if (ch.mode === 'quad') {
      ch.pos.copy(quad.pos);
      ch.sitAt(quad.root.localToWorld(new THREE.Vector3(0, 1.3, 0.3)), quad.heading);
    } else if (ch.mode === 'seat') {
      const s = cannon.seatWorld();
      ch.pos.copy(s); ch.sitAt(s.clone().add(new THREE.Vector3(0, 0.55, 0)), cannon.yaw);
    }
    ch.model.visible = ch !== c || c.mode === 'quad';
    if (ch.ko > 0 && ch.mode === 'foot') { ch.model.rotation.x = -Math.PI / 2 * Math.min(1, (5 - ch.ko) * 2); ch.model.position.y = ch.pos.y + 0.3; }
  }
  cannon.update(dt, t);
  if (playing || monster.dying > 0) monster.update(dt, t);
  // volants : seulement tant que la bête vit, contre les joueurs dans la forêt
  const flyOrigin = playing && monster.alive ? (monster.inNest ? monster.nestPos : monster.pos) : null;
  flyers.update(dt, flyOrigin, chars.filter((ch) => ch.ko <= 0 && inForest(ch)), onFlyerHit);
  updateShells(dt);
  game.update(dt);
  campfire.update(t); searchlight.update(t); landmarks.update(t, dt, smoke);
  rifleCooldown = Math.max(0, rifleCooldown - dt); recoilKick *= Math.exp(-dt * 10);
  rackGroup.userData.rifle.visible = rifleOnRack;
  smoke.update(dt); glow.update(dt);

  updateCamera(dt);
  if (shakeAmt > 0.001) {
    camera.position.add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(shakeAmt * 0.25));
    shakeAmt *= Math.exp(-dt * 6);
  }
  sky.mesh.position.copy(camera.position);
  sky.uniforms.uCam.value.copy(camera.position);
  updateLampPool(dt, c.mode === 'quad' ? quad.pos : c.pos);
  updateListener(camera);
  updateScope(dt);

  if (started) {
    const p = c.mode === 'quad' ? quad.pos : c.pos;
    const g = toGrid(p.x, p.z);
    ui.gps.innerHTML = `X ${g.X} · Y ${g.Y}<div class="lbl" style="margin-top:4px">${regionName(p.x, p.z)}</div>`;
    const src = monster.inNest ? monster.nestPos : monster.pos;
    const dm = src.distanceTo(p);
    ui.sonar.style.width = `${Math.max(0, Math.min(100, (1 - dm / 180) * 100))}%`;
    if (!monster.alive) ui.timer.textContent = '🏡 Village sauvé';
    else if (monster.inNest) ui.timer.textContent = `🕳 La bête remonte des profondeurs : ${Math.floor(monster.emergeT / 60)}:${String(Math.floor(monster.emergeT % 60)).padStart(2, '0')}`;
    else { const eta = monster.distToVillage() / monster.speed; ui.timer.textContent = `⏳ La bête atteint le village dans ~${Math.floor(eta / 60)}:${String(Math.floor(eta % 60)).padStart(2, '0')}`; }
    ui.hp.textContent = `${c.name} : ${'❤'.repeat(Math.max(0, c.hp))}${'♡'.repeat(3 - Math.max(0, c.hp))} · Bête : ${monster.inNest && monster.alive ? 'dans le nid' : '●'.repeat(Math.max(0, monster.hp)) + '○'.repeat(MONSTER_HP - Math.max(0, monster.hp))} · Obus : ${cannon.ammo}/${MAX_AMMO}`;
    if (c.mode === 'seat' && cannon.phase === 'ready' && !cannon.isAiming && cannon.aimed && /Pointage|Chargement/.test(ui.status.textContent)) ui.status.textContent = cannon.ammo > 0 ? 'Prêt à tirer — tire le levier !' : 'Plus d’obus !';
    const it = playing ? currentInteraction() : null;
    ui.prompt.style.display = it ? 'block' : 'none';
    if (it) ui.prompt.textContent = `[E] ${it.label}`;
    msgTimer -= dt; if (msgTimer <= 0) ui.msg.style.opacity = 0;
    minimap.draw(chars, quad, cannon, ctrl, dt);
  }

  composer.render();
  requestAnimationFrame(tick);
}
tick();

// pour déboguer dans la console
window.__game = {
  scene, camera, cannon, quad, monster, game, chars, flyers, start, laserMark, explode, setHeld, sitCannon, enterQuad, exitQuad, seatLook,
  setCtrl: (i) => { ctrl = i; applyModeUI(); },
};
