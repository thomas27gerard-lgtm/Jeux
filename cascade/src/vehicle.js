// Contrôleur de véhicule « à rayons », écrit d'après la documentation Vehicle Fundamentals
// (Prototype Everything, v1.6.4 — les extraits de code de la doc sont sous licence MIT-0).
// Chaque roue : un rayon vers le sol, un ressort + amortisseur, un pneu avec courbes d'adhérence
// (glissement longitudinal et angle de dérive), cercle de friction, roue qui roule ou qui patine.
// Au-dessus : direction par rayon de braquage (Ackermann), aide au volant, moteur + boîte auto
// (ou moteur électrique pour les engins), embrayage, frein moteur, ABS, antipatinage, traînée.
// Repère local du jeu : x à GAUCHE, y en haut, z vers l'avant. Un braquage positif tourne à gauche.
import * as CANNON from 'cannon-es';

const RPM = 60 / (2 * Math.PI);
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const clamp01 = (v) => clamp(v, 0, 1);
const lerp = (a, b, t) => a + (b - a) * clamp01(t);
const inverseLerp = (a, b, v) => (a !== b ? clamp01((v - a) / (b - a)) : 0);
const moveTowards = (c, t, d) => (Math.abs(t - c) <= d ? t : c + Math.sign(t - c) * d);
const G = 9.82;

// --- courbes (Hermite cubique, comme l'AnimationCurve de Unity) ---
class Curve {
  constructor(keys) { this.keys = keys; }
  evaluate(t) {
    const k = this.keys;
    if (t <= k[0].t) return k[0].v;
    if (t >= k[k.length - 1].t) return k[k.length - 1].v;
    let i = 0; while (t > k[i + 1].t) i++;
    const a = k[i], b = k[i + 1], dt = b.t - a.t, s = (t - a.t) / dt, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * a.v + (s3 - 2 * s2 + s) * dt * a.o + (-2 * s3 + 3 * s2) * b.v + (s3 - s2) * dt * b.i;
  }
  peakValue() { return Math.max(...this.keys.map((k) => k.v)); }
  peakTime() { return this.keys.reduce((best, k) => (k.v > best.v ? k : best)).t; }
}
const key = (t, v, slope = 0) => ({ t, v, i: slope, o: slope });

// pneu : formes de la doc, mises à l'échelle de l'adhérence voulue
function makeTire(peak) {
  const lat = peak * 1.05;
  return {
    long: new Curve([key(0, 0, 6.6667 * peak), key(0.15, peak), key(1, 0.7 * peak, 0.0058)]),
    lat: new Curve([key(0, 0, 15.75 * peak), key(0.0667, lat), key(0.2, peak), key(1, 0.75 * peak)]),
    relaxLong: 0.01, relaxLat: 0.007, crr: 0.012,
  };
}

// recherche du glissement qui donne une adhérence (sur la montée de la courbe)
class SlipSearch {
  constructor(curve) {
    this.peakSlip = curve.peakTime();
    this.grips = new Float32Array(1023);
    const fill = (n, lo, hi) => { if (n >= 1023) return; const m = (lo + hi) / 2; this.grips[n] = curve.evaluate(m); fill(2 * n + 1, lo, m); fill(2 * n + 2, m, hi); };
    fill(0, 0, this.peakSlip);
  }
  slipAtGrip(g) {
    let lo = 0, hi = this.peakSlip, n = 0;
    for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2; if (this.grips[n] < g) { lo = m; n = 2 * n + 2; } else { hi = m; n = 2 * n + 1; } }
    return hi;
  }
}

// moteur thermique : courbe de couple de la doc (part du couple maxi selon le régime)
const TORQUE_CURVE = new Curve([key(0, 0.6, 1.5), key(0.42, 1), key(0.81, 0.95, -0.3), key(0.97, 0.9, -0.5), key(1, 0, -30)]);
const LIMITER_BAND = 250, SHIFT_DELAY = 0.4, SHIFT_CUT = 0.12, HOLD_SPEED = 0.4, SPIN_OVERLOAD = 1.25, MIN_SPIN_SPEED = 1;

const tmp = { v: new CANNON.Vec3(), w: new CANNON.Vec3(), r: new CANNON.Vec3(), q: new CANNON.Vec3() };
const ray = new CANNON.RaycastResult();

