import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { FOG, installHeightFog } from './fog.js';
import { createSky, MOON_DIR } from './sky.js';
import { WORLD, heightAt, toGrid, fromGrid, plateauHeight } from './world.js';
import { createTerrain, createForest, createVillage, createLanterns, createCampfire, TrunkGrid, windUniforms } from './environment.js';
import { Halos, createMushrooms, createFireflies, createSearchlight, lightUniforms, makeBeam } from './lights.js';
import { Particles, spawnSmoke, spawnFire, spawnSparks, rand } from './particles.js';
import { Cannon, GRAVITY } from './cannon.js';
import { Quad } from './quad.js';
import { Monster, MONSTER_HP } from './monster.js';
import { initAudio, updateListener, boom, beep } from './audio.js';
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
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 6000);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.75, 0.55, 0.82);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// lumière de nuit
scene.add(new THREE.HemisphereLight('#4a5c94', '#1c1512', 1.1));
const moon = new THREE.DirectionalLight('#9fb2ea', 0.9);
moon.position.copy(MOON_DIR).multiplyScalar(500); scene.add(moon);

const sky = createSky(); scene.add(sky.mesh);

// ---------------------------------------------------------------------------
// Monde
scene.add(createTerrain());
const forest = createForest(); scene.add(forest.group);
const trunkGrid = new TrunkGrid(forest.trunks);
const village = createVillage(); scene.add(village.group);
const lanterns = createLanterns(); scene.add(lanterns.group);
const campfire = createCampfire(); scene.add(campfire.group);

const halos = new Halos(scene);
lanterns.positions.forEach((p) => halos.add(p, '#ffb35c', 9, 0.12));
village.houses.forEach((h) => halos.add(h.position.clone().add(new THREE.Vector3(0, 2.5, 0)), '#ffa64d', 16, 0.05));
halos.add(campfire.group.position.clone().add(new THREE.Vector3(0, 1.2, 0)), '#ff8a3a', 14, 0.35);
createMushrooms(scene, halos);
createFireflies(scene);
const searchlight = createSearchlight(scene, halos);
halos.build();

// Lampes réelles : un petit groupe de lumières placées sur les lanternes les plus proches
const lampPool = [];
for (let i = 0; i < 6; i++) { const l = new THREE.PointLight('#ffb35c', 0, 28, 1.8); scene.add(l); lampPool.push(l); }
let lampTimer = 0;
function updateLampPool(dt, from) {
  lampTimer -= dt; if (lampTimer > 0) return; lampTimer = 0.4;
  const sorted = lanterns.positions.map((p) => [p, p.distanceToSquared(from)]).sort((a, b) => a[1] - b[1]);
  lampPool.forEach((l, i) => {
    const s = sorted[i]; if (!s) { l.intensity = 0; return; }
    l.position.copy(s[0]); l.intensity = 90;
  });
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
const minimap = new Minimap(document.getElementById('minimap'));

// État partagé de la partie (point d'entrée du futur multijoueur)
const game = createGame({ cannon, monster, quad });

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
  spawnSmoke(smoke, p, 40, { spread: 8, up: 2, size: 4, life: 4, color: '#6e5c46', alpha: 0.5 }); // terre
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#ffcf8a', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
  ring.position.copy(p).add(new THREE.Vector3(0, 0.6, 0)); scene.add(ring); rings.push({ mesh: ring, t: 0 });
  boom(p, camera.position, { big: 1.6 });
  const d = camera.position.distanceTo(p);
  setTimeout(() => fx.shake(Math.max(0, 1.6 - d / 120)), (d / 340) * 1000);
  // dégâts sur la bête
  const r = game.onImpact(p);
  minimap.addImpact(p);
  const delay = (d / 340) * 1000 + 300;
  setTimeout(() => {
    if (r.kill) flashMsg('Un dernier rugissement… LA BÊTE EST ABATTUE !', 5);
    else if (r.hit) flashMsg('Un rugissement dans la forêt… TOUCHÉ !');
    else flashMsg('Impact… aucun rugissement.', 2);
  }, delay);
}

