import GUI from 'three/addons/libs/lil-gui.module.min.js';
import { REGLAGES_LUMIERE } from './lumieres.js';
import { SALETE } from './materiaux.js';
import { SLIME } from './slime.js';

const COULEURS_SLIME = { 'Vert radioactif': '#4aff4a', 'Cyan (gelée)': '#4fe3ff', Violet: '#b46cff' };

// Panneau en haut à droite : chaque ligne modifie la scène en direct.
export function creerReglages({ scene, post, renderer, materiaux }) {
  const gui = new GUI({ title: 'Réglages' });
  const l = gui.addFolder('Lumière');
  l.add(REGLAGES_LUMIERE, 'vacillement', 0, 2, 0.05).name('Vacillement');
  l.add(REGLAGES_LUMIERE, 'bougies', 0, 3, 0.05).name('Bougies');
  l.add(REGLAGES_LUMIERE, 'vert', 0, 3, 0.05).name('Vert');
  l.add(REGLAGES_LUMIERE, 'projecteur', 0, 2, 0.05).name('Projecteur');
  l.add(scene.fog, 'density', 0, 0.15, 0.005).name('Brouillard');
  const s = gui.addFolder('Slime');
  s.add({ c: '#4aff4a' }, 'c', COULEURS_SLIME).name('Couleur').onChange((c) => SLIME.uVif.value.set(c));
  s.add(SLIME.uLueur, 'value', 0, 3, 0.05).name('Lueur');
  const m = gui.addFolder('Pierre et métal');
  m.add(SALETE.uHumidite, 'value', 0, 1.25, 0.05).name('Humidité');
  m.add(SALETE.uSuie, 'value', 0, 1.3, 0.05).name('Suie');
  m.add(materiaux.rouille, 'metalness', 0, 1, 0.01).name('Métal rouillé');
  const p = gui.addFolder('Image');
  p.add(post.bloom, 'strength', 0, 1.5, 0.01).name('Bloom');
  p.add(post.bloom, 'threshold', 0, 1.5, 0.01).name('Seuil du bloom');
  p.add(renderer, 'toneMappingExposure', 0.3, 2.5, 0.05).name('Exposition');
  p.add(post.etalonnage.uniforms.uContraste, 'value', 0, 2, 0.05).name('Contraste');
  gui.add({ f: () => gui.reset() }, 'f').name('Tout remettre à zéro');
  m.close(); p.close();
  if (innerWidth < 800) gui.close();
  return gui;
}
