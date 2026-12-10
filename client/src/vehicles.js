import * as THREE from 'three';
import { getGroundHeight, WORLD_HALF } from './world.js';

const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();

/**
 * Une pièce mobile d'un engin (un "os" du modèle 3D : lame, flèche, chariot, crochet, rouleau…).
 * On la fait tourner / glisser selon les axes du modèle :
 *   X = côté, Y = haut, Z = avant de l'engin.
 */
class Joint {
  constructor(model, name) {
    this.bone = model.getObjectByName(name);
    if (!this.bone) throw new Error(`Pièce "${name}" introuvable dans le modèle`);
    model.updateMatrixWorld(true);
    const rootInv = model.matrixWorld.clone().invert();
    this.pos0 = this.bone.position.clone();
    this.quat0 = this.bone.quaternion.clone();
    const qb = new THREE.Quaternion();
    _m.multiplyMatrices(rootInv, this.bone.matrixWorld).decompose(_v, qb, _s);
    this.invBone = qb.invert();
    const qp = new THREE.Quaternion();
    _m.multiplyMatrices(rootInv, this.bone.parent.matrixWorld).decompose(_v, qp, _s);
    this.invParent = qp.invert();
    this.parentScale = _s.x;
  }
  // Rotation (radians) autour d'un axe du modèle
  rotate(axis, angle) {
    _v.copy(axis).applyQuaternion(this.invBone);
    this.bone.quaternion.copy(this.quat0).multiply(_q.setFromAxisAngle(_v, angle));
  }
  // Déplacement (en unités du modèle) le long d'un axe du modèle
  translate(axis, dist) {
    _v.copy(axis).applyQuaternion(this.invParent);
    this.bone.position.copy(this.pos0).addScaledVector(_v, dist / this.parentScale);
  }
}

/**
 * Les sons d'un engin. Ils sont "positionnels" : attachés à l'engin, on les entend
 * plus fort quand on est près, et à gauche/droite selon où il se trouve.
 */
class VehicleSounds {
  constructor(listener, parent, buffers) {
    this.listener = listener;
    this.parent = parent;
    this.buffers = buffers;
    this.loops = [];
    this.shots = {};
  }

  loop(name, { volume = 1, ref = 6, at = null, rate = 1 } = {}) {
    const audio = new THREE.PositionalAudio(this.listener);
    const buffer = this.buffers[name];
    if (buffer) audio.setBuffer(buffer);
    audio.setLoop(true);
    audio.setRefDistance(ref);
    audio.setRolloffFactor(1.4);
    audio.gain.gain.value = 0;
    if (at) audio.position.copy(at);
    this.parent.add(audio);
    const snd = {
      audio,
      volume,
      rate,
      level: 0,
      // level : 0 = silencieux, 1 = volume normal. pitch : vitesse de lecture.
      set(level, pitch = 1) {
        if (!buffer) return;
        if (level > 0.001 && !audio.isPlaying) audio.play();
        if (audio.isPlaying) {
          const ctx = audio.context;
          audio.gain.gain.setTargetAtTime(level * this.volume, ctx.currentTime, 0.08);
          if (audio.source) audio.source.playbackRate.setTargetAtTime(pitch * this.rate, ctx.currentTime, 0.1);
        }
        this.level = level;
      },
      stop() {
        if (audio.isPlaying) audio.stop();
        this.level = 0;
      },
    };
    this.loops.push(snd);
    return snd;
  }

  shot(name, { volume = 1, ref = 6 } = {}) {
    const buffer = this.buffers[name];
    if (!buffer) return;
    let audio = this.shots[name];
    if (!audio) {
      audio = this.shots[name] = new THREE.PositionalAudio(this.listener);
      audio.setBuffer(buffer);
      audio.setRefDistance(ref);
      this.parent.add(audio);
    }
    audio.setVolume(volume);
    if (audio.isPlaying) audio.stop();
    audio.play();
  }

  stopAll() {
    for (const l of this.loops) l.stop();
  }
}

