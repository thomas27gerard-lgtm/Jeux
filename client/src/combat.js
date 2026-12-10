import * as THREE from 'three';
import { getGroundHeight, SITE_HALF } from './world.js';
import { glowMaterial } from './effects.js';

// ============================================================================
// Combat : la clouteuse, les ennemis, les vagues et les effets (splash violet !)
// ============================================================================

// La clouteuse : elle tire de gros clous qui brillent et restent plantés
const GUN = {
  fireRate: 7, // clous par seconde
  damage: 1,
  headshot: 3, // dégâts d'un clou dans la tête
  magazine: 40, // une bande de 40 clous
  reloadTime: 1.6,
  range: 120,
};

const ENEMY = {
  hp: 4,
  speed: 3.2, // m/s
  damage: 18, // points de vie par seconde au contact
  climb: 1.35, // hauteur qu'ils peuvent escalader quand ils sont bloqués (1 bloc oui, 2 blocs non !)
};

const PURPLE = 0xb04dff;
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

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
    // "pchak" pneumatique : souffle d'air + claquement métallique
    shot: synthBuffer(ctx, 0.22, (t, n) => (n * Math.exp(-t * 40) * 0.8 + Math.sin(t * 2 * Math.PI * 1900) * Math.exp(-t * 90) * 0.5 + Math.sin(t * 2 * Math.PI * 140) * Math.exp(-t * 30) * 0.6) * 0.9),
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
// Créatures sombres, longues et maigres, avec des yeux et des veines violettes qui brillent.
function makeEnemyParts() {
  const skin = new THREE.MeshStandardMaterial({ color: 0x15121c, roughness: 0.55, metalness: 0.2, flatShading: true });
  const vein = glowMaterial(PURPLE, 3);
  const eye = glowMaterial(0xd78bff, 9);
  return {
    skin,
    vein,
    eye,
    torso: new THREE.IcosahedronGeometry(0.42, 1).scale(1, 1.5, 0.75),
    head: new THREE.IcosahedronGeometry(0.28, 1).scale(1, 0.85, 1.25),
    limb: new THREE.CylinderGeometry(0.07, 0.04, 1, 6).translate(0, -0.5, 0),
    eyeGeo: new THREE.SphereGeometry(0.055, 8, 6),
    veinGeo: new THREE.BoxGeometry(0.05, 0.7, 0.02),
  };
}

class Enemy {
  constructor(parts) {
    const g = new THREE.Group();
    const mesh = (geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      return m;
    };
    this.torso = mesh(parts.torso, parts.skin, 0, 1.35, 0);
    this.torso.add(mesh(parts.veinGeo, parts.vein, 0, 0, 0.31));
    this.head = mesh(parts.head, parts.skin, 0, 2.1, 0.05);
    this.head.add(mesh(parts.eyeGeo, parts.eye, 0.11, 0.03, 0.3), mesh(parts.eyeGeo, parts.eye, -0.11, 0.03, 0.3));
    this.legs = [mesh(parts.limb, parts.skin, 0.18, 0.95, 0), mesh(parts.limb, parts.skin, -0.18, 0.95, 0)];
    this.legs.forEach((l) => (l.scale.y = 0.95));
    this.arms = [mesh(parts.limb, parts.skin, 0.45, 1.85, 0), mesh(parts.limb, parts.skin, -0.45, 1.85, 0)];
    this.arms.forEach((a) => (a.scale.y = 1.15));
    g.add(this.torso, this.head, ...this.legs, ...this.arms);
    this.group = g;
    this.alive = false;
    this.vel = new THREE.Vector3();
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
  constructor({ scene, camera, player, colliders, listener, hud, toast, crane, isDriving }) {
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

    this.flow = new FlowField(colliders);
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
    this.timer = 120; // 2 minutes de préparation avant la 1re vague
    this.toSpawn = 0;
    this.spawnTimer = 0;
    this.gates = [
      { out: new THREE.Vector3(0, 0, SITE_HALF + 4), in: new THREE.Vector3(0, 0, SITE_HALF - 4), dir: new THREE.Vector3(0, 0, 1) },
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
      if (e.code === 'KeyR' && !this.isDriving() && this.ammo < GUN.magazine && !this.reloading) this.startReload();
      if (e.code === 'Enter' && this.phase === 'prep') this.timer = 0;
    });
  }

