// Le décor du labo d'essais : sol, fosse, murs, projecteurs, caméras sur trépied, écran géant,
// et les obstacles de chaque niveau.
import * as THREE from 'three';
import { brouillardAuSol } from './sol.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ARENA, HOLE, baseBoxes, RESET_BUTTON, setArenaMode, INFIELD, TZ, RING } from './levels.js';
import * as T from './textures.js';
import { champsLayout, ROADS, CH } from './champs.js';
import { buildCathedral } from './cathedral.js';

const mat = (o) => new THREE.MeshStandardMaterial(o);
const SKY = 0x9cc8ec;

export class Arena {
  constructor(scene) {
    this.scene = scene;
    this.cams = []; // caméras de tournage qui suivent les voitures
    this.levelGroup = new THREE.Group(); scene.add(this.levelGroup);
    this.colliders = []; // boîtes pour le mannequin
    this.walk = []; // surfaces inclinées (tremplin) pour le mannequin
    this.target = T.targetTex();
    this.buildLights();
    this.buildShell();
  }

  // tout ce qui dépend de la taille du labo (sol, trou, murs, plafond, écrans) : reconstruit si la taille change
  buildShell() {
    if (this.shell) { this.scene.remove(this.shell); this.shell.traverse((o) => { o.geometry?.dispose(); }); }
    this.shell = new THREE.Group(); this.scene.add(this.shell);
    this.mode = ARENA.mode;
    this.cams = []; this.colliders = this.colliders.filter((c) => c.level);
    const dark = this.dark; this.dark = null;
    const aero = ARENA.mode === 'aero', champs = ARENA.mode === 'champs', cath = ARENA.mode === 'cathedrale';
    this.cath = null;
    this.skyHex = aero ? SKY : champs ? 0x0b1428 : cath ? 0x08150d : 0x1b2028;
    this.scene.background.setHex(this.skyHex); this.scene.fog.color.setHex(this.skyHex);
    this.scene.fog.near = aero ? 140 : champs ? 60 : cath ? -10 : 400; this.scene.fog.far = aero ? 360 : champs ? 290 : cath ? 92 : 900;
    if (champs) this.buildChamps();
    else if (cath) this.buildCath();
    else {
      this.buildFloor();
      if (aero) this.buildAero(); else this.buildLab();
      this.buildRigs();
    }
    this.buildScreen();
    if (cath) this.screenGroup.visible = false; // pas d'écran géant dans la cathédrale (l'argent est dans le HUD)
    this.buildResetButton();
    for (const b of baseBoxes()) if (b.kind === 'wall' || b.kind === 'pit' || b.kind === 'hangar' || b.kind === 'tower') this.colliders.push(b);
    // l'ombre du soleil suit la zone où l'on joue (l'aérodrome est trop grand pour une seule carte d'ombre)
    this.sun.castShadow = !cath; // dans la cathédrale, c'est un projecteur qui fait les ombres
    const c = this.sun.shadow.camera;
    c.left = -45; c.right = 45; c.top = 45; c.bottom = -45; c.far = 160; c.updateProjectionMatrix();
    this.sun.position.set(30, 60, 20);
    this.spots.forEach((sp, i) => { sp.position.set(HOLE.x + 10, 13, HOLE.z + (i ? 10 : -10)); sp.target.position.set(HOLE.x, 0, HOLE.z); });
    this.screenKey = null;
    this.setDark(!!dark);
  }

