// Démarrage : écran titre, salle d'attente, commandes (clavier/souris) et boucle de jeu.
import * as THREE from 'three';
import { Game } from './game.js';
import { Hud } from './hud.js';
import { Net } from './net.js';
import { TEAM_CSS } from './paint.js';
import * as A from './audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: /[?&]test/.test(location.search) });
let pixelRatio = Math.min(devicePixelRatio, 1.25);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight);

const hud = new Hud();
const net = new Net();
let game = null;

// --- Écran titre ---
const pname = $('pname');
pname.value = localStorage.getItem('barbouille-name') || '';
const urlCode = new URLSearchParams(location.search).get('code');
if (urlCode) $('jcode').value = urlCode.toUpperCase();
const myName = () => { const n = pname.value.trim() || 'Joueur'; localStorage.setItem('barbouille-name', n); return n; };
const err = (m) => { $('lobby-err').textContent = m; };

$('solo').onclick = () => { A.initAudio(); start(true); };
$('create').onclick = async () => {
  A.initAudio();
  if (!Net.available()) { err('Le multijoueur marche quand le jeu est lancé avec le serveur (fichier .bat ou site en ligne).'); return; }
  try { await net.connect({ t: 'create', name: myName() }); showRoom(); } catch (e) { err(e.message); }
};
$('join').onclick = async () => {
  A.initAudio();
  const code = $('jcode').value.trim().toUpperCase();
  if (code.length !== 4) { err('Le code a 4 lettres.'); return; }
  try { await net.connect({ t: 'join', code, name: myName() }); showRoom(); } catch (e) { err(e.message); }
};
function showRoom() {
  $('lobby-home').classList.add('hidden');
  $('lobby-room').classList.remove('hidden');
  $('room-code').textContent = net.code;
  $('room-link').value = `${location.origin}${location.pathname}?code=${net.code}`;
  drawRoster(net.roster);
}
function drawRoster(r) {
  $('roster').innerHTML = r.map((p) => `<div style="color:${TEAM_CSS[p.slot % 2]}">${p.name.replace(/</g, '')}${p.online ? '' : ' (déco)'}</div>`).join('');
}
net.on('roster', (r) => drawRoster(r));
$('copy-link').onclick = () => { navigator.clipboard?.writeText($('room-link').value); $('copy-link').textContent = 'Copié !'; };
$('enter').onclick = () => start(false);
$('start-round').onclick = () => game?.hostStart();
$('replay').onclick = () => game?.hostStart();
net.on('status', (s) => { if (s === 'perdu') hud.message('Connexion perdue', '#f88', 4); });

function start(solo) {
  $('title').classList.add('hidden');
  hud.show();
  game = new Game({ renderer, hud, net, solo, myName: myName() });
  window.__game = game;
  input.yaw = game.me.yaw; input.pitch = -0.12;
  $('wait-code').textContent = solo ? '' : `Code ${net.code}`;
  hud.roster = drawRoster;
  lock();
}

// --- Commandes ---
const keys = new Set();
const input = {
  yaw: 0, pitch: 0, mx: 0, mz: 0, fire: false, firePressed: false, jumpPressed: false, dive: false, bombPressed: false, weapon: null,
  resetYaw(y) { this.yaw = y; this.pitch = -0.12; },
};
let mouseDown = false, firePressedFlag = false, jumpFlag = false, bombFlag = false;
let sens = 0.0023;
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  keys.add(e.code);
  if (e.code === 'Space') { jumpFlag = true; e.preventDefault(); }
  if (e.code === 'KeyE') bombFlag = true;
  if (e.code === 'Digit1') input.weapon = 'pistol';
  if (e.code === 'Digit2') input.weapon = 'roller';
  if (e.code === 'KeyM') toggleMusic();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mouseDown = false; });
canvas.addEventListener('mousedown', (e) => {
  if (!game) return;
  if (document.pointerLockElement !== canvas) { lock(); return; }
  if (e.button === 0) { mouseDown = true; firePressedFlag = true; }
  if (e.button === 2) bombFlag = true;
});
addEventListener('mouseup', (e) => { if (e.button === 0) mouseDown = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas) return;
  input.yaw -= e.movementX * sens;
  input.pitch = Math.max(-1.2, Math.min(1.1, input.pitch - e.movementY * sens));
});
addEventListener('wheel', () => { if (game) input.weapon = game.me.weapon === 'pistol' ? 'roller' : 'pistol'; });
function lock() { if (!/[?&]test/.test(location.search)) canvas.requestPointerLock?.(); }
document.addEventListener('pointerlockchange', () => {
  $('click-to-play').classList.toggle('hidden', document.pointerLockElement === canvas || !game || hud.resultsShown);
});
let musicOn = true;
function toggleMusic() { musicOn = !musicOn; if (!musicOn) A.stopMusic(); else if (game?.state === 'play') A.startMusic(game.left < 30); $('music-btn').style.opacity = musicOn ? 1 : 0.4; }
$('music-btn').onclick = toggleMusic;

function readInput() {
  const k = (c) => keys.has(c);
  input.mz = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
  input.mx = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
  input.dive = k('ShiftLeft') || k('ShiftRight') || k('ControlLeft');
  input.fire = mouseDown;
  input.firePressed = firePressedFlag; firePressedFlag = false;
  input.jumpPressed = jumpFlag; jumpFlag = false;
  input.bombPressed = bombFlag; bombFlag = false;
}

// --- Boucle ---
let last = performance.now();
let running = true;
function frame(now) {
  if (!running) return;
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  tick(dt);
  autoQuality(dt);
}
function tick(dt, draw = true) {
  if (!game) { return; }
  readInput();
  game.update(dt, input);
  input.weapon = null;
  if (draw) game.render();
}
requestAnimationFrame(frame);
// qualité automatique : si le PC n'arrive pas à suivre, on baisse la résolution
let qT = 0, qN = 0, qSum = 0;
function autoQuality(dt) {
  if (!game) return;
  qT += dt; qN++; qSum += dt;
  if (qT < 2) return;
  const fps = qN / qSum;
  if (fps < 50 && pixelRatio > 0.6) { pixelRatio = Math.max(0.6, pixelRatio - 0.15); renderer.setPixelRatio(pixelRatio); renderer.setSize(innerWidth, innerHeight); }
  else if (fps > 58 && pixelRatio < Math.min(devicePixelRatio, 1.25) - 0.01) { pixelRatio = Math.min(Math.min(devicePixelRatio, 1.25), pixelRatio + 0.1); renderer.setPixelRatio(pixelRatio); renderer.setSize(innerWidth, innerHeight); }
  qT = 0; qN = 0; qSum = 0;
}
// pour les tests automatiques : avancer le temps image par image
window.__test = {
  stop() { running = false; },
  step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) tick(dt, i === n - 1); },
  shot() { return canvas.toDataURL('image/jpeg', 0.85); },
  input, keys,
  start,
  setMouse(v) { mouseDown = v; if (v) firePressedFlag = true; },
};

addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); game?.resize(); });
