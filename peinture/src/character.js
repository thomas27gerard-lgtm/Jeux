// Déplacement d'un personnage (le joueur local ou le robot) : marcher, sauter, plonger dans
// l'encre, nager vite dans sa couleur, grimper aux murs peints, tirer, rouler, lancer une bombe.
import * as THREE from 'three';
import { Avatar } from './avatar.js';
import * as A from './audio.js';

export const GRAVITY = 26;
const RADIUS = 0.36;
const _v = new THREE.Vector3();

export class Character {
  constructor(game, { id, team, name, slot = 0, isMe = false, bot = false }) {
    this.game = game; this.id = id; this.team = team; this.name = name; this.slot = slot;
    this.isMe = isMe; this.bot = bot;
    this.avatar = new Avatar(team, isMe ? '' : name);
    game.scene.add(this.avatar.root);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;
    this.form = 'stand'; this.submerged = false; this.onGround = false; this.groundFace = null; this.groundTeam = 0;
    this.climbing = false; this.coyote = 0; this.jumpBuf = 0;
    this.ink = 1; this.hp = 100; this.alive = true; this.respawnT = 0; this.invuln = 0;
    this.weapon = 'pistol';
    this.fireCd = 0; this.lastFire = -10; this.lastHurt = -10; this.emptyCd = 0;
    this.rollDist = 0; this.rolling = false; this.firing = false;
    this.lastPaintTeam = 0; this.dripT = 0; this.landT = 0;
    this.speed = 0;
    this.frozen = false;
    this.stats = { splats: 0, deaths: 0, painted: 0 };
  }

  spawnAt(p, yaw) {
    this.pos.copy(p); this.pos.y += 9; // arrivée en « super saut »
    this.vel.set(0, -4, 0);
    this.yaw = yaw; this.pitch = -0.1;
    this.hp = 100; this.ink = 1; this.alive = true; this.invuln = 1.5;
    this.form = 'stand'; this.climbing = false; this.onGround = false;
    this.spawning = true;
    if (this.isMe) A.sfxSpawn();
  }

