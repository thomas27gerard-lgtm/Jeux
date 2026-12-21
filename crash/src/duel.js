// Crash-Duel : équipe Orange contre équipe Bleue, inspiré des jeux de golf « bagarre ».
// Tout le monde joue en même temps : chaque équipe met SES voitures (1, puis 2 dès la manche 2) dans le trou commun.
// Pas de chrono : la première équipe qui a tout mis gagne la manche. Premier à 3 manches.
// On ne monte pas dans la voiture adverse et on ne la pousse pas, mais on peut la percuter et la saboter
// avec les objets des caisses (l'équipe qui perd reçoit les meilleurs). Voitures neuves à chaque manche.
import * as THREE from 'three';
import { DUEL, DUEL_LAYOUTS, DUEL_ITEMS, DUEL_CRATES, DUEL_CRATE_RESPAWN, duelOrder, inHole, HOLE, DUEL_ROUTE } from './levels.js';
import * as A from './audio.js';
import { makeItem, makeRocket, makeSatellite } from './items3d.js';

const fmt = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const BOT = 'bot';

const methods = {
  duelInit() {
    this.duel = null; this.crateMeshes = []; this.warnMeshes = []; this.duelBooms = [];
    this.vm = null; this.vmKind = null; this.vmKick = 0; this.handItems = new Map(); this.shots = []; this.carFx = {};
    this.net.on('zap', (m) => this.onZap(m));
    this.net.on('shot', (m) => this.onShot(m));
    this.net.on('olaser', (m) => this.onOrbital(m));
  },

  // équipe d'un joueur : 0 = Orange, 1 = Bleu
  teamOf(id) {
    if (id === BOT) return 1;
    if (this.solo) return 0;
    const slot = this.net.roster.find((p) => p.id === id)?.slot ?? 0;
    return slot % 2;
  },
  myTeam() { return this.solo ? 0 : (this.net.slot ?? 0) % 2; },

  // ---------- hôte ----------
  startDuel() {
    if (!this.isHost) return;
    this.loopOff();
    const seed = 1 + Math.floor(Math.random() * 1e9);
    this.duel = { m: 0, seed, order: duelOrder(seed), score: [0, 0] };
    this.duelLoad();
  },
  duelOff() {
    this.duel = null;
    if (this.hs) this.hs.duel = null;
    if (this.phys) { this.phys.wearMax = 2; this.phys.wear = false; }
  },
  duelLoad(isReset = false) {
    const D = this.duel, P = this.phys, hs = this.hs;
    const lv = { m: D.m, layout: D.order[Math.min(D.m, D.order.length - 1)], seed: D.seed };
    hs.duel = { lv, score: [...D.score], cnt: [0, 0], need: [0, 0], items: {}, crates: DUEL_CRATES.map(([x, z]) => [x, z, 0]), crateT: DUEL_CRATES.map(() => 8), mines: [], warn: [], el: 0, mwin: null, win: null };
    const L = this.lvl(hs);
    P.wear = true; P.wearMax = 2; P.mods = { dmg: 1, power: 1, push: 1 };
    P.loadLevel(L);
    L.cars.forEach((c) => { if (c.team != null) hs.duel.need[c.team]++; });
    hs.lv = 0; hs.gen++; hs.s = 'brief'; hs.stT = isReset ? 1.5 : 3.5; hs.tl = 0;
    hs.ih = P.cars.map((c) => c.spec.team == null); // chariot et grue ne comptent pas
    // en solo, l'équipe Bleue est un robot
    if (this.solo) this.botSeat();
    hs.lamps = (L.lamps || []).map(([x, z]) => [x, 0, z, 0]);
    this.duelBooms = []; this.botT = 0; this.botRev = 0; this.botWait = 1.5 + Math.random();
    this.sayAll(isReset ? 'reset' : D.m === 0 ? 'duel' : 'duelmanche');
  },
  duelAdopt() {
    const hd = this.hs.duel;
    this.duel = { m: hd.lv.m, seed: hd.lv.seed, order: duelOrder(hd.lv.seed), score: [...hd.score] };
    this.phys.wear = true; this.phys.wearMax = 2;
  },

  // règles d'équipe pour monter / pousser (chariot et grue : à tout le monde)
  duelAllow(m, from, car) {
    if (!this.hs.duel || !car || car.spec.team == null) return true;
    if (m.a === 'enter' || m.a === 'push') return this.teamOf(from) === car.spec.team;
    return true;
  },

  duelUpdate(dt) {
    const st = this.hs, P = this.phys, D = this.duel, hd = st.duel;
    if (!D) return;
    for (const b of this.duelBooms) b.t -= dt;
    for (const b of this.duelBooms.filter((b) => b.t <= 0)) this.duelBoom(b);
    this.duelBooms = this.duelBooms.filter((b) => b.t > 0);
    if (st.s === 'play') {
      hd.el += dt;
      if (this.solo) this.botDrive(dt);
      this.duelCrates(dt);
      this.duelMines();
      // lasers orbitaux qui vont tomber
      hd.warn = hd.warn.filter((w) => { w[2] -= dt; if (w[2] > 0) return true; this.duelBooms.push({ t: 0, x: w[0], y: 0, z: w[1], laser: true }); return false; });
      P.cars.forEach((c, i) => {
        if (st.ih[i]) return;
        const p = c.body.position;
        if (!inHole(p.x, p.y, p.z)) return;
        st.ih[i] = true; this.slowT = 0.6;
        const t = c.spec.team;
        hd.cnt[t]++;
        if (hd.cnt[t] >= hd.need[t] && hd.mwin == null) {
          // toutes les voitures de l'équipe sont dans le trou : manche gagnée
          hd.mwin = t; D.score[t]++; hd.score = [...D.score];
          st.s = 'bilan'; st.stT = 4.5;
          this.sayAll('duelpremier');
        } else this.sayAll('voiture');
      });
    } else if (st.s === 'bilan' && st.stT <= 0) {
      const [o, b] = D.score;
      if (o >= DUEL.win || b >= DUEL.win) { st.s = 'fin'; st.stT = 12; hd.win = o > b ? 0 : 1; this.sayAll('duelfin'); }
      else { D.m++; this.duelLoad(); }
    } else if (st.s === 'fin' && st.stT <= 0) {
      this.hostLoad(0); this.hs.s = 'attente';
    }
  },

  // le robot s'assoit dans une voiture bleue encore en jeu (pas dans le trou, pas en épave)
  botSeat() {
    const P = this.phys, ih = this.hs.ih || [];
    const blue = P.cars.filter((c) => c.spec.team === 1);
    const cur = blue.find((c) => c.seats[0] === BOT);
    if (cur && !ih[cur.id] && cur.stage < 2 && !cur.botGiveUp) return cur;
    if (cur) { cur.seats[0] = 0; cur.ghost = null; cur.input = { th: 0, st: 0, br: 0, horn: 0, lift: 0, tilt: 0 }; }
    const next = blue.find((c) => !ih[c.id] && c.stage < 2 && !c.seats[0] && !c.botGiveUp && c !== cur);
    if (next) { next.seats[0] = BOT; next.ghost = [2, 0, 0, 0]; }
    return next || null;
  },

  // robot très simple (solo) : contourne le muret par le côté, vise le trou, recule s'il est coincé, pousse si le moteur est HS
  botDrive(dt) {
    const P = this.phys, H = HOLE;
    this.botWait = (this.botWait ?? 1.2) - dt;
    const c = this.botSeat(); if (!c) return;
    const p = c.body.position, f = c.body.quaternion.vmult(new (c.body.position.constructor)(0, 0, 1));
    // points de passage du parcours (côté Bleu), puis le trou
    const wp = DUEL_ROUTE.find(([x]) => x < p.x - 3);
    let tx = H.x, tz = H.z;
    if (wp) { tx = wp[0]; tz = wp[1]; }
    const cur = Math.atan2(f.x, f.z), want = Math.atan2(tx - p.x, tz - p.z);
    let err = want - cur; err = Math.atan2(Math.sin(err), Math.cos(err));
    const v = Math.hypot(c.body.velocity.x, c.body.velocity.z);
    this.botT = v < 0.6 && this.botWait <= 0 ? this.botT + dt : 0;
    if (this.botT > 1.6) { this.botRev = 1.2; this.botT = 0; c.botStuck = (c.botStuck || 0) + 1; }
    if (c.pannes.includes('moteur') && c.botStuck >= 3) { c.botGiveUp = true; return; } // coincé moteur HS : il essaie l'autre voiture
    if (this.botRev > 0) { this.botRev -= dt; c.input = { th: -1, st: -Math.sign(err) || 1, br: 0, horn: 0, lift: 0, tilt: 0 }; }
    else c.input = { th: this.botWait > 0 ? 0 : Math.abs(err) > 1.2 ? 0.45 : 0.62, st: Math.max(-1, Math.min(1, err * 2)), br: 0, horn: 0, lift: 0, tilt: 0 };
    if (c.pannes.includes('moteur') && this.botWait <= 0) {
      const d = { x: tx - p.x, z: tz - p.z }, l = Math.hypot(d.x, d.z) || 1;
      for (const from of ['bot1', 'bot2']) P.push({ car: c.id, from, px: p.x - d.x / l * 2, pz: p.z - d.z / l * 2, dx: d.x / l, dz: d.z / l, ghost: true });
    }
  },

  // caisses d'objets : un objet par joueur, elles réapparaissent après 25 s
  duelCrates(dt) {
    const hd = this.hs.duel, P = this.phys;
    const players = [];
    const carOf = (id) => P.cars.find((c) => c.seats.includes(id));
    const add = (id, x, z) => { const c = carOf(id); players.push(c ? [id, c.body.position.x, c.body.position.z] : [id, x, z]); };
    add(this.myId(), this.me.pos.x, this.me.pos.z);
    for (const [id, d] of this.dummies) if (d.target) add(id, d.target.x, d.target.z);
    hd.crates.forEach((cr, i) => {
      if (!cr[2]) { hd.crateT[i] -= dt; if (hd.crateT[i] <= 0) cr[2] = 1; return; }
      for (const [id, x, z] of players) {
        if (hd.items[id] || Math.hypot(x - cr[0], z - cr[1]) > 2.2) continue;
        hd.items[id] = this.rollItem(this.teamOf(id));
        cr[2] = 0; hd.crateT[i] = DUEL_CRATE_RESPAWN;
        break;
      }
    });
  },
  rollItem(team) {
    const [o, b] = this.duel.score, behind = (team === 0 ? b - o : o - b) >= 1;
    const pool = behind ? ['laser', 'laser', 'turbo', 'turbo', 'iem', 'roquette', 'glace', 'sniper'] : ['roquette', 'roquette', 'mine', 'mine', 'glace', 'iem', 'turbo', 'laser', 'sniper', 'sniper'];
    return pool[Math.floor(Math.random() * pool.length)];
  },

  duelItem(m, from) {
    const st = this.hs, hd = st.duel, P = this.phys;
    if (!hd || st.s !== 'play') return;
    const item = hd.items[from]; if (!item) return;
    delete hd.items[from];
    const team = this.teamOf(from), o = new THREE.Vector3(m.x, m.y, m.z);
    const near = (t) => { let best = null, bd = 1e9; P.cars.forEach((c, i) => { if (c.spec.team !== t || st.ih[i]) return; const p = c.body.position, d = (p.x - o.x) ** 2 + (p.z - o.z) ** 2; if (d < bd) { bd = d; best = c; } }); return best; };
    const mine = P.cars.find((c) => c.seats.includes(from) && c.spec.team === team) || near(team), enemy = near(1 - team);
    if (item === 'roquette') {
      const d = new THREE.Vector3(m.dx, m.dy, m.dz).normalize();
      const to = o.clone().addScaledVector(d, 110), end = this.rayWorld(o, to) || to, t = o.distanceTo(end) / 28;
      this.net.broadcast('rocket', { x: o.x, y: o.y, z: o.z, ex: +end.x.toFixed(2), ey: +end.y.toFixed(2), ez: +end.z.toFixed(2), dur: +t.toFixed(3) });
      this.duelBooms.push({ t, x: end.x, y: end.y, z: end.z });
    } else if (item === 'sniper') {
      // tir instantané : crève le pneu le plus proche de l'impact sur une voiture adverse
      const d = new THREE.Vector3(m.dx, m.dy, m.dz).normalize();
      const to = o.clone().addScaledVector(d, 170), wall = this.rayWorld(o, to);
      let best = null, bt = wall ? o.distanceTo(wall) : 170;
      P.cars.forEach((c, i) => {
        if (c.spec.team == null || c.spec.team === team || st.ih[i]) return;
        const cp = new THREE.Vector3(c.body.position.x, c.body.position.y, c.body.position.z);
        const t = cp.clone().sub(o).dot(d); if (t < 0 || t > bt + 3.2) return;
        const hit = o.clone().addScaledVector(d, t);
        if (hit.distanceTo(cp) < 1.9) { best = { c, hit }; bt = t; }
      });
      const end = best ? best.hit : (wall || to);
      this.net.broadcast('shot', { k: 'sniper', x: o.x, y: o.y, z: o.z, ex: +end.x.toFixed(2), ey: +end.y.toFixed(2), ez: +end.z.toFixed(2), dur: 0.12, car: best ? best.c.id : -1 });
      if (best) {
        const b = best.c.body, l = b.quaternion.inverse().vmult(new b.position.constructor(best.hit.x - b.position.x, best.hit.y - b.position.y, best.hit.z - b.position.z));
        const w = (l.z > 0 ? 0 : 2) + (l.x > 0 ? 0 : 1);
        best.c.flat = w + 1; P.applyWear(best.c);
        if (!(this.cool.pneu > 0)) { this.cool.pneu = 8; this.sayAll('pneu'); }
      }
      return;
    } else if (item === 'mine') {
      const c = P.cars.find((x) => x.seats.includes(from));
      let x = m.px, z = m.pz;
      if (c) { const b = c.body.quaternion.vmult(new (c.body.position.constructor)(0, 0, -3.2)); x = c.body.position.x + b.x; z = c.body.position.z + b.z; }
      else { x = m.px + (m.hx || 0) * 2.5; z = m.pz + (m.hz || 0) * 2.5; }
      this.net.broadcast('shot', { k: 'mine', x: o.x, y: o.y, z: o.z, ex: +x.toFixed(2), ey: 0.05, ez: +z.toFixed(2), dur: 0.55 });
      this.duelBooms.push({ t: 0.55, mine: [+x.toFixed(2), +z.toFixed(2)] });
    } else if ((item === 'glace' || item === 'iem') && enemy) {
      const p = enemy.body.position, t = Math.max(0.15, Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z) / 38);
      this.net.broadcast('shot', { k: item, x: o.x, y: o.y, z: o.z, ex: +p.x.toFixed(2), ey: +(p.y + 0.5).toFixed(2), ez: +p.z.toFixed(2), dur: +t.toFixed(3), car: enemy.id });
      this.duelBooms.push({ t, zap: item, car: enemy.id });
    } else if (item === 'turbo' && mine) { mine.fx = { ...(mine.fx || {}), turbo: 2.5 }; this.net.broadcast('zap', { car: mine.id, k: 'turbo', T: 2.5 }); }
    else if (item === 'laser' && enemy) { const p = enemy.body.position; hd.warn.push([+p.x.toFixed(2), +p.z.toFixed(2), 1.8]); }
    this.sayAll('objet', DUEL_ITEMS[item].t);
  },

  duelBoom(b) {
    const P = this.phys;
    if (b.mine) { this.hs.duel.mines.push([b.mine[0], b.mine[1], +(P.time + 1).toFixed(2)]); return; }
    if (b.zap) {
      const c = P.cars[b.car]; if (!c) return;
      const k = b.zap === 'glace' ? 'ice' : 'emp', T = b.zap === 'glace' ? 4 : 3;
      c.fx = { ...(c.fx || {}), [k]: T }; this.net.broadcast('zap', { car: c.id, k: b.zap, T });
      return;
    }
    if (b.laser) {
      // laser orbital : grille tout dans un rayon de 4,5 m (mannequins éjectés), sans projeter
      this.net.broadcast('olaser', { x: b.x, z: b.z });
      const ids = [];
      for (const c of P.cars) {
        const p = c.body.position; if (Math.hypot(p.x - b.x, p.z - b.z) > 4.5) continue;
        if (c.dmg) { c.dmg[4] = Math.min(1, c.dmg[4] + 0.3); P.applyWear(c); }
        c.seats.forEach((id) => { if (id && id !== BOT) ids.push(id); });
        if (c.seats.some((id) => id && id !== BOT)) { c.seats = c.seats.map((id) => (id === BOT ? id : 0)); c.input = { th: 0, st: 0, br: 0, horn: 0, lift: 0, tilt: 0 }; this.net.broadcast('eject', { car: c.id, ids }); }
      }
      return;
    }
    P.explode(b.x, b.y, b.z);
    this.net.broadcast('boom', { x: b.x, y: b.y, z: b.z });
  },

  duelMines() {
    const hd = this.hs.duel, P = this.phys;
    hd.mines = hd.mines.filter(([x, z, arm]) => {
      if (arm > P.time) return true;
      if (!P.cars.some((c) => { const p = c.body.position; return Math.hypot(p.x - x, p.z - z) < 1.8 && p.y < 2.5; })) return true;
      P.explode(x, 0.2, z, 6, 11000);
      this.net.broadcast('boom', { x, y: 0.3, z });
      return false;
    });
  },

  // ---------- tout le monde ----------
  onZap(m) {
    const c = this.cars[m.car]; if (!c) return;
    this.carFx[m.car] = { k: m.k, T: m.T || 2 };
    const p = c.pos.clone().add(new THREE.Vector3(0, 0.6, 0));
    const col = m.k === 'glace' ? 0x9fe8ff : m.k === 'iem' ? 0xc070ff : 0xff8020;
    for (let i = 0; i < 14; i++) this.fx.spawn(p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.4, Math.random(), (Math.random() - 0.5) * 3.6)), { color: col, size: 0.35, grow: 1.4, life: 0.9, opacity: 0.8, additive: true });
    if (m.k === 'turbo') A.whoosh(); else A.laser();
  },
  onOrbital(m) {
    const p = new THREE.Vector3(m.x, 0, m.z);
    this.fx.laser(p); this.fx.flash(p); A.laser(); this.shake = Math.max(this.shake, 0.5);
    const me = this.me;
    if (me.mode !== 'seat' && Math.hypot(me.pos.x - m.x, me.pos.z - m.z) < 4.5) this.burn(me.pos.clone(), false);
  },

  // projectiles visibles : éclat de glace, onde IEM, mine lancée
  onShot(m) {
    const a = new THREE.Vector3(m.x, m.y, m.z), b = new THREE.Vector3(m.ex, m.ey, m.ez);
    let g;
    if (m.k === 'glace') {
      g = new THREE.Group();
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshStandardMaterial({ color: 0xbff4ff, emissive: 0x3ab8ff, emissiveIntensity: 0.8, transparent: true, opacity: 0.9, roughness: 0.1 }));
      shard.scale.set(0.6, 0.6, 1.8); g.add(shard);
      g.add(new THREE.PointLight(0x6fdcff, 12, 6, 1.5));
      A.laser();
    } else if (m.k === 'iem') {
      g = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const r = new THREE.Mesh(new THREE.TorusGeometry(0.35 + i * 0.25, 0.04, 6, 24), new THREE.MeshBasicMaterial({ color: 0xc070ff, transparent: true, opacity: 0.85 - i * 0.2, blending: THREE.AdditiveBlending, depthWrite: false }));
        r.position.z = -i * 0.5; g.add(r);
      }
      g.add(new THREE.PointLight(0xa050ff, 14, 7, 1.5));
      A.iem();
    } else if (m.k === 'mine') {
      g = makeItem('mine'); A.whoosh();
    } else if (m.k === 'sniper') {
      // traçante : un trait lumineux de l'arme jusqu'à l'impact
      const len = a.distanceTo(b);
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, len, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, len / 2), new THREE.MeshBasicMaterial({ color: 0xfff2a0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
      tr.position.copy(a); tr.lookAt(b); this.scene.add(tr);
      this.tracers = this.tracers || []; this.tracers.push({ m: tr, t: 0.35 });
      A.sniper(); this.fx.sparks(b, 10);
      if (m.car >= 0) { for (let i = 0; i < 10; i++) this.fx.smoke(b.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, -0.4 + Math.random() * 0.5, (Math.random() - 0.5) * 0.6)), 0x333333); A.pssh(b); }
      return;
    }
    if (!g) return;
    g.position.copy(a); g.lookAt(b);
    this.scene.add(g);
    this.shots.push({ g, a, b, t: 0, T: Math.max(0.05, m.dur || 0.5), k: m.k });
  },

  duelInput(dt, input) {
    const st = this.st;
    const sn = st.duel && st.duel.items?.[this.myId()] === 'sniper' && !(this.me.mode === 'seat' && this.chase);
    this.scopeOn = !!(sn && input.mouseR);
    const sc = document.getElementById('scope'); if (sc && sc._on !== this.scopeOn) { sc._on = this.scopeOn; sc.classList.toggle('hidden', !this.scopeOn); }
    if (!st.duel || st.s !== 'play') return;
    if (input.minePressed && st.duel.items?.[this.myId()]) {
      const d = new THREE.Vector3(); this.camera.getWorldDirection(d);
      let o = this.camera.position.clone().addScaledVector(d, 1.2);
      const c = this.me.mode === 'seat' && this.cars[this.me.seat.car];
      if (c) { o = c.pos.clone().add(new THREE.Vector3(0, 1.3, 0)).addScaledVector(new THREE.Vector3(d.x, 0, d.z).normalize(), 3.2); }
      if (!c) { this.vmKick = 1; }
      const h = Math.hypot(d.x, d.z) || 1;
      this.net.act('item', { x: o.x, y: o.y, z: o.z, dx: d.x, dy: d.y, dz: d.z, px: this.me.pos.x, pz: this.me.pos.z, hx: d.x / h, hz: d.z / h });
    }
  },
  duelControls() {
    const st = this.st;
    const it = st.duel?.items?.[this.myId()];
    return it ? [...(it === 'sniper' ? [['Clic D', 'camera', 'Viser (lunette)']] : []), ['G', 'up', `Utiliser : ${DUEL_ITEMS[it].ic} ${DUEL_ITEMS[it].t}`]] : [];
  },

  duelVisuals(dt) {
    const st = this.st, hd = st.duel;
    this.itemVisuals(dt);
    const crates = hd?.crates || [];
    while (this.crateMeshes.length < crates.length) {
      const g = new THREE.Group();
      const tex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#ffc61a'; x.fillRect(0, 0, 64, 64); x.strokeStyle = '#222'; x.lineWidth = 6; x.strokeRect(3, 3, 58, 58); x.fillStyle = '#222'; x.font = '900 46px Arial'; x.textAlign = 'center'; x.fillText('?', 32, 49); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), new THREE.MeshStandardMaterial({ map: tex, emissive: 0x332200, roughness: 0.5 }));
      box.castShadow = true; g.add(box); g.userData.box = box;
      this.scene.add(g); this.crateMeshes.push(g);
    }
    this.crateMeshes.forEach((g, i) => {
      const c = crates[i]; g.visible = !!(c && c[2]); if (!g.visible) return;
      g.position.set(c[0], 0.9 + Math.sin(this.t * 2 + i) * 0.15, c[1]); g.userData.box.rotation.y = this.t * 1.2 + i;
    });
    const warn = hd?.warn || [];
    while (this.warnMeshes.length < warn.length) {
      const m = new THREE.Mesh(new THREE.RingGeometry(4.2, 4.5, 48), new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
      m.rotation.x = -Math.PI / 2; this.scene.add(m); this.warnMeshes.push(m);
    }
    this.warnMeshes.forEach((m, i) => { const w = warn[i]; m.visible = !!w; if (w) { m.position.set(w[0], 0.05, w[1]); m.material.opacity = 0.4 + 0.4 * Math.abs(Math.sin(this.t * 14)); } });
  },

  duelTop(L) {
    const st = this.st, hd = st.duel, hud = this.hud;
    const timer = fmt(hd.el || 0);
    const [o, b] = hd.score, cnt = hd.cnt || [0, 0], need = hd.need || [1, 1];
    hud.top(L.name, timer, `<b style="color:${DUEL.css[0]}">ORANGE ${o}</b> : <b style="color:${DUEL.css[1]}">${b} BLEU</b> <span style="opacity:.7">(premier à ${DUEL.win} manches)</span>`, false);
    const t = this.myTeam(), it = hd.items?.[this.myId()];
    const holes = `Dans le trou : <b style="color:${DUEL.css[0]}">${cnt[0]}/${need[0]}</b> · <b style="color:${DUEL.css[1]}">${cnt[1]}/${need[1]}</b>`;
    hud.set('carstate', `Équipe <b style="color:${DUEL.css[t]}">${DUEL.names[t]}</b> · ${holes}${it ? ` · Objet : ${DUEL_ITEMS[it].ic} <b>${DUEL_ITEMS[it].t}</b> (G)` : ' · Ramasse une caisse « ? »'}`);
    hud.set('perks', '');
    const key = [L.name, timer, o, b, cnt.join(), st.s].join('|');
    if (key !== this._screenKey) {
      this._screenKey = key;
      this.arena.drawScreen({ title: `CRASH-DUEL · ${L.name.toUpperCase()}`, timer, cars: `ORANGE ${o}  :  ${b} BLEU`, note: `DANS LE TROU : ${cnt[0]}/${need[0]} CONTRE ${cnt[1]}/${need[1]}`, color: '#ffd21a' });
    }
  },

  duelOnState(s, st) {
    const L = this.lvl(st), hd = st.duel, hud = this.hud;
    const n = hd.need?.[0] || 1;
    if (s === 'brief') { hud.big(L.name, '#ffd21a', 3.2, `${L.brief}<br>Tu joues <b style="color:${DUEL.css[this.myTeam()]}">${DUEL.names[this.myTeam()]}</b>. La première équipe qui met ${n > 1 ? `ses ${n} voitures` : 'sa voiture'} dans le trou gagne la manche.`); A.alarm(); }
    if (s === 'play') { hud.big('GO !', '#4dff7a', 1); A.beep(true); }
    if (s === 'bilan') {
      const [o, b] = hd.score, w = hd.mwin;
      hud.big(w != null ? `${DUEL.names[w]} gagne la manche` : 'Manche nulle', w != null ? DUEL.css[w] : '#ff9a3a', 4.2, `Orange ${o} : ${b} Bleu`); A.carIn();
    }
    if (s === 'fin') {
      const w = hd.win, mine = w === this.myTeam();
      hud.big(`${DUEL.names[w]} GAGNE !`, DUEL.css[w], 11, `${hd.score[0]} manches à ${hd.score[1]}. ${mine ? 'Bravo, mannequins.' : 'Revanche ?'}`);
      if (mine) A.success(); else A.fail();
    }
  },
};

