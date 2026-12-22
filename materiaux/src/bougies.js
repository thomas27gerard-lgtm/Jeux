import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bruit1 } from './bruit.js';

export const MAX_GRAPPES = 8;
// Force de chaque grappe à cet instant (1 = normal). Écrit par lumieres.js, lu par la cire et les flammes :
// la lumière, la cire et la flamme vacillent donc ensemble.
export const BOUGIES = {
  uTemps: { value: 0 }, uAgitation: { value: 1 },
  uGrappes: { value: new Float32Array(MAX_GRAPPES).fill(1) },
};

// Une bougie : le haut est en y = 0 et le corps descend, pour que la lueur parte toujours de la mèche.
function geometrieBougie(rayon, hauteur, alea) {
  const graine = alea() * 100;
  const profil = [[0, -0.022], [0.55, -0.018], [0.8, 0], [0.95, 0.004], [1, -0.012], [1.01, -hauteur * 0.5], [1.04, -hauteur * 0.85], [1.25, -hauteur + 0.012], [1.55, -hauteur]];
  const corps = new THREE.LatheGeometry(profil.map(([r, y]) => new THREE.Vector2(r * rayon, y)).reverse(), 20);
  const p = corps.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
    const onde = Math.sin(a * 2 + graine) * 0.6 + Math.sin(a * 3 + graine * 2.3) * 0.4;
    const k = 1 + onde * 0.05;
    const bordHaut = Math.hypot(x, z) > rayon * 0.7 && y > -0.03 ? onde * rayon * 0.28 : 0; // bord fondu de travers
    p.setXYZ(i, x * k, y + bordHaut, z * k);
  }
  corps.computeVertexNormals();
  const pieces = [corps];
  // coulures : un filet qui se termine par une goutte plus épaisse
  const n = 4 + Math.floor(alea() * 4);
  for (let i = 0; i < n; i++) {
    const a = alea() * Math.PI * 2, long = Math.min(hauteur * 0.92, 0.05 + alea() * hauteur * 0.8), e = rayon * (0.13 + alea() * 0.12);
    const goutte = new THREE.LatheGeometry([[0, -long - e * 1.5], [e * 0.95, -long - e], [e * 1.3, -long], [e * 0.9, -long + e * 2.2], [e * 0.65, -long * 0.4], [e * 0.8, -0.012], [0, 0.002]].map(([r, y]) => new THREE.Vector2(r, y)), 8);
    goutte.translate(Math.cos(a) * rayon * 0.98, 0, Math.sin(a) * rayon * 0.98);
    pieces.push(goutte);
  }
  return mergeGeometries(pieces);
}

function materiauCire() {
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xb8925c, roughness: 0.45, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.4 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, BOUGIES);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aGrappe; uniform float uGrappes[${MAX_GRAPPES}]; varying float vHaut, vForce;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHaut = position.y; vForce = uGrappes[int(aGrappe + 0.5)];');
    // La cire est translucide : la flamme l'éclaire de l'intérieur, fort en haut, plus rien en bas.
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHaut, vForce;')
      .replace('#include <emissivemap_fragment>', `
        float dedans = exp(vHaut * 17.0);
        totalEmissiveRadiance = (vec3(1.0, 0.36, 0.07) * dedans * 0.6 + vec3(0.3, 0.07, 0.01) * exp(vHaut * 5.0) * 0.22) * vForce;`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(0.45, 1.0, exp(vHaut * 4.0));');
  };
  return mat;
}