function updateShells(dt) {
  for (let i = shells.length - 1; i >= 0; i--) {
    const s = shells[i];
    const steps = 4;
    let hit = false;
    for (let k = 0; k < steps; k++) {
      const h = dt / steps;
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
    const s = 2 + r.t * 70; r.mesh.scale.set(s, 1, s); r.mesh.material.opacity = Math.max(0, 0.8 - r.t * 1.4);
    if (r.t > 0.6) { r.mesh.removeFromParent(); rings.splice(i, 1); }
  }
  flashPool.forEach((l) => (l.intensity *= Math.exp(-dt * 7)));
}

// ---------------------------------------------------------------------------
// Marques de l'éclaireur (télémètre laser)
const raycaster = new THREE.Raycaster();
const markObjs = [];
const terrainMesh = scene.children.find((o) => o.isMesh && o.geometry.type === 'PlaneGeometry');

function laserMark() {
  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  raycaster.far = 220;
  const hits = raycaster.intersectObjects([monster.root, terrainMesh], true)
    .filter((h) => h.distance > 2);
  if (!hits.length) { flashMsg('Télémètre : trop loin (220 m max)'); beep(220, 0.2); return; }
  const p = hits[0].point;
  const g = toGrid(p.x, p.z);
  game.addMark(g.X, g.Y);
  beep(1320, 0.08); setTimeout(() => beep(1760, 0.1), 90);
  // rayon laser
  const from = quad.root.localToWorld(new THREE.Vector3(0, 1.8, 0));
  const lg = new THREE.BufferGeometry().setFromPoints([from, p]);
  const line = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: '#ff3030', transparent: true, opacity: 1 }));
  scene.add(line);
  setTimeout(() => line.removeFromParent(), 600);
  // fusée rouge au sol + colonne de lumière visible depuis la colline
  const flare = new THREE.Group();
  const gy = heightAt(p.x, p.z);
  flare.position.set(p.x, gy, p.z);
  const pillar = makeBeam({ length: 140, radius: 1.6, color: '#ff3b3b', opacity: 0.5 });
  pillar.rotation.x = -Math.PI / 2; flare.add(pillar);
  const light = new THREE.PointLight('#ff3030', 120, 30, 1.8); light.position.y = 1.5; flare.add(light);
  scene.add(flare);
  markObjs.push({ obj: flare, t: 0 });
  if (markObjs.length > 4) markObjs.shift().obj.removeFromParent();
  flashMsg(`Cible marquée : X ${g.X} · Y ${g.Y}`);
}

// ---------------------------------------------------------------------------
// Entrées
const keys = {};
const input = { forward: false, back: false, left: false, right: false, boost: false };
let role = 'gunner'; // 'gunner' (tireur) ou 'scout' (éclaireur)
let started = false;
let orbit = { yaw: 0.6, pitch: 0.28, dist: 16, idle: 0 };
let scoutLook = { yaw: 0, pitch: 0.25, idle: 9 };

addEventListener('keydown', (e) => {
  if (!started) return;
  const typing = document.activeElement && document.activeElement.tagName === 'INPUT';
  if (e.code === 'Tab') { e.preventDefault(); switchRole(); return; }
  if (typing) { if (e.code === 'Enter') { aimFromInputs(); } return; }
  keys[e.code] = true;
  if (e.code === 'KeyH' && role === 'scout') quad.toggleLights();
  if (e.code === 'KeyE' && role === 'scout') laserMark();
  if (e.code === 'KeyF' && role === 'gunner') doFire();
  if (e.code === 'KeyC') shellCam = !shellCam;
  if (e.code === 'KeyM') minimap.toggleSize();
  if (e.code === 'KeyR' && role === 'scout') { quad.reset(); }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });

function readInput() {
  input.forward = keys.KeyW || keys.ArrowUp;
  input.back = keys.KeyS || keys.ArrowDown;
  input.left = keys.KeyA || keys.ArrowLeft;
  input.right = keys.KeyD || keys.ArrowRight;
  input.boost = keys.ShiftLeft || keys.ShiftRight;
}

