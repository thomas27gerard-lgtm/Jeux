import * as THREE from 'three';
import { getGroundHeight, SITE_HALF } from './world.js';
import { glowMaterial } from './effects.js';

// ============================================================================
// Combat : le lance-pieux, les ennemis, les vagues et les effets (splash violet !)
// ============================================================================

// Le lance-pieux : il tire des pieux d'acier brûlants qui traversent les ennemis
const GUN = {
  fireRate: 2.6, // pieux par seconde
  damage: 3,
  headshot: 7, // un pieu dans la tête, c'est fini
  magazine: 12, // 12 pieux dans le chargeur
  reloadTime: 1.0,
  speed: 70, // vitesse du pieu (m/s)
  pierce: 1, // il peut traverser 1 ennemi et en toucher un 2e
};

const ENEMY = {
  hp: 6,
  speed: 3.2, // m/s
  damage: 18, // points de vie par seconde au contact
  climb: 1.35, // hauteur qu'ils peuvent escalader quand ils sont bloqués (1 bloc oui, 2 blocs non !)
};

const PURPLE = 0xb04dff;
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();

// --------------------------------------------------------------------------- Sons fabriqués
// Le pack de sons n'a pas de bruit d'arme : on en fabrique un (bruit blanc + "boum" grave).
function synthBuffer(ctx, duration, fn) {
  const rate = ctx.sampleRate;
  const buf = ctx.createBuffer(1, Math.floor(rate * duration), rate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / rate;
    const v = fn(t, Math.random() * 2 - 1);
    last = last * 0.6 + v * 0.4; // petit filtre pour adoucir
    d[i] = last;
  }
  return buf;
}
function makeSounds(ctx) {
  return {
    // "BOUM-tchak" : coup sourd + souffle + claquement métallique
    shot: synthBuffer(ctx, 0.5, (t, n) => (Math.sin(t * 2 * Math.PI * (75 - t * 60)) * Math.exp(-t * 9) * 1.0 + n * Math.exp(-t * 14) * 0.6 + Math.sin(t * 2 * Math.PI * 1300) * Math.exp(-t * 60) * 0.35) * 0.9),
    thunk: synthBuffer(ctx, 0.12, (t, n) => (Math.sin(t * 2 * Math.PI * 320) * Math.exp(-t * 50) + n * Math.exp(-t * 80) * 0.4) * 0.7),
    death: synthBuffer(ctx, 0.9, (t, n) => (Math.sin(t * 2 * Math.PI * (70 - t * 40)) * Math.exp(-t * 4) * 0.9 + n * Math.exp(-t * 9) * 0.6) * 0.9),
    hit: synthBuffer(ctx, 0.08, (t, n) => n * Math.exp(-t * 60) * 0.5),
    reload: synthBuffer(ctx, 0.3, (t, n) => (t < 0.05 || (t > 0.2 && t < 0.24) ? n * 0.6 : 0)),
  };
}

// --------------------------------------------------------------------------- Particules
class Particles {
  constructor(scene, count, size) {
    this.count = count;
    this.pos = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.max = new Float32Array(count);
    this.base = new Float32Array(count * 3);
    this.drag = new Float32Array(count);
    this.next = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grd.addColorStop(0, '#fff');
    grd.addColorStop(0.4, 'rgba(255,255,255,0.6)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 32, 32);
    this.points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ size, map: new THREE.CanvasTexture(c), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  emit(at, n, color, speed, life, { up = 0, spread = 1, drag = 1.5, dir = null } = {}) {
    const c = new THREE.Color(color);
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.count;
      this.pos[i * 3] = at.x;
      this.pos[i * 3 + 1] = at.y;
      this.pos[i * 3 + 2] = at.z;
      _v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(speed * (0.3 + Math.random() * 0.7) * spread);
      if (dir) _v.addScaledVector(dir, speed * Math.random());
      this.vel[i * 3] = _v.x;
      this.vel[i * 3 + 1] = _v.y + up;
      this.vel[i * 3 + 2] = _v.z;
      this.life[i] = this.max[i] = life * (0.5 + Math.random() * 0.5);
      this.base[i * 3] = c.r;
      this.base[i * 3 + 1] = c.g;
      this.base[i * 3 + 2] = c.b;
      this.drag[i] = drag;
    }
  }
  update(dt) {
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) {
        this.col[i * 3] = this.col[i * 3 + 1] = this.col[i * 3 + 2] = 0;
        continue;
      }
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / this.max[i]);
      const f = 1 - Math.min(1, this.drag[i] * dt);
      this.vel[i * 3] *= f;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * f - 9 * dt;
      this.vel[i * 3 + 2] *= f;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] = Math.max(0.05, this.pos[i * 3 + 1] + this.vel[i * 3 + 1] * dt);
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const b = k * k * 5; // > 1 : ça brille (bloom)
      this.col[i * 3] = this.base[i * 3] * b;
      this.col[i * 3 + 1] = this.base[i * 3 + 1] * b;
      this.col[i * 3 + 2] = this.base[i * 3 + 2] * b;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

// --------------------------------------------------------------------------- Ennemis
// Des boules sombres qui roulent vers le joueur, avec des veines violettes et plein d'yeux
// de toutes les tailles. Il y en a des petites (rapides) et des grosses (lentes et solides).
function makeEnemyParts() {
  const skin = new THREE.MeshStandardMaterial({ color: 0x17121f, roughness: 0.45, metalness: 0.25, flatShading: true });
  const vein = glowMaterial(PURPLE, 1.4);
  const eyeWhite = new THREE.MeshStandardMaterial({ color: 0xd8cce6, roughness: 0.2, emissive: 0x1a0828, emissiveIntensity: 1 });
  const pupil = glowMaterial(0xc070ff, 3);
  const dark = new THREE.MeshBasicMaterial({ color: 0x050308 });
  return {
    skin,
    vein,
    eyeWhite,
    pupil,
    dark,
    ball: new THREE.IcosahedronGeometry(1, 2),
    veinGeo: new THREE.TorusGeometry(1.005, 0.025, 4, 40),
    bump: new THREE.IcosahedronGeometry(0.22, 0),
    eyeGeo: new THREE.SphereGeometry(1, 16, 12),
    pupilGeo: new THREE.SphereGeometry(1, 12, 8),
  };
}

