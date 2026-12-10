import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getGroundHeight } from './world.js';

// Blocs de béton "Lego" : on les empile, ils s'alignent tout seuls sur une grille.
// Ils sont gros (un bloc = 4,8 m × 2,4 m × 2,4 m) : un mur d'un bloc de haut arrête déjà les ennemis.
export const CELL = 2.4; // taille d'une case de la grille (m)
export const BLOCK = { length: 2 * CELL, width: CELL, height: CELL }; // un bloc = 2 cases × 1 case
// Les pièces de construction : taille en cases (sx le long, sz en travers, h en hauteur)
export const PIECES = {
  bloc: { name: 'Bloc', sx: 2, sz: 1, h: 1 },
  pilier: { name: 'Pilier', sx: 1, sz: 1, h: 2 },
};

// Texture de béton (grain, taches, petites bulles d'air, coulures)
function concreteTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#a7a59d';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    const v = 120 + Math.random() * 80;
    g.fillStyle = `rgba(${v},${v},${v - 6},${Math.random() * 0.3})`;
    const s = Math.random() * 3 + 0.5;
    g.fillRect(Math.random() * 512, Math.random() * 512, s, s);
  }
  for (let i = 0; i < 25; i++) {
    g.fillStyle = `rgba(70,68,60,${Math.random() * 0.1})`;
    g.beginPath();
    g.arc(Math.random() * 512, Math.random() * 512, 20 + Math.random() * 60, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 300; i++) {
    g.fillStyle = 'rgba(60,58,52,0.5)';
    g.beginPath();
    g.arc(Math.random() * 512, Math.random() * 512, 0.8 + Math.random() * 1.6, 0, Math.PI * 2);
    g.fill();
  }
  // coulures sombres
  for (let i = 0; i < 14; i++) {
    const x = Math.random() * 512;
    const grd = g.createLinearGradient(0, 0, 0, 200);
    grd.addColorStop(0, 'rgba(50,48,44,0.18)');
    grd.addColorStop(1, 'rgba(50,48,44,0)');
    g.fillStyle = grd;
    g.fillRect(x, 0, 4 + Math.random() * 8, 200);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Forme d'une pièce : comme un vrai bloc de béton "Lego" de chantier.
// Un pavé aux arêtes biseautées (chanfreins) et, dessus, des tenons en forme de pyramide coupée
// (6 sur un bloc : 3 × 2). L'origine est en bas au centre.
function pieceGeometry({ sx, sz, h }) {
  const L = sx * CELL - 0.06;
  const W = sz * CELL - 0.06;
  const H = h * CELL;
  const b = 0.16; // taille du biseau
  // rectangle aux coins coupés, extrudé vers le haut avec un biseau sur les arêtes du haut et du bas
  const shape = new THREE.Shape();
  const hx = L / 2 - b;
  const hz = W / 2 - b;
  shape.moveTo(-hx, -hz);
  shape.lineTo(hx, -hz);
  shape.lineTo(hx, hz);
  shape.lineTo(-hx, hz);
  shape.lineTo(-hx, -hz);
  const body = new THREE.ExtrudeGeometry(shape, { depth: H - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, curveSegments: 1 });
  body.rotateX(-Math.PI / 2); // l'extrusion part vers le haut
  body.translate(0, b, 0);
  // tenons : pyramides coupées à base carrée
  const nx = sx === 2 ? 3 : 2;
  const nz = sz === 1 && sx === 2 ? 2 : 2;
  const parts = [body.toNonIndexed()];
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const stud = new THREE.CylinderGeometry(0.4, 0.58, 0.34, 4, 1).toNonIndexed();
      stud.rotateY(Math.PI / 4);
      stud.translate(((i + 0.5) / nx - 0.5) * L, H + 0.17, ((j + 0.5) / nz - 0.5) * W);
      parts.push(stud);
    }
  }
  for (const geo of parts) {
    geo.deleteAttribute('uv');
    geo.computeVertexNormals();
  }
  const g = mergeGeometries(parts);
  // la texture de béton est projetée selon l'orientation de chaque face (une répétition tous les 2,4 m)
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)) > Math.abs(n.getZ(i)) && Math.abs(n.getX(i)) > Math.abs(n.getY(i)) ? 'x' : Math.abs(n.getY(i)) > Math.abs(n.getZ(i)) ? 'y' : 'z';
    const u = ax === 'x' ? p.getZ(i) : p.getX(i);
    const v = ax === 'y' ? p.getZ(i) : p.getY(i);
    uv[i * 2] = u / 2.4;
    uv[i * 2 + 1] = v / 2.4;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
