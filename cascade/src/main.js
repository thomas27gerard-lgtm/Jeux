// Démarrage : écran titre, salle d'attente, commandes (clavier/souris) et boucle de jeu.
import * as THREE from 'three';
import { Game } from './game.js';
import { Hud } from './hud.js';
import { Net } from './net.js';
import { DUMMY_CSS } from './dummy.js';
import * as A from './audio.js';
import { loadModels } from './assets.js';
import { loadMatieres } from './matieres.js';
import { LEVELS } from './levels.js';
import { lireSauvegarde, effacerSauvegarde, ROMAIN } from './quete.js';
import { JEUX, jeu, carte, vignette } from './accueil.js';
import { IS_MOBILE, setupTouch, goFullscreen } from './touch.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const TEST = /[?&]test/.test(location.search);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: TEST });
let pixelRatio = Math.min(devicePixelRatio, IS_MOBILE ? 1 : 1.25);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight);

const hud = new Hud();
const net = new Net();
let game = null;

// --- Écran titre ---
const pname = $('pname');
pname.value = localStorage.getItem('tass-name') || '';
const urlCode = new URLSearchParams(location.search).get('code');
if (urlCode) $('jcode').value = urlCode.toUpperCase();
const myName = () => { const n = pname.value.trim() || 'Cascadeur'; localStorage.setItem('tass-name', n); return n; };
const err = (m) => { $('lobby-err').textContent = m; };
// Accueil : une seule vue à la fois (les cartes, la fiche d'un jeu, les niveaux, la salle d'attente)
const VUES = ['lobby-home', 'lobby-jeu', 'lobby-test', 'lobby-room'];
const vue = (id) => { for (const v of VUES) $(v).classList.toggle('hidden', v !== id); $('title').classList.toggle('en-salle', id === 'lobby-room'); $('title').scrollTop = 0; err(''); };
// jeu choisi (solo et « Créer une partie ») ; ceux qui rejoignent suivent l'hôte
const MODES = JEUX.filter((j) => !j.page);
const urlMode = new URLSearchParams(location.search).get('mode');
let gmSel = [urlMode, localStorage.getItem('tass-gm')].find((k) => MODES.some((j) => j.id === k)) || 'fossile';
function choisir(id) { gmSel = id; localStorage.setItem('tass-gm', id); drawPartie(); for (const b of $('room-gmode').children) { b.classList.toggle('on', b.dataset.gm === id); b.setAttribute('aria-pressed', b.dataset.gm === id); } }
function ouvrirFiche(id) {
  const j = jeu(id); choisir(id); vue('lobby-jeu');
  $('jeu-img').src = j.img; $('jeu-nom').textContent = j.nom; $('jeu-joueurs').textContent = j.joueurs; $('jeu-texte').textContent = j.texte;
  $('jeu-touches').innerHTML = j.touches.map(([k, t]) => `<li><kbd>${k}</kbd> ${t}</li>`).join('');
  $('testmode').classList.toggle('hidden', id !== 'cascade');
}
$('cartes').innerHTML = JEUX.map(carte).join('');
$('room-gmode').innerHTML = MODES.map(vignette).join('');
// « Gloire à Lindomitus » : la partie sauvegardée reprend toute seule ; deux clics pour repartir de zéro
function drawPartie(sur = false) {
  const s = gmSel === 'fossile' ? lireSauvegarde() : null, e = $('partie'); e.classList.toggle('hidden', !s); if (!s) return;
  e.innerHTML = `Partie en cours : ère ${s.era} · rocher n°${s.n} · tablettes ${s.q.k ? ROMAIN.slice(0, s.q.k).join(' ') : 'aucune'} · ${Math.round(s.money)} 💰 <button>${sur ? 'Sûr ? Tout effacer' : 'Repartir de zéro'}</button>`;
  e.querySelector('button').onclick = () => { if (!sur) return drawPartie(true); effacerSauvegarde(); drawPartie(); };
}
$('cartes').onclick = (e) => { const b = e.target.closest('button[data-gm]'); if (b) ouvrirFiche(b.dataset.gm); };
$('room-gmode').onclick = (e) => { const b = e.target.closest('button[data-gm]'); if (b) choisir(b.dataset.gm); };
$('jeu-back').onclick = () => vue('lobby-home');
choisir(gmSel);
if (urlMode === gmSel) ouvrirFiche(gmSel); // lien direct vers un jeu : ?mode=tank
if (urlCode) { $('title').classList.add('invite'); $('join-txt').textContent = 'Tu es invité dans une partie !'; }

