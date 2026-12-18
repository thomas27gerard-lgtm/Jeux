// Physique (seulement chez l'hôte) : cannon-es, voitures à suspension par rayons (RaycastVehicle).
// Les autres joueurs reçoivent juste les positions (voir game.js).
import * as CANNON from 'cannon-es';
import { baseBoxes, PANNES } from './levels.js';

export const CAR = {
  hx: 0.9, hy: 0.33, hz: 2.05, // carrosserie (demi-tailles)
  wheelR: 0.36, rest: 0.35,
  wheels: [[-0.8, -0.08, 1.32], [0.8, -0.08, 1.32], [-0.8, -0.08, -1.3], [0.8, -0.08, -1.3]], // AVG AVD ARG ARD
  seats: [[0.42, -0.05, 0.0], [-0.42, -0.05, 0.0], [0.42, -0.05, -0.9], [-0.42, -0.05, -0.9]], // hanches ; les yeux sont 0,8 m plus haut,
  mass: 950,
};
const ENGINE = 2300, BRAKE = 28, VMAX = 17, VREV = 6.5, STEER = 0.6;

export class Physics {
  constructor() {
    const w = (this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) }));
    w.broadphase = new CANNON.SAPBroadphase(w);
    w.allowSleep = false;
    w.defaultContactMaterial.friction = 0.25;
    w.defaultContactMaterial.restitution = 0.15;
    w.solver.iterations = 10;
    this.cars = []; this.cones = []; this.statics = [];
    this.pushes = []; // forces de poussée des mannequins
    this.impacts = []; // chocs (pour le son et les secousses)
    for (const b of baseBoxes()) this.addStatic(b);
  }

  addStatic(b) {
    const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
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
    for (const c of this.cars) { c.vehicle.removeFromWorld(this.world); }
    for (const c of this.cones) this.world.removeBody(c.body);
    for (const s of this.levelStatics || []) this.world.removeBody(s);
    this.cars = []; this.cones = []; this.levelStatics = [];
  }

  loadLevel(lvl) {
    this.clearLevel();
    for (const b of lvl.boxes) this.levelStatics.push(this.addStatic(b));
    lvl.cars.forEach((c, i) => this.addCar(i, c));
    lvl.cones.forEach(([x, z]) => this.addCone(x, z));
  }

  addCar(id, spec) {
    const body = new CANNON.Body({ mass: CAR.mass, angularDamping: 0.35, linearDamping: 0.04 });
    body.addShape(new CANNON.Box(new CANNON.Vec3(CAR.hx, CAR.hy, CAR.hz)), new CANNON.Vec3(0, 0.08, 0));
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.78, 0.25, 1.0)), new CANNON.Vec3(0, 0.66, -0.2));
    body.position.set(spec.x, 0.8, spec.z);
    body.quaternion.setFromEuler(0, spec.yaw, 0);
    body.carId = id;
    body.addEventListener('collide', (e) => {
      const imp = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (imp > 2.2) this.impacts.push({ car: id, v: imp, other: e.body.carId ?? (e.body.isStatic ? 's' : 'c') });
    });
    const vehicle = new CANNON.RaycastVehicle({ chassisBody: body, indexRightAxis: 0, indexUpAxis: 1, indexForwardAxis: 2 });
    for (const [x, y, z] of CAR.wheels) {
      vehicle.addWheel({
        radius: CAR.wheelR, directionLocal: new CANNON.Vec3(0, -1, 0), axleLocal: new CANNON.Vec3(-1, 0, 0),
        chassisConnectionPointLocal: new CANNON.Vec3(x, y, z),
        suspensionStiffness: 32, suspensionRestLength: CAR.rest, maxSuspensionTravel: 0.32,
        dampingRelaxation: 2.6, dampingCompression: 3.8, frictionSlip: 2.6, rollInfluence: 0.04,
        maxSuspensionForce: 1e6, useCustomSlidingRotationalSpeed: true, customSlidingRotationalSpeed: -30,
      });
    }
    vehicle.addToWorld(this.world);
    const car = {
      id, body, vehicle, spec, pannes: spec.pannes || [], color: spec.color,
      input: { th: 0, st: 0, br: 0, horn: 0 }, steer: 0, inHole: false, braking: false, reversing: false,
      seats: [0, 0, 0, 0],
    };
    this.cars.push(car);
    return car;
  }

  addCone(x, z) {
    const body = new CANNON.Body({ mass: 3, angularDamping: 0.3, linearDamping: 0.1 });
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.2, 0.1, 0.2)), new CANNON.Vec3(0, -0.28, 0));
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.11, 0.25, 0.11)), new CANNON.Vec3(0, 0.05, 0));
    body.position.set(x, 0.38, z);
    this.world.addBody(body);
    this.cones.push({ body });
  }

  // vitesse vers l'avant de la voiture
  forwardSpeed(car) {
    const f = car.body.quaternion.vmult(new CANNON.Vec3(0, 0, 1));
    return f.dot(car.body.velocity);
  }

  drive(car, dt) {
    const { vehicle } = car;
    const has = (p) => car.pannes.includes(p);
    let { th, st, br } = car.input;
    if (this.frozen) { th = 0; br = 1; }
    if (has('inverse')) st = -st;
    const v = this.forwardSpeed(car);
    let engine = 0, brake = 0;
    car.braking = false; car.reversing = false;
    if (th > 0) {
      if (v < -0.6) { brake = BRAKE; car.braking = true; }
      else if (v < VMAX) engine = ENGINE * th * (1 - Math.max(0, v) / (VMAX * 1.15));
    } else if (th < 0) {
      if (v > 0.6) { brake = BRAKE; car.braking = true; }
      else if (!has('arriere') && v > -VREV) { engine = ENGINE * 0.75 * th; car.reversing = true; }
    } else brake = 1.2; // frein moteur léger
    if (br) { brake = BRAKE * 1.4; car.braking = true; }
    if (has('moteur')) engine = 0;
    if (has('freins')) { brake = Math.min(brake, 0.15); car.braking = false; }
    // direction : plus douce à haute vitesse, braquage progressif
    const maxSt = STEER * (1 - Math.min(0.55, Math.abs(v) / 28));
    const target = st * maxSt;
    car.steer += Math.sign(target - car.steer) * Math.min(Math.abs(target - car.steer), dt * 3.2);
    vehicle.setSteeringValue(car.steer, 0);
    vehicle.setSteeringValue(car.steer, 1);
    vehicle.applyEngineForce(-engine, 2);
    vehicle.applyEngineForce(-engine, 3);
    // un peu de traction avant aussi (plus facile à conduire)
    vehicle.applyEngineForce(-engine * 0.35, 0);
    vehicle.applyEngineForce(-engine * 0.35, 1);
    for (let i = 0; i < 4; i++) vehicle.setBrake(brake * (i < 2 ? 1 : 0.8), i);
  }

  step(dt) {
    const now = this.time = (this.time || 0) + dt;
    for (const c of this.cars) this.drive(c, dt);
    // poussées des mannequins
    this.pushes = this.pushes.filter((p) => p.until > now);
    for (const p of this.pushes) {
      const target = p.car != null ? this.cars.find((c) => c.id === p.car)?.body : this.cones[p.cone]?.body;
      if (!target) continue;
      // on ne pousse pas plus vite qu'on ne court : la force diminue avec la vitesse
      const along = target.velocity.x * p.dx + target.velocity.z * p.dz;
      const f = p.car != null ? 2000 * Math.max(0, 1 - along / 3.2) : 60;
      // le point d'application est relatif au centre de la voiture
      target.applyForce(new CANNON.Vec3(p.dx * f, 0, p.dz * f), new CANNON.Vec3(p.px - target.position.x, 0.1, p.pz - target.position.z));
      target.wakeUp();
    }
    this.world.step(1 / 60, dt, 4);
  }

  push(p) { p.until = (this.time || 0) + 0.15; this.pushes.push(p); }

  // remet une voiture sur ses roues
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
      const fl = (c.braking ? 1 : 0) | (c.reversing ? 2 : 0) | (c.input.horn ? 4 : 0) | (c.input.th ? 8 : 0);
      return [r(p.x), r(p.y), r(p.z), r(q.x), r(q.y), r(q.z), r(q.w), r(v.x), r(v.y), r(v.z), r(c.steer),
        r(w[0].suspensionLength), r(w[1].suspensionLength), r(w[2].suspensionLength), r(w[3].suspensionLength),
        r(this.forwardSpeed(c)), fl, r(c.input.th)];
    });
    const cones = this.cones.map(({ body: b }) => [r(b.position.x), r(b.position.y), r(b.position.z), r(b.quaternion.x), r(b.quaternion.y), r(b.quaternion.z), r(b.quaternion.w)]);
    return { cars, cones };
  }

  // reprendre la partie à partir d'un état reçu (quand on devient l'hôte)
  restore(snap) {
    snap.cars.forEach((s, i) => {
      const c = this.cars[i]; if (!c) return;
      c.body.position.set(s[0], s[1], s[2]); c.body.quaternion.set(s[3], s[4], s[5], s[6]); c.body.velocity.set(s[7], s[8], s[9]);
    });
    snap.cones.forEach((s, i) => {
      const c = this.cones[i]; if (!c) return;
      c.body.position.set(s[0], s[1], s[2]); c.body.quaternion.set(s[3], s[4], s[5], s[6]);
    });
  }
}

export { PANNES };