const typeOf = (obj) => PIECES[obj.userData.type || 'bloc'];

// Petits nuages de poussière (particules réutilisées)
class Dust {
  constructor(scene, count = 500) {
    this.count = count;
    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.col = new Float32Array(count * 3);
    this.next = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,0.9)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 1.4, map: new THREE.CanvasTexture(c), vertexColors: true, transparent: true, depthWrite: false, opacity: 0.8 }));
    this.points.frustumCulled = false;
    for (let i = 0; i < count; i++) this.pos[i * 3 + 1] = -100;
    scene.add(this.points);
  }
  puff(x, y, z, n, spread, up, life, shade = 0.55) {
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.count;
      const a = Math.random() * Math.PI * 2;
      const sp = spread * (0.4 + Math.random() * 0.6);
      this.pos.set([x, y, z], i * 3);
      this.vel.set([Math.cos(a) * sp, up * Math.random(), Math.sin(a) * sp], i * 3);
      this.life[i] = life * (0.6 + Math.random() * 0.4);
      const v = shade * (0.8 + Math.random() * 0.3);
      this.col.set([v, v * 0.95, v * 0.88], i * 3);
    }
    this.active = true;
  }
  update(dt) {
    if (!this.active) return;
    let any = false;
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) {
        this.pos[i * 3 + 1] = -100;
        continue;
      }
      any = true;
      this.life[i] -= dt;
      const f = 1 - Math.min(1, dt * 2.5);
      this.vel[i * 3] *= f;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * f - 1.5 * dt;
      this.vel[i * 3 + 2] *= f;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
    this.active = any;
  }
}

