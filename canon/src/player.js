import * as THREE from 'three';
import { WORLD, heightAt, plateauHeight } from './world.js';

// Un personnage : il marche, monte sur le quad, s'assoit sur le canon,
// porte un obus, le fusil ou l'écouteur. En solo on passe de l'un à l'autre (Tab) ;
// en multijoueur chaque joueur en contrôlera un.

const EYE = 1.65;

export function walkHeight(x, z) {
  const C = WORLD.cannon;
  const d = Math.hypot(x - C.x, z - C.z);
  const g = heightAt(x, z);
  if (d < 7.0) return Math.max(g, plateauHeight() + 0.4); // dalle béton
  return g;
}

function personModel(color) {
  const g = new THREE.Group();
  const suit = new THREE.MeshStandardMaterial({ color, roughness: 0.8, flatShading: true });
  const skin = new THREE.MeshStandardMaterial({ color: '#d8a37f', roughness: 0.8, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: '#2b2622', roughness: 0.9, flatShading: true });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  add(new THREE.BoxGeometry(0.5, 0.62, 0.3), suit, 0, 1.15, 0);
  add(new THREE.SphereGeometry(0.17, 10, 8), skin, 0, 1.62, 0);
  add(new THREE.SphereGeometry(0.19, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), dark, 0, 1.66, 0); // bonnet
  g.userData.legs = [-1, 1].map((s) => { const l = add(new THREE.BoxGeometry(0.17, 0.8, 0.18), dark, s * 0.13, 0.42, 0); l.geometry.translate(0, -0.4, 0); l.position.y = 0.84; return l; });
  g.userData.arms = [-1, 1].map((s) => { const a = add(new THREE.BoxGeometry(0.13, 0.6, 0.13), suit, s * 0.33, 1.42, 0); a.geometry.translate(0, -0.28, 0); return a; });
  // sac à dos avec petite lampe
  add(new THREE.BoxGeometry(0.38, 0.45, 0.18), new THREE.MeshStandardMaterial({ color: '#6b5a3a', flatShading: true }), 0, 1.15, 0.24);
  return g;
}

export class Character {
  constructor(scene, { name, color, x, z, yaw = 0 }) {
    this.name = name;
    this.model = personModel(color);
    scene.add(this.model);
    this.pos = new THREE.Vector3(x, walkHeight(x, z), z);
    this.yaw = yaw; this.pitch = 0; this.vy = 0;
    this.mode = 'foot'; // 'foot' | 'quad' | 'seat'
    this.held = null; // null | 'shell' | 'sniper' | 'scope'
    this.hp = 3; this.ko = 0; this.walkT = 0; this.hurtT = 0;
    // objet tenu, visible sur le modèle (vue extérieure)
    this.heldMesh = new THREE.Group(); this.model.add(this.heldMesh); this.heldMesh.position.set(0, 1.05, -0.35);
  }

  get eye() { return new THREE.Vector3(this.pos.x, this.pos.y + EYE, this.pos.z); }

  setHeldMesh(mesh) {
    this.heldMesh.clear();
    if (mesh) this.heldMesh.add(mesh);
  }

  update(dt, input, active, colliders) {
    if (this.mode !== 'foot') return;
    let mx = 0, mz = 0;
    if (active && this.ko <= 0) {
      const f = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
      const s = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const sp = (input.boost ? 8 : 4.6) * (this.held === 'shell' ? 0.7 : 1);
      const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
      mx = (-sin * f + cos * s); mz = (-cos * f - sin * s);
      const len = Math.hypot(mx, mz) || 1;
      mx = mx / len * sp * (f || s ? 1 : 0); mz = mz / len * sp * (f || s ? 1 : 0);
      if (input.jump && this.pos.y <= walkHeight(this.pos.x, this.pos.z) + 0.05) this.vy = 5.5;
    }
    this.pos.x += mx * dt; this.pos.z += mz * dt;
    // eau : on avance moins vite (géré via colliders.slow)
    if (colliders) colliders(this.pos, 0.35);
    const gh = walkHeight(this.pos.x, this.pos.z);
    this.vy -= 16 * dt; this.pos.y += this.vy * dt;
    if (this.pos.y < gh) { this.pos.y = gh; this.vy = 0; }
    // animation de marche
    const moving = Math.hypot(mx, mz) > 0.1;
    this.walkT += moving ? dt * Math.hypot(mx, mz) * 1.6 : 0;
    this.placeModel(moving);
  }

  placeModel(moving = false) {
    this.model.position.copy(this.pos);
    this.model.rotation.set(0, this.yaw, 0);
    const [l, r] = this.model.userData.legs;
    const sw = moving ? Math.sin(this.walkT) * 0.6 : 0;
    l.rotation.x = sw; r.rotation.x = -sw;
    const [al, ar] = this.model.userData.arms;
    const carrying = this.held === 'shell' || this.held === 'sniper' || this.held === 'scope';
    al.rotation.x = carrying ? -1.2 : -sw * 0.8; ar.rotation.x = carrying ? -1.2 : sw * 0.8;
  }

  // assis (sur le quad ou le canon) : le modèle suit un point d'ancrage
  sitAt(worldPos, worldYaw) {
    this.model.position.copy(worldPos).add(new THREE.Vector3(0, -0.95, 0));
    this.model.rotation.set(0, worldYaw, 0);
    const [l, r] = this.model.userData.legs;
    l.rotation.x = r.rotation.x = -1.4;
    const [al, ar] = this.model.userData.arms;
    al.rotation.x = ar.rotation.x = -1.0;
  }
}