Object.assign(methods, {
  // objets tenus (le mien en bas à droite de l'écran, ceux des autres dans la main de leur mannequin) et projectiles
  itemVisuals(dt) {
    const st = this.st, items = (st.duel && st.duel.items) || {}, me = this.me;
    // le mien
    const mineK = items[this.myId()] || null;
    const showVm = mineK && !(me.mode === 'seat' && this.chase) && !this.scopeOn;
    if (this.vmKind !== mineK) {
      if (this.vm && this.vmKick > 0 && !mineK) this.vmOld = { g: this.vm, t: 0.25 }; else if (this.vm) this.camera.remove(this.vm);
      this.vm = mineK ? makeItem(mineK) : null; this.vmKind = mineK;
      if (this.vm) { this.vm.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.renderOrder = 10; } }); this.camera.add(this.vm); this.vmIn = 0; }
    }
    if (this.vm) {
      this.vm.visible = !!showVm;
      this.vmIn = Math.min(1, (this.vmIn || 0) + dt * 4);
      const bob = me.mode === 'foot' ? Math.sin(this.t * 9) * Math.min(1, me.speed / 5) * 0.015 : 0;
      const big = this.vmKind === 'roquette' || this.vmKind === 'sniper';
      this.vm.scale.setScalar(big ? 0.7 : 1);
      this.vm.position.set(big ? 0.3 : 0.28, (big ? -0.24 : -0.26) - (1 - this.vmIn) * 0.3 + bob, big ? -0.5 : -0.6);
      this.vm.rotation.set(0.04, -0.06, 0);
      if (this.vm.userData.led) this.vm.userData.led.visible = Math.sin(this.t * 10) > 0;
    }
    if (this.vmOld) {
      // geste : l'objet part vers l'avant
      const o = this.vmOld; o.t -= dt;
      if (o.g.userData.recoil) { if (o.g.userData.ammo) o.g.userData.ammo.visible = false; o.g.position.z += dt * 1.2; o.g.rotation.x += dt * 2; } // recul du lance-roquettes
      else { o.g.position.z -= dt * 3; o.g.position.y += dt * 0.6; } // on lance l'objet
      if (o.t <= 0) { this.camera.remove(o.g); this.vmOld = null; }
    }
    this.vmKick = Math.max(0, this.vmKick - dt * 2);
    // ceux des autres mannequins
    for (const [id, d] of this.dummies) {
      const k = items[id] || null;
      let h = this.handItems.get(id);
      if (h && h.k !== k) { h.g.parent?.remove(h.g); this.handItems.delete(id); h = null; }
      if (!h && k) {
        const g = makeItem(k); g.scale.setScalar(1.4);
        g.position.set(0, -0.32, 0.12); g.rotation.set(-1.3, 0, 0);
        d.d.armR.el.add(g); h = { k, g }; this.handItems.set(id, h);
      }
      if (h && !st.duel) { h.g.parent?.remove(h.g); this.handItems.delete(id); }
    }
    // traçantes du sniper
    this.tracers = (this.tracers || []).filter((t) => { t.t -= dt; t.m.material.opacity = Math.max(0, t.t / 0.35); if (t.t > 0) return true; this.scene.remove(t.m); t.m.geometry.dispose(); return false; });
    // projectiles
    for (const s of this.shots) {
      s.t += dt; const k = Math.min(1, s.t / s.T);
      s.g.position.lerpVectors(s.a, s.b, k);
      if (s.k === 'mine') { s.g.position.y += Math.sin(k * Math.PI) * 1.6; s.g.rotation.x += dt * 9; }
      if (s.k === 'glace') { s.g.rotation.z += dt * 14; if (Math.random() < 0.8) this.fx.spawn(s.g.position.clone(), { color: 0xbff4ff, size: 0.25, grow: 1.5, life: 0.5, opacity: 0.7, additive: true }); }
      if (s.k === 'iem') { const sc = 1 + k * 1.5; s.g.scale.set(sc, sc, 1); s.g.children.forEach((r, i) => { if (r.isMesh) r.rotation.z += dt * (4 + i); }); }
      if (k >= 1) { this.scene.remove(s.g); s.done = true; if (s.k === 'mine') A.thud(s.b); }
    }
    this.shots = this.shots.filter((s) => !s.done);
    // effets qui durent sur les voitures (glace, IEM, turbo)
    for (const id in this.carFx) {
      const f = this.carFx[id], c = this.cars[id];
      f.T -= dt; if (f.T <= 0 || !c) { delete this.carFx[id]; continue; }
      const q = c.quat;
      if (f.k === 'turbo') {
        for (const s of [-0.45, 0.45]) {
          const p = new THREE.Vector3(s, 0.35, -2.25).applyQuaternion(q).add(c.pos);
          const v = new THREE.Vector3(0, 0, -6).applyQuaternion(q);
          this.fx.spawn(p, { color: Math.random() < 0.5 ? 0xff6a10 : 0xffd040, size: 0.35, grow: 1.2, life: 0.3, opacity: 0.95, additive: true, vel: v });
          if (Math.random() < 0.3) this.fx.spawn(p, { color: 0x4fa0ff, size: 0.2, grow: 1, life: 0.2, opacity: 0.9, additive: true, vel: v });
        }
      } else if (Math.random() < 0.6) {
        const p = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.3, (Math.random() - 0.5) * 4).applyQuaternion(q).add(c.pos);
        if (f.k === 'glace') this.fx.spawn(p, { color: 0xdff8ff, size: 0.18, grow: 0.6, life: 0.7, opacity: 0.9, additive: true, gravity: 2 });
        else { this.fx.spawn(p, { color: 0xc070ff, size: 0.15, grow: 0.3, life: 0.25, opacity: 1, additive: true }); if (Math.random() < 0.2) this.fx.sparks(p, 3); }
      }
    }
    // satellites au-dessus des cibles du laser orbital
    const warn = st.duel?.warn || [];
    this.sats = this.sats || [];
    while (this.sats.length < warn.length) {
      const g = makeSatellite();
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 6, 1, true).translate(0, -0.5, 0), new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
      beam.scale.y = 30; g.add(beam);
      this.scene.add(g); this.sats.push(g);
    }
    this.sats.forEach((g, i) => { const w = warn[i]; g.visible = !!w; if (w) { g.position.set(w[0], 28 + w[2] * 3, w[1]); g.rotation.y = this.t * 0.6; } });
  },
});

export function installDuel(G) { Object.assign(G.prototype, methods); }
