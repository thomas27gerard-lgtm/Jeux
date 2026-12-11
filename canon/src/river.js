import * as THREE from 'three';
import { RIVER, RIVER_W, BRIDGES, LOGS, riverLevel, bridgeDeck, heightAt } from './world.js';
import { lightUniforms } from './lights.js';

// Rivière (ruban d'eau animé), ponts en bois et troncs couchés sur les routes.
export function createRiver(scene, loadGLB) {
  const group = new THREE.Group(); scene.add(group);
  // échantillonne la rivière tous les 4 m
  const pts = [];
  for (let i = 0; i < RIVER.length - 1; i++) {
    const [ax, az] = RIVER[i], [bx, bz] = RIVER[i + 1];
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 4);
    for (let k = 0; k < n; k++) pts.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
  }
  pts.push(RIVER[RIVER.length - 1]);
  const pos = [], uv = [], idx = [];
  let along = 0;
  pts.forEach(([x, z], i) => {
    const [px, pz] = pts[Math.max(0, i - 1)], [nx, nz] = pts[Math.min(pts.length - 1, i + 1)];
    let dx = nx - px, dz = nz - pz; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const w = RIVER_W * 0.62;
    const y = riverLevel(x, z) + 0.55;
    pos.push(x - dz * w, y, z + dx * w, x + dz * w, y, z - dx * w);
    if (i) along += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
    uv.push(0, along / 10, 1, along / 10);
    if (i < pts.length - 1) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    transparent: true, fog: true, depthWrite: false,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: lightUniforms.uTime }]),
    vertexShader: /* glsl */`
      varying vec2 vUv; varying vec3 vW;
      #include <fog_pars_vertex>
      void main() { vUv = uv; vec3 transformed = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime; varying vec2 vUv; varying vec3 vW;
      #include <fog_pars_fragment>
      void main() {
        float flow = vUv.y * 6.0 - uTime * 0.9;
        float r = sin(flow * 3.0 + sin(vUv.x * 9.0 + uTime) * 1.5) * 0.5 + 0.5;
        float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
        vec3 col = mix(vec3(0.05, 0.1, 0.16), vec3(0.18, 0.3, 0.42), r * 0.5);
        col += vec3(0.55, 0.65, 0.9) * pow(r, 12.0) * 0.6 * edge; // reflets de lune
        col += vec3(0.8) * (1.0 - edge) * 0.15; // écume au bord
        gl_FragColor = vec4(col, 0.82);
        #include <fog_fragment>
      }`,
  });
  const water = new THREE.Mesh(geo, mat); water.renderOrder = 1; group.add(water);

  // ponts en bois
  const wood = new THREE.MeshStandardMaterial({ color: '#5e4128', roughness: 0.9, flatShading: true });
  for (const b of BRIDGES) {
    const g = new THREE.Group(); g.position.set(b.x, bridgeDeck(b), b.z); g.rotation.y = b.dir; group.add(g);
    for (let i = 0; i < 18; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(b.w, 0.12, 0.9), wood);
      plank.position.set(0, (Math.random() - 0.5) * 0.04, -b.len / 2 + 0.5 + i * (b.len / 18)); plank.rotation.y = (Math.random() - 0.5) * 0.04; g.add(plank);
    }
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, b.len), wood); rail.position.set(sx * b.w / 2, 1.0, 0); g.add(rail);
      for (let i = 0; i <= 4; i++) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.1, 0.2), wood); post.position.set(sx * b.w / 2, 0.5, -b.len / 2 + i * b.len / 4); g.add(post);
        const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 4, 6), wood); pile.position.set(sx * (b.w / 2 - 0.3), -2, -b.len / 2 + 2 + i * (b.len - 4) / 4); g.add(pile);
      }
    }
  }

  // troncs couchés (modèle 3D si disponible, sinon cylindre)
  const bark = new THREE.MeshStandardMaterial({ color: '#4a3526', roughness: 1, flatShading: true });
  const logColliders = [];
  for (const l of LOGS) {
    const g = new THREE.Group(); g.position.set(l.x, heightAt(l.x, l.z) + 0.5, l.z); g.rotation.y = l.rot; group.add(g);
    const fallback = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, l.len, 9), bark); fallback.rotation.z = Math.PI / 2; g.add(fallback);
    for (const s of [-1, 1]) { const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.18, 1.4, 5), bark); stub.position.set(s * 2.5, 0.5, 0); stub.rotation.z = s * 0.6; g.add(stub); }
    loadGLB?.('VEG_Log_B.glb', (m) => {
      const box = new THREE.Box3().setFromObject(m); const size = box.getSize(new THREE.Vector3());
      const sc = l.len / Math.max(size.x, size.z); m.scale.setScalar(sc);
      if (size.z > size.x) m.rotation.y = Math.PI / 2;
      m.position.y = -0.5; g.add(m); fallback.visible = false;
    });
    // collisions : une rangée de cercles le long du tronc
    const dx = Math.cos(l.rot), dz = -Math.sin(l.rot);
    for (let k = -l.len / 2 + 0.6; k <= l.len / 2 - 0.6; k += 1.0) logColliders.push([l.x + dx * k, l.z + dz * k, 0.75]);
  }
  return { group, logColliders };
}
