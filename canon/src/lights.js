import * as THREE from 'three';
import { WORLD, heightAt, isForest, mulberry32, distToRoad, plateauHeight } from './world.js';

// Lumières « volumétriques » bon marché :
//  - faisceaux (cônes additifs avec poussière qui bouge)
//  - halos (sprites lumineux qui percent le brouillard)
//  - champignons phosphorescents et lucioles dans la forêt

export const lightUniforms = { uTime: { value: 0 } };

export function makeBeam({ length = 20, radius = 4, color = '#fff1c9', opacity = 0.12 } = {}) {
  const geo = new THREE.ConeGeometry(radius, length, 28, 6, true);
  geo.rotateX(-Math.PI / 2); geo.translate(0, 0, length / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity }, uTime: lightUniforms.uTime },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main() {
        vUv = uv;
        vec4 w = modelMatrix * vec4( position, 1.0 ); vW = w.xyz;
        vec4 mv = viewMatrix * w;
        vN = normalize( normalMatrix * normal ); vV = normalize( -mv.xyz );
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity; uniform float uTime;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vW;
      float h( vec3 p ) { return fract( sin( dot( p, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 ); }
      float n3( vec3 p ) {
        vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
        return mix( mix( mix( h( i ), h( i + vec3( 1, 0, 0 ) ), f.x ), mix( h( i + vec3( 0, 1, 0 ) ), h( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
                    mix( mix( h( i + vec3( 0, 0, 1 ) ), h( i + vec3( 1, 0, 1 ) ), f.x ), mix( h( i + vec3( 0, 1, 1 ) ), h( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
      }
      void main() {
        float along = vUv.y;                       // 1 à la source, 0 au bout
        float edge = pow( abs( dot( vN, vV ) ), 1.6 ); // doux sur les bords
        float dust = 0.6 + 0.6 * n3( vW * 0.35 + vec3( 0.0, uTime * 0.4, uTime * 0.25 ) );
        float a = uOpacity * pow( along, 1.4 ) * edge * dust;
        gl_FragColor = vec4( uColor * a, a );
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = 6;
  return m;
}

// --- Halos ---------------------------------------------------------------
export class Halos {
  constructor(scene) {
    this.items = [];
    this.scene = scene;
  }
  add(pos, color, size, flicker = 0) { this.items.push({ pos: pos.clone(), color: new THREE.Color(color), size, flicker }); }
  build() {
    const n = this.items.length;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), fl = new Float32Array(n);
    this.items.forEach((it, i) => {
      pos.set([it.pos.x, it.pos.y, it.pos.z], i * 3); col.set([it.color.r, it.color.g, it.color.b], i * 3);
      size[i] = it.size; fl[i] = it.flicker;
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aFlicker', new THREE.BufferAttribute(fl, 1));
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: lightUniforms.uTime, uScale: { value: 800 } },
      vertexShader: /* glsl */ `
        attribute vec3 aColor; attribute float aSize; attribute float aFlicker;
        uniform float uTime; uniform float uScale;
        varying vec3 vColor; varying float vFade;
        void main() {
          vec4 mv = modelViewMatrix * vec4( position, 1.0 );
          float d = -mv.z;
          float f = 1.0 - aFlicker * ( 0.5 + 0.5 * sin( uTime * 11.0 + position.x ) * sin( uTime * 7.3 + position.z ) );
          vColor = aColor * f;
          vFade = clamp( 1.6 - d / 450.0, 0.0, 1.0 ); // s'estompent au loin
          gl_PointSize = clamp( aSize * uScale / max( d, 1.0 ), 2.0, 380.0 );
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor; varying float vFade;
        void main() {
          float d = length( gl_PointCoord - 0.5 ) * 2.0;
          float core = exp( -d * d * 18.0 );
          float glow = exp( -d * 3.5 ) * 0.45;
          float a = ( core + glow ) * ( 1.0 - smoothstep( 0.85, 1.0, d ) ) * vFade;
          gl_FragColor = vec4( vColor * a, a );
        }`,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false; this.points.renderOrder = 7;
    this.scene.add(this.points);
  }
  setScale(h) { if (this.material) this.material.uniforms.uScale.value = h * 0.9; }
}

// --- Champignons lumineux ---------------------------------------------------
export function createMushrooms(scene, halos) {
  const rng = mulberry32(777);
  const capGeo = new THREE.SphereGeometry(0.35, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  const stemGeo = new THREE.CylinderGeometry(0.06, 0.09, 0.4, 5);
  const N = 260 * 5;
  const caps = new THREE.InstancedMesh(capGeo, new THREE.MeshBasicMaterial({ color: '#ffffff' }), N);
  const stems = new THREE.InstancedMesh(stemGeo, new THREE.MeshBasicMaterial({ color: '#cfe8e0' }), N);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
  const palette = ['#56f0d0', '#79b8ff', '#c08bff'];
  let k = 0;
  for (let i = 0; i < 260; i++) {
    let x, z, tries = 0;
    do { x = -460 + rng() * 920; z = WORLD.forest.zMin + rng() * (WORLD.forest.zMax - WORLD.forest.zMin); tries++; }
    while (!isForest(x, z) && tries < 20);
    const col = palette[Math.floor(rng() * palette.length)];
    for (let j = 0; j < 5; j++) {
      const px = x + (rng() - 0.5) * 3, pz = z + (rng() - 0.5) * 3;
      const sc = 0.6 + rng() * 1.4;
      const y = heightAt(px, pz);
      s.set(sc, sc, sc); q.identity();
      p.set(px, y + 0.4 * sc, pz); m4.compose(p, q, s); caps.setMatrixAt(k, m4);
      p.set(px, y + 0.2 * sc, pz); m4.compose(p, q, s); stems.setMatrixAt(k, m4);
      c.set(col); caps.setColorAt(k, c);
      k++;
    }
    halos.add(new THREE.Vector3(x, heightAt(x, z) + 0.8, z), new THREE.Color(col).multiplyScalar(0.6), 7, 0);
  }
  caps.count = stems.count = k;
  scene.add(caps, stems);
}

// --- Lucioles ---------------------------------------------------------------
export function createFireflies(scene) {
  const rng = mulberry32(99);
  const N = 900;
  const pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let x, z;
    if (i < 250) { // autour du village
      const a = rng() * Math.PI * 2, r = 20 + rng() * 70;
      x = WORLD.village.x + Math.cos(a) * r; z = WORLD.village.z + Math.sin(a) * r;
    } else { x = -450 + rng() * 900; z = -440 + rng() * 640; }
    pos.set([x, heightAt(x, z) + 1 + rng() * 5, z], i * 3); seed[i] = rng() * 100;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: lightUniforms.uTime },
    vertexShader: /* glsl */ `
      attribute float aSeed; uniform float uTime; varying float vA;
      void main() {
        vec3 p = position;
        p.x += sin( uTime * 0.3 + aSeed ) * 3.0; p.z += cos( uTime * 0.23 + aSeed * 1.7 ) * 3.0;
        p.y += sin( uTime * 0.5 + aSeed * 3.1 ) * 0.8;
        vec4 mv = modelViewMatrix * vec4( p, 1.0 );
        vA = pow( 0.5 + 0.5 * sin( uTime * 2.0 + aSeed * 5.0 ), 3.0 ) * clamp( 1.0 - ( -mv.z ) / 120.0, 0.0, 1.0 );
        gl_PointSize = 60.0 / max( -mv.z, 1.0 ) + 1.5;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main() {
        float d = length( gl_PointCoord - 0.5 ) * 2.0;
        float a = exp( -d * d * 5.0 ) * vA;
        gl_FragColor = vec4( vec3( 0.85, 1.0, 0.45 ) * a, a );
      }`,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false;
  scene.add(pts);
}

// --- Projecteur de la colline (balaye la forêt) ------------------------------
export function createSearchlight(scene, halos) {
  const g = new THREE.Group();
  const x = WORLD.cannon.x + 16, z = WORLD.cannon.z - 6;
  g.position.set(x, plateauHeight(), z);
  scene.add(g);
  const steel = new THREE.MeshStandardMaterial({ color: '#3c4440', metalness: 0.6, roughness: 0.5, flatShading: true });
  const legGeo = new THREE.CylinderGeometry(0.08, 0.08, 3.4, 5);
  for (let i = 0; i < 3; i++) {
    const leg = new THREE.Mesh(legGeo, steel); const a = (i / 3) * Math.PI * 2;
    leg.position.set(Math.cos(a) * 0.7, 1.6, Math.sin(a) * 0.7); leg.rotation.set(Math.sin(a) * 0.22, 0, -Math.cos(a) * 0.22); g.add(leg);
  }
  const yawG = new THREE.Group(); yawG.position.y = 3.3; g.add(yawG);
  const fork = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.2), steel); yawG.add(fork);
  const head = new THREE.Group(); head.position.y = 0.6; yawG.add(head);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.5, 1.0, 16), steel); drum.rotation.x = Math.PI / 2; head.add(drum);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.55, 20), new THREE.MeshBasicMaterial({ color: '#fffbe6' }));
  lens.position.z = -0.51; lens.rotation.y = Math.PI; head.add(lens);
  const beam = makeBeam({ length: 260, radius: 30, color: '#dfe9ff', opacity: 0.03 });
  beam.rotation.y = Math.PI; beam.position.z = -0.5; head.add(beam);
  const spot = new THREE.SpotLight('#dfe9ff', 9000, 420, 0.12, 0.5, 1.2);
  spot.position.set(0, 0, -0.6); head.add(spot);
  const tgt = new THREE.Object3D(); tgt.position.set(0, 0, -50); head.add(tgt); spot.target = tgt;
  halos.add(new THREE.Vector3(x, plateauHeight() + 3.9, z - 0.6), '#eef3ff', 5, 0);
  const lensMat = lens.material;
  return {
    pos: g.position.clone(),
    // poste du pilote : derrière le projecteur, côté sud
    operator: new THREE.Vector3(x, plateauHeight(), z + 1.6),
    head,
    eye(out = new THREE.Vector3()) { return head.localToWorld(out.set(0, 0.8, 1.3)); },
    // ctl : { yaw, pitch, on } quand un joueur le pilote, sinon balayage automatique
    update(t, ctl) {
      if (ctl) { yawG.rotation.y = ctl.yaw; head.rotation.x = ctl.pitch; }
      else { yawG.rotation.y = Math.sin(t * 0.12) * 0.9; head.rotation.x = -0.16 + Math.sin(t * 0.21) * 0.05; }
      const on = !ctl || ctl.on;
      spot.visible = on; beam.visible = on; lensMat.color.set(on ? '#fffbe6' : '#333');
    },
    // point éclairé au sol (pour attirer les volants)
    target(out = new THREE.Vector3()) { return head.localToWorld(out.set(0, 0, -180)); },
  };
}
