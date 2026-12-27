import * as THREE from 'three';
import { LIEU, PROJECTEUR } from './decor.js';
import { BOUGIES, vacillement } from './bougies.js';
import { SLIME } from './slime.js';
import { BRUIT_GLSL, bruit1 } from './bruit.js';

// Une seule lumière par grappe de bougies, sans ombre : 4 lampes pour une centaine de flammes.
const GRAPPES = [
  { x: -1.25, y: 1.95, z: -5.55, force: 7 },  // autel, gauche
  { x: 1.25, y: 1.95, z: -5.55, force: 7 },   // autel, droite
  { x: 3.3, y: 1.2, z: 3.3, force: 9 },      // caisse de pierre, devant
  { x: 3.25, y: 1.95, z: -3.4, force: 12 },    // candélabre
];
const VERTES = [
  { x: LIEU.cuve.x + 0.2, y: 1.95, z: LIEU.cuve.z + 0.2, force: 8, portee: 9 },
  { x: -2.6, y: 0.4, z: -1.6, force: 5, portee: 7 },
  { x: 0, y: 0.25, z: 2.4, force: 3.5, portee: 6 },
  { x: 0, y: 5.2, z: LIEU.fond + 1.6, force: 13, portee: 11 }, // vitrail
];

export const REGLAGES_LUMIERE = { bougies: 1, vacillement: 1, vert: 1, projecteur: 1 };

export function creerLumieres(scene, renderer) {
  scene.fog = new THREE.FogExp2('#0b0a10', 0.045);
  scene.background = new THREE.Color('#0b0a10');
  scene.environment = environnement(renderer);
  scene.environmentIntensity = 0.8;
  // un soupçon de gris-violet, pour deviner les silhouettes dans le noir
  scene.add(new THREE.HemisphereLight(0x4a4460, 0x14201a, 0.55));

  const bougies = GRAPPES.map((g) => {
    const l = new THREE.PointLight(0xffa050, g.force, 9, 1.7);
    l.position.set(g.x, g.y, g.z); scene.add(l); return l;
  });
  const vertes = VERTES.map((v) => {
    const l = new THREE.PointLight(0x4aff4a, v.force, v.portee, 1.8);
    l.position.set(v.x, v.y, v.z); scene.add(l); return l;
  });

  // le projecteur : la seule lumière qui projette des ombres
  const spot = new THREE.SpotLight(0xfff1d6, 60, 14, 0.36, 0.55, 1.6);
  spot.position.copy(PROJECTEUR.depuis); spot.target.position.copy(PROJECTEUR.vers);
  spot.castShadow = true; spot.shadow.mapSize.set(2048, 2048); spot.shadow.bias = -0.0004; spot.shadow.normalBias = 0.02;
  spot.shadow.camera.near = 0.5;
  const cone = faisceau(spot), ampoule = new THREE.Mesh(new THREE.CircleGeometry(0.27, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.3, 3.2) }));
  ampoule.position.copy(spot.position); ampoule.lookAt(spot.target.position);
  scene.add(spot, spot.target, cone, ampoule);

  const poussiere = creerPoussiere(); scene.add(poussiere);

  return {
    avancer(t) {
      const R = REGLAGES_LUMIERE;
      bougies.forEach((l, i) => {
        const v = vacillement(t, i, R.vacillement);
        BOUGIES.uGrappes.value[i] = v;
        l.intensity = GRAPPES[i].force * v * R.bougies;
        // la flamme bouge, donc la lumière aussi : les reflets glissent sur l'or et la pierre
        l.position.set(
          GRAPPES[i].x + bruit1(t * 2.3 + i * 11) * 0.16 * R.vacillement,
          GRAPPES[i].y + bruit1(t * 3.1 + i * 17) * 0.09 * R.vacillement,
          GRAPPES[i].z + bruit1(t * 2 + i * 23) * 0.16 * R.vacillement);
      });
      BOUGIES.uTemps.value = t; BOUGIES.uAgitation.value = R.vacillement;
      vertes.forEach((l, i) => {
        l.color.copy(SLIME.uVif.value);
        l.intensity = VERTES[i].force * R.vert * (1 + 0.22 * bruit1(t * 0.7 + i * 9)); // pulsation lente, contraste avec les flammes
      });
      spot.intensity = 60 * R.projecteur; cone.material.uniforms.uForce.value = R.projecteur; cone.material.uniforms.uTemps.value = t;
      ampoule.visible = R.projecteur > 0.02;
      poussiere.material.uniforms.uTemps.value = t;
    },
  };
}