$('solo').onclick = () => { A.initAudio(); start(true); };
// Mode test : solo, choix de l'essai, pas de chrono
$('testmode').onclick = () => vue('lobby-test');
$('test-back').onclick = () => vue('lobby-jeu');
const lvButtons = () => LEVELS.map((L, i) => `<button data-lv="${i}"><b>${i + 1}</b>${L.name}</button>`).join('');
$('levels').innerHTML = lvButtons();
$('levels').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; A.initAudio(); start(true, +b.dataset.lv); };
$('create').onclick = async () => {
  A.initAudio();
  if (!Net.available()) { err('Le multijoueur marche quand le jeu est lancé avec le serveur (fichier .bat ou site en ligne).'); return; }
  try { await net.connect({ t: 'create', name: myName() }); showRoom(); } catch (e) { err(e.message); }
};
$('join-form').onsubmit = async (ev) => {
  ev.preventDefault();
  A.initAudio();
  const code = $('jcode').value.trim().toUpperCase();
  if (code.length !== 4) { err('Le code a 4 lettres.'); return; }
  try { await net.connect({ t: 'join', code, name: myName() }); showRoom(); } catch (e) {
    // le code d'un jeu qui a sa propre page (Démolition à 6) : on y va directement
    const p = e.jeu && JEUX.find((j) => j.id === e.jeu && j.page);
    if (p) location.href = `${p.page}?code=${code}`; else err(e.message);
  }
};
function showRoom() {
  vue('lobby-room');
  $('room-code').textContent = net.code;
  $('room-link').value = `${location.origin}${location.pathname}?code=${net.code}`;
  drawRoster(net.roster);
  $('room-gmode').classList.toggle('hidden', !net.isHost); $('room-mode-tip').textContent = net.isHost ? 'Tu peux encore changer de jeu :' : 'Le créateur de la partie choisit le jeu.';
}
function drawRoster(r) {
  $('roster').innerHTML = r.map((p) => `<div style="color:${DUMMY_CSS[p.slot % 4]}">${p.name.replace(/</g, '')}${p.online ? '' : ' (déco)'}</div>`).join('');
}
net.on('roster', (r) => drawRoster(r));
$('copy-link').onclick = () => { navigator.clipboard?.writeText($('room-link').value); $('copy-link').textContent = 'Copié !'; };
$('enter').onclick = () => start(false);
$('start').onclick = () => { startFlag = true; };
net.on('status', (s) => { if (s === 'perdu') hud.big('Connexion perdue', '#f88', 4); });

let modelsReady = Promise.all([loadModels(), loadMatieres()]).catch(() => {});
async function start(solo, startLv = 0, gm = gmSel) {
  await modelsReady;
  $('title').classList.add('hidden');
  hud.show();
  game = new Game({ renderer, hud, net, solo, myName: myName(), startLv, gm });
  window.__game = game;
  touch?.show(true);
  $('son-btn').classList.toggle('hidden', !IS_MOBILE || !aSon());
  lock();
}
// sur téléphone, chaque bouton de l'écran titre passe en plein écran (à l'horizontale)
if (IS_MOBILE) for (const id of ['solo', 'levels', 'enter', 'create', 'join']) $(id).addEventListener('click', goFullscreen);