/** Ce qui est commun à tous les engins. */
class Vehicle {
  constructor({ label, gltf, position, heading = 0, scale = 1, listener, sounds }) {
    this.label = label;
    this.root = new THREE.Group();
    this.root.rotation.order = 'YXZ';
    this.model = gltf.scene;
    this.root.add(this.model);
    this.model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = o.receiveShadow = true;
        // les pièces animées sortent de leur boîte d'origine : on ne les "oublie" pas à l'écran
        if (o.isSkinnedMesh) o.frustumCulled = false;
      }
    });

    // Taille de l'engin (avant mise à l'échelle)
    const box = new THREE.Box3().setFromObject(this.model);
    this.scale = scale;
    this.model.scale.setScalar(scale);
    this.min = box.min.clone().multiplyScalar(scale);
    this.max = box.max.clone().multiplyScalar(scale);
    this.height = this.max.y - this.min.y;

    this.heading = heading;
    this.root.position.set(position.x, getGroundHeight(position.x, position.z), position.z);
    this.root.rotation.y = heading;

    this.collider = new THREE.Box3();
    this.occupied = false;
    this.engineOn = false;
    this.sfx = new VehicleSounds(listener, this.root, sounds);
    this.camera = { distance: 10, height: 0.6, pitch: 0.3 };
  }

  // Coins de l'empreinte au sol (dans le repère de l'engin)
  footprint() {
    return [this.min.x, this.max.x, this.min.z, this.max.z];
  }

  // Distance entre un point du monde (le joueur) et l'engin
  distanceTo(p) {
    _v.copy(p);
    this.root.worldToLocal(_v);
    const [x0, x1, z0, z1] = this.footprint();
    const dx = Math.max(x0 - _v.x, 0, _v.x - x1);
    const dz = Math.max(z0 - _v.z, 0, _v.z - z1);
    return Math.hypot(dx, dz);
  }

  // Où le joueur ressort quand il descend (à gauche de l'engin)
  exitPoint() {
    const [, x1, z0, z1] = this.footprint();
    return this.root.localToWorld(new THREE.Vector3(x1 + 1.2, 0, (z0 + z1) / 2));
  }

  // Point que regarde la caméra quand on conduit
  cameraTarget(out) {
    return out.copy(this.root.position).setY(this.root.position.y + this.height * this.camera.height);
  }

  enter() {
    this.occupied = true;
    this.sfx.shot('door', { volume: 0.6 });
    if (!this.engineOn) {
      this.engineOn = true;
      this.sfx.shot('engine_start', { volume: 1.2, ref: 8 });
    }
  }

  exit() {
    this.occupied = false;
    this.sfx.shot('door', { volume: 0.6 });
    // le moteur reste allumé au ralenti : marche autour pour entendre le son "dans l'espace"
  }

  stopEngine() {
    if (!this.engineOn) return;
    this.engineOn = false;
    this.sfx.stopAll();
    this.sfx.shot('engine_stop', { volume: 1, ref: 8 });
  }

  // Boîte de collision de l'engin (pour que le joueur ne lui rentre pas dedans)
  updateCollider() {
    const [x0, x1, z0, z1] = this.footprint();
    this.collider.makeEmpty();
    this.root.updateMatrixWorld();
    for (const [x, z] of [
      [x0, z0],
      [x1, z0],
      [x0, z1],
      [x1, z1],
    ]) {
      this.collider.expandByPoint(this.root.localToWorld(_v.set(x, 0, z)));
    }
    this.collider.min.y = this.root.position.y - 0.5;
    this.collider.max.y = this.root.position.y + this.height;
  }

  update() {}
}

/** Engin qui roule (bulldozer, rouleau compresseur). */
class Drivable extends Vehicle {
  constructor(opts) {
    super(opts);
    this.speed = 0;
    this.throttle = 0;
    this.steer = 0;
    this.drive = {
      maxSpeed: 5, // m/s en avant
      maxReverse: 3, // m/s en marche arrière
      accel: 2.5,
      brake: 6,
      turnRate: 0.7, // radians/s
      pivotTurn: false, // true = peut tourner sur place (chenilles)
      ...opts.drive,
    };
  }

  readDriveInput(keys) {
    if (!this.occupied) {
      this.throttle = this.steer = 0;
      return;
    }
    this.throttle = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    this.steer = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
  }

