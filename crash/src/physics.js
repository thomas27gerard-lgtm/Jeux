// Physique (seulement chez l'hôte) : cannon-es, véhicules à suspension par rayons (RaycastVehicle).
// Véhicules : voitures d'essai, chariot élévateur (fourches qui montent), mini-grue (crochet).
// Les autres joueurs reçoivent juste les positions (voir game.js).
import * as CANNON from 'cannon-es';
import { baseBoxes, PANNES } from './levels.js';

// Géométrie de chaque type de véhicule (repère local : x à gauche, y en haut, z vers l'avant)
export const VEH = {
  car: {
    hx: 0.9, hy: 0.33, hz: 2.05, wheelR: 0.36, rest: 0.35, mass: 950, spawnY: 0.8,
    wheels: [[-0.8, -0.08, 1.32], [0.8, -0.08, 1.32], [-0.8, -0.08, -1.3], [0.8, -0.08, -1.3]], // AVG AVD ARG ARD
    seats: [[0.42, -0.05, 0.0], [-0.42, -0.05, 0.0], [0.42, -0.05, -0.9], [-0.42, -0.05, -0.9]], // hanches ; les yeux sont 0,8 m plus haut
    engine: 2300, vmax: 17, vrev: 6.5, steer: 0.6, brake: 28, top: 1.06,
  },
  // chariot élévateur (proportions du modèle forklift_001 agrandi 1,1 fois)
  chariot: {
    hx: 0.86, hy: 0.42, hz: 1.3, wheelR: 0.33, rest: 0.22, mass: 2600, spawnY: 0.75, model: { scale: 1.1, y: -0.67, z: -0.09 },
    wheels: [[-0.62, -0.2, 0.85], [0.62, -0.2, 0.85], [-0.62, -0.2, -0.9], [0.62, -0.2, -0.9]],
    seats: [[0, 0.3, -0.35]],
    engine: 5200, vmax: 6, vrev: 4.5, steer: 0.75, brake: 40, rearSteer: true, top: 2.6,
    fork: { z: 1.5, y0: -0.5, y1: 1.5, d: 0.8 }, // fourches : début à l'avant, hauteur basse / haute, demi-longueur
  },
  // mini-grue sur roues (proportions du modèle shortbase_crane_001)
  grue: {
    hx: 1.55, hy: 0.6, hz: 3.4, wheelR: 0.78, rest: 0.3, mass: 7000, spawnY: 1.45, model: { scale: 1, y: -1.25, z: 0 },
    wheels: [[-1.56, -0.2, 2.14], [1.56, -0.2, 2.14], [-1.56, -0.2, -2.14], [1.56, -0.2, -2.14]],
    seats: [[0.95, 0.55, -0.6]],
    engine: 12000, vmax: 6, vrev: 4, steer: 0.45, brake: 80, top: 2.4,
    boom: { pivot: [0, 1.64, -1.26], len: 9.8, a0: 0.05, a1: 1.15 }, // flèche : pivot, longueur, angle mini / maxi
  },
  // remorque (tirée par une voiture, 4 petites roues au milieu)
  remorque: {
    hx: 0.85, hy: 0.3, hz: 1.35, wheelR: 0.32, rest: 0.25, mass: 350, spawnY: 0.7,
    wheels: [[-0.95, -0.1, 0.32], [0.95, -0.1, 0.32], [-0.95, -0.1, -0.32], [0.95, -0.1, -0.32]],
    seats: [], engine: 0, vmax: 0, vrev: 0, steer: 0, brake: 2, top: 0.9, bar: 1.0,
  },
};
export const CAR = VEH.car;

const G_CAR = 1, G_ENGIN = 2, G_FORK = 4, G_STATIC = 8, G_CONE = 16;