// --- Commandes ---
const keys = new Set();
const input = { yaw: 0, pitch: 0, mx: 0, mz: 0, sprint: false, brake: false, horn: false };
let pingFlag = false, seatFlag = null, mineFlag = false, nextFlag = false, prevFlag = false, jumpFlag = false, enterFlag = false, startFlag = false, chaseFlag = false, flipFlag = false, hornFlag = false, lampFlag = false, xFlag = false, mouseL = false, mouseR = false;
const sens = 0.0023;
// Menu des essais (F5) : l'hôte (ou le joueur solo) peut sauter à n'importe quel essai
const lvMenuOpen = () => !$('lvmenu').classList.contains('hidden');
function toggleLvMenu(open = !lvMenuOpen()) {
  if (!game || !game.isHost) return;
  $('lvmenu').classList.toggle('hidden', !open);
  if (open) {
    $('lvmenu-list').innerHTML = lvButtons();
    $('lvmenu-list').querySelector(`[data-lv="${game.hs.lv}"]`)?.classList.add('cur');
    document.exitPointerLock?.(); keys.clear();
  } else lock();
}
$('lvmenu-close').onclick = () => toggleLvMenu(false);
$('lvmenu-list').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; game.hostLoad(+b.dataset.lv); toggleLvMenu(false); };
addEventListener('keydown', (e) => {
  if (e.code === 'F5' && game && (game.st.gm || 'cascade') !== 'cascade') { e.preventDefault(); return; }
  if (e.key.toLowerCase() === 'm' && !e.repeat && aSon() && !lvMenuOpen()) { sonMenu(); return; }  // e.key : la lettre M, pas la place de la touche (clavier AZERTY)
  if (e.code === 'F5' && game) { e.preventDefault(); toggleLvMenu(); return; }
  if (e.code === 'Escape' && lvMenuOpen()) { toggleLvMenu(false); return; }
  if (lvMenuOpen()) return;
  if (e.target.tagName === 'INPUT') return;
  if (!keys.has(e.code)) {
    if (e.code === 'Space') jumpFlag = true;
    if (e.code === 'KeyE') enterFlag = true;
    if (e.code === 'KeyF') lampFlag = true;
    if (e.code === 'KeyX') xFlag = true;
    if (e.code === 'Enter') startFlag = true;
    if (e.code === 'KeyC') chaseFlag = true;
    if (e.code === 'KeyR') flipFlag = true;
    if (e.code === 'KeyH') hornFlag = true;
    if (e.code === 'KeyN') nextFlag = true;
    if (e.code === 'KeyG') mineFlag = true;
    if (e.code === 'KeyP') prevFlag = true;
    if (e.code === 'Ping') pingFlag = true; // le bouton des téléphones
    if (e.code === 'Tab') seatFlag = 'next';
    if (/^Digit[1-5]$/.test(e.code)) seatFlag = +e.code.slice(5) - 1;
  }
  if (e.code === 'Tab') e.preventDefault();
  keys.add(e.code);
  if (e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mouseL = mouseR = false; });
canvas.addEventListener('mousedown', (e) => {
  if (!game) return;
  if (document.pointerLockElement !== canvas) { lock(); return; }
  if (e.button === 0) { mouseL = true; hornFlag = true; }
  if (e.button === 2) mouseR = true;
  if (e.button === 1) { e.preventDefault(); pingFlag = true; } // clic molette : montrer quelque chose
});
addEventListener('mouseup', (e) => { if (e.button === 0) mouseL = false; if (e.button === 2) mouseR = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas) return;
  input.yaw -= e.movementX * sens;
  input.pitch = Math.max(-1.35, Math.min(1.35, input.pitch - e.movementY * sens));
});
// Le réglage du son (tous les modes) : touche M, ou Échap, ou le bouton 🎵 sur téléphone
const aSon = () => !!game;
function sonMenu(open = $('son').classList.contains('hidden')) {
  $('son').classList.toggle('hidden', !open);
  if (open) { $('son-mus').classList.toggle('hidden', game?.st.gm !== 'fossile'); $('bruit-vol').value = Math.round(A.getSfxVolume() * 100); $('bruit-val').textContent = `${$('bruit-vol').value} %`; $('son-vol').value = Math.round(A.getMusicVolume() * 100); $('son-val').textContent = `${$('son-vol').value} %`; keys.clear(); mouseL = mouseR = false; document.exitPointerLock?.(); }
  else lock();
}
$('son-vol').oninput = (e) => { A.setMusicVolume(e.target.value / 100); $('son-val').textContent = `${e.target.value} %`; };
$('bruit-vol').oninput = (e) => { A.setSfxVolume(e.target.value / 100); $('bruit-val').textContent = `${e.target.value} %`; };
$('bruit-vol').onchange = $('son-vol').onchange = (e) => e.target.blur(); // sinon le clavier ne répond plus au jeu
$('son-btn').onclick = () => sonMenu();
function lock() { if (!TEST && !IS_MOBILE) canvas.requestPointerLock?.(); }
// --- Téléphone : joystick, regard au doigt, boutons ---
const touch = IS_MOBILE ? setupTouch({
  input,
  setMouse: (b, down) => { if (b === 'mouseL') { mouseL = down; if (down) hornFlag = true; } else mouseR = down; },
  onLook: (dx, dy) => {
    const s = 0.0055 * (game?.camZoom ? 0.4 : 1);
    input.yaw -= dx * s;
    input.pitch = Math.max(-1.35, Math.min(1.35, input.pitch - dy * s));
  },
}) : null;
touch?.show(false);
hud.onControls = (list) => touch?.setButtons(list);
document.addEventListener('pointerlockchange', () => {
  $('click-to-play').classList.toggle('hidden', IS_MOBILE || document.pointerLockElement === canvas || !game);
  if (document.pointerLockElement === canvas) $('son').classList.add('hidden'); else if (aSon() && !lvMenuOpen()) { if ($('son').classList.contains('hidden')) sonMenu(true); }
});

