import * as THREE from 'three';

// Toutes les images du dossier textures/ sont trouvées automatiquement.
const FICHIERS = import.meta.glob('./textures/*.jpg', { eager: true, query: '?url', import: 'default' });
const chargeur = new THREE.TextureLoader();
let anisotropie = 1;

export function reglerAnisotropie(renderer) {
  anisotropie = renderer.capabilities.getMaxAnisotropy();
}

/**
 * Charge un pack Poly Haven : { map, normalMap, arm }.
 * `taille` = combien de mètres couvre l'image avant de se répéter.
 * Les UV des objets sont en mètres (voir geometrie.js), donc repeat = 1 / taille,
 * et il est identique sur toutes les images du pack.
 */
export function chargerPack(nom, taille) {
  const charger = (type) => {
    const url = FICHIERS[`./textures/${nom}_${type}_1k.jpg`];
    if (!url) throw new Error(`Texture absente : ${nom}_${type}_1k.jpg`);
    const t = chargeur.load(url);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.setScalar(1 / taille);
    t.anisotropy = anisotropie;
    // Seule la couleur est en sRGB. Les autres images sont des mesures : elles restent linéaires.
    t.colorSpace = type === 'diff' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return t;
  };
  const arm = charger('arm'); // une image pour trois : Rouge = AO, Vert = rugosité, Bleu = métal
  arm.channel = 0; // l'AO utilise les mêmes UV que le reste (pas besoin de uv1)
  return { map: charger('diff'), normalMap: charger('nor_gl'), arm };
}