class Enemy {
  constructor(parts) {
    const g = new THREE.Group();
    // la boule qui roule (rayon 1, mise à la bonne taille au moment où elle apparaît)
    this.ball = new THREE.Mesh(parts.ball, parts.skin);
    this.ball.castShadow = true;
    for (let i = 0; i < 3; i++) {
      const v = new THREE.Mesh(parts.veinGeo, parts.vein);
      v.rotation.set(Math.random() * 3, Math.random() * 3, 0);
      this.ball.add(v);
    }
    for (let i = 0; i < 10; i++) {
      const b = new THREE.Mesh(parts.bump, parts.skin);
      b.position.randomDirection().multiplyScalar(0.95);
      b.scale.setScalar(0.6 + Math.random() * 0.8);
      this.ball.add(b);
    }
    // le "visage" ne roule pas : il regarde toujours vers où la boule va
    this.face = new THREE.Group();
    this.eyes = [];
    const count = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < count; i++) {
      const r = i === 0 ? 0.32 : 0.1 + Math.random() * 0.2; // un gros œil et des plus petits
      const eye = new THREE.Group();
      const white = new THREE.Mesh(parts.eyeGeo, parts.eyeWhite);
      white.scale.setScalar(r);
      const pupil = new THREE.Mesh(parts.pupilGeo, parts.pupil);
      pupil.scale.setScalar(r * 0.5);
      pupil.position.z = r * 0.62;
      const core = new THREE.Mesh(parts.pupilGeo, parts.dark);
      core.scale.setScalar(r * 0.25);
      core.position.z = r * 0.95;
      eye.add(white, pupil, core);
      // posé sur le devant de la boule, un peu au hasard
      const ax = i === 0 ? 0 : (Math.random() - 0.5) * 1.4;
      const ay = i === 0 ? 0.15 : (Math.random() - 0.3) * 1.0;
      eye.position.set(Math.sin(ax) * Math.cos(ay), Math.sin(ay), Math.cos(ax) * Math.cos(ay)).multiplyScalar(0.92);
      eye.lookAt(eye.position.clone().multiplyScalar(2));
      eye.userData.blink = Math.random() * 5;
      this.face.add(eye);
      this.eyes.push(eye);
    }
    g.add(this.ball, this.face);
    this.group = g;
    this.alive = false;
    this.vel = new THREE.Vector3();
    this.R = 0.8;
    this.heading = 0;
  }
  setSize(R) {
    this.R = R;
    this.ball.scale.setScalar(R);
    this.ball.position.y = R;
    this.face.scale.setScalar(R);
    this.face.position.y = R;
  }
}

// --------------------------------------------------------------------------- Chemins
// Une grille sur toute l'arène : chaque case connaît la distance jusqu'au joueur en évitant les murs.
// Les ennemis descendent cette "pente" : ils contournent la grue, les conteneurs, les murs de blocs…
// Un bloc seul (1,2 m) peut être escaladé (mais c'est plus long) ; deux blocs empilés forment un vrai mur.
const _goal = new THREE.Vector3();
class FlowField {
  constructor(colliders, half = 42, cell = 0.8) {
    this.colliders = colliders;
    this.half = half;
    this.cell = cell;
    this.n = Math.ceil((half * 2) / cell);
    const N = this.n * this.n;
    this.cost = new Uint8Array(N); // 0 = mur, 2 = normal, 7 = à escalader
    this.dist = new Float32Array(N);
    this.timer = 0;
    this.ready = false;
  }
  idx(x, z) {
    const i = Math.floor((x + this.half) / this.cell);
    const j = Math.floor((z + this.half) / this.cell);
    if (i < 0 || j < 0 || i >= this.n || j >= this.n) return -1;
    return j * this.n + i;
  }
  center(k, out) {
    const i = k % this.n;
    const j = (k - i) / this.n;
    return out.set(-this.half + (i + 0.5) * this.cell, 0, -this.half + (j + 0.5) * this.cell);
  }
  rasterize() {
    const { n, cell, half } = this;
    const height = new Float32Array(n * n);
    const r = 0.45; // "épaisseur" d'un ennemi
    for (const c of this.colliders) {
      if (c.isEmpty()) continue;
      const i0 = Math.max(0, Math.floor((c.min.x - r + half) / cell));
      const i1 = Math.min(n - 1, Math.floor((c.max.x + r + half) / cell));
      const j0 = Math.max(0, Math.floor((c.min.z - r + half) / cell));
      const j1 = Math.min(n - 1, Math.floor((c.max.z + r + half) / cell));
      if (i0 > i1 || j0 > j1) continue;
      const ground = getGroundHeight((c.min.x + c.max.x) / 2, (c.min.z + c.max.z) / 2);
      if (c.min.y > ground + 2) continue; // en l'air (charge de la grue…) : on passe dessous
      const h = c.max.y - ground;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (h > height[j * n + i]) height[j * n + i] = h;
    }
    for (let k = 0; k < n * n; k++) this.cost[k] = height[k] < 0.3 ? 2 : height[k] <= ENEMY.climb ? 7 : 0;
  }
  compute(target) {
    this.rasterize();
    const { n, cost, dist } = this;
    dist.fill(Infinity);
    let start = this.idx(target.x, target.z);
    if (start < 0) return;
    // file de priorité par "seaux" (coûts entiers) : rapide et simple
    const buckets = [[start]];
    dist[start] = 0;
    const nb = [1, -1, n, -n];
    for (let d = 0; d < buckets.length; d++) {
      const bucket = buckets[d];
      if (!bucket) continue;
      for (const k of bucket) {
        if (dist[k] < d) continue;
        const i = k % n;
        for (const o of nb) {
          const m = k + o;
          if (m < 0 || m >= n * n) continue;
          if ((o === 1 && i === n - 1) || (o === -1 && i === 0)) continue;
          if (!cost[m]) continue;
          const nd = d + cost[m];
          if (nd < dist[m]) {
            dist[m] = nd;
            (buckets[nd] ||= []).push(m);
          }
        }
      }
    }
    this.ready = true;
  }
  update(dt, target) {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.5;
      this.compute(target);
    }
  }
  // le prochain point vers lequel marcher
  next(p, target, out) {
    const k = this.idx(p.x, p.z);
    if (!this.ready || k < 0 || Math.hypot(target.x - p.x, target.z - p.z) < 2) return out.copy(target);
    const n = this.n;
    const i = k % n;
    if (!isFinite(this.dist[k])) {
      // coincé contre un mur (dans une case "mur") : on rejoint la case libre la plus proche
      let best = -1;
      let bestD = Infinity;
      for (let dj = -2; dj <= 2; dj++) {
        for (let di = -2; di <= 2; di++) {
          const m = k + dj * n + di;
          if (i + di < 0 || i + di >= n || m < 0 || m >= n * n) continue;
          const dd = this.dist[m] + (Math.abs(di) + Math.abs(dj)) * 3;
          if (dd < bestD) {
            bestD = dd;
            best = m;
          }
        }
      }
      return best < 0 ? out.copy(target) : this.center(best, out);
    }
    let best = k;
    let bestD = this.dist[k];
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        if (i + di < 0 || i + di >= n) continue;
        const m = k + dj * n + di;
        if (m < 0 || m >= n * n) continue;
        // en diagonale, il ne faut pas couper un coin de mur
        if (di && dj && (!this.cost[k + di] || !this.cost[k + dj * n])) continue;
        const dd = this.dist[m] + (di && dj ? 0.8 : 0);
        if (dd < bestD) {
          bestD = dd;
          best = m;
        }
      }
    }
    if (best === k) return out.copy(target);
    return this.center(best, out);
  }
}