class Wheel {
  constructor(def, side, axle, tire, slipSearch) {
    this.mount = new CANNON.Vec3(def.x, def.y, def.z);
    this.side = side; this.axle = axle; this.tire = tire; this.search = slipSearch;
    this.radius = def.r; this.travel = def.travel; this.inertia = 0.5 * def.mass * def.r * def.r;
    this.springLength = def.travel; this.isGrounded = false; this.suspensionForce = 0; this.load = 0;
    this.steerAngle = 0; this.angularVelocity = 0; this.shownAngularVelocity = 0; this.hasOwnSpin = false;
    this.isSpinning = false; this.isRolling = true; this.longGrip = 0; this.latGrip = 0; this.slipRatio = 0; this.slipAngleDeg = 0;
    this.forwardSpeed = 0; this.sideSpeed = 0; this.surface = 1; this.driveTorque = 0; this.drivelineInertia = 0; this.brakeTorque = 0;
    this.point = new CANNON.Vec3(); this.normal = new CANNON.Vec3(0, 1, 0); this.groundBody = null;
    this.fwd = new CANNON.Vec3(); this.lat = new CANNON.Vec3(); this.up = new CANNON.Vec3();
    this.skid = 0;
  }
  get compression() { return this.isGrounded ? this.travel - this.springLength : 0; }
  peakTorque() { return this.tire.long.peakValue() * this.surface * this.load * this.radius; }
}

export class Vehicle {
  // V : définition du véhicule (voir physics.js). body : corps cannon déjà créé.
  constructor(world, body, V, surface = 1) {
    this.world = world; this.body = body; this.V = V;
    const tire = makeTire(V.grip ?? 1.2);
    this.tire = tire;
    const search = new SlipSearch(tire.long);
    const latPeakT = tire.lat.peakTime(); this.peakSlipAngle = latPeakT * Math.PI / 2; // rad (≈ 6°)
    this.latPeakSlip = Math.tan(Math.max(this.peakSlipAngle, 0.5 * Math.PI / 180));
    this.longPeakSlip = Math.max(tire.long.peakTime(), 0.01);
    const travel = V.rest;
    // essieux : roues 0-1 = avant, 2-3 = arrière
    this.axles = [0, 1].map((a) => ({
      front: a === 0, z: V.wheels[a * 2][2], track: Math.abs(V.wheels[a * 2][0] - V.wheels[a * 2 + 1][0]),
      drive: (V.drive || [0, 1])[a], brake: (V.brakeShare || [1, 0.6])[a], hand: a === 1 ? 1 : 0, antiRoll: V.antiRoll || 0, lsd: (V.lsd || [0, 0.5])[a],
    }));
    this.wheels = V.wheels.map(([x, y, z], i) => new Wheel({ x, y, z, r: V.wheelR, travel, mass: V.wheelMass || 20 }, x > 0 ? 1 : -1, this.axles[i < 2 ? 0 : 1], tire, search));
    this.axles.forEach((ax, a) => { ax.left = this.wheels[a * 2]; ax.right = this.wheels[a * 2 + 1]; });
    const driveTotal = this.axles.reduce((s, a) => s + a.drive, 0);
    this.axles.forEach((a) => (a.driveShare = driveTotal > 0 ? a.drive / driveTotal : 0));
    // ressorts : l'engin à l'arrêt s'enfonce d'un quart de sa course ; amortissement ≈ 0,5
    const m4 = V.mass / 4;
    this.k = V.spring ?? (m4 * 4 * G) / travel;
    this.c = V.damper ?? 2 * 0.5 * Math.sqrt(this.k * m4);
    this.minTurnRadius = V.turningCircle / 2;
    this.turnCenter = V.turnCenter ?? V.wheels[2][2];
    this.surface = surface;
    // groupe motopropulseur
    this.E = V.engine || null; this.M = V.motor || null;
    this.gear = 1; this.rpm = this.E ? this.E.idle : 0; this.shiftTimer = 0; this.shiftCut = 0; this.atLimiter = false; this.clutch = 0;
    this.throttle = 0; this.brake = 0; this.speedForward = 0; this.travelSpeed = 0; this.steer = 0; this.power = 1;
    this.driftIntent = 0; this.driftControl = 0; this.rearCounterSteered = 0; this.counterSide = 1; this.counterSteer = 0; this.handHeld = 0; this.handSpeed = 0;
    this.prevSteerShown = 0; this.lift = (V.comHeight ?? 0.7) - (V.tireHeight ?? 0.42); // point d'application des forces du pneu
  }

  gearRatio() {
    const E = this.E; if (!E) return this.M ? this.M.ratio : 0;
    return (this.gear < 0 ? -E.reverse : E.gears[this.gear - 1]) * E.final;
  }
  get drivenWheels() { return this.wheels.filter((w) => w.axle.driveShare > 0); }
  get hasDrivenGround() { return this.drivenWheels.some((w) => w.isGrounded); }
  // vitesse de rotation « route » des roues motrices (rad/s)
  drivenRolling() { const d = this.drivenWheels; let s = 0; for (const w of d) s += w.isGrounded ? w.forwardSpeed / w.radius : 0; return d.length ? s / d.length : 0; }
  drivenTurning() { const d = this.drivenWheels; let s = 0; for (const w of d) s += w.hasOwnSpin ? w.angularVelocity : (w.isGrounded ? w.forwardSpeed / w.radius : w.angularVelocity); return d.length ? s / d.length : 0; }