  // ------------------------------------------------------------------ Le fusil (attaché à la caméra)
  buildGun() {
    const gun = new THREE.Group();
    const body = new THREE.MeshStandardMaterial({ color: 0xe0a21a, roughness: 0.5, metalness: 0.2 }); // jaune chantier
    const metal = new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.4, metalness: 0.8 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
    const neon = glowMaterial(0x29ffd8, 1.6);
    const add = (geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      gun.add(m);
      return m;
    };
    add(new THREE.BoxGeometry(0.08, 0.16, 0.36), body, 0, 0.02, -0.02); // corps
    add(new THREE.CylinderGeometry(0.045, 0.045, 0.09, 14).rotateZ(Math.PI / 2), body, 0, 0.08, 0.1); // cylindre à air
    add(new THREE.BoxGeometry(0.05, 0.2, 0.06).rotateX(-0.35), rubber, 0, -0.12, 0.1); // poignée
    add(new THREE.BoxGeometry(0.04, 0.05, 0.16), metal, 0, -0.05, -0.26); // nez
    add(new THREE.BoxGeometry(0.06, 0.03, 0.05), metal, 0, -0.06, -0.36); // palpeur de sécurité
    // le chargeur incliné avec la bande de clous
    const mag = add(new THREE.BoxGeometry(0.035, 0.05, 0.34).rotateX(0.5), metal, 0, -0.14, -0.16);
    mag.rotation.x = 0;
    add(new THREE.BoxGeometry(0.03, 0.04, 0.3).rotateX(0.5), neon, 0, -0.11, -0.16); // clous qui brillent
    add(new THREE.BoxGeometry(0.085, 0.012, 0.2), neon, 0, 0.1, -0.05); // bande néon
    add(new THREE.TorusGeometry(0.03, 0.008, 6, 12), metal, 0, -0.04, 0.18); // raccord d'air
    gun.position.set(0.24, -0.21, -0.5);
    gun.rotation.y = 0.06;
    gun.scale.setScalar(0.6);
    this.camera.add(gun);
    this.gun = gun;
    this.gunBase = gun.position.clone();

    // Flamme du canon + lumière (créée dès le début : ajouter des lumières en jeu ferait ramer)
    this.flash = add(new THREE.SphereGeometry(0.04, 8, 6), glowMaterial(0x9ffcff, 10), 0, -0.05, -0.42);
    this.flash.visible = false;
    this.flashLight = new THREE.PointLight(0x7ffcff, 0, 8, 2);
    this.flashLight.position.set(0, -0.05, -0.45);
    gun.add(this.flashLight);
  }