export class Combat {
  constructor({ scene, camera, player, colliders, listener, hud, toast, crane, world, sounds = {}, isDriving }) {
    this.sounds = sounds;
    this.world = world;
    this.scene = scene;
    this.camera = camera;
    this.player = player;
    this.colliders = colliders;
    this.listener = listener;
    this.hud = hud;
    this.toast = toast;
    this.crane = crane;
    this.isDriving = isDriving;
    this.snd = makeSounds(listener.context);

    this.hp = 100;
    this.equipped = true; // l'arme est en main (touche 1) ; sinon c'est l'outil de construction (touche 2)
    this.ammo = GUN.magazine;
    this.reloading = 0;
    this.cooldown = 0;
    this.firing = false;
    this.shake = 0;
    this.recoil = 0;
    this.hurt = 0;

    this.sparks = new Particles(scene, 600, 0.18);
    this.splash = new Particles(scene, 2400, 0.55);
    this.buildGun();
    this.buildFx();

    this.buildButton();
    this.buildTurrets();
    this.flow = new FlowField(colliders);
    this.flow2 = new FlowField(colliders); // vers l'autre joueur (partie à 2)
    this.net = null; // branché par multiplayer.js
    this.remoteTargets = []; // positions des autres joueurs à pied (partie à 2)
    this.parts = makeEnemyParts();
    this.enemies = [];
    for (let i = 0; i < 40; i++) {
      const e = new Enemy(this.parts);
      e.group.visible = false;
      scene.add(e.group);
      this.enemies.push(e);
    }

    // Vagues
    this.wave = 0;
    this.phase = 'prep';
    this.toSpawn = 0;
    this.spawnTimer = 0;
    // 3 côtés seulement : derrière (+z), il y a la montagne
    this.gates = [
      { out: new THREE.Vector3(0, 0, -SITE_HALF - 4), in: new THREE.Vector3(0, 0, -SITE_HALF + 4), dir: new THREE.Vector3(0, 0, -1) },
      { out: new THREE.Vector3(SITE_HALF + 4, 0, 0), in: new THREE.Vector3(SITE_HALF - 4, 0, 0), dir: new THREE.Vector3(1, 0, 0) },
      { out: new THREE.Vector3(-SITE_HALF - 4, 0, 0), in: new THREE.Vector3(-SITE_HALF + 4, 0, 0), dir: new THREE.Vector3(-1, 0, 0) },
    ];

    addEventListener('mousedown', (e) => {
      if (e.button === 0 && this.player.locked) this.firing = true;
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.firing = false;
    });
    addEventListener('keydown', (e) => {
      if (!this.player.locked || e.repeat) return;
      if (e.code === 'KeyR' && this.equipped && !this.isDriving() && this.ammo < GUN.magazine && !this.reloading) this.startReload();
    });
  }