  // Est-ce que l'engin toucherait un obstacle à cette position / orientation ?
  hits(pos, heading, colliders) {
    const [x0, x1, z0, z1] = this.footprint();
    const gy = getGroundHeight(pos.x, pos.z);
    const sin = Math.sin(heading);
    const cos = Math.cos(heading);
    const pts = [];
    for (const fx of [0, 0.5, 1]) {
      for (const fz of [0, 0.25, 0.5, 0.75, 1]) {
        if (fx === 0.5 && fz > 0 && fz < 1) continue; // seulement le contour
        const lx = THREE.MathUtils.lerp(x0, x1, fx) * 0.95;
        const lz = THREE.MathUtils.lerp(z0, z1, fz) * 0.95;
        pts.push([pos.x + lx * cos + lz * sin, pos.z - lx * sin + lz * cos]);
      }
    }
    for (const c of colliders) {
      if (c === this.collider || c.isEmpty()) continue;
      if (c.max.y < gy + 0.6 || c.min.y > gy + this.height) continue; // trop bas ou trop haut
      for (const [px, pz] of pts) {
        if (px >= c.min.x && px <= c.max.x && pz >= c.min.z && pz <= c.max.z) return true;
      }
    }
    return false;
  }

  physics(dt, colliders) {
    const d = this.drive;
    const t = this.throttle;
    if (t !== 0) {
      const braking = Math.sign(t) !== Math.sign(this.speed) && Math.abs(this.speed) > 0.1;
      this.speed += t * (braking ? d.brake : d.accel) * dt;
    } else {
      // roue libre : on ralentit doucement
      const dec = d.brake * 0.5 * dt;
      this.speed = Math.abs(this.speed) <= dec ? 0 : this.speed - Math.sign(this.speed) * dec;
    }
    this.speed = THREE.MathUtils.clamp(this.speed, -d.maxReverse, d.maxSpeed);

    let turn;
    if (d.pivotTurn) {
      turn = this.steer * d.turnRate * (this.speed < -0.1 ? -1 : 1);
    } else {
      turn = this.steer * d.turnRate * THREE.MathUtils.clamp(this.speed / (d.maxSpeed * 0.4), -1, 1);
    }
    const heading = this.heading + turn * dt;
    const p = this.root.position;
    const next = _v2.set(p.x + Math.sin(heading) * this.speed * dt, 0, p.z + Math.cos(heading) * this.speed * dt);
    next.x = THREE.MathUtils.clamp(next.x, -WORLD_HALF, WORLD_HALF);
    next.z = THREE.MathUtils.clamp(next.z, -WORLD_HALF, WORLD_HALF);

    // (si on est déjà coincé dans un obstacle, on laisse bouger pour pouvoir en sortir)
    if (this.hits(next, heading, colliders) && !this.hits(p, this.heading, colliders)) {
      // on cogne : petit rebond, on ne bouge pas
      if (Math.abs(this.speed) > 1) this.sfx.shot('beam_drop', { volume: 0.4 });
      this.speed *= -0.2;
    } else {
      this.heading = heading;
      p.x = next.x;
      p.z = next.z;
    }

    // Suit le relief : on mesure la hauteur du sol aux 4 côtés
    const [x0, x1, z0, z1] = this.footprint();
    const sample = (lx, lz) => {
      const s = Math.sin(this.heading);
      const c = Math.cos(this.heading);
      return getGroundHeight(p.x + lx * c + lz * s, p.z - lx * s + lz * c);
    };
    const hF = sample(0, z1);
    const hB = sample(0, z0);
    const hL = sample(x1, 0);
    const hR = sample(x0, 0);
    p.y = (hF + hB + hL + hR) / 4;
    this.root.rotation.set(-Math.atan2(hF - hB, z1 - z0), this.heading, Math.atan2(hL - hR, x1 - x0));
  }

  // Son du moteur : plus aigu et plus fort quand on accélère
  engineAudio(engine) {
    if (!this.engineOn) return;
    const load = Math.abs(this.speed) / this.drive.maxSpeed;
    engine.set(0.7 + 0.3 * Math.abs(this.throttle), 0.85 + 0.45 * load + 0.1 * Math.abs(this.throttle));
  }
}