export class Physics {
  constructor() {
    const w = (this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) }));
    w.broadphase = new CANNON.SAPBroadphase(w);
    w.allowSleep = false;
    w.defaultContactMaterial.friction = 0.25;
    w.defaultContactMaterial.restitution = 0.15;
    w.solver.iterations = 10;
    // les voitures accrochent bien aux fourches
    this.matCar = new CANNON.Material('car'); this.matFork = new CANNON.Material('fork');
    w.addContactMaterial(new CANNON.ContactMaterial(this.matCar, this.matFork, { friction: 1.2, restitution: 0 }));
    this.cars = []; this.cones = []; this.statics = [];
    this.pushes = []; // forces de poussée des mannequins
    this.acc = 0;
    for (const b of baseBoxes()) this.addStatic(b);
  }

  addStatic(b) {
    const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, collisionFilterGroup: G_STATIC, collisionFilterMask: G_CAR | G_ENGIN | G_CONE });
    body.addShape(new CANNON.Box(new CANNON.Vec3(b.hx, b.hy, b.hz)));
    body.position.set(b.x, b.y, b.z);
    const q = new CANNON.Quaternion();
    q.setFromEuler(0, b.rotY || 0, b.rotZ || 0, 'YZX');
    body.quaternion.copy(q);
    body.isStatic = true;
    this.world.addBody(body);
    this.statics.push(body);
    return body;
  }

  clearLevel() {
    for (const c of this.cars) {
      c.vehicle.removeFromWorld(this.world);
      if (c.fork) this.world.removeBody(c.fork);
      if (c.hook) this.world.removeBody(c.hook);
      if (c.joint) this.world.removeConstraint(c.joint);
      if (c.hitch) this.world.removeConstraint(c.hitch);
    }
    for (const c of this.cones) this.world.removeBody(c.body);
    for (const s of this.levelStatics || []) this.world.removeBody(s);
    this.cars = []; this.cones = []; this.levelStatics = []; this.pushes = [];
  }

  loadLevel(lvl) {
    this.clearLevel();
    for (const b of lvl.boxes) this.levelStatics.push(this.addStatic(b));
    this.ice = !!lvl.ice;
    lvl.cars.forEach((c, i) => this.addCar(i, c));
    // remorques : attelées à leur voiture
    for (const t of this.cars) {
      if (t.kind !== 'remorque' || t.spec.tow == null) continue;
      const c = this.cars[t.spec.tow];
      const j = new CANNON.PointToPointConstraint(c.body, new CANNON.Vec3(0, -0.05, -c.V.hz - 0.2), t.body, new CANNON.Vec3(0, -0.05, t.V.hz + t.V.bar), 1e6);
      j.collideConnected = false;
      this.world.addConstraint(j); t.hitch = j;
    }
    lvl.cones.forEach(([x, z]) => this.addCone(x, z));
  }

  addCar(id, spec) {
    const kind = spec.kind || 'car';
    const V = VEH[kind];
    const isCar = kind === 'car';
    const body = new CANNON.Body({
      mass: V.mass, angularDamping: 0.35, linearDamping: 0.04, material: isCar ? this.matCar : undefined,
      collisionFilterGroup: isCar ? G_CAR : G_ENGIN, collisionFilterMask: isCar ? -1 : (G_CAR | G_ENGIN | G_STATIC | G_CONE),
    });
    if (isCar) {
      body.addShape(new CANNON.Box(new CANNON.Vec3(V.hx, V.hy, V.hz)), new CANNON.Vec3(0, 0.08, 0));
      body.addShape(new CANNON.Box(new CANNON.Vec3(0.78, 0.25, 1.0)), new CANNON.Vec3(0, 0.66, -0.2));
    } else if (kind === 'chariot') {
      body.addShape(new CANNON.Box(new CANNON.Vec3(V.hx, V.hy, V.hz)), new CANNON.Vec3(0, 0.12, 0));
      body.addShape(new CANNON.Box(new CANNON.Vec3(0.8, 0.06, 0.8)), new CANNON.Vec3(0, 2.55, -0.3)); // toit de protection
      body.addShape(new CANNON.Box(new CANNON.Vec3(0.55, 1.4, 0.08)), new CANNON.Vec3(0, 1.0, V.hz + 0.02)); // mât
    } else if (kind === 'remorque') {
      body.addShape(new CANNON.Box(new CANNON.Vec3(V.hx, V.hy, V.hz)), new CANNON.Vec3(0, 0.1, 0));
    } else {
      body.addShape(new CANNON.Box(new CANNON.Vec3(V.hx, V.hy, V.hz)), new CANNON.Vec3(0, 0.1, 0));
      body.addShape(new CANNON.Box(new CANNON.Vec3(1.2, 0.6, 1.4)), new CANNON.Vec3(0, 1.2, -1.0)); // tourelle et cabine
    }
    body.position.set(spec.x, V.spawnY, spec.z);
    body.quaternion.setFromEuler(0, spec.yaw, 0);
    body.carId = id;
    const vehicle = new CANNON.RaycastVehicle({ chassisBody: body, indexRightAxis: 0, indexUpAxis: 1, indexForwardAxis: 2 });
    for (const [x, y, z] of V.wheels) {
      vehicle.addWheel({
        radius: V.wheelR, directionLocal: new CANNON.Vec3(0, -1, 0), axleLocal: new CANNON.Vec3(-1, 0, 0),
        chassisConnectionPointLocal: new CANNON.Vec3(x, y, z),
        suspensionStiffness: isCar ? 32 : 45, suspensionRestLength: V.rest, maxSuspensionTravel: isCar ? 0.32 : 0.2,
        dampingRelaxation: 2.6, dampingCompression: 3.8, frictionSlip: (isCar || kind === 'remorque' ? 2.6 : 3.5) * (this.ice ? 0.17 : 1), rollInfluence: 0.04,
        maxSuspensionForce: 1e6, useCustomSlidingRotationalSpeed: true, customSlidingRotationalSpeed: -30,
      });
    }
    vehicle.addToWorld(this.world);
    const car = {
      id, kind, V, body, vehicle, spec, pannes: spec.pannes || [], color: spec.color,
      input: { th: 0, st: 0, br: 0, horn: 0, lift: 0, tilt: 0 }, steer: 0, braking: false, reversing: false,
      seats: V.seats.map(() => 0), pushers: 0,
      lift: 0, tilt: 0, // chariot
      yawT: 0, boomA: 0.35, cable: 3, mode: 0, // grue
    };
    if (kind === 'chariot') {
      car.fork = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, material: this.matFork, collisionFilterGroup: G_FORK, collisionFilterMask: G_CAR | G_CONE });
      car.fork.addShape(new CANNON.Box(new CANNON.Vec3(0.55, 0.05, V.fork.d)));
      this.world.addBody(car.fork);
      this.placeFork(car, 0, true);
    }
    if (kind === 'grue') {
      car.hook = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, collisionFilterGroup: 0, collisionFilterMask: 0 });
      car.hook.addShape(new CANNON.Sphere(0.2));
      this.world.addBody(car.hook);
      this.placeHook(car, 0, true);
    }
    this.cars.push(car);
    return car;
  }

  addCone(x, z) {
    const body = new CANNON.Body({ mass: 3, angularDamping: 0.3, linearDamping: 0.1, collisionFilterGroup: G_CONE });
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.2, 0.1, 0.2)), new CANNON.Vec3(0, -0.28, 0));
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.11, 0.25, 0.11)), new CANNON.Vec3(0, 0.05, 0));
    body.position.set(x, 0.38, z);
    this.world.addBody(body);
    this.cones.push({ body });
  }

  // vitesse vers l'avant
  forwardSpeed(car) {
    const f = car.body.quaternion.vmult(new CANNON.Vec3(0, 0, 1));
    return f.dot(car.body.velocity);
  }

  // un corps « cinématique » suit une cible : on lui donne la vitesse qui l'y amène en un pas
  follow(b, pos, quat, h, snap) {
    if (snap) { b.position.copy(pos); b.quaternion.copy(quat); b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); return; }
    b.velocity.set((pos.x - b.position.x) / h, (pos.y - b.position.y) / h, (pos.z - b.position.z) / h);
    // rotation : q = cible * inverse(actuelle) -> axe + angle
    const dq = quat.mult(b.quaternion.inverse());
    if (dq.w < 0) { dq.x = -dq.x; dq.y = -dq.y; dq.z = -dq.z; dq.w = -dq.w; }
    const ang = 2 * Math.acos(Math.min(1, dq.w));
    const s = Math.sqrt(Math.max(0, 1 - dq.w * dq.w));
    if (s < 1e-4) b.angularVelocity.set(0, 0, 0);
    else b.angularVelocity.set((dq.x / s) * ang / h, (dq.y / s) * ang / h, (dq.z / s) * ang / h);
  }

  forkPose(car) {
    const F = car.V.fork, b = car.body;
    const local = new CANNON.Vec3(0, F.y0 + (F.y1 - F.y0) * car.lift, F.z + F.d);
    const pos = b.position.vadd(b.quaternion.vmult(local));
    const tq = new CANNON.Quaternion(); tq.setFromEuler(car.tilt, 0, 0);
    return { pos, quat: b.quaternion.mult(tq) };
  }
  placeFork(car, h, snap = false) { const p = this.forkPose(car); this.follow(car.fork, p.pos, p.quat, h, snap); }

  // bout de la flèche de la grue (repère local)
  boomTip(car) {
    const B = car.V.boom;
    const c = Math.cos(car.boomA) * B.len, y = Math.sin(car.boomA) * B.len;
    // la tourelle tourne autour de l'axe vertical du véhicule (le pivot de la flèche tourne avec elle)
    const r = B.pivot[2] + c;
    return new CANNON.Vec3(Math.sin(car.yawT) * r, B.pivot[1] + y, Math.cos(car.yawT) * r);
  }
  hookPos(car) {
    const b = car.body;
    const tip = b.position.vadd(b.quaternion.vmult(this.boomTip(car)));
    tip.y -= car.cable;
    return tip;
  }
  placeHook(car, h, snap = false) { this.follow(car.hook, this.hookPos(car), new CANNON.Quaternion(), h, snap); }

  // accrocher / décrocher une voiture au crochet
  toggleHook(car) {
    if (car.joint) { this.world.removeConstraint(car.joint); car.joint = null; return 'drop'; }
    const hp = this.hookPos(car);
    let best = null, bd = 2.4;
    for (const c of this.cars) {
      if (c.kind !== 'car') continue;
      const roof = c.body.position.vadd(c.body.quaternion.vmult(new CANNON.Vec3(0, 1.0, -0.2)));
      const d = roof.distanceTo(hp);
      if (d < bd) { bd = d; best = c; }
    }
    if (!best) return 'miss';
    car.joint = new CANNON.PointToPointConstraint(car.hook, new CANNON.Vec3(0, 0, 0), best.body, new CANNON.Vec3(0, 1.0, -0.2), 2e5);
    this.world.addConstraint(car.joint);
    return 'grab';
  }

  drive(car, dt) {
    const { vehicle, V } = car;
    const has = (p) => car.pannes.includes(p);
    let { th, st, br, lift, tilt } = car.input;
    if (this.frozen) { th = 0; br = 1; lift = 0; }
    if (has('inverse')) st = -st;
    // grue en mode « levage » : les stabilisateurs sont sortis, on ne roule plus
    if (car.kind === 'grue' && car.mode) {
      car.yawT += st * dt * 0.6;
      car.boomA = Math.max(V.boom.a0, Math.min(V.boom.a1, car.boomA + th * dt * 0.3));
      const tipY = car.body.position.y + this.boomTip(car).y;
      car.cable = Math.max(0.8, Math.min(tipY - 0.4, car.cable - lift * dt * 1.6));
      th = 0; st = 0; br = 1;
    }
    if (car.kind === 'chariot') {
      car.lift = Math.max(0, Math.min(1, car.lift + lift * dt * 0.38));
      const tt = tilt ? 0.5 : 0;
      car.tilt += Math.sign(tt - car.tilt) * Math.min(Math.abs(tt - car.tilt), dt * 1.2);
    }
    const v = this.forwardSpeed(car);
    let engine = 0, brake = 0;
    car.braking = false; car.reversing = false;
    if (th > 0) {
      if (v < -0.6) { brake = V.brake; car.braking = true; }
      else if (v < V.vmax) engine = V.engine * th * (1 - Math.max(0, v) / (V.vmax * 1.15));
    } else if (th < 0) {
      if (v > 0.6) { brake = V.brake; car.braking = true; }
      else if (!has('arriere') && v > -V.vrev) { engine = V.engine * 0.75 * th; car.reversing = true; }
    } else brake = car.kind === 'remorque' ? 0.3 : car.pushers >= 2 ? 1 : car.kind === 'car' ? 4 : 8; // roue libre : la voiture ralentit doucement (moins quand on la pousse)
    if (br) { brake = V.brake * 1.4; car.braking = true; }
    if (has('moteur') || has('bloquee')) engine = 0;
    if (has('freins')) { brake = Math.min(brake, 0.15); car.braking = false; }
    if (has('bloquee')) brake = 400; // roues bloquées : elle ne roule plus
    // direction : plus douce à haute vitesse, braquage progressif
    const maxSt = V.steer * (1 - Math.min(0.55, Math.abs(v) / 28));
    const target = st * maxSt;
    car.steer += Math.sign(target - car.steer) * Math.min(Math.abs(target - car.steer), dt * 3.2);
    if (V.rearSteer) { vehicle.setSteeringValue(-car.steer, 2); vehicle.setSteeringValue(-car.steer, 3); vehicle.setSteeringValue(0, 0); vehicle.setSteeringValue(0, 1); }
    else { vehicle.setSteeringValue(car.steer, 0); vehicle.setSteeringValue(car.steer, 1); }
    const front = V.rearSteer ? 1 : 0.35, rear = V.rearSteer ? 0 : 1;
    vehicle.applyEngineForce(-engine * rear, 2); vehicle.applyEngineForce(-engine * rear, 3);
    vehicle.applyEngineForce(-engine * front, 0); vehicle.applyEngineForce(-engine * front, 1);
    for (let i = 0; i < 4; i++) vehicle.setBrake(brake * (i < 2 ? 1 : 0.8), i);
  }

  step(dt) {
    const H = 1 / 60;
    this.acc = Math.min(this.acc + dt, H * 4);
    while (this.acc >= H) { this.acc -= H; this.substep(H); }
  }

  substep(h) {
    const now = this.time = (this.time || 0) + h;
    for (const c of this.cars) {
      this.drive(c, h);
      if (c.fork) this.placeFork(c, h);
      if (c.hook) this.placeHook(c, h);
    }
    // poussées des mannequins : il faut être au moins deux pour vraiment pousser
    this.pushes = this.pushes.filter((p) => p.until > now);
    const byTarget = new Map();
    for (const p of this.pushes) {
      const key = p.car != null ? 'c' + p.car : 'k' + p.cone;
      if (!byTarget.has(key)) byTarget.set(key, []);
      byTarget.get(key).push(p);
    }
    for (const c of this.cars) c.pushers = 0;
    for (const [key, list] of byTarget) {
      const isCar = key[0] === 'c';
      const car = isCar ? this.cars.find((c) => c.id === +key.slice(1)) : null;
      const target = isCar ? car?.body : this.cones[+key.slice(1)]?.body;
      if (!target) continue;
      // en solo (aperçu), un mannequin pousse comme deux
      const n = Math.max(new Set(list.map((p) => p.from)).size, this.solo ? 2 : 0);
      let dx = 0, dz = 0, px = 0, pz = 0;
      for (const p of list) { dx += p.dx; dz += p.dz; px += p.px; pz += p.pz; }
      const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len; px /= list.length; pz /= list.length;
      let f;
      if (isCar) {
        car.pushers = n;
        if (car.pannes.includes('bloquee')) continue;
        // on ne pousse pas plus vite qu'on ne court ; un seul mannequin avance à peine
        const along = target.velocity.x * dx + target.velocity.z * dz;
        const per = car.kind === 'car' ? 1300 : 1000;
        f = Math.max(0, n * per - 1000) * Math.max(0, 1 - along / 3.4);
      } else f = 60;
      target.applyForce(new CANNON.Vec3(dx * f, 0, dz * f), new CANNON.Vec3(px - target.position.x, 0.1, pz - target.position.z));
    }
    this.world.step(h);
  }

  push(p) {
    p.until = (this.time || 0) + 0.15;
    this.pushes = this.pushes.filter((q) => !(q.from === p.from && q.car === p.car && q.cone === p.cone));
    this.pushes.push(p);
  }

  // remet un véhicule sur ses roues
  flip(car) {
    const b = car.body;
    const e = new CANNON.Vec3(); b.quaternion.toEuler(e, 'YZX');
    b.position.y += 1.2;
    b.quaternion.setFromEuler(0, e.y, 0);
    b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0);
  }

  // état compact envoyé aux autres joueurs
  snapshot() {
    const r = (n) => Math.round(n * 1000) / 1000;
    const cars = this.cars.map((c) => {
      const b = c.body, p = b.position, q = b.quaternion, v = b.velocity;
      const w = c.vehicle.wheelInfos;
      const fl = (c.braking ? 1 : 0) | (c.reversing ? 2 : 0) | (c.input.horn ? 4 : 0) | (c.input.th ? 8 : 0) | (c.input.lift ? 16 : 0);
      return [r(p.x), r(p.y), r(p.z), r(q.x), r(q.y), r(q.z), r(q.w), r(v.x), r(v.y), r(v.z), r(c.steer),
        r(w[0].suspensionLength), r(w[1].suspensionLength), r(w[2].suspensionLength), r(w[3].suspensionLength),
        r(this.forwardSpeed(c)), fl, r(c.input.th), c.pushers,
        r(c.lift), r(c.kind === 'grue' ? c.yawT : c.tilt), r(c.boomA), r(c.cable), c.joint ? 1 : 0, c.mode];
    });
    const cones = this.cones.map(({ body: b }) => [r(b.position.x), r(b.position.y), r(b.position.z), r(b.quaternion.x), r(b.quaternion.y), r(b.quaternion.z), r(b.quaternion.w)]);
    return { cars, cones };
  }

  // reprendre la partie à partir d'un état reçu (quand on devient l'hôte)
  restore(snap) {
    snap.cars.forEach((s, i) => {
      const c = this.cars[i]; if (!c) return;
      c.body.position.set(s[0], s[1], s[2]); c.body.quaternion.set(s[3], s[4], s[5], s[6]); c.body.velocity.set(s[7], s[8], s[9]);
      c.lift = s[19] || 0;
      if (c.kind === 'grue') { c.yawT = s[20]; c.boomA = s[21]; c.cable = s[22]; c.mode = s[24]; } else c.tilt = s[20] || 0;
      if (c.fork) this.placeFork(c, 0, true);
      if (c.hook) this.placeHook(c, 0, true);
    });
    snap.cones.forEach((s, i) => {
      const c = this.cones[i]; if (!c) return;
      c.body.position.set(s[0], s[1], s[2]); c.body.quaternion.set(s[3], s[4], s[5], s[6]);
    });
  }
}

export { PANNES };