  buildLights() {
    const s = this.scene;
    s.background = new THREE.Color(SKY);
    s.fog = new THREE.Fog(SKY, 140, 360); brouillardAuSol();
    s.add((this.hemi = new THREE.HemisphereLight(0xdcecff, 0x5a6a40, 1.35)));
    const sun = (this.sun = new THREE.DirectionalLight(0xfff1dc, 2.6));
    sun.position.set(8, 30, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const c = sun.shadow.camera; c.left = -38; c.right = 38; c.top = 26; c.bottom = -26; c.near = 1; c.far = 80;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    s.add(sun); s.add(sun.target);
    // deux gros projecteurs sur la zone d'impact
    for (const z of [-10, 10]) {
      const sp = new THREE.SpotLight(0xfff4e0, 260, 60, 0.55, 0.5, 1.6);
      (this.spots ||= []).push(sp);
      sp.position.set(HOLE.x + 10, 13, HOLE.z + z); sp.target.position.set(HOLE.x, 0, HOLE.z);
      s.add(sp); s.add(sp.target);
    }
  }

  buildFloor() {
    const { hx, hz } = ARENA, H = HOLE;
    const shape = new THREE.Shape();
    shape.moveTo(-hx, -hz); shape.lineTo(hx, -hz); shape.lineTo(hx, hz); shape.lineTo(-hx, hz); shape.lineTo(-hx, -hz);
    const hole = new THREE.Path();
    // la forme est dans le plan XY puis tournée : y de la forme = -z du monde
    hole.moveTo(H.x - H.hx, -(H.z - H.hz)); hole.lineTo(H.x - H.hx, -(H.z + H.hz)); hole.lineTo(H.x + H.hx, -(H.z + H.hz)); hole.lineTo(H.x + H.hx, -(H.z - H.hz));
    shape.holes.push(hole);
    const geo = new THREE.ShapeGeometry(shape);
    const uv = geo.attributes.uv, pos = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + hx) / (2 * hx), (pos.getY(i) + hz) / (2 * hz));
    const floor = new THREE.Mesh(geo, mat({ map: ARENA.mode === 'aero' ? T.circuitFloorTex(ARENA, INFIELD, H, TZ) : T.floorTex(hx, hz, H), roughness: ARENA.mode === 'aero' ? 0.85 : 0.55, metalness: ARENA.mode === 'aero' ? 0 : 0.05 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
    this.shell.add(floor);
    this.floor = floor;
    // la fosse
    const d = H.depth;
    const pitMat = mat({ color: 0x3b3f46, roughness: 0.9 });
    const hz2 = mat({ map: T.hazardTex(6, 1), roughness: 0.6 });
    const wallPit = (x, z, w, rotY) => {
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), pitMat); m.position.y = -d / 2; g.add(m);
      const band = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.6), hz2); band.position.y = -0.3; band.position.z = 0.01; g.add(band);
      m.receiveShadow = true;
      this.shell.add(g);
    };
    wallPit(H.x, H.z - H.hz, H.hx * 2, 0);
    wallPit(H.x, H.z + H.hz, H.hx * 2, Math.PI);
    wallPit(H.x - H.hx, H.z, H.hz * 2, Math.PI / 2);
    wallPit(H.x + H.hx, H.z, H.hz * 2, -Math.PI / 2);
    const foam = new THREE.Mesh(new THREE.BoxGeometry(H.hx * 2, 0.6, H.hz * 2), mat({ map: T.foamTex(), roughness: 1 }));
    foam.position.set(H.x, -d + 0.3 - 0.3, H.z); foam.receiveShadow = true; this.shell.add(foam);
    // liseré jaune et noir autour du trou
    const rimMat = mat({ map: T.hazardTex(10, 0.5), roughness: 0.6 });
    const rim = (x, z, w, d2) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.02, d2), rimMat); m.position.set(x, 0.011, z); m.receiveShadow = true; this.shell.add(m); };
    rim(H.x, H.z - H.hz - 0.3, H.hx * 2 + 1.2, 0.6); rim(H.x, H.z + H.hz + 0.3, H.hx * 2 + 1.2, 0.6);
    rim(H.x - H.hx - 0.3, H.z, 0.6, H.hz * 2); rim(H.x + H.hx + 0.3, H.z, 0.6, H.hz * 2);
    // gyrophares orange aux coins du trou + grand panneau suspendu : on repère le trou de loin
    this.beacons = [];
    const bMat = new THREE.MeshStandardMaterial({ color: 0xff7a00, emissive: 0xff6a00, emissiveIntensity: 2, transparent: true, opacity: 0.9 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const g = new THREE.Group(); g.position.set(H.x + sx * (H.hx + 0.7), 0, H.z + sz * (H.hz + 0.7));
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.1, 8), mat({ color: 0x222 })); post.position.y = 0.55; g.add(post);
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 12), bMat); lamp.position.y = 1.2; g.add(lamp);
      const beam = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.4, 12, 1, true).rotateZ(Math.PI / 2).translate(1.3, 0, 0), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      beam.position.y = 1.2; g.add(beam);
      this.shell.add(g); this.beacons.push(beam);
      this.colliders.push({ x: g.position.x, y: 0.6, z: g.position.z, hx: 0.12, hy: 0.6, hz: 0.12 });
    }
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(7, 2.2), new THREE.MeshBasicMaterial({ map: T.textTex(['▼  LA FOSSE  ▼'], { w: 1024, h: 320, bg: '#ffc61a', fg: '#111', border: '#111' }), side: THREE.DoubleSide }));
    banner.position.set(H.x, 8.6, H.z); banner.rotation.y = Math.PI / 2; this.shell.add(banner);
    for (const z of [-3, 3]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 3.4, 4), mat({ color: 0x222 })); c.position.set(H.x, 11.4, H.z + z); this.shell.add(c); }
    // lumière qui monte du trou (ambiance)
    const glow = (this.pitGlow = new THREE.PointLight(0x6aa8ff, 30, 12, 1.5)); glow.position.set(H.x, -3, H.z); this.shell.add(glow);
  }

  // mode Rocher à fossiles : la cathédrale de Lindomitus (voir cathedral.js)
  buildCath() {
    this.cath = buildCathedral(this.scene);
    this.shell.add(this.cath.group);
    for (const c of this.cath.colliders) this.colliders.push(c);
    // ce que les autres décors ont (et que le jeu anime) : ici, des objets vides
    this.beacons = [];
    this.pitGlow = new THREE.PointLight(0, 0, 1);
    this.neonMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.eyeLens = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), new THREE.MeshStandardMaterial()); this.eyePupil = this.eyeLens.clone();
  }

  // mode Tank : la campagne la nuit (champs, chemins, haies, arbres au loin, ciel étoilé, lune)
  buildChamps() {
    const sh = this.shell, L = champsLayout();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(CH * 2 + 120, CH * 2 + 120), mat({ map: T.canvasTex(2048, 2048, (g, w) => {
      const k = w / (CH * 2 + 120), X = (x) => (x + CH + 60) * k, Z = (z) => (z + CH + 60) * k;
      g.fillStyle = '#2f3a1c'; g.fillRect(0, 0, w, w);
      const COL = { ble: ['#b79a4a', '#a88a3e'], colza: ['#c9b535', '#b3a02b'], vert: ['#4c6a2c', '#435f27'], labour: ['#5a4430', '#4b3828'] };
      for (const p of L.parcels) {
        const [a, b] = COL[p.kind];
        g.fillStyle = a; g.fillRect(X(p.x0) + 2, Z(p.z0) + 2, (p.x1 - p.x0) * k - 4, (p.z1 - p.z0) * k - 4);
        g.fillStyle = b;
        const step = p.kind === 'labour' ? 1.4 : 2.2;
        if (p.rot) for (let x = p.x0; x < p.x1; x += step) g.fillRect(X(x) + 2, Z(p.z0) + 2, Math.max(1, step * k * 0.45), (p.z1 - p.z0) * k - 4);
        else for (let z = p.z0; z < p.z1; z += step) g.fillRect(X(p.x0) + 2, Z(z) + 2, (p.x1 - p.x0) * k - 4, Math.max(1, step * k * 0.45));
      }
      for (const r of ROADS) {
        g.fillStyle = '#6e604a'; g.fillRect(X(r.x0), Z(r.z0), (r.x1 - r.x0) * k, (r.z1 - r.z0) * k);
        g.fillStyle = '#5c503d';
        const horiz = r.x1 - r.x0 > r.z1 - r.z0;
        for (const f of [0.25, 0.75]) { if (horiz) g.fillRect(X(r.x0), Z(r.z0 + (r.z1 - r.z0) * f) - 3, (r.x1 - r.x0) * k, 6); else g.fillRect(X(r.x0 + (r.x1 - r.x0) * f) - 3, Z(r.z0), 6, (r.z1 - r.z0) * k); }
      }
      // cour de la ferme
      g.fillStyle = '#5d5545'; g.fillRect(X(-72), Z(36), 44 * k, 40 * k);
    }), roughness: 1 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; sh.add(floor); this.floor = floor;
    // épis de blé et de colza (instanciés)
    const tuftGeo = new THREE.ConeGeometry(0.22, 0.9, 5); tuftGeo.translate(0, 0.45, 0);
    const tm = new THREE.InstancedMesh(tuftGeo, mat({ color: 0xffffff, roughness: 1 }), L.tufts.length);
    const o = new THREE.Object3D(), c = new THREE.Color();
    L.tufts.forEach(([x, z, kind, sc, rot], i) => { o.position.set(x, 0, z); o.rotation.set(0, rot, 0); o.scale.setScalar(sc); o.updateMatrix(); tm.setMatrixAt(i, o.matrix); tm.setColorAt(i, c.setHex(kind ? 0xd8c63a : 0xc8a656)); });
    sh.add(tm);
    // haies tout autour (elles arrêtent tout le monde)
    const hedge = mat({ color: 0x1f3317, roughness: 1 });
    for (const [x, z, w, d] of [[0, -CH - 1, CH * 2 + 4, 2], [0, CH + 1, CH * 2 + 4, 2], [-CH - 1, 0, 2, CH * 2], [CH + 1, 0, 2, CH * 2]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 3.2, d), hedge); m.position.set(x, 1.6, z); m.receiveShadow = true; sh.add(m);
    }
    // forêt au loin (silhouettes dans le brouillard)
    const trees = [];
    const rr = (n) => { const v = Math.sin(n * 91.7) * 43758.5; return v - Math.floor(v); };
    for (let i = 0; i < 520; i++) { const a = rr(i) * Math.PI * 2, d = CH + 8 + rr(i + 7) * 45; const x = Math.cos(a) * d, z = Math.sin(a) * d; if (Math.abs(x) < CH + 4 && Math.abs(z) < CH + 4) continue; trees.push([x, z, 0.7 + rr(i + 3) * 0.8]); }
    const fg = new THREE.InstancedMesh(new THREE.ConeGeometry(3.2, 11, 7).translate(0, 7, 0), mat({ color: 0x14220f, roughness: 1 }), trees.length);
    trees.forEach(([x, z, sc], i) => { o.position.set(x, 0, z); o.rotation.set(0, 0, 0); o.scale.set(sc, sc * (0.8 + rr(i) * 0.5), sc); o.updateMatrix(); fg.setMatrixAt(i, o.matrix); });
    sh.add(fg);
    // ciel étoilé et lune (pas dans le brouillard)
    const sp = [];
    for (let i = 0; i < 1400; i++) { const u = rr(i * 3 + 1), v = rr(i * 5 + 2) * 0.9 + 0.08; const a = u * Math.PI * 2, el = Math.asin(v); sp.push(Math.cos(a) * Math.cos(el) * 480, Math.sin(el) * 480, Math.sin(a) * Math.cos(el) * 480); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xdfe8ff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 }));
    sh.add(stars); this.stars = stars;
    const moon = new THREE.Mesh(new THREE.CircleGeometry(16, 32), new THREE.MeshBasicMaterial({ color: 0xf4f1dc, fog: false }));
    moon.position.set(-260, 260, -300); moon.lookAt(0, 0, 0); sh.add(moon);
    const halo = new THREE.Mesh(new THREE.CircleGeometry(40, 32), new THREE.MeshBasicMaterial({ color: 0x8fa6d8, transparent: true, opacity: 0.12, fog: false, depthWrite: false }));
    halo.position.copy(moon.position).multiplyScalar(1.01); halo.lookAt(0, 0, 0); sh.add(halo);
    // ce que les autres décors ont (et que le jeu anime) : ici, des objets vides
    this.beacons = [];
    this.pitGlow = new THREE.PointLight(0, 0, 1);
    this.neonMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.eyeLens = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), new THREE.MeshStandardMaterial()); this.eyePupil = this.eyeLens.clone();
  }

  // un bâtiment ou un objet de la ferme (mode Tank)
  farmMesh(b, g) {
    const M = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
    const F = (this.farmMats ||= {
      wall: mat({ color: 0xd9cdb4, roughness: 0.95 }), roof: mat({ color: 0x8a3a2a, roughness: 0.8 }), wood: mat({ color: 0x7a2e22, roughness: 0.9 }),
      tin: mat({ color: 0x8c949a, roughness: 0.5, metalness: 0.6 }), hay: mat({ map: T.canvasTex(64, 64, (c, w) => { c.fillStyle = '#c8a24a'; c.fillRect(0, 0, w, w); c.strokeStyle = '#a7832f'; for (let i = 0; i < 40; i++) { c.beginPath(); const y = Math.random() * w; c.moveTo(0, y); c.lineTo(w, y + (Math.random() - 0.5) * 8); c.stroke(); } }), roughness: 1 }),
      pole: mat({ color: 0x4a3a2a, roughness: 1 }), trunk: mat({ color: 0x3b2a1c, roughness: 1 }), leaf: mat({ color: 0x24401c, roughness: 1 }),
      win: new THREE.MeshBasicMaterial({ color: 0xffc870 }), dark: mat({ color: 0x222, roughness: 0.9 }),
    });
    const { hx, hy, hz } = b;
    if (b.kind === 'house') {
      M(new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), F.wall);
      const roof = M(new THREE.CylinderGeometry(0.01, hz * 1.25, hx * 2.1, 4, 1), F.roof, 0, hy + 1.3, 0); roof.rotation.set(0, Math.PI / 4, Math.PI / 2); roof.scale.set(1.25, 1, 0.55);
      for (const x of [-2.5, 2.5]) M(new THREE.PlaneGeometry(1.2, 1.1), F.win, x, 0.6, hz + 0.02);
      M(new THREE.PlaneGeometry(1.1, 2.1), F.wood, 0, -hy + 1.05, hz + 0.02);
      const light = new THREE.PointLight(0xffb060, 25, 18, 1.5); light.position.set(0, 0.5, hz + 1.5); g.add(light);
    } else if (b.kind === 'barn' || b.kind === 'shed') {
      M(new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), b.kind === 'barn' ? F.wood : F.tin);
      const roof = M(new THREE.CylinderGeometry(hz, hz, hx * 2.04, 3, 1), b.kind === 'barn' ? F.tin : F.roof, 0, hy, 0); roof.rotation.z = Math.PI / 2; roof.rotation.y = 0; roof.scale.set(1, 1, 0.45);
      M(new THREE.PlaneGeometry(hz * 1.2, hy * 1.5), F.dark, hx + 0.02, -hy * 0.25, 0).rotation.y = Math.PI / 2;
    } else if (b.kind === 'silo') {
      M(new THREE.CylinderGeometry(hx, hx, hy * 2, 20), F.tin);
      M(new THREE.SphereGeometry(hx, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), F.tin, 0, hy, 0);
    } else if (b.kind === 'bale') {
      const m = M(new THREE.CylinderGeometry(hx, hx, hy * 1.9, 18), F.hay); m.rotation.z = Math.PI / 2;
    } else if (b.kind === 'pole') {
      M(new THREE.CylinderGeometry(0.12, 0.16, hy * 2, 6), F.pole);
      M(new THREE.BoxGeometry(2.2, 0.12, 0.12), F.pole, 0, hy - 0.6, 0);
    } else if (b.kind === 'tree') {
      M(new THREE.CylinderGeometry(0.35, 0.5, hy * 2, 7), F.trunk);
      M(new THREE.SphereGeometry(3.4, 10, 8), F.leaf, 0, hy + 2.2, 0);
      M(new THREE.SphereGeometry(2.4, 10, 8), F.leaf, 1.6, hy + 1.2, 0.8);
    }
  }

  // l'aérodrome : clôture, hangars, tour de contrôle, arbres au loin, balises de piste
  buildAero() {
    const { hx, hz, wallH } = ARENA;
    const sh = this.shell;
    // clôture grillagée
    const posts = [];
    for (let x = -hx; x <= hx; x += 4) posts.push([x, -hz - 0.5], [x, hz + 0.5]);
    for (let z = -hz; z <= hz; z += 4) posts.push([-hx - 0.5, z], [hx + 0.5, z]);
    const pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, wallH, 6), mat({ color: 0x6d7279, metalness: 0.6, roughness: 0.5 }), posts.length);
    const o = new THREE.Object3D();
    posts.forEach(([x, z], i) => { o.position.set(x, wallH / 2, z); o.updateMatrix(); pm.setMatrixAt(i, o.matrix); });
    sh.add(pm);
    const meshTex = T.canvasTex(64, 64, (g, w) => { g.clearRect(0, 0, w, w); g.strokeStyle = 'rgba(200,205,210,0.9)'; g.lineWidth = 2; for (let i = -64; i < 128; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke(); g.beginPath(); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke(); } }, { repeat: [1, 1] });
    const fence = (x, z, len, rotY) => {
      const t = meshTex.clone(); t.needsUpdate = true; t.repeat.set(len / 1.5, wallH / 1.5);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, wallH), new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, metalness: 0.5 }));
      m.position.set(x, wallH / 2, z); m.rotation.y = rotY; sh.add(m);
    };
    fence(0, -hz - 0.5, hx * 2, 0); fence(0, hz + 0.5, hx * 2, 0); fence(-hx - 0.5, 0, hz * 2, Math.PI / 2); fence(hx + 0.5, 0, hz * 2, Math.PI / 2);
    // hangars (tôle ondulée, toit arrondi)
    const tole = mat({ map: T.canvasTex(128, 128, (g, w) => { for (let x = 0; x < w; x += 8) { g.fillStyle = x % 16 ? '#7d8a7a' : '#6a7768'; g.fillRect(x, 0, 8, w); } }, { repeat: [6, 2] }), roughness: 0.6, metalness: 0.4 });
    for (const b of baseBoxes()) {
      if (b.kind === 'hangar') {
        const g = new THREE.Group(); g.position.set(b.x, 0, b.z);
        const body = new THREE.Mesh(new THREE.BoxGeometry(b.hx * 2, b.hy * 2, b.hz * 2), tole); body.position.y = b.hy; g.add(body);
        const roof = new THREE.Mesh(new THREE.CylinderGeometry(b.hz, b.hz, b.hx * 2, 24, 1, false, 0, Math.PI), tole);
        roof.rotation.set(0, 0, Math.PI / 2); roof.rotation.order = 'ZYX'; roof.rotateX(-Math.PI / 2); roof.position.y = b.hy * 2; g.add(roof);
        const door = new THREE.Mesh(new THREE.PlaneGeometry(b.hz * 1.6, b.hy * 1.7), mat({ color: 0x2c2f33 })); door.position.set(-b.hx - 0.02, b.hy * 0.85, 0); door.rotation.y = -Math.PI / 2; g.add(door);
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(b.hz * 1.8, 1.6), new THREE.MeshBasicMaterial({ map: T.textTex(b.z < 0 ? 'HANGAR 1 · CASCADES' : 'HANGAR 2 · ACCESSOIRES', { w: 1024, h: 110, bg: '#ffc61a', fg: '#111' }) }));
        sign.position.set(-b.hx - 0.05, b.hy * 2 - 0.7, 0); sign.rotation.y = -Math.PI / 2; g.add(sign);
        g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
        sh.add(g);
      } else if (b.kind === 'tower') {
        const g = new THREE.Group(); g.position.set(b.x, 0, b.z);
        const col = new THREE.Mesh(new THREE.BoxGeometry(b.hx * 2, b.hy * 2, b.hz * 2), mat({ map: T.concreteTex(2, 4), roughness: 0.9 })); col.position.y = b.hy; g.add(col);
        const cab = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.0, 2.6, 8), mat({ color: 0x223344, metalness: 0.8, roughness: 0.1 })); cab.position.y = b.hy * 2 + 1.3; g.add(cab);
        const top = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 3.9, 0.4, 8), mat({ color: 0xe8e8e8 })); top.position.y = b.hy * 2 + 2.8; g.add(top);
        g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
        sh.add(g);
      }
    }
    // grand panneau du titre au-dessus des hangars
    const title = new THREE.Mesh(new THREE.PlaneGeometry(30, 3.2), new THREE.MeshBasicMaterial({ map: T.textTex(['TOTALLY ACCURATE STUNT SIMULATOR'], { w: 2048, h: 220, bg: '#111', fg: '#ffc61a', border: '#ffc61a' }), side: THREE.DoubleSide }));
    title.position.set(-12, 12, 12); title.rotation.y = Math.PI; sh.add(title);
    for (const z of [-13, 13]) { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 12, 8), mat({ color: 0x333 })); pole.position.set(-12 + z, 6, 12.1); sh.add(pole); }
    // arbres au loin (derrière la clôture)
    const trees = [];
    for (let i = 0; i < 160; i++) {
      const a = (i / 160) * Math.PI * 2, rx = hx + 12 + Math.random() * 25, rz = hz + 10 + Math.random() * 20;
      let x = Math.cos(a) * rx, z = Math.sin(a) * rz;
      const k = Math.max(Math.abs(x) / (hx + 8), Math.abs(z) / (hz + 8)); // toujours derrière la clôture
      if (k < 1) { x /= k; z /= k; }
      trees.push([x, z, 0.7 + Math.random() * 0.8]);
    }
    const tm = new THREE.InstancedMesh(new THREE.ConeGeometry(3, 10, 8).translate(0, 5, 0), mat({ color: 0x2e4a26, roughness: 1 }), trees.length);
    trees.forEach(([x, z, k], i) => { o.position.set(x, 0, z); o.scale.setScalar(k * 1.4); o.updateMatrix(); tm.setMatrixAt(i, o.matrix); });
    sh.add(tm);
    // balises lumineuses au bord de la piste
    this.neonMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const lights = [];
    for (let x = -hx + 16; x < hx - 16; x += 10) lights.push([x, -hz + 1.2], [x, INFIELD.z0 - 3]);
    const lm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.25, 0.3), this.neonMat, lights.length);
    lights.forEach(([x, z], i) => { o.position.set(x, 0.12, z); o.scale.setScalar(1); o.updateMatrix(); lm.setMatrixAt(i, o.matrix); });
    sh.add(lm);
    // manche à air
    const wp = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 7, 6), mat({ color: 0xdddddd })); wp.position.set(20, 3.5, 22); sh.add(wp);
    const sock = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.6, 12, 1, true).rotateZ(Math.PI / 2), mat({ map: T.canvasTex(64, 16, (g) => { for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#fff' : '#ff5a10'; g.fillRect(i * 16, 0, 16, 16); } }), side: THREE.DoubleSide }));
    sock.position.set(21.3, 6.6, 22); sh.add(sock);
    // la régie (le « œil » de la réalisatrice) sur la tour de contrôle
    const eye = (this.eye = new THREE.Group());
    eye.position.set(80, 13.2, -47.6);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.14, 12, 40), mat({ color: 0x222, metalness: 0.7, roughness: 0.3 }));
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.88, 32), new THREE.MeshStandardMaterial({ color: 0x050505, emissive: 0xff3030, emissiveIntensity: 0.4 }));
    lens.position.z = 0.02; this.eyeLens = lens;
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.3, 24), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    pupil.position.z = 0.05; this.eyePupil = pupil;
    eye.add(ring, lens, pupil); eye.rotation.y = Math.PI;
    sh.add(eye);
  }

  // le hall du labo d'É.V.A. (murs, salle de contrôle, plafond, néons) : modes course au trou et course de chars
  buildLab() {
    const { hx, hz, wallH } = ARENA;
    const wm = (w) => mat({ map: T.wallTex(w / 3, wallH / 3), roughness: 0.7 });
    const hzm = (w) => mat({ map: T.hazardTex(w / 1.5, 1), roughness: 0.6 });
    const blue = mat({ color: 0x1f4fc4, roughness: 0.5 });
    const wall = (x, z, w, rotY) => {
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, wallH), wm(w)); m.position.y = wallH / 2; m.receiveShadow = true; g.add(m);
      const band = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.9), hzm(w)); band.position.set(0, 0.45, 0.02); g.add(band);
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.35), blue); stripe.position.set(0, 3.0, 0.02); g.add(stripe);
      this.shell.add(g);
      return g;
    };
    const back = wall(0, -hz, hx * 2, 0);
    wall(0, hz, hx * 2, Math.PI);
    wall(-hx, 0, hz * 2, Math.PI / 2);
    wall(hx, 0, hz * 2, -Math.PI / 2);
    // grand texte sur le mur du fond
    const title = new THREE.Mesh(new THREE.PlaneGeometry(26, 1.6), new THREE.MeshBasicMaterial({ map: T.textTex('CENTRE D\'ESSAIS DE SÉCURITÉ PASSIVE', { w: 2048, h: 128, bg: '#e9ecef', fg: '#1f3a8a' }) }));
    title.position.set(6, 4.6, 0.03); back.add(title);
    // salle de contrôle vitrée (avec ÉVA, l'IA du labo)
    // vitre de la salle de contrôle : écrans et silhouettes d'ingénieurs
    const roomTex = T.canvasTex(1024, 222, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0d2446'); gr.addColorStop(1, '#06101f'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9; i++) { g.fillStyle = ['#2be0ff', '#7fffb0', '#ffd21a'][i % 3]; g.globalAlpha = 0.8; g.fillRect(40 + i * 108, 70 + (i % 2) * 14, 70, 44); }
      g.globalAlpha = 1; g.fillStyle = '#020610';
      for (const x of [150, 420, 700, 880]) { g.beginPath(); g.arc(x, 128, 22, 0, 7); g.fill(); g.fillRect(x - 34, 150, 68, 80); }
      g.fillStyle = 'rgba(255,255,255,0.08)'; g.beginPath(); g.moveTo(0, 0); g.lineTo(260, 0); g.lineTo(120, h); g.lineTo(0, h); g.fill();
    });
    const win = new THREE.Mesh(new THREE.PlaneGeometry(12, 2.6), new THREE.MeshBasicMaterial({ map: roomTex }));
    win.position.set(-hx * 0.5 + 7, 6.6, 0.04); back.add(win);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(12.4, 3.0, 0.2), mat({ color: 0x2a2f38 })); frame.position.set(-hx * 0.5 + 7, 6.6, -0.09); back.add(frame);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.6), new THREE.MeshBasicMaterial({ map: T.textTex('SALLE DE CONTRÔLE', { bg: '#1f3a8a', fg: '#fff' }) }));
    sign.position.set(-hx * 0.5 + 7, 8.3, 0.05); back.add(sign);
    // l'« œil » d'ÉVA : un gros anneau lumineux qui pulse quand elle parle
    const eye = (this.eye = new THREE.Group());
    eye.position.set(-hx * 0.5, 6.4, -hz + 0.6);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.16, 12, 48), mat({ color: 0x222, metalness: 0.7, roughness: 0.3 }));
    const lens = new THREE.Mesh(new THREE.CircleGeometry(1.05, 40), new THREE.MeshStandardMaterial({ color: 0x050505, emissive: 0x28e0ff, emissiveIntensity: 0.4 }));
    lens.position.z = 0.02; this.eyeLens = lens;
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.35, 32), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    pupil.position.z = 0.05; this.eyePupil = pupil;
    const evaTxt = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.4), new THREE.MeshBasicMaterial({ map: T.textTex('É.V.A.', { bg: '#e9ecef', fg: '#222' }) }));
    evaTxt.position.y = -1.7;
    eye.add(ring, lens, pupil, evaTxt);
    this.shell.add(eye);
    // plafond
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(hx * 2 + 2, hz * 2 + 2), mat({ color: 0x3a414c, roughness: 0.9 }));
    ceil.rotation.x = Math.PI / 2; ceil.position.y = wallH + 3.6; this.shell.add(ceil);
    for (const [x, z, w, d, ry] of [[0, -hz, hx * 2, 3.6, 0], [0, hz, hx * 2, 3.6, Math.PI], [-hx, 0, hz * 2, 3.6, Math.PI / 2], [hx, 0, hz * 2, 3.6, -Math.PI / 2]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat({ color: 0x4a515c, roughness: 0.9 })); m.position.set(x, wallH + d / 2, z); m.rotation.y = ry; this.shell.add(m);
    }
    // charpente du plafond
    const trussMat = mat({ color: 0x3a3f48, metalness: 0.6, roughness: 0.4 });
    for (let x = -hx; x <= hx; x += 8) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.6, hz * 2), trussMat); b.position.set(x, wallH + 3, 0); this.shell.add(b);
    }
    for (const z of [-hz / 2, hz / 2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, 0.4, 0.4), trussMat); b.position.set(0, wallH + 2.6, z); this.shell.add(b); }
    // rangées de néons au plafond
    const neon = (this.neonMat = new THREE.MeshBasicMaterial({ color: 0xffffff }));
    for (let x = -hx + 4; x <= hx; x += 8) for (let z = -hz + 5; z <= hz - 4; z += 6) {
      const n = new THREE.Mesh(new THREE.BoxGeometry(3, 0.1, 0.35), neon); n.position.set(x, wallH + 2.3, z); this.shell.add(n);
    }
  }

  // projecteurs sur pied et caméras haute vitesse sur trépied
  buildRigs() {
    const dark = mat({ color: 0x23262c, metalness: 0.5, roughness: 0.5 });
    const panel = new THREE.MeshBasicMaterial({ color: 0xfffbe8 });
    const H = HOLE;
    const lightRig = (x, z, rotY) => {
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 5.4, 8), dark); pole.position.y = 2.7; g.add(pole);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 0.12, 12), dark); base.position.y = 0.06; g.add(base);
      const head = new THREE.Group(); head.position.y = 5.6; head.rotation.x = 0.55; g.add(head);
      const box = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 0.3), dark); head.add(box);
      for (let i = 0; i < 6; i++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.55), panel); p.position.set(-0.7 + (i % 3) * 0.7, i < 3 ? 0.33 : -0.33, 0.16); head.add(p); }
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      this.shell.add(g);
      this.colliders.push({ x, y: 2.7, z, hx: 0.5, hy: 2.7, hz: 0.5 });
    };
    const look = (x, z) => Math.atan2(H.x - x, H.z - z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const x = H.x + sx * (H.hx + 4), z = H.z + sz * (H.hz + 5); lightRig(x, z, look(x, z)); }
    // caméras sur trépied
    const camRig = (x, z) => {
      const g = new THREE.Group(); g.position.set(x, 0, z);
      for (let i = 0; i < 3; i++) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.75, 6), dark);
        const a = (i / 3) * Math.PI * 2;
        leg.position.set(Math.sin(a) * 0.32, 0.8, Math.cos(a) * 0.32); leg.rotation.set(Math.cos(a) * 0.38, 0, -Math.sin(a) * 0.38);
        g.add(leg);
      }
      const yaw = new THREE.Group(); yaw.position.y = 1.62; g.add(yaw);
      const pitch = new THREE.Group(); yaw.add(pitch);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.5), mat({ color: 0xe8e8e8, roughness: 0.4 })); pitch.add(body);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.3, 16), mat({ color: 0x111, metalness: 0.8, roughness: 0.2 }));
      lens.rotation.x = Math.PI / 2; lens.position.z = 0.38; pitch.add(lens);
      const glass = new THREE.Mesh(new THREE.CircleGeometry(0.1, 16), mat({ color: 0x113355, metalness: 1, roughness: 0 })); glass.position.z = 0.54; pitch.add(glass);
      const rec = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2020 })); rec.position.set(0.1, 0.17, 0.2); pitch.add(rec);
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      this.shell.add(g);
      this.colliders.push({ x, y: 0.9, z, hx: 0.35, hy: 0.9, hz: 0.35 });
      this.cams.push({ g, yaw, pitch, rec, aimYaw: 0, aimPitch: 0 });
    };
    // Cascades : plus de caméras fixes (il n'y a que l'appareil photo du caméraman)
    if (ARENA.mode !== 'aero') for (const [x, z] of [[H.hx + 1.5, -H.hz - 1.5], [H.hx + 1.5, H.hz + 1.5], [-H.hx - 1.5, -H.hz - 1.5], [-H.hx - 1.5, H.hz + 1.5], [-H.hx - 3, 0]]) camRig(H.x + x, H.z + z);
  }

  // écran géant : numéro d'essai, chrono, voitures
  buildScreen() {
    const c = (this.screenCanvas = document.createElement('canvas')); c.width = 1024; c.height = 512;
    const tex = (this.screenTex = new THREE.CanvasTexture(c)); tex.colorSpace = THREE.SRGBColorSpace;
    const g = (this.screenGroup = new THREE.Group()); if (ARENA.mode === 'aero') { g.position.set(60, 6.5, -50); g.rotation.y = Math.PI; } else { g.position.set(ARENA.hx * 0.35, 6.5, -ARENA.hz + 0.6); }
    for (const x of [-5, 5]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6.5, 0.3), mat({ color: 0x333 })); leg.position.set(x, -3.25, -0.3); g.add(leg); }
    const frame = new THREE.Mesh(new THREE.BoxGeometry(12.6, 6.6, 0.3), mat({ color: 0x15171b })); g.add(frame);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(12, 6), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); scr.position.z = 0.16; g.add(scr);
    this.shell.add(g);
    // deuxième écran sur le mur de gauche (visible en allant vers le trou)
    if (ARENA.mode === 'aero') { const g2 = g.clone(); g2.position.set(-50, 6.5, -50); this.shell.add(g2); }
    this.drawScreen({ title: 'EN ATTENTE', timer: '--:--', cars: '', note: 'Préparez la cascade.' });
  }

  drawScreen({ title, timer, cars, note, color = '#ffd21a' }) {
    const key = title + timer + cars + note + color;
    if (key === this.screenKey) return;
    this.screenKey = key;
    const g = this.screenCanvas.getContext('2d'), W = 1024, H = 512;
    g.fillStyle = '#05080c'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#0d2340'; g.fillRect(0, 0, W, 90);
    g.fillStyle = '#fff'; g.font = '900 52px Arial'; g.textAlign = 'left'; g.fillText(title, 30, 65);
    g.fillStyle = '#ff3030'; g.beginPath(); g.arc(W - 50, 45, 16, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.font = '700 30px Arial'; g.textAlign = 'right'; g.fillText('REC', W - 80, 56);
    g.fillStyle = color; g.font = '900 210px monospace'; g.textAlign = 'center'; g.fillText(timer, W / 2, 300);
    g.fillStyle = '#7fd4ff'; g.font = '800 48px Arial'; g.fillText(cars, W / 2, 380);
    g.fillStyle = '#aab'; g.font = '600 34px Arial'; g.fillText(note, W / 2, 460);
    this.screenTex.needsUpdate = true;
  }

  // gros bouton rouge « recommencer l'essai », sur un pupitre près du départ
  buildResetButton() {
    const { x, z } = RESET_BUTTON;
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = -Math.PI / 2;
    const ped = new THREE.Mesh(new RoundedBoxGeometry(0.8, 1.05, 0.6, 2, 0.06), mat({ map: T.hazardTex(1, 1.5), roughness: 0.6 })); ped.position.y = 0.52; g.add(ped);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.08, 0.66), mat({ color: 0x222 })); top.position.y = 1.08; g.add(top);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.06, 24), mat({ color: 0xffd21a })); ring.position.y = 1.14; g.add(ring);
    this.resetCap = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat({ color: 0xe01515, emissive: 0x900000, emissiveIntensity: 0.6, roughness: 0.3 }));
    this.resetCap.position.y = 1.15; g.add(this.resetCap);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), new THREE.MeshBasicMaterial({ map: T.textTex(['RECOMMENCER', 'LE NIVEAU'], { w: 512, h: 160, bg: '#d11', fg: '#fff', border: '#ffd21a' }) }));
    sign.position.set(0, 1.9, 0); g.add(sign);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 6), mat({ color: 0x222 })); pole.position.set(0, 1.45, -0.2); g.add(pole);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.shell.add(g);
    this.colliders.push({ x, y: 0.55, z, hx: 0.35, hy: 0.55, hz: 0.45 });
    this.pressT = 0;
  }
  pressReset() { this.pressT = 0.3; }

  // salle éteinte (niveau « panne de courant »)
  setDark(dark) {
    if (this.dark === dark) return;
    this.dark = dark;
    this.sun.visible = ARENA.mode !== 'cathedrale'; for (const sp of this.spots) sp.visible = this.sun.visible; // même éteinte, une lampe coûte à chaque pixel
    if (ARENA.mode === 'cathedrale') { // nuit éternelle sous la roche : presque rien en dehors des lampes
      this.hemi.intensity = 3; this.hemi.color.setHex(0x57526a); this.hemi.groundColor.setHex(0x3a2c22); // le « sol » de l'hémisphère éclaire la voûte (reflet des bougies)
      this.sun.intensity = 0; for (const sp of this.spots) sp.intensity = 0;
      this.scene.background.setHex(this.skyHex); this.scene.fog.color.setHex(this.skyHex);
      return;
    }
    const night = ARENA.mode === 'champs';
    this.hemi.intensity = dark ? 0.06 : night ? 0.9 : 1.35;
    this.hemi.color.setHex(night ? 0x5a6fa8 : 0xdcecff); this.hemi.groundColor.setHex(night ? 0x1c1a12 : 0x5a6a40);
    this.sun.intensity = dark ? 0.08 : night ? 1.1 : 2.6;
    this.sun.color.setHex(night ? 0xa8bcff : 0xfff1dc);
    for (const sp of this.spots) sp.intensity = dark || night ? 0 : 260;
    this.pitGlow.intensity = dark ? 6 : 30;
    this.neonMat.color.setHex(dark ? 0xffd890 : 0xcfcfcf);
    this.scene.background.setHex(dark ? 0x05070c : this.skyHex ?? SKY); this.scene.fog.color.setHex(dark ? 0x05070c : this.skyHex ?? SKY);
    for (const b of this.beacons) b.visible = !dark;
  }

  // obstacles du niveau
  buildLevel(lvl) {
    setArenaMode(lvl.arena || 'aero');
    if (this.mode !== ARENA.mode) this.buildShell();
    for (const o of [...this.levelGroup.children]) { this.levelGroup.remove(o); o.traverse?.((m) => m.geometry?.dispose()); }
    this.colliders = this.colliders.filter((c) => !c.level);
    this.walk = [];
    const conc = mat({ map: T.concreteTex(2, 1), roughness: 0.9 });
    const red = mat({ color: 0xd8262a, roughness: 0.6 });
    const white = mat({ color: 0xf2f2f2, roughness: 0.6 });
    const yb = mat({ map: T.hazardTex(1, 2), roughness: 0.5 });
    // zone interdite aux mannequins : sol hachuré rouge + rideau laser sur les bords
    // sol en glace : grandes plaques bleutées brillantes (pas sur le trou)
    if (lvl.ice) {
      const ice = mat({ color: 0x8fd4ff, roughness: 0.03, metalness: 0.2, transparent: true, opacity: 0.8 });
      const H = HOLE, A = ARENA;
      for (const [x0, x1, z0, z1] of [[H.x + H.hx, A.hx, -A.hz, A.hz], [-A.hx, H.x - H.hx, -A.hz, A.hz], [H.x - H.hx, H.x + H.hx, -A.hz, H.z - H.hz], [H.x - H.hx, H.x + H.hx, H.z + H.hz, A.hz]]) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), ice);
        m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, 0.015, (z0 + z1) / 2); m.receiveShadow = true; this.levelGroup.add(m);
      }
    }
    // course de chars : bornes dorées au bout de l'île centrale (comme les « metae » des cirques romains) et obélisques
    if (lvl.arena === 'ring') {
      const gold = mat({ color: 0xd8a72a, roughness: 0.35, metalness: 0.6 }), stone = mat({ color: 0xcfc6b0, roughness: 0.8 });
      for (const sx of [-1, 1]) {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 1.2, 20), stone); base.position.set(sx * (RING.sx - 4), 0.6, 0); this.levelGroup.add(base);
        for (const dz of [-1.6, 0, 1.6]) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.9, 6.5, 14), gold); c.position.set(sx * (RING.sx - 4), 4.4, dz); c.castShadow = true; this.levelGroup.add(c); }
        const ob = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.3, 11, 4), stone); ob.position.set(sx * 20, 5.5, 0); ob.rotation.y = Math.PI / 4; ob.castShadow = true; this.levelGroup.add(ob);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.72, 1.4, 4), gold); tip.position.set(sx * 20, 11.7, 0); tip.rotation.y = Math.PI / 4; this.levelGroup.add(tip);
      }
    }
    // ligne de départ en damier (course de chars)
    if (lvl.startLine) {
      const S = lvl.startLine, len = Math.abs(S.z1 - S.z0);
      const chk = T.canvasTex(64, 64, (g, s) => { for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#f4f4f4'; g.fillRect(i * 8, j * 8, 8, 8); } }, { repeat: [1, len / 3] });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3, len), mat({ map: chk, roughness: 0.7 }));
      m.rotation.x = -Math.PI / 2; m.position.set(S.x, 0.02, (S.z0 + S.z1) / 2); m.receiveShadow = true; this.levelGroup.add(m);
    }
    if (lvl.zone) {
      const Z = lvl.zone, w = Z.x1 - Z.x0, d = Z.z1 - Z.z0;
      const stripes = T.canvasTex(128, 128, (g, s) => {
        g.clearRect(0, 0, s, s); g.fillStyle = 'rgba(255,30,30,0.28)';
        for (let i = -2; i < 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64 + 24, 0); g.lineTo(i * 64 + 24 + 128, 128); g.lineTo(i * 64 + 128, 128); g.fill(); }
      }, { repeat: [w / 2, d / 2] });
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: stripes, transparent: true, depthWrite: false }));
      floor.rotation.x = -Math.PI / 2; floor.position.set((Z.x0 + Z.x1) / 2, 0.02, (Z.z0 + Z.z1) / 2); this.levelGroup.add(floor);
      const laser = new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
      const line = new THREE.MeshBasicMaterial({ color: 0xff3030 });
      const edge = (x, z, len, rotY) => {
        const c = new THREE.Mesh(new THREE.PlaneGeometry(len, 2.2), laser); c.position.set(x, 1.1, z); c.rotation.y = rotY; this.levelGroup.add(c);
        const l = new THREE.Mesh(new THREE.BoxGeometry(len, 0.04, 0.25), line); l.position.set(x, 0.03, z); l.rotation.y = rotY; this.levelGroup.add(l);
      };
      if (Z.foot) edge(Z.x0, (Z.z0 + Z.z1) / 2, d, Math.PI / 2);
      if (Z.x1 < ARENA.hx) edge(Z.x1, (Z.z0 + Z.z1) / 2, d, Math.PI / 2);
      if (Z.z0 > -ARENA.hz) edge((Z.x0 + Z.x1) / 2, Z.z0, w, 0);
      if (Z.z1 < ARENA.hz) edge((Z.x0 + Z.x1) / 2, Z.z1, w, 0);
      const txt = new THREE.Mesh(new THREE.PlaneGeometry(14, 1.6), new THREE.MeshBasicMaterial({ map: T.textTex(Z.foot ? 'INTERDIT À PIED · VOITURES OK' : 'ZONE INTERDITE AUX MANNEQUINS', { w: 1024, h: 110, bg: '#d11', fg: '#fff' }), transparent: true, opacity: 0.9 }));
      txt.rotation.set(-Math.PI / 2, 0, Math.PI / 2); txt.position.set(Z.foot ? Z.x0 + 1.6 : Z.x1 - 1.6, 0.03, (Z.z0 + Z.z1) / 2); this.levelGroup.add(txt);
      // pas de mur : un mannequin peut y entrer… et se fait griller par le laser (voir game.js)
      if (false) this.colliders.push({ kind: 'zone', x: (Z.x0 + Z.x1) / 2, y: 1.5, z: (Z.z0 + Z.z1) / 2, hx: w / 2, hy: 1.5, hz: d / 2, level: true, zone: true });
    }
    for (const b of lvl.boxes) {
      const g = new THREE.Group(); g.position.set(b.x, b.y, b.z); g.rotation.set(0, b.rotY || 0, b.rotZ || 0, 'YZX');
      if (['house', 'barn', 'shed', 'silo', 'bale', 'pole', 'tree'].includes(b.kind)) {
        this.farmMesh(b, g);
      } else if (b.kind === 'barrier') {
        // séparateur en béton (style « GBA ») avec bandes rouges et blanches
        // une seule boîte texturée (la bande se répète tous les 2 m) : léger, même sur téléphone
        const geo = new THREE.BoxGeometry(b.hx * 2, b.hy * 2, b.hz * 2);
        const uv = geo.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * b.hx);
        g.add(new THREE.Mesh(geo, this.barrierMat ||= mat({ map: Object.assign(T.barrierTex(), { wrapS: THREE.RepeatWrapping }), roughness: 0.8 })));
      } else if (b.kind === 'passe') {
        // passage bas : mur de béton suspendu, fente de 50 cm au ras du sol, bord inférieur jaune et noir
        g.add(new THREE.Mesh(new THREE.BoxGeometry(b.hx * 2, b.hy * 2, b.hz * 2), mat({ map: T.concreteTex(Math.max(1, b.hz), Math.max(1, b.hy)), roughness: 0.9 })));
        const edgeB = new THREE.Mesh(new THREE.BoxGeometry(b.hx * 2 + 0.04, 0.3, b.hz * 2), mat({ map: T.hazardTex(40, 1), roughness: 0.6 })); edgeB.position.y = -b.hy + 0.15; g.add(edgeB);
        for (const sz of [-1, 0, 1]) {
          const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.1), new THREE.MeshBasicMaterial({ map: T.textTex(['HAUTEUR', '50 cm'], { w: 300, h: 110, bg: '#fff', fg: '#c00', border: '#c00' }) }));
          sign.position.set(b.hx + 0.03, -b.hy + 1.2, sz * 14); sign.rotation.y = Math.PI / 2; g.add(sign);
        }
        // poteaux de soutien tous les 8 m (la fente reste libre entre eux)
      } else if (b.kind === 'bollard') {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(b.hx, b.hx, b.hy * 2, 14), yb); g.add(m);
      } else if (b.kind === 'ramp') {
        const m = new THREE.Mesh(new THREE.BoxGeometry(b.hx * 2, b.hy * 2, b.hz * 2), mat({ map: T.hazardTex(4, 3), roughness: 0.6 }));
        g.add(m); this.walk.push(m);
      } else {
        const m = new THREE.Mesh(new RoundedBoxGeometry(b.hx * 2, b.hy * 2, b.hz * 2, 2, 0.06), mat({ map: T.concreteTex(Math.max(1, b.hx), Math.max(1, b.hy)), roughness: 0.9 }));
        g.add(m);
        // bande jaune et noire en haut
        const band = new THREE.Mesh(new THREE.BoxGeometry(b.hx * 2 + 0.02, 0.25, b.hz * 2 + 0.02), yb); band.position.y = b.hy - 0.2; g.add(band);
      }
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.levelGroup.add(g);
      g.updateMatrixWorld(true);
      if (b.kind !== 'ramp') this.colliders.push({ ...b, level: true });
    }
  }

  update(dt, t, carPositions, speaking, camera) {
    this.cath?.update(dt, t, camera, this.cathSound, this.scene.userData.bufH);
    if (this.focus) {
      const f = this.focus;
      this.sun.position.set(f.x + 30, 60, f.z + 20); this.sun.target.position.set(f.x, 0, f.z); this.sun.target.updateMatrixWorld();
    }
    // les caméras visent la voiture la plus proche
    for (const c of this.cams) {
      let best = null, bd = 1e9;
      for (const p of carPositions) { const d = (p.x - c.g.position.x) ** 2 + (p.z - c.g.position.z) ** 2; if (d < bd) { bd = d; best = p; } }
      if (best) {
        const dx = best.x - c.g.position.x, dz = best.z - c.g.position.z;
        c.aimYaw = Math.atan2(dx, dz);
        c.aimPitch = -Math.atan2(1.62 - best.y, Math.sqrt(dx * dx + dz * dz));
      }
      let dy = c.aimYaw - c.yaw.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      c.yaw.rotation.y += dy * Math.min(1, dt * 4);
      c.pitch.rotation.x += (c.aimPitch - c.pitch.rotation.x) * Math.min(1, dt * 4);
      c.rec.visible = Math.sin(t * 5) > -0.3;
    }
    for (let i = 0; i < this.beacons.length; i++) this.beacons[i].rotation.y = t * 4 + i;
    // bouton enfoncé
    this.pressT = Math.max(0, (this.pressT || 0) - dt);
    if (this.resetCap) { this.resetCap.position.y = this.pressT > 0 ? 1.1 : 1.15; this.resetCap.material.emissiveIntensity = 0.5 + Math.abs(Math.sin(t * 3)) * 0.7; }
    // ÉVA pulse quand elle parle
    const k = speaking ? 0.6 + Math.abs(Math.sin(t * 13)) * 1.6 : 0.4 + Math.sin(t * 1.5) * 0.08;
    this.eyeLens.material.emissiveIntensity = k;
    this.eyePupil.scale.setScalar(speaking ? 0.8 + Math.abs(Math.sin(t * 9)) * 0.5 : 1);
  }
}