  forward(out = new THREE.Vector3()) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  right(out = new THREE.Vector3()) { return out.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw)); }

  // in : { mx, mz, jumpPressed, dive, fire, firePressed, bombPressed, aim (Vector3 point visé) }
  update(dt, input) {
    const g = this.game, lvl = g.level, paint = g.paint;
    this.invuln = Math.max(0, this.invuln - dt);
    if (!this.alive) { this.avatar.update(dt, this.visualState()); return; }
    if (this.frozen) input = { mx: 0, mz: 0, aim: input.aim };

    // encre sous les pieds
    this.groundTeam = this.onGround ? paint.teamAt(this.groundFace, this.pos) : 0;
    const mine = this.groundTeam === this.team + 1;
    const enemyInk = this.groundTeam !== 0 && !mine;

    // forme
    const wantDive = !!input.dive && !input.fire;
    const prevForm = this.form, prevSub = this.submerged;
    this.form = wantDive ? 'dive' : 'stand';
    this.submerged = this.form === 'dive' && ((this.onGround && mine) || this.climbing);
    if (this.form !== prevForm || this.submerged !== prevSub) this.onFormChange(prevForm, prevSub);

    // vitesse voulue
    const fwd = this.forward(), rgt = this.right();
    const wish = _v.set(0, 0, 0).addScaledVector(fwd, input.mz || 0).addScaledVector(rgt, input.mx || 0);
    if (wish.lengthSq() > 1) wish.normalize();
    let max;
    if (this.form === 'stand') {
      max = enemyInk ? 2.4 : this.rolling ? 5.6 : this.firing ? 4.8 : 6.6;
    } else {
      max = this.submerged ? 11.5 : enemyInk ? 1.6 : 3.2;
    }
    const accel = this.onGround ? (this.submerged ? 38 : 55) : 16;
    const tx = wish.x * max, tz = wish.z * max;
    const dvx = tx - this.vel.x, dvz = tz - this.vel.z;
    const dl = Math.hypot(dvx, dvz), step = accel * dt;
    if (dl <= step) { this.vel.x = tx; this.vel.z = tz; } else { this.vel.x += (dvx / dl) * step; this.vel.z += (dvz / dl) * step; }

    // saut
    this.coyote = this.onGround ? 0.12 : Math.max(0, this.coyote - dt);
    if (input.jumpPressed) this.jumpBuf = 0.14; else this.jumpBuf = Math.max(0, this.jumpBuf - dt);
    if (this.jumpBuf > 0 && (this.coyote > 0 || this.climbing)) {
      this.vel.y = this.submerged ? 10.5 : 9;
      if (this.climbing && this.wallN) { this.vel.x += this.wallN.x * 5; this.vel.z += this.wallN.z * 5; }
      this.jumpBuf = 0; this.coyote = 0; this.onGround = false; this.climbing = false;
      this.avatar.bump(6);
      if (this.isMe) A.sfxJump();
      if (this.submerged) g.fx.emit(this.pos.clone().setY(this.pos.y + 0.1), this.avatar.color, 10, { speed: 3, up: 4, size: 0.07 });
    }

    // gravité / escalade
    const wasClimbing = this.climbing;
    if (this.climbing) this.vel.y = 8.5;
    else this.vel.y -= GRAVITY * dt;
    if (this.vel.y < -30) this.vel.y = -30;

    const prevY = this.pos.y;
    const wasGround = this.onGround;
    this.pos.addScaledVector(this.vel, dt);

    // murs
    const height = this.form === 'dive' ? 0.5 : 1.3;
    const contact = lvl.pushOut(this.pos, RADIUS, height);
    this.climbing = false;
    if (contact && this.form === 'dive' && contact.face) {
      const into = -(wish.x * contact.nx + wish.z * contact.nz);
      const P = new THREE.Vector3(contact.point.x, this.pos.y + 0.25, contact.point.z);
      if (into > 0.2 && paint.teamAt(contact.face, P) === this.team + 1) {
        this.climbing = true; this.wallN = new THREE.Vector3(contact.nx, 0, contact.nz);
        this.wallFace = contact.face;
        if (!wasClimbing) this.vel.y = Math.max(this.vel.y, 4);
      }
    }
    if (wasClimbing && !this.climbing && this.vel.y > 0) {
      // en haut du mur : petit bond pour passer par-dessus
      this.vel.y = 7;
      if (this.wallN) { this.vel.x = -this.wallN.x * 4; this.vel.z = -this.wallN.z * 4; }
      g.fx.emit(this.pos.clone(), this.avatar.color, 12, { speed: 3, up: 5, size: 0.07 });
      if (this.isMe) A.sfxDiveOut();
    }
    if (this.climbing) this.submerged = true;

    // sol
    const gr = lvl.groundAt(this.pos.x, this.pos.z, Math.max(this.pos.y, prevY));
    const snap = wasGround && this.vel.y <= 0 ? 0.4 : 0.001;
    if (this.pos.y <= gr.y + snap && this.vel.y <= 0.01) {
      if (!wasGround && !this.climbing) this.onLand(-this.vel.y);
      this.pos.y = gr.y; this.vel.y = 0; this.onGround = true; this.groundFace = gr.face;
    } else this.onGround = false;
    if (this.pos.y < -5) { this.pos.set(0, 3, 0); this.vel.set(0, 0, 0); }

    this.speed = Math.hypot(this.vel.x, this.vel.z);

    // armes
    this.updateWeapons(dt, input, fwd);

    // encre et vie
    if (this.submerged) this.ink = Math.min(1, this.ink + dt * 0.5);
    else if (g.time - this.lastFire > 0.7) this.ink = Math.min(1, this.ink + dt * 0.06);
    if (enemyInk && this.onGround && this.hp > 40 && this.invuln <= 0) { this.hp -= 20 * dt; this.lastHurt = g.time - 0.6; }
    if (g.time - this.lastHurt > 1.1) this.hp = Math.min(100, this.hp + dt * (this.submerged ? 90 : 45));

    // traces : gouttes en nageant, éclaboussures en courant dans l'encre ennemie
    if (this.submerged && this.speed > 4 && Math.random() < dt * 14) {
      g.fx.emit(this.pos.clone().setY(this.pos.y + 0.05), this.avatar.color, 2, { speed: 2, up: 3.5, size: 0.06, life: 0.4 });
    }
    if (enemyInk && this.speed > 1 && Math.random() < dt * 8) {
      const oc = g.teamColor(1 - this.team);
      g.fx.emit(this.pos.clone().setY(this.pos.y + 0.05), oc, 2, { speed: 1.5, up: 2.5, size: 0.06, life: 0.4 });
    }
    if (this.isMe) A.setSwim(this.submerged ? Math.min(1, this.speed / 11) : 0);

    this.avatar.update(dt, this.visualState());
    this.avatar.root.position.copy(this.pos);
  }

  visualState() {
    return { form: this.form, submerged: this.submerged, speed: this.speed, onGround: this.onGround, ink: this.ink, weapon: this.weapon, yaw: this.yaw, pitch: this.pitch, alive: this.alive, climbing: this.climbing };
  }

  onFormChange(prevForm, prevSub) {
    const g = this.game;
    if (this.form === 'dive' && prevForm === 'stand') {
      this.avatar.bump(-5);
      if (this.onGround && this.groundTeam === this.team + 1) {
        g.fx.emit(this.pos.clone().setY(this.pos.y + 0.1), this.avatar.color, 16, { speed: 3.5, up: 4, size: 0.08 });
        if (this.isMe) A.sfxDiveIn();
      }
    } else if (this.form === 'stand' && prevForm === 'dive') {
      this.avatar.bump(5);
      if (prevSub) {
        g.fx.emit(this.pos.clone().setY(this.pos.y + 0.2), this.avatar.color, 14, { speed: 3, up: 5, size: 0.08 });
        if (this.isMe) A.sfxDiveOut();
      }
    } else if (this.submerged && !prevSub && this.isMe) A.sfxDiveIn();
  }

  onLand(impact) {
    if (impact < 3) return;
    const k = Math.min(1, impact / 18);
    this.avatar.bump(-4 - k * 8);
    const col = this.groundTeam ? this.game.teamColor(this.groundTeam - 1) : new THREE.Color(0xbbbbbb);
    this.game.fx.emit(this.pos.clone().setY(this.pos.y + 0.05), col, Math.round(4 + k * 14), { speed: 2 + k * 4, up: 2 + k * 3, size: 0.06 });
    if (this.isMe) { A.sfxLand(0.5 + k); if (k > 0.5) this.game.shake(k * 0.12); }
    if (this.spawning) {
      this.spawning = false;
      this.game.splatAndSend(this.pos.clone(), 2.2, this.team, Math.random(), 1, this);
    }
  }

  updateWeapons(dt, input, fwd) {
    const g = this.game;
    this.fireCd -= dt; this.emptyCd -= dt;
    this.firing = false; this.rolling = false;
    if (this.form !== 'stand') { this.rollDist = 0; return; }
    const aim = input.aim;
    if (this.weapon === 'pistol') {
      if (input.fire) {
        this.firing = true;
        if (this.fireCd <= 0) {
          if (this.ink >= 0.07) {
            // « roquette » d'encre : peu de tirs, mais rapides et qui éclatent fort
            this.ink -= 0.07; this.fireCd = 0.42; this.lastFire = g.time;
            const muzzle = this.muzzle();
            const dir = aim ? new THREE.Vector3().subVectors(aim, muzzle).normalize() : this.aimDir();
            dir.x += (Math.random() - 0.5) * 0.012; dir.y += (Math.random() - 0.5) * 0.008; dir.z += (Math.random() - 0.5) * 0.012;
            dir.normalize();
            g.fire(this, { kind: 0, o: muzzle, v: dir.multiplyScalar(52), seed: Math.random() });
            this.avatar.kick(); this.avatar.bump(-2.5);
            if (this.isMe) { A.sfxShoot(); g.recoil = 1; }
            g.fx.emit(muzzle, this.avatar.color, 10, { speed: 4, up: 1.5, size: 0.07, life: 0.3 });
          } else this.noInk();
        }
      }
    } else {
      // rouleau : coup de rouleau (éventail) au clic, puis on roule en gardant appuyé
      if (input.firePressed && this.fireCd <= 0) {
        if (this.ink >= 0.08) {
          this.ink -= 0.08; this.fireCd = 0.45; this.lastFire = g.time;
          const base = this.pos.clone().addScaledVector(fwd, 0.6).setY(this.pos.y + 0.9);
          const ad = this.aimDir();
          for (let i = -3; i <= 3; i++) {
            const d = ad.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.11);
            d.y += 0.12 + Math.random() * 0.06;
            g.fire(this, { kind: 2, o: base, v: d.normalize().multiplyScalar(15 + Math.random() * 3), seed: Math.random() });
          }
          this.avatar.bump(3);
          if (this.isMe) { A.sfxSplat(0, 0.8); g.shake(0.08); }
        } else this.noInk();
      }
      if (input.fire && this.onGround && this.fireCd < 0.3) {
        this.rolling = true;
        this.rollDist += this.speed * dt;
        if (this.rollDist > 0.3 && this.ink > 0.004) {
          this.rollDist = 0; this.ink -= 0.004; this.lastFire = g.time;
          const p = this.pos.clone().addScaledVector(fwd, 0.78);
          const gr = g.level.groundAt(p.x, p.z, this.pos.y + 0.3);
          if (gr.face) p.y = gr.y;
          g.splatAndSend(p, 0.72, this.team, Math.random(), 2, this, false);
          if (this.isMe && Math.random() < 0.5) A.sfxRoll();
          g.rollerSquash(this, p);
        }
      }
    }
    if (input.bombPressed) {
      if (this.ink >= 0.55) {
        this.ink -= 0.55; this.lastFire = g.time;
        const d = aim ? new THREE.Vector3().subVectors(aim, this.muzzle()).normalize() : this.aimDir();
        d.y += 0.3;
        g.fire(this, { kind: 1, o: this.pos.clone().setY(this.pos.y + 1.1).addScaledVector(fwd, 0.3), v: d.normalize().multiplyScalar(15), seed: Math.random() });
        this.avatar.bump(3);
        if (this.isMe) A.sfxBombThrow();
      } else this.noInk();
    }
  }

  noInk() {
    if (this.emptyCd > 0) return;
    this.emptyCd = 0.35;
    if (this.isMe) { A.sfxEmpty(); this.game.hud?.flashInk(); }
  }

  muzzle() {
    return this.pos.clone().addScaledVector(this.right(), 0.42).addScaledVector(this.forward(), 0.55).setY(this.pos.y + 0.72);
  }
  aimDir() {
    const cp = Math.cos(this.pitch);
    return new THREE.Vector3(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
  }
  center() { return this.pos.clone().setY(this.pos.y + (this.form === 'dive' ? 0.25 : 0.7)); }
  hitRadius() { return this.form === 'dive' ? (this.submerged ? 0.4 : 0.5) : 0.6; }

  netState() {
    const r = (x) => Math.round(x * 100) / 100;
    return {
      x: r(this.pos.x), y: r(this.pos.y), z: r(this.pos.z), vx: r(this.vel.x), vy: r(this.vel.y), vz: r(this.vel.z),
      ry: r(this.yaw), pt: r(this.pitch), f: this.form === 'dive' ? (this.submerged ? 2 : 1) : 0, cl: this.climbing ? 1 : 0,
      w: this.weapon === 'roller' ? 1 : 0, ink: r(this.ink), hp: Math.round(this.hp), al: this.alive ? 1 : 0, ts: Math.round(performance.now()),
    };
  }
}

