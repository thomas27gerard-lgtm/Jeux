import * as THREE from 'three';
import { BRUIT_GLSL } from './bruit.js';

// Partagé par tout le slime : le temps, la couleur, et la lueur (réglable dans le panneau).
export const SLIME = {
  uTemps: { value: 0 },
  uVif: { value: new THREE.Color('#4aff4a') },
  uLueur: { value: 1 },
};

/**
 * Gelée radioactive. Trois idées :
 *  1. la surface gonfle et se creuse lentement (les sommets bougent),
 *  2. un bruit tordu par un autre bruit défile dans le sens de `flux` : ça fait des filaments,
 *  3. peu de lumière propre partout, beaucoup dans les filaments : le bloom ne prend qu'eux.
 * Les objets doivent être placés directement dans leur géométrie (pas de position sur le mesh).
 */
export function creerSlime({ flux = [0.05, 0, 0.03], relief = 0.05, echelle = 2.2, lueur = 1, opacite = 0.93 } = {}) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x041a07, roughness: 0.16, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06,
    transparent: true, opacity: opacite, envMapIntensity: 0.6,
  });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, SLIME, {
      uFlux: { value: new THREE.Vector3(...flux) }, uRelief: { value: relief },
      uEchelle: { value: echelle }, uForce: { value: lueur },
    });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTemps, uRelief; uniform vec3 uFlux; varying vec3 vPos;
        ${BRUIT_GLSL}
        float bosse(vec3 p) { return bruit(p * 2.6 - uFlux * uTemps * 2.6 + vec3(0.0, uTemps * 0.22, 0.0)) - 0.5; }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        // on recalcule la pente après déformation, sinon les reflets resteraient figés
        vec3 t1 = normalize(abs(objectNormal.y) > 0.9 ? cross(objectNormal, vec3(1,0,0)) : cross(objectNormal, vec3(0,1,0)));
        vec3 t2 = cross(objectNormal, t1);
        float b0 = bosse(position);
        vec3 nBase = objectNormal;
        objectNormal = normalize(objectNormal - uRelief / 0.03 * ((bosse(position + t1 * 0.03) - b0) * t1 + (bosse(position + t2 * 0.03) - b0) * t2));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = position + nBase * b0 * uRelief;\nvPos = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTemps, uEchelle, uForce, uLueur; uniform vec3 uFlux, uVif; varying vec3 vPos;
        ${BRUIT_GLSL}`)
      .replace('#include <emissivemap_fragment>', `
        vec3 q = (vPos - uFlux * uTemps) * uEchelle;
        vec3 torsion = vec3(bruit(q + uTemps * 0.09), bruit(q + 5.2 - uTemps * 0.07), bruit(q + 9.7)) - 0.5;
        float f = bruit3(q * 1.3 + torsion * 2.6);
        float filament = pow(1.0 - abs(f - 0.5) * 2.0, 9.0);       // lignes fines là où f vaut 0,5
        float masse = smoothstep(0.3, 0.75, f);
        float bord = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.5); // la tranche laisse passer la lumière
        vec3 clair = mix(uVif, vec3(0.8, 1.0, 0.35), 0.25);
        totalEmissiveRadiance = (uVif * (0.025 + 0.12 * masse * masse * masse + 0.16 * bord) + clair * filament * (0.12 + 0.75 * masse)) * uForce * uLueur;`);
  };
  return mat;
}

// Bulles qui gonflent puis éclatent à la surface. `zones` = [{ x, y, z, rx, rz, rond }]
export function creerBulles(zones, nombre, alea) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x0a3a10, emissive: SLIME.uVif.value, emissiveIntensity: 0.16, roughness: 0.08, clearcoat: 1,
    transparent: true, opacity: 0.8,
  });
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 10), mat, nombre);
  mesh.frustumCulled = false;
  const tirer = (b) => {
    const z = zones[Math.floor(alea() * zones.length)];
    const a = alea() * Math.PI * 2, r = Math.sqrt(alea());
    b.x = z.x + (z.rond ? Math.cos(a) * r : alea() * 2 - 1) * z.rx;
    b.z = z.z + (z.rond ? Math.sin(a) * r : alea() * 2 - 1) * z.rz;
    b.y = z.y; b.r = 0.02 + alea() ** 2 * 0.075; b.duree = 1.6 + alea() * 3.5;
  };
  const bulles = Array.from({ length: nombre }, () => { const b = { age: 0 }; tirer(b); b.age = alea() * b.duree; return b; });
  const m = new THREE.Matrix4();
  mesh.userData.avancer = (dt) => {
    bulles.forEach((b, i) => {
      b.age += dt;
      if (b.age > b.duree) { b.age = 0; tirer(b); }
      const k = b.age / b.duree;
      const s = b.r * (k < 0.94 ? Math.pow(k / 0.94, 0.6) : 1 + (k - 0.94) * 5); // gonfle, puis s'étire avant d'éclater
      m.makeScale(s, k < 0.94 ? s * 0.8 : s * (1 - (k - 0.94) * 15), s).setPosition(b.x, b.y, b.z);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  return mesh;
}
