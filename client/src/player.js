import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { getGroundHeight, WORLD_HALF } from './world.js';

// Réglages du joueur (tu peux les modifier pour tester !)
const SETTINGS = {
  walkSpeed: 6, // m/s
  runSpeed: 10, // m/s avec Maj
  jumpSpeed: 7, // vitesse verticale au moment du saut
  gravity: 20, // m/s²
  eyeHeight: 1.7, // hauteur des yeux
  height: 1.8, // taille du joueur
  radius: 0.4, // "épaisseur" du joueur pour les collisions
  stepHeight: 0.35, // petite marche qu'on monte sans sauter
  acceleration: 12, // réactivité des déplacements
};

export class Player {
  constructor(camera, domElement, colliders) {
    this.camera = camera;
    this.colliders = colliders;
    this.controls = new PointerLockControls(camera, domElement);

    // position = les pieds du joueur
    this.position = new THREE.Vector3(0, getGroundHeight(0, 0), 5);
    this.velocity = new THREE.Vector3();
    this.onGround = false;

    // On utilise event.code (position physique de la touche) :
    // marche donc en AZERTY (Z Q S D) comme en QWERTY (W A S D).
    this.keys = new Set();
    addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.code === 'Space') e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());

    this._box = new THREE.Box3();
    this._forward = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._wish = new THREE.Vector3();
  }

  get locked() {
    return this.controls.isLocked;
  }

  // Boîte de collision du joueur à une position donnée
  _boxAt(p) {
    const r = SETTINGS.radius;
    this._box.min.set(p.x - r, p.y, p.z - r);
    this._box.max.set(p.x + r, p.y + SETTINGS.height, p.z + r);
    return this._box;
  }

  // Est-ce que le joueur touche un obstacle ? (on ignore ce qui est sous ses pieds
  // de moins de "stepHeight", pour pouvoir monter les petites marches)
  _collides(p) {
    const box = this._boxAt(p);
    for (const c of this.colliders) {
      if (c.max.y <= p.y + SETTINGS.stepHeight) continue;
      if (box.intersectsBox(c)) return true;
    }
    return false;
  }

  // Hauteur du "sol" sous le joueur : terrain ou dessus d'un obstacle
  _floorAt(p) {
    let floor = getGroundHeight(p.x, p.z);
    const r = SETTINGS.radius * 0.9;
    for (const c of this.colliders) {
      if (p.x + r < c.min.x || p.x - r > c.max.x || p.z + r < c.min.z || p.z - r > c.max.z) continue;
      if (c.max.y <= p.y + SETTINGS.stepHeight + 0.01 && c.max.y > floor) floor = c.max.y;
    }
    return floor;
  }

  update(dt) {
    const k = this.keys;
    const input = new THREE.Vector2(
      (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0),
      (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0)
    );
    if (!this.locked) input.set(0, 0);
    if (input.lengthSq() > 1) input.normalize();

    // Direction de la caméra, à plat (sans regarder en haut/en bas)
    this.camera.getWorldDirection(this._forward);
    this._forward.y = 0;
    this._forward.normalize();
    this._right.crossVectors(this._forward, this.camera.up).normalize();

    const speed = k.has('ShiftLeft') || k.has('ShiftRight') ? SETTINGS.runSpeed : SETTINGS.walkSpeed;
    this._wish
      .copy(this._forward)
      .multiplyScalar(input.y)
      .addScaledVector(this._right, input.x)
      .multiplyScalar(speed);

    // Accélération douce (moins de contrôle en l'air)
    const accel = SETTINGS.acceleration * (this.onGround ? 1 : 0.3);
    const t = 1 - Math.exp(-accel * dt);
    this.velocity.x += (this._wish.x - this.velocity.x) * t;
    this.velocity.z += (this._wish.z - this.velocity.z) * t;

    // Saut
    if (this.locked && this.onGround && k.has('Space')) {
      this.velocity.y = SETTINGS.jumpSpeed;
      this.onGround = false;
    }
    this.velocity.y -= SETTINGS.gravity * dt;

    // Déplacement horizontal, axe par axe, pour "glisser" le long des murs
    const p = this.position;
    const next = p.clone();
    next.x = THREE.MathUtils.clamp(p.x + this.velocity.x * dt, -WORLD_HALF, WORLD_HALF);
    if (this._collides(next)) {
      next.x = p.x;
      this.velocity.x = 0;
    }
    next.z = THREE.MathUtils.clamp(p.z + this.velocity.z * dt, -WORLD_HALF, WORLD_HALF);
    if (this._collides(next)) {
      next.z = p.z;
      this.velocity.z = 0;
    }

    // Déplacement vertical
    const floor = this._floorAt(next);
    next.y += this.velocity.y * dt;
    if (this.velocity.y > 0 && this._collides(next)) {
      // on se cogne la tête
      next.y = p.y;
      this.velocity.y = 0;
    }
    if (next.y <= floor) {
      next.y = floor;
      this.velocity.y = 0;
      this.onGround = true;
    } else if (next.y - floor > 0.05) {
      this.onGround = false;
    }
    // Petite tolérance : on colle au sol en descendant une pente
    if (this.onGround && next.y - floor < 0.3 && this.velocity.y <= 0) next.y = floor;

    p.copy(next);
    this.camera.position.set(p.x, p.y + SETTINGS.eyeHeight, p.z);
  }
}