  reset() {
    this.gear = 1; this.rpm = this.E ? this.E.idle : 0; this.shiftTimer = 0; this.throttle = 0; this.brake = 0;
    for (const w of this.wheels) { w.angularVelocity = 0; w.hasOwnSpin = false; w.isSpinning = false; w.longGrip = 0; w.latGrip = 0; }
    this.driftIntent = 0; this.driftControl = 0; this.rearCounterSteered = 0; this.handHeld = 0;
  }

  // in : { th: -1..1, brake: 0..1, hand: 0..1, steer: -1..1 (gauche +), noReverse, noDrive, noBrakes, locked, idleBrake }
  simulate(inp, dt) {
    const b = this.body, V = this.V;
    const q = b.quaternion, vel = b.velocity, av = b.angularVelocity;
    // vitesses dans le repère du véhicule
    const qi = q.inverse();
    const lv = qi.vmult(vel), la = qi.vmult(av);
    const speed = Math.hypot(lv.x, lv.z);

    // --- pédales (clavier) : on monte progressivement, on relâche d'un coup ---
    let th = inp.th, brakeIn = inp.brake || 0;
    // en marche avant rapide, « reculer » freine ; en marche arrière rapide, « avancer » freine
    const travel = this.travelSpeed;
    if (this.E || this.M) {
      if (th < 0 && travel > 1) { brakeIn = Math.max(brakeIn, -th); th = 0; }
      else if (th > 0 && travel < -1) { brakeIn = Math.max(brakeIn, th); th = 0; }
    }
    if (inp.noReverse && th < 0 && travel <= 1) th = 0;
    this.throttle = Math.abs(th) > Math.abs(this.throttle) ? moveTowards(this.throttle, th, dt * 4) : th;
    this.brake = brakeIn > this.brake ? moveTowards(this.brake, brakeIn, dt * 5) : brakeIn;
    if (speed < 2 && brakeIn) this.brake = brakeIn; // à l'arrêt, le frein serre tout de suite
    const throttle = inp.noDrive ? 0 : this.throttle;
    // --- glisse (doc : « Drift angle », « Counter-steer detection », « Drift assist ») ---
    const slideAngle = Math.atan2(Math.abs(lv.x), Math.abs(lv.z)) * 57.3;
    const slideRate = (slideAngle - (this.prevSlide ?? slideAngle)) / dt; this.prevSlide = slideAngle;
    // la glisse se lit à l'essieu arrière (au centre de gravité, un virage serré ressemble à une glisse)
    const rz = this.axles[1].z, rvx = lv.x + la.y * rz, rvz = lv.z;
    const rearSlide = Math.atan2(Math.abs(rvx), Math.abs(rvz)) * 57.3;
    const moving = lv.x * lv.x + lv.z * lv.z > 1;
    const peakDeg = this.peakSlipAngle * 57.3;
    const steerIn = clamp(inp.steer, -1, 1);
    // intention de glisser : le frein à main la donne, elle reste tant que l'arrière glisse
    const hand0 = inp.hand || 0;
    if (hand0 > 0) this.driftIntent = moveTowards(this.driftIntent, 1, 3.3 * hand0 * dt);
    else if (!(moving && rearSlide >= peakDeg)) this.driftIntent = moveTowards(this.driftIntent, 0, dt);
    // contrôle de la glisse : contre-braquage + gaz = le pilote tient la glisse exprès
    const thIn = Math.max(0, inp.th), brIn = inp.brake || 0;
    {
      const minSlide = lerp(20, 8, this.driftIntent);
      const sliding = moving && rearSlide >= minSlide;
      const towards = steerIn * Math.sign(rvx || 1) * Math.sign(rvz || 1);
      const backsOff = brIn > 0.1 || thIn < 0.15 || (towards < -0.5 && slideRate > 0);
      if (!sliding || backsOff) this.driftControl = moveTowards(this.driftControl, 0, 4 * dt);
      else if (towards > 0.5 && thIn >= 0.3) this.driftControl = moveTowards(this.driftControl, 1, (this.driftIntent > 0.5 ? 3.3 : 1) * dt);
    }
    // contre-braquage : le pilote braque du côté où glisse l'arrière (avec une mémoire de 1,5 s)
    const rearCounter = steerIn * rvx * rvz > 0 ? rearSlide : 0;
    const rearShare = inverseLerp(0, 1, rearCounter);
    if (rearShare > 0) this.counterSide = Math.sign(steerIn) || 1;
    this.rearCounterSteered = Math.max(rearShare, moveTowards(this.rearCounterSteered, 0, dt / 1.5));
    const heading = Math.atan2(Math.abs(lv.x), lv.z) * 57.3;
    const counterSteer = (steerIn * this.counterSide > 0 ? this.rearCounterSteered : 0) * inverseLerp(90, 75, heading);
    this.counterSteer = counterSteer;
    // frein à main : à vitesse, il lâche quand la glisse approche de ce qu'on peut rattraper (~30°)
    let handbrake = hand0;
    if (handbrake <= 0) this.handHeld = 0;
    else {
      if (this.handHeld === 0) this.handSpeed = speed;
      this.handHeld += dt;
      const strength = inverseLerp(50 / 3.6, 80 / 3.6, this.handSpeed) * (1 - inverseLerp(0.8, 1.5, this.handHeld));
      const share = 1 - inverseLerp(20, 30, slideAngle + 0.2 * Math.max(0, slideRate));
      handbrake *= lerp(1, share, strength);
    }

    // --- direction : rayon de braquage, aide au volant (pas plus que ce que les pneus tiennent) ---
    let steer = clamp(inp.steer, -1, 1);
    const minR = this.minTurnRadius;
    const minSurface = Math.min(...this.wheels.map((w) => w.surface));
    const vz = lv.z;
    if (vz > 1) {
      const grip = this.tire.lat.peakValue() * minSurface;
      const sGrip = (grip * G * minR) / (vz * vz);
      const reach = 1.1; // un peu au-delà de la limite : le conducteur sent la glisse arriver
      const limit = lerp(Math.min(1, sGrip * reach), 1, this.driftIntent);
      // contre-braquage libre : quand l'arrière glisse, on peut braquer dans le sens de la glisse
      const yawSteer = (la.y * minR) / Math.max(vz, 0.1);
      const counter = Math.sign(steer) !== 0 && Math.sign(steer) === Math.sign(lv.x) && Math.abs(lv.x) > 0.6;
      if (!counter && Math.abs(steer) > limit) steer = Math.sign(steer) * limit;
      // anticipation : les roues entrent vite dans le virage puis relâchent à temps
      const led = steer + 0.6 * (steer - yawSteer);
      steer = clamp(led, -Math.max(Math.abs(steer), limit), Math.max(Math.abs(steer), limit));
    }
    this.steer = steer;
    for (const ax of this.axles) {
      const offset = ax.z - this.turnCenter;
      for (const w of [ax.left, ax.right]) {
        if (offset === 0 || steer === 0) { w.steerAngle = 0; continue; }
        const R = minR / Math.abs(steer), x = w.mount.x * Math.sign(steer); // x > 0 : roue intérieure
        w.steerAngle = Math.sign(steer) * Math.atan2(offset, R - x);
      }
      // limite par roue : chaque roue directrice reste à l'angle de dérive maxi de sa trajectoire
      if (offset !== 0 && speed > 2) {
        const k = inverseLerp(2, 5, speed) * lerp(1 - this.driftIntent, 1, counterSteer);
        // maintien de la glisse : avec les gaz, le contre-braquage s'ouvre moins (la glisse se pose vers 35°)
        let closing = counterSteer * Math.max(0, -slideRate) * 0.1;
        if (counterSteer > 0) {
          const hold = this.driftControl * inverseLerp(0.15, 0.3, thIn) * inverseLerp(0, peakDeg, rearSlide);
          closing += counterSteer * hold * 1.5 * Math.max(0, 40 - (slideAngle + 0.1 * Math.max(0, slideRate)));
        }
        const closeRad = closing / 57.3;
        for (const w of [ax.left, ax.right]) {
          // vitesse du point de montage (repère local) : v + ω × r
          const px = w.mount.x, pz = w.mount.z;
          const wx = lv.x + la.y * pz, wz = lv.z - la.y * px;
          if (wz < 0.5) continue;
          const travelA = Math.atan2(wx, wz);
          const a = this.peakSlipAngle * 1.15;
          // la fenêtre du côté où l'on braque se referme de « closing »
          const lo = travelA - (steer < 0 ? Math.max(0, a - closeRad) : a), hi = travelA + (steer > 0 ? Math.max(0, a - closeRad) : a);
          const lim = clamp(w.steerAngle, lo, hi);
          w.steerAngle = lerp(w.steerAngle, lim, k);
        }
      }
    }

    // --- contacts : rayons, ressorts, amortisseurs ---
    const oldResp = b.collisionResponse; b.collisionResponse = false;
    for (const w of this.wheels) this.contact(w);
    b.collisionResponse = oldResp;
    for (const ax of this.axles) {
      if (!ax.antiRoll) continue;
      const f = (ax.left.compression - ax.right.compression) * ax.antiRoll;
      if (ax.left.isGrounded) ax.left.suspensionForce = Math.max(0, ax.left.suspensionForce + f);
      if (ax.right.isGrounded) ax.right.suspensionForce = Math.max(0, ax.right.suspensionForce - f);
    }

    // --- moteur ---
    let driveTorque = 0, drivelineInertia = 0;
    if (inp.neutral) { if (this.E) this.rpm += (this.E.idle - this.rpm) * Math.min(1, dt * 4); }
    else if (this.E) [driveTorque, drivelineInertia] = this.combustion(throttle, dt);
    else if (this.M) [driveTorque, drivelineInertia] = this.electric(throttle, dt);
    driveTorque *= this.power;

    // --- essieux : couple, freins, antipatinage, différentiel, pneus ---
    // part du couple qu'une glisse laisse passer (propulsion seulement, pendant un contre-braquage)
    let driftDrive = 1;
    if (!this.axles[0].driveShare && throttle > 0 && moving) {
      const ahead = slideAngle + 0.15 * Math.max(0, slideRate), c = this.driftControl;
      const share = lerp(1, lerp(0.2, 0.35, c), inverseLerp(lerp(45, 50, c), lerp(60, 70, c), ahead));
      driftDrive = lerp(1, share, Math.abs(steerIn) * counterSteer);
    }
    for (const ax of this.axles) {
      let axleTorque = driveTorque * ax.driveShare;
      // antipatinage : on coupe du couple quand les pneus moteurs dépassent leur cercle de friction (virage + gaz).
      // Quand le pilote demande une glisse, il tient l'angle de glisse au lieu du patinage.
      const over = Math.max(ax.left.circle || 0, ax.right.circle || 0);
      const tcT = lerp(over > 1.05 ? clamp(1 - (over - 1.05) * 3, 0.25, 1) : 1, driftDrive, this.driftIntent);
      ax.tc = moveTowards(ax.tc ?? 1, tcT, dt * (tcT < (ax.tc ?? 1) ? 8 : 3));
      axleTorque *= ax.tc;
      ax.driftGrip = ax.front ? 0 : this.driftControl;
      // et jamais plus que ce que les pneus passent au maximum
      if (axleTorque !== 0) {
        const peak = ax.left.peakTorque() + ax.right.peakTorque();
        const lim = Math.max(peak * 1.1, 1);
        axleTorque = clamp(axleTorque, -lim, lim);
      }
      let brakeT = (inp.noBrakes ? 0 : V.brakeTorque * this.brake * ax.brake) + (inp.idleBrake || 0);
      let handT = inp.noBrakes ? 0 : V.handbrake * handbrake * ax.hand;
      if (inp.locked) { brakeT = 1e5; handT = 1e5; }
      const inertia = drivelineInertia * ax.driveShare;
      const wi = inertia * (ax.left.hasOwnSpin && ax.right.hasOwnSpin ? 0.5 : 0.25);
      // différentiel : ouvert, ou autobloquant (des embrayages passent du couple à la roue qui accroche)
      const tq = [axleTorque * 0.5, axleTorque * 0.5];
      if (ax.lsd > 0 && axleTorque !== 0 && (ax.left.hasOwnSpin || ax.right.hasOwnSpin)) {
        const dir = Math.sign(axleTorque);
        const diff = (ax.left.angularVelocity - ax.right.angularVelocity) * dir;
        const tr = ax.lsd * Math.abs(axleTorque) * 0.5 * clamp(diff / 2, -1, 1);
        tq[0] -= tr * dir; tq[1] += tr * dir;
      }
      [ax.left, ax.right].forEach((w, i) => {
        // ABS : jamais plus de couple de frein que le pneu n'en passe (sauf roues bloquées exprès)
        let bt = brakeT;
        w.antiLocked = false;
        if (!inp.locked && handT === 0 && bt > 0 && w.isGrounded && Math.abs(w.forwardSpeed) > 1) { w.antiLocked = true; bt = Math.min(bt, Math.max(w.peakTorque(), 1)); }
        this.wheelStep(w, tq[i], wi, bt, handT, dt);
      });
    }

    // --- traînée de l'air ---
    const drag = -0.5 * 1.225 * (V.dragArea ?? 0.64) * vel.length();
    b.applyForce(new CANNON.Vec3(vel.x * drag, vel.y * drag, vel.z * drag), new CANNON.Vec3(0, 0, 0));

    // --- vitesses pour le pas suivant ---
    let gx = 0, gy = 0, gz = 0, n = 0;
    for (const w of this.wheels) if (w.isGrounded && w.groundVel) { gx += w.groundVel.x; gy += w.groundVel.y; gz += w.groundVel.z; n++; }
    const rel = new CANNON.Vec3(vel.x - (n ? gx / n : 0), vel.y - (n ? gy / n : 0), vel.z - (n ? gz / n : 0));
    const f = q.vmult(new CANNON.Vec3(0, 0, 1)), s = q.vmult(new CANNON.Vec3(1, 0, 0));
    this.speedForward = rel.dot(f);
    this.travelSpeed = this.speedForward;
    if (this.speedForward < 0) {
      const side = rel.dot(s), planar = Math.hypot(this.speedForward, side);
      if (planar >= 2 && Math.abs(side) > -this.speedForward * 0.577) this.travelSpeed = planar;
    }
  }

