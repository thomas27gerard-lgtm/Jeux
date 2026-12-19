// Physique (seulement chez l'hôte) : cannon-es pour les corps et les chocs ; les véhicules roulent avec
// notre propre contrôleur à rayons (vehicle.js, d'après la doc Vehicle Fundamentals).
// Véhicules : voitures d'essai, chariot élévateur (fourches qui montent), mini-grue (crochet).
// Les autres joueurs reçoivent juste les positions (voir game.js).
import * as CANNON from 'cannon-es';
import { baseBoxes, PANNES, ARENA, setArenaMode } from './levels.js';
import { Vehicle } from './vehicle.js';

// Géométrie de chaque type de véhicule (repère local : x à gauche, y en haut, z vers l'avant)
export const VEH = {
  car: {
    hx: 0.9, hy: 0.33, hz: 2.05, wheelR: 0.36, rest: 0.35, mass: 1000, spawnY: 0.8,
    wheels: [[-0.8, -0.08, 1.32], [0.8, -0.08, 1.32], [-0.8, -0.08, -1.3], [0.8, -0.08, -1.3]], // avant D, avant G, arrière D, arrière G
    seats: [[0.42, -0.05, 0.0], [-0.42, -0.05, 0.0], [0.42, -0.05, -0.9], [-0.42, -0.05, -0.9]], // hanches ; les yeux sont 0,8 m plus haut
    top: 1.06, vmax: 21,
    // propulsion, petit 4 cylindres nerveux, boîte auto 4 rapports courts (l'arène est petite)
    grip: 1.2, drive: [0, 1], brakeShare: [1, 0.6], brakeTorque: 2600, handbrake: 4500, antiRoll: 9000, turningCircle: 10.4,
    comHeight: 0.7, tireHeight: 0.42, dragArea: 0.64,
    engine: { torque: 118, idle: 900, max: 7000, brake: 28, inertia: 0.12, gears: [3.6, 2.15, 1.5, 1.12], reverse: 3.4, final: 10.3, shiftUp: 6300, shiftDown: 3000 },
  },
  // chariot élévateur (proportions du modèle forklift_001 agrandi 1,1 fois)
  chariot: {
    hx: 0.86, hy: 0.42, hz: 1.3, wheelR: 0.33, rest: 0.22, mass: 2600, spawnY: 0.75, model: { scale: 1.1, y: -0.67, z: -0.09 },
    wheels: [[-0.62, -0.2, 0.85], [0.62, -0.2, 0.85], [-0.62, -0.2, -0.9], [0.62, -0.2, -0.9]],
    seats: [[0, 0.3, -0.35]],
    vmax: 6, rearSteer: true, top: 2.6,
    // électrique, roues arrière directrices (le centre de rotation est sur l'essieu avant)
    grip: 1.0, drive: [1, 0], brakeShare: [1, 1], brakeTorque: 5000, handbrake: 0, antiRoll: 60000, turningCircle: 5.2, turnCenter: 0.85,
    comHeight: 0.75, tireHeight: 0.4, dragArea: 1.6,
    motor: { torque: 160, power: 14, ratio: 14, maxRpm: 9000, inertia: 0.04, limit: 21 },
    fork: { z: 1.5, y0: -0.5, y1: 1.5, d: 0.8 }, // fourches : début à l'avant, hauteur basse / haute, demi-longueur
  },
  // mini-grue sur roues (proportions du modèle shortbase_crane_001)
  grue: {
    hx: 1.55, hy: 0.6, hz: 3.4, wheelR: 0.78, rest: 0.3, mass: 7000, spawnY: 1.45, model: { scale: 1, y: -1.25, z: 0 },
    wheels: [[-1.56, -0.2, 2.14], [1.56, -0.2, 2.14], [-1.56, -0.2, -2.14], [1.56, -0.2, -2.14]],
    seats: [[0.95, 0.55, -0.6]],
    vmax: 6, top: 2.4, wheelMass: 120,
    grip: 0.9, drive: [1, 1], brakeShare: [1, 1], brakeTorque: 30000, handbrake: 0, antiRoll: 150000, turningCircle: 20,
    comHeight: 1.2, tireHeight: 0.8, dragArea: 4,
    motor: { torque: 420, power: 70, ratio: 26, maxRpm: 6000, inertia: 0.3, limit: 21 },
    boom: { pivot: [0, 1.64, -1.26], len: 9.8, a0: 0.05, a1: 1.15 }, // flèche : pivot, longueur, angle mini / maxi
  },
  // remorque (tirée par une voiture, 4 petites roues au milieu)
  remorque: {
    hx: 0.85, hy: 0.3, hz: 1.35, wheelR: 0.32, rest: 0.25, mass: 350, spawnY: 0.7,
    wheels: [[-0.95, -0.1, 0.32], [0.95, -0.1, 0.32], [-0.95, -0.1, -0.32], [0.95, -0.1, -0.32]],
    seats: [], vmax: 0, top: 0.9, bar: 1.0, wheelMass: 12,
    grip: 1.1, drive: [0, 0], brakeShare: [1, 1], brakeTorque: 0, handbrake: 0, antiRoll: 4000, turningCircle: 1e6, turnCenter: 0,
    comHeight: 0.6, tireHeight: 0.45, dragArea: 0.8,
  },
};
export const CAR = VEH.car;

