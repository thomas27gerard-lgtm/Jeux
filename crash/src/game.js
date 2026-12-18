// La partie : niveaux, chrono, voitures, mannequins, réseau.
// L'hôte fait tourner la physique et envoie l'état ~30 fois par seconde ; les autres l'affichent.
import * as THREE from 'three';
import { Arena } from './arena.js';
import { CarMesh } from './carmesh.js';
import { Dummy } from './dummy.js';
import { Fx } from './fx.js';
import { Physics, CAR } from './physics.js';
import { Player } from './player.js';
import { Voice, randLine } from './voice.js';
import { LEVELS, PANNES, inHole, spawnPoint, ARENA } from './levels.js';
import * as A from './audio.js';

const SNAP_DT = 1 / 30;
const INTERP = 0.085; // retard d'affichage chez les invités (s)
const fmt = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export class Game {
  constructor({ renderer, hud, net, solo, myName }) {
    this.renderer = renderer; this.hud = hud; this.net = net; this.solo = solo; this.myName = myName;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 300);
    this.arena = new Arena(this.scene);
    this.fx = new Fx(this.scene);
    this.voice = new Voice(hud);
    this.me = new Player();
    this.mySlot = solo ? 0 : net.slot;
    this.cars = []; this.cones = []; // CarMesh, cônes
    this.dummies = new Map(); // id -> { d: Dummy, pos, yaw, mode, sp, target }
    this.myDummy = new Dummy(this.scene, this.mySlot, myName);
    this.myDummy.group.visible = false;
    this.st = { s: 'attente', lv: 0, tl: 0, gen: 0, ih: [], seats: [], stT: 0 }; // état affiché
    this.hs = null; // état de la partie (seulement chez l'hôte)
    this.shownGen = -1;
    this.buf = []; // instantanés reçus
    this.t = 0; this.snapT = 0; this.pT = 0; this.driveT = 0;
    this.shake = 0; this.chase = false; this.camPos = new THREE.Vector3(); this.timeScale = 1; this.slowT = 0;
    this.lastVel = []; this.hornLog = []; this.cool = {};
    this.prevSeat = null;
    this.lastDrive = '';
    this.isHost = net.isHost;
    if (this.isHost) this.becomeHost(null);
    this.respawn();
    this.bindNet();
    if (this.isHost) { this.sayAll('bienvenue'); this.cool.attente = 14; }
  }

  // ---------- réseau ----------
  bindNet() {
    const n = this.net;
    n.on('s', (m) => { if (!this.isHost) this.receiveSnap(m); });
    n.on('p', (m) => this.receivePlayer(m));
    n.on('act', (m) => { if (this.isHost) this.hostAct(m); });
    n.on('say', (m) => this.voice.say(m.k, m.i, m.n));
    n.on('host', (id) => { if (id === n.id && !this.isHost && !this.solo) this.becomeHost(this.lastSnap); });
    n.on('left', (id) => { const d = this.dummies.get(id); if (d) { d.d.dispose(); this.dummies.delete(id); } });
    n.on('need-sync', () => {});
  }
  sayAll(k, name = '') { this.net.broadcast('say', { k, i: randLine(k), n: name }); }

  becomeHost(snap) {
    this.isHost = true;
    this.phys = new Physics();
    this.hs = { ...this.st, ih: [...(this.st.ih || [])] };
    if (snap) {
      this.hs = { ...snap.st, ih: [...snap.st.ih] };
      this.phys.loadLevel(LEVELS[this.hs.lv]);
      this.phys.restore(snap);
      this.phys.cars.forEach((c, i) => { c.seats = [...(snap.st.seats[i] || [0, 0, 0, 0])]; c.inHole = !!snap.st.ih[i]; });
    } else this.phys.loadLevel(LEVELS[0]);
  }

  // l'hôte reçoit une action d'un joueur (ou de lui-même)
  hostAct(m) {
    const P = this.phys; if (!P) return;
    const car = P.cars[m.car];
    const from = m.from || this.net.id || 1;
    switch (m.a) {
      case 'drive':
        if (car && car.seats[0] === from) car.input = { th: m.th, st: m.st, br: m.br, horn: m.horn };
        if (car && m.hornPress) this.hornSpam(car);
        break;
      case 'enter': {
        if (!car || P.cars.some((c) => c.seats.includes(from))) break;
        const s = car.seats.findIndex((x) => !x);
        if (s >= 0) car.seats[s] = from;
        break;
      }
      case 'exit':
        for (const c of P.cars) { const i = c.seats.indexOf(from); if (i >= 0) { c.seats[i] = 0; if (i === 0) c.input = { th: 0, st: 0, br: 0, horn: 0 }; } }
        break;
      case 'push': if (car && this.hs.s !== 'brief') P.push({ car: m.car, px: m.px, pz: m.pz, dx: m.dx, dz: m.dz }); break;
      case 'cone': P.push({ cone: m.i, px: P.cones[m.i]?.body.position.x || 0, pz: P.cones[m.i]?.body.position.z || 0, dx: m.dx, dz: m.dz }); break;
      case 'flip':
        if (car && car.seats.includes(from) && this.hs.s === 'play') { P.flip(car); this.hs.tl -= 5; this.sayAll('retourne'); }
        break;
      case 'start':
        if (this.hs.s === 'attente' || this.hs.s === 'fin') this.hostLoad(0);
        break;
    }
  }

  hornSpam(car) {
    const now = this.t;
    this.hornLog = this.hornLog.filter((x) => now - x < 3); this.hornLog.push(now);
    if (this.hornLog.length >= 6 && !(this.cool.klaxon > 0)) { this.sayAll('klaxon'); this.cool.klaxon = 25; this.hornLog = []; }
  }

  hostLoad(lv) {
    const P = this.phys;
    P.loadLevel(LEVELS[lv]);
    const hs = this.hs;
    hs.lv = lv; hs.gen++; hs.s = 'brief'; hs.stT = 4.5; hs.tl = LEVELS[lv].time;
    hs.ih = P.cars.map(() => false);
    this.sayAll('l' + lv);
    this.said30 = this.said10 = false;
  }

  // logique de la partie (hôte)
  hostUpdate(dt) {
    const st = this.hs, P = this.phys;
    for (const k in this.cool) this.cool[k] -= dt;
    if (st.s === 'attente' && this.cool.attente !== undefined && this.cool.attente <= 0 && !this.saidWait) { this.saidWait = true; this.sayAll('attente'); }
    // ralenti au moment où une voiture tombe
    this.slowT -= dt;
    this.timeScale += ((this.slowT > 0 ? 0.3 : 1) - this.timeScale) * Math.min(1, dt * 8);
    P.frozen = st.s === 'brief';
    P.step(dt * this.timeScale);
    st.stT -= dt;
    if (st.s === 'brief' && st.stT <= 0) { st.s = 'play'; }
    if (st.s === 'play') {
      st.tl -= dt;
      P.cars.forEach((c, i) => {
        const p = c.body.position;
        if (!st.ih[i] && inHole(p.x, p.y, p.z)) {
          st.ih[i] = true; this.slowT = 1.0;
          if (st.ih.every(Boolean)) { st.s = 'ok'; st.stT = 6; this.sayAll('reussi'); }
          else this.sayAll('voiture');
        }
      });
      if (st.tl <= 30 && !this.said30 && st.tl > 0) { this.said30 = true; this.sayAll('trente'); }
      if (st.tl <= 10 && !this.said10 && st.tl > 0) { this.said10 = true; this.sayAll('dix'); }
      if (st.s === 'play' && st.tl <= 0) { st.s = 'fail'; st.stT = 4.5; this.sayAll('temps'); }
      // indice pour la voiture sans moteur
      if (P.cars.some((c) => c.pannes.includes('moteur') && c.input.th) && !(this.cool.pousse > 0)) { this.cool.pousse = 40; this.sayAll('pousse'); }
    }
    if (st.s === 'ok' && st.stT <= 0) {
      if (st.lv + 1 < LEVELS.length) this.hostLoad(st.lv + 1);
      else { st.s = 'fin'; st.stT = 14; this.sayAll('fin'); }
    }
    if (st.s === 'fin' && st.stT <= 0) this.hostLoad(0);
    if (st.s === 'fail' && st.stT <= 0) this.hostLoad(st.lv);
    // instantané
    const snap = P.snapshot();
    st.seats = P.cars.map((c) => [...c.seats]);
    snap.st = { ...st, ih: [...st.ih] };
    this.applySnap(snap, true);
    this.snapT -= dt;
    if (this.snapT <= 0 && this.net.online) { this.snapT = SNAP_DT; this.net.send({ t: 's', ...snap, T: performance.now() }); }
  }

  receiveSnap(m) {
    m.at = performance.now() / 1000;
    this.buf.push(m);
    if (this.buf.length > 30) this.buf.shift();
    this.lastSnap = m;
  }

  // affichage des invités : interpolation entre deux instantanés
  clientUpdate() {
    if (!this.buf.length) return;
    const rt = performance.now() / 1000 - INTERP;
    let a = this.buf[0], b = this.buf[0];
    for (let i = 0; i < this.buf.length - 1; i++) { if (this.buf[i].at <= rt && this.buf[i + 1].at >= rt) { a = this.buf[i]; b = this.buf[i + 1]; break; } }
    if (rt > this.buf[this.buf.length - 1].at) a = b = this.buf[this.buf.length - 1];
    const k = a === b ? 0 : (rt - a.at) / (b.at - a.at);
    if (a.st.gen !== b.st.gen) { this.applySnap(b, false); return; }
    const lerpArr = (x, y, n) => {
      const out = [...y];
      for (let i = 0; i < Math.min(x.length, y.length); i++) out[i] = x[i] + (y[i] - x[i]) * k;
      // quaternion : interpolation sphérique
      const qa = new THREE.Quaternion(x[3], x[4], x[5], x[6]), qb = new THREE.Quaternion(y[3], y[4], y[5], y[6]);
      qa.slerp(qb, k); out[3] = qa.x; out[4] = qa.y; out[5] = qa.z; out[6] = qa.w;
      if (n > 7) out[16] = y[16];
      return out;
    };
    const snap = { st: b.st, cars: b.cars.map((c, i) => (a.cars[i] ? lerpArr(a.cars[i], c, c.length) : c)), cones: b.cones.map((c, i) => (a.cones[i] ? lerpArr(a.cones[i], c, 7) : c)) };
    this.applySnap(snap, b !== this.appliedRaw);
    this.appliedRaw = b;
  }

  // applique un état (hôte : direct ; invité : interpolé). fresh = nouvel instantané (pour détecter les chocs)
  applySnap(snap, fresh) {
    const st = snap.st;
    const prev = this.st;
    // nouveau niveau ou niveau relancé
    if (st.gen !== this.shownGen) this.buildLevel(st.lv, st.gen);
    // changements d'état
    if (prev.s !== st.s || prev.gen !== st.gen) this.onState(st.s, st);
    (st.ih || []).forEach((v, i) => { if (v && !(prev.ih || [])[i] && prev.gen === st.gen) this.onCarIn(i); });
    this.st = st;
    // voitures
    snap.cars.forEach((s, i) => {
      const c = this.cars[i]; if (!c) return;
      c.apply(s); c.seats = st.seats[i] || [0, 0, 0, 0];
    });
    snap.cones.forEach((s, i) => { const c = this.cones[i]; if (c) { c.position.set(s[0], s[1], s[2]); c.quaternion.set(s[3], s[4], s[5], s[6]); } });
    // chocs : grosse variation de vitesse entre deux instantanés
    if (fresh) this.detectImpacts();
    // mon siège
    this.syncSeat();
  }

  detectImpacts() {
    const now = this.t;
    if (this.lastImpactCheck && now - this.lastImpactCheck < SNAP_DT * 0.9) return;
    this.lastImpactCheck = now;
    this.cars.forEach((c, i) => {
      const lv = this.lastVel[i];
      if (lv) {
        const dv = Math.hypot(c.vel.x - lv.x, c.vel.y - lv.y, c.vel.z - lv.z);
        if (dv > 3.2) {
          A.crash(c.pos, dv);
          this.fx.sparks(c.pos.clone().add(new THREE.Vector3(0, 0.2, 0)), Math.min(30, Math.round(dv * 2)));
          this.fx.dust(c.pos, 4);
          const mine = this.me.seat?.car === i;
          const d = mine ? 0 : this.me.pos.distanceTo(c.pos);
          this.shake = Math.max(this.shake, Math.min(1, dv / 10) * Math.max(0, 1 - d / 25) * (mine ? 1.4 : 0.8));
        }
      }
      this.lastVel[i] = c.vel.clone();
    });
  }

  onState(s, st) {
    const L = LEVELS[st.lv];
    if (s === 'brief') { this.hud.big(L.name, '#ffd21a', 4, L.brief); A.alarm(); this.countdown = 3; }
    if (s === 'play') { this.hud.big('GO !', '#4dff7a', 1.2); A.beep(true); }
    if (s === 'ok') { this.hud.big('ESSAI RÉUSSI', '#4dff7a', 5, `Temps restant : ${fmt(st.tl)}`); A.success(); }
    if (s === 'fail') { this.hud.big('TEMPS ÉCOULÉ', '#ff5050', 4, 'On recommence l\'essai.'); A.fail(); }
    if (s === 'fin') { this.hud.big('PROTOCOLE TERMINÉ', '#7fd4ff', 12, 'Bravo, mannequins. Le labo recommence dans un instant.'); A.success(); }
  }

  onCarIn(i) {
    const c = this.cars[i];
    A.carIn(); A.flashPop();
    this.hud.flash(0.8);
    if (c) { this.fx.flash(c.pos); this.fx.dust(c.pos, 10); }
    setTimeout(() => { A.flashPop(); this.hud.flash(0.5); if (c) this.fx.flash(c.pos); }, 220);
    setTimeout(() => { A.flashPop(); this.hud.flash(0.4); if (c) this.fx.flash(c.pos); }, 420);
  }

  buildLevel(lv, gen) {
    this.shownGen = gen;
    const L = LEVELS[lv];
    this.arena.buildLevel(L);
    for (const c of this.cars) c.dispose();
    A.stopEngines();
    this.cars = L.cars.map((spec, i) => { const c = new CarMesh(this.scene, spec, i); c.apply([spec.x, 0.72, spec.z, 0, Math.sin(spec.yaw / 2), 0, Math.cos(spec.yaw / 2), 0, 0, 0, 0, CAR.rest, CAR.rest, CAR.rest, CAR.rest, 0, 0, 0]); return c; });
    this.lastVel = [];
    for (const c of this.cones || []) this.scene.remove(c);
    this.cones = L.cones.map(() => this.makeCone());
    // en cas de nouveau niveau : tout le monde revient au départ
    this.me.mode = 'foot'; this.me.seat = null; this.prevSeat = null;
    this.respawn();
  }

  makeCone() {
    if (!this.coneGeo) {
      this.coneGeo = new THREE.ConeGeometry(0.2, 0.62, 16).translate(0, 0.04, 0);
      this.coneBase = new THREE.BoxGeometry(0.4, 0.06, 0.4).translate(0, -0.3, 0);
      this.coneMat = new THREE.MeshStandardMaterial({ color: 0xff5a10, roughness: 0.5 });
      this.coneStripe = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
    }
    const g = new THREE.Group();
    const c = new THREE.Mesh(this.coneGeo, this.coneMat); c.castShadow = true; g.add(c);
    const b = new THREE.Mesh(this.coneBase, this.coneMat); b.castShadow = true; g.add(b);
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.1, 16), this.coneStripe); s.position.y = 0.05; g.add(s);
    this.scene.add(g);
    return g;
  }

  respawn() {
    const sp = spawnPoint(this.mySlot);
    this.me.pos.set(sp.x, 0, sp.z); this.me.vel.set(0, 0, 0); this.me.mode = 'foot';
    this.me.yaw = sp.yaw;
    this.wantYaw = sp.yaw;
  }

  // ---------- mon siège ----------
  myId() { return this.solo ? 1 : this.net.id; }
  syncSeat() {
    const id = this.myId();
    let seat = null;
    this.cars.forEach((c, i) => { const s = (c.seats || []).indexOf(id); if (s >= 0) seat = { car: i, idx: s }; });
    const had = this.prevSeat;
    if (seat && (!had || had.car !== seat.car || had.idx !== seat.idx)) {
      this.me.mode = 'seat'; this.me.seat = seat; this.wantYaw = Math.PI; this.wantPitch = -0.08;
      A.door(this.cars[seat.car].pos);
      const c = this.cars[seat.car];
      if (seat.idx === 0 && c.pannes.length) this.hud.big('⚠ ' + c.pannes.map((p) => PANNES[p]).join(' · '), '#ff6060', 3);
    }
    if (!seat && had) {
      // sortie : à côté de la portière
      const c = this.cars[had.car];
      if (c) {
        const [sx, , sz] = CAR.seats[had.idx];
        const side = new THREE.Vector3(Math.sign(sx) * 1.5, 0, sz).applyQuaternion(c.quat).add(c.pos);
        this.me.pos.set(side.x, Math.max(c.pos.y - 0.7, side.y - 0.7), side.z);
        this.me.vel.set(c.vel.x, 0, c.vel.z);
        this.wantYaw = c.yaw() + Math.PI;
        A.door(c.pos);
      }
      this.me.mode = 'foot'; this.me.seat = null;
    }
    this.prevSeat = seat;
  }

  // ---------- boucle ----------
  update(dt, input) {
    this.t += dt;
    if (this.wantYaw != null) { input.yaw = this.wantYaw; input.pitch = this.wantPitch ?? -0.05; this.wantYaw = null; this.wantPitch = null; }
    if (this.isHost) this.hostUpdate(dt); else this.clientUpdate();
    const me = this.me;
    const st = this.st;
    // commandes
    if (input.enterPressed) {
      if (me.mode === 'seat') this.net.act('exit');
      else if (me.mode === 'foot') { const n = this.nearestCar(); if (n) this.net.act('enter', { car: n.id }); }
    }
    if (input.startPressed && this.isHost && (st.s === 'attente' || st.s === 'fin')) this.net.act('start');
    if (input.chasePressed) this.chase = !this.chase;
    // conduite
    if (me.mode === 'seat') {
      me.yaw = input.yaw; me.pitch = input.pitch;
      input.yaw = Math.max(Math.PI - 2.3, Math.min(Math.PI + 2.3, input.yaw));
      if (me.seat.idx === 0) {
        const d = { th: input.mz, st: -input.mx, br: input.brake ? 1 : 0, horn: input.horn ? 1 : 0 };
        const key = `${d.th}${d.st}${d.br}${d.horn}`;
        this.driveT -= dt;
        if (key !== this.lastDrive || this.driveT <= 0 || input.hornPressed) {
          this.net.act('drive', { car: me.seat.car, ...d, hornPress: input.hornPressed ? 1 : 0 });
          this.lastDrive = key; this.driveT = 0.1;
        }
        if (input.flipPressed) this.net.act('flip', { car: me.seat.car });
      } else if (input.flipPressed) this.net.act('flip', { car: me.seat.car });
    } else {
      me.yaw = input.yaw; me.pitch = input.pitch;
      me.update(dt, input, {
        colliders: this.arena.colliders, cars: this.cars, walk: this.arena.walk,
        cones: this.cones.map((c) => c.position),
        onPush: (car, px, pz, dx, dz) => this.net.act('push', { car: car.id, px, pz, dx, dz }),
        onPushCone: (i, dx, dz) => this.net.act('cone', { i, dx, dz }),
        onHit: (car, sp) => { A.thud(me.pos); A.crash(me.pos, sp); this.hud.hit(); this.shake = 1; if (!(this.cool.ecrase > 0)) { this.cool.ecrase = 12; this.net.broadcast('say', { k: 'ecrase', i: randLine('ecrase'), n: this.myName }); } },
        onPit: () => { this.respawn(); if (!(this.cool.tombe > 0)) { this.cool.tombe = 10; this.net.broadcast('say', { k: 'tombe', i: randLine('tombe'), n: this.myName }); } },
        onStep: () => A.step(), onJump: () => A.jump(), onLand: (v) => { A.thud(me.pos); this.shake = Math.max(this.shake, Math.min(0.6, v / 25)); },
      });
    }
    if (!this.isHost) for (const k in this.cool) this.cool[k] -= dt;
    // envoyer ma position
    this.pT -= dt;
    if (this.pT <= 0 && this.net.online) {
      this.pT = 1 / 15;
      const p = me.pos;
      this.net.send({ t: 'p', x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), yaw: +me.yaw.toFixed(2), m: me.mode, sp: +me.speed.toFixed(1), slot: this.mySlot, n: this.myName });
    }
    this.updateVisuals(dt);
    this.updateHud(dt);
  }

  nearestCar() {
    let best = null, bd = 3.8;
    for (const c of this.cars) {
      if (c.upright() < 0.3) continue;
      const d = Math.hypot(c.pos.x - this.me.pos.x, c.pos.z - this.me.pos.z);
      if (d < bd && Math.abs(c.pos.y - this.me.pos.y) < 2.5 && (c.seats || []).some((x) => !x)) { bd = d; best = c; }
    }
    return best;
  }

  receivePlayer(m) {
    if (m.from === this.net.id) return;
    let d = this.dummies.get(m.from);
    if (!d) { d = { d: new Dummy(this.scene, m.slot ?? 0, m.n || 'Joueur'), pos: new THREE.Vector3(m.x, m.y, m.z), yaw: m.yaw }; this.dummies.set(m.from, d); }
    d.target = new THREE.Vector3(m.x, m.y, m.z); d.tyaw = m.yaw; d.mode = m.m; d.sp = m.sp;
  }

  updateVisuals(dt) {
    const t = this.t;
    // voitures
    for (const c of this.cars) {
      c.update(dt, t, this.fx);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(c.quat);
      const slip = Math.abs(right.dot(c.vel));
      const grounded = c.susp.some((s) => s < CAR.rest - 0.005);
      A.engine({ id: c.id, pos: c.pos, speed: c.speed, th: c.flags & 8, horn: c.flags & 4, slip: grounded ? slip + (c.flags & 1 && Math.abs(c.speed) > 6 ? 3 : 0) : 0, dead: c.pannes.includes('moteur') }, dt);
      if (grounded && (slip > 3 || (Math.abs(c.speed) > 9 && Math.random() < 0.2))) {
        for (const wi of [2, 3]) {
          const [x, , z] = CAR.wheels[wi];
          if (Math.random() < 0.5) this.fx.dust(new THREE.Vector3(x, -0.7, z).applyQuaternion(c.quat).add(c.pos), 1);
        }
      }
    }
    // autres mannequins
    const seatOf = (id) => { for (const c of this.cars) { const i = (c.seats || []).indexOf(id); if (i >= 0) return { c, i }; } return null; };
    for (const [id, d] of this.dummies) {
      const s = seatOf(id);
      if (s) {
        d.d.group.position.copy(s.c.seatBase(s.i));
        d.d.group.quaternion.copy(s.c.quat);
        d.d.pose('sit', dt, 0, s.i === 0);
        continue;
      }
      if (d.target) d.pos.lerp(d.target, Math.min(1, dt * 12));
      let dy = (d.tyaw ?? 0) - d.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); d.yaw += dy * Math.min(1, dt * 12);
      d.d.group.position.copy(d.pos);
      d.d.group.quaternion.setFromEuler(new THREE.Euler(0, d.yaw + Math.PI, 0));
      d.d.pose(d.mode === 'fly' ? 'fly' : 'walk', dt, d.sp || 0);
    }
    // mon mannequin : visible assis (on voit ses bras et ses jambes)
    const md = this.myDummy;
    if (this.me.mode === 'seat' && this.cars[this.me.seat.car]) {
      const c = this.cars[this.me.seat.car];
      md.group.visible = true; md.head.visible = this.chase; md.label.visible = false;
      md.group.position.copy(c.seatBase(this.me.seat.idx));
      md.group.quaternion.copy(c.quat);
      md.pose('sit', dt, 0, this.me.seat.idx === 0);
    } else md.group.visible = false;
    this.fx.update(dt);
    this.arena.update(dt, t, this.cars.map((c) => c.pos), this.voice.speaking);
    this.updateCamera(dt);
  }

  updateCamera(dt) {
    const cam = this.camera, me = this.me;
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const sh = this.shake * this.shake * 0.25;
    let fov = 75;
    if (me.mode === 'seat' && this.cars[me.seat.car]) {
      const c = this.cars[me.seat.car];
      if (this.chase) {
        const yaw = c.yaw();
        const want = new THREE.Vector3(-Math.sin(yaw) * 7.5, 3.2, -Math.cos(yaw) * 7.5).add(c.pos);
        this.camPos.lerp(want, Math.min(1, dt * 5));
        cam.position.copy(this.camPos);
        cam.lookAt(c.pos.x, c.pos.y + 1, c.pos.z);
      } else {
        cam.position.copy(c.seatWorld(me.seat.idx));
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(me.pitch, me.yaw, 0, 'YXZ'));
        cam.quaternion.copy(c.quat).multiply(q);
        this.camPos.copy(cam.position);
      }
      fov = 75 + Math.min(14, Math.abs(c.speed) * 0.8);
    } else {
      me.eye(cam.position);
      const roll = me.mode === 'fly' ? this.t * 7 : 0;
      cam.quaternion.setFromEuler(new THREE.Euler(me.mode === 'fly' ? this.t * 5 : me.pitch, me.yaw, roll, 'YXZ'));
      this.camPos.copy(cam.position);
      if (me.speed > 6) fov = 80;
    }
    if (sh > 0) { cam.position.x += (Math.random() - 0.5) * sh; cam.position.y += (Math.random() - 0.5) * sh; cam.rotateZ((Math.random() - 0.5) * sh * 0.3); }
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix(); }
    A.setListener(cam.position, new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion));
  }

  updateHud(dt) {
    const st = this.st, L = LEVELS[st.lv], hud = this.hud;
    hud.update(dt);
    const total = L.cars.length, done = (st.ih || []).filter(Boolean).length;
    const playing = st.s !== 'attente';
    hud.top(playing ? `${L.name}` : 'Centre d\'essais', playing ? fmt(st.s === 'brief' ? L.time : st.tl) : '--:--', playing ? `Voitures dans le trou : ${done} / ${total}` : '', st.s === 'play' && st.tl < 15);
    this.arena.drawScreen({
      title: playing ? L.name.toUpperCase() : 'CENTRE D\'ESSAIS',
      timer: playing ? fmt(st.s === 'brief' ? L.time : st.tl) : '--:--',
      cars: playing ? `VÉHICULES DANS LE TROU : ${done} / ${total}` : 'EN ATTENTE DES MANNEQUINS',
      note: st.s === 'ok' ? 'ESSAI RÉUSSI' : st.s === 'fail' ? 'ÉCHEC — ON RECOMMENCE' : L.brief.split('. ')[0],
      color: st.s === 'play' && st.tl < 15 ? '#ff4040' : st.s === 'ok' ? '#4dff7a' : '#ffd21a',
    });
    // compte à rebours
    if (st.s === 'brief') {
      const n = Math.ceil(st.stT);
      if (n <= 3 && n !== this.lastCount && n > 0) { this.lastCount = n; A.beep(); hud.big(String(n), '#ffd21a', 0.9); }
    } else this.lastCount = null;
    hud.wait(st.s === 'attente', this.isHost ? 'Appuie sur <b>Entrée</b> pour commencer les essais.' : 'L\'hôte va lancer les essais…', this.isHost, this.solo ? '' : this.net.code);
    // aides contextuelles
    const me = this.me;
    if (me.mode === 'seat') {
      const c = this.cars[me.seat.car];
      const drv = me.seat.idx === 0;
      hud.prompt('');
      hud.help(drv ? '<b>ZQSD</b> conduire · <b>Espace</b> frein à main · <b>H</b> / <b>clic</b> klaxon · <b>R</b> remettre sur roues · <b>C</b> caméra · <b>E</b> sortir'
        : 'Tu es passager. <b>C</b> caméra · <b>E</b> sortir');
      hud.speed(Math.abs(c?.speed || 0) * 3.6, c?.pannes.length ? c.pannes.map((p) => `⚠ ${PANNES[p]}`).join('<br>') : '');
    } else {
      const n = me.mode === 'foot' ? this.nearestCar() : null;
      hud.prompt(n ? `<b>E</b> : monter (${(n.seats || []).every((x) => !x) ? 'conducteur' : (n.seats[0] ? 'passager' : 'conducteur')})${n.pannes.length ? ` — <span class="warn">${n.pannes.map((p) => PANNES[p]).join(', ')}</span>` : ''}` : '');
      hud.help(me.pushing > 0 ? '<b>Tu pousses !</b> Plus on est nombreux, plus ça avance.' : '<b>ZQSD</b> marcher · <b>Maj</b> courir · <b>Espace</b> sauter · <b>E</b> monter dans une voiture · marcher contre une voiture = la <b>pousser</b>');
      hud.speed(null);
    }
    // liste des joueurs
    if (!this.solo) {
      const names = this.net.roster.map((p) => `<span style="color:${['#ffc61a', '#ff7a1a', '#4fc8ff', '#9be02a'][p.slot % 4]}">${p.name.replace(/</g, '')}${p.id === this.net.hostId ? ' ★' : ''}</span>`).join(' ');
      hud.roster(names);
    }
  }

  render() { this.renderer.render(this.scene, this.camera); }
  resize() { this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); }
}

export { ARENA };
