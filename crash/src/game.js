// La partie : niveaux, chrono, véhicules, mannequins, lampes, réseau.
// L'hôte fait tourner la physique et envoie l'état ~30 fois par seconde ; les autres l'affichent.
import * as THREE from 'three';
import { Arena } from './arena.js';
import { CarMesh } from './carmesh.js';
import { EnginMesh } from './enginmesh.js';
import { Dummy } from './dummy.js';
import { Fx } from './fx.js';
import { Physics, VEH } from './physics.js';
import { Player } from './player.js';
import { Voice, randLine } from './voice.js';
import { LEVELS, PANNES, inHole, inZone, spawnPoint, RESET_BUTTON, scores, loopLevel, duelLevel } from './levels.js';
import { installLoop } from './loop.js';
import { installDuel } from './duel.js';
import * as A from './audio.js';

const SNAP_DT = 1 / 30;
const INTERP = 0.085; // retard d'affichage chez les invités (s)
const fmt = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const ENGIN_NAME = { chariot: 'chariot élévateur', grue: 'mini-grue', remorque: 'remorque' };

export class Game {
  constructor({ renderer, hud, net, solo, myName, testMode = false }) {
    this.renderer = renderer; this.hud = hud; this.net = net; this.solo = solo; this.myName = myName;
    this.testMode = solo && testMode; // mode test : choix de l'essai, pas de chrono
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 300);
    this.scene.add(this.camera);
    this.arena = new Arena(this.scene);
    this.fx = new Fx(this.scene);
    this.voice = new Voice(hud);
    this.me = new Player();
    this.mySlot = solo ? 0 : net.slot;
    this.cars = []; this.cones = []; this.lamps = []; // véhicules, cônes, lampes
    this.dummies = new Map(); // id -> { d: Dummy, pos, yaw, mode, sp, target }
    this.myDummy = new Dummy(this.scene, this.mySlot, myName);
    this.myDummy.group.visible = false;
    this.st = { s: 'attente', lv: 0, tl: 0, gen: 0, ih: [], seats: [], stT: 0, lamps: [] }; // état affiché
    this.hs = null; // état de la partie (seulement chez l'hôte)
    this.shownGen = -1;
    this.buf = []; // instantanés reçus
    this.t = 0; this.snapT = 0; this.pT = 0; this.driveT = 0;
    this.shake = 0; this.chase = false; this.camPos = new THREE.Vector3(); this.timeScale = 1; this.slowT = 0;
    this.lastVel = []; this.hornLog = []; this.cool = {}; this.alonePush = 0;
    this.prevSeat = null;
    this.lastDrive = '';
    this.isHost = net.isHost;
    this.loopInit();
    this.duelInit();
    if (this.isHost) this.becomeHost(null);
    this.respawn();
    this.bindNet();
    if (this.isHost) this.sayAll('bienvenue');
  }

  // ---------- réseau ----------
  bindNet() {
    const n = this.net;
    n.on('s', (m) => { if (!this.isHost) this.receiveSnap(m); });
    n.on('p', (m) => this.receivePlayer(m));
    n.on('act', (m) => { if (this.isHost) this.hostAct(m); });
    n.on('say', (m) => this.voice.say(m.k, m.i, m.n));
    n.on('eject', (m) => { if ((m.ids || []).includes(this.myId())) this.ejected = m.car; });
    n.on('laser', (m) => { const p = new THREE.Vector3(m.x, 0, m.z); this.fx.laser(p); A.laser(); this.fx.flash(p); });
    n.on('press', () => { this.arena.pressReset(); A.thud(new THREE.Vector3(RESET_BUTTON.x, 1, RESET_BUTTON.z)); });
    n.on('host', (id) => { if (id === n.id && !this.isHost && !this.solo) this.becomeHost(this.lastSnap); });
    n.on('left', (id) => { const d = this.dummies.get(id); if (d) { d.d.dispose(); this.dummies.delete(id); } });
  }
  // niveau affiché : un essai, ou une manche du mode Boucle (construite à partir d'une petite description)
  lvl(st = this.st) {
    if (st.loop) {
      const k = JSON.stringify(st.loop.lv);
      if (k !== this._lk) { this._lk = k; this._lc = loopLevel(st.loop.lv); }
      return this._lc;
    }
    if (st.duel) {
      const k = 'd' + JSON.stringify(st.duel.lv);
      if (k !== this._lk) { this._lk = k; this._lc = duelLevel(st.duel.lv); }
      return this._lc;
    }
    return LEVELS[st.lv] || LEVELS[0];
  }
  sayAll(k, name = '') { this.net.broadcast('say', { k, i: randLine(k), n: name }); }

  becomeHost(snap) {
    this.isHost = true;
    this.phys = new Physics();
    this.phys.solo = this.solo;
    this.hs = { ...this.st, ih: [...(this.st.ih || [])], lamps: (this.st.lamps || []).map((l) => [...l]) };
    if (snap) {
      this.hs = { ...snap.st, ih: [...snap.st.ih], lamps: (snap.st.lamps || []).map((l) => [...l]) };
      this.phys.loadLevel(this.lvl(this.hs));
      if (this.hs.loop) this.loopAdopt();
      if (this.hs.duel) this.duelAdopt();
      this.phys.restore(snap);
      this.phys.cars.forEach((c, i) => { c.seats = [...(snap.st.seats[i] || c.seats)]; });
    } else this.phys.loadLevel(LEVELS[0]);
  }

  // l'hôte reçoit une action d'un joueur (ou de lui-même)
  hostAct(m) {
    const P = this.phys; if (!P) return;
    const hs = this.hs;
    const car = P.cars[m.car];
    const from = m.from || this.net.id || 1;
    switch (m.a) {
      case 'drive':
        if (car?.spec.ecole && !this.solo) {
          // auto-école : le conducteur a les pédales, le passager avant a le volant (et un frein)
          const si = car.seats.indexOf(from), I = car.input;
          if (si === 0) { I.th = m.th; I.horn = m.horn; I.br0 = m.br; }
          else if (si === 1) { I.st = m.st; I.br1 = m.br; }
          I.br = I.br0 || I.br1 ? 1 : 0;
        } else if (car && car.seats[0] === from) car.input = { th: m.th, st: m.st, br: m.br, horn: m.horn, lift: m.lift || 0, tilt: m.tilt || 0 };
        if (car && m.hornPress) this.hornSpam();
        break;
      case 'hook': if (car?.kind === 'grue' && car.seats[0] === from && car.mode) P.toggleHook(car); break;
      case 'mode':
        if (car?.kind === 'grue' && car.seats[0] === from && (car.mode || Math.abs(P.forwardSpeed(car)) < 2.5)) car.mode = car.mode ? 0 : 1;
        break;
      case 'enter': {
        if (!this.duelAllow(m, from, car)) break;
        if (!car || P.cars.some((c) => c.seats.includes(from))) break;
        const s = car.seats.findIndex((x, i) => !x && !(car.ghost && car.ghost[i]));
        if (s >= 0) car.seats[s] = from;
        break;
      }
      case 'exit':
        for (const c of P.cars) {
          const i = c.seats.indexOf(from); if (i < 0) continue;
          c.seats[i] = 0;
          if (hs.duel && hs.s === 'play' && c.spec.team != null) hs.duel.exited[c.spec.team] = true;
          if (c.spec.ecole && i === 0) Object.assign(c.input, { th: 0, br0: 0, horn: 0, br: c.input.br1 ? 1 : 0 });
          else if (c.spec.ecole && i === 1) Object.assign(c.input, { st: 0, br1: 0, br: c.input.br0 ? 1 : 0 });
          else if (i === 0) c.input = { th: 0, st: 0, br: 0, horn: 0, lift: 0, tilt: 0 };
        }
        break;
      case 'push': if (car && hs.s !== 'brief' && this.duelAllow(m, from, car)) P.push({ car: m.car, from, px: m.px, pz: m.pz, dx: m.dx, dz: m.dz }); break;
      case 'cone': P.push({ cone: m.i, from, px: P.cones[m.i]?.body.position.x || 0, pz: P.cones[m.i]?.body.position.z || 0, dx: m.dx, dz: m.dz }); break;
      case 'flip':
        if (car && car.seats.includes(from) && hs.s === 'play' && !hs.duel) { P.flip(car); hs.tl -= 5; this.sayAll('retourne'); }
        break;
      case 'start':
        if (hs.s === 'attente' || hs.s === 'fin') this.hostLoad(0);
        break;
      case 'reset':
        this.net.broadcast('press');
        if (hs.s === 'attente') break;
        if (!(this.cool.reset > 0)) { this.cool.reset = 2; if (hs.loop) this.loopLoad(true); else if (hs.duel) this.duelLoad(true); else this.hostLoad(hs.lv, true); }
        break;
      case 'vote': case 'rocket': case 'mine': case 'skip':
        this.loopAct(m, from);
        break;
      case 'item': this.duelItem(m, from); break;
      case 'lamp': {
        const l = hs.lamps[m.i]; if (!l) break;
        if (l[3] === from) { l[0] = m.x; l[1] = m.y; l[2] = m.z; l[3] = 0; } // poser
        else if (!l[3] && !hs.lamps.some((o) => o[3] === from)) l[3] = from; // prendre
        break;
      }
    }
  }

  hornSpam() {
    const now = this.t;
    this.hornLog = this.hornLog.filter((x) => now - x < 3); this.hornLog.push(now);
    if (this.hornLog.length >= 7 && !(this.cool.klaxon > 0)) { this.sayAll('klaxon'); this.cool.klaxon = 40; this.hornLog = []; }
  }

  hostLoad(lv, isReset = false) {
    const P = this.phys;
    this.loopOff();
    this.duelOff();
    const L = LEVELS[lv];
    P.loadLevel(L);
    const hs = this.hs;
    hs.lv = lv; hs.gen++; hs.s = 'brief'; hs.stT = isReset ? 1.5 : 3; hs.tl = L.time;
    hs.ih = P.cars.map((c) => !scores(c.spec)); // seules les voitures d'essai (et remorques) comptent
    hs.lamps = (L.lamps || []).map(([x, z]) => [x, 0, z, 0]);
    this.sayAll(isReset ? 'reset' : 'l' + lv);
    this.said30 = false;
  }

  // logique de la partie (hôte)
  hostUpdate(dt) {
    const st = this.hs, P = this.phys, L = this.lvl(st);
    for (const k in this.cool) this.cool[k] -= dt;
    // ralenti au moment où une voiture tombe
    this.slowT -= dt;
    this.timeScale += ((this.slowT > 0 ? 0.35 : 1) - this.timeScale) * Math.min(1, dt * 8);
    P.frozen = st.s === 'brief' || ((!!st.loop || !!st.duel) && st.s !== 'play');
    P.step(dt * this.timeScale);
    st.stT -= dt;
    if (st.s === 'brief' && st.stT <= 0) st.s = 'play';
    // zone interdite : les mannequins sont éjectés des véhicules qui y entrent
    if (L.zone && !L.zone.foot && st.s !== 'attente') for (const c of P.cars) {
      const p = c.body.position;
      if (!c.seats.some(Boolean) || !inZone(L.zone, p.x, p.z, 0.5)) continue;
      const ids = c.seats.filter(Boolean);
      c.seats = c.seats.map(() => 0); c.input = { th: 0, st: 0, br: 0, horn: 0, lift: 0, tilt: 0 };
      this.net.broadcast('eject', { car: c.id, ids });
      if (!(this.cool.zone > 0)) { this.cool.zone = 20; this.sayAll('zone'); }
    }
    if (st.loop) this.loopUpdate(dt);
    else if (st.duel) this.duelUpdate(dt);
    else if (st.s === 'play') {
      if (!this.testMode) st.tl -= dt;
      P.cars.forEach((c, i) => {
        const p = c.body.position;
        if (!st.ih[i] && scores(c.spec) && inHole(p.x, p.y, p.z)) {
          st.ih[i] = true; this.slowT = 0.8;
          if (st.ih.every(Boolean)) { st.s = 'ok'; st.stT = 3.5; this.sayAll('reussi'); }
          else this.sayAll('voiture');
        }
      });
      if (st.tl <= 30 && !this.said30 && st.tl > 0 && L.time > 60) { this.said30 = true; this.sayAll('trente'); }
      if (st.s === 'play' && st.tl <= 0) { st.s = 'fail'; st.stT = 3; this.sayAll('temps'); }
      // un seul mannequin pousse depuis un moment : É.V.A. lui conseille d'appeler un collègue
      if (P.cars.some((c) => c.pushers === 1)) this.alonePush += dt; else this.alonePush = 0;
      if (this.alonePush > 2.5 && !(this.cool.pousse > 0)) { this.cool.pousse = 45; this.sayAll('pousse'); }
    }
    const special = st.loop || st.duel;
    if (!special && st.s === 'ok' && st.stT <= 0) {
      if (st.lv + 1 < LEVELS.length) this.hostLoad(st.lv + 1);
      else { st.s = 'fin'; st.stT = 10; this.sayAll('fin'); }
    }
    if (!special && st.s === 'fin' && st.stT <= 0) this.hostLoad(0);
    if (!special && st.s === 'fail' && st.stT <= 0) this.hostLoad(st.lv, true);
    // instantané
    const snap = P.snapshot();
    st.seats = P.cars.map((c) => [...c.seats]);
    if (st.loop) snap.ghosts = this.loopGhosts();
    snap.st = { ...st, ih: [...st.ih], lamps: st.lamps.map((l) => [+l[0].toFixed(2), +l[1].toFixed(2), +l[2].toFixed(2), l[3]]) };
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
      if (n > 7) { out[16] = y[16]; out[18] = y[18]; out[23] = y[23]; out[24] = y[24]; out[26] = y[26]; out[29] = y[29]; out[30] = y[30]; out[31] = y[31]; out[32] = y[32]; }
      return out;
    };
    const snap = { st: b.st, cars: b.cars.map((c, i) => (a.cars[i] ? lerpArr(a.cars[i], c, c.length) : c)), cones: b.cones.map((c, i) => (a.cones[i] ? lerpArr(a.cones[i], c, 7) : c)), ghosts: b.ghosts };
    this.applySnap(snap, b !== this.appliedRaw);
    this.appliedRaw = b;
  }

  // applique un état (hôte : direct ; invité : interpolé). fresh = nouvel instantané (pour détecter les chocs)
  applySnap(snap, fresh) {
    const st = snap.st;
    const prev = this.st;
    if (st.gen !== this.shownGen) this.buildLevel(st);
    this.ghosts = snap.ghosts || null;
    if (prev.s !== st.s || prev.gen !== st.gen) this.onState(st.s, st);
    (st.ih || []).forEach((v, i) => { if (v && !(prev.ih || [])[i] && prev.gen === st.gen) this.onCarIn(i); });
    this.st = st;
    snap.cars.forEach((s, i) => {
      const c = this.cars[i]; if (!c) return;
      c.apply(s); c.seats = st.seats[i] || c.seats;
    });
    snap.cones.forEach((s, i) => { const c = this.cones[i]; if (c) { c.position.set(s[0], s[1], s[2]); c.quaternion.set(s[3], s[4], s[5], s[6]); } });
    if (fresh) this.detectImpacts();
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
    if (st.loop) { this.loopOnState(s, st); return; }
    if (st.duel) { this.duelOnState(s, st); return; }
    const L = LEVELS[st.lv];
    if (s === 'brief') { this.hud.big(L.name, '#ffd21a', 3, L.brief); A.alarm(); }
    if (s === 'play') { this.hud.big('GO !', '#4dff7a', 1); A.beep(true); }
    if (s === 'ok') { this.hud.big('ESSAI RÉUSSI', '#4dff7a', 3.2, `Temps restant : ${fmt(st.tl)}`); A.success(); }
    if (s === 'fail') { this.hud.big('TEMPS ÉCOULÉ', '#ff5050', 2.8, 'On recommence l\'essai.'); A.fail(); }
    if (s === 'fin') { this.hud.big('PROTOCOLE TERMINÉ', '#7fd4ff', 9, 'Bravo, mannequins. Le labo recommence dans un instant.'); A.success(); }
  }

  onCarIn(i) {
    const c = this.cars[i];
    A.carIn(); A.flashPop();
    this.hud.flash(0.8);
    if (c) { this.fx.flash(c.pos); this.fx.dust(c.pos, 10); }
    setTimeout(() => { A.flashPop(); this.hud.flash(0.5); if (c) this.fx.flash(c.pos); }, 220);
    setTimeout(() => { A.flashPop(); this.hud.flash(0.4); if (c) this.fx.flash(c.pos); }, 420);
  }

  buildLevel(st) {
    this.shownGen = st.gen;
    const L = this.lvl(st);
    this.arena.buildLevel(L);
    this.arena.setDark(!!L.dark);
    for (const c of this.cars) c.dispose();
    A.stopEngines();
    this.cars = L.cars.map((spec, i) => {
      const kind = spec.kind || 'car', V = VEH[kind];
      const c = kind === 'car' ? new CarMesh(this.scene, spec, i) : new EnginMesh(this.scene, spec, i);
      c.apply([spec.x, V.spawnY - 0.08, spec.z, 0, Math.sin(spec.yaw / 2), 0, Math.cos(spec.yaw / 2), 0, 0, 0, 0, V.rest, V.rest, V.rest, V.rest, 0, 0, 0]);
      // phares (seulement dans le noir) : ils éclairent mal et grésillent
      if (L.dark && kind !== 'remorque') {
        const sp = new THREE.SpotLight(0xffe6b0, 40, 20, 0.42, 0.85, 1.6);
        const front = kind === 'car' ? 2.1 : V.hz + 0.2;
        sp.position.set(0, 0.25, front); sp.target.position.set(0, -0.6, front + 8);
        c.group.add(sp, sp.target); c.headlight = sp;
      }
      return c;
    });
    this.lastVel = [];
    for (const c of this.cones || []) this.scene.remove(c);
    this.cones = L.cones.map(() => this.makeCone());
    for (const l of this.lamps) this.scene.remove(l);
    this.lamps = (L.lamps || []).map(() => this.makeLamp());
    // nouveau niveau (ou essai recommencé) : tout le monde revient au départ
    this.me.mode = 'foot'; this.me.seat = null; this.prevSeat = null; this.ejected = null;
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

  // lampe de chantier portative
  makeLamp() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.16), new THREE.MeshStandardMaterial({ color: 0xffc61a, roughness: 0.5 }));
    body.position.y = 0.14; g.add(body);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.02), new THREE.MeshBasicMaterial({ color: 0xfff2c8 }));
    glass.position.set(0, 0.16, 0.085); g.add(glass);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.015, 6, 12, Math.PI), new THREE.MeshStandardMaterial({ color: 0x222222 }));
    handle.position.y = 0.28; g.add(handle);
    const light = new THREE.PointLight(0xffdca0, 14, 11, 1.4); light.position.set(0, 0.2, 0.15); g.add(light);
    g.userData.light = light;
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
      const c = this.cars[seat.car];
      this.me.mode = 'seat'; this.me.seat = seat; this.wantYaw = Math.PI; this.wantPitch = -0.08;
      this.chase = c.kind !== 'car'; // les engins se conduisent mieux en vue extérieure
      A.door(c.pos);
      if (seat.idx === 0 && c.pannes.length) this.hud.big('⚠ ' + c.pannes.map((p) => PANNES[p]).join(' · '), '#ff6060', 2.5);
    }
    if (!seat && had) {
      const c = this.cars[had.car];
      if (c && this.ejected === had.car) {
        // entré dans la zone interdite en voiture : grillé par le laser du plafond
        this.ejected = null;
        this.burn(c.seatBase(had.idx), false);
      } else {
        if (c) {
          const [sx, , sz] = c.V.seats[had.idx];
          const side = new THREE.Vector3((Math.sign(sx) || 1) * (c.V.hx + 0.6), 0, sz).applyQuaternion(c.quat).add(c.pos);
          this.me.pos.set(side.x, Math.max(0, c.pos.y - 0.7), side.z);
          this.me.vel.set(c.vel.x, 0, c.vel.z);
          this.wantYaw = c.yaw() + Math.PI;
          A.door(c.pos);
        }
        this.me.mode = 'foot'; this.me.seat = null;
      }
      this.chase = false;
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
    // E : bouton rouge, ou monter / descendre
    if (input.enterPressed) {
      if (me.mode === 'seat') this.net.act('exit');
      else if (me.mode === 'foot') {
        if (this.nearReset()) this.net.act('reset');
        else { const n = this.nearestCar(); if (n) this.net.act('enter', { car: n.id }); }
      }
    }
    // F : prendre / poser une lampe
    if (input.lampPressed && me.mode === 'foot') {
      const mine = (st.lamps || []).findIndex((l) => l[3] === this.myId());
      if (mine >= 0) {
        const f = new THREE.Vector3(-Math.sin(me.yaw), 0, -Math.cos(me.yaw)).multiplyScalar(0.7).add(me.pos);
        this.net.act('lamp', { i: mine, x: f.x, y: me.pos.y, z: f.z });
      } else { const i = this.nearestLamp(); if (i >= 0) this.net.act('lamp', { i }); }
    }
    if (this.testMode && this.hs && (input.nextPressed || input.prevPressed)) {
      const n = LEVELS.length, lv = (this.hs.lv + (input.nextPressed ? 1 : n - 1)) % n;
      this.hostLoad(lv);
    }
    if (input.startPressed && this.isHost && (st.s === 'attente' || st.s === 'fin')) this.net.act('start');
    if (input.chasePressed) this.chase = !this.chase;
    // conduite
    if (me.mode === 'seat') {
      const c = this.cars[me.seat.car];
      me.yaw = input.yaw; me.pitch = input.pitch;
      input.yaw = Math.max(Math.PI - 2.3, Math.min(Math.PI + 2.3, input.yaw));
      const ecole = c?.spec?.ecole && !this.solo;
      if (c && (me.seat.idx === 0 || (ecole && me.seat.idx === 1))) {
        const engin = c.kind !== 'car';
        const d = {
          th: input.mz, st: -input.mx, br: input.brake && !(c.kind === 'grue' && c.mode) ? 1 : 0,
          horn: (engin ? input.hornKey : input.horn) ? 1 : 0,
          lift: engin ? (input.mouseL ? 1 : 0) - (input.mouseR ? 1 : 0) : 0,
          tilt: c.kind === 'chariot' && input.xHeld ? 1 : 0,
        };
        const key = Object.values(d).join(',');
        this.driveT -= dt;
        if (key !== this.lastDrive || this.driveT <= 0 || input.hornPressed) {
          this.net.act('drive', { car: me.seat.car, ...d, hornPress: input.hornPressed ? 1 : 0 });
          this.lastDrive = key; this.driveT = 0.1;
        }
        if (c.kind === 'grue') {
          if (input.xPressed) this.net.act('mode', { car: me.seat.car });
          if (input.jumpPressed && c.mode) this.net.act('hook', { car: me.seat.car });
        }
      }
      if (input.flipPressed) this.net.act('flip', { car: me.seat.car });
    } else {
      me.yaw = input.yaw; me.pitch = input.pitch;
      me.update(dt, input, {
        colliders: this.arena.colliders, cars: this.cars, walk: this.arena.walk,
        cones: this.cones.map((c) => c.position),
        onPush: (car, px, pz, dx, dz) => { this.pushCar = car; this.net.act('push', { car: car.id, px, pz, dx, dz }); },
        onPushCone: (i, dx, dz) => this.net.act('cone', { i, dx, dz }),
        onHit: (car, sp) => { A.thud(me.pos); A.crash(me.pos, sp); this.hud.hit(); this.shake = 1; if (!(this.cool.ecrase > 0)) { this.cool.ecrase = 15; this.net.broadcast('say', { k: 'ecrase', i: randLine('ecrase'), n: this.myName }); } },
        onPit: () => { this.respawn(); if (!(this.cool.tombe > 0)) { this.cool.tombe = 15; this.net.broadcast('say', { k: 'tombe', i: randLine('tombe'), n: this.myName }); } },
        onStep: () => A.step(), onJump: () => A.jump(), onLand: (v) => { A.thud(me.pos); this.shake = Math.max(this.shake, Math.min(0.6, v / 25)); },
      });
    }
    this.loopInput(dt, input);
    this.duelInput(dt, input);
    // à pied dans la zone interdite : laser !
    const Lz = this.lvl(st).zone;
    if (Lz && st.s !== 'attente' && me.mode !== 'seat' && me.pos.y < 3 && inZone(Lz, me.pos.x, me.pos.z, -0.1)) this.burn(me.pos.clone());
    if (!this.isHost) for (const k in this.cool) this.cool[k] -= dt;
    // envoyer ma position
    this.pT -= dt;
    if (this.pT <= 0 && this.net.online) {
      this.pT = 1 / 15;
      const p = me.pos;
      this.net.send({ t: 'p', x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), yaw: +me.yaw.toFixed(2), m: me.mode, sp: +me.speed.toFixed(1), slot: this.mySlot, n: this.myName });
    }
    this.updateVisuals(dt);
    this.updateTunnel(dt);
    this.updateHud(dt);
  }

  // dans un tunnel : noir complet
  updateTunnel(dt) {
    const p = this.camera.position, T = this.lvl(this.st).tunnels || [];
    const inside = T.some((t) => p.x > t.x0 && p.x < t.x1 && p.z > t.z0 && p.z < t.z1 && p.y < t.h);
    this.tunnelK = Math.max(0, Math.min(1, (this.tunnelK || 0) + (inside ? dt * 3 : -dt * 3)));
    const el = document.getElementById('tunnel');
    if (el && el._k !== this.tunnelK) { el._k = this.tunnelK; el.style.opacity = (this.tunnelK * 0.97).toFixed(3); }
  }

  // grillé par le laser de la zone interdite, puis on réapparaît au départ
  burn(at, say = true) {
    this.net.broadcast('laser', { x: +at.x.toFixed(2), z: +at.z.toFixed(2) });
    this.hud.hit(); this.hud.flash(0.6); this.shake = 0.8;
    this.me.seat = null; this.respawn();
    if (say && !(this.cool.zone > 0)) { this.cool.zone = 15; this.net.broadcast('say', { k: 'zone', i: randLine('zone'), n: this.myName }); }
  }

  nearReset() { return Math.hypot(this.me.pos.x - RESET_BUTTON.x, this.me.pos.z - RESET_BUTTON.z) < 2.3; }

  nearestCar() {
    let best = null, bd = 4.2;
    for (const c of this.cars) {
      if (c.upright() < 0.3) continue;
      const d = Math.hypot(c.pos.x - this.me.pos.x, c.pos.z - this.me.pos.z) - (c.V.hz - 2);
      if (d < bd && Math.abs(c.pos.y - this.me.pos.y) < 2.8 && (c.seats || []).some((x) => !x)) { bd = d; best = c; }
    }
    return best;
  }

  nearestLamp() {
    let best = -1, bd = 1.8;
    (this.st.lamps || []).forEach((l, i) => {
      if (l[3]) return;
      const d = Math.hypot(l[0] - this.me.pos.x, l[2] - this.me.pos.z);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }

  receivePlayer(m) {
    if (m.from === this.net.id) return;
    let d = this.dummies.get(m.from);
    if (!d) { d = { d: new Dummy(this.scene, m.slot ?? 0, m.n || 'Joueur'), pos: new THREE.Vector3(m.x, m.y, m.z), yaw: m.yaw }; this.dummies.set(m.from, d); }
    d.target = new THREE.Vector3(m.x, m.y, m.z); d.tyaw = m.yaw; d.mode = m.m; d.sp = m.sp; d.slot = m.slot ?? 0;
  }

  updateVisuals(dt) {
    const t = this.t;
    // véhicules
    for (const c of this.cars) {
      c.update(dt, t, this.fx);
      const grounded = c.susp.some((s) => s < c.V.rest - 0.005);
      const engin = c.kind !== 'car';
      if (c.kind !== 'remorque') A.engine({ id: c.id, kind: c.kind, pos: c.pos, speed: c.speed, rpm: c.rpm, gear: c.gear, thr: c.thr, th: (c.flags & 8) || (c.flags & 16), lifting: c.flags & 16, horn: c.flags & 4, skid: grounded ? c.skid : 0, dead: c.pannes.includes('moteur') || c.pannes.includes('bloquee'), dmg: c.dmg ? c.dmg[0] : 0 }, dt);
      if (c.headlight) c.headlight.intensity = (Math.random() < 0.06 ? 4 : 32 + Math.sin(t * 23) * 6) * (c.seats.some(Boolean) || Math.abs(c.speed) > 0.5 ? 1 : 0.35);
      if (engin && grounded && c.skid > 2.5 && Math.random() < 0.5) this.fx.dust(c.pos.clone().add(new THREE.Vector3(0, -0.6, 0)), 1);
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
    this.loopVisuals(dt);
    this.duelVisuals(dt);
    this.updateCamera(dt);
    this.updateLamps(t);
    this.fx.update(dt);
    this.arena.update(dt, t, this.cars.map((c) => c.pos), this.voice.speaking);
  }

  // lampes : posées, ou tenues par un mannequin
  updateLamps(t) {
    const id = this.myId();
    (this.st.lamps || []).forEach((l, i) => {
      const g = this.lamps[i]; if (!g) return;
      const carrier = l[3];
      if (!carrier) { g.position.set(l[0], l[1], l[2]); g.rotation.set(0, 0, 0); }
      else if (carrier === id) {
        // dans ma main, en bas à droite de l'écran
        g.position.copy(new THREE.Vector3(0.34, -0.36, -0.8).applyQuaternion(this.camera.quaternion).add(this.camera.position));
        g.quaternion.copy(this.camera.quaternion);
      } else {
        const d = this.dummies.get(carrier);
        if (d) { g.position.copy(d.d.group.position).add(new THREE.Vector3(0, 1.0, 0)).add(new THREE.Vector3(0.3, 0, 0.25).applyQuaternion(d.d.group.quaternion)); g.quaternion.copy(d.d.group.quaternion); }
      }
      g.userData.light.intensity = 13 + Math.sin(t * 17 + i) * 1.5;
    });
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
        const far = c.kind === 'grue' ? 15 : c.kind === 'chariot' ? 8.5 : 7.5, up = c.kind === 'grue' ? 7 : 3.2;
        const want = new THREE.Vector3(-Math.sin(yaw) * far, up, -Math.cos(yaw) * far).add(c.pos);
        this.camPos.lerp(want, Math.min(1, dt * 5));
        cam.position.copy(this.camPos);
        const look = c.kind === 'grue' ? c.hookWorld().hook.lerp(c.pos, 0.5) : c.kind === 'chariot' ? new THREE.Vector3(0, 0.6, 2.4).applyQuaternion(c.quat).add(c.pos) : c.pos.clone().add(new THREE.Vector3(0, 1, 0));
        cam.lookAt(look);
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
    if (this.scopeOn) fov = 18;
    if (sh > 0) { cam.position.x += (Math.random() - 0.5) * sh; cam.position.y += (Math.random() - 0.5) * sh; cam.rotateZ((Math.random() - 0.5) * sh * 0.3); }
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix(); }
    A.setListener(cam.position, new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion));
  }

  updateHud(dt) {
    const st = this.st, L = this.lvl(st), hud = this.hud;
    hud.update(dt);
    const total = L.cars.filter(scores).length;
    const done = (st.ih || []).filter((v, i) => v && L.cars[i] && scores(L.cars[i])).length;
    const playing = st.s !== 'attente';
    if (st.loop) this.loopTop(L);
    else if (st.duel) this.duelTop(L);
    else {
    hud.top(playing ? `${L.name}` : 'Centre d\'essais', playing ? fmt(st.s === 'brief' ? L.time : st.tl) : '--:--', playing ? `Voitures dans le trou : ${done} / ${total}` : '', st.s === 'play' && st.tl < 15);
    this.arena.drawScreen({
      title: playing ? L.name.toUpperCase() : 'CENTRE D\'ESSAIS',
      timer: playing ? fmt(st.s === 'brief' ? L.time : st.tl) : '--:--',
      cars: playing ? `VÉHICULES DANS LE TROU : ${done} / ${total}` : 'EN ATTENTE DES MANNEQUINS',
      note: st.s === 'ok' ? 'ESSAI RÉUSSI' : st.s === 'fail' ? 'ÉCHEC — ON RECOMMENCE' : L.brief.split('. ')[0],
      color: st.s === 'play' && st.tl < 15 ? '#ff4040' : st.s === 'ok' ? '#4dff7a' : '#ffd21a',
    });
    }
    if (st.s === 'brief') {
      const n = Math.ceil(st.stT);
      if (n <= 3 && n !== this.lastCount && n > 0) { this.lastCount = n; A.beep(); hud.big(String(n), '#ffd21a', 0.9); }
    } else this.lastCount = null;
    hud.wait(st.s === 'attente', this.isHost ? 'Appuie sur <b>Entrée</b> pour commencer les essais, ou <b>F5</b> pour choisir un essai, le <b>mode Boucle</b> ou <b>Crash-Duel</b>.' : 'L\'hôte va lancer les essais…', this.isHost, this.solo ? '' : this.net.code);
    // aides contextuelles : commandes avec icônes en bas à droite
    const me = this.me;
    const carrying = (st.lamps || []).some((l) => l[3] === this.myId());
    if (me.mode === 'seat') {
      const c = this.cars[me.seat.car];
      const drv = me.seat.idx === 0;
      hud.prompt('');
      let ctl;
      const ecole = c.spec?.ecole && !this.solo;
      if (ecole && me.seat.idx === 0) ctl = [['Z|S', 'wheel', 'Pédales (avancer / reculer)'], ['Espace', 'brake', 'Frein'], ['H', 'horn', 'Klaxon'], ['', 'wheel', 'Le volant est au passager !'], ['E', 'door', 'Sortir']];
      else if (ecole && me.seat.idx === 1) ctl = [['Q|D', 'wheel', 'Tourner le volant'], ['Espace', 'brake', 'Frein (double commande)'], ['', 'wheel', 'Les pédales sont au conducteur !'], ['E', 'door', 'Sortir']];
      else if (!drv) ctl = [['C', 'camera', 'Caméra'], ['E', 'door', 'Sortir']];
      else if (c.kind === 'car') ctl = [['ZQSD', 'wheel', 'Conduire'], ['Espace', 'brake', 'Frein à main'], ['H', 'horn', 'Klaxon'], ...(st.duel ? [] : [['R', 'flip', 'Remettre sur roues']]), ['C', 'camera', 'Caméra'], ['E', 'door', 'Sortir']];
      else if (c.kind === 'chariot') ctl = [['ZQSD', 'wheel', 'Conduire'], ['Clic G', 'up', 'Monter les fourches'], ['Clic D', 'down', 'Descendre'], ['X', 'tilt', 'Basculer'], ['H', 'horn', 'Klaxon'], ['C', 'camera', 'Caméra'], ['E', 'door', 'Sortir']];
      else if (c.mode) ctl = [['Q|D', 'rotate', 'Tourner la flèche'], ['Z|S', 'boom', 'Lever / baisser la flèche'], ['Clic G', 'up', 'Remonter le crochet'], ['Clic D', 'down', 'Descendre le crochet'], ['Espace', 'hook', c.attached ? 'Lâcher la voiture' : 'Accrocher'], ['X', 'legs', 'Rentrer les pieds (rouler)'], ['E', 'door', 'Sortir']];
      else ctl = [['ZQSD', 'wheel', 'Conduire'], ['X', 'legs', 'Sortir les pieds (lever)'], ['H', 'horn', 'Klaxon'], ['C', 'camera', 'Caméra'], ['E', 'door', 'Sortir']];
      ctl.push(...this.duelControls());
      hud.controls(ctl);
      // grutier aveugle : écran noir, seulement quelques instruments
      const blind = L.blind && c.kind === 'grue' && drv && !this.solo;
      if (blind) {
        const { hook } = c.hookWorld();
        hud.blind(true, `Crochet : <b>${Math.max(0, hook.y).toFixed(1)} m</b> du sol · Flèche : <b>${Math.round(c.boomA * 57.3)}°</b> · Tourelle : <b>${Math.round(((c.yawT * 57.3) % 360 + 540) % 360 - 180)}°</b><br>${c.mode ? 'Pieds sortis' : 'Sur roues'} · ${c.attached ? '<span class="warn">CHARGE ACCROCHÉE</span>' : 'Crochet vide'}`);
      } else hud.blind(false);
      hud.speed(c.kind === 'car' ? Math.abs(c?.speed || 0) * 3.6 : null, c?.pannes.length ? c.pannes.map((p) => `⚠ ${PANNES[p]}`).join('<br>') : '', c.kind === 'car' ? c.gear : null, c.kind === 'car' && !c.pannes.includes('moteur') ? c.rpm : 0);
    } else {
      const n = me.mode === 'foot' ? this.nearestCar() : null;
      const lamp = me.mode === 'foot' && !carrying ? this.nearestLamp() : -1;
      let p = '';
      if (me.mode === 'foot' && this.nearReset()) p = '<b>E</b> : appuyer sur le bouton rouge (recommencer l\'essai)';
      else if (me.pushing > 0 && this.pushCar) {
        const k = Math.round(this.pushCar.pushers || 1);
        p = this.solo ? '' : k < 2 ? `<span class="warn">Tu pousses seul : il faut être au moins <b>2</b> !</span>` : `Vous êtes <b>${k}</b> à pousser !`;
      } else if (n) {
        const what = n.kind === 'car' ? ((n.seats || []).every((x) => !x) || !n.seats[0] ? 'conducteur' : 'passager') : ENGIN_NAME[n.kind];
        p = `<b>E</b> : monter (${what})${n.pannes.length ? ` — <span class="warn">${n.pannes.map((x) => PANNES[x]).join(', ')}</span>` : ''}`;
      } else if (lamp >= 0) p = '<b>F</b> : prendre la lampe';
      hud.prompt(p);
      const ctl = [['ZQSD', 'walk', 'Marcher'], ['Maj', 'run', 'Sprinter'], ['Espace', 'jump', 'Sauter'], ['E', 'door', 'Monter'], ['', 'push', 'Marcher contre = pousser']];
      if ((L.lamps || []).length) ctl.push(['F', 'lamp', carrying ? 'Poser la lampe' : 'Prendre une lampe']);
      ctl.push(...this.loopControls(), ...this.duelControls());
      hud.controls(ctl);
      hud.blind(false);
      hud.speed(null);
    }
    if (!this.solo) {
      const names = this.net.roster.map((p) => `<span style="color:${['#ffc61a', '#ff7a1a', '#4fc8ff', '#9be02a'][p.slot % 4]}">${p.name.replace(/</g, '')}${p.id === this.net.hostId ? ' ★' : ''}</span>`).join(' ');
      hud.roster(names);
    }
  }

  render() { this.renderer.render(this.scene, this.camera); }
  resize() { this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); }
}

installLoop(Game);
installDuel(Game);