  contact(w) {
    const b = this.body, q = b.quaternion;
    q.vmult(new CANNON.Vec3(0, 1, 0), w.up);
    const from = b.position.vadd(q.vmult(w.mount));
    const len = w.travel + w.radius;
    const to = new CANNON.Vec3(from.x - w.up.x * len, from.y - w.up.y * len, from.z - w.up.z * len);
    ray.reset();
    this.world.raycastClosest(from, to, this.V.rayMask ? { skipBackfaces: true, collisionFilterMask: this.V.rayMask } : { skipBackfaces: true }, ray);
    w.isGrounded = ray.hasHit;
    if (!ray.hasHit) { w.springLength = w.travel; w.suspensionForce = 0; w.forwardSpeed = 0; w.sideSpeed = 0; w.groundBody = null; w.groundVel = null; return; }
    w.springLength = Math.max(0, ray.distance - w.radius);
    w.point.copy(ray.hitPointWorld); w.normal.copy(ray.hitNormalWorld);
    w.groundBody = ray.body;
    const gb = ray.body;
    w.groundVel = gb && gb.type !== CANNON.Body.STATIC ? gb.getVelocityAtWorldPoint(w.point, new CANNON.Vec3()) : new CANNON.Vec3();
    const pv = b.getVelocityAtWorldPoint(w.point, new CANNON.Vec3());
    const rv = pv.vsub(w.groundVel);
    // amortisseur sur la vitesse par rapport au sol (pas sur la variation de longueur du ressort)
    let cs = -rv.dot(w.up);
    if (w.normal.y < 0.9986) {
      const exact = -rv.dot(w.normal) / Math.max(w.up.dot(w.normal), 0.25);
      cs = lerp(exact, cs, inverseLerp(0.985, 0.9986, w.normal.y));
    }
    const x = w.travel - w.springLength;
    // butée de fin de course progressive (le ressort ne « traverse » pas)
    const bump = Math.max(0, x - w.travel * 0.75) * this.k * 8;
    w.suspensionForce = Math.max(0, this.k * x + bump + this.c * cs);
    // repère de la roue sur le sol
    const heading = new CANNON.Quaternion().setFromAxisAngle(new CANNON.Vec3(0, 1, 0), w.steerAngle);
    const h = q.vmult(heading.vmult(new CANNON.Vec3(0, 0, 1)));
    const nd = h.dot(w.normal);
    w.fwd.set(h.x - w.normal.x * nd, h.y - w.normal.y * nd, h.z - w.normal.z * nd); w.fwd.normalize();
    w.normal.cross(w.fwd, w.lat); // côté (vers la gauche du véhicule)
    w.forwardSpeed = rv.dot(w.fwd);
    w.sideSpeed = rv.dot(w.lat);
  }