function materiauFlamme() {
  return new THREE.ShaderMaterial({
    uniforms: BOUGIES, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 aFlamme; // numéro de grappe, phase, taille
      uniform float uTemps, uAgitation, uGrappes[${MAX_GRAPPES}];
      varying vec2 vUv; varying float vForce;
      void main() {
        vUv = uv;
        float ph = aFlamme.y, g = uGrappes[int(aFlamme.x + 0.5)];
        float propre = sin(uTemps * 7.3 + ph) * 0.5 + sin(uTemps * 12.7 + ph * 2.7) * 0.3; // chaque flamme a son rythme
        vForce = g * (1.0 + 0.16 * propre * uAgitation);
        vec4 c = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vec3 droite = normalize(cross(vec3(0.0, 1.0, 0.0), cameraPosition - c.xyz)); // toujours face à la caméra
        float haut = uv.y * aFlamme.z * (0.55 + 0.45 * vForce);
        // le courant d'air couche toutes les flammes du même côté, plus un tremblement propre à chacune
        float vent = sin(uTemps * 1.1 + c.x * 0.6) * 0.6 + sin(uTemps * 2.7 + c.z) * 0.4;
        float penche = uv.y * uv.y * aFlamme.z * uAgitation * (0.32 * vent + 0.13 * sin(uTemps * 9.0 + ph));
        vec3 p = c.xyz + droite * ((uv.x - 0.5) * aFlamme.z * 0.5 + penche) + vec3(0.0, haut, 0.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying float vForce;
      void main() {
        float y = vUv.y, x = abs(vUv.x - 0.5) * 2.0;
        float largeur = 0.72 * pow(y, 0.45) * pow(1.0 - y, 0.75) * 1.35; // forme de goutte
        float d = x / max(largeur, 0.001);
        float corps = smoothstep(1.0, 0.35, d), coeur = smoothstep(0.7, 0.0, d) * smoothstep(0.95, 0.3, y);
        vec3 col = mix(vec3(1.0, 0.27, 0.03), vec3(1.0, 0.72, 0.25), coeur) * (1.1 + 2.0 * coeur);
        col = mix(vec3(0.05, 0.12, 0.6), col, smoothstep(0.02, 0.24, y)); // pied bleu
        gl_FragColor = vec4(col * vForce, corps);
      }`,
  });
}

/**
 * Dessine toutes les bougies en quelques appels (instances).
 * `liste` = [{ x, y, z, grappe }], y étant la surface sur laquelle la bougie est posée.
 */
export function creerBougies(liste, alea) {
  const groupe = new THREE.Group();
  const formes = [[0.05, 0.42], [0.058, 0.3], [0.045, 0.24], [0.068, 0.18], [0.06, 0.1], [0.05, 0.55]]
    .map(([r, h]) => ({ h, geo: geometrieBougie(r, h, alea), places: [] }));
  for (const b of liste) (formes[b.forme ?? Math.floor(alea() * formes.length)]).places.push(b);

  const cire = materiauCire(), m = new THREE.Matrix4(), flammes = [];
  for (const { h, geo, places } of formes) {
    if (!places.length) continue;
    const mesh = new THREE.InstancedMesh(geo, cire, places.length);
    const g = new Float32Array(places.length);
    places.forEach((b, i) => {
      m.makeRotationY(alea() * 6.28).setPosition(b.x, b.y + h, b.z);
      mesh.setMatrixAt(i, m); g[i] = b.grappe;
      flammes.push({ x: b.x, y: b.y + h - 0.004, z: b.z, grappe: b.grappe });
    });
    geo.setAttribute('aGrappe', new THREE.InstancedBufferAttribute(g, 1));
    mesh.castShadow = false; mesh.receiveShadow = true; mesh.frustumCulled = false;
    groupe.add(mesh);
  }
  const plan = new THREE.PlaneGeometry(1, 1, 1, 6);
  const infos = new Float32Array(flammes.length * 3);
  const feu = new THREE.InstancedMesh(plan, materiauFlamme(), flammes.length);
  flammes.forEach((f, i) => {
    feu.setMatrixAt(i, m.makeTranslation(f.x, f.y, f.z));
    infos.set([f.grappe, alea() * 100, 0.15 + alea() * 0.06], i * 3);
  });
  plan.setAttribute('aFlamme', new THREE.InstancedBufferAttribute(infos, 3));
  feu.frustumCulled = false; feu.renderOrder = 5;
  groupe.add(feu);
  return groupe;
}

/**
 * Vacillement d'une grappe : une respiration lente, un tremblement rapide,
 * et de temps en temps un coup d'air qui l'éteint presque. `force` : 0 = fixe, 1 = normal.
 */
export function vacillement(t, grappe, force) {
  const p = grappe * 37.7;
  const lent = bruit1(t * 1.4 + p), rapide = bruit1(t * 6.5 + p * 2);
  const coupDair = Math.max(0, bruit1(t * 0.55 + p * 3) - 0.35) / 0.65;
  return Math.max(0.08, 1 + force * (lent * 0.4 + rapide * 0.26 - coupDair * 0.6));
}
