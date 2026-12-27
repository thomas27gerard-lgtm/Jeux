// Physique (seulement chez l'hôte) : cannon-es pour les corps et les chocs ; les véhicules roulent avec
// notre propre contrôleur à rayons (vehicle.js, d'après la doc Vehicle Fundamentals).
// Véhicules : voitures d'essai, chariot élévateur (fourches qui montent), mini-grue (crochet).
// Les autres joueurs reçoivent juste les positions (voir game.js).
import * as CANNON from 'cannon-es';
import { baseBoxes, PANNES, ARENA, setArenaMode, HOLE, inHole } from './levels.js';
import { PROPS, hullData } from './props.js';
import { Vehicle } from './vehicle.js';
import { typedV, CAR_TYPES } from './cartypes.js';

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
    // voiture de cascade : gros moteur et longue boîte 5 rapports (jusqu'à ~180 km/h sur la piste)
    engine: { torque: 310, idle: 900, max: 7000, brake: 30, inertia: 0.12, gears: [3.2, 2.05, 1.5, 1.16, 0.93], reverse: 3.4, final: 5.8, shiftUp: 6300, shiftDown: 3200 },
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
    motor: { torque: 220, power: 32, ratio: 14, maxRpm: 9000, inertia: 0.04, limit: 42 }, // plus rapide (carte en circuit)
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
    motor: { torque: 560, power: 140, ratio: 26, maxRpm: 6000, inertia: 0.3, limit: 40 },
    boom: { pivot: [0, 1.64, -1.26], len: 9.8, a0: 0.05, a1: 1.15 }, // flèche : pivot, longueur, angle mini / maxi
  },
  // rouleau compresseur : gros cylindre à l'avant (les roues avant), lent et très lourd ; il aplatit les voitures
  rouleau: {
    hx: 1.05, hy: 0.45, hz: 2.1, wheelR: 0.62, rest: 0.2, mass: 9000, spawnY: 1.25, drum: { z: 1.45, w: 2.2 },
    rayMask: 8, // le cylindre roule sur le sol, il passe par-dessus la crêpe sans la catapulter (8 = décor fixe)
    wheels: [[-0.75, -0.25, 1.45], [0.75, -0.25, 1.45], [-0.9, -0.25, -1.35], [0.9, -0.25, -1.35]],
    seats: [[0, 0.75, -0.55]],
    vmax: 4, top: 2.7, wheelMass: 200,
    grip: 1.1, drive: [1, 1], brakeShare: [1, 1], brakeTorque: 40000, handbrake: 0, antiRoll: 150000, turningCircle: 11,
    comHeight: 1.0, tireHeight: 0.62, dragArea: 3,
    motor: { torque: 900, power: 120, ratio: 30, maxRpm: 5000, inertia: 0.3, limit: 16 },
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

// structures (tremplins, dos d'âne...) : soudées au sol sur une grille, seule la grue les déplace
const GRID = 0.5, YAW_STEP = Math.PI / 12;
const G_CAR = 1, G_ENGIN = 2, G_FORK = 4, G_STATIC = 8, G_CONE = 16, G_PROP = 32;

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
    this.props = []; this.events = []; this.booms = []; this.take = false; this.lockStunt = false;
    this.resetStats();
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
    const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, collisionFilterGroup: G_STATIC, collisionFilterMask: G_CAR | G_ENGIN | G_CONE | G_PROP });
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
    for (const pr of this.props || []) { if (pr.body) this.world.removeBody(pr.body); if (pr.joint) this.world.removeConstraint(pr.joint); }
    this.cars = []; this.cones = []; this.levelStatics = []; this.pushes = []; this.props = []; this.events = []; this.booms = [];
    this.resetStats();
  }

  loadLevel(lvl) {
    this.clearLevel();
    setArenaMode(lvl.arena || 'aero');
    if (this.baseMode !== ARENA.mode) this.buildBase();
    for (const b of lvl.boxes) this.levelStatics.push(this.addStatic(b));
    this.ice = !!lvl.ice;
    this.wear = !!lvl.wear; // modes du labo : les dégâts s'aggravent (moteur HS, roue arrachée)
    lvl.cars.forEach((c, i) => this.addCar(i, c));
    // remorques : attelées à leur voiture
    for (const t of this.cars) {
      if (t.kind !== 'remorque' || t.spec.tow == null) continue;
      const c = this.cars[t.spec.tow];
      const j = new CANNON.PointToPointConstraint(c.body, new CANNON.Vec3(0, -0.05, -c.V.hz - 0.2), t.body, new CANNON.Vec3(0, -0.05, t.V.hz + t.V.bar), 1e6);
      j.collideConnected = false;
      this.world.addConstraint(j); t.hitch = j;
    }
    (lvl.cones || []).forEach(([x, z]) => this.addCone(x, z));
    (lvl.propList || []).forEach((sp, i) => this.addProp(i, sp));
  }

  addCar(id, spec) {
    const kind = spec.kind || 'car';
    const V = kind === 'car' ? typedV(spec.type) : VEH[kind];
    const isCar = kind === 'car';
    const SH = V.shape || { sx: 1, sy: 1, sz: 1 };
    const body = new CANNON.Body({
      mass: V.mass, angularDamping: 0.08, linearDamping: 0.005, material: isCar ? this.matCar : undefined,
      collisionFilterGroup: isCar ? G_CAR : G_ENGIN, collisionFilterMask: isCar ? -1 : (G_CAR | G_ENGIN | G_STATIC | G_CONE | G_PROP),
    });
    if (isCar) {
      // caisse (bas un peu remonté : le nez ne se plante pas dans un tremplin) + habitacle
      body.addShape(new CANNON.Box(new CANNON.Vec3(V.hx, 0.28 * SH.sy, V.hz)), new CANNON.Vec3(0, 0.13 * SH.sy, 0));
      body.addShape(new CANNON.Box(new CANNON.Vec3(0.78 * SH.sx, 0.25 * SH.sy, 1.0 * SH.sz)), new CANNON.Vec3(0, 0.66 * SH.sy, -0.2 * SH.sz));
    } else if (kind === 'chariot') {
      body.addShape(new CANNON.Box(new CANNON.Vec3(V.hx, V.hy, V.hz)), new CANNON.Vec3(0, 0.12, 0));
      body.addShape(new CANNON.Box(new CANNON.Vec3(0.8, 0.06, 0.8)), new CANNON.Vec3(0, 2.55, -0.3)); // toit de protection
      body.addShape(new CANNON.Box(new CANNON.Vec3(0.55, 1.4, 0.08)), new CANNON.Vec3(0, 1.0, V.hz + 0.02)); // mât
    } else if (kind === 'rouleau') {
      body.addShape(new CANNON.Box(new CANNON.Vec3(V.hx, V.hy, 1.2)), new CANNON.Vec3(0, 0.15, -0.8)); // châssis (derrière le cylindre)
      body.addShape(new CANNON.Box(new CANNON.Vec3(0.75, 0.6, 0.6)), new CANNON.Vec3(0, 1.1, -0.7)); // cabine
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
      tr: { air: 0, roll: 0, pitch: 0, spin: 0, spinT: 0, takeoff: null, crashT: 0, hit: new Set(), inHole: false, fuel: spec.rocket || CAR_TYPES[spec.type]?.rocket ? 3 : 0, boostT: 0, rocketOn: 0, jumpT: 0 },
    };
    // dégâts par zone : avant, arrière, gauche, droite, toit (0 = neuve, 1 = épave)
    if (isCar) {
      car.dmg = spec.dmg ? [...spec.dmg] : [0, 0, 0, 0, 0];
      car.flat = spec.flat || 0;
      car.stage = 0;
      this.applyWear(car);
      body.addEventListener('collide', (e) => this.onCrash(car, e));
    }
    if (kind === 'chariot') {
      car.fork = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, material: this.matFork, collisionFilterGroup: G_FORK, collisionFilterMask: G_CAR | G_CONE | G_PROP });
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
    this.scoreCrash(car, other, Math.abs(ct.getImpactVelocityAlongNormal()), ct);
    if (car.spec.tank) return; // le char est blindé
    if (this.rehearse && car.spec.stunt) return; // essai à blanc pendant la préparation : la voiture ne s'abîme pas : ses dégâts sont gérés par le mode Tank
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
  // rouleau compresseur : le cylindre avant qui touche une voiture l'aplatit (crêpe de 30 cm de haut)
  rollerCrush() {
    for (const r of this.cars) {
      if (r.kind !== 'rouleau' || Math.abs(this.forwardSpeed(r)) < 0.3) continue;
      const D = r.V.drum, drum = r.body.position.vadd(r.body.quaternion.vmult(new CANNON.Vec3(0, -0.2, D.z)));
      for (const c of this.cars) {
        if (c.kind !== 'car' || c.squash || c.done) continue;
        const l = c.body.quaternion.inverse().vmult(drum.vsub(c.body.position));
        if (Math.abs(l.x) < c.V.hx + 0.5 && Math.abs(l.z) < c.V.hz + 0.65 && Math.abs(l.y) < 1.6) this.squashCar(c);
      }
    }
  }
  squashCar(c, quiet = false) {
    c.squash = 1;
    const b = c.body;
    while (b.shapes.length) b.removeShape(b.shapes[0]);
    b.addShape(new CANNON.Box(new CANNON.Vec3(c.V.hx, 0.1, c.V.hz)));
    b.updateMassProperties(); b.aabbNeedsUpdate = true;
    // roues écrasées : toutes petites, la voiture roule au ras du sol
    for (const w of c.veh.wheels) { w.radius = 0.12; w.travel = 0.07; w.mount.y = -0.02; w.inertia = 0.5 * 20 * 0.12 * 0.12; }
    c.veh.k = (c.V.mass / 4) * 4 * 9.81 / 0.07; c.veh.c = 2 * 0.5 * Math.sqrt(c.veh.k * c.V.mass / 4);
    if (c.dmg) c.dmg[4] = 1; // toit enfoncé (sans mettre la voiture en panne)
    b.position.y = Math.min(b.position.y, 0.3); b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0);
    b.quaternion.setFromEuler(0, this.yawOf(b), 0);
    if (quiet) return;
    const ids = c.seats.filter(Boolean);
    if (ids.length && !c.ejectReq) c.ejectReq = ids; // les mannequins sont éjectés (on ne reste pas dans une crêpe)
    this.booms.push({ crush: 1, x: b.position.x, y: 0.3, z: b.position.z });
    this.ev(300, 'APLATIE !', c);
  }
  // essai à blanc : la voiture de cascade revient à son départ, comme neuve
  resetCar(c) {
    const b = c.body, sp = c.spec;
    b.position.set(sp.x, c.V.spawnY, sp.z); b.quaternion.setFromEuler(0, sp.yaw, 0);
    b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0);
    if (c.dmg) { c.dmg = sp.dmg ? [...sp.dmg] : [0, 0, 0, 0, 0]; c.flat = sp.flat || 0; c.stage = 0; this.applyWear(c); }
    Object.assign(c.tr, { air: 0, roll: 0, pitch: 0, spin: 0, takeoff: null, crashT: 0, hit: new Set(), inHole: false, boostT: 0, bumped: false, v150: false, v200: false, slick: 0 });
    if (c.tr.fuel != null && (sp.rocket || CAR_TYPES[sp.type]?.rocket)) c.tr.fuel = 3;
    c.ejectReq = null; c.ejectSent = false; c.robot = false;
  }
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
      if (car.dmg && !car.spec.tank) {
        const l = b.quaternion.inverse().vmult(c0.vsub(b.position));
        const zone = Math.abs(l.z) > Math.abs(l.x) * 1.6 ? (l.z > 0 ? 0 : 1) : (l.x > 0 ? 2 : 3);
        car.dmg[zone] = Math.min(1, car.dmg[zone] + 0.35 * k * this.mods.dmg);
        this.applyWear(car);
      }
    }
    for (const pr of this.props) {
      if (!pr.body || pr.dead || pr.body.type !== CANNON.Body.DYNAMIC) continue;
      const b = pr.body, d = b.position.distanceTo(c0); if (d > R) continue;
      if (pr.type === 'baril') { this.armBarrel(pr, 0.12 + Math.random() * 0.1); continue; }
      const dir = b.position.vsub(c0); dir.y = Math.max(0, dir.y) + 1; dir.normalize();
      b.applyImpulse(dir.scale(b.mass * 14 * (1 - d / R)));
      b.angularVelocity.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
      if (pr.type === 'carton' && !pr.hit) { pr.hit = true; this.stats.cartons++; this.ev(20, 'CARTON', null, pr.body.position); }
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
    if (car.craneProp) { this.releaseCrane(car); return 'drop'; }
    if (car.joint) { this.world.removeConstraint(car.joint); car.joint = null; car.jointProp = null; car.jointCar = null; return 'drop'; }
    const hp = this.hookPos(car);
    let best = null, bd = 2.4;
    for (const c of this.cars) {
      if (c.kind !== 'car' && c.kind !== 'chariot') continue; // la grue soulève aussi le chariot élévateur (par son toit)
      const roof = c.body.position.vadd(c.body.quaternion.vmult(new CANNON.Vec3(0, c.kind === 'chariot' ? 2.6 : 1.0, c.kind === 'chariot' ? -0.3 : -0.2)));
      const d = roof.distanceTo(hp);
      if (d < bd) { bd = d; best = c; }
    }
    // les accessoires aussi (tremplins, barils, cartons...)
    let bestP = null;
    for (const pr of this.props) {
      if (!pr.body || pr.dead || pr.holder || pr.craned) continue;
      if (pr.P.big ? this.take : pr.body.type === CANNON.Body.STATIC) continue;
      const top = pr.body.position.vadd(pr.body.quaternion.vmult(new CANNON.Vec3(0, pr.P.box ? pr.P.box[1] : pr.P.top * 0.6, 0)));
      const d = top.distanceTo(hp);
      if (d < bd) { bd = d; bestP = pr; }
    }
    if (bestP && bestP.P.big) {
      const b = bestP.body;
      car.craneProp = bestP; bestP.craned = car; bestP.hangYaw = this.yawOf(b);
      b.type = CANNON.Body.KINEMATIC; b.mass = 0; b.updateMassProperties();
      b.collisionFilterMask = G_CAR | G_PROP | G_CONE;
      return 'grab';
    }
    if (bestP) {
      const P = bestP.P;
      car.joint = new CANNON.PointToPointConstraint(car.hook, new CANNON.Vec3(0, 0, 0), bestP.body, new CANNON.Vec3(0, P.box ? P.box[1] : P.top * 0.6, 0), 1e5);
      this.world.addConstraint(car.joint); car.jointProp = bestP;
      return 'grab';
    }
    if (!best) return 'miss';
    best.follow = false;
    const ch = best.kind === 'chariot';
    car.joint = new CANNON.PointToPointConstraint(car.hook, new CANNON.Vec3(0, 0, 0), best.body, new CANNON.Vec3(0, ch ? 2.6 : 1.0, ch ? -0.3 : -0.2), ch ? 4e5 : 2e5);
    this.world.addConstraint(car.joint);
    car.jointCar = best;
    return 'grab';
  }

  drive(car, dt) {
    const { vehicle, V } = car;
    const has = (p) => car.pannes.includes(p);
    let { th, st, br, lift, tilt } = car.input;
    if (this.frozen) { th = 0; br = 1; lift = 0; }
    // préparation : les voitures de cascade attendent le « Action ! » (frein serré)
    if (this.lockStunt && (car.spec.stunt || car.spec.team != null || car.spec.coop)) { th = 0; br = 1; }
    // pilote automatique (course de chars en solo)
    else if (car.ai && !car.seats[0]) { const o = car.ai(car, dt); th = o.th; st = o.st; br = 0; if (car.wantFlip) { car.wantFlip = false; this.flip(car); } }
    // prise sans conducteur : le robot cascadeur fonce tout droit
    if (this.take && car.spec.stunt && !car.seats[0] && car.robot) {
      th = 1; br = 0;
      const f = car.body.quaternion.vmult(new CANNON.Vec3(0, 0, 1));
      let e = Math.atan2(f.x, f.z) - car.spec.yaw; e = Math.atan2(Math.sin(e), Math.cos(e));
      st = Math.max(-1, Math.min(1, -e * 2.5));
    }
    // fusée sur le toit (Maj) : grosse poussée tant qu'il reste du carburant
    const T = car.tr;
    T.rocketOn = 0;
    const CT = CAR_TYPES[car.spec.type];
    const live = this.take || (this.rehearse && car.spec.stunt) || ((car.spec.team != null || car.spec.coop) && !this.lockStunt);
    // Fusée (type) : le réservoir se remplit doucement en dehors des prises
    if (CT?.rocket && !car.input.boost) T.fuel = Math.min(3, T.fuel + dt * 0.3);
    // Kangourou : Maj = saut (les ressorts se détendent), quand les roues touchent le sol
    T.jumpT = Math.max(0, (T.jumpT || 0) - dt);
    if (CT?.jump && live && car.input.boost && T.jumpT <= 0 && car.veh.wheels.some((w) => w.isGrounded) && !car.done) {
      T.jumpT = 1.1;
      const up = car.body.quaternion.vmult(new CANNON.Vec3(0, 1, 0));
      car.body.velocity.vadd(up.scale(7.5), car.body.velocity);
    }
    if ((car.spec.rocket || CT?.rocket) && live && car.input.boost && T.fuel > 0) {
      T.fuel -= dt; T.rocketOn = 1;
      // poussée horizontale dans l'axe de la voiture (sans la faire piquer du nez)
      const f = car.body.quaternion.vmult(new CANNON.Vec3(0, 0, 1)); f.y = Math.max(0, f.y);
      car.body.velocity.vadd(f.scale(12.5 * dt), car.body.velocity);
    }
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
    veh.surface = (this.ice ? 0.3 : 1) * (E.ice > 0 ? 0.3 : 1) * (car.surf ?? 1);
    if (E.turbo > 0) {
      const f = car.body.quaternion.vmult(new CANNON.Vec3(0, 0, 5200 * (th >= 0 ? 1 : 0.3)));
      car.body.applyForce(f, car.body.position);
    }
    const driver = car.kind !== 'remorque' && !car.done && !!(car.seats[0] || (car.ghost && car.ghost[0]) || (car.robot && this.take) || (car.ai && !this.lockStunt));
    const pushed = car.pushers >= 2;
    // frein à main (Espace) ; en auto-école, Espace est la pédale de frein (double commande)
    const footBrake = car.spec.ecole || car.kind !== 'car' || this.frozen ? br : 0;
    const hand = car.kind === 'car' && !car.spec.ecole && !this.frozen ? br : 0;
    // roue libre : une voiture qu'on ne conduit pas ralentit doucement et reste en place à l'arrêt (sauf si on la pousse à 2+)
    const idleBrake = th === 0 && !footBrake && !hand && !pushed ? (car.kind === 'remorque' ? 0 : car.kind === 'car' ? 70 : 600) : 0;
    veh.simulate({
      th, brake: footBrake, hand, steer: st, idleBrake,
      neutral: !driver, noReverse: has('arriere'), noDrive: has('moteur') || has('bloquee') || has('chenille') || E.emp > 0,
      noBrakes: has('freins'), locked: has('bloquee'),
    }, dt);
    const v = veh.speedForward;
    // char d'assaut : il tourne sur place (une chenille avance, l'autre recule)
    if (car.spec.tank && driver && !has('chenille') && Math.abs(st) > 0.05 && veh.wheels.some((w) => w.isGrounded)) {
      // les pneus empêchent une voiture de pivoter : on fait tourner la caisse directement (un peu moins vite en roulant)
      const k = Math.max(0, 1 - Math.abs(v) / 9);
      if (k > 0) {
        const a = st * 0.8 * k * dt, q = new CANNON.Quaternion();
        q.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), a);
        q.mult(car.body.quaternion, car.body.quaternion); car.body.quaternion.normalize();
        // la vitesse tourne avec la caisse
        const bv = car.body.velocity, c = Math.cos(a), s2 = Math.sin(a);
        const vx = bv.x * c + bv.z * s2, vz = -bv.x * s2 + bv.z * c; bv.x = vx; bv.z = vz;
      }
    }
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
    this.flatEffects(h);
    for (const c of this.cars) {
      this.drive(c, h);
      if (c.fork) { this.placeFork(c, h); this.forkCarry(c); }
      if (c.hook) { this.placeHook(c, h); this.craneCarry(c, h); }
    }
    this.carryProps(h);
    this.rollerCrush();
    // poussées des mannequins : il faut être au moins deux pour vraiment pousser
    this.pushes = this.pushes.filter((p) => p.until > now);
    const byTarget = new Map();
    for (const p of this.pushes) {
      const key = p.car != null ? 'c' + p.car : p.prop != null ? 'p' + p.prop : 'k' + p.cone;
      if (!byTarget.has(key)) byTarget.set(key, []);
      byTarget.get(key).push(p);
    }
    for (const c of this.cars) c.pushers = 0;
    for (const [key, list] of byTarget) {
      const isCar = key[0] === 'c', isProp = key[0] === 'p';
      const car = isCar ? this.cars.find((c) => c.id === +key.slice(1)) : null;
      const prop = isProp ? this.props[+key.slice(1)] : null;
      const target = isCar ? car?.body : isProp ? prop?.body : this.cones[+key.slice(1)]?.body;
      if (!target || target.type !== CANNON.Body.DYNAMIC) continue;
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
      } else if (isProp) {
        // gros accessoire : comme une voiture, il faut être au moins 2 à pousser
        const along = target.velocity.x * dx + target.velocity.z * dz;
        const [force, vmax] = PUSH[Math.min(n, PUSH.length - 1)];
        f = force * 0.5 * Math.max(0, 1 - along / Math.min(3, vmax));
        prop.pushers = n;
      } else f = 60;
      target.applyForce(new CANNON.Vec3(dx * f, 0, dz * f), new CANNON.Vec3(px - target.position.x, 0.1, pz - target.position.z));
    }
    this.world.step(h);
    if (!this.frozen) this.followStep();
    this.track(h);
    this.boomStep();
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
    this.pushes = this.pushes.filter((q) => !(q.from === p.from && q.car === p.car && q.cone === p.cone && q.prop === p.prop));
    this.pushes.push(p);
  }


  // ---------- Cascades : points, accessoires, défis ----------
  resetStats() {
    this.stats = { bump: 0, hole: 0, spin: 0, hits: 0, cartons: 0, booms: 0, roll: 0, kmh: 0, air: 0, inhole: 0, ejects: 0, duo: 0 };
    this.score = 0;
  }
  // un exploit pendant la prise : des points et un petit texte à l'écran
  ev(pts, txt, car = null, pos = null) {
    if (!this.take) return;
    pts = Math.round(pts);
    this.score += pts;
    const q = pos || car?.body.position || { x: 0, y: -99, z: 0 }; // où ça s'est passé : la photo ne le compte que s'il est dans le cadre
    this.events.push({ pts, txt, car: car ? car.id : -1, x: +q.x.toFixed(1), y: +q.y.toFixed(1), z: +q.z.toFixed(1) });
  }

  addProp(i, sp) {
    const P = PROPS[sp.type];
    const pr = { i, type: sp.type, P, spec: sp, holder: 0, rot: 0, x: sp.x, z: sp.z, yaw: sp.yaw, dead: false };
    this.props.push(pr);
    if (P.flat) return pr;
    const body = new CANNON.Body({
      mass: P.mass, material: this.matCar, angularDamping: 0.3, linearDamping: 0.05,
      collisionFilterGroup: G_PROP, collisionFilterMask: G_CAR | G_ENGIN | G_STATIC | G_FORK | G_PROP | G_CONE,
    });
    if (P.box) body.addShape(new CANNON.Box(new CANNON.Vec3(...P.box)));
    else {
      const { verts, faces } = hullData(sp.type);
      body.addShape(new CANNON.ConvexPolyhedron({ vertices: verts.map((v) => new CANNON.Vec3(v[0], v[1], v[2])), faces }));
    }
    body.position.set(sp.x, sp.y ?? (P.box ? P.box[1] + 0.01 : 0.02), sp.z);
    body.quaternion.setFromEuler(0, sp.yaw, 0);
    body.propId = i;
    if (sp.type === 'baril') body.addEventListener('collide', (e) => {
      const imp = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (imp > 4 && e.body.mass > 50) this.armBarrel(pr, 0.03);
    });
    this.world.addBody(body);
    pr.body = body;
    pr.baseY = body.position.y;
    if (P.big) this.anchorProp(pr, sp.x, sp.z, sp.yaw);
    return pr;
  }
  // soude une structure au sol : position sur la grille, angle par pas de 15°, masse infinie
  anchorProp(pr, x, z, yaw, y = pr.baseY) {
    const b = pr.body;
    pr.craned = null;
    b.type = CANNON.Body.STATIC; b.mass = 0; b.updateMassProperties();
    b.position.set(Math.round(x / GRID) * GRID, y, Math.round(z / GRID) * GRID);
    b.quaternion.setFromEuler(0, Math.round(yaw / YAW_STEP) * YAW_STEP, 0);
    b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0);
    b.collisionFilterMask = G_CAR | G_ENGIN | G_CONE | G_PROP;
    b.aabbNeedsUpdate = true;
  }
  // une structure pend au crochet de la grue (elle suit le crochet, sans poids)
  craneCarry(c, h) {
    const pr = c.craneProp; if (!pr) return;
    const hp = this.hookPos(c);
    const q = new CANNON.Quaternion(); q.setFromEuler(0, pr.hangYaw, 0);
    this.follow(pr.body, new CANNON.Vec3(hp.x, Math.max(pr.baseY + 0.15, hp.y - pr.P.top - 0.15), hp.z), q, h);
  }
  releaseCrane(c) {
    const pr = c.craneProp; if (!pr) return;
    c.craneProp = null;
    const p = pr.body.position;
    // posé sur un bloc de béton (ou une autre structure) : il s'empile dessus au lieu de retomber au sol
    const gx = Math.round(p.x / GRID) * GRID, gz = Math.round(p.z / GRID) * GRID;
    let sup = 0;
    for (const o of this.props) {
      if (o === pr || !o.P.big || !o.body || o.craned || o.dead) continue;
      const ob = o.body.position, r = (q) => Math.min(q.hx, q.hz) * 0.9 + Math.max(q.hx, q.hz) * 0.1;
      if (Math.abs(ob.x - gx) < r(o.P) + r(pr.P) - 0.2 && Math.abs(ob.z - gz) < r(o.P) + r(pr.P) - 0.2) sup = Math.max(sup, ob.y - o.baseY + o.P.top);
    }
    this.anchorProp(pr, p.x, p.z, pr.hangYaw, pr.baseY + sup);
  }

  armBarrel(pr, delay = 0.18) {
    if (pr.dead || pr.armed || !this.take) return;
    pr.armed = (this.time || 0) + delay;
  }
  boomStep() {
    for (const pr of this.props) {
      if (pr.type !== 'baril' || pr.dead || !pr.armed || this.time < pr.armed) continue;
      pr.dead = true;
      const p = pr.body.position.clone();
      this.world.removeBody(pr.body);
      pr.body.position.set(p.x, -60, p.z);
      this.booms.push({ x: p.x, y: p.y, z: p.z });
      this.stats.booms++;
      this.ev(350, 'BOUM !', null, p);
      this.explode(p.x, p.y, p.z, 8, 15000);
    }
  }

  scoreCrash(car, other, impact, ct) {
    if (!this.take || car.kind !== 'car') return;
    const T = car.tr, st = this.stats;
    const op = this.props.find((q) => q.body === other);
    if (op) {
      if (op.type === 'carton' && !op.hit && impact > 1.2) { op.hit = true; st.cartons++; this.ev(20, 'CARTON', car); }
      if (op.type === 'baril' && impact > 2.5) this.armBarrel(op, 0.02);
      return; // rouler sur un tremplin n'est pas un crash
    }
    if (impact < 4.5) return;
    if (this.time - T.crashT < 0.35) return;
    T.crashT = this.time;
    const oc = this.cars.find((c) => c.body === other);
    let pts = (impact - 3) * 25, txt = 'CRASH';
    if (oc && oc.kind === 'car') {
      if (oc.spec.cible && car.spec.stunt && !T.hit.has(oc.id)) { T.hit.add(oc.id); st.hits++; pts += 200; txt = 'CIBLE TOUCHÉE'; }
      else if (oc.spec.stunt && car.spec.stunt && car.id < oc.id && impact > 6) { st.duo = (st.duo || 0) + 1; pts += 400; txt = 'FACE À FACE'; }
      else txt = 'CARAMBOLAGE';
      pts *= 1.5;
    } else if (impact > 12) { txt = 'GROS CRASH'; pts *= 1.3; }
    this.ev(pts, txt, car);
    // choc violent : les cascadeurs sont éjectés de la voiture
    const ids = car.seats.filter(Boolean);
    if (car.spec.stunt && impact > 11 && ids.length && !car.ejectReq) {
      car.ejectReq = ids;
      st.ejects += ids.length;
      this.ev(400 * ids.length, ids.length > 1 ? `${ids.length} ÉJECTÉS !` : 'ÉJECTÉ !', car);
    }
  }

  // accessoires posés au sol : huile, glace, nitro ; et le radar du dos d'âne
  flatEffects(h) {
    for (const c of this.cars) {
      if (c.kind !== 'car' && c.kind !== 'chariot') continue; // le chariot élévateur glisse aussi sur l'huile et la glace
      const T = c.tr, b = c.body, x = b.position.x, z = b.position.z;
      T.slick = Math.max(0, (T.slick || 0) - h); T.boostT = Math.max(0, T.boostT - h);
      let surf = T.slick > 0 ? 0.25 : 1;
      for (const pr of this.props) {
        if (pr.holder || pr.dead) continue;
        const P = pr.P;
        const px = pr.body ? pr.body.position.x : pr.x, pz = pr.body ? pr.body.position.z : pr.z;
        const yaw = pr.body ? this.yawOf(pr.body) : pr.yaw;
        const dx = x - px, dz = z - pz, cs = Math.cos(yaw), sn = Math.sin(yaw);
        const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
        if (pr.type === 'dosdane') {
          if (Math.abs(lx) < P.hx + 0.3 && Math.abs(lz) < P.hz + 1 && b.position.y < 1.6) {
            const kmh = Math.abs(this.forwardSpeed(c)) * 3.6;
            pr.kmh = kmh;
            if (this.take && kmh > this.stats.bump) this.stats.bump = kmh;
            if (this.take && kmh > 60 && !T.bumped) { T.bumped = true; this.ev(kmh * 2, `DOS D'ÂNE ${Math.round(kmh)} km/h`, c); }
          }
          continue;
        }
        if (pr.type === 'vrille') {
          // en haut du tremplin vrille : la voiture part en tonneau (un petit coup de pouce « totally accurate »)
          if (Math.abs(lx) < P.hx && lz > 0 && lz < P.hz + 0.5 && b.position.y > 0.9) T.vrille = this.time;
          continue;
        }
        if (!P.flat) continue;
        const inside = P.r ? Math.hypot(lx, lz) < P.r : Math.abs(lx) < P.fx && Math.abs(lz) < P.fz;
        if (!inside || b.position.y > 1.3) continue;
        if (P.surface) surf = Math.min(surf, P.surface);
        if (pr.type === 'huile') {
          // tache d'huile : la voiture part en toupie (un grand coup de volant qu'on ne contrôle pas)
          const v = Math.abs(this.forwardSpeed(c)), ch = c.kind === 'chariot';
          if (T.slick < 1.0 && v > (ch ? 3 : 10)) {
            const dir = c.input.st ? Math.sign(c.input.st) : (Math.random() < 0.5 ? -1 : 1);
            b.angularVelocity.y += dir * Math.min(7, ch ? 2.5 + v * 0.35 : 2.5 + v * 0.12);
          }
          T.slick = 1.6;
        }
        if (pr.type === 'nitro' && this.take && T.boostT <= 0 && c.kind === 'car') {
          T.boostT = 1.2;
          b.applyImpulse(b.quaternion.vmult(new CANNON.Vec3(0, 0, c.V.mass * P.boost)));
          this.booms.push({ nitro: 1, x, y: b.position.y, z });
          this.ev(50, 'NITRO', c);
        }
      }
      c.surf = surf;
    }
  }
  yawOf(b) { const f = b.quaternion.vmult(new CANNON.Vec3(0, 0, 1)); return Math.atan2(f.x, f.z); }

  // suivi de chaque voiture pendant la prise : sauts, tonneaux, toupies, vitesse, trou
  track(h) {
    if (!this.take) return;
    const st = this.stats, TWO = Math.PI * 2;
    // un carton qui vole (poussé par une voiture ou par un autre carton) compte
    for (const pr of this.props) if (pr.type === 'carton' && !pr.hit && pr.body.velocity.lengthSquared() > 9) { pr.hit = true; st.cartons++; this.ev(20, 'CARTON', null, pr.body.position); }
    // un baril secoué violemment (même par une roue qui roule dessus) explose
    for (const pr of this.props) if (pr.type === 'baril' && !pr.dead && !pr.armed && pr.body.type === CANNON.Body.DYNAMIC && pr.body.velocity.lengthSquared() > 16) this.armBarrel(pr, 0.05);
    for (const c of this.cars) {
      if (c.kind !== 'car' || c.done) continue;
      const T = c.tr, b = c.body, p = b.position;
      if (p.y < -20 || Math.abs(p.x) > ARENA.hx + 3 || Math.abs(p.z) > ARENA.hz + 3) { // sortie du terrain : on la repose
        p.set(Math.max(-ARENA.hx + 5, Math.min(ARENA.hx - 5, p.x)), 2, Math.max(-ARENA.hz + 5, Math.min(ARENA.hz - 5, p.z)));
        b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0);
      }
      if (c.spec.stunt) {
        const k = Math.abs(this.forwardSpeed(c)) * 3.6;
        st.kmh = Math.max(st.kmh, k);
        if (k > 150 && !T.v150) { T.v150 = true; this.ev(250, '150 km/h', c); }
        if (k > 200 && !T.v200) { T.v200 = true; this.ev(450, '200 km/h', c); }
      }
      if (!T.inHole && inHole(p.x, p.y, p.z)) {
        T.inHole = true;
        if (c.spec.stunt) { st.inhole++; this.ev(600, 'DANS LE TROU', c); } else this.ev(300, 'CIBLE DANS LE TROU', c);
      }
      const grounded = c.veh.wheels.some((w) => w.isGrounded);
      const w = b.quaternion.inverse().vmult(b.angularVelocity);
      const airborne = !grounded && (p.y > 1.05 || (p.y > -0.5 && Math.abs(b.velocity.y) > 2));
      if (airborne) {
        if (!T.takeoff) {
          T.takeoff = { x: p.x, z: p.z }; T.air = 0; T.roll = 0; T.pitch = 0;
          if (this.time - (T.vrille || -9) < 0.3) b.angularVelocity.vadd(b.quaternion.vmult(new CANNON.Vec3(0, 0, -Math.min(6, 2.2 + Math.abs(this.forwardSpeed(c)) * 0.12))), b.angularVelocity);
        }
        T.air += h; T.roll += w.z * h; T.pitch += w.x * h;
        if (Math.abs(T.roll) > TWO * 0.85) { T.roll -= Math.sign(T.roll) * TWO; if (c.spec.stunt) st.roll++; this.ev(500, 'TONNEAU', c); }
        if (Math.abs(T.pitch) > TWO * 0.85) { T.pitch -= Math.sign(T.pitch) * TWO; if (c.spec.stunt) st.roll++; this.ev(700, 'SALTO', c); }
      } else if (T.takeoff) {
        const dist = Math.hypot(p.x - T.takeoff.x, p.z - T.takeoff.z);
        if (T.air > 0.45) {
          this.ev(T.air * 180 + dist * 8, `SAUT ${Math.round(dist)} m`, c);
          if (c.spec.stunt) st.air = Math.max(st.air, dist);
          const H = HOLE;
          if (T.takeoff.x > H.x + H.hx && p.x < H.x - H.hx && p.y > -0.5) { if (c.spec.stunt) st.hole++; this.ev(500, 'PAR-DESSUS LE TROU', c); }
          const up = b.quaternion.vmult(new CANNON.Vec3(0, 1, 0)).y;
          if (up < -0.3) this.ev(300, 'SUR LE TOIT', c);
        }
        T.takeoff = null; T.air = 0;
      }
      // toupie : la voiture tourne sur elle-même en glissant
      const sp = Math.hypot(b.velocity.x, b.velocity.z);
      if (grounded && sp > 2.5) {
        T.spin += b.angularVelocity.y * h;
        const lat = Math.abs(b.quaternion.inverse().vmult(b.velocity).x);
        if (lat < 1.5) T.spin *= Math.max(0, 1 - h * 2);
        if (Math.abs(T.spin) > TWO * 0.95) { T.spin = 0; if (c.spec.stunt) st.spin++; this.ev(350, 'TOUPIE', c); }
      } else if (sp < 1) T.spin = 0;
    }
  }

  // le joueur porte un petit accessoire devant lui ; grabProp / dropProp / rotateProp viennent des actions
  grabProp(i, from) {
    const pr = this.props[i]; if (!pr || pr.dead || pr.holder || pr.P.big) return false;
    if (this.props.some((q) => q.holder === from)) return false;
    pr.holder = from; pr.rot = 0;
    if (pr.body) { pr.body.type = CANNON.Body.KINEMATIC; pr.body.collisionFilterMask = G_STATIC; pr.body.updateMassProperties(); }
    return true;
  }
  dropProp(from) {
    const pr = this.props.find((q) => q.holder === from); if (!pr) return;
    pr.holder = 0;
    if (pr.body) {
      const b = pr.body;
      b.type = CANNON.Body.DYNAMIC; b.mass = pr.P.mass; b.updateMassProperties();
      b.collisionFilterMask = G_CAR | G_ENGIN | G_STATIC | G_FORK | G_PROP | G_CONE;
      b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0);
      b.position.y = Math.max(b.position.y, pr.P.box[1] + 0.05);
    }
  }
  rotateProp(i, from) {
    const held = this.props.find((q) => q.holder === from);
    if (held) { held.rot += Math.PI / 4; return; }
    return; // les structures ne se tournent qu'au bout de la grue
    const pr = this.props[i]; if (!pr || pr.dead || !pr.P.big || pr.joint || pr.body.type === CANNON.Body.STATIC) return;
    const q = new CANNON.Quaternion(); q.setFromEuler(0, Math.PI / 2, 0);
    pr.body.quaternion = q.mult(pr.body.quaternion);
    pr.body.position.y += 0.05; pr.body.velocity.set(0, 0, 0); pr.body.angularVelocity.set(0, 0, 0);
  }
  carryProps(h) {
    for (const pr of this.props) {
      if (!pr.holder) continue;
      const pose = this.holderPose?.(pr.holder);
      if (!pose) { this.dropProp(pr.holder); continue; }
      const fx = -Math.sin(pose.yaw), fz = -Math.cos(pose.yaw);
      const d = pr.P.flat ? 1.6 + (pr.P.r || pr.P.fz || 1) : 1.0;
      const x = pose.x + fx * d, z = pose.z + fz * d, yaw = pose.yaw + Math.PI + pr.rot;
      if (pr.P.flat) { pr.x = x; pr.z = z; pr.yaw = yaw; continue; }
      const q = new CANNON.Quaternion(); q.setFromEuler(0, yaw, 0);
      this.follow(pr.body, new CANNON.Vec3(x, pose.y + pr.P.box[1] + 0.25, z), q, h);
    }
  }
  // chariot élévateur : les fourches levées sous un gros accessoire l'emportent (et le reposent en bas)
  forkCarry(c) {
    if (c.carry && c.lift < 0.03) {
      this.world.removeConstraint(c.carry.joint); c.carry.joint = null;
      c.carry.body.collisionFilterMask = G_CAR | G_ENGIN | G_STATIC | G_FORK | G_PROP | G_CONE;
      c.carry = null; return;
    }
    if (c.carry || c.lift < 0.06 || this.take) return;
    return; // les structures sont soudées au sol : le chariot ne les soulève plus (seule la grue)
    const f = c.fork.position;
    for (const pr of this.props) {
      if (!pr.P.big || pr.joint || pr.body.type === CANNON.Body.STATIC) continue;
      const b = pr.body, yaw = this.yawOf(b), dx = f.x - b.position.x, dz = f.z - b.position.z, cs = Math.cos(yaw), sn = Math.sin(yaw);
      const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
      if (Math.abs(lx) > pr.P.hx + 0.6 || Math.abs(lz) > pr.P.hz + 1.0 || f.y > b.position.y + pr.P.top + 0.4) continue;
      pr.joint = new CANNON.LockConstraint(c.fork, b, { maxForce: 1e6 });
      b.collisionFilterMask = G_CAR | G_STATIC | G_PROP | G_CONE;
      this.world.addConstraint(pr.joint);
      c.carry = pr;
      return;
    }
  }
  // « Action ! » : les gros accessoires deviennent fixes, on lâche tout ce qu'on porte
  lockProps() {
    for (const c of this.cars) if (c.carry) { this.world.removeConstraint(c.carry.joint); c.carry.joint = null; c.carry = null; }
    for (const c of this.cars) if (c.craneProp) this.releaseCrane(c);
    for (const c of this.cars) if (c.joint && c.jointProp) { this.world.removeConstraint(c.joint); c.joint = null; c.jointProp = null; }
    for (const pr of this.props) {
      if (pr.holder && pr.type !== 'trepied') this.dropProp(pr.holder); // le caméraman garde son appareil
      if (!pr.body || !pr.P.big) continue;
      const b = pr.body;
      b.type = CANNON.Body.STATIC; b.mass = 0; b.updateMassProperties();
      b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0);
      b.collisionFilterMask = G_CAR | G_ENGIN | G_CONE | G_PROP;
      b.aabbNeedsUpdate = true;
    }
  }

  // course au trou : une voiture comptée disparaît (on la range sous le sol, figée), avec sa remorque
  retire(car) {
    const gone = (c) => {
      c.done = true; c.seats = c.seats.map(() => 0);
      if (c.hitch) { this.world.removeConstraint(c.hitch); c.hitch = null; }
      const b = c.body;
      b.type = CANNON.Body.STATIC; b.mass = 0; b.updateMassProperties();
      b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0);
      b.position.set(c.spec.x, -40, c.spec.z); b.collisionFilterMask = 0; b.aabbNeedsUpdate = true;
    };
    gone(car);
    for (const t of this.cars) if (t.kind === 'remorque' && t.spec.tow === car.id && !t.done) gone(t);
    for (const c of this.cars) if (c.joint && c.jointCar?.done) { this.world.removeConstraint(c.joint); c.joint = null; c.jointCar = null; }
  }

  // remet un véhicule sur ses roues
  flip(car) {
    if (car.craneProp) { car.craneProp.hangYaw += YAW_STEP; return; }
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
        r(c.lift), r(c.kind === 'grue' ? c.yawT : c.tilt), r(c.boomA), r(c.cable), (c.joint || c.craneProp) ? 1 : 0, c.mode,
        Math.round(c.veh.rpm), c.veh.gear, Math.round(Math.min(9.9, c.veh.skid()) * 10) / 10, r(c.veh.throttle), c.dmg ? c.dmg.map((d) => Math.round(d * 100) / 100) : 0,
        c.stage || 0, c.ghost && c.ghost.some(Boolean) ? c.ghost : 0, c.flat || 0, c.tr ? c.tr.rocketOn : 0, c.tr ? Math.round(c.tr.fuel * 10) / 10 : 0, c.squash || 0];
    });
    const cones = this.cones.map(({ body: b }) => [r(b.position.x), r(b.position.y), r(b.position.z), r(b.quaternion.x), r(b.quaternion.y), r(b.quaternion.z), r(b.quaternion.w)]);
    const props = this.props.map((pr) => {
      if (!pr.body) return [r(pr.x), 0, r(pr.z), 0, r(Math.sin(pr.yaw / 2)), 0, r(Math.cos(pr.yaw / 2)), pr.holder || 0];
      const b = pr.body;
      return [r(b.position.x), r(b.position.y), r(b.position.z), r(b.quaternion.x), r(b.quaternion.y), r(b.quaternion.z), r(b.quaternion.w), pr.holder || 0, pr.dead ? 1 : 0, pr.kmh ? Math.round(pr.kmh) : 0];
    });
    return { cars, cones, props };
  }

  // reprendre la partie à partir d'un état reçu (quand on devient l'hôte)
  restore(snap) {
    snap.cars.forEach((s, i) => {
      const c = this.cars[i]; if (!c) return;
      c.body.position.set(s[0], s[1], s[2]); c.body.quaternion.set(s[3], s[4], s[5], s[6]); c.body.velocity.set(s[7], s[8], s[9]);
      c.lift = s[19] || 0;
      if (s[35] && c.kind === 'car' && !c.squash) this.squashCar(c, true);
      if (c.dmg && Array.isArray(s[29])) { c.dmg = [...s[29]]; this.applyWear(c); }
      if (c.kind === 'grue') { c.yawT = s[20]; c.boomA = s[21]; c.cable = s[22]; c.mode = s[24]; } else c.tilt = s[20] || 0;
      if (c.fork) this.placeFork(c, 0, true);
      if (c.hook) this.placeHook(c, 0, true);
    });
    (snap.props || []).forEach((s, i) => {
      const pr = this.props[i]; if (!pr) return;
      if (!pr.body) { pr.x = s[0]; pr.z = s[2]; pr.yaw = 2 * Math.atan2(s[4], s[6]); return; }
      pr.body.position.set(s[0], s[1], s[2]); pr.body.quaternion.set(s[3], s[4], s[5], s[6]);
      if (s[8]) { pr.dead = true; this.world.removeBody(pr.body); }
    });
    snap.cones.forEach((s, i) => {
      const c = this.cones[i]; if (!c) return;
      c.body.position.set(s[0], s[1], s[2]); c.body.quaternion.set(s[3], s[4], s[5], s[6]);
    });
  }
}

export { PANNES };