  buildFx() {
    // Balles traçantes (pool)
    this.tracers = [];
    const geo = new THREE.BoxGeometry(0.02, 0.02, 1).translate(0, 0, 0.5);
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(geo, glowMaterial(0x6ffcff, 4));
      m.visible = false;
      this.scene.add(m);
      this.tracers.push({ m, life: 0 });
    }
    // les clous plantés (dans les murs, les blocs, le sol) : ils restent et brillent un moment
    const nailGeo = new THREE.CylinderGeometry(0.012, 0.004, 0.16, 5).rotateX(Math.PI / 2).translate(0, 0, -0.06);
        const headGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.01, 8).rotateX(Math.PI / 2).translate(0, 0, 0.02);
    this.nails = new THREE.InstancedMesh(nailGeo, glowMaterial(0x6ffcff, 2.5), 150);
    this.nailHeads = new THREE.InstancedMesh(headGeo, glowMaterial(0x6ffcff, 3), 150);
    for (const im of [this.nails, this.nailHeads]) {
      im.count = 0;
      im.frustumCulled = false;
      this.scene.add(im);
    }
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
      const m = new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(PURPLE).multiplyScalar(2), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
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

  play(buffer, volume = 1, at = null) {
    if (at) {
      const holder = new THREE.Object3D();
      holder.position.copy(at);
      this.scene.add(holder);
      const a = new THREE.PositionalAudio(this.listener);
      a.setBuffer(buffer);
      a.setRefDistance(6);
      a.setVolume(volume);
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
      a.setPlaybackRate(0.9 + Math.random() * 0.2);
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
    this.shake = Math.max(this.shake, 0.08);
    this.play(this.snd.shot, 0.55);
    this.flash.visible = true;
    this.flash.rotation.z = Math.random() * 6;
    this.flashLight.intensity = 30;

    // direction avec une petite dispersion
    const origin = this.camera.getWorldPosition(new THREE.Vector3());
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    dir.x += (Math.random() - 0.5) * 0.012;
    dir.y += (Math.random() - 0.5) * 0.012;
    dir.normalize();
    const ray = new THREE.Ray(origin, dir);

    // obstacle le plus proche (blocs, conteneurs, arbres…)
    let dist = GUN.range;
    for (const c of this.colliders) {
      if (c.isEmpty()) continue;
      if (c.containsPoint(origin)) continue;
      const p = ray.intersectBox(c, _v);
      if (p) dist = Math.min(dist, p.distanceTo(origin));
    }
    // sol
    for (let t = 0.5; t < dist; t += 0.5) {
      _v.copy(origin).addScaledVector(dir, t);
      if (_v.y < getGroundHeight(_v.x, _v.z)) {
        dist = t;
        break;
      }
    }
    // ennemis : tête (petite sphère) et corps
    let hitEnemy = null;
    let headshot = false;
    for (const e of this.enemies) {
      if (!e.alive || e.dying) continue;
      const p = e.group.position;
      for (const [y, r, head] of [
        [2.1, 0.32, true],
        [1.35, 0.55, false],
        [0.6, 0.4, false],
      ]) {
        const center = _v2.set(p.x, p.y + y, p.z);
        const hit = ray.intersectSphere(new THREE.Sphere(center, r), _v);
        if (hit) {
          const d = hit.distanceTo(origin);
          if (d < dist) {
            dist = d;
            hitEnemy = e;
            headshot = head;
          }
        }
      }
    }
    const end = origin.clone().addScaledVector(dir, dist);

    // traçante : part du canon
    const muzzle = this.flash.getWorldPosition(new THREE.Vector3());
    const tr = this.tracers.find((t) => t.life <= 0) || this.tracers[0];
    tr.m.position.copy(muzzle);
    tr.m.lookAt(end);
    tr.m.scale.set(1, 1, muzzle.distanceTo(end));
    tr.m.visible = true;
    tr.life = 0.05;

    if (hitEnemy) {
      this.damageEnemy(hitEnemy, headshot ? GUN.headshot : GUN.damage, dir, end);
    } else if (dist < GUN.range) {
      this.sparks.emit(end, 8, 0x9ffcff, 4, 0.35, { up: 2 });
      this.plantNail(end, dir);
      this.play(this.snd.thunk, 0.6, end);
    }
  }

  plantNail(at, dir) {
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), dir, new THREE.Vector3(0, 1, 0)).setPosition(at);
    // la pointe s'enfonce, la tête dépasse vers le tireur
    const i = this.nextNail++ % 150;
    this.nails.setMatrixAt(i, m);
    this.nailHeads.setMatrixAt(i, m);
    this.nails.count = this.nailHeads.count = Math.min(150, this.nextNail);
    this.nails.instanceMatrix.needsUpdate = this.nailHeads.instanceMatrix.needsUpdate = true;
  }

  damageEnemy(e, dmg, dir, at) {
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
    const p = e.group.position.clone().setY(e.group.position.y + 1.3);
    this.splash.emit(p, 260, PURPLE, 9, 1.4, { up: 3, drag: 1.2 });
    this.splash.emit(p, 90, 0xff6bff, 4, 0.9, { up: 5 });
    this.sparks.emit(p, 40, 0xffffff, 8, 0.5);
    const ring = this.rings.find((r) => r.life <= 0) || this.rings[0];
    ring.m.position.set(p.x, getGroundHeight(p.x, p.z) + 0.3, p.z);
    ring.life = 0.6;
    ring.m.visible = true;
    const splat = this.splats.find((s) => s.life <= 0) || this.splats.reduce((a, b) => (a.life < b.life ? a : b));
    splat.m.position.set(p.x, getGroundHeight(p.x, p.z) + 0.04, p.z);
    splat.m.scale.setScalar(1.2 + Math.random() * 1.2);
    splat.life = 12;
    splat.m.visible = true;
    const l = this.boomLights[this.boomLightNext++ % this.boomLights.length];
    l.position.copy(p);
    l.intensity = 120;
    this.play(this.snd.death, 1, p);
    this.shake = Math.max(this.shake, 0.25 / Math.max(1, p.distanceTo(this.camera.position) / 10));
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
    e.size = 0.9 + Math.random() * 0.25;
    e.group.scale.setScalar(e.size);
    e.group.visible = true;
    e.alive = true;
    e.dying = 0;
    e.hp = ENEMY.hp;
    e.vel.set(0, 0, 0);
    e.vy = 0;
    e.waypoints = [gate.out.clone()];
    e.stuck = 0;
    e.frustration = 0;
    e.phase = Math.random() * 10;
    e.speed = ENEMY.speed * (0.85 + Math.random() * 0.35);
  }

  // l'ennemi touche-t-il un obstacle à cette position ?
  blocked(p, feetY, inside) {
    if (!inside) return null;
    const r = 0.4;
    for (const c of this.colliders) {
      if (c.isEmpty()) continue;
      if (c.max.y <= feetY + 0.4 || c.min.y > feetY + 2) continue;
      if (p.x + r > c.min.x && p.x - r < c.max.x && p.z + r > c.min.z && p.z - r < c.max.z) return c;
    }
    return null;
  }

  updateEnemy(e, dt, target) {
    const g = e.group;
    if (e.dying) {
      // vol plané avant l'explosion
      e.vel.y -= 20 * dt;
      g.position.addScaledVector(e.vel, dt);
      g.rotation.x += e.spin.x * dt;
      g.rotation.y += e.spin.y * dt;
      g.rotation.z += e.spin.z * dt;
      if (Math.random() < 0.6) this.splash.emit(_v.copy(g.position).setY(g.position.y + 1.2), 3, PURPLE, 1, 0.5);
      e.dying -= dt;
      if (e.dying <= 0) this.explode(e);
      return;
    }
    const p = g.position;
    // vers la porte, puis le "champ de chemins" de l'arène les guide autour des obstacles jusqu'au joueur
    const goal = e.waypoints.length ? e.waypoints[0] : this.flow.next(p, target, _goal);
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
      if (!this.blocked(_v, feet, inside || Math.max(Math.abs(_v.x), Math.abs(_v.z)) < SITE_HALF + 1.5)) {
        p.x = _v.x;
        p.z = _v.z;
        return true;
      }
      return false;
    };
    if (dT > 1.1) {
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
    if (!moved && dT > 1.1) {
      e.stuck += dt;
      e.frustration = (e.frustration || 0) + dt;
      if (e.stuck > 1.2) {
        // au bout de 6 s bloqué (joueur enfermé derrière un mur), il finit par grimper même 2 blocs
        const climb = e.frustration > 6 ? 2.6 : ENEMY.climb;
        const c = this.blocked(_v.set(p.x + (dx / d) * 0.6, 0, p.z + (dz / d) * 0.6), feet, true);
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

    // orientation et marche (jambes et bras qui balancent)
    g.rotation.y = Math.atan2(dx, dz);
    e.phase += dt * e.speed * 3;
    const s = Math.sin(e.phase);
    e.legs[0].rotation.x = s * 0.7;
    e.legs[1].rotation.x = -s * 0.7;
    e.arms[0].rotation.x = -s * 0.5 - (dT < 2.5 ? 1.2 : 0);
    e.arms[1].rotation.x = s * 0.5 - (dT < 2.5 ? 1.2 : 0);
    e.torso.position.y = 1.35 + Math.abs(s) * 0.06;
    e.head.rotation.y = Math.sin(e.phase * 0.37) * 0.4;
    // flash blanc quand il est touché
    if (e.flash > 0) {
      e.flash -= dt;
      g.scale.setScalar(e.size * 1.06);
    } else g.scale.setScalar(e.size);

    // attaque au contact
    if (dT < 1.3 && Math.abs(target.y - p.y) < 1.5 && !this.isDriving()) this.hurtPlayer(ENEMY.damage * dt);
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

  // ------------------------------------------------------------------ Vagues
  updateWaves(dt) {
    const alive = this.enemies.filter((e) => e.alive).length;
    if (this.phase === 'prep') {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.wave++;
        this.phase = 'wave';
        this.toSpawn = 6 + (this.wave - 1) * 4;
        this.spawnTimer = 0;
        this.toast(`Vague ${this.wave} : ils arrivent de la forêt !`);
      }
    } else if (this.phase === 'wave') {
      this.spawnTimer -= dt;
      if (this.toSpawn > 0 && this.spawnTimer <= 0) {
        this.spawnEnemy();
        this.toSpawn--;
        this.spawnTimer = Math.max(0.4, 1.6 - this.wave * 0.15);
      }
      if (this.toSpawn === 0 && alive === 0) {
        this.phase = 'prep';
        this.timer = 75;
        const msg = this.crane ? this.crane.raise() : '';
        this.toast(`Vague ${this.wave} repoussée ! ${msg}`);
      }
    }
    // texte en haut de l'écran
    if (this.phase === 'prep') {
      const t = Math.ceil(this.timer);
      this.hud.banner(`PRÉPARATION — vague ${this.wave + 1} dans ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, 'Déplace les blocs pour protéger l’arène · Entrée : lancer la vague tout de suite');
    } else {
      this.hud.banner(`VAGUE ${this.wave}`, `${alive + this.toSpawn} ennemi${alive + this.toSpawn > 1 ? 's' : ''} restant${alive + this.toSpawn > 1 ? 's' : ''}`);
    }
  }

  // ------------------------------------------------------------------ Chaque image
  update(dt) {
    const driving = this.isDriving();
    this.gun.visible = !driving;

    // fusil
    this.cooldown -= dt;
    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 0) this.ammo = GUN.magazine;
    }
    if (this.firing && !driving && this.player.locked && this.cooldown <= 0 && this.reloading <= 0) {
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
    if (this.enemies.some((e) => e.alive)) this.flow.update(dt, target);
    for (const e of this.enemies) if (e.alive) this.updateEnemy(e, dt, target);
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
    this.updateWaves(dt);

    // effets
    this.sparks.update(dt);
    this.splash.update(dt);
    for (const t of this.tracers) {
      if (t.life > 0) {
        t.life -= dt;
        if (t.life <= 0) t.m.visible = false;
      }
    }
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