// ======================================================================== Bulldozer
export class Bulldozer extends Drivable {
  constructor(opts) {
    super({ ...opts, label: 'le bulldozer', drive: { maxSpeed: 4, maxReverse: 2.5, accel: 2, turnRate: 0.8, pivotTurn: true } });
    this.blade = new Joint(this.model, 'Piston');
    this.bladeAngle = 0;
    this.bladeInput = 0;
    this.camera = { distance: 9, height: 0.55, pitch: 0.3 };

    this.engine = this.sfx.loop('engine_idle', { volume: 1, ref: 7, at: new THREE.Vector3(0, 2, -1.2), rate: 0.75 });
    this.tracks = this.sfx.loop('tracks_loop', { volume: 0.5, ref: 5, rate: 0.6 });
    this.hydraulic = this.sfx.loop('hydraulic_loop', { volume: 0.9, ref: 5, at: new THREE.Vector3(0, 1, 1.5) });
    this.beep = this.sfx.loop('reverse_beep', { volume: 0.5, ref: 6 });
  }

  update(dt, keys, colliders) {
    this.readDriveInput(keys);
    this.physics(dt, colliders);

    // Lame : R = monter, F = descendre
    const input = this.occupied ? (keys.has('KeyR') ? 1 : 0) - (keys.has('KeyF') ? 1 : 0) : 0;
    const before = this.bladeAngle;
    this.bladeAngle = THREE.MathUtils.clamp(this.bladeAngle + input * 0.5 * dt, -0.12, 0.45);
    const moving = Math.abs(this.bladeAngle - before) > 1e-5;
    if (this.bladeInput && !moving) this.sfx.shot('hydraulic_hiss', { volume: 0.5 });
    this.bladeInput = moving ? input : 0;
    this.blade.rotate(AXIS_X, -this.bladeAngle);

    if (this.engineOn) {
      this.engineAudio(this.engine);
      const trackLevel = Math.min(1, Math.abs(this.speed) / 2 + Math.abs(this.steer) * 0.5 * (this.occupied ? 1 : 0));
      this.tracks.set(trackLevel, 0.8 + trackLevel * 0.4);
      this.hydraulic.set(moving ? 1 : 0);
      this.beep.set(this.speed < -0.2 ? 1 : 0);
    }
    this.updateCollider();
  }
}

// ======================================================================== Rouleau compresseur
export class RoadRoller extends Drivable {
  constructor(opts) {
    super({ ...opts, label: 'le rouleau compresseur', drive: { maxSpeed: 3.5, maxReverse: 3, accel: 1.8, turnRate: 0.6 } });
    this.drumFront = new Joint(this.model, 'Wheel_front');
    this.drumRear = new Joint(this.model, 'Wheel');
    this.rear = new Joint(this.model, 'Body_2');
    this.drumAngle = 0;
    this.articulation = 0;
    this.camera = { distance: 10, height: 0.5, pitch: 0.3 };

    this.engine = this.sfx.loop('engine_idle', { volume: 0.9, ref: 7, at: new THREE.Vector3(0, 1.5, -1.5), rate: 0.95 });
    this.rumble = this.sfx.loop('tracks_loop', { volume: 0.45, ref: 5, rate: 0.45 });
    this.beep = this.sfx.loop('reverse_beep', { volume: 0.5, ref: 6 });
  }

  update(dt, keys, colliders) {
    this.readDriveInput(keys);
    this.physics(dt, colliders);

    // Les rouleaux tournent selon la vitesse (rayon ≈ 0,59 m)
    this.drumAngle += (this.speed / (0.59 * this.scale)) * dt;
    this.drumFront.rotate(AXIS_X, this.drumAngle);
    this.drumRear.rotate(AXIS_X, this.drumAngle);
    // Le châssis est articulé au milieu : l'arrière pivote quand on tourne
    this.articulation += (this.steer * 0.35 - this.articulation) * Math.min(1, dt * 3);
    this.rear.rotate(AXIS_Y, -this.articulation);

    if (this.engineOn) {
      this.engineAudio(this.engine);
      const l = Math.min(1, Math.abs(this.speed) / 2);
      this.rumble.set(l, 0.8 + l * 0.3);
      this.beep.set(this.speed < -0.2 ? 1 : 0);
    }
    this.updateCollider();
  }
}

