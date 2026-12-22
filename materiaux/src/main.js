import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { reglerAnisotropie } from './textures.js';
import { creerMateriaux } from './materiaux.js';
import { construireDecor } from './decor.js';
import { creerLumieres } from './lumieres.js';
import { creerPostprod } from './postprod.js';
import { creerReglages } from './reglages.js';
import { SLIME } from './slime.js';

const message = document.getElementById('message');
const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false; // le décor ne bouge pas : on calcule les ombres une seule fois
document.body.prepend(renderer.domElement);
reglerAnisotropie(renderer);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 60);
const materiaux = creerMateriaux();
const lumieres = creerLumieres(scene, renderer);
const decor = construireDecor(scene, materiaux);
const post = creerPostprod(renderer, scene, camera);
creerReglages({ scene, post, renderer, materiaux });

// ---------- caméra ----------
const controles = new OrbitControls(camera, renderer.domElement);
Object.assign(controles, { enableDamping: true, dampingFactor: 0.06, minDistance: 0.8, maxDistance: 11, maxPolarAngle: Math.PI * 0.495, enablePan: false });

const VUES = {
  'Vue générale': [[2.3, 2.3, 7.6], [-0.35, 2.35, -2.5]],
  'Or': [[1.05, 2.25, -3.9], [0, 2.25, -6.3]],
  'Bougies': [[2.0, 1.25, 4.9], [3.45, 0.65, 3.15]],
  'Slime': [[-1.1, 2.4, -0.7], [-3.5, 0.95, -3.6]],
  'Pierre verte': [[1.0, 1.75, 3.1], [0.05, 0.4, 0]],
  'Rouille': [[2.5, 1.9, -1.4], [4.5, 1.5, -2.75]],
  'Grille': [[0.6, 1.0, 4.4], [-1.0, 0, 1.6]],
};
const SALLE = { min: new THREE.Vector3(-6.2, 0.25, -8.6), max: new THREE.Vector3(6.2, 6, 9) };
let trajet = null;
const boutons = Object.entries(VUES).map(([nom, [pos, cible]]) => {
  const b = document.createElement('button'); b.textContent = nom;
  b.onclick = () => {
    trajet = { k: 0, p0: camera.position.clone(), c0: controles.target.clone(), p1: new THREE.Vector3(...pos), c1: new THREE.Vector3(...cible) };
    boutons.forEach((o) => o.setAttribute('aria-pressed', o === b));
  };
  document.getElementById('vues').append(b);
  return b;
});
controles.addEventListener('start', () => { trajet = null; boutons.forEach((o) => o.setAttribute('aria-pressed', false)); });
camera.position.set(...VUES['Vue générale'][0]); controles.target.set(...VUES['Vue générale'][1]);
boutons[0].setAttribute('aria-pressed', true);

// ---------- taille et netteté ----------
let nettete = Math.min(devicePixelRatio, 1.5);
function redimensionner() {
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 1 ? 66 : 50;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(nettete); renderer.setSize(innerWidth, innerHeight);
  post.composer.setPixelRatio(nettete); post.composer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', redimensionner);
redimensionner();

// Si l'ordinateur peine (moins de 40 images/s), on baisse un peu la netteté.
let images = 0, chrono = 0;
function surveiller(dt) {
  images++; chrono += dt;
  if (chrono < 2) return;
  if (images / chrono < 40 && nettete > 0.7) { nettete = Math.max(0.7, nettete * 0.82); redimensionner(); }
  images = chrono = 0;
}

// ---------- boucle ----------
function dessiner(t, dt) {
  if (trajet) {
    trajet.k = Math.min(1, trajet.k + dt / 1.3);
    const k = trajet.k * trajet.k * (3 - 2 * trajet.k);
    camera.position.lerpVectors(trajet.p0, trajet.p1, k); controles.target.lerpVectors(trajet.c0, trajet.c1, k);
    if (trajet.k === 1) trajet = null;
  }
  controles.update();
  camera.position.clamp(SALLE.min, SALLE.max); // on ne traverse ni le sol ni les murs
  SLIME.uTemps.value = t; post.etalonnage.uniforms.uTemps.value = t;
  lumieres.avancer(t); decor.avancer(dt);
  post.composer.render();
}

let t = 0, avant = 0;
function boucle(maintenant) {
  requestAnimationFrame(boucle);
  const ecoule = (maintenant - avant) / 1000; avant = maintenant;
  const dt = Math.min(ecoule, 0.1); // après un changement d'onglet, on ne saute pas dans le temps
  t += dt;
  dessiner(t, dt);
  if (ecoule < 0.5) surveiller(ecoule);
}

// Pratique dans la console du navigateur (F12) : essai.scene, essai.materiaux.rouille.roughness = 0.4 …
window.essai = { scene, camera, controles, materiaux, renderer, post, dessiner, VUES };

const imagesPretes = new Promise((ok) => { THREE.DefaultLoadingManager.onLoad = ok; });
Promise.all([imagesPretes, decor.pret]).then(() => {
  renderer.shadowMap.needsUpdate = true;
  message.classList.add('fini');
  essai.pret = true;
  requestAnimationFrame((m) => { avant = m; boucle(m); });
}).catch((e) => { console.error(e); message.textContent = `La scène n'a pas pu se charger : ${e.message}`; });