  // --- pneu + rotation d'une roue (doc : « Tire force » et « Wheel spin and inertia ») ---
  wheelStep(w, driveTorque, drivelineInertia, brakeTorque, handTorque, dt) {
    w.driveTorque = driveTorque; w.drivelineInertia = drivelineInertia;
    w.brakeTorque = Math.max(brakeTorque, handTorque);
    const braking = w.brakeTorque > 0;
    if (w.isGrounded) this.tireForce(w, braking, dt);
    else { w.load = 0; w.longGrip = 0; w.latGrip = 0; w.slipRatio = 0; w.isSpinning = false; w.isRolling = true; w.skid = 0; }
    const inertia = w.inertia + drivelineInertia;
    if (w.isGrounded && !w.isSpinning) {
      w.angularVelocity = w.forwardSpeed / w.radius + (driveTorque / w.inertia) * dt;
    } else {
      let spin = w.hasOwnSpin ? w.angularVelocity : w.shownAngularVelocity;
      spin += ((driveTorque - w.longGrip * w.load * w.radius) / inertia) * dt;
      w.angularVelocity = w.isGrounded ? spin : moveTowards(spin, 0, (5 / inertia) * dt);
    }
    w.hasOwnSpin = !w.isGrounded || w.isSpinning;
    // le frein en dernier : il arrête la roue mais ne la fait jamais tourner à l'envers
    w.angularVelocity = moveTowards(w.angularVelocity, 0, (w.brakeTorque / (w.hasOwnSpin ? inertia : w.inertia)) * dt);
    w.shownAngularVelocity = w.isRolling ? (w.forwardSpeed + w.slipRatio * Math.abs(w.forwardSpeed)) / w.radius : w.angularVelocity;
  }

