import * as THREE from 'three';
import { BRUIT_GLSL } from './bruit.js';
import { chargerPack } from './textures.js';

// Réglages partagés par toutes les surfaces (le panneau les modifie en direct).
export const SALETE = { uHumidite: { value: 1 }, uSuie: { value: 1 } };

// Règle « seuls les émissifs brillent » : la lumière réfléchie est adoucie sous le seuil du bloom.
// Une pierre ou une bougie très éclairée ne bave donc pas ; une flamme ou un filament de slime, si.
THREE.ShaderChunk.opaque_fragment = `
#ifdef STANDARD
  vec3 reflet = max(outgoingLight - totalEmissiveRadiance, 0.0);
  float fort = max(reflet.r, max(reflet.g, reflet.b));
  outgoingLight = min(outgoingLight, totalEmissiveRadiance) + reflet / sqrt(1.0 + fort * fort * 1.4);
#endif
` + THREE.ShaderChunk.opaque_fragment;

/**
 * Salit un matériau : grandes taches de suie, et zones mouillées sombres et brillantes.
 * Tout part de la position dans la scène, donc les taches traversent les objets
 * et on ne voit plus la répétition des textures.
 */
export function salir(mat, { humide = 1, suie = 1, ecaille = 0 } = {}) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, SALETE, { uKh: { value: humide }, uKs: { value: suie }, uEcaille: { value: ecaille } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMonde; varying vec3 vNMonde;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vMonde = (modelMatrix * vec4(position, 1.0)).xyz;
        vNMonde = mat3(modelMatrix) * objectNormal;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vMonde; varying vec3 vNMonde;
        uniform float uHumidite, uSuie, uKh, uKs, uEcaille;
        float mouille, dessus, rouille;
        ${BRUIT_GLSL}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        dessus = smoothstep(0.6, 0.95, normalize(vNMonde).y);
        // au sol : des flaques ; sur les murs : des coulures étirées vers le bas
        float flaque = bruit3(vMonde * 0.85 + 4.0);
        float coulure = bruit3(vMonde * vec3(2.4, 0.22, 2.4));
        mouille = smoothstep(0.47, 0.6, mix(coulure, flaque, dessus)) * clamp(uHumidite * uKh, 0.0, 1.0);
        float tache = smoothstep(0.38, 0.68, bruit3(vMonde * vec3(0.7, 0.4, 0.7) + 19.0));
        // métal écaillé : 1 = croûte de rouille mate, 0 = acier gras mis à nu
        rouille = smoothstep(0.4, 0.56, bruit3(vMonde * 7.0) * 0.65 + bruit3(vMonde * 31.0) * 0.35);
        vec3 acier = vec3(0.17, 0.165, 0.16) * (0.6 + dot(diffuseColor.rgb, vec3(1.2)));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(acier, diffuseColor.rgb * vec3(0.72, 0.8, 0.8), rouille), uEcaille);
        diffuseColor.rgb *= 1.0 - 0.72 * tache * clamp(uSuie * uKs, 0.0, 1.3);
        diffuseColor.rgb *= 1.0 - 0.45 * mouille;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, mix(roughnessFactor * 0.5, 1.0, rouille), uEcaille);
        roughnessFactor = mix(roughnessFactor, mix(0.3, 0.1, dessus), mouille);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor *= 1.0 - 0.45 * rouille * uEcaille;`) // la rouille est un oxyde : moins métallique que l'acier
      // l'eau remplit les creux : la surface d'une flaque est presque lisse
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, mouille * dessus * 0.85));`);
  };
  return mat;
}

function pbr(nom, { taille, relief = 1, metalMap = false, humide, suie, ecaille, ...options }) {
  const { map, normalMap, arm } = chargerPack(nom, taille);
  const mat = new THREE.MeshStandardMaterial({
    map, normalMap, aoMap: arm, roughnessMap: arm,
    metalnessMap: metalMap ? arm : null,
    normalScale: new THREE.Vector2(relief, relief),
    ...options,
  });
  mat.name = nom;
  return salir(mat, { humide, suie, ecaille });
}

// Les matériaux de la cathédrale. `color` multiplie l'image, `roughness` multiplie sa rugosité.
export function creerMateriaux() {
  return {
    dalle: pbr('red_sandstone_tiles', { taille: 3.2, relief: 1.2, color: 0xe6e0ea, roughness: 0.72, metalness: 0, humide: 1, suie: 0.8 }),
    pierre: pbr('dark_rock_02', { taille: 2.4, relief: 1.3, color: 0xe4e0ec, roughness: 0.8, metalness: 0, humide: 0.8 }),
    roche: pbr('dark_rock', { taille: 3.4, relief: 1.6, color: 0xfff6ff, roughness: 0.9, metalness: 0, humide: 0.5, suie: 0.4 }),
    rouille: pbr('rust_coarse_01', { taille: 1.1, relief: 1.8, color: 0xf0ece8, roughness: 0.8, metalness: 0.8, ecaille: 1, humide: 0.35, suie: 0.6, envMapIntensity: 1.6 }),
    // ce pack a une vraie carte de métal : les bosses usées brillent, le creux reste rouillé
    antiderapant: pbr('metal_plate', { taille: 1.1, relief: 1.4, metalMap: true, color: 0xe0d0c0, roughness: 0.85, metalness: 1, humide: 0.6, suie: 0.7 }),
    pierreVerte: pbr('rock059', { taille: 1.3, relief: 1, color: 0x86d08e, roughness: 1.3, metalness: 0, humide: 0.25, suie: 0.2 }),
    cuir: pbr('brown_leather', { taille: 0.5, color: 0x9a7a62, roughness: 0.8, metalness: 0, humide: 0, suie: 0.5 }),
  };
}
