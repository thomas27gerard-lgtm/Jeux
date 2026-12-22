import * as THREE from 'three';
import { BRUIT_GLSL } from './bruit.js';

/**
 * Or ancien. Le métal n'a presque pas de couleur propre : il renvoie ce qui l'entoure.
 * On garde donc un métal net sur les reliefs et une crasse brune et mate dans les creux.
 * `source` = matériau du modèle 3D (sa couleur sert à trouver les creux), facultatif.
 * `cou` = hauteur (dans le modèle) sous laquelle c'est de la pierre et non de l'or.
 */
export function creerOr({ source = null, cou = -1e3 } = {}) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xd4a843, metalness: 0.9, roughness: 0.3,
    map: source?.map ?? null, normalMap: source?.normalMap ?? null,
  });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uCou = { value: cou };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vLocal; uniform float uCou; float dore, crasse;
        ${BRUIT_GLSL}`)
      .replace('#include <map_fragment>', `
        float creux = 0.0;
        #ifdef USE_MAP
          vec3 c = texture2D(map, vMapUv).rgb;
          creux = 1.0 - smoothstep(0.02, 0.3, dot(c, vec3(0.3, 0.59, 0.11)));
        #endif
        dore = smoothstep(uCou, uCou + 0.01, vLocal.y);
        crasse = clamp(creux * 0.8 + smoothstep(0.5, 0.75, bruit3(vLocal * 26.0)) * 0.55, 0.0, 1.0);
        vec3 metal = mix(diffuseColor.rgb, vec3(0.13, 0.07, 0.03), crasse * 0.75);
        vec3 pierre = vec3(0.09, 0.085, 0.095) * (1.1 - creux * 0.7);
        diffuseColor.rgb = mix(pierre, metal, dore);`)
      .replace('#include <roughnessmap_fragment>', `
        // entre 0,25 (poli par les mains) et 0,38 (patiné), plus mat dans la crasse
        float roughnessFactor = roughness + (bruit3(vLocal * 60.0) - 0.5) * 0.13 + crasse * 0.25;
        roughnessFactor = mix(0.7, roughnessFactor, dore);`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * dore * (1.0 - crasse * 0.35);');
  };
  return mat;
}