  tireForce(w, braking, dt) {
    const tire = this.tire;
    w.surface = this.surface;
    w.load = w.suspensionForce;
    // poussée qui tient la caisse : la partie « verticale » de la force du ressort, le long de la normale du sol
    let upright = w.up.y;
    if (w.normal.y < 0.5) upright = lerp(w.up.dot(w.normal), w.up.y, Math.max(w.normal.y, 0) / 0.5);
    const normalForce = w.suspensionForce * upright;
    const longPeak = tire.long.peakValue() * w.surface, latPeak = tire.lat.peakValue() * w.surface;

    // glissements
    const slipSpeed = w.angularVelocity * w.radius - w.forwardSpeed;
    const fs = Math.abs(w.forwardSpeed);
    w.slipRatio = fs > 0 ? clamp(slipSpeed / fs, -1, 1) : Math.sign(slipSpeed);
    const slipAngle = Math.atan2(Math.abs(w.sideSpeed), fs);
    w.slipAngleDeg = slipAngle * 57.2958;
    const holding = braking && fs < HOLD_SPEED;
    const locked = braking && w.angularVelocity === 0 && !w.antiLocked;
    // patinage : la roue motrice décroche quand on lui donne nettement plus que le pneu ne passe
    const torque = Math.abs(w.driveTorque), peakT = longPeak * w.load * w.radius;
    const overloaded = torque > SPIN_OVERLOAD * peakT;
    const loose = w.hasOwnSpin && w.axle.driveShare > 0 && (torque > peakT || Math.abs(slipSpeed) > Math.max(this.longPeakSlip * fs, MIN_SPIN_SPEED));
    w.isSpinning = w.axle.driveShare > 0 && (overloaded || loose);
    w.isRolling = !holding && !locked && !w.isSpinning;

    const gripSlip = w.isRolling ? (w.antiLocked && braking && w.angularVelocity === 0 ? this.longPeakSlip : Math.min(Math.abs(w.slipRatio), this.longPeakSlip)) : Math.abs(w.slipRatio);
    let longT = tire.long.evaluate(gripSlip), latT = tire.lat.evaluate(slipAngle / (0.5 * Math.PI));
    if (!holding && (locked || w.isSpinning)) {
      // glissement combiné : une roue bloquée ou qui patine glisse le long de sa trajectoire
      const ls = w.isSpinning && fs > 0 ? Math.abs(slipSpeed) / fs : Math.abs(w.slipRatio);
      const lat = Math.tan(Math.min(slipAngle, 1.5));
      const s = Math.hypot(ls, lat);
      if (s > 0) {
        const combined = Math.hypot(ls / this.longPeakSlip, lat / this.latPeakSlip);
        longT = tire.long.evaluate(combined * this.longPeakSlip) * (ls / s);
        latT = tire.lat.evaluate(Math.atan(combined * this.latPeakSlip) / (0.5 * Math.PI)) * (lat / s);
        // adhérence de glisse : une roue arrière qui patine pendant une glisse tenue garde son grip latéral
        if (w.isSpinning && !locked && w.axle.driftGrip > 0) latT = lerp(latT, tire.lat.evaluate(slipAngle / (0.5 * Math.PI)), w.axle.driftGrip);
      }
    }
    longT *= Math.sign(w.slipRatio);
    latT *= -Math.sign(w.sideSpeed);
    if (holding) longT = -Math.sign(w.forwardSpeed);
    longT *= w.surface; latT *= w.surface;
    // relaxation : la force suit sa cible sur la distance que le pneu glisse
    w.longGrip = lerp(w.longGrip, longT, (Math.abs(slipSpeed) * dt) / tire.relaxLong);
    w.latGrip = lerp(w.latGrip, latT, (Math.abs(w.sideSpeed) * dt) / tire.relaxLat);
    // limite par le couple réellement reçu par la roue
    if (!holding) {
      const inertia = w.isSpinning ? w.inertia + w.drivelineInertia : w.inertia;
      const wheelTorque = Math.max((inertia * Math.abs(w.angularVelocity - w.forwardSpeed / w.radius)) / dt, w.brakeTorque);
      const maxGrip = w.load > 0 ? wheelTorque / w.radius / w.load : 0;
      w.longGrip = clamp(w.longGrip, -maxGrip, maxGrip);
    }
    // cercle de friction pour une roue qui roule
    if (w.isRolling) {
      const c = Math.hypot(w.longGrip / longPeak, w.latGrip / latPeak);
      w.circle = w.driveTorque * w.forwardSpeed > 0 ? c : 0;
      if (c > 1) { w.longGrip /= c; w.latGrip /= c; }
      w.slipRatio = w.search.slipAtGrip(Math.abs(w.longGrip) / w.surface) * Math.sign(w.longGrip);
    }
    // ce qu'on entend et voit : crissement quand le pneu glisse vraiment
    w.skid = w.isRolling ? Math.max(0, Math.abs(w.sideSpeed) - 1.2) * (slipAngle > this.peakSlipAngle * 1.5 ? 1 : 0.2) : Math.abs(slipSpeed) + Math.abs(w.sideSpeed) * 0.5;
    if (holding) w.skid = 0;

    const longF = w.longGrip * w.load;
    const roll = -tire.crr * w.load * clamp(w.forwardSpeed / 0.1, -1, 1);
    const latF = w.latGrip * w.load;
    const b = this.body;
    // force verticale au point de contact ; forces du pneu un peu remontées (le centre de gravité réel est plus bas que celui de la caisse)
    const rp = w.point.vsub(b.position);
    b.applyForce(w.normal.scale(normalForce), rp);
    const F = new CANNON.Vec3(w.fwd.x * (longF + roll) + w.lat.x * latF, w.fwd.y * (longF + roll) + w.lat.y * latF, w.fwd.z * (longF + roll) + w.lat.z * latF);
    const rt = rp.vadd(w.up.scale(this.lift));
    b.applyForce(F, rt);
    const gb = w.groundBody;
    if (gb && gb.type === CANNON.Body.DYNAMIC) {
      const tot = F.vadd(w.normal.scale(normalForce));
      gb.applyForce(tot.scale(-1), w.point.vsub(gb.position));
    }
  }