// Petite « salle » de couleurs, invisible, qui sert de reflet aux métaux. Sans elle l'or serait presque noir.
function environnement(renderer) {
  const s = new THREE.Scene(); s.background = new THREE.Color(0x020203);
  const lueur = (coul, f, l, h, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(l, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(coul).multiplyScalar(f), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  lueur('#4aff4a', 2.2, 3, 5, -5, 1, -2);
  lueur('#4aff4a', 1.2, 8, 1, 0, -3, 4);
  lueur('#ffb066', 6, 1.6, 1, 4, -0.5, 3);
  lueur('#ffb066', 5, 1.2, 0.8, -3, -0.8, 4);
  lueur('#ffe2b4', 3, 1, 1, 3, 5, 3);
  lueur('#2a2638', 1.5, 10, 10, 0, 7, 0);
  const pmrem = new THREE.PMREMGenerator(renderer), tex = pmrem.fromScene(s, 0.03).texture;
  pmrem.dispose();
  return tex;
}

// Cône de lumière visible dans la poussière (faux volume : rapide).
function faisceau(spot) {
  const L = 6.4, r = Math.tan(spot.angle) * L * 0.92;
  const g = new THREE.CylinderGeometry(0.27, r, L, 48, 1, true).translate(0, -L / 2, 0).rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTemps: { value: 0 }, uForce: { value: 1 } },
    vertexShader: `varying vec3 vN, vV, vP; varying float vL;
      void main() { vec4 v = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -v.xyz; vL = position.z / ${L.toFixed(1)};
        vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `varying vec3 vN, vV, vP; varying float vL; uniform float uTemps, uForce; ${BRUIT_GLSL}
      void main() {
        float f = pow(abs(dot(normalize(vN), normalize(vV))), 2.2);
        float fumee = 0.45 + 0.9 * bruit3(vP * 1.1 + vec3(uTemps * 0.08, -uTemps * 0.05, 0.0));
        gl_FragColor = vec4(vec3(1.0, 0.82, 0.56) * f * fumee * pow(1.0 - vL, 1.6) * 0.1 * uForce, 1.0);
      }`,
  }));
  m.position.copy(spot.position); m.lookAt(spot.target.position); m.renderOrder = 6;
  return m;
}

function creerPoussiere() {
  const n = 700, p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) p.set([(Math.random() - 0.5) * 11, Math.random() * 6, (Math.random() - 0.5) * 16], i * 3);
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTemps: { value: 0 } },
    vertexShader: `uniform float uTemps; varying float vA; varying vec3 vC;
      void main() { vec3 p = position; float h = fract(sin(dot(p, vec3(12.9, 78.2, 37.7))) * 43758.5);
        p.y = mod(p.y + uTemps * (0.03 + h * 0.06), 6.0); p.x += sin(uTemps * 0.3 + h * 40.0) * 0.4; p.z += cos(uTemps * 0.23 + h * 60.0) * 0.4;
        vec4 v = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = (6.0 + h * 9.0) / max(0.6, -v.z);
        vA = (0.12 + 0.3 * h) * smoothstep(0.5, 1.5, -v.z); vC = mix(vec3(1.0, 0.6, 0.25), vec3(0.35, 1.0, 0.4), smoothstep(1.0, -3.0, p.x)); }`,
    fragmentShader: `varying float vA; varying vec3 vC; void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vC * vA * smoothstep(0.5, 0.1, d), 1.0); }`,
  }));
  m.frustumCulled = false; m.renderOrder = 7;
  return m;
}