// poussée selon le nombre de mannequins : [force (N), vitesse maxi (m/s)]
const PUSH = [[0, 1], [250, 1], [1900, 3.0], [4800, 5.2], [6800, 6.2]];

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
    // mode Boucle : usure des voitures, bonus des cartes, enregistrement / rejeu des manches
    this.wear = false; this.wearMax = 2; this.mods = { dmg: 1, power: 1, push: 1 };
    this.mt = 0; this.recCar = null; this.rec = null;
    this.slotOf = () => 0;
    this.ghostDead = () => false;
    this.buildBase();
  }

  buildBase() {
    for (const b of this.baseBodies || []) this.world.removeBody(b);
    this.baseBodies = baseBoxes().map((b) => this.addStatic(b));
    this.baseMode = ARENA.mode;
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
      this.world.removeBody(c.body);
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
    setArenaMode(lvl.arena || 'lab');
    if (this.baseMode !== ARENA.mode) this.buildBase();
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
      mass: V.mass, angularDamping: 0.08, linearDamping: 0.005, material: isCar ? this.matCar : undefined,
      collisionFilterGroup: isCar ? G_CAR : G_ENGIN, collisionFilterMask: isCar ? -1 : (G_CAR | G_ENGIN | G_STATIC | G_CONE),
    });
    if (isCar) {
      // caisse (bas un peu remonté : le nez ne se plante pas dans un tremplin) + habitacle
      body.addShape(new CANNON.Box(new CANNON.Vec3(V.hx, 0.28, V.hz)), new CANNON.Vec3(0, 0.13, 0));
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
    this.world.addBody(body);
    const veh = new Vehicle(this.world, body, V, this.ice ? 0.3 : 1);
    const car = {
      id, kind, V, body, veh, spec, pannes: spec.pannes || [], color: spec.color,
      input: { th: 0, st: 0, br: 0, horn: 0, lift: 0, tilt: 0 }, steer: 0, braking: false, reversing: false,
      seats: V.seats.map(() => 0), pushers: 0,
      lift: 0, tilt: 0, // chariot
      yawT: 0, boomA: 0.35, cable: 3, mode: 0, // grue
    };
    // dégâts par zone : avant, arrière, gauche, droite, toit (0 = neuve, 1 = épave)
    if (isCar) {
      car.dmg = spec.dmg ? [...spec.dmg] : [0, 0, 0, 0, 0];
      car.stage = 0;
      this.applyWear(car);
      body.addEventListener('collide', (e) => this.onCrash(car, e));
    }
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

  onCrash(car, e) {
    const other = e.body, ct = e.contact;
    // voiture rejouée qui suit son trajet enregistré : un choc déjà enregistré ne compte pas,
    // mais un choc avec quelque chose de « vivant » la libère (elle redevient une voiture normale)
    if (car.follow) {
      const oc = this.cars.find((c) => c.body === other);
      if (other.type === CANNON.Body.STATIC || (oc && oc.follow)) return;
      car.follow = false;
    }
    if (e.body.type !== CANNON.Body.STATIC) { const oc = this.cars.find((c) => c.body === other); if (oc && oc.follow) { oc.follow = false; } }
    if (other.mass > 0 && other.mass < 60) return; // un cône ne cabosse pas une voiture
    const impact = Math.abs(ct.getImpactVelocityAlongNormal());
    if (impact < 3.5) return;
    const r = ct.bi === car.body ? ct.ri : ct.rj;
    const l = car.body.quaternion.inverse().vmult(r);
    if (l.y < -0.12 && Math.abs(l.z) < car.V.hz * 0.7) return; // atterrissage sur le ventre : pas de bosse
    const zone = l.y > 0.5 ? 4 : Math.abs(l.z) > car.V.hz * 0.55 ? (l.z > 0 ? 0 : 1) : (l.x > 0 ? 2 : 3);
    const add = Math.min(0.7, (impact - 3.5) * 0.085) * this.mods.dmg;
    car.dmg[zone] = Math.min(1, car.dmg[zone] + add);
    car.lastCrash = { zone, impact };
    this.applyWear(car);
  }

  // un gros choc à l'avant fatigue le moteur. Mode Boucle : la voiture s'use par étapes
  //  1 = moteur HS (il faut la pousser à 2), 2 = roue arrachée (seule la grue peut la porter)
  applyWear(car) {
    const d = car.dmg;
    car.veh.power = (1 - 0.45 * d[0]) * this.mods.power * (car.flat ? 0.6 : 1);
    if (!this.wear) return;
    const total = d.reduce((a, b) => a + b, 0);
    const stage = Math.min(this.wearMax, total >= 3.0 ? 2 : d[0] >= 0.75 || total >= 1.6 ? 1 : 0);
    if (stage <= car.stage) return;
    car.stage = stage;
    const base = car.spec.pannes || [];
    car.pannes = [...base, ...(stage >= 1 && !base.includes('moteur') ? ['moteur'] : []), ...(stage >= 2 ? ['bloquee'] : [])];
    car.stageUp = stage;
  }
  health(car) { return car.dmg ? Math.max(0, 1 - car.dmg.reduce((a, b) => a + b, 0) / 3) : 1; }

  // explosion (roquette, mine) : projette les voitures et les cônes, et cabosse
  explode(x, y, z, R = 7, F = 9000) {
    const c0 = new CANNON.Vec3(x, y, z);
    for (const car of this.cars) {
      const b = car.body, d = b.position.distanceTo(c0);
      if (d > R) continue;
      car.follow = false;
      const k = 1 - d / R;
      const dir = b.position.vsub(c0); dir.y = Math.max(0, dir.y) + 1.4; dir.normalize();
      b.applyImpulse(dir.scale(F * k), dir.scale(-0.3));
      b.angularVelocity.x += (Math.random() - 0.5) * 3 * k; b.angularVelocity.z += (Math.random() - 0.5) * 3 * k;
      if (car.dmg) {
        const l = b.quaternion.inverse().vmult(c0.vsub(b.position));
        const zone = Math.abs(l.z) > Math.abs(l.x) * 1.6 ? (l.z > 0 ? 0 : 1) : (l.x > 0 ? 2 : 3);
        car.dmg[zone] = Math.min(1, car.dmg[zone] + 0.35 * k * this.mods.dmg);
        this.applyWear(car);
      }
    }
    for (const c of this.cones) {
      const b = c.body, d = b.position.distanceTo(c0); if (d > R) continue;
      const dir = b.position.vsub(c0); dir.y += 1; dir.normalize(); b.applyImpulse(dir.scale(40 * (1 - d / R)));
    }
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
    best.follow = false;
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
    if (car.flat) st = Math.max(-1, Math.min(1, st + (car.flat % 2 ? -0.28 : 0.28))); // pneu crevé : la voiture tire d'un côté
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
    const veh = car.veh;
    // effets des objets (Crash-Duel) : rayon de glace, klaxon IEM, turbo
    const E = (car.fx ||= { ice: 0, emp: 0, turbo: 0 });
    for (const k in E) E[k] = Math.max(0, E[k] - dt);
    veh.surface = (this.ice ? 0.3 : 1) * (E.ice > 0 ? 0.3 : 1);
    if (E.turbo > 0) {
      const f = car.body.quaternion.vmult(new CANNON.Vec3(0, 0, 5200 * (th >= 0 ? 1 : 0.3)));
      car.body.applyForce(f, car.body.position);
    }
    const driver = car.kind !== 'remorque' && !!(car.seats[0] || (car.ghost && car.ghost[0]));
    const pushed = car.pushers >= 2;
    // frein à main (Espace) ; en auto-école, Espace est la pédale de frein (double commande)
    const footBrake = car.spec.ecole || car.kind !== 'car' || this.frozen ? br : 0;
    const hand = car.kind === 'car' && !car.spec.ecole && !this.frozen ? br : 0;
    // roue libre : une voiture qu'on ne conduit pas ralentit doucement et reste en place à l'arrêt (sauf si on la pousse à 2+)
    const idleBrake = th === 0 && !footBrake && !hand && !pushed ? (car.kind === 'remorque' ? 0 : car.kind === 'car' ? 70 : 600) : 0;
    veh.simulate({
      th, brake: footBrake, hand, steer: st, idleBrake,
      neutral: !driver, noReverse: has('arriere'), noDrive: has('moteur') || has('bloquee') || E.emp > 0,
      noBrakes: has('freins'), locked: has('bloquee'),
    }, dt);
    const v = veh.speedForward;
    car.braking = veh.brake > 0.05 || hand > 0;
    car.reversing = veh.gear < 0 && (th < 0 || v < -0.3);
    car.steer = V.rearSteer ? -veh.rearSteer() : veh.frontSteer();
  }

  step(dt) {
    const H = 1 / 60;
    this.acc = Math.min(this.acc + dt, H * 4);
    while (this.acc >= H) { this.acc -= H; this.substep(H); }
  }

  substep(h) {
    const now = this.time = (this.time || 0) + h;
    if (!this.frozen) { this.mt += h; this.replay(); this.record(); }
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
        // un seul mannequin ne la bouge pas ; à 2 elle avance, à 3 c'est un vrai coup de boost, à 4 elle file
        const along = target.velocity.x * dx + target.velocity.z * dz;
        const k = Math.min(n, PUSH.length - 1);
        const [force, vmax] = PUSH[k];
        f = force * this.mods.push * (car.kind === 'car' ? 1 : car.kind === 'remorque' ? 0.6 : 1.6) * Math.max(0, 1 - along / (vmax * (this.mods.push > 1 ? 1.2 : 1)));
      } else f = 60;
      target.applyForce(new CANNON.Vec3(dx * f, 0, dz * f), new CANNON.Vec3(px - target.position.x, 0.1, pz - target.position.z));
    }
    this.world.step(h);
    if (!this.frozen) this.followStep();
  }

  // voitures rejouées : tant que rien de « vivant » ne les touche, elles suivent exactement
  // leur trajet enregistré (position, rotation, vitesse : elles gardent leur élan)
  followStep() {
    for (const c of this.cars) {
      const F = c.rec?.pose; if (!c.follow || !F || !F.length) continue;
      if (c.seats[0]) { c.follow = false; continue; }
      const P = (c.rp ||= { i: 0, j: 0, k: 0 }); P.p ||= 0;
      while (P.p < F.length - 2 && F[P.p + 1][0] <= this.mt) P.p++;
      const a = F[P.p], b = F[Math.min(P.p + 1, F.length - 1)];
      if (this.mt > F[F.length - 1][0]) { c.follow = false; continue; }
      const k = b[0] > a[0] ? Math.min(1, Math.max(0, (this.mt - a[0]) / (b[0] - a[0]))) : 0;
      const L = (i) => a[i] + (b[i] - a[i]) * k;
      const B = c.body;
      B.position.set(L(1), L(2), L(3));
      const qa = new CANNON.Quaternion(a[4], a[5], a[6], a[7]), qb = new CANNON.Quaternion(b[4], b[5], b[6], b[7]);
      qa.slerp(qb, k, B.quaternion);
      B.velocity.set(L(8), L(9), L(10));
      B.angularVelocity.set(L(11), L(12), L(13));
    }
  }

  // ----- mode Boucle : enregistrer la manche en cours, rejouer les précédentes -----
  // on enregistre les commandes (pas les positions) : une voiture rejouée peut donc être déviée
  record() {
    const c = this.recCar, R = this.rec; if (!c || !R) return;
    const I = c.input, key = `${I.th},${I.st},${I.br},${I.horn},${I.lift || 0}`;
    if (key !== R.lastInp) { R.lastInp = key; R.inp.push([this.mt, I.th, I.st, I.br, I.horn, I.lift || 0]); }
    const seats = c.seats.map((id) => (id ? this.slotOf(id) + 1 : 0)), sk = seats.join(',');
    if (sk !== R.lastSeats) { R.lastSeats = sk; R.seats.push([this.mt, seats]); }
    // position, rotation et vitesse 10 fois par seconde
    if (!R.pose.length || this.mt - R.pose[R.pose.length - 1][0] >= 0.1 - 1e-6) {
      const B = c.body, p = B.position, q = B.quaternion, v = B.velocity, w = B.angularVelocity, r = (x) => Math.round(x * 1000) / 1000;
      R.pose.push([r(this.mt), r(p.x), r(p.y), r(p.z), r(q.x), r(q.y), r(q.z), r(q.w), r(v.x), r(v.y), r(v.z), r(w.x), r(w.y), r(w.z)]);
    }
  }
  replay() {
    for (const c of this.cars) {
      const R = c.rec; if (!R) continue;
      const P = (c.rp ||= { i: 0, j: 0, k: 0 });
      while (P.k < R.seats.length && R.seats[P.k][0] <= this.mt) c.ghost = R.seats[P.k++][1];
      // un vrai mannequin au volant reprend la main
      while (P.i < R.inp.length && R.inp[P.i][0] <= this.mt) {
        const [, th, st, br, horn, lift] = R.inp[P.i++];
        if (!c.seats[0]) c.input = { th, st, br, horn, lift, tilt: 0 };
      }
      if (c.seats[0] && c.ghost) c.ghost = c.ghost.map((g, i) => (c.seats[i] ? 0 : g));
      while (P.j < R.push.length && R.push[P.j][0] <= this.mt) {
        const [, from, lx, lz, ldx, ldz] = R.push[P.j++];
        if (this.ghostDead(c.id, from)) continue;
        const b = c.body, w = b.position.vadd(b.quaternion.vmult(new CANNON.Vec3(lx, 0, lz))), d = b.quaternion.vmult(new CANNON.Vec3(ldx, 0, ldz));
        this.push({ car: c.id, from: `g${c.id}_${from}`, px: w.x, pz: w.z, dx: d.x, dz: d.z, ghost: true });
      }
    }
  }

  push(p) {
    if (this.rec && this.recCar && p.car === this.recCar.id && !p.ghost && !this.frozen) {
      const b = this.recCar.body, qi = b.quaternion.inverse();
      const l = qi.vmult(new CANNON.Vec3(p.px - b.position.x, 0, p.pz - b.position.z)), d = qi.vmult(new CANNON.Vec3(p.dx, 0, p.dz));
      const R = this.rec, r3 = (v) => Math.round(v * 1000) / 1000;
      const last = R.push[R.push.length - 1];
      const slot = this.slotOf(p.from);
      if (!last || last[1] !== slot || this.mt - last[0] > 0.05) R.push.push([this.mt, slot, r3(l.x), r3(l.z), r3(d.x), r3(d.z)]);
    }
    if (!p.ghost && p.car != null) { const c = this.cars.find((x) => x.id === p.car); if (c && c.follow) c.follow = false; }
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
    car.veh.reset();
  }

  // état compact envoyé aux autres joueurs
  snapshot() {
    const r = (n) => Math.round(n * 1000) / 1000;
    const cars = this.cars.map((c) => {
      const b = c.body, p = b.position, q = b.quaternion, v = b.velocity;
      const w = c.veh.wheels;
      const fl = (c.braking ? 1 : 0) | (c.reversing ? 2 : 0) | (c.input.horn ? 4 : 0) | (c.input.th ? 8 : 0) | (c.input.lift ? 16 : 0);
      return [r(p.x), r(p.y), r(p.z), r(q.x), r(q.y), r(q.z), r(q.w), r(v.x), r(v.y), r(v.z), r(c.steer),
        r(w[0].springLength), r(w[1].springLength), r(w[2].springLength), r(w[3].springLength),
        r(this.forwardSpeed(c)), fl, r(c.input.th), c.pushers,
        r(c.lift), r(c.kind === 'grue' ? c.yawT : c.tilt), r(c.boomA), r(c.cable), c.joint ? 1 : 0, c.mode,
        Math.round(c.veh.rpm), c.veh.gear, Math.round(Math.min(9.9, c.veh.skid()) * 10) / 10, r(c.veh.throttle), c.dmg ? c.dmg.map((d) => Math.round(d * 100) / 100) : 0,
        c.stage || 0, c.ghost && c.ghost.some(Boolean) ? c.ghost : 0, c.flat || 0];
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
      if (c.dmg && Array.isArray(s[29])) { c.dmg = [...s[29]]; this.applyWear(c); }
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
