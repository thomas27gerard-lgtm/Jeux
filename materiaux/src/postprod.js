import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Rendu -> bloom -> ACES + sRGB -> étalonnage. L'ordre compte : le bloom travaille sur la vraie lumière (HDR).
export function creerPostprod(renderer, scene, camera) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  const cible = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, cible);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.55, 0.88); // force, rayon, seuil
  const etalonnage = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uContraste: { value: 1 }, uTemps: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uContraste, uTemps; varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        c = mix(c, c * c * (3.0 - 2.0 * c), 0.35 * uContraste);                 // contraste doux
        vec2 d = vUv - 0.5; c *= 1.0 - dot(d, d) * 0.85 * uContraste;            // coins sombres
        float g = fract(sin(dot(vUv + fract(uTemps), vec2(12.9898, 78.233))) * 43758.5453);
        gl_FragColor = vec4(c + (g - 0.5) * 0.022, 1.0);                         // grain : cache les dégradés en bandes
      }`,
  });
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  composer.addPass(etalonnage);
  return { composer, bloom, etalonnage };
}
