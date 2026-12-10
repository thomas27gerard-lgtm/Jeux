import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Les fichiers sont copiés dans client/public/assets par scripts/copy-assets.mjs
// (ils viennent des packs achetés, rangés dans C:\JEUX, et ne vont jamais sur GitHub).
const MODELS = {
  construction: 'assets/models/construction.glb',
  bulldozer: 'assets/models/bulldozer.glb',
  loader: 'assets/models/loader.glb',
  grapple: 'assets/models/grapple.glb',
  crane: 'assets/models/crane.glb',
  roller: 'assets/models/road_roller.glb',
  stacker: 'assets/models/reach_stacker.glb',
  breaker: 'assets/models/breaker.glb',
  truck: 'assets/models/dump_truck.glb',
};

const SOUNDS = [
  'engine_idle',
  'engine_idle_2',
  'engine_start',
  'engine_stop',
  'hydraulic_loop',
  'hydraulic_hiss',
  'winch_loop',
  'slew_loop',
  'trolley_loop',
  'reverse_beep',
  'tracks_loop',
  'chain',
  'beam_drop',
  'door',
  'ambience_site',
  'jackhammer_loop',
  'debris',
  'press',
  'rocks_dump',
  'success',
  'music_work',
  'music_wave',
  'button',
  'block_land',
  'impact',
  'steam',
  'spring',
  'light_switch',
  'metal_drop',
  'click_heavy',
];

/**
 * Charge tous les modèles 3D et les sons.
 * onProgress(fraction) est appelé pendant le chargement (0 → 1).
 */
export async function loadAssets(onProgress = () => {}) {
  const total = Object.keys(MODELS).length + SOUNDS.length;
  let done = 0;
  const tick = () => onProgress(++done / total);

  const gltfLoader = new GLTFLoader();
  const audioLoader = new THREE.AudioLoader();

  const models = {};
  const sounds = {};
  await Promise.all([
    ...Object.entries(MODELS).map(async ([key, url]) => {
      try {
        models[key] = await gltfLoader.loadAsync(url);
      } catch (e) {
        throw new Error(`Modèle introuvable : ${url}`);
      }
      tick();
    }),
    ...SOUNDS.map(async (name) => {
      try {
        sounds[name] = await audioLoader.loadAsync(`assets/sounds/${name}.wav`);
      } catch (e) {
        console.warn(`Son introuvable : ${name}`, e);
      }
      tick();
    }),
  ]);
  return { models, sounds };
}
