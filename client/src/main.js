import * as THREE from 'three';
import { createWorld } from './world.js';
import { Player } from './player.js';

// --- Rendu ---
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 500);

// --- Monde et joueur ---
const { colliders } = createWorld(scene);
const player = new Player(camera, document.body, colliders);
scene.add(player.controls.object);

// --- Menu / verrouillage de la souris ---
const overlay = document.getElementById('overlay');
overlay.addEventListener('click', () => player.controls.lock());
player.controls.addEventListener('lock', () => overlay.classList.add('hidden'));
player.controls.addEventListener('unlock', () => overlay.classList.remove('hidden'));

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// --- Boucle de jeu ---
const posEl = document.getElementById('pos');
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  player.update(dt);
  const p = player.position;
  posEl.textContent = `${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`;
  renderer.render(scene, camera);
});

// Accès pratique depuis la console du navigateur (F12) pour déboguer
window.game = { scene, camera, player };
