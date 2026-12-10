import * as THREE from 'three';
import { getGroundHeight, WORLD_HALF } from './world.js';
import { makeSpot, glowMaterial, Smoke } from './effects.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);
const DOWN = new THREE.Vector3(0, -1, 0);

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
  // Deux rotations à la suite (ex. roue qui braque ET qui tourne)
  rotate2(axis1, angle1, axis2, angle2) {
    _v.copy(axis1).applyQuaternion(this.invBone);
    this.bone.quaternion.copy(this.quat0).multiply(_q.setFromAxisAngle(_v, angle1));
    _v.copy(axis2).applyQuaternion(this.invBone);
    this.bone.quaternion.multiply(_q.setFromAxisAngle(_v, angle2));
  }
  // Déplacement libre (vecteur en unités et axes du modèle)
  offset(vec) {
    _v.copy(vec).applyQuaternion(this.invParent);
    this.bone.position.copy(this.pos0).addScaledVector(_v, 1 / this.parentScale);
  }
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

// Un étage de tour de grue (treillis jaune), en unités du modèle de la grue
const LEVEL_H = 2.5;
let towerSegGeo = null;
function towerSegment() {
  if (!towerSegGeo) {
    const parts = [];
    const hx = 0.72;
    const hz = 0.67;
    for (const [x, z] of [[hx, hz], [-hx, hz], [hx, -hz], [-hx, -hz]]) {
      parts.push(new THREE.BoxGeometry(0.14, LEVEL_H, 0.14).translate(x, LEVEL_H / 2, z));
    }
    // croisillons sur les 4 faces
    const diag = Math.hypot(LEVEL_H, 2 * hx);
    const ang = Math.atan2(2 * hx, LEVEL_H);
    for (const s of [1, -1]) {
      for (const z of [hz, -hz]) parts.push(new THREE.BoxGeometry(0.07, diag, 0.07).rotateZ(s * ang).translate(0, LEVEL_H / 2, z));
      for (const x of [hx, -hx]) parts.push(new THREE.BoxGeometry(0.07, Math.hypot(LEVEL_H, 2 * hz), 0.07).rotateX(s * Math.atan2(2 * hz, LEVEL_H)).translate(x, LEVEL_H / 2, 0));
    }
    towerSegGeo = mergeGeometries(parts);
  }
  const m = new THREE.Mesh(towerSegGeo, new THREE.MeshStandardMaterial({ color: 0xd99a1c, roughness: 0.6, metalness: 0.3 }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** Ce qui est commun à tous les engins. */
class Vehicle {
  constructor({ label, gltf, position, heading = 0, scale = 1, listener, sounds, scene }) {
    this.scene = scene;
    this.beacons = [];
    this.time = Math.random() * 10;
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

    // plusieurs petites boîtes de collision le long de l'engin (une seule grosse boîte serait
    // beaucoup trop large quand l'engin est en biais)
    this.bodyBoxes = [new THREE.Box3(), new THREE.Box3(), new THREE.Box3()];
    this.headlights = [];
    this.lightsOn = true;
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
    this.stopEngine(); // on coupe le moteur en descendant
  }

  toggleLights() {
    this.lightsOn = !this.lightsOn;
    this.sfx.shot('door', { volume: 0.2 });
    return this.lightsOn ? 'Phares allumés' : 'Phares éteints';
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
    this.root.updateMatrixWorld();
    const n = this.bodyBoxes.length;
    this.bodyBoxes.forEach((box, i) => {
      box.makeEmpty();
      const za = THREE.MathUtils.lerp(z0, z1, i / n);
      const zb = THREE.MathUtils.lerp(z0, z1, (i + 1) / n);
      for (const [x, z] of [
        [x0, za],
        [x1, za],
        [x0, zb],
        [x1, zb],
      ]) {
        box.expandByPoint(this.root.localToWorld(_v.set(x * 0.92, 0, z)));
      }
      // en biais, une boîte "carrée" dépasse : on la resserre un peu
      const a = Math.abs(Math.sin(2 * this.heading));
      const shrink = a * Math.min(x1 - x0, (z1 - z0) / n) * 0.18;
      box.expandByVector(_v.set(-shrink, 0, -shrink));
      box.min.y = this.root.position.y - 0.5;
      box.max.y = this.root.position.y + this.height;
    });
  }

  // ---- Lumières de l'engin ----

  // Phares : vraie lumière + cône visible dans la brume (positions en mètres, repère de l'engin)
  addHeadlight(pos, target, { shadow = false, intensity = 70, withLight = true } = {}) {
    const spot = makeSpot(this.root, { pos, target, color: 0xfff1d6, intensity, distance: 35, angle: 0.5, shadow, cone: 0.06, coneLength: 12, withLight });
    spot.bulb.visible = false; // le modèle a déjà ses propres phares : on ne rajoute rien par-dessus
    this.headlights.push({ ...spot, base: withLight ? intensity : 0 });
    return spot;
  }

  // Petits feux rouges arrière
  addTaillights(points) {
    const mat = glowMaterial(0xff1a12, 2);
    this.tailMat = mat;
    const geo = new THREE.BoxGeometry(0.18, 0.1, 0.04);
    for (const p of points) {
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(p);
      this.root.add(m);
    }
  }

  // Gyrophare orange sur le toit : tourne et clignote quand le moteur tourne
  addBeacon(pos) {
    const g = new THREE.Group();
    g.position.copy(pos);
    const mat = glowMaterial(0xff7a00, 0.4); // (pas de forme ajoutée : seulement la lumière qui tourne)
    const light = new THREE.PointLight(0xff7a00, 0, 14, 1.6);
    light.position.set(0.3, 0, 0);
    const spin = new THREE.Group();
    spin.add(light);
    g.add(spin);
    this.root.add(g);
    this.beacons.push({ mat, light, spin });
  }

  // Petites vibrations, gyrophares, fumée : ce qui donne vie à l'engin
  animateCommon(dt, load = 0) {
    this.time += dt;
    const t = this.time;
    // phares : allumés quand le moteur tourne (L pour les éteindre / rallumer)
    const lit = this.engineOn && this.lightsOn;
    if (lit !== this.lit) {
      this.lit = lit;
      for (const h of this.headlights) {
        h.light.intensity = lit ? h.base : 0;
        h.holder.visible = lit;
      }
      if (!this.emissiveMats) {
        this.emissiveMats = [];
        this.model.traverse((o) => {
          if (!o.isMesh) return;
          for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m.name === 'Emissive' && !this.emissiveMats.includes(m)) this.emissiveMats.push(m);
        });
      }
      for (const m of this.emissiveMats) m.emissiveIntensity = lit ? 4 : 0.2;
    }
    for (const b of this.beacons) {
      if (this.engineOn) {
        b.spin.rotation.y = t * 7;
        const flash = 0.5 + 0.5 * Math.sin(t * 14);
        b.mat.color.setHex(0xff7a00).multiplyScalar(1 + flash * 4);
        b.light.intensity = 4 + flash * 10;
      } else {
        b.mat.color.setHex(0xff7a00).multiplyScalar(0.4);
        b.light.intensity = 0;
      }
    }
    // le moteur fait trembler un peu la carrosserie
    const shake = this.engineOn ? 0.006 + load * 0.01 : 0;
    this.model.position.y = Math.sin(t * 47) * shake + Math.sin(t * 31) * shake * 0.5;
    if (this.smoke) this.smoke.update(dt, this.engineOn ? 0.15 + load : 0);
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
      if (c.isEmpty() || this.bodyBoxes.includes(c)) continue;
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

    // le bulldozer pousse les blocs devant lui
    if (this.beforeMove) this.beforeMove(next, heading, colliders);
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

    // L'engin "plonge" un peu quand il freine et se cabre quand il accélère
    const accel = (this.speed - (this.prevSpeed ?? this.speed)) / Math.max(dt, 1e-3);
    this.prevSpeed = this.speed;
    this.lean = THREE.MathUtils.lerp(this.lean ?? 0, THREE.MathUtils.clamp(-accel * 0.012, -0.05, 0.05), Math.min(1, dt * 6));
    this.model.rotation.x = this.lean;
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

    // Lumières : 2 phares, feux arrière, gyrophare. Fumée qui sort du pot d'échappement.
    // phares du toit (mesurés sur le modèle 3D)
    this.addHeadlight(new THREE.Vector3(0.71, 2.4, 0.33), new THREE.Vector3(0.8, 0, 14), { shadow: true });
    this.addHeadlight(new THREE.Vector3(-0.7, 2.4, 0.33), new THREE.Vector3(-0.8, 0, 14), { withLight: false });
    this.addBeacon(new THREE.Vector3(0, 2.75, -0.2));
    this.smoke = new Smoke(this.root, new THREE.Vector3(0.45, 2.7, 0.3), this.scene);
    this.bladeVel = 0;
    this.pushedBlocks = new Set();
  }

  // Pousse les morceaux de rocher (cassés par le brise-roche) qui sont devant la lame baissée
  beforeMove(next, heading) {
    if (!this.stones || Math.abs(this.speed) < 0.1 || this.bladeAngle > 0.2) return;
    const [x0, x1, , z1] = this.footprint();
    const s = Math.sin(heading);
    const c = Math.cos(heading);
    for (const st of this.stones) {
      if (st.flying) continue;
      const o = st.obj.position;
      // position de la pierre vue depuis le bulldozer (après le déplacement)
      const rx = o.x - next.x;
      const rz = o.z - next.z;
      const lx = rx * c - rz * s;
      const lz = rx * s + rz * c;
      if (Math.abs(lx) > (x1 - x0) / 2 + 0.3 || lz < z1 - 1 || lz > z1 + 0.8 || this.speed < 0) continue;
      // la lame la pousse devant elle (elle roule un peu sur le côté)
      const push = z1 + 0.8 - lz;
      const side = lx * 0.04;
      o.x += s * push + c * side;
      o.z += c * push - s * side;
      o.y = getGroundHeight(o.x, o.z) + 0.4;
      st.obj.rotation.x += push * 1.5;
      st.obj.rotation.z += side * 3;
      this.pushLoad = 1;
      if (Math.random() < 0.08) this.sfx.shot('debris', { volume: 0.25 });
    }
  }

  update(dt, keys, colliders) {
    this.readDriveInput(keys);
    this.pushLoad = 0;
    this.physics(dt, colliders);

    // Lame : R = monter, F = descendre. Elle démarre et s'arrête en douceur (vérin hydraulique).
    const input = this.occupied ? (keys.has('KeyR') ? 1 : 0) - (keys.has('KeyF') ? 1 : 0) : 0;
    this.bladeVel += (input * 0.55 - this.bladeVel) * Math.min(1, dt * 5);
    const next = this.bladeAngle + this.bladeVel * dt;
    this.bladeAngle = THREE.MathUtils.clamp(next, -0.12, 0.45);
    if (next !== this.bladeAngle) {
      if (Math.abs(this.bladeVel) > 0.2) this.sfx.shot('hydraulic_hiss', { volume: 0.6 }); // butée
      this.bladeVel = 0;
    }
    const moving = Math.abs(this.bladeVel) > 0.03;
    if (this.bladeInput && !input) this.sfx.shot('hydraulic_hiss', { volume: 0.4 });
    this.bladeInput = input;
    this.blade.rotate(AXIS_X, -this.bladeAngle);
    this.animateCommon(dt, Math.abs(this.throttle) * 0.7 + (moving ? 0.3 : 0));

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

// ======================================================================== Chariot télescopique (remplace le bulldozer)
// Il attrape un bloc de béton avec ses fourches (Espace) et le transporte là où on construit.
// Godet baissé et vide, elle pousse aussi les morceaux de rocher cassés par le brise-roche.
export class Loader extends Drivable {
  constructor(opts) {
    super({ ...opts, label: 'le chariot télescopique', drive: { maxSpeed: 4.5, maxReverse: 3, accel: 2.2, turnRate: 0.7 } });
    this.boom = new Joint(this.model, 'knee_1');
    this.bucketJ = new Joint(this.model, 'knee_3');
    this.wheelsFront = ['wheel_frontL', 'wheel_frontR'].map((n) => new Joint(this.model, n));
    this.wheelsRear = ['wheelL', 'wheelR'].map((n) => new Joint(this.model, n));
    this.boomAngle = 0;
    this.boomVel = 0;
    this.wheelAngle = 0;
    this.camera = { distance: 11, height: 0.45, pitch: 0.35 };
    this.model.updateMatrixWorld(true);
    // bout des fourches (dans le repère des fourches), pour savoir où on attrape
    this.tipLocal = this.bucketJ.bone.worldToLocal(this.model.localToWorld(new THREE.Vector3(0, 0.4, 4.4)));
    this.tip = new THREE.Vector3();
    this.load = null;
    this.blocks = null;
    this.stones = null;

    this.engine = this.sfx.loop('engine_idle', { volume: 1, ref: 7, at: new THREE.Vector3(0, 2, -1.5), rate: 0.8 });
    this.hydraulic = this.sfx.loop('hydraulic_loop', { volume: 0.9, ref: 6, at: new THREE.Vector3(0, 2, 2) });
    this.beep = this.sfx.loop('reverse_beep', { volume: 0.5, ref: 6 });
    this.smoke = new Smoke(this.root, new THREE.Vector3(0.5, 3.0, -1.8), this.scene);
  }

  // la boîte de collision s'arrête avant les fourches : on peut les glisser contre un bloc
  footprint() {
    return [this.min.x, this.max.x, this.min.z, this.max.z - 1.9];
  }

  // pour la poussée des pierres (même règle que le bulldozer : fourches baissées et vides)
  get bladeAngle() {
    return this.load ? 1 : this.boomAngle;
  }

  toggleGrab() {
    if (!this.blocks) return '';
    if (this.load) {
      const o = this.load;
      this.load = null;
      this.sfx.shot('hydraulic_hiss', { volume: 0.6 });
      return this.blocks.drop(o);
    }
    if (this.boomAngle > 0.3) return 'Baisse les fourches (F) devant un bloc pour l’attraper';
    let best = null;
    let bestD = 3.2;
    for (const b of this.blocks.blocks) {
      if (b.userData.carried || b.userData.anim) continue;
      const c = b.userData.collider;
      // distance horizontale entre le bout des fourches et la boîte du bloc
      const dx = Math.max(c.min.x - this.tip.x, 0, this.tip.x - c.max.x);
      const dz = Math.max(c.min.z - this.tip.z, 0, this.tip.z - c.max.z);
      const d = Math.hypot(dx, dz);
      if (d < bestD && Math.abs(c.min.y - (this.tip.y - 0.5)) < 1.6) {
        bestD = d;
        best = b;
      }
    }
    if (!best) return 'Avance les fourches tout contre un bloc pour l’attraper';
    // on ne prend pas un bloc qui en porte un autre
    const top = best.userData.collider.max.y;
    const covered = this.blocks.blocks.some((o) => o !== best && Math.abs(o.userData.collider.min.y - top) < 0.1 && o.userData.collider.intersectsBox(best.userData.collider));
    if (covered) return 'Il y a un bloc posé dessus : enlève-le d’abord';
    this.load = best;
    best.userData.carried = true;
    best.userData.collider.makeEmpty();
    best.userData.rel = best.rotation.y - this.heading;
    this.sfx.shot('chain', { volume: 0.7, ref: 8 });
    return 'Bloc attrapé ! R pour lever, Espace pour le poser';
  }

  update(dt, keys, colliders) {
    this.readDriveInput(keys);
    this.pushLoad = 0;
    this.physics(dt, colliders);
    const k = this.occupied ? keys : new Set();
    // Bras : R = lever, F = baisser
    this.boomVel += (((k.has('KeyR') ? 1 : 0) - (k.has('KeyF') ? 1 : 0)) * 0.45 - this.boomVel) * Math.min(1, dt * 5);
    const next = this.boomAngle + this.boomVel * dt;
    this.boomAngle = THREE.MathUtils.clamp(next, 0, 0.95);
    if (next !== this.boomAngle) {
      if (Math.abs(this.boomVel) > 0.2) this.sfx.shot('hydraulic_hiss', { volume: 0.6 });
      this.boomVel = 0;
    }
    this.boom.rotate(AXIS_X, -this.boomAngle);
    this.bucketJ.rotate(AXIS_X, this.boomAngle); // les fourches restent à plat
    this.root.updateMatrixWorld(true);
    this.bucketJ.bone.localToWorld(this.tip.copy(this.tipLocal));

    // le bloc tenu suit les fourches (posé dessus)
    if (this.load) {
      const o = this.load;
      const fx = Math.sin(this.heading);
      const fz = Math.cos(this.heading);
      o.position.set(this.tip.x + fx * 0.3, this.tip.y - 0.2, this.tip.z + fz * 0.3);
      o.rotation.set(0, this.heading + o.userData.rel, 0);
    }

    this.wheelAngle += (this.speed / 0.71) * dt;
    for (const w of this.wheelsFront) w.rotate2(AXIS_Y, this.steer * 0.4, AXIS_X, this.wheelAngle);
    for (const w of this.wheelsRear) w.rotate(AXIS_X, this.wheelAngle);

    const moving = Math.abs(this.boomVel) > 0.03;
    this.animateCommon(dt, Math.abs(this.throttle) * 0.7 + (moving ? 0.3 : 0));
    if (this.engineOn) {
      this.engineAudio(this.engine);
      this.hydraulic.set(moving ? 1 : 0);
      this.beep.set(this.speed < -0.2 ? 1 : 0);
    }
    this.updateCollider();
  }

}
Loader.prototype.beforeMove = Bulldozer.prototype.beforeMove;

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

    // phares et gyrophare du modèle (mesurés sur le modèle 3D)
    this.addHeadlight(new THREE.Vector3(0.42, 3.12, 0.7), new THREE.Vector3(0.6, 0, 14), { shadow: true });
    this.addHeadlight(new THREE.Vector3(-0.44, 3.12, 0.7), new THREE.Vector3(-0.6, 0, 14), { withLight: false });
    this.addBeacon(new THREE.Vector3(-0.01, 3.3, 0.09));
    this.smoke = new Smoke(this.root, new THREE.Vector3(0.5, 2.1, -1.6), this.scene);
  }

  update(dt, keys, colliders) {
    this.readDriveInput(keys);
    this.physics(dt, colliders);
    this.animateCommon(dt, Math.abs(this.throttle) * 0.8);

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
    this.blocks = opts.blocks; // les blocs Lego que la grue peut empiler
    this.bodyJoint = new Joint(this.model, 'Crane_body');
    this.level = 0; // étages ajoutés à la tour
    this.height = 0; // hauteur actuelle ajoutée (unités du modèle), monte en douceur
    this.segments = [];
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
    this._prevTrolley = new THREE.Vector3();
    this._prevTrolleyVel = new THREE.Vector3();
    this.sway = new THREE.Vector3();
    this.swayVel = new THREE.Vector3();
    this.slewVel = this.trolleyVel = this.hookVel = 0;

    // --- Lumières de la grue ---
    // Un point du modèle (coordonnées d'origine) → repère d'un os, pour y accrocher une lumière
    this.root.updateMatrixWorld(true);
    const inBone = (bone, x, y, z) => bone.worldToLocal(this.model.localToWorld(new THREE.Vector3(x, y, z)));
    // Feux rouges d'aviation : en haut de la tour et au bout de la flèche
    this.redMat = glowMaterial(0xff1010, 6);
    const redGeo = new THREE.SphereGeometry(0.16, 12, 8);
    for (const [x, y, z] of [[0, 13.6, -1], [0, 7.3, 19.6], [0, 7.3, -11.8]]) {
      const m = new THREE.Mesh(redGeo, this.redMat);
      m.position.copy(inBone(this.boom.bone, x, y, z));
      this.boom.bone.add(m);
    }
    // Projecteur sous le chariot : il éclaire le crochet et la charge
    const tp = this.trolley.bone.getWorldPosition(new THREE.Vector3());
    const tpm = this.model.worldToLocal(tp.clone());
    const flood = makeSpot(this.trolley.bone, {
      pos: inBone(this.trolley.bone, tpm.x, tpm.y - 0.6, tpm.z),
      target: inBone(this.trolley.bone, tpm.x, 0, tpm.z),
      color: 0xdfe9ff,
      intensity: 220,
      distance: 30,
      angle: 0.42,
      shadow: true,
      cone: 0.1,
      coneLength: 6,
    });
    flood.light.shadow.camera.far = 30;
  }

  // Seul le pied de la grue bloque le passage
  updateCollider() {
    const p = this.root.position;
    const r = 2.3; // le fût de la grue (on peut la longer de près)
    this.bodyBoxes[0].min.set(p.x - r, p.y - 0.5, p.z - r);
    this.bodyBoxes[0].max.set(p.x + r, p.y + 3.2 * this.scale, p.z + r);
    this.bodyBoxes[1].makeEmpty();
    this.bodyBoxes[2].makeEmpty();
  }

  footprint() {
    const r = 2.8 * this.scale;
    return [-r, r, -r, r];
  }

  cameraTarget(out) {
    // entre le haut de la grue et le crochet, pour voir les deux
    out.copy(this.root.position).setY(this.root.position.y + (8 + this.height) * this.scale);
    return out.lerp(this._hookWorld, 0.6);
  }

  // Bout du crochet, dans le monde
  hookTip(out) {
    this.hook.bone.getWorldPosition(out);
    out.y -= 1.17 * this.scale;
    return out;
  }

  // La tour gagne un étage (2,5 unités du modèle = 4 m) : la grue monte petit à petit
  raise() {
    if (this.level >= 4) return 'La grue est déjà à sa hauteur maximale';
    this.level++;
    const seg = towerSegment();
    seg.position.y = 0.42 + LEVEL_H * (this.level - 1);
    seg.scale.y = 0.001;
    this.model.add(seg);
    this.segments.push(seg);
    this.sfx.shot('hydraulic_hiss', { volume: 1, ref: 12 });
    return `La grue monte ! Étage ${this.level}`;
  }

  toggleGrab() {
    if (this.load) {
      // on lâche : l'objet tombe jusqu'au sol (ou sur ce qu'il y a dessous)
      const o = this.load;
      o.userData.vy = 0;
      let msg = 'Charge lâchée';
      if (o.userData.isBlock) {
        this.blocks.snap(o); // le bloc s'aligne sur la grille
        // de combien il va tomber ? Trop haut : il se cassera en touchant le sol
        const floor = this.blocks.landingHeight(o, o.userData.collider);
        o.userData.dropFall = o.position.y - floor;
        msg = o.userData.dropFall > this.blocks.maxDrop ? 'Attention, lâché de trop haut !' : 'Bloc posé';
      }
      this.falling.push(o);
      this.load = null;
      this.sfx.shot('chain', { volume: 0.8, ref: 8 });
      return msg;
    }
    const tip = this.hookTip(_v);
    let best = null;
    let bestD = 2.0;
    for (const o of [...this.liftables, ...(this.blocks?.blocks ?? [])]) {
      if (this.falling.includes(o)) continue;
      const box = o.userData.collider;
      const top = o.userData.isBlock ? this.blocks.top(o) : box ? box.max.y : o.position.y + 1;
      const dh = Math.hypot(o.position.x - tip.x, o.position.z - tip.z);
      const dv = Math.abs(tip.y - top);
      if (dv < 1.5 && dh < bestD) {
        bestD = dh;
        best = o;
      }
    }
    if (!best) return 'Descends le crochet juste au-dessus d’un bloc ou d’une palette';
    this.load = best;
    this.loadTurn = 0;
    best.userData.carried = true;
    const box = best.userData.collider;
    best.userData.hang = best.userData.isBlock ? this.blocks.top(best) - best.position.y : box ? box.max.y - best.position.y : 1;
    if (box) box.makeEmpty(); // pendant qu'il est accroché, l'objet ne bloque plus le passage
    if (best.userData.isBlock) this.blocks.settleAll(); // ce qui était posé dessus retombe
    this.sfx.shot('chain', { volume: 0.9, ref: 8 });
    return 'Charge accrochée !';
  }

  update(dt, keys) {
    const k = this.occupied ? keys : new Set();
    const slewIn = (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0);
    const trolleyIn = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const hookIn = (k.has('KeyR') ? 1 : 0) - (k.has('KeyF') ? 1 : 0);
    const ease = (vel, target, rate) => vel + (target - vel) * Math.min(1, dt * rate);

    // Rotation de la flèche (tout le haut de la grue tourne), avec de l'inertie : c'est lourd !
    this.slewVel = ease(this.slewVel, slewIn * 0.25, 0.7);
    const slewDelta = this.slewVel * dt;
    this.slew += slewDelta;
    this.boom.rotate(AXIS_Y, this.slew);
    this.platform.rotate(AXIS_Y, this.slew);

    // Chariot le long de la flèche (unités du modèle : de -9 à +5 autour de sa place d'origine)
    this.trolleyVel = ease(this.trolleyVel, trolleyIn * 2.2, 1.1);
    const tNext = this.trolleyPos + this.trolleyVel * dt;
    this.trolleyPos = THREE.MathUtils.clamp(tNext, -9, 5);
    if (tNext !== this.trolleyPos) this.trolleyVel = 0;
    this.trolley.translate(AXIS_Z, this.trolleyPos);

    // La tour qui monte (animation douce, on entend le treuil)
    const targetH = this.level * LEVEL_H;
    const raising = this.height < targetH - 1e-3;
    if (raising) {
      this.height = Math.min(targetH, this.height + dt * 0.6);
      this.bodyJoint.translate(AXIS_Y, this.height);
      this.segments.forEach((s, i) => (s.scale.y = THREE.MathUtils.clamp((this.height - i * LEVEL_H) / LEVEL_H, 0.001, 1)));
    }

    // Crochet : R = monter, F = descendre (il descend plus bas quand la tour est plus haute)
    this.hookVel = ease(this.hookVel, hookIn * 1.2, 2);
    const hNext = this.hookPos + this.hookVel * dt;
    this.hookPos = THREE.MathUtils.clamp(hNext, -3.05 - this.height, 1.0);
    if (hNext !== this.hookPos) this.hookVel = 0;

    // Balancement du crochet (pendule) : il oscille quand le chariot ou la flèche bougent
    this.root.updateMatrixWorld(true);
    this.trolley.bone.getWorldPosition(this._trolleyWorld);
    if (dt > 0) {
      const vel = _v2.copy(this._trolleyWorld).sub(this._prevTrolley).divideScalar(dt);
      const acc = vel.clone().sub(this._prevTrolleyVel).divideScalar(dt);
      this._prevTrolleyVel.copy(vel);
      const L = Math.max(2, (1.3 - this.hookPos) * this.scale * 1.6);
      const g = 9.8;
      for (const ax of ['x', 'z']) {
        const a = (-g / L) * this.sway[ax] - THREE.MathUtils.clamp(acc[ax], -15, 15) - 0.22 * this.swayVel[ax];
        this.swayVel[ax] += a * dt;
        this.sway[ax] = THREE.MathUtils.clamp(this.sway[ax] + this.swayVel[ax] * dt, -2.5, 2.5);
      }
    }
    this._prevTrolley.copy(this._trolleyWorld);
    // balancement (monde) → repère d'origine du modèle
    const off = _v2.set(this.sway.x, 0, this.sway.z).applyAxisAngle(AXIS_Y, -this.heading).divideScalar(this.scale).applyAxisAngle(AXIS_Y, -this.slew);
    off.y = this.hookPos;
    this.hook.offset(off);

    this.root.updateMatrixWorld(true);
    this.hookTip(this._hookWorld);

    // Câble entre le chariot et le crochet (il suit le balancement)
    const top = this.root.worldToLocal(this._trolleyWorld.clone());
    top.y -= 0.35 * this.scale;
    const bottom = this.root.worldToLocal(this.hook.bone.getWorldPosition(new THREE.Vector3()));
    bottom.y += 0.6 * this.scale;
    const span = bottom.clone().sub(top);
    this.cable.position.copy(top);
    this.cable.quaternion.setFromUnitVectors(DOWN, span.clone().normalize());
    this.cable.scale.set(1, Math.max(0.01, span.length()), 1);
    this.trolleySound.audio.position.copy(top);
    this.winch.audio.position.copy(top);

    // Objet accroché : il suit le crochet et tourne avec la flèche
    // T : tourner la charge d'un quart de tour (pour bien aligner les blocs avant de les poser)
    const tDown = k.has('KeyT');
    if (tDown && !this._tWas && this.load) {
      this.loadTurn = (this.loadTurn || 0) + Math.PI / 2;
      this.sfx.shot('chain', { volume: 0.5, ref: 8 });
    }
    this._tWas = tDown;
    if (this.load) {
      this.load.position.set(this._hookWorld.x, this._hookWorld.y - this.load.userData.hang - 0.05, this._hookWorld.z);
      this.load.rotation.y += slewDelta;
      // rotation douce du quart de tour demandé
      if (this.loadTurn) {
        const step = Math.sign(this.loadTurn) * Math.min(Math.abs(this.loadTurn), dt * 3.5);
        this.load.rotation.y += step;
        this.loadTurn -= step;
      }
    }
    this.updateFalling(dt);

    // Feux rouges d'aviation qui clignotent
    this.time += dt;
    const blink = Math.sin(this.time * 3) > 0.6 ? 8 : 0.3;
    this.redMat.color.setHex(0xff1010).multiplyScalar(blink);

    if (this.engineOn) {
      this.engine.set(0.8, 1);
      this.slewSound.set(Math.min(1, Math.abs(this.slewVel) * 5), 0.8 + Math.abs(this.slewVel));
      this.trolleySound.set(Math.min(1, Math.abs(this.trolleyVel)), 0.8 + Math.abs(this.trolleyVel) * 0.1);
      this.winch.set(Math.min(1, Math.abs(this.hookVel) * 1.2 + (raising ? 1 : 0)), this.hookVel > 0 || raising ? 1.05 : 0.9);
    }
    this.updateCollider();
  }

  updateFalling(dt) {
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const o = this.falling[i];
      const box = o.userData.collider;
      // sol sous l'objet : terrain ou dessus d'un autre obstacle
      let floor = getGroundHeight(o.position.x, o.position.z);
      if (o.userData.isBlock) floor = this.blocks.landingHeight(o, box);
      else for (const c of this.colliders) {
        if (c === box || c.isEmpty()) continue;
        if (o.position.x < c.min.x || o.position.x > c.max.x || o.position.z < c.min.z || o.position.z > c.max.z) continue;
        if (c.max.y <= o.position.y + 0.1 && c.max.y > floor) floor = c.max.y;
      }
      o.userData.vy -= 20 * dt;
      o.position.y += o.userData.vy * dt;
      if (o.position.y <= floor) {
        o.position.y = floor;
        o.updateMatrixWorld(true);
        if (o.userData.isBlock) this.blocks.updateCollider(o);
        else if (box) box.setFromObject(o);
        this.falling.splice(i, 1);
        o.userData.carried = false;
        if (o.userData.isBlock) {
          // trop haut : le bloc éclate. Sinon il se pose avec un bon "boum" et un nuage de poussière
          if (o.userData.dropFall > this.blocks.maxDrop) this.blocks.shatter(o);
          else this.blocks.landFx(o, Math.min(1, o.userData.dropFall / this.blocks.maxDrop));
          if (this.onBlockPlaced) this.onBlockPlaced(o);
          continue;
        }
        this.onObjectLanded?.(o); // (partie à 2 : on prévient l'autre joueur)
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

// ======================================================================== Porte-conteneurs (le bleu)
export class ReachStacker extends Drivable {
  constructor(opts) {
    super({ ...opts, label: 'le porte-conteneurs', drive: { maxSpeed: 5, maxReverse: 3, accel: 2.2, turnRate: 0.55 } });
    this.containers = opts.containers || [];
    this.colliders = opts.colliders;
    this.boom = new Joint(this.model, 'Knee_1'); // la flèche (pivote à l'arrière)
    this.tele = new Joint(this.model, 'Knee_2'); // partie télescopique
    this.hanger = new Joint(this.model, 'Knee_3'); // le palonnier reste à plat
    this.spreader = this.model.getObjectByName('Knee_4');
    this.wheelsFront = ['Wheel_frontL', 'Wheel_frontR'].map((n) => new Joint(this.model, n));
    this.wheelsRear = ['WheelL', 'WheelR'].map((n) => new Joint(this.model, n));
    this.boomAngle = 0;
    this.boomVel = 0;
    this.teleLen = 0;
    this.teleVel = 0;
    this.wheelAngle = 0;
    this.load = null;
    this.falling = [];
    this.camera = { distance: 13, height: 0.45, pitch: 0.35 };

    // Point sous le palonnier (là où le conteneur s'accroche), dans le repère de l'os
    this.model.updateMatrixWorld(true);
    this.spreaderLocal = this.spreader.worldToLocal(this.model.localToWorld(new THREE.Vector3(0, 1.06, 5.1)));

    this.engine = this.sfx.loop('engine_idle', { volume: 1, ref: 8, at: new THREE.Vector3(0, 2, -3), rate: 0.85 });
    this.hydraulic = this.sfx.loop('hydraulic_loop', { volume: 0.9, ref: 7, at: new THREE.Vector3(0, 3, 1) });
    this.beep = this.sfx.loop('reverse_beep', { volume: 0.5, ref: 6 });

    // phares avant et gyrophare du modèle (mesurés sur le modèle 3D)
    this.addHeadlight(new THREE.Vector3(1.08, 1.89, 3.42), new THREE.Vector3(1.2, 0, 16), { shadow: true });
    this.addHeadlight(new THREE.Vector3(-1.1, 1.89, 3.42), new THREE.Vector3(-1.2, 0, 16), { withLight: false });
    this.addBeacon(new THREE.Vector3(-0.02, 4.5, -2.38));
    this.smoke = new Smoke(this.root, new THREE.Vector3(1.1, 3.4, -2.6), this.scene);
  }

  spreaderPoint(out) {
    return this.spreader.localToWorld(out.copy(this.spreaderLocal));
  }

  toggleGrab() {
    if (this.load) {
      this.load.userData.vy = 0;
      this.falling.push(this.load);
      this.load = null;
      this.sfx.shot('chain', { volume: 0.9, ref: 8 });
      return 'Conteneur posé';
    }
    const p = this.spreaderPoint(_v);
    let best = null;
    let bestD = 2.2;
    for (const c of this.containers) {
      if (this.falling.includes(c)) continue;
      const top = c.userData.collider.max.y;
      const dh = Math.hypot(c.position.x - p.x, c.position.z - p.z);
      if (Math.abs(p.y - top) < 1.2 && dh < bestD) {
        bestD = dh;
        best = c;
      }
    }
    if (!best) return 'Place le palonnier juste au-dessus d’un conteneur (R/F pour monter/descendre)';
    this.load = best;
    best.userData.hang = best.userData.collider.max.y - best.position.y;
    best.userData.collider.makeEmpty();
    this.sfx.shot('chain', { volume: 1, ref: 8 });
    return 'Conteneur accroché !';
  }

  update(dt, keys, colliders) {
    this.readDriveInput(keys);
    this.physics(dt, colliders);
    const k = this.occupied ? keys : new Set();
    const ease = (vel, target, rate) => vel + (target - vel) * Math.min(1, dt * rate);

    // Flèche : R = monter, F = descendre. Télescope : T = sortir, G = rentrer
    this.boomVel = ease(this.boomVel, ((k.has('KeyR') ? 1 : 0) - (k.has('KeyF') ? 1 : 0)) * 0.3, 5);
    const bNext = this.boomAngle + this.boomVel * dt;
    this.boomAngle = THREE.MathUtils.clamp(bNext, -0.12, 0.7);
    if (bNext !== this.boomAngle) this.boomVel = 0;
    this.teleVel = ease(this.teleVel, ((k.has('KeyT') ? 1 : 0) - (k.has('KeyG') ? 1 : 0)) * 1.2, 5);
    const tNext = this.teleLen + this.teleVel * dt;
    this.teleLen = THREE.MathUtils.clamp(tNext, 0, 2.5);
    if (tNext !== this.teleLen) this.teleVel = 0;

    this.boom.rotate(AXIS_X, -this.boomAngle);
    this.tele.translate(AXIS_Z, this.teleLen);
    this.hanger.rotate(AXIS_X, this.boomAngle); // compense : le palonnier reste horizontal

    // Roues : elles tournent avec la vitesse ; celles de derrière braquent (comme un vrai)
    this.wheelAngle += (this.speed / 0.78) * dt;
    for (const w of this.wheelsFront) w.rotate(AXIS_X, this.wheelAngle);
    for (const w of this.wheelsRear) w.rotate2(AXIS_Y, -this.steer * 0.4, AXIS_X, this.wheelAngle);

    const moving = Math.abs(this.boomVel) > 0.02 || Math.abs(this.teleVel) > 0.05;
    this.animateCommon(dt, Math.abs(this.throttle) * 0.7 + (moving ? 0.3 : 0));

    // Le conteneur accroché suit le palonnier
    if (this.load) {
      this.root.updateMatrixWorld(true);
      const p = this.spreaderPoint(_v);
      this.load.position.set(p.x, p.y - this.load.userData.hang, p.z);
      this.load.rotation.set(0, this.heading + Math.PI / 2, 0);
    }
    this.updateFalling(dt);

    if (this.engineOn) {
      this.engineAudio(this.engine);
      this.hydraulic.set(moving ? 1 : 0, 1);
      this.beep.set(this.speed < -0.2 ? 1 : 0);
    }
    this.updateCollider();
  }

  updateFalling(dt) {
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const o = this.falling[i];
      const box = o.userData.collider;
      let floor = getGroundHeight(o.position.x, o.position.z);
      let under = null;
      for (const c of this.colliders) {
        if (c === box || c.isEmpty()) continue;
        if (o.position.x < c.min.x || o.position.x > c.max.x || o.position.z < c.min.z || o.position.z > c.max.z) continue;
        if (c.max.y <= o.position.y + 0.15 && c.max.y > floor) {
          floor = c.max.y;
          under = c;
        }
      }
      o.userData.vy -= 20 * dt;
      o.position.y += o.userData.vy * dt;
      if (o.position.y <= floor) {
        o.position.y = floor;
        // posé sur un autre conteneur : il s'aligne parfaitement dessus
        const below = this.containers.find((c) => c.userData.collider === under);
        if (below && Math.hypot(below.position.x - o.position.x, below.position.z - o.position.z) < 1.8) {
          o.position.x = below.position.x;
          o.position.z = below.position.z;
          o.rotation.y = below.rotation.y;
        }
        o.updateMatrixWorld(true);
        box.setFromObject(o);
        this.falling.splice(i, 1);
        this.sfx.shot('beam_drop', { volume: Math.min(1, Math.abs(o.userData.vy) / 6 + 0.4), ref: 10 });
      }
    }
  }
}

// ======================================================================== Pelleteuse brise-roche
export class Breaker extends Drivable {
  constructor(opts) {
    super({ ...opts, label: 'le brise-roche', drive: { maxSpeed: 3.5, maxReverse: 2.5, accel: 2, turnRate: 0.6 } });
    this.industry = null; // branché plus tard (main.js)
    // on garde seulement l'outil "marteau" (on cache le godet et la tarière)
    for (const n of ['wheel_excavator_bucket_001', 'wheel_excavator_drill_1_001', 'wheel_excavator_drill_2_001', 'wheel_excavator_drill_3_001']) {
      const m = this.model.getObjectByName(n);
      if (m) m.visible = false;
    }
    this.boom = new Joint(this.model, 'knee_1');
    this.arm = new Joint(this.model, 'knee_2');
    this.hammerJ = new Joint(this.model, 'hammer');
    this.wheelsFront = ['wheel_frontL', 'wheel_frontR'].map((n) => new Joint(this.model, n));
    this.wheelsRear = ['wheelL', 'wheelR'].map((n) => new Joint(this.model, n));
    this.boomAngle = 0.25;
    this.boomVel = 0;
    this.wheelAngle = 0;
    this.camera = { distance: 12, height: 0.45, pitch: 0.35 };
    this.model.updateMatrixWorld(true);
    this.tipLocal = this.hammerJ.bone.worldToLocal(this.model.localToWorld(new THREE.Vector3(-0.42, -0.1, 5.73)));
    this.tip = new THREE.Vector3();

    this.engine = this.sfx.loop('engine_idle', { volume: 1, ref: 7, at: new THREE.Vector3(0, 2, -2), rate: 0.8 });
    this.jack = this.sfx.loop('jackhammer_loop', { volume: 1.2, ref: 9, at: new THREE.Vector3(-0.4, 1, 5.5) });
    this.hydraulic = this.sfx.loop('hydraulic_loop', { volume: 0.8, ref: 6, at: new THREE.Vector3(0, 3, 2) });
    this.beep = this.sfx.loop('reverse_beep', { volume: 0.5, ref: 6 });

    // les phares sont sur le toit de la cabine (mesurés sur le modèle 3D)
    this.addHeadlight(new THREE.Vector3(1.39, 3.69, 1.1), new THREE.Vector3(0.6, 0, 9), { shadow: true });
    this.addHeadlight(new THREE.Vector3(0.57, 3.69, 1.1), new THREE.Vector3(-0.4, 0, 9), { withLight: false });
    this.addBeacon(new THREE.Vector3(0.98, 3.9, 0.4));
    this.smoke = new Smoke(this.root, new THREE.Vector3(1.2, 3.4, -2.2), this.scene);
  }

  update(dt, keys, colliders) {
    this.readDriveInput(keys);
    this.physics(dt, colliders);
    const k = this.occupied ? keys : new Set();
    // Flèche : R = lever, F = baisser
    this.boomVel += (((k.has('KeyR') ? 1 : 0) - (k.has('KeyF') ? 1 : 0)) * 0.35 - this.boomVel) * Math.min(1, dt * 5);
    const next = this.boomAngle + this.boomVel * dt;
    this.boomAngle = THREE.MathUtils.clamp(next, -0.02, 0.6);
    if (next !== this.boomAngle) this.boomVel = 0;
    this.boom.rotate(AXIS_X, -this.boomAngle);
    this.arm.rotate(AXIS_X, this.boomAngle * 0.5);

    // Espace (maintenu) : le marteau tape !
    const hammering = this.occupied && k.has('Space') && this.engineOn;
    this.hammerJ.offset(_v2.set(0, hammering ? Math.sin(this.time * 70) * 0.09 : 0, 0));
    this.root.updateMatrixWorld(true);
    this.hammerJ.bone.localToWorld(this.tip.copy(this.tipLocal));
    let hit = false;
    if (hammering && this.industry) hit = this.industry.hammer(this.tip, dt);

    this.wheelAngle += (this.speed / 0.71) * dt;
    for (const w of this.wheelsFront) w.rotate2(AXIS_Y, this.steer * 0.4, AXIS_X, this.wheelAngle);
    for (const w of this.wheelsRear) w.rotate(AXIS_X, this.wheelAngle);

    this.animateCommon(dt, Math.abs(this.throttle) * 0.7 + (hammering ? 0.5 : 0));
    if (this.engineOn) {
      this.engineAudio(this.engine);
      this.jack.set(hammering ? (hit ? 1 : 0.6) : 0, hit ? 1 : 1.15);
      this.hydraulic.set(Math.abs(this.boomVel) > 0.03 ? 1 : 0);
      this.beep.set(this.speed < -0.2 ? 1 : 0);
    }
    this.updateCollider();
  }
}

// ======================================================================== Camion benne
export class DumpTruck extends Drivable {
  constructor(opts) {
    super({ ...opts, label: 'le camion benne', drive: { maxSpeed: 7, maxReverse: 3.5, accel: 3, turnRate: 0.6 } });
    this.bucket = new Joint(this.model, 'Bucket');
    this.door = new Joint(this.model, 'Door');
    this.wheelsFront = ['Wheel_frontL', 'Wheel_frontR'].map((n) => new Joint(this.model, n));
    this.wheelsRear = ['Wheel_back_001L', 'Wheel_back_001R', 'Wheel_back_002L', 'Wheel_back_002R'].map((n) => new Joint(this.model, n));
    this.sand = this.model.getObjectByName('dump_truck_sand_001');
    this.cargo = 0;
    this.loaded = 0; // pierres vraiment arrivées dans la benne
    this.capacity = 6;
    this.tip = 0; // inclinaison de la benne
    this.tipping = 0; // 1 = on lève, -1 = on redescend
    this.wheelAngle = 0;
    this.camera = { distance: 13, height: 0.45, pitch: 0.32 };

    this.engine = this.sfx.loop('engine_idle', { volume: 1, ref: 8, at: new THREE.Vector3(0, 2, 3.5), rate: 0.9 });
    this.hydraulic = this.sfx.loop('hydraulic_loop', { volume: 0.9, ref: 7, at: new THREE.Vector3(0, 2, -2) });
    this.beep = this.sfx.loop('reverse_beep', { volume: 0.5, ref: 6 });

    // positions des vrais phares du modèle (mesurées sur le modèle 3D)
    this.addHeadlight(new THREE.Vector3(1.1, 0.65, 4.5), new THREE.Vector3(1.2, 0, 18), { shadow: true });
    this.addHeadlight(new THREE.Vector3(-1.05, 0.65, 4.5), new THREE.Vector3(-1.2, 0, 18), { withLight: false });
    this.addBeacon(new THREE.Vector3(0.2, 3.75, 3.75));
    this.smoke = new Smoke(this.root, new THREE.Vector3(1.4, 3.6, 2.4), this.scene);
    this.updateSand();
  }

  // Point au-dessus de la benne (là où arrivent les pierres)
  bedPoint(out) {
    return this.root.localToWorld(out.set(0, 3.2, -0.6));
  }

  onStoneLoaded() {
    this.loaded++;
    this.sfx.shot('debris', { volume: 0.6, ref: 6 });
    this.updateSand();
  }

  updateSand() {
    if (this.sand) this.sand.visible = this.loaded > 0;
  }

  // Espace : vider la benne (seulement dans le cercle orange de la fabrique)
  dump(industry) {
    if (this.tipping) return '';
    if (this.loaded === 0) return 'La benne est vide : passe à côté des pierres pour les ramasser';
    const rear = this.root.localToWorld(new THREE.Vector3(0, 0, -3.5));
    if (rear.distanceTo(industry.dumpZone) > 5) return 'Recule l’arrière du camion dans le cercle orange de la fabrique';
    this.tipping = 1;
    this.pending = industry;
    return '';
  }

  update(dt, keys, colliders) {
    this.readDriveInput(keys);
    if (this.tipping) this.throttle = 0; // on ne roule pas pendant qu'on vide
    this.physics(dt, colliders);

    // benne qui se lève puis redescend
    if (this.tipping) {
      this.tip += this.tipping * dt * 0.6;
      if (this.tip >= 0.85) {
        this.tip = 0.85;
        this.tipping = -1;
        if (this.pending) {
          const n = this.loaded;
          this.pending.deliver(n, this.root.localToWorld(new THREE.Vector3(0, 0, -3.5)));
          this.pending.playAt('rocks_dump', this.root.localToWorld(new THREE.Vector3(0, 1, -4)), 1, 8);
          this.onDelivered?.(n);
          this.pending = null;
          this.cargo = this.loaded = 0;
          this.updateSand();
        }
      } else if (this.tip <= 0) {
        this.tip = 0;
        this.tipping = 0;
      }
    }
    this.bucket.rotate(AXIS_X, -this.tip);
    this.door.rotate(AXIS_X, -this.tip * 0.9);

    this.wheelAngle += (this.speed / 0.6) * dt;
    for (const w of this.wheelsFront) w.rotate2(AXIS_Y, this.steer * 0.45, AXIS_X, this.wheelAngle);
    for (const w of this.wheelsRear) w.rotate(AXIS_X, this.wheelAngle);

    this.animateCommon(dt, Math.abs(this.throttle) * 0.8 + (this.tipping ? 0.4 : 0));
    if (this.engineOn) {
      this.engineAudio(this.engine);
      this.hydraulic.set(this.tipping ? 1 : 0);
      this.beep.set(this.speed < -0.2 ? 1 : 0);
    }
    this.updateCollider();
  }
}

// ======================================================================== Pelle à grappin
// Une pelle sur chenilles avec une pince au bout du bras : elle attrape les morceaux de rocher
// cassés par le brise-roche et les lâche dans la benne du camion ou dans le cercle de la fabrique.
export class Grapple extends Drivable {
  constructor(opts) {
    super({ ...opts, label: 'la pelle à grappin', drive: { maxSpeed: 3, maxReverse: 2.2, accel: 2, turnRate: 0.7, pivotTurn: true } });
    this.boom = new Joint(this.model, 'knee_1');
    this.arm = new Joint(this.model, 'knee_2');
    this.wrist = new Joint(this.model, 'knee_3');
    this.head = new Joint(this.model, 'knee_4');
    this.clawL = new Joint(this.model, 'clawL');
    this.clawR = new Joint(this.model, 'clawR');
    this.boomAngle = 0;
    this.boomVel = 0;
    this.open = 1; // pince ouverte (1) ou fermée (0)
    this.camera = { distance: 12, height: 0.45, pitch: 0.4 };
    this.model.updateMatrixWorld(true);
    // point entre les deux mâchoires (dans le repère de la tête de la pince)
    this.tipLocal = this.head.bone.worldToLocal(this.model.localToWorld(new THREE.Vector3(-0.41, 0.7, 4.95)));
    this.tip = new THREE.Vector3();
    this.held = null; // le morceau de rocher tenu
    this.falling = []; // morceaux lâchés qui tombent
    this.industry = null;
    this.trucks = [];

    this.engine = this.sfx.loop('engine_idle', { volume: 1, ref: 7, at: new THREE.Vector3(0, 2, -1.5), rate: 0.75 });
    this.tracks = this.sfx.loop('tracks_loop', { volume: 0.5, ref: 5, rate: 0.6 });
    this.hydraulic = this.sfx.loop('hydraulic_loop', { volume: 0.9, ref: 6, at: new THREE.Vector3(0, 3, 2) });
    this.beep = this.sfx.loop('reverse_beep', { volume: 0.5, ref: 6 });
    this.addHeadlight(new THREE.Vector3(0.9, 3.2, 0.6), new THREE.Vector3(0.5, 0, 9), { shadow: true });
    this.addHeadlight(new THREE.Vector3(-0.2, 3.2, 0.6), new THREE.Vector3(-0.5, 0, 9), { withLight: false });
    this.addBeacon(new THREE.Vector3(0.4, 3.5, -0.3));
    this.smoke = new Smoke(this.root, new THREE.Vector3(1.1, 3.2, -1.6), this.scene);
  }

  // le bras dépasse loin devant : la boîte de collision s'arrête à la cabine
  footprint() {
    return [this.min.x, this.max.x, this.min.z, 2.6];
  }

  // Espace : fermer la pince sur un rocher / l'ouvrir pour le lâcher
  toggleGrab() {
    if (!this.industry) return '';
    if (this.held) return this.release();
    let best = null;
    let bestD = 2;
    for (const s of this.industry.stones) {
      if (s.flying) continue;
      const p = s.obj.position;
      const d = Math.hypot(p.x - this.tip.x, p.z - this.tip.z);
      if (d < bestD && this.tip.y - p.y < 2.2) {
        bestD = d;
        best = s;
      }
    }
    this.open = 0;
    this.sfx.shot('hydraulic_hiss', { volume: 0.5 });
    if (!best) return this.tip.y > 3 ? 'Baisse le bras (F) au-dessus d’un morceau de rocher' : 'Pas de rocher sous la pince : approche-toi d’un morceau violet';
    this.industry.stones.splice(this.industry.stones.indexOf(best), 1);
    this.held = best.obj;
    this.sfx.shot('chain', { volume: 0.6, ref: 8 });
    return 'Rocher attrapé ! R pour lever, puis Espace au-dessus de la benne du camion ou du cercle orange';
  }

  release() {
    const o = this.held;
    this.held = null;
    this.open = 1;
    this.sfx.shot('hydraulic_hiss', { volume: 0.5 });
    const ind = this.industry;
    // au-dessus de la benne d'un camion ?
    for (const t of this.trucks) {
      const bed = t.bedPoint(new THREE.Vector3());
      if (Math.hypot(bed.x - o.position.x, bed.z - o.position.z) < 2.6) {
        if (t.cargo >= t.capacity) {
          this.falling.push({ obj: o, vy: 0 });
          return 'La benne est pleine : va la vider à la fabrique';
        }
        t.cargo++;
        this.scene.remove(o);
        t.onStoneLoaded();
        return `Rocher dans la benne (${t.loaded}/${t.capacity})`;
      }
    }
    // dans le cercle orange de la fabrique ?
    if (Math.hypot(ind.dumpZone.x - o.position.x, ind.dumpZone.z - o.position.z) < 3.2) {
      ind.debris.burst(o.position, 8);
      ind.playAt('debris', o.position, 0.8, 8);
      this.scene.remove(o);
      ind.addStones(1);
      return 'Rocher livré à la fabrique !';
    }
    this.falling.push({ obj: o, vy: 0 });
    return 'Rocher lâché';
  }

  update(dt, keys, colliders) {
    this.readDriveInput(keys);
    this.physics(dt, colliders);
    const k = this.occupied ? keys : new Set();
    // Bras : R = lever, F = baisser
    this.boomVel += (((k.has('KeyR') ? 1 : 0) - (k.has('KeyF') ? 1 : 0)) * 0.4 - this.boomVel) * Math.min(1, dt * 5);
    const next = this.boomAngle + this.boomVel * dt;
    this.boomAngle = THREE.MathUtils.clamp(next, -0.15, 0.85);
    if (next !== this.boomAngle) {
      if (Math.abs(this.boomVel) > 0.2) this.sfx.shot('hydraulic_hiss', { volume: 0.6 });
      this.boomVel = 0;
    }
    const a = this.boomAngle;
    this.boom.rotate(AXIS_X, -a);
    this.arm.rotate(AXIS_X, a * 0.15);
    this.wrist.rotate(AXIS_X, a * 0.85); // la pince reste pendue bien droite
    // mâchoires : ouvertes ou serrées (en douceur)
    this.openAnim = THREE.MathUtils.lerp(this.openAnim ?? 1, this.open, Math.min(1, dt * 8));
    const jaw = this.openAnim * 0.55 - 0.1;
    this.clawL.rotate(AXIS_Z, -jaw);
    this.clawR.rotate(AXIS_Z, jaw);
    this.root.updateMatrixWorld(true);
    this.head.bone.localToWorld(this.tip.copy(this.tipLocal));

    // le rocher tenu reste entre les mâchoires
    if (this.held) this.held.position.set(this.tip.x, this.tip.y - 0.35, this.tip.z);
    // les rochers lâchés tombent puis redeviennent ramassables
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.vy -= 20 * dt;
      f.obj.position.y += f.vy * dt;
      const g = getGroundHeight(f.obj.position.x, f.obj.position.z) + 0.4;
      if (f.obj.position.y <= g) {
        f.obj.position.y = g;
        this.falling.splice(i, 1);
        this.industry.stones.push({ obj: f.obj, flying: null });
        this.industry.playAt('debris', f.obj.position, 0.6, 8);
      }
    }

    const moving = Math.abs(this.boomVel) > 0.03;
    this.animateCommon(dt, Math.abs(this.throttle) * 0.7 + (moving ? 0.3 : 0));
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