let dragging = false;
canvas.addEventListener('mousedown', (e) => {
  if (!started) return;
  if (role === 'scout') { if (document.pointerLockElement !== canvas) canvas.requestPointerLock(); }
  else dragging = true;
  document.activeElement?.blur();
});
addEventListener('mouseup', () => (dragging = false));
addEventListener('mousemove', (e) => {
  if (role === 'scout' && document.pointerLockElement === canvas) {
    scoutLook.yaw -= e.movementX * 0.0025;
    scoutLook.pitch = THREE.MathUtils.clamp(scoutLook.pitch + e.movementY * 0.002, -0.35, 1.1);
    scoutLook.idle = 0;
  } else if (role === 'gunner' && dragging) {
    orbit.yaw -= e.movementX * 0.005;
    orbit.pitch = THREE.MathUtils.clamp(orbit.pitch + e.movementY * 0.004, -0.05, 1.3);
    orbit.idle = 0;
  }
});
canvas.addEventListener('wheel', (e) => {
  if (role === 'gunner') orbit.dist = THREE.MathUtils.clamp(orbit.dist * (e.deltaY > 0 ? 1.1 : 0.9), 7, 60);
}, { passive: true });

// ---------------------------------------------------------------------------
// Interface
const $ = (id) => document.getElementById(id);
const ui = {
  hud: $('hud'), role: $('role'), timer: $('timer'), hp: $('hp'), msg: $('msg'), help: $('help'),
  quadHud: $('quad-hud'), gps: $('gps-xy'), sonar: $('sonar-fill'),
  gunHud: $('gun-hud'), inX: $('in-x'), inY: $('in-y'), aim: $('btn-aim'), fire: $('btn-fire'),
  status: $('gun-status'), marks: $('marks'),
};
let msgTimer = 0;
function flashMsg(t, dur = 3) { if (!t) return; ui.msg.textContent = t; ui.msg.style.opacity = 1; msgTimer = dur; }

function switchRole() {
  role = role === 'gunner' ? 'scout' : 'gunner';
  if (role === 'gunner' && document.pointerLockElement) document.exitPointerLock();
  shellCam = false;
  applyRoleUI();
  beep(role === 'gunner' ? 520 : 780, 0.08, 0.08);
}

function applyRoleUI() {
  const g = role === 'gunner';
  ui.role.textContent = g ? '🎯 TIREUR — au canon' : '🏍 ÉCLAIREUR — en quad';
  ui.gunHud.classList.toggle('hidden', !g);
  ui.quadHud.classList.toggle('hidden', g);
  ui.help.innerHTML = g
    ? '<b>Tab</b> passer au quad · tape X et Y puis <b>Entrée</b> (viser) · <b>F</b> feu · glisser la souris : tourner la vue · molette : zoom · <b>C</b> suivre l’obus · <b>M</b> carte'
    : '<b>Tab</b> passer au canon · <b>ZQSD</b>/WASD/flèches conduire · <b>Maj</b> turbo · clic puis souris : regarder · <b>E</b> marquer la cible au laser (viseur au centre) · <b>H</b> phares · <b>R</b> replacer le quad · <b>M</b> carte';
  crosshair.style.display = g ? 'none' : 'block';
}

const crosshair = document.createElement('div');
crosshair.style.cssText = 'position:fixed;left:50%;top:50%;width:22px;height:22px;margin:-11px 0 0 -11px;border:2px solid rgba(255,80,80,.85);border-radius:50%;pointer-events:none;display:none;box-shadow:0 0 8px #f33';
document.body.appendChild(crosshair);

function aimFromInputs() {
  const X = parseFloat(ui.inX.value), Y = parseFloat(ui.inY.value);
  if (Number.isNaN(X) || Number.isNaN(Y)) { ui.status.textContent = 'Entre X et Y'; beep(200, 0.2); return; }
  const { x, z } = fromGrid(X, Y);
  const s = cannon.aimAt(x, z);
  if (!s.ok) { ui.status.textContent = s.reason; beep(200, 0.25); return; }
  ui.status.textContent = `Pointage… ${Math.round(s.dist)} m · vol ${s.time.toFixed(1)} s`;
  beep(660, 0.06);
  document.activeElement?.blur();
}

