// Le décor du labo d'essais : sol, fosse, murs, projecteurs, caméras sur trépied, écran géant,
// et les obstacles de chaque niveau.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ARENA, HOLE, baseBoxes, RESET_BUTTON, setArenaMode } from './levels.js';
import * as T from './textures.js';

const mat = (o) => new THREE.MeshStandardMaterial(o);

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
    this.buildFloor();
    this.buildWalls();
    this.buildRigs();
    this.buildScreen();
    this.buildResetButton();
    for (const b of baseBoxes()) if (b.kind === 'wall' || b.kind === 'pit') this.colliders.push(b);
    const { hx, hz } = ARENA, c = this.sun.shadow.camera;
    c.left = -hx - 2; c.right = hx + 2; c.top = hz + 2; c.bottom = -hz - 2; c.far = 120; c.updateProjectionMatrix();
    this.sun.position.set(8, 40, 12);
    this.spots.forEach((sp, i) => { sp.position.set(HOLE.x + 10, 13, i ? 10 : -10); sp.target.position.set(HOLE.x, 0, HOLE.z); });
    this.screenKey = null;
    this.setDark(!!dark);
  }

  buildLights() {
    const s = this.scene;
    s.background = new THREE.Color(0x1b2028);
    s.add((this.hemi = new THREE.HemisphereLight(0xeef4ff, 0x6a6f78, 1.25)));
    const sun = (this.sun = new THREE.DirectionalLight(0xffffff, 2.1));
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
      sp.position.set(HOLE.x + 10, 13, z); sp.target.position.set(HOLE.x, 0, HOLE.z);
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
    const floor = new THREE.Mesh(geo, mat({ map: T.floorTex(hx, hz, H), roughness: 0.55, metalness: 0.05 }));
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
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(7, 2.2), new THREE.MeshBasicMaterial({ map: T.textTex(['▼  LE TROU  ▼'], { w: 1024, h: 320, bg: '#ffc61a', fg: '#111', border: '#111' }), side: THREE.DoubleSide }));
    banner.position.set(H.x, 8.6, H.z); banner.rotation.y = Math.PI / 2; this.shell.add(banner);
    for (const z of [-3, 3]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 3.4, 4), mat({ color: 0x222 })); c.position.set(H.x, 11.4, H.z + z); this.shell.add(c); }
    // lumière qui monte du trou (ambiance)
    const glow = (this.pitGlow = new THREE.PointLight(0x6aa8ff, 30, 12, 1.5)); glow.position.set(H.x, -3, H.z); this.shell.add(glow);
  }

  buildWalls() {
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
    win.position.set(-14, 6.6, 0.04); back.add(win);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(12.4, 3.0, 0.2), mat({ color: 0x2a2f38 })); frame.position.set(-14, 6.6, -0.09); back.add(frame);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.6), new THREE.MeshBasicMaterial({ map: T.textTex('SALLE DE CONTRÔLE', { bg: '#1f3a8a', fg: '#fff' }) }));
    sign.position.set(-14, 8.3, 0.05); back.add(sign);
    // l'« œil » d'ÉVA : un gros anneau lumineux qui pulse quand elle parle
    const eye = (this.eye = new THREE.Group());
    eye.position.set(ARENA.mode === 'lab' ? -21 : -30, 6.4, -hz + 0.6);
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
    for (const [x, z] of [[H.x + 9, -11], [H.x + 9, 11], [H.x - 9, -11], [H.x - 9, 11]]) lightRig(x, z, look(x, z));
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
    for (const [x, z] of [[H.x + 6, -7.5], [H.x + 6, 7.5], [H.x - 2, -8], [H.x - 2, 8], [H.x - 8, 0], ...(ARENA.mode === 'lab' ? [[6, -16], [6, 16], [20, -18]] : [])]) camRig(x, z);
  }

  // écran géant : numéro d'essai, chrono, voitures
  buildScreen() {
    const c = (this.screenCanvas = document.createElement('canvas')); c.width = 1024; c.height = 512;
    const tex = (this.screenTex = new THREE.CanvasTexture(c)); tex.colorSpace = THREE.SRGBColorSpace;
    const g = new THREE.Group(); g.position.set(ARENA.hx - 0.2, 5.4, 0); g.rotation.y = -Math.PI / 2;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(12.6, 6.6, 0.3), mat({ color: 0x15171b })); g.add(frame);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(12, 6), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); scr.position.z = 0.16; g.add(scr);
    this.shell.add(g);
    // deuxième écran sur le mur de gauche (visible en allant vers le trou)
    const g2 = g.clone(); g2.position.set(-ARENA.hx + 0.2, 5.4, 0); g2.rotation.y = Math.PI / 2; this.shell.add(g2);
    this.drawScreen({ title: 'EN ATTENTE', timer: '--:--', cars: '', note: 'Mettez la voiture dans le trou.' });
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
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), new THREE.MeshBasicMaterial({ map: T.textTex(['RECOMMENCER', 'L\'ESSAI'], { w: 512, h: 160, bg: '#d11', fg: '#fff', border: '#ffd21a' }) }));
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
    this.hemi.intensity = dark ? 0.04 : 1.25;
    this.sun.intensity = dark ? 0 : 2.1;
    for (const sp of this.spots) sp.intensity = dark ? 0 : 260;
    this.pitGlow.intensity = dark ? 6 : 30;
    this.neonMat.color.setHex(dark ? 0x111111 : 0xffffff);
    this.scene.background.setHex(dark ? 0x020304 : 0x1b2028);
    for (const b of this.beacons) b.visible = !dark;
  }

  // obstacles du niveau
  buildLevel(lvl) {
    setArenaMode(lvl.arena || 'lab');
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
      if (b.kind === 'barrier') {
        // séparateur en béton (style « GBA ») avec bandes rouges et blanches
        const base = new THREE.Mesh(new RoundedBoxGeometry(b.hx * 2, b.hy * 2, b.hz * 2, 2, 0.08), conc); g.add(base);
        const n = Math.max(2, Math.round(b.hx * 2 / 1));
        for (let i = 0; i < n; i++) {
          const s = new THREE.Mesh(new THREE.BoxGeometry(b.hx * 2 / n, 0.22, b.hz * 2 + 0.02), i % 2 ? red : white);
          s.position.set(-b.hx + (i + 0.5) * (b.hx * 2 / n), 0.2, 0); g.add(s);
        }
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

  update(dt, t, carPositions, speaking) {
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