export class BlockSystem {
  constructor(scene, colliders, { listener = null, sounds = {} } = {}) {
    this.scene = scene;
    this.colliders = colliders;
    this.listener = listener;
    this.sounds = sounds;
    this.blocks = [];
    this.maxDrop = 1.3; // lâché de plus haut que ça, un bloc se casse
    this.geometries = Object.fromEntries(Object.entries(PIECES).map(([k, p]) => [k, pieceGeometry(p)]));
    this.geometry = this.geometries.bloc;
    this.material = new THREE.MeshStandardMaterial({ map: concreteTexture(), roughness: 0.92 });
    this.dust = new Dust(scene);
    this.chunks = []; // éclats de béton quand un bloc se casse
    this.chunkGeo = new THREE.DodecahedronGeometry(0.35, 0);
    this.animating = [];

    // Aperçu de l'endroit où le bloc va se poser (fantôme vert, rouge si on le lâche de trop haut)
    this.ghost = new THREE.Mesh(this.geometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7dff3a).multiplyScalar(1.3), transparent: true, opacity: 0.25, depthWrite: false }));
    this.ghost.visible = false;
    scene.add(this.ghost);

    // Grille qui apparaît quand on transporte un bloc
    this.grid = new THREE.GridHelper(64.8, 27, 0x7dff3a, 0x7dff3a);
    this.grid.material.transparent = true;
    this.grid.material.opacity = 0;
    this.grid.material.depthWrite = false;
    this.grid.position.y = 0.04;
    scene.add(this.grid);
  }

  playAt(name, pos, volume = 1, rate = 1) {
    const buffer = this.sounds[name];
    if (!buffer || !this.listener) return;
    const holder = new THREE.Object3D();
    holder.position.copy(pos);
    this.scene.add(holder);
    const a = new THREE.PositionalAudio(this.listener);
    a.setBuffer(buffer);
    a.setRefDistance(8);
    a.setVolume(volume);
    a.setPlaybackRate(rate);
    a.onEnded = () => {
      a.isPlaying = false;
      this.scene.remove(holder);
    };
    holder.add(a);
    a.play();
  }

  // Crée une pièce posée sur la grille, au-dessus de ce qu'il y a déjà (type : "bloc" ou "pilier")
  // animate : elle descend et s'écrase avec un "boum" satisfaisant
  spawn(x, z, rotY = 0, type = 'bloc', animate = false, id = null) {
    const m = new THREE.Mesh(this.geometries[type], this.material);
    // numéro du bloc (le même sur tous les ordinateurs, pour la partie à 2)
    this.nextId = this.nextId || 1;
    m.userData.id = id ?? this.nextId++;
    if (id != null) this.nextId = Math.max(this.nextId, id + 1);
    m.userData.type = type;
    m.castShadow = m.receiveShadow = true;
    m.userData.isBlock = true;
    m.rotation.y = rotY;
    m.position.set(x, 100, z); // on le "lâche" de haut : il se pose sur ce qu'il y a dessous
    this.scene.add(m);
    this.snap(m);
    m.position.y = this.landingHeight(m);
    m.userData.collider = new THREE.Box3();
    this.updateCollider(m);
    this.colliders.push(m.userData.collider);
    this.blocks.push(m);
    if (animate) {
      m.userData.anim = { t: 0, y: m.position.y };
      m.position.y += 1.6;
      this.animating.push(m);
    }
    return m;
  }

  // Boîte de collision : sans les plots, pour que le bloc du dessus s'emboîte
  updateCollider(obj) {
    const [x0, x1, z0, z1] = this.footprint(obj);
    const y = obj.userData.anim ? obj.userData.anim.y : obj.position.y;
    obj.userData.collider.min.set(x0, y, z0);
    obj.userData.collider.max.set(x1, y + typeOf(obj).h * CELL, z1);
    obj.updateMatrixWorld(true);
  }

  // Aligne une pièce sur la grille (position et rotation par quarts de tour)
  snap(obj) {
    const quarter = Math.round(obj.rotation.y / (Math.PI / 2));
    obj.rotation.y = quarter * (Math.PI / 2);
    const alongX = quarter % 2 === 0;
    // un côté de 2 cases est centré sur une ligne de la grille, un côté de 1 case au milieu d'une case
    const onLine = (v) => Math.round(v / CELL) * CELL;
    const inCell = (v) => (Math.floor(v / CELL) + 0.5) * CELL;
    const t = typeOf(obj);
    const nx = alongX ? t.sx : t.sz;
    const nz = alongX ? t.sz : t.sx;
    obj.position.x = nx % 2 === 0 ? onLine(obj.position.x) : inCell(obj.position.x);
    obj.position.z = nz % 2 === 0 ? onLine(obj.position.z) : inCell(obj.position.z);
  }

  // Empreinte au sol (x0, x1, z0, z1) d'une pièce à sa position / rotation actuelles
  footprint(obj) {
    const alongX = Math.round(obj.rotation.y / (Math.PI / 2)) % 2 === 0;
    const t = typeOf(obj);
    const hx = ((alongX ? t.sx : t.sz) * CELL) / 2 - 0.03;
    const hz = ((alongX ? t.sz : t.sx) * CELL) / 2 - 0.03;
    return [obj.position.x - hx, obj.position.x + hx, obj.position.z - hz, obj.position.z + hz];
  }

  // Hauteur où la pièce va atterrir : le sol, ou le dessus de ce qu'il y a dessous
  landingHeight(obj, ignore = null) {
    const [x0, x1, z0, z1] = this.footprint(obj);
    let floor = Math.max(getGroundHeight(x0, z0), getGroundHeight(x1, z1), getGroundHeight(obj.position.x, obj.position.z));
    for (const c of this.colliders) {
      if (c === ignore || c.isEmpty()) continue;
      if (x1 < c.min.x || x0 > c.max.x || z1 < c.min.z || z0 > c.max.z) continue;
      if (c.max.y <= obj.position.y + 0.2 && c.max.y > floor) floor = c.max.y;
    }
    return floor;
  }

  // Montre où atterrira le bloc transporté (ou cache l'aperçu si obj est null)
  preview(obj, dt) {
    const target = obj ? 0.18 : 0;
    const mat = this.grid.material;
    mat.opacity += (target - mat.opacity) * Math.min(1, dt * 4);
    this.grid.visible = mat.opacity > 0.01;
    if (!obj) {
      this.ghost.visible = false;
      return;
    }
    const g = this.ghost;
    g.geometry = this.geometries[obj.userData.type || 'bloc'];
    g.userData.type = obj.userData.type;
    g.position.copy(obj.position);
    g.rotation.set(0, obj.rotation.y, 0);
    this.snap(g);
    g.position.y = this.landingHeight(g, obj.userData.collider);
    // vert : on peut lâcher · rouge : trop haut, le bloc va se casser
    const tooHigh = obj.position.y - g.position.y > this.maxDrop;
    g.material.color.setHex(tooHigh ? 0xff3a2a : 0x7dff3a).multiplyScalar(1.3);
    g.visible = true;
  }

  // Le dessus d'une pièce, pour savoir si on est assez près pour l'accrocher
  top(obj) {
    return obj.position.y + typeOf(obj).h * CELL + 0.3;
  }

  // Lâche une pièce tenue par un engin à sa hauteur actuelle : elle s'aligne et tombe (ou se casse si c'est trop haut)
  drop(obj) {
    obj.userData.carried = false;
    this.snap(obj);
    const land = this.landingHeight(obj, obj.userData.collider);
    const fall = obj.position.y - land;
    if (fall > this.maxDrop * 1.6) {
      this.shatter(obj);
      return 'Le bloc s’est cassé : lâché de trop haut !';
    }
    obj.userData.anim = { t: 0, y: land, from: obj.position.y };
    this.updateCollider(obj);
    if (!this.animating.includes(obj)) this.animating.push(obj);
    return 'Bloc posé';
  }

  // Une pièce se pose : petit écrasement, poussière, "boum"
  landFx(obj, strength = 0.5) {
    const [x0, x1, z0, z1] = this.footprint(obj);
    const y = obj.position.y + 0.1;
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [obj.position.x, obj.position.z]]) this.dust.puff(x, y, z, 10, 3 + strength * 3, 1.5, 1.4);
    obj.userData.squash = 1;
    if (!this.animating.includes(obj)) this.animating.push(obj);
    this.playAt('block_land', obj.position, 0.8 + strength * 0.4, 0.85 + Math.random() * 0.1);
    this.playAt('beam_drop', obj.position, 0.35, 0.7);
    this.onLanded?.(obj, strength);
    if (!this.applyingRemote) this.onSync?.(obj, false);
  }

  // Une pièce lâchée de trop haut éclate en morceaux
  shatter(obj) {
    if (!this.applyingRemote) this.onSync?.(obj, true);
    const p = obj.position.clone();
    const t = typeOf(obj);
    this.remove(obj);
    for (let k = 0; k < 14; k++) {
      const m = new THREE.Mesh(this.chunkGeo, this.material);
      m.castShadow = true;
      m.position.set(p.x + (Math.random() - 0.5) * t.sx * CELL, p.y + Math.random() * t.h * CELL, p.z + (Math.random() - 0.5) * t.sz * CELL);
      m.scale.setScalar(0.5 + Math.random() * 1.1);
      m.userData.vel = new THREE.Vector3((Math.random() - 0.5) * 8, 3 + Math.random() * 5, (Math.random() - 0.5) * 8);
      m.userData.spin = new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8);
      m.userData.life = 4 + Math.random();
      this.scene.add(m);
      this.chunks.push(m);
    }
    this.dust.puff(p.x, p.y + 0.5, p.z, 60, 7, 3, 2.2, 0.6);
    this.playAt('debris', p, 1.2);
    this.playAt('block_land', p, 1, 0.7);
    this.onBroken?.(p);
  }

  // Animations : descente des pièces posées à l'outil, écrasement à l'atterrissage, éclats
  update(dt) {
    this.dust.update(dt);
    for (let i = this.animating.length - 1; i >= 0; i--) {
      const m = this.animating[i];
      const a = m.userData.anim;
      if (a) {
        // chute rapide (accélérée) jusqu'à sa place
        a.t += dt;
        const h = (a.from ?? a.y + 1.6) - a.y;
        const dur = Math.sqrt((2 * Math.max(h, 0.3)) / 20) * 1.1; // vraie chute (g = 20)
        const k = Math.min(1, (a.t / dur) ** 2);
        m.position.y = a.y + h * (1 - k);
        if (k >= 1) {
          m.position.y = a.y;
          m.userData.anim = null;
          this.landFx(m, 0.7);
        }
        continue;
      }
      if (m.userData.squash > 0) {
        m.userData.squash = Math.max(0, m.userData.squash - dt * 4);
        const s = m.userData.squash;
        const wobble = Math.sin((1 - s) * Math.PI * 3) * s * 0.07;
        m.scale.set(1 + wobble, 1 - wobble * 1.4, 1 + wobble);
        if (s <= 0) {
          m.scale.set(1, 1, 1);
          this.animating.splice(i, 1);
        }
        continue;
      }
      this.animating.splice(i, 1);
    }
    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const c = this.chunks[i];
      const u = c.userData;
      u.life -= dt;
      u.vel.y -= 20 * dt;
      c.position.addScaledVector(u.vel, dt);
      c.rotation.x += u.spin.x * dt;
      c.rotation.y += u.spin.y * dt;
      const gy = getGroundHeight(c.position.x, c.position.z) + 0.15;
      if (c.position.y < gy) {
        c.position.y = gy;
        u.vel.multiplyScalar(0.4);
        u.vel.y = Math.abs(u.vel.y) * 0.3;
        u.spin.multiplyScalar(0.5);
      }
      if (u.life < 1) c.scale.multiplyScalar(1 - dt * 2);
      if (u.life <= 0) {
        this.scene.remove(c);
        this.chunks.splice(i, 1);
      }
    }
  }

  // État d'un bloc, pour l'envoyer à l'autre joueur
  state(obj, gone = false) {
    const p = obj.position;
    return { id: obj.userData.id, type: obj.userData.type || 'bloc', x: p.x, y: obj.userData.anim ? obj.userData.anim.y : p.y, z: p.z, r: obj.rotation.y, gone };
  }

  // Un bloc a bougé chez l'autre joueur : on fait pareil ici (avec le même "boum")
  applyRemote(st) {
    this.applyingRemote = true;
    let b = this.blocks.find((o) => o.userData.id === st.id);
    if (st.gone) {
      if (b) this.shatter(b);
    } else {
      if (!b) b = this.spawn(st.x, st.z, st.r, st.type, false, st.id);
      b.userData.carried = false;
      b.userData.anim = null;
      b.position.set(st.x, st.y, st.z);
      b.rotation.set(0, st.r, 0);
      this.updateCollider(b);
      this.settleAll(); // ce qui était posé dessus retombe, comme chez l'autre
      if (!st.quiet) this.landFx(b, 0.5);
    }
    this.applyingRemote = false;
  }

  // Retire une pièce du chantier (démontage)
  remove(obj) {
    this.scene.remove(obj);
    const bi = this.blocks.indexOf(obj);
    if (bi >= 0) this.blocks.splice(bi, 1);
    const i = this.colliders.indexOf(obj.userData.collider);
    if (i >= 0) this.colliders.splice(i, 1);
    // ce qui était posé dessus retombe
    this.settleAll();
  }

  // Fait retomber les pièces qui flottent (après un démontage ou une poussée)
  settleAll() {
    const sorted = [...this.blocks].sort((a, b) => a.position.y - b.position.y);
    for (const b of sorted) {
      if (b.userData.carried || b.userData.anim) continue;
      const saveY = b.position.y;
      b.position.y += 0.1;
      const y = this.landingHeight(b, b.userData.collider);
      b.position.y = Math.min(saveY, y);
      this.updateCollider(b);
    }
  }
}
