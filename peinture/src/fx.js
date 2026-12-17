// Effets : gouttelettes (particules) et projectiles d'encre.
import * as THREE from 'three';

const MAXP = 1500;
export class Particles {
  constructor(scene) {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.15, metalness: 0, emissive: 0xffffff, emissiveIntensity: 0.0 });
    mat.onBeforeCompile = (sh) => {
      // l'encre en l'air brille un peu de sa propre couleur
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.35;');
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, MAXP);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color());
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.p = [];
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.s = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 0, 1);
    this.dir = new THREE.Vector3();
  }
  emit(pos, color, n, { speed = 5, up = 3, size = 0.08, life = 0.6, normal = null, spread = 1, gravity = 18, stretch = true } = {}) {
    for (let i = 0; i < n; i++) {
      if (this.p.length >= MAXP) this.p.shift();
      const v = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(speed * (0.3 + Math.random() * 0.7) * spread);
      if (normal) { if (v.dot(normal) < 0) v.addScaledVector(normal, -2 * v.dot(normal)); v.addScaledVector(normal, speed * 0.5); }
      v.y += up * (0.5 + Math.random() * 0.5);
      this.p.push({ pos: pos.clone(), vel: v, life: life * (0.6 + Math.random() * 0.6), max: life, size: size * (0.5 + Math.random()), color: color.clone ? color.clone() : new THREE.Color(color), gravity, stretch });
    }
  }
  update(dt) {
    let n = 0;
    const alive = [];
    for (const p of this.p) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vel.y -= p.gravity * dt;
      p.vel.multiplyScalar(1 - dt * 0.8);
      p.pos.addScaledVector(p.vel, dt);
      if (p.pos.y < 0.02) { p.pos.y = 0.02; p.vel.set(0, 0, 0); }
      alive.push(p);
      const k = Math.min(1, p.life / p.max * 2.5);
      const sp = p.vel.length();
      const st = p.stretch ? 1 + Math.min(3, sp * 0.08) : 1;
      this.dir.copy(p.vel).normalize();
      if (sp > 0.01) this.q.setFromUnitVectors(this.up, this.dir); else this.q.identity();
      this.s.set(p.size * k, p.size * k, p.size * k * st);
      this.m.compose(p.pos, this.q, this.s);
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.setColorAt(n, p.color);
      n++;
    }
    this.p = alive;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

// Visuel des projectiles (gouttes étirées dans le sens du vol)
export class ProjectileView {
  constructor(scene, max = 400) {
    const geo = new THREE.SphereGeometry(1, 12, 8);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.1 });
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.55;');
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.setColorAt(0, new THREE.Color());
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.count = 0;
    this.max = max;
    scene.add(this.mesh);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.s = new THREE.Vector3(); this.z = new THREE.Vector3(0, 0, 1); this.d = new THREE.Vector3();
  }
  draw(list) {
    let n = 0;
    for (const p of list) {
      if (n >= this.max) break;
      const sp = p.vel.length();
      this.d.copy(p.vel).normalize();
      this.q.setFromUnitVectors(this.z, this.d);
      const r = p.size;
      this.s.set(r, r, r * (1 + Math.min(2.2, sp * 0.06)));
      this.m.compose(p.pos, this.q, this.s);
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.setColorAt(n, p.color);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
