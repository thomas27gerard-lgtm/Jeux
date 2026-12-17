// Le cœur du jeu : la scène, les personnages, les projectiles, la manche de 2 minutes, le réseau.
import * as THREE from 'three';
import { Level, HALF_X, HALF_Z } from './level.js';
import { Paint, TEAM_COLORS, TEAM_NAMES } from './paint.js';
import { setupWorld } from './world.js';
import { Particles, ProjectileView } from './fx.js';
import { Character, RemoteCharacter } from './character.js';
import { botInput } from './bot.js';
import * as A from './audio.js';

export const ROUND_TIME = 120;
const COUNTDOWN = 3;

export class Game {
  constructor({ renderer, hud, net, solo, myName }) {
    this.renderer = renderer; this.hud = hud; this.net = net; this.solo = solo;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 600);
    this.world = setupWorld(this.scene, renderer);
    this.level = new Level();
    this.paint = new Paint(renderer, this.level.faces);
    this.surfaceMat = this.paint.makeSurfaceMaterial();
    this.trimMat = new THREE.MeshStandardMaterial({ color: '#5d6170', roughness: 0.6, metalness: 0.2 });
    this.scene.add(this.level.buildMeshes(this.surfaceMat, this.trimMat));
    // la minicarte ne dessine que le sol peint (calque 1)
    this.level.paintMesh.layers.enable(1);
    this.world.sun.layers.enable(1); this.world.hemi.layers.enable(1);
    renderer.shadowMap.autoUpdate = false;
    this.frame = 0;
    this.fx = new Particles(this.scene);
    this.projView = new ProjectileView(this.scene);
    this.projectiles = [];
    this.chars = new Map();
    this.time = 0;
    this.state = solo ? 'count' : 'wait';
    this.left = solo ? COUNTDOWN : ROUND_TIME;
    this.shakeAmt = 0;
    this.camPivot = new THREE.Vector3();
    this.aim = new THREE.Vector3();
    this.fov = 72;
    this.result = null;
    this.endT = 0;

    // minimap
    this.mapCam = new THREE.OrthographicCamera(-HALF_X - 1, HALF_X + 1, HALF_Z + 1, -HALF_Z - 1, 1, 100);
    this.mapCam.position.set(0, 50, 0);

