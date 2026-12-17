// Décor : ciel d'été, lumière, mer turquoise et petite ville colorée autour de la place.
import * as THREE from 'three';
import { HALF_X, HALF_Z } from './level.js';

export function setupWorld(scene, renderer) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // ciel en dégradé
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(400, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color('#3fa9ff') }, mid: { value: new THREE.Color('#9fe3ff') }, bottom: { value: new THREE.Color('#ffe7c7') } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP;
        void main(){ float h = vP.y; vec3 c = h > 0.15 ? mix(mid, top, smoothstep(0.15, 0.7, h)) : mix(bottom, mid, smoothstep(-0.05, 0.15, h)); gl_FragColor = vec4(c, 1.0); }`,
    }),
  );
  scene.add(sky);
  scene.fog = new THREE.Fog('#bfeaff', 70, 260);

  const hemi = new THREE.HemisphereLight('#cfeeff', '#f4d9b8', 1.25);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff3dc', 2.6);
  sun.position.set(18, 34, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -34; sc.right = 34; sc.top = 34; sc.bottom = -34; sc.near = 1; sc.far = 90;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun);

  // mer
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ color: '#27c4d6', roughness: 0.25, metalness: 0.1 }));
  sea.rotation.x = -Math.PI / 2; sea.position.y = -2.2;
  scene.add(sea);
  // socle de la place
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(HALF_X * 2 + 6, 2.2, HALF_Z * 2 + 6), new THREE.MeshStandardMaterial({ color: '#b9b2a6', roughness: 0.9 }));
  plinth.position.y = -1.1 - 0.02; plinth.receiveShadow = true;
  scene.add(plinth);

  // petite ville de cubes pastel au loin
  const rnd = mulberry(7);
  const pal = ['#ffd166', '#ef476f', '#06d6a0', '#f78c6b', '#c77dff', '#ffffff', '#8ecae6', '#ffb4a2'];
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mats = pal.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }));
  for (let i = 0; i < 70; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 52 + rnd() * 60;
    const x = Math.cos(a) * r * 1.0, z = Math.sin(a) * r * 1.25;
    const h = 6 + rnd() * 26, w = 5 + rnd() * 8, d = 5 + rnd() * 8;
    const m = new THREE.Mesh(geo, mats[Math.floor(rnd() * mats.length)]);
    m.scale.set(w, h, d); m.position.set(x, h / 2 - 2.2, z); m.rotation.y = rnd() * 0.5;
    scene.add(m);
  }
  // nuages
  const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.35 });
  const sph = new THREE.SphereGeometry(1, 14, 10);
  for (let i = 0; i < 12; i++) {
    const c = new THREE.Group();
    for (let k = 0; k < 5; k++) {
      const s = new THREE.Mesh(sph, cloudMat);
      s.scale.setScalar(4 + rnd() * 5); s.position.set(k * 5 - 10 + rnd() * 3, rnd() * 3, rnd() * 4);
      c.add(s);
    }
    const a = rnd() * Math.PI * 2;
    c.position.set(Math.cos(a) * 170, 45 + rnd() * 40, Math.sin(a) * 170);
    c.lookAt(0, c.position.y, 0);
    scene.add(c);
  }
  return { sun, hemi };
}

export function mulberry(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