// ======================================================================== Grue à tour
export class TowerCrane extends Vehicle {
  constructor(opts) {
    super({ ...opts, label: 'la grue' });
    this.liftables = opts.liftables || [];
    this.colliders = opts.colliders;
    this.boom = new Joint(this.model, 'Crane_boom');
    this.platform = new Joint(this.model, 'Crane_platform');
    this.trolley = new Joint(this.model, 'Crane_rolling_platform');
    this.hook = new Joint(this.model, 'Crane_hook');
    this.slew = 0; // rotation de la flèche
    this.trolleyPos = 0; // position du chariot le long de la flèche
    this.hookPos = 0; // hauteur du crochet (négatif = descendu)
    this.load = null; // objet accroché
    this.falling = [];
    this.camera = { distance: 34, height: 0.55, pitch: 0.35 };

    // Le câble d'origine ne s'allonge pas : on dessine notre propre câble
    const cable = this.model.getObjectByName('crane_cable_001');
    if (cable) cable.visible = false;
    this.cable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.035, 1, 6).translate(0, -0.5, 0),
      new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.6, metalness: 0.6 })
    );
    this.cable.castShadow = true;
    this.root.add(this.cable);

    this.engine = this.sfx.loop('engine_idle_2', { volume: 0.5, ref: 6, at: new THREE.Vector3(0, 5, 0), rate: 0.8 });
    this.slewSound = this.sfx.loop('slew_loop', { volume: 0.7, ref: 10, at: new THREE.Vector3(0, 7, 0) });
    this.trolleySound = this.sfx.loop('trolley_loop', { volume: 0.6, ref: 10 });
    this.winch = this.sfx.loop('winch_loop', { volume: 0.9, ref: 10 });
    this.trolleyAudioAnchor = this.trolleySound.audio;
    this.winchAudioAnchor = this.winch.audio;

    this._hookWorld = new THREE.Vector3();
    this._trolleyWorld = new THREE.Vector3();
  }

  // Seul le pied de la grue bloque le passage
  updateCollider() {
    const p = this.root.position;
    const r = 2.6 * this.scale;
    this.collider.min.set(p.x - r, p.y - 0.5, p.z - r);
    this.collider.max.set(p.x + r, p.y + 3.2 * this.scale, p.z + r);
  }

  footprint() {
    const r = 2.8 * this.scale;
    return [-r, r, -r, r];
  }

  cameraTarget(out) {
    // entre le haut de la grue et le crochet, pour voir les deux
    out.copy(this.root.position).setY(this.root.position.y + 8 * this.scale);
    return out.lerp(this._hookWorld, 0.6);
  }

  // Bout du crochet, dans le monde
  hookTip(out) {
    this.hook.bone.getWorldPosition(out);
    out.y -= 1.17 * this.scale;
    return out;
  }

  toggleGrab() {
    if (this.load) {
      // on lâche : l'objet tombe jusqu'au sol (ou sur ce qu'il y a dessous)
      this.load.userData.vy = 0;
      this.falling.push(this.load);
      this.load = null;
      this.sfx.shot('chain', { volume: 0.8, ref: 8 });
      return 'Charge lâchée';
    }
    const tip = this.hookTip(_v);
    let best = null;
    let bestD = 2.0;
    for (const o of this.liftables) {
      if (this.falling.includes(o)) continue;
      const box = o.userData.collider;
      const top = box ? box.max.y : o.position.y + 1;
      const dh = Math.hypot(o.position.x - tip.x, o.position.z - tip.z);
      const dv = Math.abs(tip.y - top);
      if (dv < 1.5 && dh < bestD) {
        bestD = dh;
        best = o;
      }
    }
    if (!best) return 'Descends le crochet juste au-dessus d’une palette';
    this.load = best;
    const box = best.userData.collider;
    best.userData.hang = box ? box.max.y - best.position.y : 1;
    if (box) box.makeEmpty(); // pendant qu'il est accroché, l'objet ne bloque plus le passage
    this.sfx.shot('chain', { volume: 0.9, ref: 8 });
    return 'Charge accrochée !';
  }

  update(dt, keys) {
    const k = this.occupied ? keys : new Set();
    const slewIn = (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0);
    const trolleyIn = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const hookIn = (k.has('KeyR') ? 1 : 0) - (k.has('KeyF') ? 1 : 0);

    // Rotation de la flèche (tout le haut de la grue tourne)
    const slewDelta = slewIn * 0.25 * dt;
    this.slew += slewDelta;
    this.boom.rotate(AXIS_Y, this.slew);
    this.platform.rotate(AXIS_Y, this.slew);

    // Chariot le long de la flèche (unités du modèle : de -9 à +5 autour de sa place d'origine)
    const tBefore = this.trolleyPos;
    this.trolleyPos = THREE.MathUtils.clamp(this.trolleyPos + trolleyIn * 2.2 * dt, -9, 5);
    this.trolley.translate(AXIS_Z, this.trolleyPos);

    // Crochet : R = monter, F = descendre
    const hBefore = this.hookPos;
    this.hookPos = THREE.MathUtils.clamp(this.hookPos + hookIn * 1.2 * dt, -3.05, 1.0);
    this.hook.translate(AXIS_Y, this.hookPos);

    this.root.updateMatrixWorld(true);
    this.hookTip(this._hookWorld);

    // Câble entre le chariot et le crochet
    this.trolley.bone.getWorldPosition(this._trolleyWorld);
    const top = this.root.worldToLocal(this._trolleyWorld.clone());
    top.y -= 0.35 * this.scale;
    const bottom = this.root.worldToLocal(this.hook.bone.getWorldPosition(new THREE.Vector3()));
    bottom.y += 0.6 * this.scale;
    this.cable.position.copy(top);
    this.cable.scale.set(1, Math.max(0.01, top.y - bottom.y), 1);
    this.trolleySound.audio.position.copy(top);
    this.winch.audio.position.copy(top);

    // Objet accroché : il suit le crochet et tourne avec la flèche
    if (this.load) {
      this.load.position.set(this._hookWorld.x, this._hookWorld.y - this.load.userData.hang - 0.05, this._hookWorld.z);
      this.load.rotation.y += slewDelta;
    }
    this.updateFalling(dt);

    if (this.engineOn) {
      this.engine.set(0.8, 1);
      this.slewSound.set(slewIn ? 1 : 0, 0.9);
      this.trolleySound.set(this.trolleyPos !== tBefore ? 1 : 0, 1);
      this.winch.set(this.hookPos !== hBefore ? 1 : 0, hookIn > 0 ? 1.05 : 0.9);
    }
    this.updateCollider();
  }

  updateFalling(dt) {
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const o = this.falling[i];
      const box = o.userData.collider;
      // sol sous l'objet : terrain ou dessus d'un autre obstacle
      let floor = getGroundHeight(o.position.x, o.position.z);
      for (const c of this.colliders) {
        if (c === box || c.isEmpty()) continue;
        if (o.position.x < c.min.x || o.position.x > c.max.x || o.position.z < c.min.z || o.position.z > c.max.z) continue;
        if (c.max.y <= o.position.y + 0.1 && c.max.y > floor) floor = c.max.y;
      }
      o.userData.vy -= 20 * dt;
      o.position.y += o.userData.vy * dt;
      if (o.position.y <= floor) {
        o.position.y = floor;
        o.updateMatrixWorld(true);
        if (box) box.setFromObject(o);
        this.falling.splice(i, 1);
        // bruit d'impact là où l'objet tombe
        if (!o.userData.impact) {
          o.userData.impact = new THREE.PositionalAudio(this.sfx.listener);
          if (this.sfx.buffers.beam_drop) o.userData.impact.setBuffer(this.sfx.buffers.beam_drop);
          o.userData.impact.setRefDistance(6);
          o.add(o.userData.impact);
        }
        const a = o.userData.impact;
        if (a.buffer) {
          if (a.isPlaying) a.stop();
          a.setVolume(Math.min(1, Math.abs(o.userData.vy) / 8 + 0.3));
          a.play();
        }
      }
    }
  }
}