function doFire() {
  if (game.fire()) { ui.status.textContent = 'Chargement…'; }
  else if (cannon.isAiming) ui.status.textContent = 'Attends, le canon pivote…';
  else if (!cannon.aimed) ui.status.textContent = 'Vise d’abord (X, Y)';
}

ui.aim.addEventListener('click', aimFromInputs);
ui.fire.addEventListener('click', doFire);

game.on('marks', (marks) => {
  ui.marks.innerHTML = '';
  if (!marks.length) { ui.marks.innerHTML = '<li class="empty">Aucune marque</li>'; return; }
  marks.slice().reverse().forEach((m) => {
    const li = document.createElement('li');
    const ago = Math.round((performance.now() - m.time) / 1000);
    li.textContent = `X ${m.X} · Y ${m.Y}  (il y a ${ago} s)`;
    ui.marks.appendChild(li);
  });
  minimap.setMarks(marks);
});

$('start').addEventListener('click', start);
$('restart').addEventListener('click', () => { restart(); });

function start() {
  initAudio();
  started = true;
  $('title').classList.add('hidden');
  ui.hud.classList.remove('hidden');
  $('minimap').classList.remove('hidden');
  applyRoleUI();
  flashMsg('Quelque chose gronde sous les arbres…', 4);
}

function restart() {
  monster.reset(); quad.reset(); game.reset();
  markObjs.forEach((m) => m.obj.removeFromParent()); markObjs.length = 0;
  minimap.clear();
  $('end').classList.add('hidden');
  started = true;
  flashMsg('Une autre bête approche…', 3);
}

game.on('end', (win) => {
  setTimeout(() => {
    $('end-title').textContent = win ? 'LE VILLAGE EST SAUVÉ' : 'LE VILLAGE EST TOMBÉ';
    $('end-text').textContent = win
      ? `La bête est abattue après ${game.state.shots} tir(s). Les lanternes du village brillent encore.`
      : 'La bête a atteint les maisons. Il fallait la trouver plus vite…';
    $('end').classList.remove('hidden');
    if (document.pointerLockElement) document.exitPointerLock();
  }, win ? 3500 : 500);
});

// ---------------------------------------------------------------------------
// Caméras
const camTarget = new THREE.Vector3();
const camPos = new THREE.Vector3();
let titleT = 0;