// Joueur distant : seulement l'affichage (position lissée)
export class RemoteCharacter {
  constructor(game, { id, team, name, slot }) {
    this.game = game; this.id = id; this.team = team; this.name = name; this.slot = slot;
    this.remote = true;
    this.avatar = new Avatar(team, name);
    game.scene.add(this.avatar.root);
    this.pos = new THREE.Vector3(0, -50, 0); this.target = new THREE.Vector3(0, -50, 0); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.form = 'stand'; this.submerged = false; this.climbing = false;
    this.ink = 1; this.hp = 100; this.alive = true; this.weapon = 'pistol'; this.speed = 0; this.onGround = true;
    this.lastMsg = 0; this.has = false;
    this.stats = { splats: 0, deaths: 0, painted: 0 };
  }
  // On garde les dernières positions reçues et on affiche le joueur 100 ms « dans le passé »,
  // en glissant entre deux positions connues : mouvement fluide même si le réseau est irrégulier.
  receive(s) {
    const now = performance.now();
    const ts = s.ts ?? now;
    const off = now - ts;
    this.offset = this.offset == null ? off : Math.min(this.offset + 0.02, off); // décalage d'horloge (le plus petit = le plus juste)
    if (!this.snaps) this.snaps = [];
    if (this.snaps.length && ts <= this.snaps[this.snaps.length - 1].ts) return; // paquet en retard
    this.snaps.push({ ts, x: s.x, y: s.y, z: s.z, ry: s.ry });
    if (this.snaps.length > 30) this.snaps.shift();
    this.vel.set(s.vx, s.vy, s.vz);
    if (!this.has) this.pos.set(s.x, s.y, s.z);
    this.has = true;
    this.pitch = s.pt;
    const nf = s.f ? 'dive' : 'stand';
    if (nf !== this.form && this.alive) {
      if (nf === 'stand') this.avatar.bump(5); else this.avatar.bump(-5);
      if (s.f === 2 || this.submerged) this.game.fx.emit(this.pos.clone().setY(this.pos.y + 0.1), this.avatar.color, 12, { speed: 3, up: 4, size: 0.07 });
    }
    this.form = nf; this.submerged = s.f === 2; this.climbing = !!s.cl;
    this.weapon = s.w ? 'roller' : 'pistol'; this.ink = s.ink; this.hp = s.hp;
    if (!this.alive && s.al) { const l = this.snaps[this.snaps.length - 1]; this.pos.set(l.x, l.y, l.z); }
    this.alive = !!s.al;
    this.lastMsg = now;
  }
  update(dt) {
    const sn = this.snaps;
    if (sn && sn.length) {
      const t = performance.now() - this.offset - 110;
      let a = sn[0], b = sn[sn.length - 1];
      if (t >= b.ts) {
        // plus de données : petite extrapolation (max 150 ms) puis arrêt
        // vitesse réelle tirée des deux dernières positions (pas la vitesse voulue, qui « pousse » dans les murs)
        const p = sn.length > 1 ? sn[sn.length - 2] : b;
        const dtt = Math.max(1, b.ts - p.ts) / 1000;
        const e = Math.min(0.12, (t - b.ts) / 1000);
        this.pos.set(b.x + ((b.x - p.x) / dtt) * e, b.y, b.z + ((b.z - p.z) / dtt) * e);
        this.yaw = b.ry;
      } else if (t <= a.ts) {
        this.pos.set(a.x, a.y, a.z); this.yaw = a.ry;
      } else {
        for (let i = sn.length - 2; i >= 0; i--) if (sn[i].ts <= t) { a = sn[i]; b = sn[i + 1]; break; }
        const k = (t - a.ts) / Math.max(1, b.ts - a.ts);
        this.pos.set(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
        let dy = b.ry - a.ry; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        this.yaw = a.ry + dy * k;
      }
    }
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    this.onGround = Math.abs(this.vel.y) < 0.5;
    this.avatar.root.position.copy(this.pos);
    this.avatar.update(dt, { form: this.form, submerged: this.submerged, speed: this.speed, onGround: this.onGround, ink: this.ink, weapon: this.weapon, yaw: this.yaw, pitch: this.pitch, alive: this.alive && this.has, climbing: this.climbing });
  }
  center() { return this.pos.clone().setY(this.pos.y + (this.form === 'dive' ? 0.25 : 0.7)); }
  hitRadius() { return this.form === 'dive' ? (this.submerged ? 0.4 : 0.5) : 0.6; }
  muzzle() { return this.pos.clone().setY(this.pos.y + 0.72); }
}
