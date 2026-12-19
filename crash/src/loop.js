// Mode Boucle : des manches d'une minute qui s'accumulent.
// Chaque manche, une nouvelle voiture arrive ; les voitures des manches précédentes rejouent leurs commandes
// (on peut les dévier) et gardent leurs dégâts. Entre deux manches, on vote pour une carte (outil, bonus, défi).
// Objectif : 15 voitures dans le trou à la fin d'une manche, en 20 manches au plus.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { LOOP, CARDS, EVENTS, loopTime, loopLevel, inHole, HOLE } from './levels.js';
import { Dummy } from './dummy.js';
import * as A from './audio.js';
import { makeRocket } from './items3d.js';

const fmt = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const ONCE = ['grue', 'roquette', 'mines', 'muscle', 'blinde', 'turbo', 'suivante'];
const countTxt = (n) => (n === 0 ? 'aucune voiture' : n === 1 ? 'une seule voiture' : `${n} voitures`);
export const loopRecord = () => +(localStorage.getItem('crashtrou-record') || 0);
const $ = (id) => document.getElementById(id);

const methods = {
  loopInit() {
    this.loop = null; // données complètes de la boucle (seulement chez l'hôte)
    this.ghostPool = new Map(); this.ghosts = null;
    this.mineMeshes = []; this.rockets = []; this.booms = [];
    this.fireCD = 0; this.blastT = 0; this.rocketCD = {}; this.minesLeft = {};
    this.net.on('rocket', (m) => this.spawnRocket(m));
    this.net.on('boom', (m) => this.onBoom(m));
    this.net.on('boomlite', (m) => { const p = new THREE.Vector3(m.x, m.y, m.z); A.thud(p); A.crash(p, 5); this.fx.dust(p, 6); });
  },

  // ---------- hôte ----------
  startLoop() {
    if (this.duelOff) this.duelOff();
    if (!this.isHost) return;
    this.loop = { m: 0, perm: [], recs: [], dmg: [], double: [], mod: null, score: 0, best: 0, last: null, seed: 1 + Math.floor(Math.random() * 1e9), lastEv: -9 };
    this.loopLoad(false);
  },

  loopOff() {
    this.loop = null;
    if (this.hs) this.hs.loop = null;
    const P = this.phys;
    if (P) { P.wear = false; P.mods = { dmg: 1, power: 1, push: 1 }; P.rec = null; P.recCar = null; }
  },

  slotOfId(id) {
    if (this.solo) return this.mySlot;
    return this.net.roster.find((p) => p.id === id)?.slot ?? 0;
  },

  loopLoad(isReset) {
    const Lp = this.loop, P = this.phys, hs = this.hs;
    const has = (k) => Lp.perm.includes(k);
    // événement obligatoire de temps en temps (à partir de la manche 2, jamais deux de suite)
    if (!isReset) {
      Lp.ev = null;
      if (Lp.m >= 1 && Lp.m - Lp.lastEv >= 2 && Math.random() < 0.4) {
        const pool = Object.keys(EVENTS).filter((k) => k !== Lp.mod);
        Lp.ev = pool[Math.floor(Math.random() * pool.length)]; Lp.lastEv = Lp.m;
      }
    }
    const lv = { m: Lp.m, perm: [...Lp.perm], mod: Lp.mod, ev: Lp.ev, seed: Lp.seed, time: loopTime(Lp.perm) };
    const L = loopLevel(lv);
    L.cars = L.cars.map((c, j) => (j < Lp.m && Lp.dmg[j] ? { ...c, dmg: Lp.dmg[j] } : c));
    P.wear = true;
    P.mods = { dmg: has('blinde') ? 0.5 : 1, power: has('turbo') ? 1.35 : 1, push: has('muscle') ? 1.5 : 1 };
    P.loadLevel(L);
    P.mt = 0;
    P.cars.forEach((c, j) => { if (j < Lp.m && Lp.recs[j]) { c.rec = Lp.recs[j]; c.rp = null; c.follow = !!(c.rec.pose && c.rec.pose.length); } });
    P.recCar = P.cars[Lp.m];
    P.rec = { inp: [], push: [], seats: [], foot: [], pose: [], lastInp: null, lastSeats: null };
    P.slotOf = (id) => this.slotOfId(id);
    this.ghostState = {};
    P.ghostDead = (j, slot) => !!this.ghostState[`${j}_${slot}`];
    hs.loop = { lv, score: Lp.score, best: Lp.best, record: loopRecord(), double: Lp.double.map((d, j) => (d ? j : -1)).filter((j) => j >= 0), cards: null, votes: {}, mines: [], last: Lp.last };
    hs.lv = 0; hs.gen++; hs.s = 'brief'; hs.stT = isReset ? 1.5 : 3; hs.tl = lv.time;
    hs.ih = P.cars.map((c) => c.kind !== 'car');
    hs.lamps = (L.lamps || []).map(([x, z]) => [x, 0, z, 0]);
    this.minesLeft = {}; this.footT = 0; this.saidPause = false; this.said30 = false; this.booms = [];
    this.sayAll(isReset ? 'reset' : Lp.m === 0 ? 'boucle' : 'manche');
    if (Lp.ev && !isReset) setTimeout(() => this.net.broadcast('say', { k: 'ev', i: Math.floor(Math.random() * 2), n: EVENTS[Lp.ev] }), 4500);
  },

  // l'hôte d'avant est parti : on reprend la manche en cours (les rejeux sont perdus)
  loopAdopt() {
    const hl = this.hs.loop, P = this.phys;
    this.loop = { m: hl.lv.m, perm: [...hl.lv.perm], recs: [], dmg: [], double: [], mod: hl.lv.mod, score: hl.score || 0, best: hl.best || 0, last: hl.last };
    (hl.double || []).forEach((j) => { this.loop.double[j] = true; });
    P.wear = true; P.recCar = P.cars[hl.lv.m];
    P.rec = { inp: [], push: [], seats: [], foot: [], pose: [], lastInp: null, lastSeats: null };
    P.slotOf = (id) => this.slotOfId(id);
    this.ghostState = {}; P.ghostDead = (j, slot) => !!this.ghostState[`${j}_${slot}`];
  },

  loopUpdate(dt) {
    const st = this.hs, P = this.phys, Lp = this.loop;
    if (!Lp) return;
    // explosions en attente (roquettes en vol)
    for (const b of this.booms) b.t -= dt;
    for (const b of this.booms.filter((b) => b.t <= 0)) { P.explode(b.x, b.y, b.z); this.net.broadcast('boom', { x: b.x, y: b.y, z: b.z }); }
    this.booms = this.booms.filter((b) => b.t > 0);
    for (const c of P.cars) if (c.stageUp) { const k = c.stageUp; c.stageUp = 0; if (st.s === 'play') this.sayAll(k === 2 ? 'epave' : 'moteurmort'); }
    if (st.s === 'play') {
      st.tl -= dt;
      this.footT -= dt;
      if (this.footT <= 0 && P.rec) { this.footT = 0.1; P.rec.foot.push([+P.mt.toFixed(2), this.footNow()]); }
      P.cars.forEach((c, i) => {
        if (c.kind !== 'car') return;
        const p = c.body.position;
        // dégâts « hors fosse » : la chute dans le trou ne compte pas dans l'usure
        if (Math.abs(p.x - HOLE.x) > HOLE.hx + 1.5 || Math.abs(p.z - HOLE.z) > HOLE.hz + 1.5) c.safeDmg = [...c.dmg];
        if (st.ih[i]) return;
        if (inHole(p.x, p.y, p.z)) {
          st.ih[i] = true; this.slowT = 0.6;
          if (i === Lp.m && !this.saidPause && st.tl > 8) { this.saidPause = true; this.sayAll('pause'); }
        }
      });
      this.checkMines();
      if (st.tl <= 30 && !this.said30 && st.tl > 0 && st.loop.lv.time > 45) { this.said30 = true; this.sayAll('trente'); }
      if (st.tl <= 0) this.loopEndRound();
    } else if (st.s === 'bilan' && st.stT <= 0) {
      if (Lp.score >= LOOP.goal) { st.s = 'fin'; st.stT = 14; st.loop.win = true; this.sayAll('bouclewin'); }
      else if (Lp.m >= LOOP.rounds - 1) { st.s = 'fin'; st.stT = 14; st.loop.win = false; this.sayAll('bouclefin'); }
      else { st.s = 'choix'; st.loop.cards = this.drawCards(); st.loop.votes = {}; st.stT = this.solo ? 1e6 : 12; this.sayAll('choix'); }
    } else if (st.s === 'choix') {
      const n = this.solo ? 1 : Math.max(1, this.net.roster.filter((p) => p.online !== false).length);
      if (Object.keys(st.loop.votes).length >= n || st.stT <= 0) this.loopPick();
    } else if (st.s === 'fin' && st.stT <= 0) {
      this.hostLoad(0); this.hs.s = 'attente';
    }
  },

  // positions des mannequins à pied (pour les fantômes des manches suivantes)
  footNow() {
    const out = [], r = (v) => Math.round(v * 100) / 100;
    const seated = (id) => this.phys.cars.some((c) => c.seats.includes(id));
    if (this.me.mode !== 'seat') out.push([this.mySlot, r(this.me.pos.x), r(this.me.pos.y), r(this.me.pos.z), r(this.me.yaw), r(this.me.speed || 0)]);
    for (const [id, d] of this.dummies) {
      if (seated(id) || !d.target) continue;
      out.push([d.slot ?? 0, r(d.target.x), r(d.target.y), r(d.target.z), r(d.tyaw ?? 0), r(d.sp || 0)]);
    }
    return out;
  },

  // fantômes à pied des manches précédentes, à l'instant présent de la manche
  // on peut leur rouler dessus : ils s'envolent et arrêtent de pousser pour le reste de la manche
  loopGhosts() {
    const P = this.phys, out = [], GS = (this.ghostState ||= {}), dt = 1 / 30;
    P.cars.forEach((c, j) => {
      const F = c.rec?.foot; if (!F || !F.length) return;
      const rp = (c.rp ||= { i: 0, j: 0, k: 0 });
      rp.f ||= 0;
      while (rp.f < F.length - 1 && F[rp.f + 1][0] <= P.mt) rp.f++;
      const alive = P.mt <= F[F.length - 1][0] + 0.3;
      for (const g of alive ? F[rp.f][1] : []) {
        const key = `${j}_${g[0]}`;
        if (GS[key]) continue;
        // percuté par une voiture qui roule ?
        const hit = P.cars.find((o) => { const p = o.body.position, v = o.body.velocity; return Math.hypot(v.x, v.z) > 2.5 && Math.hypot(p.x - g[1], p.z - g[3]) < o.V.hx + 0.5 && Math.abs(p.y - g[2] - 0.7) < 1.6; });
        if (hit) {
          const v = hit.body.velocity;
          GS[key] = { x: g[1], y: g[2] + 0.3, z: g[3], vx: v.x * 1.3, vy: 6 + Math.hypot(v.x, v.z) * 0.4, vz: v.z * 1.3, yaw: g[4], t: 0 };
          A.thud && this.net.broadcast('boomlite', { x: g[1], y: g[2] + 1, z: g[3] });
          if (!(this.cool.fantome > 0)) { this.cool.fantome = 20; this.sayAll('fantome'); }
          continue;
        }
        out.push([j, ...g, 0]);
      }
    });
    // fantômes éjectés : vol balistique, puis ils disparaissent
    for (const [key, s] of Object.entries(GS)) {
      if (s.t > 2.5) continue;
      s.t += dt; s.vy -= 18 * dt; s.x += s.vx * dt; s.y = Math.max(0, s.y + s.vy * dt); s.z += s.vz * dt; s.vx *= 0.98; s.vz *= 0.98;
      const [j, slot] = key.split('_').map(Number);
      out.push([j, slot, +s.x.toFixed(2), +s.y.toFixed(2), +s.z.toFixed(2), s.yaw, 0, 1]);
    }
    return out;
  },

  loopEndRound() {
    const st = this.hs, P = this.phys, Lp = this.loop;
    if (P.rec) { delete P.rec.lastInp; delete P.rec.lastSeats; Lp.recs[Lp.m] = P.rec; }
    P.rec = null; P.recCar = null;
    Lp.dmg = P.cars.filter((c) => c.kind === 'car').map((c) => (inHole(c.body.position.x, c.body.position.y, c.body.position.z) && c.safeDmg ? c.safeDmg : c.dmg).map((d) => Math.round(d * 100) / 100));
    let score = 0;
    P.cars.forEach((c, j) => { const p = c.body.position; if (c.kind === 'car' && inHole(p.x, p.y, p.z)) score += Lp.double[j] ? 2 : 1; });
    Lp.score = score; Lp.best = Math.max(Lp.best, score);
    if (score > loopRecord()) localStorage.setItem('crashtrou-record', String(score));
    st.loop.score = score; st.loop.best = Lp.best; st.loop.record = loopRecord();
    st.s = 'bilan'; st.stT = 4.5;
    if (score >= LOOP.goal) this.sayAll('reussi');
    else this.net.broadcast('say', { k: 'bilan', i: Math.floor(Math.random() * 3), n: countTxt(score) });
  },

  drawCards() {
    const Lp = this.loop, owned = new Set(Lp.perm), canTime = loopTime(Lp.perm) < LOOP.maxTime;
    const pool = Object.keys(CARDS).filter((k) => {
      if (ONCE.includes(k)) return !owned.has(k);
      if (k === 'temps' || k === 'nuit') return canTime;
      if (k === 'garage') return Lp.dmg.some((d) => d.some((x) => x > 0.2));
      if (k === 'suivante') return Lp.m >= 2 && !owned.has(k);
      return true;
    });
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const pick = pool.slice(0, 3);
    // une épave bloque et pas de grue : on la propose
    const wreck = Lp.dmg.some((d) => d.reduce((a, b) => a + b, 0) >= 3);
    if (wreck && !owned.has('grue') && !pick.includes('grue')) pick[2] = 'grue';
    return pick;
  },

  loopPick() {
    const st = this.hs, hl = st.loop, Lp = this.loop;
    const count = [0, 0, 0];
    for (const v of Object.values(hl.votes)) if (count[v] != null) count[v]++;
    const max = Math.max(...count);
    const best = count.map((c, i) => (c === max ? i : -1)).filter((i) => i >= 0 && hl.cards[i]);
    const card = hl.cards[best[Math.floor(Math.random() * best.length)]] || hl.cards[0];
    Lp.mod = null;
    if (ONCE.includes(card) || card === 'temps') Lp.perm.push(card);
    else if (card === 'garage') Lp.dmg = Lp.dmg.map((d) => d.map((x) => Math.round(x * 50) / 100));
    else if (card === 'glace') { Lp.mod = 'glace'; Lp.double[Lp.m + 1] = true; }
    else if (card === 'nuit') { Lp.mod = 'nuit'; Lp.perm.push('temps'); }
    Lp.last = card; Lp.m++;
    this.loopLoad(false);
  },

  loopAct(m, from) {
    const st = this.hs, P = this.phys, hl = st.loop;
    if (!hl) return;
    if (m.a === 'vote') { if (st.s === 'choix' && m.i >= 0 && m.i < 3) hl.votes[from] = m.i; return; }
    if (st.s !== 'play') return;
    if (m.a === 'skip') { if (hl.lv.perm.includes('suivante')) this.loopEndRound(); return; }
    if (m.a === 'rocket' && hl.lv.perm.includes('roquette')) {
      if ((this.rocketCD[from] || 0) > P.time) return;
      this.rocketCD[from] = (P.time || 0) + 2.8;
      const o = new THREE.Vector3(m.x, m.y, m.z), d = new THREE.Vector3(m.dx, m.dy, m.dz).normalize();
      const to = o.clone().addScaledVector(d, 70);
      const hit = this.rayWorld(o, to);
      const end = hit || to;
      const t = o.distanceTo(end) / 45;
      this.net.broadcast('rocket', { x: o.x, y: o.y, z: o.z, ex: +end.x.toFixed(2), ey: +end.y.toFixed(2), ez: +end.z.toFixed(2), dur: +t.toFixed(3) });
      this.booms.push({ t, x: end.x, y: end.y, z: end.z });
    }
    if (m.a === 'mine' && hl.lv.perm.includes('mines')) {
      const left = this.minesLeft[from] ?? 3;
      if (left <= 0) return;
      this.minesLeft[from] = left - 1;
      hl.mines.push([+m.x.toFixed(2), +m.z.toFixed(2), +(P.mt + 1.2).toFixed(2)]);
    }
  },

  rayWorld(o, to) {
    const P = this.phys;
    const C = CANNON;
    const res = new C.RaycastResult();
    P.world.raycastClosest(new C.Vec3(o.x, o.y, o.z), new C.Vec3(to.x, to.y, to.z), { skipBackfaces: true, collisionFilterMask: -1, collisionFilterGroup: -1 }, res);
    if (!res.hasHit) return null;
    const p = res.hitPointWorld, n = res.hitNormalWorld;
    return new THREE.Vector3(p.x + n.x * 0.3, Math.max(0.3, p.y + n.y * 0.3), p.z + n.z * 0.3);
  },

  checkMines() {
    const hl = this.hs.loop, P = this.phys;
    hl.mines = hl.mines.filter(([x, z, arm]) => {
      if (arm > P.mt) return true;
      const near = P.cars.some((c) => { const p = c.body.position; return Math.hypot(p.x - x, p.z - z) < 1.8 && p.y < 2.5; });
      if (!near) return true;
      P.explode(x, 0.2, z, 6, 11000);
      this.net.broadcast('boom', { x, y: 0.3, z });
      return false;
    });
  },

  // ---------- tout le monde ----------
  onBoom(m) {
    const p = new THREE.Vector3(m.x, m.y, m.z);
    this.fx.flash(p); this.fx.sparks(p, 40); this.fx.dust(p, 14);
    for (let i = 0; i < 6; i++) this.fx.smoke(p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.5, (Math.random() - 0.5) * 2)), 0x333333);
    A.crash(p, 16); A.thud(p);
    const me = this.me, d = me.pos.distanceTo(p);
    this.shake = Math.max(this.shake, Math.max(0, 1 - d / 25));
    // à pied près de l'explosion : on vole, puis on réapparaît au départ
    if (me.mode !== 'seat' && d < 6.5) {
      const k = 1 - d / 6.5, dir = me.pos.clone().sub(p); dir.y = 0; dir.normalize();
      me.vel.set(dir.x * (6 + 10 * k), 7 + 8 * k, dir.z * (6 + 10 * k));
      me.mode = 'fly'; me.flyT = 1.6; me.onGround = false;
      this.blastT = 2.2; this.hud.hit(); this.hud.flash(0.5);
    }
  },

  spawnRocket(m) {
    // vraie roquette modélisée : ogive rouge, ailerons, flamme qui scintille, lumière et traînée de fumée
    const g = makeRocket(1.6);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.7, 10).rotateX(-Math.PI / 2).translate(0, 0, -0.35), new THREE.MeshBasicMaterial({ color: 0xffb030, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    flame.position.z = -0.65; g.add(flame);
    const light = new THREE.PointLight(0xff9030, 5, 8, 1.6); light.position.z = -0.8; g.add(light);
    const a = new THREE.Vector3(m.x, m.y, m.z), b = new THREE.Vector3(m.ex, m.ey, m.ez);
    g.position.copy(a); g.lookAt(b);
    this.scene.add(g);
    this.rockets.push({ g, a, b, t: 0, T: Math.max(0.05, m.dur || 0.5), flame });
    A.whoosh();
  },

  loopInput(dt, input) {
    this.fireCD -= dt;
    if (this.blastT > 0) { this.blastT -= dt; if (this.blastT <= 0) this.respawn(); }
    const st = this.st;
    if (!st.loop || st.s !== 'play' || this.me.mode === 'seat') return;
    const perm = st.loop.lv.perm;
    if (perm.includes('roquette') && input.hornPressed && this.fireCD <= 0) {
      this.fireCD = 3;
      const d = new THREE.Vector3(); this.camera.getWorldDirection(d);
      const o = this.camera.position.clone().addScaledVector(d, 0.8);
      this.net.act('rocket', { x: o.x, y: o.y, z: o.z, dx: d.x, dy: d.y, dz: d.z });
    }
    if (perm.includes('suivante') && input.startPressed) this.net.act('skip');
    if (perm.includes('mines') && input.minePressed) {
      const f = new THREE.Vector3(-Math.sin(this.me.yaw), 0, -Math.cos(this.me.yaw)).multiplyScalar(0.8).add(this.me.pos);
      this.net.act('mine', { x: f.x, z: f.z });
      this.myMines = (this.myMines ?? 3) - 1;
    }
  },

  loopControls() {
    const st = this.st;
    if (!st.loop) return [];
    const perm = st.loop.lv.perm, out = [];
    if (perm.includes('roquette')) out.push(['Clic G', 'up', this.fireCD > 0 ? 'Roquette (recharge…)' : 'Roquette']);
    if (perm.includes('mines')) out.push(['G', 'down', 'Poser une mine']);
    if (perm.includes('suivante')) out.push(['Entrée', 'flip', 'Manche suivante']);
    return out;
  },

  makeGhost(slot, name) {
    const d = new Dummy(this.scene, slot, name);
    d.group.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.42; o.material.depthWrite = false; o.castShadow = false;
    });
    return d;
  },

  loopVisuals(dt) {
    const st = this.st, used = new Set();
    const get = (key, slot, name) => {
      let d = this.ghostPool.get(key);
      if (!d) { d = this.makeGhost(slot, name); this.ghostPool.set(key, d); }
      used.add(key); d.group.visible = true; return d;
    };
    if (st.loop || st.duel) {
      // fantômes assis dans les voitures rejouées
      for (const c of this.cars) {
        if (!c.ghost) continue;
        c.ghost.forEach((g, i) => {
          if (!g) return;
          const d = get(`s${c.id}_${i}`, g - 1, st.duel ? 'Robot' : `Manche ${c.id + 1}`);
          d.group.position.copy(c.seatBase(i)); d.group.quaternion.copy(c.quat); d.pose('sit', dt, 0, i === 0);
        });
      }
      // fantômes à pied
      for (const [j, slot, x, y, z, yaw, sp, fly] of this.ghosts || []) {
        const d = get(`f${j}_${slot}`, slot, `Manche ${j + 1}`);
        const tp = new THREE.Vector3(x, y, z);
        if (d.group.position.distanceTo(tp) > 3) d.group.position.copy(tp); else d.group.position.lerp(tp, Math.min(1, dt * 12));
        d.group.quaternion.setFromEuler(new THREE.Euler(0, yaw + Math.PI, 0)); d.pose(fly ? 'fly' : 'walk', dt, sp);
      }
    }
    for (const [k, d] of this.ghostPool) if (!used.has(k)) d.group.visible = false;
    // mines
    const mines = st.loop?.mines || st.duel?.mines || [];
    while (this.mineMeshes.length < mines.length) {
      const g = new THREE.Group();
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.12, 16), new THREE.MeshStandardMaterial({ color: 0x3a4a2a, roughness: 0.7 }));
      disc.position.y = 0.06; g.add(disc);
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2020 }));
      led.position.y = 0.14; g.add(led); g.userData.led = led;
      this.scene.add(g); this.mineMeshes.push(g);
    }
    this.mineMeshes.forEach((g, i) => {
      const m = mines[i]; g.visible = !!m; if (!m) return;
      g.position.set(m[0], 0, m[1]); g.userData.led.visible = Math.sin(this.t * 10 + i) > 0;
    });
    // roquettes en vol
    for (const r of this.rockets) {
      r.t += dt; const k = Math.min(1, r.t / r.T);
      r.g.position.lerpVectors(r.a, r.b, k);
      if (r.flame) { r.flame.scale.set(1, 1, 0.7 + Math.random() * 0.7); }
      const tail = new THREE.Vector3(0, 0, -1).applyQuaternion(r.g.quaternion).multiplyScalar(1).add(r.g.position);
      this.fx.smoke(tail, 0xcfcfcf);
      this.fx.spawn(tail, { color: 0xffa030, size: 0.3, grow: 0.8, life: 0.18, opacity: 0.9, additive: true });
      if (k >= 1) { this.scene.remove(r.g); r.done = true; }
    }
    this.rockets = this.rockets.filter((r) => !r.done);
  },

  loopTop(L) {
    const st = this.st, hl = st.loop, hud = this.hud;
    const dbl = new Set(hl.double || []);
    const inNow = (st.ih || []).reduce((a, v, i) => a + (v && this.cars[i]?.kind === 'car' ? (dbl.has(i) ? 2 : 1) : 0), 0);
    const timer = st.s === 'brief' ? L.time : st.s === 'play' ? st.tl : 0;
    hud.top(L.name, fmt(timer), `Voitures dans le trou : <b>${st.s === 'play' || st.s === 'brief' ? inNow : hl.score}</b> / ${LOOP.goal}`, st.s === 'play' && st.tl < 15);
    // (l'état de chaque voiture est écrit au-dessus d'elle, voir carmesh.js)
    const ev = hl.lv.ev ? `<span class="warn">⚠ ${EVENTS[hl.lv.ev]}</span> · ` : '';
    hud.set('carstate', `${ev}Record : <b>${Math.max(hl.record || 0, loopRecord())}</b> voiture${Math.max(hl.record || 0, loopRecord()) > 1 ? 's' : ''}`);
    hud.set('perks', (hl.lv.perm || []).filter((p, i, a) => a.indexOf(p) === i).map((p) => `<span title="${CARDS[p].t}">${CARDS[p].ic}${p === 'temps' ? '×' + hl.lv.perm.filter((x) => x === 'temps').length : ''}</span>`).join(''));
    const key = [L.name, fmt(timer), hl.score, inNow, st.s].join('|');
    if (key !== this._screenKey) {
      this._screenKey = key;
      this.arena.drawScreen({
        title: `MODE BOUCLE · ${L.name.toUpperCase()}`, timer: fmt(timer),
        cars: `VOITURES DANS LE TROU : ${st.s === 'play' ? inNow : hl.score} / ${LOOP.goal}`,
        note: st.s === 'choix' ? 'CHOISISSEZ UNE CARTE' : st.s === 'bilan' ? 'FIN DE LA MANCHE' : hl.lv.ev ? `ÉVÉNEMENT : ${EVENTS[hl.lv.ev].toUpperCase()}` : `RECORD : ${Math.max(hl.record || 0, loopRecord())}`,
        color: st.s === 'play' && st.tl < 15 ? '#ff4040' : '#ffd21a',
      });
    }
    this.drawCardsUi();
  },

  drawCardsUi() {
    const st = this.st, hl = st.loop;
    let el = $('cards');
    if (!el) {
      el = document.createElement('div'); el.id = 'cards'; el.className = 'hidden';
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) this.net.act('vote', { i: +b.dataset.i }); });
      document.body.appendChild(el);
    }
    const show = st.s === 'choix' && hl.cards;
    el.classList.toggle('hidden', !show);
    if (!show) { this._cardsKey = ''; return; }
    if (!this._cardsOpen) { this._cardsOpen = true; document.exitPointerLock?.(); }
    const myVote = hl.votes[this.myId()];
    const counts = [0, 0, 0]; for (const v of Object.values(hl.votes)) counts[v]++;
    const left = this.solo ? '' : ` · ${Math.max(0, Math.ceil(st.stT))} s`;
    const key = JSON.stringify([hl.cards, hl.votes, left]);
    if (key === this._cardsKey) return;
    this._cardsKey = key;
    el.innerHTML = `<h2>Choisissez une carte pour la manche ${hl.lv.m + 2}${left}</h2><div class="row">${hl.cards.map((k, i) => {
      const C = CARDS[k];
      return `<div class="card${C.hard ? ' hard' : ''}${myVote === i ? ' mine' : ''}" data-i="${i}"><div class="ic">${C.ic}</div><b>${C.t}</b><p>${C.d}</p>${this.solo ? '' : `<div class="votes">${counts[i]} vote${counts[i] > 1 ? 's' : ''}</div>`}</div>`;
    }).join('')}</div><p class="small">${this.solo ? 'Clique sur une carte.' : 'Tout le monde vote. Égalité = au hasard.'}</p>`;
  },

  loopOnState(s, st) {
    const L = this.lvl(st), hl = st.loop, hud = this.hud;
    if (s !== 'choix') this._cardsOpen = false;
    if (s === 'brief') {
      const extra = [hl.last ? `Carte choisie : ${CARDS[hl.last].ic} ${CARDS[hl.last].t}` : L.brief, hl.lv.ev ? `⚠ Événement obligatoire : ${EVENTS[hl.lv.ev]}` : ''].filter(Boolean).join('<br>');
      hud.big(L.name, '#ffd21a', 3, extra); A.alarm();
      this.myMines = 3;
    }
    if (s === 'play') { hud.big('GO !', '#4dff7a', 1); A.beep(true); }
    if (s === 'bilan') { hud.big(`Manche ${hl.lv.m + 1} terminée`, '#7fd4ff', 4.2, `${hl.score} voiture${hl.score > 1 ? 's' : ''} dans le trou sur ${LOOP.goal} (il en faut ${LOOP.goal} en une manche)`); A.carIn(); }
    if (s === 'choix') hud.big('Choisissez une carte', '#ffd21a', 1.5);
    if (s === 'fin') {
      if (hl.win) { hud.big('OBJECTIF ATTEINT !', '#4dff7a', 13, `${hl.score} voitures dans le trou en ${hl.lv.m + 1} manches. Bravo, mannequins.`); A.success(); }
      else { hud.big('FIN DE LA BOUCLE', '#ff9a3a', 13, `Meilleur score : ${hl.best || 0} voitures sur ${LOOP.goal}.`); A.fail(); }
    }
  },
};

export function installLoop(G) { Object.assign(G.prototype, methods); }