function updateCamera(dt) {
  if (!started) {
    // plan d'ouverture : lent travelling autour du canon
    titleT += dt;
    const c = cannon.root.position;
    const a = 0.9 + titleT * 0.05;
    camPos.set(c.x + Math.sin(a) * 26, c.y + 9, c.z + Math.cos(a) * 26);
    camTarget.set(c.x, c.y + 4, c.z - 30);
    camera.position.lerp(camPos, 0.05); camera.lookAt(camTarget);
    return;
  }
  if (shellCam && shells.length) {
    const s = shells[shells.length - 1];
    const back = s.vel.clone().normalize().multiplyScalar(-14).add(new THREE.Vector3(0, 4, 0));
    camera.position.lerp(s.mesh.position.clone().add(back), 0.25);
    camera.lookAt(s.mesh.position);
    return;
  }
  if (role === 'gunner') {
    orbit.idle += dt;
    if (orbit.idle > 3) { // revient doucement derrière le canon
      let d = (cannon.yaw + 0.5) - orbit.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      orbit.yaw += d * Math.min(1, dt * 0.8);
    }
    const c = cannon.root.position;
    camTarget.set(c.x, c.y + 3.2, c.z);
    const cp = Math.cos(orbit.pitch);
    camPos.set(c.x + Math.sin(orbit.yaw) * cp * orbit.dist, c.y + 3.2 + Math.sin(orbit.pitch) * orbit.dist, c.z + Math.cos(orbit.yaw) * cp * orbit.dist);
    camera.position.lerp(camPos, Math.min(1, dt * 6));
    // regarde vers l'avant du canon pour voir où il pointe
    const look = camTarget.clone().addScaledVector(cannon.dirWorld().setY(0).normalize(), 8);
    camera.lookAt(look);
  } else {
    scoutLook.idle += dt;
    if (scoutLook.idle > 1.5 && Math.abs(quad.speed) > 2) scoutLook.yaw *= Math.exp(-dt * 1.5);
    const yaw = quad.heading + scoutLook.yaw;
    const dist = 7.5;
    const cp = Math.cos(scoutLook.pitch);
    camPos.set(quad.pos.x + Math.sin(yaw) * cp * dist, quad.pos.y + 1.6 + Math.sin(scoutLook.pitch) * dist, quad.pos.z + Math.cos(yaw) * cp * dist);
    const gh = heightAt(camPos.x, camPos.z) + 0.6;
    if (camPos.y < gh) camPos.y = gh;
    camera.position.lerp(camPos, Math.min(1, dt * 10));
    camTarget.set(quad.pos.x, quad.pos.y + 1.6, quad.pos.z);
    // le centre de l'écran vise un peu devant (pour le laser)
    const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    camera.lookAt(camTarget.clone().addScaledVector(fwd, 6).add(new THREE.Vector3(0, -Math.sin(scoutLook.pitch) * 3 + 0.8, 0)));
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
addEventListener('resize', resize); resize();

function tick() {
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.05);
  const t = timer.getElapsed();
  readInput();
  windUniforms.uTime.value = t; lightUniforms.uTime.value = t; sky.uniforms.uTime.value = t;

  const playing = started && game.state.status === 'playing';
  quad.update(dt, input, playing && role === 'scout');
  cannon.update(dt, t);
  if (playing || monster.dying > 0) monster.update(dt, t);
  updateShells(dt);
  game.update(dt);
  campfire.update(t); searchlight.update(t);
  markObjs.forEach((m) => (m.t += dt));
  smoke.update(dt); glow.update(dt);

  updateCamera(dt);
  // tremblement de caméra
  if (shakeAmt > 0.001) {
    camera.position.add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(shakeAmt * 0.25));
    shakeAmt *= Math.exp(-dt * 6);
  }
  sky.mesh.position.copy(camera.position);
  sky.uniforms.uCam.value.copy(camera.position);
  updateLampPool(dt, role === 'scout' ? quad.pos : camera.position);
  updateListener(camera);

  // HUD
  if (started) {
    const g = toGrid(quad.pos.x, quad.pos.z);
    ui.gps.textContent = `X ${g.X} · Y ${g.Y}`;
    const dm = monster.pos.distanceTo(quad.pos);
    ui.sonar.style.width = `${Math.max(0, Math.min(100, (1 - dm / 180) * 100))}%`;
    const eta = monster.alive ? monster.distToVillage() / monster.speed : 0;
    ui.timer.textContent = monster.alive ? `⏳ La bête atteint le village dans ~${Math.floor(eta / 60)}:${String(Math.floor(eta % 60)).padStart(2, '0')}` : '🏡 Village sauvé';
    ui.hp.textContent = 'Bête : ' + '●'.repeat(Math.max(0, monster.hp)) + '○'.repeat(MONSTER_HP - Math.max(0, monster.hp));
    ui.fire.disabled = !cannon.canFire;
    if (cannon.phase === 'ready' && !cannon.isAiming && cannon.aimed && /Pointage|Chargement/.test(ui.status.textContent)) ui.status.textContent = 'Prêt à tirer — FEU !';
    msgTimer -= dt; if (msgTimer <= 0) ui.msg.style.opacity = 0;
    minimap.draw(quad, cannon);
  }

  composer.render();
  requestAnimationFrame(tick);
}
tick();

// pour déboguer dans la console
window.__game = { scene, camera, cannon, quad, monster, game, orbit, setRole: (r) => { role = r; applyRoleUI(); }, start, laserMark, explode };