function readInput() {
  const k = (c) => keys.has(c);
  input.mz = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
  input.mx = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
  input.sprint = k('ShiftLeft') || k('ShiftRight');
  input.brake = k('Space');
  input.hornKey = k('KeyH');
  input.horn = k('KeyH') || mouseL; // en voiture, le clic gauche klaxonne aussi
  input.mouseL = mouseL; input.mouseR = mouseR;
  input.xHeld = k('KeyX');
  input.jumpPressed = jumpFlag; jumpFlag = false;
  input.enterPressed = enterFlag; enterFlag = false;
  input.startPressed = startFlag; startFlag = false;
  input.chasePressed = chaseFlag; chaseFlag = false;
  input.flipPressed = flipFlag; flipFlag = false;
  input.hornPressed = hornFlag; hornFlag = false;
  input.lampPressed = lampFlag; lampFlag = false;
  input.xPressed = xFlag; xFlag = false;
  input.nextPressed = nextFlag; nextFlag = false;
  input.minePressed = mineFlag; mineFlag = false;
  input.prevPressed = prevFlag; prevFlag = false;
  input.seatPressed = seatFlag; seatFlag = null;
  input.pingPressed = pingFlag; pingFlag = false; input.tabHeld = k('Tab');
  touch?.apply();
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
  if (!game) return;
  readInput();
  game.update(dt, input);
  if (draw) game.render();
}
requestAnimationFrame(frame);
// onglet caché (ex. l'hôte change de fenêtre) : le navigateur arrête d'afficher les images,
// mais la partie doit continuer pour les autres. Un petit « worker » donne le tempo.
try {
  const w = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 16)'], { type: 'text/javascript' })));
  w.onmessage = () => {
    if (!document.hidden || !running) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    tick(dt, false);
  };
} catch {}
// qualité automatique : si le PC n'arrive pas à suivre, on baisse la résolution (jamais l'inverse)
let qT = 0, qN = 0, qSum = 0, slow = 0;
function autoQuality(dt) {
  if (!game) return;
  qT += dt; qN++; qSum += dt;
  if (qT < 3) return;
  const fps = qN / qSum;
  if (fps < 45) slow++; else slow = 0;
  if (slow >= 2 && pixelRatio > 0.75) { pixelRatio = Math.max(0.75, pixelRatio - 0.25); renderer.setPixelRatio(pixelRatio); renderer.setSize(innerWidth, innerHeight); slow = 0; }
  qT = 0; qN = 0; qSum = 0;
}
// pour les tests automatiques : avancer le temps image par image
window.__test = {
  stop() { running = false; },
  step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) tick(dt, i === n - 1); },
  shot() { return canvas.toDataURL('image/jpeg', 0.85); },
  input, keys, start,
  press(code) { keys.add(code); }, release(code) { keys.delete(code); },
  flag(name) { if (name === 'enter') enterFlag = true; if (name === 'ping') pingFlag = true; if (name === 'start') startFlag = true; if (name === 'chase') chaseFlag = true; if (name === 'horn') hornFlag = true; if (name === 'lamp') lampFlag = true; if (name === 'x') xFlag = true; if (name === 'jump') jumpFlag = true; if (name === 'mine') mineFlag = true; if (name === 'flip') flipFlag = true; if (name === 'seat') seatFlag = 'next'; if (/^seat\d$/.test(name)) seatFlag = +name.slice(4); },
  mouse(l, r) { mouseL = !!l; mouseR = !!r; },
};

addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); game?.resize(); });
