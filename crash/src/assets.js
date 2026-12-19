// Modèles 3D achetés par Thomas (chariot élévateur, mini-grue). Ils sont copiés dans public/assets
// par scripts/copier-assets.mjs au lancement (jamais sur GitHub). S'ils manquent, le jeu dessine
// des engins simples à la place.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const MODELS = {};

export async function loadModels() {
  if (!/^https?:$/.test(location.protocol)) return MODELS;
  const loader = new GLTFLoader();
  const files = { chariot: 'assets/models/chariot.glb', grue: 'assets/models/minigrue.glb' };
  await Promise.all(Object.entries(files).map(async ([k, url]) => {
    try {
      const head = await fetch(url, { method: 'HEAD' });
      if (!head.ok || !/gltf|octet|binary/.test(head.headers.get('content-type') || '')) return;
      MODELS[k] = await loader.loadAsync(url);
    } catch { /* pas de modèle : engin dessiné à la main */ }
  }));
  return MODELS;
}
