import * as THREE from 'three';

// Petit moteur de particules (fumée, flammes, étincelles, poussière).
// Un seul objet Points par mode de mélange : très peu coûteux.
export class Particles {
  constructor(scene, { max = 4000, additive = false } = {}) {
    this.max = max;
    this.count = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.baseAlpha = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = geo;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 800 } },
      vertexShader: /* glsl */ `
        attribute vec4 aColor; attribute float aSize;
        uniform float uScale;
        varying vec4 vColor;
        void main() {
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4( position, 1.0 );
          gl_PointSize = aSize * uScale / max( -mv.z, 0.1 );
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vColor;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length( c );
          if ( d > 0.5 ) discard;
          float a = smoothstep( 0.5, 0.1, d );
          gl_FragColor = vec4( vColor.rgb, vColor.a * a );
        }`,
    });
    this.material = mat;
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 5 : 4;
    scene.add(this.points);
  }

  // o : { pos, vel, life, size, grow, color, alpha, drag, gravity }
  emit(o) {
    if (this.count >= this.max) return;
    const i = this.count++;
    this.pos[i * 3] = o.pos.x; this.pos[i * 3 + 1] = o.pos.y; this.pos[i * 3 + 2] = o.pos.z;
    this.vel[i * 3] = o.vel?.x ?? 0; this.vel[i * 3 + 1] = o.vel?.y ?? 0; this.vel[i * 3 + 2] = o.vel?.z ?? 0;
    const c = o.color;
    this.col[i * 4] = c.r; this.col[i * 4 + 1] = c.g; this.col[i * 4 + 2] = c.b;
    this.baseAlpha[i] = o.alpha ?? 1;
    this.col[i * 4 + 3] = this.baseAlpha[i];
    this.size[i] = o.size ?? 1;
    this.grow[i] = o.grow ?? 0;
    this.life[i] = this.maxLife[i] = o.life ?? 1;
    this.drag[i] = o.drag ?? 0.5;
    this.grav[i] = o.gravity ?? 0;
  }

  update(dt) {
    let i = 0;
    while (i < this.count) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.kill(i); continue; }
      const k = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= k; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k - this.grav[i] * dt; this.vel[i * 3 + 2] *= k;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.size[i] += this.grow[i] * dt;
      const t = this.life[i] / this.maxLife[i];
      this.col[i * 4 + 3] = this.baseAlpha[i] * Math.min(1, t * 2.2) * Math.min(1, (1 - t) * 12 + 0.2);
      i++;
    }
    this.geo.setDrawRange(0, this.count);
    for (const n of ['position', 'aColor', 'aSize']) this.geo.attributes[n].needsUpdate = true;
  }

  kill(i) {
    const j = --this.count;
    if (i === j) return;
    for (let a = 0; a < 3; a++) { this.pos[i * 3 + a] = this.pos[j * 3 + a]; this.vel[i * 3 + a] = this.vel[j * 3 + a]; }
    for (let a = 0; a < 4; a++) this.col[i * 4 + a] = this.col[j * 4 + a];
    this.size[i] = this.size[j]; this.life[i] = this.life[j]; this.maxLife[i] = this.maxLife[j];
    this.grow[i] = this.grow[j]; this.drag[i] = this.drag[j]; this.grav[i] = this.grav[j];
    this.baseAlpha[i] = this.baseAlpha[j];
  }

  setScale(h) { this.material.uniforms.uScale.value = h * 0.9; }
}

// Raccourcis pour les effets courants
const _v = new THREE.Vector3();
export function rand(a, b) { return a + Math.random() * (b - a); }

export function spawnSmoke(ps, pos, n, { spread = 1, up = 2, size = 3, life = 4, color = '#8c8fa0', alpha = 0.5, dir = null, speed = 0 } = {}) {
  const c = new THREE.Color(color);
  for (let i = 0; i < n; i++) {
    _v.set(rand(-1, 1), rand(-0.3, 1), rand(-1, 1)).multiplyScalar(spread);
    const vel = new THREE.Vector3(rand(-1, 1) * spread, up * rand(0.5, 1.2), rand(-1, 1) * spread);
    if (dir) vel.addScaledVector(dir, speed * rand(0.4, 1));
    const shade = rand(0.75, 1.1);
    ps.emit({
      pos: _v.add(pos), vel, life: life * rand(0.7, 1.3), size: size * rand(0.7, 1.3), grow: size * 0.6,
      color: c.clone().multiplyScalar(shade), alpha, drag: 1.2,
    });
  }
}

export function spawnFire(ps, pos, n, { spread = 2, speed = 8, size = 2, life = 0.6, gravity = 0 } = {}) {
  const c1 = new THREE.Color('#ffd27a'), c2 = new THREE.Color('#ff6a1f');
  for (let i = 0; i < n; i++) {
    const vel = new THREE.Vector3(rand(-1, 1), rand(-0.2, 1), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.3, 1));
    ps.emit({
      pos: new THREE.Vector3(pos.x + rand(-1, 1) * spread * 0.3, pos.y + rand(0, 1) * spread * 0.3, pos.z + rand(-1, 1) * spread * 0.3),
      vel, life: life * rand(0.6, 1.4), size: size * rand(0.6, 1.4), grow: -size * 0.5,
      color: c1.clone().lerp(c2, Math.random()), alpha: 1, drag: 2.5, gravity,
    });
  }
}

export function spawnSparks(ps, pos, n, { speed = 25, life = 1.2, color = '#ffcf6b', size = 0.35 } = {}) {
  const c = new THREE.Color(color);
  for (let i = 0; i < n; i++) {
    const vel = new THREE.Vector3(rand(-1, 1), rand(0.2, 1.4), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.3, 1));
    ps.emit({ pos: pos.clone(), vel, life: life * rand(0.5, 1.2), size, color: c, alpha: 1, drag: 0.6, gravity: 14 });
  }
}