    const myId = solo ? 1 : net.id;
    const slot = solo ? 0 : net.slot;
    this.me = new Character(this, { id: myId, team: slot % 2, name: myName, slot, isMe: true });
    this.chars.set(myId, this.me);
    this.mapCam.up.set(0, 0, this.me.team === 0 ? -1 : 1);
    this.mapCam.lookAt(0, 0, 0);
    if (solo) {
      this.bot = new Character(this, { id: 'bot', team: 1, name: 'Robot', slot: 1, bot: true });
      this.chars.set('bot', this.bot);
    }
    this.respawnAll();
    if (solo) this.startCountdown();
    else this.bindNet();
    this.sendT = 0;
  }

  teamColor(t) { return TEAM_COLORS[t]; }
  shake(k) { this.shakeAmt = Math.min(0.6, this.shakeAmt + k); }

  spawnPoint(c) {
    const sp = this.level.spawns[c.team][Math.floor((c.slot || 0) / 2) % 2];
    return sp;
  }
  respawnChar(c) {
    const p = this.spawnPoint(c);
    c.spawnAt(p, c.team === 0 ? Math.PI : 0);
    c.respawnT = 0;
  }
  respawnAll() {
    for (const c of this.chars.values()) if (!c.remote) this.respawnChar(c);
    if (this.me) { this.me.yaw = this.me.team === 0 ? Math.PI : 0; }
  }

  // --- Manche ---
  startCountdown() {
    this.state = 'count'; this.left = COUNTDOWN;
    this.paint.clear();
    this.projectiles.length = 0;
    this.respawnAll();
    for (const c of this.chars.values()) { c.frozen = true; if (c.stats) c.stats = { splats: 0, deaths: 0, painted: 0 }; }
    this.hud.hideResults();
    this.lastBeep = 4;
    this.result = null;
  }
  startPlay() {
    this.state = 'play'; this.left = ROUND_TIME;
    for (const c of this.chars.values()) c.frozen = false;
    this.hud.message('PEINS !', '#fff', 1.1, true);
    A.sfxBeep(true);
    A.startMusic(false);
    this.lastBeep = 99;
  }
  endRound(result) {
    if (this.state === 'end') return;
    this.state = 'end'; this.left = 0; this.endT = 0;
    for (const c of this.chars.values()) c.frozen = true;
    this.result = result || this.paint.score();
    A.sfxWhistle();
    A.stopMusic();
    this.hud.message('FINI !', '#fff', 1.6, true);
  }

  // --- Tirs ---
  fire(owner, { kind, o, v, seed }) {
    this.spawnProjectile(owner.id, owner.team, kind, o, v, seed, true);
    if (!this.solo) this.net.send({ t: 'sh', k: kind, o: arr(o), v: arr(v), tm: owner.team, sd: +seed.toFixed(4) });
  }
  spawnProjectile(ownerId, team, kind, o, v, seed, auth) {
    const p = {
      ownerId, team, kind, seed, auth,
      pos: o.clone(), vel: v.clone(), age: 0,
      size: kind === 1 ? 0.24 : kind === 2 ? 0.16 : kind === 0 ? 0.26 : 0.13,
      color: TEAM_COLORS[team].clone(),
      drip: kind === 0 ? 0.05 + frac(seed * 13.1) * 0.1 : 99,
      drip2: kind === 0 ? 0.18 + frac(seed * 7.7) * 0.12 : 99,
      bounced: false, fuse: -1,
    };
    this.projectiles.push(p);
  }

  updateProjectiles(dt) {
    const keep = [];
    for (const p of this.projectiles) {
      p.age += dt;
      const grav = p.kind === 0 ? (p.age < 0.3 ? 0 : 9) : p.kind === 1 ? 24 : 22;
      if (p.kind === 1 && p.fuse >= 0) {
        // bombe posée : elle clignote puis explose
        p.fuse -= dt;
        p.size = 0.24 + Math.sin(p.fuse * 40) * 0.04 + (0.75 - p.fuse) * 0.12;
        if (p.fuse <= 0) { this.explodeBomb(p); continue; }
        keep.push(p); continue;
      }
      p.vel.y -= grav * dt;
      // traînée de la roquette
      if (p.kind === 0) this.fx.emit(p.pos, p.color, 2, { speed: 0.8, up: 0.3, size: 0.09, life: 0.35, gravity: 4, stretch: false });
      const next = p.pos.clone().addScaledVector(p.vel, dt);
      // gouttes qui tombent pendant le vol (peignent le chemin)
      if (p.age > p.drip) { p.drip = 99; this.spawnProjectile(p.ownerId, p.team, 3, p.pos, new THREE.Vector3(p.vel.x * 0.1, -1, p.vel.z * 0.1), p.seed + 0.5, false); }
      if (p.age > p.drip2) { p.drip2 = 99; this.spawnProjectile(p.ownerId, p.team, 3, p.pos, new THREE.Vector3(p.vel.x * 0.1, -1, p.vel.z * 0.1), p.seed + 0.7, false); }
      // personnages touchés (seulement par celui qui a tiré)
      if (p.auth && p.kind !== 3) {
        let hitC = null;
        for (const c of this.chars.values()) {
          if (c.team === p.team || !c.alive || (c.invuln > 0)) continue;
          if (segSphere(p.pos, next, c.center(), c.hitRadius() + p.size)) { hitC = c; break; }
        }
        if (hitC) {
          if (p.kind === 1) { p.pos.copy(next); this.explodeBomb(p); continue; }
          this.damage(hitC, p.kind === 2 ? 40 : 55, p.ownerId);
          if (p.kind === 0) { const g2 = this.level.groundAt(next.x, next.z, next.y); this.rocketBurst(new THREE.Vector3(next.x, Math.max(g2.y, 0), next.z), new THREE.Vector3(0, 1, 0), p, hitC); }
          this.fx.emit(next, p.color, 10, { speed: 4, up: 2, size: 0.08 });
          if (p.ownerId === this.me.id) { this.hud.hitMarker(); A.sfxHitMarker(); }
          continue;
        }
      }
      const hit = this.level.segmentHit(p.pos, next);
      if (hit) {
        if (p.kind === 1) {
          if (!p.bounced) {
            p.bounced = true;
            p.pos.copy(hit.point).addScaledVector(hit.normal, 0.25);
            const vn = p.vel.dot(hit.normal);
            p.vel.addScaledVector(hit.normal, -1.6 * vn).multiplyScalar(0.35);
            A.sfxLand(0.4);
            keep.push(p); continue;
          }
          p.pos.copy(hit.point).addScaledVector(hit.normal, 0.2);
          p.fuse = 0.75; keep.push(p); continue;
        }
        if (p.kind === 0) { this.rocketBurst(hit.point, hit.normal, p, null); continue; }
        const R = p.kind === 3 ? 0.42 : p.kind === 2 ? 1.1 : 0.9;
        this.paint.splat(hit.point, R, p.team, p.seed, { shape: p.kind === 3 ? 0 : 1, log: true });
        if (p.kind !== 3) {
          this.fx.emit(hit.point.clone().addScaledVector(hit.normal, 0.05), p.color, 5, { speed: 3.5, up: 2, size: 0.06, normal: hit.normal, life: 0.45 });
          if (Math.random() < 0.6) A.sfxSplat(hit.point.distanceTo(this.me.pos), 0.6);
        }
        continue;
      }
      p.pos.copy(next);
      if (p.pos.y < -3 || p.age > 5) continue;
      keep.push(p);
    }
    this.projectiles = keep;
    this.projView.draw(this.projectiles);
  }

  // impact de roquette : grosse tache, gerbe de gouttes, petits dégâts autour
  rocketBurst(P, N, p, direct) {
    this.paint.splat(P, N.y > 0.5 ? 2.3 : 1.9, p.team, p.seed, { shape: 1 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + p.seed * 9;
      const d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).addScaledVector(N, 1.2).normalize().multiplyScalar(5 + frac(p.seed * (i + 2) * 7.3) * 3);
      this.spawnProjectile(p.ownerId, p.team, 3, P.clone().addScaledVector(N, 0.3), d, frac(p.seed * (i + 5) * 3.7), false);
    }
    this.fx.emit(P.clone().addScaledVector(N, 0.1), p.color, 24, { speed: 7, up: 4, size: 0.11, normal: N, life: 0.6 });
    const dist = P.distanceTo(this.me.pos);
    A.sfxRocketHit(dist);
    if (dist < 7) this.shake((7 - dist) * 0.025);
    if (p.auth) {
      for (const c of this.chars.values()) {
        if (c === direct || c.team === p.team || !c.alive || c.invuln > 0) continue;
        if (c.center().distanceTo(P) < 2.0) {
          this.damage(c, 30, p.ownerId);
          if (p.ownerId === this.me.id) { this.hud.hitMarker(); A.sfxHitMarker(); }
        }
      }
    }
  }

  explodeBomb(p) {
    const P = p.pos.clone();
    this.paint.splat(P, 3.1, p.team, p.seed, { shape: 1 });
    // gouttes projetées tout autour
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + p.seed * 6;
      const d = new THREE.Vector3(Math.cos(a), 0.8 + frac(p.seed * (i + 3)) * 0.5, Math.sin(a)).normalize().multiplyScalar(7 + frac(p.seed * (i + 9) * 3.3) * 3);
      this.spawnProjectile(p.ownerId, p.team, 2, P.clone().setY(P.y + 0.3), d, frac(p.seed * (i + 1) * 9.7), false);
    }
    this.fx.emit(P, p.color, 50, { speed: 9, up: 6, size: 0.13, life: 0.8 });
    const dist = P.distanceTo(this.me.pos);
    A.sfxBomb(dist);
    this.shake(Math.max(0, 0.5 - dist * 0.04));
    if (p.auth) {
      for (const c of this.chars.values()) {
        if (c.team === p.team || !c.alive || c.invuln > 0) continue;
        const d = c.center().distanceTo(P);
        if (d < 3.4) this.damage(c, d < 1.6 ? 100 : 55, p.ownerId);
      }
    }
  }

  // éclaboussure envoyée aux autres (rouleau, arrivée)
  splatAndSend(P, R, team, seed, shape, owner, grow = true) {
    this.paint.splat(P, R, team, seed, { shape, grow });
    if (!this.solo && owner && !owner.remote) this.net.send({ t: 'sp', p: arr(P), r: R, tm: team, sd: +seed.toFixed(3), sh: shape });
  }

  rollerSquash(owner, p) {
    if (owner.speed < 2) return;
    for (const c of this.chars.values()) {
      if (c.team === owner.team || !c.alive || c.invuln > 0) continue;
      const d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z);
      if (d < 1.0 && Math.abs(c.pos.y - p.y) < 1.2) this.damage(c, 140, owner.id);
    }
  }

  // --- Dégâts ---
  damage(target, dmg, byId) {
    if (target.remote) { this.net.to(target.id, 'hit', { dmg, by: byId }); target.avatar.hitFlash(); return; }
    this.applyDamage(target, dmg, byId);
  }
  applyDamage(c, dmg, byId) {
    if (!c.alive || c.invuln > 0 || this.state === 'end') return;
    c.hp -= dmg; c.lastHurt = this.time;
    c.avatar.hitFlash();
    if (c.form === 'dive' && c.submerged) c.avatar.bump(4);
    if (c.isMe) {
      A.sfxHurt();
      const by = this.chars.get(byId);
      this.hud.hurt(TEAM_COLORS[by ? by.team : 1 - c.team]);
      this.shake(0.15);
    }
    if (c.hp <= 0) {
      const msg = { id: c.id, by: byId, p: arr(c.pos) };
      this.onDead(msg);
      if (!this.solo) this.net.send({ t: 'dead', ...msg });
    }
  }
  onDead(m) {
    const c = this.chars.get(m.id);
    if (!c) return;
    const killer = this.chars.get(m.by);
    const kteam = killer ? killer.team : 1 - c.team;
    const P = new THREE.Vector3(...m.p);
    c.alive = false; c.respawnT = 3.2; c.hp = 0;
    if (c.stats) c.stats.deaths++;
    if (killer?.stats) killer.stats.splats++;
    // gros splash de la couleur du tireur
    this.paint.splat(P.clone().setY(P.y + 0.2), 2.4, kteam, frac(P.x * 3.1 + P.z), { shape: 1 });
    this.fx.emit(P.clone().setY(P.y + 0.7), TEAM_COLORS[kteam], 60, { speed: 8, up: 7, size: 0.14, life: 0.9 });
    this.fx.emit(P.clone().setY(P.y + 0.7), TEAM_COLORS[c.team], 25, { speed: 5, up: 6, size: 0.1, life: 0.7 });
    A.sfxSplatted(P.distanceTo(this.me.pos));
    this.shake(Math.max(0, 0.4 - P.distanceTo(this.me.pos) * 0.03));
    const kname = killer ? (killer.isMe ? 'Tu' : killer.name) : '?';
    if (c.isMe) { this.hud.message(`Barbouillé par ${killer?.name || '?'} !`, '#' + TEAM_COLORS[kteam].getHexString(), 2.5); this.deathCam = P.clone(); }
    else if (killer?.isMe) { this.hud.message(`Tu as barbouillé ${c.name} !`, '#' + TEAM_COLORS[kteam].getHexString(), 1.6); }
    this.hud.feed(`${kname} ⟶ ${c.isMe ? 'toi' : c.name}`, TEAM_COLORS[kteam]);
  }

  // --- Réseau ---
  bindNet() {
    const n = this.net;
    n.on('roster', (r) => this.syncRoster(r));
    this.syncRoster(n.roster);
    n.on('p', (m) => { const c = this.ensureRemote(m.from); if (c) c.receive(m); });
    n.on('sh', (m) => {
      const c = this.chars.get(m.from);
      if (c?.avatar) { c.avatar.kick(); }
      this.spawnProjectile(m.from, m.tm, m.k, new THREE.Vector3(...m.o), new THREE.Vector3(...m.v), m.sd, false);
    });
    n.on('sp', (m) => this.paint.splat(new THREE.Vector3(...m.p), m.r, m.tm, m.sd, { shape: m.sh, grow: m.sh !== 2 }));
    n.on('hit', (m) => this.applyDamage(this.me, m.dmg, m.by));
    n.on('dead', (m) => this.onDead(m));
    n.on('round', (m) => {
      if (n.isHost) return;
      if (m.st === 'count' && this.state !== 'count') this.startCountdown();
      if (m.st === 'play' && this.state !== 'play') { if (this.state !== 'count') this.startCountdown(); this.startPlay(); }
      if (m.st === 'wait') { this.state = 'wait'; for (const c of this.chars.values()) c.frozen = false; this.hud.hideResults(); }
      this.left = m.left;
    });
    n.on('result', (m) => { if (!n.isHost) { this.endRound({ a: m.a, b: m.b }); } });
    n.on('need-sync', (m) => {
      if (!n.isHost) return;
      n.to(m.id, 'sync', { st: this.state, left: this.left, log: this.paint.log, res: this.result });
    });
    n.on('sync', (m) => {
      this.paint.clear();
      for (const s of m.log) this.paint.splat(new THREE.Vector3(s[0], s[1], s[2]), s[3], s[4], s[5], { shape: s[6], grow: false });
      if (m.st === 'play') { this.state = 'play'; this.left = m.left; A.startMusic(m.left < 30); }
      else if (m.st === 'end' && m.res) { this.state = 'play'; this.endRound(m.res); }
      else this.state = m.st;
      this.left = m.left;
    });
    n.on('left', (id) => this.removeRemote(id));
  }
  ensureRemote(id) {
    if (id === this.me.id) return null;
    let c = this.chars.get(id);
    if (!c) {
      const r = this.net.roster.find((p) => p.id === id);
      if (!r) return null;
      c = new RemoteCharacter(this, { id, team: r.slot % 2, name: r.name, slot: r.slot });
      this.chars.set(id, c);
    }
    return c;
  }
  syncRoster(roster) {
    for (const r of roster) if (r.id !== this.me.id) this.ensureRemote(r.id);
    for (const [id, c] of this.chars) if (c.remote && !roster.find((r) => r.id === id)) this.removeRemote(id);
    this.hud.roster?.(roster);
  }
  removeRemote(id) {
    const c = this.chars.get(id);
    if (!c || !c.remote) return;
    this.scene.remove(c.avatar.root);
    this.chars.delete(id);
  }
  hostStart() {
    if (this.solo) { this.startCountdown(); return; }
    if (!this.net.isHost) return;
    this.startCountdown();
    this.net.send({ t: 'round', st: 'count', left: COUNTDOWN });
  }

  // --- Boucle ---
  update(dt, input) {
    this.time += dt;
    const n = this.net;
    const host = this.solo || n.isHost;

    // chrono
    if (this.state === 'count') {
      this.left -= dt;
      const s = Math.ceil(this.left);
      if (s < this.lastBeep && s > 0) { this.lastBeep = s; A.sfxBeep(false); this.hud.message(String(s), '#fff', 0.8, true); }
      if (this.left <= 0 && host) { this.startPlay(); if (!this.solo) n.send({ t: 'round', st: 'play', left: ROUND_TIME }); }
    } else if (this.state === 'play') {
      const before = this.left;
      this.left -= dt;
      if (before > 30 && this.left <= 30) { this.hud.message('Plus que 30 secondes !', '#ffe14d', 2); A.setMusicFast(true); }
      if (this.left <= 10 && Math.ceil(this.left) < Math.ceil(before)) A.sfxBeep(false);
      if (host) {
        this.netRoundT = (this.netRoundT || 0) + dt;
        if (!this.solo && this.netRoundT > 2) { this.netRoundT = 0; n.send({ t: 'round', st: 'play', left: +this.left.toFixed(2) }); }
        if (this.left <= 0) {
          const res = this.paint.score();
          this.endRound(res);
          if (!this.solo) n.send({ t: 'result', a: res.a, b: res.b });
        }
      } else if (this.left < -4) this.left = 0;
    } else if (this.state === 'end') {
      this.endT += dt;
      if (this.endT > 3.2 && !this.hud.resultsShown) {
        this.hud.showResults(this.result, this.me.team, host, this.chars);
        if ((this.result.a > this.result.b) === (this.me.team === 0)) A.sfxWin(); else A.sfxLose();
        const win = this.result.a >= this.result.b ? 0 : 1;
        for (let i = 0; i < 6; i++) this.fx.emit(new THREE.Vector3((Math.random() - 0.5) * 30, 6, (Math.random() - 0.5) * 40), TEAM_COLORS[win], 30, { speed: 6, up: 10, size: 0.15, life: 1.6, gravity: 8 });
      }
    }

    // personnages
    const meInput = this.state === 'end' ? { mx: 0, mz: 0, aim: this.aim } : { ...input, aim: this.aim };
    if (input.weapon && this.me.alive) this.me.weapon = input.weapon;
    this.me.yaw = input.yaw; this.me.pitch = input.pitch;
    for (const c of this.chars.values()) {
      if (c.remote) { c.update(dt); continue; }
      if (!c.alive) {
        c.respawnT -= dt;
        if (c.respawnT <= 0 && this.state !== 'end') { this.respawnChar(c); if (c.isMe) { input.resetYaw?.(c.yaw); this.deathCam = null; } }
        c.update(dt, {});
        continue;
      }
      if (c.bot) c.update(dt, this.state === 'play' ? botInput(c, this, dt) : { mx: 0, mz: 0 });
      else c.update(dt, meInput);
    }

    this.updateProjectiles(dt);
    this.fx.update(dt);
    this.paint.update(dt);

    // envoi de mon état
    if (!this.solo) {
      this.sendT += dt;
      if (this.sendT > 0.05) { this.sendT = 0; n.send({ t: 'p', ...this.me.netState() }); }
    }

    this.updateCamera(dt, input);
    this.updateHud(dt);
  }

  updateCamera(dt, input) {
    const me = this.me, cam = this.camera;
    if (this.state === 'end' && this.endT > 1.2) {
      // vue du dessus pour le décompte
      const k = Math.min(1, (this.endT - 1.2) / 2);
      const e = k * k * (3 - 2 * k);
      const target = new THREE.Vector3(0, 82, me.team === 0 ? 26 : -26);
      cam.position.lerp(target, e * 0.12 + 0.01);
      cam.up.set(0, 1, 0);
      cam.lookAt(0, 0, me.team === 0 ? 2 : -2);
      cam.fov += (55 - cam.fov) * 0.05; cam.updateProjectionMatrix();
      return;
    }
    this.recoil = Math.max(0, (this.recoil || 0) - dt * 7);
    const yaw = input.yaw, pitch = input.pitch + this.recoil * this.recoil * 0.035;
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const right = new THREE.Vector3(-Math.cos(yaw), 0, Math.sin(yaw));
    const base = me.alive ? me.pos : (this.deathCam || me.pos);
    const h = me.form === 'dive' ? 1.0 : 1.5;
    const pv = new THREE.Vector3(base.x, base.y + h, base.z);
    this.camPivot.lerp(pv, 1 - Math.exp(-dt * 20));
    if (this.camPivot.distanceTo(pv) > 4) this.camPivot.copy(pv);
    const dist = me.alive ? 4.2 : 7;
    const want = this.camPivot.clone().addScaledVector(dir, -dist).addScaledVector(right, 0.8);
    want.y += 0.25;
    const hit = this.level.segmentHit(this.camPivot, want);
    if (hit) want.copy(this.camPivot).lerp(want, Math.max(0.1, hit.t - 0.08));
    if (want.y < 0.3) want.y = 0.3;
    cam.position.copy(want);
    // tremblement
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 1.8);
    // tremblement doux (ondulation), seulement pour les gros chocs
    const s = this.shakeAmt * this.shakeAmt * 0.6, tt = this.time;
    cam.position.x += Math.sin(tt * 31) * s; cam.position.y += Math.sin(tt * 27 + 1.3) * s;
    const look = this.camPivot.clone().addScaledVector(dir, 20).addScaledVector(right, 0.8);
    cam.up.set(0, 1, 0);
    cam.lookAt(look);
    // champ de vision plus large quand on nage vite
    const tf = 72 + (me.submerged ? Math.min(12, me.speed * 1.1) : 0);
    this.fov += (tf - this.fov) * (1 - Math.exp(-dt * 6));
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }

    // point visé : rayon depuis la caméra
    const camDir = new THREE.Vector3().subVectors(look, cam.position).normalize();
    const far = cam.position.clone().addScaledVector(camDir, 70);
    const ah = this.level.segmentHit(cam.position, far);
    this.aim.copy(ah ? ah.point : far);
    // ennemi dans le viseur ?
    let onEnemy = false;
    for (const c of this.chars.values()) {
      if (c.team === me.team || !c.alive) continue;
      if (segSphere(cam.position, this.aim, c.center(), c.hitRadius() + 0.15)) { onEnemy = true; break; }
    }
    this.onEnemy = onEnemy;
  }

  updateHud(dt) {
    const sc = this.paint.score();
    this.hud.update({
      state: this.state, left: this.left, ink: this.me.ink, hp: this.me.hp, alive: this.me.alive, respawn: this.me.respawnT,
      weapon: this.me.weapon, score: sc, team: this.me.team, onEnemy: this.onEnemy, submerged: this.me.submerged,
      host: this.solo || this.net.isHost, solo: this.solo, players: this.chars.size,
    });
  }

  render() {
    const r = this.renderer;
    r.setScissorTest(false);
    r.setViewport(0, 0, innerWidth, innerHeight);
    r.shadowMap.needsUpdate = true;
    r.render(this.scene, this.camera);
    r.shadowMap.needsUpdate = false;
    // minimap (en bas à droite)
    if (this.state !== 'end') {
      const h = Math.round(Math.min(260, innerHeight * 0.32)), w = Math.round(h * (HALF_X + 1) / (HALF_Z + 1));
      const x = innerWidth - w - 14, y = 14;
      r.setScissorTest(true);
      r.setScissor(x, y, w, h); r.setViewport(x, y, w, h);
      const fog = this.scene.fog; this.scene.fog = null;
      this.mapCam.layers.set(1);
      r.render(this.scene, this.mapCam);
      this.scene.fog = fog;
      r.setScissorTest(false);
      r.setViewport(0, 0, innerWidth, innerHeight);
      this.hud.minimapRect(x, innerHeight - y - h, w, h, this.me, this.chars, HALF_X + 1, HALF_Z + 1);
    } else this.hud.minimapRect(null);
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }
}

function arr(v) { return [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)]; }
function frac(x) { return x - Math.floor(x); }
function segSphere(a, b, c, r) {
  const ab = new THREE.Vector3().subVectors(b, a);
  const t = Math.max(0, Math.min(1, new THREE.Vector3().subVectors(c, a).dot(ab) / Math.max(1e-6, ab.lengthSq())));
  return a.clone().addScaledVector(ab, t).distanceToSquared(c) < r * r;
}
export { TEAM_NAMES };