  // moteur thermique + embrayage + boîte auto (doc : « Engine », « Clutch », « Gearbox », « Engine braking »)
  combustion(throttle, dt) {
    const E = this.E;
    const travel = this.travelSpeed;
    // sens de marche
    if (throttle < 0 && this.gear > 0 && travel < 1) this.gear = -1;
    else if (throttle > 0 && this.gear < 0 && travel > -1) this.gear = 1;
    // passage des rapports selon la vitesse « route » des roues motrices
    this.shiftTimer -= dt; this.shiftCut -= dt;
    if (this.hasDrivenGround && this.shiftTimer <= 0 && this.gear > 0) {
      const roadRpm = Math.abs(this.drivenRolling() * this.gearRatio()) * RPM;
      if (this.gear < E.gears.length && (roadRpm > E.shiftUp || (this.atLimiter && roadRpm * 1.15 > E.max - LIMITER_BAND))) { this.gear++; this.shiftTimer = SHIFT_DELAY; this.shiftCut = SHIFT_CUT; }
      else if (roadRpm < E.shiftDown && this.gear > 1) { this.gear--; this.shiftTimer = SHIFT_DELAY; }
    }
    const ratio = this.gearRatio();
    const gearboxRpm = this.drivenTurning() * ratio * RPM; // le régime que les roues imposent
    const gbAbs = Math.abs(gearboxRpm);
    const th = Math.abs(throttle);
    const release = E.idle * 1.25;
    // embrayage : fermé au-dessus du régime de décollage, patine au démarrage (au régime de couple maxi)
    let engineRpm, clutch;
    const launchRpm = lerp(E.idle, E.idle + (E.max - E.idle) * 0.42, th);
    if (gbAbs >= release || (th < 0.25 && gbAbs >= E.idle)) { clutch = 1; engineRpm = Math.max(gbAbs, E.idle); }
    else if (th > 0.05) { clutch = clamp01(th * 1.2); engineRpm = Math.max(gbAbs, launchRpm); }
    else { clutch = 0; engineRpm = E.idle; }
    this.clutch = clutch;
    // limiteur doux sur les 250 derniers tr/min
    this.atLimiter = engineRpm > E.max - LIMITER_BAND;
    const limiter = inverseLerp(E.max, E.max - LIMITER_BAND, engineRpm);
    const curve = TORQUE_CURVE.evaluate((engineRpm - E.idle) / (E.max - E.idle));
    let tq = E.torque * curve * th * limiter * (this.shiftCut > 0 ? 0.15 : 1);
    // frein moteur : grandit avec le régime, contre le sens de rotation
    const eb = clutch >= 1 ? E.brake * inverseLerp(release, E.max * 0.9, gbAbs) * Math.sign(gearboxRpm) : 0;
    const total = (tq * clutch - eb) * ratio;
    // régime affiché (lissé)
    const target = clutch >= 1 ? engineRpm : lerp(E.idle, launchRpm, th);
    this.rpm += (target - this.rpm) * Math.min(1, dt * (target > this.rpm ? 14 : 9));
    return [total, E.inertia * ratio * ratio];
  }