  // ------------------------------------------------------------------ Le fusil (attaché à la caméra)
  buildGun() {
    // Le "lance-pieux" : un bloc arrière avec bandes jaune et noir, des bobines orange qui chauffent,
    // quatre rails qui guident un pieu d'acier, une poignée de pistolet. (modèle fait à la main en code)
    const gun = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: 0x6d7177, roughness: 0.35, metalness: 0.85 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.5, metalness: 0.7 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.9 });
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#e8b800';
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#151515';
    for (let x = -64; x < 64; x += 20) {
      g.beginPath();
      g.moveTo(x, 64);
      g.lineTo(x + 10, 64);
      g.lineTo(x + 74, 0);
      g.lineTo(x + 64, 0);
      g.fill();
    }
    const hazardTex = new THREE.CanvasTexture(c);
    hazardTex.colorSpace = THREE.SRGBColorSpace;
    const hazard = new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.6, metalness: 0.2 });
    this.coilMat = glowMaterial(0xff6a10, 1.5);
    const add = (geo, mat, x, y, z, parent = gun) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    };
    // bloc arrière
    add(new THREE.BoxGeometry(0.16, 0.16, 0.2), dark, 0, 0, 0.1);
    add(new THREE.BoxGeometry(0.165, 0.1, 0.12), hazard, 0, 0, 0.1);
    add(new THREE.BoxGeometry(0.17, 0.03, 0.22), steel, 0, 0.085, 0.1);
    // bobines qui chauffent (anneaux orange)
    for (const z of [-0.01, 0.03, 0.17]) add(new THREE.TorusGeometry(0.085, 0.012, 8, 20), this.coilMat, 0, 0, z);
    add(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 16).rotateX(Math.PI / 2), this.coilMat, 0, 0, -0.03);
    // poignées sur le dessus
    for (const z of [0.05, 0.13]) add(new THREE.TorusGeometry(0.03, 0.009, 6, 12, Math.PI), dark, 0, 0.1, z).rotation.set(0, Math.PI / 2, 0);
    // plaque avant + rails + cadres
    add(new THREE.BoxGeometry(0.17, 0.17, 0.025), steel, 0, 0, -0.03);
    for (const [x, y] of [[0.06, 0.06], [-0.06, 0.06], [0.06, -0.06], [-0.06, -0.06]]) {
      add(new THREE.CylinderGeometry(0.008, 0.008, 0.36, 8).rotateX(Math.PI / 2), steel, x, y, -0.2);
    }
    for (const z of [-0.16, -0.32]) {
      const frame = new THREE.Group();
      frame.position.z = z;
      gun.add(frame);
      add(new THREE.BoxGeometry(0.15, 0.022, 0.02), dark, 0, 0.07, 0, frame);
      add(new THREE.BoxGeometry(0.15, 0.022, 0.02), dark, 0, -0.07, 0, frame);
      add(new THREE.BoxGeometry(0.022, 0.15, 0.02), dark, 0.07, 0, 0, frame);
      add(new THREE.BoxGeometry(0.022, 0.15, 0.02), dark, -0.07, 0, 0, frame);
    }
    // canon vissé au centre
    add(new THREE.CylinderGeometry(0.022, 0.022, 0.3, 10).rotateX(Math.PI / 2), dark, 0, 0, -0.18);
    // le pieu prêt à partir (il disparaît au tir et revient au rechargement)
    this.loadedSpike = add(new THREE.ConeGeometry(0.014, 0.2, 6).rotateX(-Math.PI / 2), steel, 0, 0, -0.42);
    // poignée et pontet
    add(new THREE.BoxGeometry(0.045, 0.16, 0.055).rotateX(-0.3), rubber, 0, -0.14, 0.14);
    add(new THREE.TorusGeometry(0.05, 0.006, 6, 16, Math.PI), dark, 0, -0.1, 0.07).rotation.set(0, Math.PI / 2, Math.PI);
    gun.position.set(0.2, -0.19, -0.5);
    gun.rotation.y = 0.2;
    gun.scale.setScalar(0.55);
    this.camera.add(gun);
    this.gun = gun;
    this.gunBase = gun.position.clone();

    // Flamme au bout des rails + lumière (créée dès le début : ajouter des lumières en jeu ferait ramer)
    this.flash = add(new THREE.SphereGeometry(0.04, 8, 6), glowMaterial(0xff9a3a, 3), 0, 0, -0.4);
    this.flash.visible = false;
    this.flashLight = new THREE.PointLight(0xff8a2a, 0, 9, 2);
    this.flashLight.position.set(0, 0, -0.42);
    gun.add(this.flashLight);
    this.heat = 0;
  }

  buildFx() {
    // Pieux en vol (pool) : un pieu d'acier et une traînée de feu
    this.spikes = [];
    const spikeGeo = new THREE.ConeGeometry(0.035, 0.6, 6).rotateX(Math.PI / 2); // la pointe vers l'avant (+Z)
    const trailGeo = new THREE.CylinderGeometry(0.02, 0.06, 1, 8).rotateX(-Math.PI / 2).translate(0, 0, -0.5);
    const spikeMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.3, metalness: 0.9, emissive: 0xff5a10, emissiveIntensity: 0.6 });
    const trailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff7a20).multiplyScalar(3), transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending });
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(spikeGeo, spikeMat);
      const trail = new THREE.Mesh(trailGeo, trailMat);
      trail.scale.z = 1.6;
      m.add(trail);
      m.visible = false;
      this.scene.add(m);
      this.spikes.push({ m, vel: new THREE.Vector3(), life: 0, hit: new Set() });
    }
    // les pieux plantés (dans les blocs, les conteneurs, le sol) : ils restent un moment
    const stuckGeo = new THREE.CylinderGeometry(0.02, 0.006, 0.5, 6).rotateX(Math.PI / 2).translate(0, 0, -0.15);
    this.nails = new THREE.InstancedMesh(stuckGeo, spikeMat, 80);
    this.nails.count = 0;
    this.nails.frustumCulled = false;
    this.scene.add(this.nails);
    this.nextNail = 0;
    // Ondes de choc et taches violettes au sol (pool)
    this.rings = [];
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 6, 40).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(PURPLE).multiplyScalar(5), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.visible = false;
      this.scene.add(m);
      this.rings.push({ m, life: 0 });
    }
    this.splats = [];
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(PURPLE).multiplyScalar(1.1), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.visible = false;
      this.scene.add(m);
      this.splats.push({ m, life: 0 });
    }
    // Deux lumières violettes réutilisées pour les explosions
    this.boomLights = [0, 1].map(() => {
      const l = new THREE.PointLight(PURPLE, 0, 22, 1.6);
      this.scene.add(l);
      return l;
    });
    this.boomLightNext = 0;
  }

  play(buffer, volume = 1, at = null, rate = null) {
    if (!buffer) return;
    if (at) {
      const holder = new THREE.Object3D();
      holder.position.copy(at);
      this.scene.add(holder);
      const a = new THREE.PositionalAudio(this.listener);
      a.setBuffer(buffer);
      a.setRefDistance(6);
      a.setVolume(volume);
      if (rate) a.setPlaybackRate(rate);
      a.onEnded = () => {
        a.isPlaying = false;
        this.scene.remove(holder);
      };
      holder.add(a);
      a.play();
    } else {
      const a = new THREE.Audio(this.listener);
      a.setBuffer(buffer);
      a.setVolume(volume);
      a.setPlaybackRate(rate ?? 0.9 + Math.random() * 0.2);
      a.play();
    }
  }

  startReload() {
    this.reloading = GUN.reloadTime;
    this.play(this.snd.reload, 0.6);
  }

  // ------------------------------------------------------------------ Tir
  shoot() {
    this.ammo--;
    this.cooldown = 1 / GUN.fireRate;
    this.recoil = 1;
    this.heat = 1;
    this.shake = Math.max(this.shake, 0.22);
    // un tir qui claque : la détonation + le ressort qui se détend + un coup de marteau sourd + la vapeur
    this.play(this.snd.shot, 0.85);
    this.play(this.sounds.spring, 0.55, null, 0.75 + Math.random() * 0.1);
    this.play(this.sounds.impact, 0.45, null, 1.35 + Math.random() * 0.1);
    this.play(this.sounds.steam, 0.18, null, 1.4);
    this.flash.visible = true;
    this.flashLight.intensity = 70;
    this.loadedSpike.visible = false;

    // le pieu part du bout des rails, vers ce que vise le centre de l'écran
    const origin = this.camera.getWorldPosition(new THREE.Vector3());
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    const muzzle = this.flash.getWorldPosition(new THREE.Vector3());
    const aim = origin.clone().addScaledVector(dir, 30);
    const sp = this.spikes.find((x) => x.life <= 0) || this.spikes[0];
    sp.m.position.copy(muzzle);
    sp.vel.copy(aim).sub(muzzle).normalize().multiplyScalar(GUN.speed);
    sp.m.lookAt(_v.copy(muzzle).add(sp.vel));
    sp.life = 2;
    sp.pierce = GUN.pierce;
    sp.hit.clear();
    sp.m.visible = true;
    // le premier pas se fait depuis l'œil, pour ne pas rater ce qui est collé devant le joueur
    sp.from = origin;
    this.sparks.emit(_v.copy(muzzle).addScaledVector(dir, 1.5), 8, 0xffa040, 3, 0.25, { dir });
  }

  // Les pieux avancent ; on teste ce qu'ils touchent sur le chemin parcouru pendant cette image
  updateSpikes(dt) {
    for (const sp of this.spikes) {
      if (sp.life <= 0) continue;
      sp.life -= dt;
      const from = sp.from || sp.m.position.clone();
      sp.from = null;
      const step = sp.vel.length() * dt;
      const dir = sp.vel.clone().normalize();
      const to = sp.m.position.clone().addScaledVector(sp.vel, dt);
      const len = from.distanceTo(to);
      const ray = new THREE.Ray(from, to.clone().sub(from).normalize());
      // obstacle
      let dist = len;
      for (const c of this.colliders) {
        if (c.isEmpty() || c.containsPoint(from)) continue;
        const p = ray.intersectBox(c, _v);
        if (p) dist = Math.min(dist, p.distanceTo(from));
      }
      for (let t = 0; t < dist; t += 0.4) {
        _v.copy(from).addScaledVector(ray.direction, t);
        if (_v.y < getGroundHeight(_v.x, _v.z)) {
          dist = t;
          break;
        }
      }
      // ennemis (le pieu peut en traverser plusieurs)
      const hits = [];
      for (const e of this.enemies) {
        if (!e.alive || e.dying || sp.hit.has(e)) continue;
        const p = e.group.position;
        let best = null;
        // le gros œil (sur le devant) compte comme un tir à la tête
        const R = e.R;
        for (const [ox, y, oz, r, head] of [
          [Math.sin(e.heading) * R * 0.85, R * 1.15, Math.cos(e.heading) * R * 0.85, R * 0.38, true],
          [0, R, 0, R, false],
        ]) {
          const hit = ray.intersectSphere(new THREE.Sphere(_v2.set(p.x + ox, p.y + y, p.z + oz), r), _v);
          if (hit) {
            const d = hit.distanceTo(from);
            if (d < dist && (!best || d < best.d)) best = { e, d, head, at: hit.clone() };
          }
        }
        if (best) hits.push(best);
      }
      hits.sort((a, b) => a.d - b.d);
      for (const h of hits) {
        if (sp.pierce < 0) break;
        sp.hit.add(h.e);
        this.damageEnemy(h.e, h.head ? GUN.headshot : GUN.damage, dir, h.at);
        sp.pierce--;
      }
      if (sp.pierce < 0) {
        sp.life = 0;
        sp.m.visible = false;
        continue;
      }
      if (dist < len) {
        // le pieu se plante
        const end = from.clone().addScaledVector(ray.direction, dist);
        this.sparks.emit(end, 16, 0xffa040, 5, 0.45, { up: 2 });
        this.splash.emit(end, 6, 0xff6a10, 2, 0.6, { up: 1 });
        this.plantNail(end, dir);
        this.play(this.snd.thunk, 0.8, end);
        sp.life = 0;
        sp.m.visible = false;
        continue;
      }
      sp.m.position.copy(to);
      sp.vel.y -= 2 * dt; // il retombe à peine
      sp.m.lookAt(_v.copy(to).add(sp.vel));
      if (Math.random() < 0.7 && to.distanceTo(this.camera.position) > 3) this.splash.emit(to, 1, 0xff7a20, 0.6, 0.35);
      if (step === 0) sp.life = 0;
    }
  }

  plantNail(at, dir) {
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), dir, new THREE.Vector3(0, 1, 0)).setPosition(at);
    const i = this.nextNail++ % 80;
    this.nails.setMatrixAt(i, m);
    this.nails.count = Math.min(80, this.nextNail);
    this.nails.instanceMatrix.needsUpdate = true;
  }

  damageEnemy(e, dmg, dir, at, fromNet = false) {
    if (this.net?.isGuest && !fromNet) {
      // chez l'invité : on prévient l'hôte (c'est lui qui compte les points de vie)
      this.net.send({ t: 'hit', i: this.enemies.indexOf(e), dmg, dir: [dir.x, dir.y, dir.z] });
      e.flash = 0.08;
      this.play(this.snd.hit, 0.5);
      this.splash.emit(at, 10, PURPLE, 3, 0.4, { dir });
      return;
    }
    e.hp -= dmg;
    e.flash = 0.08;
    this.play(this.snd.hit, 0.5);
    this.splash.emit(at, 10, PURPLE, 3, 0.4, { dir });
    if (e.hp <= 0) this.kill(e, dir);
    else e.vel.addScaledVector(dir, 2.5); // petit recul
  }

  // Mort spectaculaire : gros recul, il s'envole en tournoyant… puis explose en violet
  kill(e, dir) {
    e.dying = 0.45;
    e.vel.copy(dir).setY(0).normalize().multiplyScalar(14).setY(6);
    e.spin = new THREE.Vector3((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 18);
    this.shake = Math.max(this.shake, 0.18);
    this.hud.kills = (this.hud.kills || 0) + 1;
  }

  explode(e) {
    const p = e.group.position.clone().setY(e.group.position.y + e.R);
    if (this.net?.isHost && this.net.online) this.net.send({ t: 'boom', i: this.enemies.indexOf(e), x: e.group.position.x, y: e.group.position.y, z: e.group.position.z });
    this.splash.emit(p, 260, PURPLE, 9, 1.4, { up: 3, drag: 1.2 });
    this.splash.emit(p, 90, 0xff6bff, 4, 0.9, { up: 5 });
    this.sparks.emit(p, 70, 0xffffff, 11, 0.6);
    this.sparks.emit(p, 40, 0xffb0ff, 5, 1.0, { up: 6 });
    const ring = this.rings.find((r) => r.life <= 0) || this.rings[0];
    ring.m.position.set(p.x, getGroundHeight(p.x, p.z) + 0.3, p.z);
    ring.life = 0.75;
    ring.m.visible = true;
    const splat = this.splats.find((s) => s.life <= 0) || this.splats.reduce((a, b) => (a.life < b.life ? a : b));
    splat.m.position.set(p.x, getGroundHeight(p.x, p.z) + 0.04, p.z);
    splat.m.scale.setScalar(1.2 + Math.random() * 1.2);
    splat.life = 12;
    splat.m.visible = true;
    const l = this.boomLights[this.boomLightNext++ % this.boomLights.length];
    l.position.copy(p);
    l.intensity = 220;
    // gros "BOUM" : le son synthétisé + un impact grave + un jet de vapeur
    this.play(this.snd.death, 1, p);
    this.play(this.sounds.impact, 1, p, 0.6 + Math.random() * 0.1);
    this.play(this.sounds.steam, 0.6, p, 0.8);
    this.shake = Math.max(this.shake, 0.45 / Math.max(1, p.distanceTo(this.camera.position) / 10));
    e.alive = false;
    e.group.visible = false;
  }

  // ------------------------------------------------------------------ Ennemis
  spawnEnemy() {
    const e = this.enemies.find((x) => !x.alive);
    if (!e) return;
    const gate = this.gates[Math.floor(Math.random() * this.gates.length)];
    const side = new THREE.Vector3(gate.dir.z, 0, -gate.dir.x);
    const p = gate.out.clone().addScaledVector(gate.dir, 18 + Math.random() * 14).addScaledVector(side, (Math.random() - 0.5) * 30);
    e.group.position.set(p.x, getGroundHeight(p.x, p.z), p.z);
    e.group.rotation.set(0, 0, 0);
    // taille au hasard : petites boules rapides, grosses boules lentes mais solides
    const k = Math.random();
    e.setSize(k < 0.45 ? 0.45 + Math.random() * 0.25 : k < 0.85 ? 0.75 + Math.random() * 0.25 : 1.1 + Math.random() * 0.3);
    e.size = 1;
    e.group.visible = true;
    e.alive = true;
    e.dying = 0;
    e.hp = Math.max(2, Math.round(ENEMY.hp * (e.R / 0.8) ** 1.5));
    e.vel.set(0, 0, 0);
    e.vy = 0;
    e.waypoints = [gate.out.clone()];
    e.stuck = 0;
    e.frustration = 0;
    e.phase = Math.random() * 10;
    e.speed = ENEMY.speed * (1.45 - e.R * 0.55) * (0.9 + Math.random() * 0.2);
  }

  // l'ennemi touche-t-il un obstacle à cette position ?
  blocked(p, feetY, inside, r = 0.4) {
    if (!inside) return null;
    for (const c of this.colliders) {
      if (c.isEmpty()) continue;
      if (c.max.y <= feetY + 0.4 || c.min.y > feetY + r * 2.2) continue;
      if (p.x + r > c.min.x && p.x - r < c.max.x && p.z + r > c.min.z && p.z - r < c.max.z) return c;
    }
    return null;
  }

  updateEnemy(e, dt, target, field = this.flow, local = true) {
    const g = e.group;
    if (e.dying) {
      // vol plané avant l'explosion
      e.vel.y -= 20 * dt;
      g.position.addScaledVector(e.vel, dt);
      g.rotation.x += e.spin.x * dt;
      g.rotation.y += e.spin.y * dt;
      g.rotation.z += e.spin.z * dt;
      if (Math.random() < 0.6) this.splash.emit(_v.copy(g.position).setY(g.position.y + e.R), 3, PURPLE, 1, 0.5);
      e.dying -= dt;
      if (e.dying <= 0) this.explode(e);
      return;
    }
    const p = g.position;
    // vers la porte, puis le "champ de chemins" de l'arène les guide autour des obstacles jusqu'au joueur
    const goal = e.waypoints.length ? e.waypoints[0] : field.next(p, target, _goal);
    if (e.waypoints.length && Math.hypot(goal.x - p.x, goal.z - p.z) < 2.5) e.waypoints.shift();
    const dx = goal.x - p.x;
    const dz = goal.z - p.z;
    const d = Math.hypot(dx, dz) || 1;
    const dT = e.waypoints.length ? 99 : Math.hypot(target.x - p.x, target.z - p.z); // distance au joueur
    const inside = Math.max(Math.abs(p.x), Math.abs(p.z)) < SITE_HALF + 1.5;
    const step = e.speed * dt;
    const feet = p.y;
    let moved = false;
    // on essaie tout droit, sinon on glisse le long de l'obstacle
    const tryMove = (mx, mz) => {
      _v.set(p.x + mx, 0, p.z + mz);
      if (!this.blocked(_v, feet, inside || Math.max(Math.abs(_v.x), Math.abs(_v.z)) < SITE_HALF + 1.5, e.R * 0.8)) {
        p.x = _v.x;
        p.z = _v.z;
        return true;
      }
      return false;
    };
    if (dT > e.R + 0.5) {
      const x0 = p.x;
      const z0 = p.z;
      tryMove((dx / d) * step, (dz / d) * step) || tryMove((dx / d) * step, 0) || tryMove(0, (dz / d) * step);
      moved = Math.hypot(p.x - x0, p.z - z0) > step * 0.4; // glisser de 1 mm ne compte pas
    }
    // recul encaissé
    if (e.vel.lengthSq() > 0.01) {
      tryMove(e.vel.x * dt, 0);
      tryMove(0, e.vel.z * dt);
      e.vel.multiplyScalar(1 - Math.min(1, dt * 6));
    }
    // bloqué trop longtemps ? il saute par-dessus (si ce n'est pas trop haut)
    let floor = getGroundHeight(p.x, p.z);
    for (const c of this.colliders) {
      if (c.isEmpty()) continue;
      if (p.x > c.min.x && p.x < c.max.x && p.z > c.min.z && p.z < c.max.z && c.max.y <= feet + 0.3 && c.max.y > floor) floor = c.max.y;
    }
    if (!moved && dT > e.R + 0.5) {
      e.stuck += dt;
      e.frustration = (e.frustration || 0) + dt;
      if (e.stuck > 1.2) {
        // au bout de 6 s bloqué (joueur enfermé derrière un mur), il finit par grimper même 2 blocs
        const climb = e.frustration > 6 ? 2.6 : ENEMY.climb;
        const c = this.blocked(_v.set(p.x + (dx / d) * 0.6, 0, p.z + (dz / d) * 0.6), feet, true, e.R * 0.8);
        if (c && c.max.y - feet <= climb) {
          p.y = c.max.y + 0.05;
          p.x += (dx / d) * 0.6;
          p.z += (dz / d) * 0.6;
          e.vy = 3;
        }
        e.stuck = 0;
      }
    } else {
      e.stuck = 0;
      e.frustration = Math.max(0, (e.frustration || 0) - dt * 0.5);
    }
    e.vy = (e.vy || 0) - 20 * dt;
    p.y += e.vy * dt;
    if (p.y <= floor) {
      p.y = floor;
      e.vy = 0;
    }

    // la boule roule : elle tourne sur elle-même selon la distance parcourue
    const mx = p.x - (e.lastX ?? p.x);
    const mz = p.z - (e.lastZ ?? p.z);
    e.lastX = p.x;
    e.lastZ = p.z;
    const dist = Math.hypot(mx, mz);
    if (dist > 1e-4) {
      _v.set(mz, 0, -mx).normalize();
      _q.setFromAxisAngle(_v, dist / e.R);
      e.ball.quaternion.premultiply(_q);
    }
    // les yeux regardent où elle va (en douceur) et clignent de temps en temps
    const want = Math.atan2(dx, dz);
    let dh = want - e.heading;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    e.heading += dh * Math.min(1, dt * 6);
    e.face.rotation.y = e.heading;
    e.phase += dt * e.speed * 3;
    e.face.position.y = e.R * (1 + Math.abs(Math.sin(e.phase)) * 0.06); // petit rebond
    for (const eye of e.eyes) {
      eye.userData.blink -= dt;
      const closing = eye.userData.blink < 0.12;
      eye.scale.y = closing ? 0.15 : 1;
      if (eye.userData.blink < 0) eye.userData.blink = 2 + Math.random() * 5;
    }
    // flash quand elle est touchée
    if (e.flash > 0) {
      e.flash -= dt;
      g.scale.setScalar(1.08);
    } else g.scale.setScalar(1);

    // attaque au contact
    if (local && dT < e.R + 0.7 && Math.abs(target.y - p.y) < 1.5 + e.R && !this.isDriving()) this.hurtPlayer(ENEMY.damage * (0.6 + e.R * 0.5) * dt);
  }

  hurtPlayer(amount) {
    this.hp -= amount;
    this.hurt = Math.min(1, this.hurt + amount / 15);
    if (this.hp <= 0) {
      this.hp = 100;
      this.player.position.set(0, getGroundHeight(0, 26), 26);
      this.player.velocity.set(0, 0, 0);
      this.toast('Tu t’es fait attraper ! Retour à l’entrée.');
      for (const e of this.enemies) if (e.alive && !e.dying && e.group.position.distanceTo(this.player.position) < 8) e.vel.set(0, 0, -10);
    }
  }

  // ------------------------------------------------------------------ Bouton de vague (au centre)
  // ------------------------------------------------------------------ Tourelles automatiques
  // Deux tourelles qui tirent toutes seules sur les boules. La grue peut les attraper
  // (comme une palette) et les poser en haut des blocs : de là-haut, elles voient plus loin.
  buildTurrets() {
    this.turrets = [];
    const metal = new THREE.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.45, metalness: 0.75 });
    const yellow = new THREE.MeshStandardMaterial({ color: 0xf2b400, roughness: 0.55, metalness: 0.3 });
    const eyeMat = glowMaterial(0xff3020, 4);
    const tracerMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc060).multiplyScalar(3), transparent: true, opacity: 0.9 });
    for (const [x, z] of [
      [5, 8],
      [-5, 8],
    ]) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 0.5, 8), metal);
      base.position.y = 0.25;
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.25, 8), yellow);
      ring.position.y = 0.62;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.6, 8), metal);
      post.position.y = 1.0;
      const head = new THREE.Group();
      head.position.y = 1.4;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.9), yellow);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), eyeMat);
      eye.position.set(0, 0.1, 0.46);
      const barrels = [];
      for (const s of [-0.18, 0.18]) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.1, 8).rotateX(Math.PI / 2), metal);
        b.position.set(s, -0.05, 0.85);
        head.add(b);
        barrels.push(b);
      }
      head.add(box, eye);
      g.add(base, ring, post, head);
      g.traverse((m) => m.isMesh && (m.castShadow = m.receiveShadow = true));
      g.position.set(x, getGroundHeight(x, z), z);
      this.scene.add(g);
      g.updateMatrixWorld(true);
      const collider = new THREE.Box3().setFromObject(g);
      g.userData.collider = collider;
      this.colliders.push(collider);
      this.world?.liftables?.push(g);
      const tracer = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 5).translate(0, 0.5, 0).rotateX(Math.PI / 2), tracerMat);
      tracer.visible = false;
      this.scene.add(tracer);
      this.turrets.push({ group: g, head, barrels, tracer, cooldown: 0, side: 0, flash: 0 });
    }
  }

  updateTurrets(dt) {
    for (const t of this.turrets) {
      t.cooldown -= dt;
      t.flash -= dt;
      t.tracer.visible = t.flash > 0;
      for (const b of t.barrels) b.position.z += (0.85 - b.position.z) * Math.min(1, dt * 10);
      if (t.group.userData.carried) continue; // accrochée à la grue : elle ne tire pas
      const from = t.head.getWorldPosition(_v2);
      // la boule la plus proche à portée (plus haut = plus loin)
      const range = 22 + from.y * 2;
      let best = null;
      let bestD = range;
      for (const e of this.enemies) {
        if (!e.alive || e.dying) continue;
        const d = Math.hypot(e.group.position.x - from.x, e.group.position.z - from.z);
        if (d < bestD) {
          bestD = d;
          best = e;
        }
      }
      if (!best) {
        t.head.rotation.y += dt * 0.4; // elle surveille en tournant doucement
        continue;
      }
      const target = _v.copy(best.group.position).setY(best.group.position.y + best.R);
      const want = Math.atan2(target.x - from.x, target.z - from.z) - t.group.rotation.y;
      let dh = want - t.head.rotation.y;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      t.head.rotation.y += dh * Math.min(1, dt * 8);
      if (Math.abs(dh) > 0.15 || t.cooldown > 0) continue;
      // feu !
      t.cooldown = 0.45;
      t.side = 1 - t.side;
      const barrel = t.barrels[t.side];
      barrel.position.z = 0.65; // recul du canon
      const muzzle = barrel.getWorldPosition(new THREE.Vector3());
      const dir = target.clone().sub(muzzle).normalize();
      t.tracer.position.copy(muzzle);
      t.tracer.scale.set(1, 1, muzzle.distanceTo(target));
      t.tracer.lookAt(target);
      t.flash = 0.05;
      this.sparks.emit(muzzle, 5, 0xffc060, 3, 0.2, { dir });
      this.play(this.snd.shot, 0.35, muzzle, 1.6 + Math.random() * 0.2);
      if (!this.net?.isGuest) this.damageEnemy(best, 1, dir, target.clone().addScaledVector(dir, -best.R));
    }
  }

  buildButton() {
    const g = new THREE.Group();
    g.position.set(0, getGroundHeight(0, 3), 3);
    const metal = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.5, metalness: 0.7 });
    const stripes = document.createElement('canvas');
    stripes.width = 64;
    stripes.height = 16;
    const sg = stripes.getContext('2d');
    sg.fillStyle = '#f2c200';
    sg.fillRect(0, 0, 64, 16);
    sg.fillStyle = '#111';
    for (let x = -16; x < 64; x += 16) {
      sg.beginPath();
      sg.moveTo(x, 16);
      sg.lineTo(x + 8, 0);
      sg.lineTo(x + 16, 0);
      sg.lineTo(x + 8, 16);
      sg.fill();
    }
    const stripeTex = new THREE.CanvasTexture(stripes);
    stripeTex.wrapS = THREE.RepeatWrapping;
    stripeTex.repeat.set(4, 1);
    stripeTex.colorSpace = THREE.SRGBColorSpace;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.85, 0.25, 20), new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.7 }));
    base.position.y = 0.12;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.9, 12), metal);
    post.position.y = 0.7;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 20), metal);
    head.position.y = 1.18;
    this.buttonMat = glowMaterial(0xff2a1a, 2);
    this.buttonCap = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), this.buttonMat);
    this.buttonCap.position.y = 1.22;
    for (const m of [base, post, head]) m.castShadow = m.receiveShadow = true;
    g.add(base, post, head, this.buttonCap);
    this.scene.add(g);
    this.button = g;
    this.colliders.push(new THREE.Box3(new THREE.Vector3(-0.5, g.position.y - 1, 2.5), new THREE.Vector3(0.5, g.position.y + 1.3, 3.5)));
  }

  nearButton(p) {
    return this.phase === 'prep' && Math.hypot(p.x - this.button.position.x, p.z - this.button.position.z) < 2;
  }

  startWave() {
    if (this.phase !== 'prep') return;
    if (this.net?.isGuest) {
      this.net.send({ t: 'start' });
      this.buttonPress = 0.25;
      return;
    }
    this.wave++;
    this.phase = 'wave';
    this.toSpawn = 6 + (this.wave - 1) * 4;
    this.spawnTimer = 2;
    this.buttonPress = 0.25;
    if (this.sounds.button) this.play(this.sounds.button, 1);
    this.toast(`Vague ${this.wave} : ils arrivent de la forêt !`);
  }

  updateButton(dt, t) {
    const ready = this.phase === 'prep';
    this.buttonMat.color.setHex(0xff2a1a).multiplyScalar(ready ? 1.2 + Math.sin(t * 4) * 0.8 : 0.15);
    this.buttonPress = Math.max(0, (this.buttonPress || 0) - dt);
    this.buttonCap.position.y = 1.22 - (this.buttonPress > 0 ? 0.08 : 0);
  }

  // ------------------------------------------------------------------ Partie à 2 (chez l'invité)
  // Un ennemi reçu de l'hôte : il glisse vers sa dernière position connue, roule et regarde où il va
  updateProxy(e, dt, target) {
    const g = e.group;
    const p = g.position;
    const n = e.netPos;
    if (!n) return;
    if (e.dying) {
      p.lerp(n, Math.min(1, dt * 12));
      g.rotation.x += dt * 9;
      g.rotation.z += dt * 6;
      return;
    }
    const dx = n.x - p.x;
    const dz = n.z - p.z;
    p.lerp(n, Math.min(1, dt * 10));
    const mx = p.x - (e.lastX ?? p.x);
    const mz = p.z - (e.lastZ ?? p.z);
    e.lastX = p.x;
    e.lastZ = p.z;
    const dist = Math.hypot(mx, mz);
    if (dist > 1e-4) {
      _v.set(mz, 0, -mx).normalize();
      _q.setFromAxisAngle(_v, dist / e.R);
      e.ball.quaternion.premultiply(_q);
      if (Math.hypot(dx, dz) > 0.05) {
        let dh = Math.atan2(dx, dz) - e.heading;
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        e.heading += dh * Math.min(1, dt * 6);
      }
    }
    e.face.rotation.y = e.heading;
    for (const eye of e.eyes) {
      eye.userData.blink -= dt;
      eye.scale.y = eye.userData.blink < 0.12 ? 0.15 : 1;
      if (eye.userData.blink < 0) eye.userData.blink = 2 + Math.random() * 5;
    }
    if (e.flash > 0) {
      e.flash -= dt;
      g.scale.setScalar(1.08);
    } else g.scale.setScalar(1);
    // c'est chez soi qu'on compte ses propres blessures
    const dT = Math.hypot(target.x - p.x, target.z - p.z);
    if (dT < e.R + 0.7 && Math.abs(target.y - p.y) < 1.5 + e.R && !this.isDriving()) this.hurtPlayer(ENEMY.damage * (0.6 + e.R * 0.5) * dt);
  }

  // Liste des ennemis envoyée par l'hôte
  applyEnemies(list) {
    const seen = new Set();
    for (const [i, x, y, z, r100, dying] of list) {
      const e = this.enemies[i];
      if (!e) continue;
      seen.add(e);
      if (!e.alive) {
        e.alive = true;
        e.group.visible = true;
        e.group.rotation.set(0, 0, 0);
        e.group.position.set(x, y, z);
        e.lastX = e.lastZ = undefined;
        e.dying = 0;
      }
      if (Math.abs(e.R - r100 / 100) > 0.01) e.setSize(r100 / 100);
      (e.netPos || (e.netPos = new THREE.Vector3())).set(x, y, z);
      if (dying && !e.dying) e.dying = 1;
    }
    for (const e of this.enemies) {
      if (e.alive && !seen.has(e)) {
        e.alive = false;
        e.group.visible = false;
      }
    }
  }

  guestBanner() {
    const n = this.netRemaining || 0;
    if (this.phase === 'prep') this.hud.banner(`PRÉPARATION — vague ${this.wave + 1}`, 'Construis tes murs, puis appuie sur le gros bouton rouge au centre pour lancer la vague');
    else this.hud.banner(`VAGUE ${this.wave}`, `${n} ennemi${n > 1 ? 's' : ''} restant${n > 1 ? 's' : ''}`);
  }

  // ------------------------------------------------------------------ Vagues
  updateWaves(dt) {
    const alive = this.enemies.filter((e) => e.alive).length;
    if (this.phase === 'wave') {
      this.spawnTimer -= dt;
      if (this.toSpawn > 0 && this.spawnTimer <= 0) {
        this.spawnEnemy();
        this.toSpawn--;
        this.spawnTimer = Math.max(0.4, 1.6 - this.wave * 0.15);
      }
      if (this.toSpawn === 0 && alive === 0) {
        this.phase = 'prep';
        const msg = this.crane ? this.crane.raise() : '';
        this.toast(`Vague ${this.wave} repoussée ! ${msg}`);
      }
    }
    // texte en haut de l'écran
    if (this.phase === 'prep') {
      this.hud.banner(`PRÉPARATION — vague ${this.wave + 1}`, 'Construis tes murs, puis appuie sur le gros bouton rouge au centre pour lancer la vague');
    } else {
      this.hud.banner(`VAGUE ${this.wave}`, `${alive + this.toSpawn} ennemi${alive + this.toSpawn > 1 ? 's' : ''} restant${alive + this.toSpawn > 1 ? 's' : ''}`);
    }
  }

  // ------------------------------------------------------------------ Chaque image
  update(dt) {
    const driving = this.isDriving();
    this.gun.visible = !driving && this.equipped;

    // fusil
    this.cooldown -= dt;
    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 0) this.ammo = GUN.magazine;
    }
    if (this.firing && this.equipped && !driving && this.player.locked && this.cooldown <= 0 && this.reloading <= 0) {
      if (this.ammo > 0) this.shoot();
      else this.startReload();
    }
    this.recoil = Math.max(0, this.recoil - dt * 12);
    const reloadDip = this.reloading > 0 ? Math.sin((this.reloading / GUN.reloadTime) * Math.PI) * 0.25 : 0;
    this.gun.position.copy(this.gunBase).add(_v.set(0, -reloadDip, this.recoil * 0.06));
    this.gun.rotation.x = this.recoil * 0.12 + reloadDip * 1.5;
    if (this.flashLight.intensity > 0) {
      this.flashLight.intensity = Math.max(0, this.flashLight.intensity - dt * 600);
      if (this.flashLight.intensity < 10) this.flash.visible = false;
    }
    // le canon remonte un peu à chaque tir
    if (this.recoil > 0.9 && !driving) {
      const eu = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
      eu.x = Math.min(1.5, eu.x + 0.006);
      eu.y += (Math.random() - 0.5) * 0.004;
      this.camera.quaternion.setFromEuler(eu);
    }

    // ennemis
    const target = this.player.position;
    const guest = this.net?.isGuest;
    if (guest) {
      // partie à 2, chez l'invité : les ennemis sont calculés chez l'hôte, on ne fait que les afficher
      for (const e of this.enemies) if (e.alive) this.updateProxy(e, dt, target);
    } else {
      const other = this.remoteTargets[0];
      if (this.enemies.some((e) => e.alive)) {
        this.flow.update(dt, target);
        if (other) this.flow2.update(dt, other);
      }
      for (const e of this.enemies) {
        if (!e.alive) continue;
        // chaque ennemi poursuit le joueur le plus proche
        const p = e.group.position;
        const useOther = other && Math.hypot(other.x - p.x, other.z - p.z) < Math.hypot(target.x - p.x, target.z - p.z);
        this.updateEnemy(e, dt, useOther ? other : target, useOther ? this.flow2 : this.flow, !useOther);
      }
    }
    // ils se poussent un peu entre eux pour ne pas se fondre en un seul
    const live = this.enemies.filter((e) => e.alive && !e.dying);
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i].group.position;
        const b = live[j].group.position;
        const ddx = b.x - a.x;
        const ddz = b.z - a.z;
        const dd = Math.hypot(ddx, ddz);
        if (dd < 0.9 && dd > 0.001) {
          const push = (0.9 - dd) * 0.5;
          a.x -= (ddx / dd) * push;
          a.z -= (ddz / dd) * push;
          b.x += (ddx / dd) * push;
          b.z += (ddz / dd) * push;
        }
      }
    }
    if (guest) this.guestBanner();
    else this.updateWaves(dt);
    this.time = (this.time || 0) + dt;
    this.updateButton(dt, this.time);

    // effets
    this.sparks.update(dt);
    this.splash.update(dt);
    this.updateSpikes(dt);
    this.updateTurrets(dt);
    // les bobines chauffent à chaque tir puis refroidissent
    this.heat = Math.max(0, this.heat - dt * 1.2);
    this.coilMat.color.setHex(0xff6a10).multiplyScalar(1.2 + this.heat * 5);
    this.loadedSpike.visible = this.cooldown < 0.1 && this.ammo > 0 && this.reloading <= 0;
    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      const k = 1 - r.life / 0.6;
      r.m.scale.setScalar(0.5 + k * 7);
      r.m.material.opacity = 1 - k;
      if (r.life <= 0) r.m.visible = false;
    }
    for (const s of this.splats) {
      if (s.life <= 0) continue;
      s.life -= dt;
      s.m.material.opacity = Math.min(0.85, s.life / 4);
      if (s.life <= 0) s.m.visible = false;
    }
    for (const l of this.boomLights) l.intensity = Math.max(0, l.intensity - dt * 220);

    this.hurt = Math.max(0, this.hurt - dt * 1.5);
    if (this.hp < 100) this.hp = Math.min(100, this.hp + dt * 3); // on récupère doucement
    this.hud.update(this);
  }

  // décalage de caméra pour les tremblements (appelé après le placement de la caméra)
  applyShake(dt) {
    if (this.shake <= 0) return;
    this.camera.position.x += (Math.random() - 0.5) * this.shake;
    this.camera.position.y += (Math.random() - 0.5) * this.shake;
    this.shake = Math.max(0, this.shake - dt * 1.2);
  }
}