  // moteur électrique : couple maxi dès l'arrêt, puissance constante ensuite, limiteur de vitesse qui freine
  electric(throttle, dt) {
    const M = this.M;
    const motorSpeed = Math.abs(this.drivenTurning()) * M.ratio;
    this.rpm = motorSpeed * RPM;
    const torque = Math.min(M.torque, (M.power * 1000) / Math.max(motorSpeed, 1));
    let pull = this.rpm >= M.maxRpm ? 0 : throttle * torque * M.ratio;
    const kmh = Math.abs(this.speedForward) * 3.6, limit = M.limit;
    if (limit > 0 && kmh > limit) {
      const along = Math.sign(this.speedForward);
      const hold = -clamp01((kmh - limit) / 1) * torque * M.ratio;
      pull = along * Math.min(pull * along, hold);
    }
    this.gear = throttle < 0 ? -1 : 1;
    return [pull, M.inertia * M.ratio * M.ratio];
  }

  // pour l'affichage et le son
  skid() { let s = 0; for (const w of this.wheels) if (w.isGrounded) s = Math.max(s, w.skid); return s; }
  frontSteer() { const a = this.axles[0]; return (a.left.steerAngle + a.right.steerAngle) / 2; }
  rearSteer() { const a = this.axles[1]; return (a.left.steerAngle + a.right.steerAngle) / 2; }
}
