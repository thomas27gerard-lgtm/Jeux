// La voiture d'essai affichée : caisse profilée (passages de roue, capot plongeant, coffre), habitacle vitré
// qu'on voit de l'intérieur, jantes à bâtons, pneus arrondis, feux, cibles de crash test, panneau de panne.
// Elle se cabosse : tôle enfoncée par zone, capot qui saute, pare-chocs qui pend, pare-brise fissuré, fumée.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CAR, VEH } from './physics.js';
import { typedV, CAR_TYPES } from './cartypes.js';
import { CAR_COLORS, PANNES } from './levels.js';
import * as T from './textures.js';
import { canvasTex } from './textures.js';

const mat = (o) => new THREE.MeshStandardMaterial(o);
const W = 1.74; // largeur de la caisse (sans les arrondis)
const BELT = 0.62; // haut des portières
const ROOF = 1.07;

// fissures du pare-brise (dessinées une fois)
function crackTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 1.4;
  const cx = 150, cy = 110;
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 16; i++) {
    let a = (i / 16) * Math.PI * 2 + rnd() * 0.3, x = cx, y = cy;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 6; k++) { a += (rnd() - 0.5) * 0.6; const l = 12 + rnd() * 26; x += Math.cos(a) * l; y += Math.sin(a) * l; g.lineTo(x, y); }
    g.stroke();
  }
  for (const r of [14, 30, 52]) { g.beginPath(); for (let i = 0; i <= 20; i++) { const a = (i / 20) * Math.PI * 2; const rr = r * (0.8 + rnd() * 0.4); g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

let shared = null;
function sharedMats() {
  if (shared) return shared;
  const target = T.targetTex();
  const R = CAR.wheelR;
  // pneu : profil arrondi tourné autour de l'axe (LatheGeometry), puis couché sur l'axe x
  const prof = [];
  const hw = 0.13, rIn = R * 0.66, rr = 0.07;
  prof.push(new THREE.Vector2(rIn, -hw));
  for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + (i / 6) * (Math.PI / 2); prof.push(new THREE.Vector2(R - rr + Math.cos(a) * rr, -hw + rr + Math.sin(a) * rr)); }
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * (Math.PI / 2); prof.push(new THREE.Vector2(R - rr + Math.cos(a) * rr, hw - rr + Math.sin(a) * rr)); }
  prof.push(new THREE.Vector2(rIn, hw));
  const tireGeo = new THREE.LatheGeometry(prof, 28); tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(R * 0.66, R * 0.66, 0.2, 24, 1, true); rimGeo.rotateZ(Math.PI / 2);
  const discGeo = new THREE.CircleGeometry(R * 0.64, 24);
  const spokeGeo = new THREE.BoxGeometry(0.035, R * 0.58, 0.07);
  spokeGeo.translate(0, R * 0.3, 0);
  shared = {
    tire: mat({ color: 0x161616, roughness: 0.92 }),
    rim: mat({ color: 0xd3d6dc, metalness: 0.85, roughness: 0.28 }),
    rimDark: mat({ color: 0x2b2d31, metalness: 0.6, roughness: 0.5 }),
    black: mat({ color: 0x141518, roughness: 0.65 }),
    plastic: mat({ color: 0x1e2024, roughness: 0.8 }),
    chrome: mat({ color: 0xe8e8e8, metalness: 1, roughness: 0.18 }),
    interior: mat({ color: 0x2a2c31, roughness: 0.9 }),
    seat: mat({ color: 0x3d3f46, roughness: 0.95 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x9cc8ff, transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0.5, side: THREE.DoubleSide, depthWrite: false }),
    cracked: new THREE.MeshStandardMaterial({ color: 0xcfe4ff, map: crackTex(), transparent: true, opacity: 0.55, roughness: 0.2, side: THREE.DoubleSide, depthWrite: false }),
    target: new THREE.MeshBasicMaterial({ map: target, transparent: true, alphaTest: 0.5 }),
    hub: new THREE.MeshStandardMaterial({ map: target, roughness: 0.5 }),
    plate: new THREE.MeshBasicMaterial({ map: T.textTex('ESSAI', { w: 256, h: 64, bg: '#fff', fg: '#111' }) }),
    tireGeo, rimGeo, discGeo, spokeGeo, hubGeo: new THREE.CircleGeometry(R * 0.26, 20),
    archGeo: new THREE.TorusGeometry(0.47, 0.05, 6, 20, Math.PI * 1.06),
  };
  return shared;
}

// profil de la caisse vu de côté (z vers l'avant, y en haut), passages de roue découpés
function bodyShape() {
  const [wf, wr] = [CAR.wheels[0][2], CAR.wheels[2][2]];
  const wy = -0.34, ar = 0.47, bot = -0.27;
  const s = new THREE.Shape();
  const arch = (zc) => {
    const a0 = Math.asin((bot - wy) / ar); // là où l'arc rejoint le bas de caisse
    // de l'arrière (angle π - a0) vers l'avant (angle a0), par le haut
    const n = 14;
    for (let i = 0; i <= n; i++) {
      const a = Math.PI - a0 - (i / n) * (Math.PI - 2 * a0);
      s.lineTo(zc + Math.cos(a) * ar, wy + Math.sin(a) * ar);
    }
  };
  s.moveTo(-1.86, bot);
  arch(wr);
  s.lineTo(wf - ar - 0.02, bot);
  arch(wf);
  s.lineTo(1.84, bot);
  s.quadraticCurveTo(2.02, bot + 0.02, 2.07, -0.08);   // lèvre avant
  s.quadraticCurveTo(2.11, 0.1, 2.03, 0.2);            // face avant
  s.quadraticCurveTo(1.85, 0.3, 1.55, 0.34);            // nez -> capot
  s.quadraticCurveTo(1.15, 0.39, 0.86, 0.43);           // capot plongeant
  s.lineTo(0.8, 0.34); s.lineTo(-1.32, 0.34);            // plancher de l'habitacle (caché par les portières)
  s.lineTo(-1.42, 0.49);
  s.quadraticCurveTo(-1.5, 0.5, -1.62, 0.5);            // coffre
  s.quadraticCurveTo(-1.98, 0.49, -2.05, 0.34);
  s.quadraticCurveTo(-2.1, 0.12, -2.06, -0.08);         // face arrière
  s.quadraticCurveTo(-2.0, bot + 0.02, -1.86, bot);
  return s;
}

function noise3(x, y, z) { const v = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return v - Math.floor(v); }
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export class CarMesh {
  constructor(scene, spec, id) {
    const S = sharedMats();
    this.id = id; this.spec = spec;
    this.kind = 'car'; this.V = typedV(spec.type); this.T = CAR_TYPES[spec.type] || null;
    this.pannes = spec.pannes || [];
    const g = (this.group = new THREE.Group());
    const color = spec.hex ?? CAR_COLORS[spec.color % CAR_COLORS.length];
    const paint = (this.paint = mat({ color, roughness: 0.32, metalness: 0.35 }));

    // --- caisse extrudée ---
    const geo = new THREE.ExtrudeGeometry(bodyShape(), { depth: W, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.07, bevelSegments: 3, curveSegments: 10, steps: 6 });
    geo.translate(0, 0, -W / 2); geo.rotateY(-Math.PI / 2);
    // la face extrudée est le long de x : on remet z vers l'avant
    geo.computeVertexNormals();
    this.bodyGeo = geo; this.bodyBase = geo.attributes.position.array.slice();
    const body = (this.body = new THREE.Mesh(geo, paint)); g.add(body);
    // bas de caisse et passages de roue en plastique noir
    for (const z of [CAR.wheels[0][2], CAR.wheels[2][2]]) for (const sx of [-1, 1]) {
      const a = new THREE.Mesh(S.archGeo, S.plastic); a.rotation.set(0, Math.PI / 2, -0.03 * Math.PI); a.position.set(sx * (W / 2 + 0.06), -0.34, z); g.add(a);
    }
    for (const sx of [-1, 1]) { const sill = new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.1, 1.55, 2, 0.03), S.plastic); sill.position.set(sx * (W / 2 + 0.07), -0.22, -0.0); g.add(sill); }

    // --- intérieur ---
    const floorIn = new THREE.Mesh(new THREE.PlaneGeometry(1.62, 2.15), S.interior);
    floorIn.rotation.x = -Math.PI / 2; floorIn.position.set(0, 0.418, -0.25); g.add(floorIn);
    const dash = new THREE.Mesh(new RoundedBoxGeometry(1.64, 0.2, 0.42, 3, 0.08), S.interior); dash.position.set(0, 0.5, 0.74); g.add(dash);
    // compte-tours avec aiguille
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.085, 24), new THREE.MeshBasicMaterial({ color: 0x0b1a24 }));
    dial.position.set(0.0, 0.615, 0.6); dial.rotation.set(0.6, Math.PI, 0); g.add(dial);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.075, 0.087, 24, 1, -0.6, Math.PI * 1.7), new THREE.MeshBasicMaterial({ color: 0x40e0ff }));
    ring.position.copy(dial.position).add(new THREE.Vector3(0, 0.001, -0.001)); ring.rotation.set(0.6, Math.PI, 0); g.add(ring);
    const red = new THREE.Mesh(new THREE.RingGeometry(0.075, 0.087, 8, 1, -0.6, 0.5), new THREE.MeshBasicMaterial({ color: 0xff3030 }));
    red.position.copy(ring.position).add(new THREE.Vector3(0, 0.001, -0.001)); red.rotation.set(0.6, Math.PI, 0); g.add(red);
    const needle = (this.needle = new THREE.Group()); needle.position.copy(dial.position).add(new THREE.Vector3(0, 0.003, -0.003)); needle.rotation.set(0.6, Math.PI, 0);
    const nm = new THREE.Mesh(new THREE.PlaneGeometry(0.01, 0.075), new THREE.MeshBasicMaterial({ color: 0xffb020 })); nm.position.y = 0.03; needle.add(nm); g.add(needle);
    // volant
    const wheelPivot = (this.steeringWheel = new THREE.Group());
    wheelPivot.position.set(0.42, 0.5, 0.45); wheelPivot.rotation.x = -0.75;
    wheelPivot.add(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 8, 24), S.black));
    wheelPivot.add(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.03), S.black));
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12), mat({ color: 0xffd21a })); pad.rotation.x = Math.PI / 2; wheelPivot.add(pad);
    g.add(wheelPivot);
    if (spec.ecole) {
      const w2 = (this.steeringWheel2 = wheelPivot.clone()); w2.position.x = -0.42; g.add(w2);
    }
    for (const [x, , z] of CAR.seats) {
      const back = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.62, 0.12, 2, 0.04), S.seat); back.position.set(x, 0.32, z - 0.3); back.rotation.x = -0.12; g.add(back);
      const head = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.18, 0.1, 2, 0.04), S.seat); head.position.set(x, 0.74, z - 0.34); g.add(head);
    }
    // portières (on ne voit pas le sol à travers depuis l'intérieur)
    this.doors = [];
    for (const sx of [-1, 1]) {
      const d = new THREE.Mesh(new RoundedBoxGeometry(0.1, BELT - 0.42, 2.25, 2, 0.04), paint); d.position.set(sx * (W / 2 + 0.02), (BELT + 0.42) / 2, -0.28); g.add(d);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 2.1), S.interior); trim.position.set(sx * (W / 2 - 0.06), BELT - 0.06, -0.28); g.add(trim);
      const handle = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.035, 0.16, 1, 0.012), S.chrome); handle.position.set(sx * (W / 2 + 0.09), 0.38, 0.12); g.add(handle);
      const mirror = new THREE.Mesh(new RoundedBoxGeometry(0.13, 0.08, 0.06, 2, 0.025), paint); mirror.position.set(sx * (W / 2 + 0.1), BELT + 0.03, 0.78); g.add(mirror);
      this.doors.push({ d, trim, handle, mirror, sx });
    }

    // --- habitacle (montants, toit, vitres) : il s'écrase si on retombe sur le toit ---
    const gh = (this.greenhouse = new THREE.Group()); gh.position.y = BELT; g.add(gh);
    const yb = 0, yr = ROOF - BELT;
    const strut = (a, b, w = 0.07) => {
      const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B);
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, len, w * 1.2), paint);
      m.position.copy(A).add(B).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
      gh.add(m); return m;
    };
    const zA = 0.84, zR = 0.1, zRb = -0.98, zC = -1.42, xb = W / 2 - 0.02, xr = W / 2 - 0.1;
    for (const sx of [-1, 1]) {
      strut([sx * xb, yb, zA], [sx * xr, yr, zR]);
      strut([sx * xb, yb, -0.36], [sx * xr, yr, -0.36], 0.08);
      strut([sx * xr, yr, zRb], [sx * xb, yb, zC], 0.1);
    }
    const roof = new THREE.Mesh(new RoundedBoxGeometry(xr * 2 + 0.1, 0.07, zR - zRb + 0.12, 2, 0.03), paint); roof.position.set(0, yr, (zR + zRb) / 2); gh.add(roof);
    const quad = (pts, material) => {
      const geoQ = new THREE.BufferGeometry();
      const p = pts.flat();
      geoQ.setAttribute('position', new THREE.Float32BufferAttribute([...p.slice(0, 9), ...p.slice(0, 3), ...p.slice(6, 12)], 3));
      geoQ.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
      geoQ.computeVertexNormals();
      const m = new THREE.Mesh(geoQ, material); m.renderOrder = 2; gh.add(m); return m;
    };
    this.windshield = quad([[xb, yb, zA], [-xb, yb, zA], [-xr, yr, zR], [xr, yr, zR]], S.glass);
    quad([[-xb, yb, zC], [xb, yb, zC], [xr, yr, zRb], [-xr, yr, zRb]], S.glass);
    this.sideGlass = [];
    for (const sx of [-1, 1]) {
      this.sideGlass.push(quad([[sx * xb, yb, zA], [sx * xb, yb, -0.36], [sx * xr, yr, -0.36], [sx * xr, yr, zR]], S.glass));
      this.sideGlass.push(quad([[sx * xb, yb, -0.36], [sx * xb, yb, zC], [sx * xr, yr, zRb], [sx * xr, yr, -0.36]], S.glass));
    }
    if (spec.ecole) {
      const sign = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.26, 0.3, 2, 0.06), mat({ color: 0x1a4fd6 }));
      sign.position.set(0, yr + 0.16, -0.4); gh.add(sign);
      const big = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.22), new THREE.MeshBasicMaterial({ map: T.textTex('AUTO-ÉCOLE', { w: 256, h: 64, bg: '#1a4fd6', fg: '#fff' }) }));
      for (const sz of [1, -1]) { const m = big.clone(); m.position.set(0, yr + 0.16, -0.4 + sz * 0.152); if (sz < 0) m.rotation.y = Math.PI; gh.add(m); }
    }

    // --- capot (charnière côté pare-brise : il se soulève à l'avant après un choc) ---
    const hood = (this.hood = new THREE.Group()); hood.position.set(0, 0.445, 0.86); g.add(hood);
    const hoodLen = 1.12;
    const hoodPanel = new THREE.Mesh(new RoundedBoxGeometry(W - 0.12, 0.04, hoodLen, 2, 0.02), paint);
    hoodPanel.position.set(0, 0, hoodLen / 2); hoodPanel.rotation.x = 0.12; hood.add(hoodPanel); this.hoodPanel = hoodPanel;
    const hoodDecal = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), S.target); hoodDecal.rotation.x = -Math.PI / 2; hoodDecal.position.set(0, 0.025, 0); hoodPanel.add(hoodDecal);

    // --- pare-chocs (ils pendent quand ils sont arrachés) ---
    this.bumpers = [1, -1].map((sz) => {
      const piv = new THREE.Group(); piv.position.set(0.95, -0.1, sz * 2.06); g.add(piv);
      const b = new THREE.Mesh(new RoundedBoxGeometry(1.9, 0.2, 0.18, 2, 0.07), S.plastic); b.position.x = -0.95; piv.add(b);
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.12), S.plate); plate.position.set(-0.95, 0.0, sz * 0.095); if (sz < 0) plate.rotation.y = Math.PI; piv.add(plate);
      return piv;
    });
    // calandre
    const grille = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.14, 0.05, 2, 0.03), S.black); grille.position.set(0, 0.1, 2.15); g.add(grille);

    // --- feux ---
    this.headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6d8, emissiveIntensity: 1.2 });
    this.tailMat = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1a1a, emissiveIntensity: 0.4 });
    this.revMat = new THREE.MeshStandardMaterial({ color: 0x888888, emissive: 0xffffff, emissiveIntensity: 0 });
    this.blinkMat = new THREE.MeshStandardMaterial({ color: 0x663300, emissive: 0xff8a00, emissiveIntensity: 0 });
    this.lights = [];
    for (const s of [-1, 1]) {
      const h = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.13, 0.08, 2, 0.04), this.headMat); h.position.set(s * 0.62, 0.16, 2.12); h.rotation.x = -0.25; g.add(h);
      const t = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.13, 0.06, 2, 0.04), this.tailMat); t.position.set(s * 0.6, 0.3, -2.13); g.add(t);
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.05), this.revMat); r.position.set(s * 0.3, 0.3, -2.14); g.add(r);
      for (const z of [1.92, -1.94]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.14), this.blinkMat); b.position.set(s * (W / 2 + 0.08), 0.24, z); g.add(b); }
      this.lights.push(h, t);
    }
    // cibles de crash test et numéro d'essai
    const decal = (x, y, z, ry, size = 0.34) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), S.target); m.position.set(x, y, z); m.rotation.set(0, ry, 0); g.add(m); return m; };
    this.sideDecals = [];
    for (const s of [-1, 1]) { this.sideDecals.push(decal(s * (W / 2 + 0.085), 0.2, 0.35, s * Math.PI / 2), decal(s * (W / 2 + 0.085), 0.2, -0.9, s * Math.PI / 2)); }
    const num = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.15), new THREE.MeshBasicMaterial({ map: T.textTex(`ESSAI ${String(id + 1).padStart(2, '0')}`, { w: 256, h: 64, bg: '#111', fg: '#ffd21a' }) }));
    for (const s of [-1, 1]) { const n = num.clone(); n.position.set(s * (W / 2 + 0.085), -0.08, -0.28); n.rotation.y = s * Math.PI / 2; g.add(n); this.sideDecals.push(n); }
    // bande jaune et noire de crash test sur le toit
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), S.target); stripe.rotation.x = -Math.PI / 2; stripe.position.set(0, yr + 0.04, (zR + zRb) / 2); gh.add(stripe);

    // type de voiture : la caisse est mise à l'échelle, puis on ajoute ses accessoires
    if (this.T) {
      const bodyG = new THREE.Group();
      for (const o of [...g.children]) bodyG.add(o);
      bodyG.scale.set(this.T.sx, this.T.sy, this.T.sz);
      g.add(bodyG); this.bodyG = bodyG;
      this.addTypeParts(g, paint, S);
    }
    // --- roues : pivot de braquage + roue qui tourne (jante à 5 bâtons, cible sur le moyeu) ---
    const ws = this.T ? this.T.ws : 1;
    this.wheels = this.V.wheels.map(([x, y, z], i) => {
      const pivot = new THREE.Group(); pivot.position.set(x, y - this.V.rest * 0.75, z); pivot.scale.setScalar(ws);
      const spin = new THREE.Group(); pivot.add(spin);
      spin.add(new THREE.Mesh(S.tireGeo, S.tire));
      spin.add(new THREE.Mesh(S.rimGeo, S.rimDark));
      const out = x > 0 ? 1 : -1;
      const face = new THREE.Group(); face.position.x = out * 0.075; face.rotation.y = out * Math.PI / 2; spin.add(face);
      face.add(new THREE.Mesh(S.discGeo, S.rimDark));
      for (let k = 0; k < 5; k++) { const sp = new THREE.Mesh(S.spokeGeo, S.rim); sp.rotation.z = (k / 5) * Math.PI * 2; sp.position.z = 0.02; face.add(sp); }
      const hub = new THREE.Mesh(S.hubGeo, S.hub); hub.position.z = 0.06; face.add(hub);
      g.add(pivot);
      return { pivot, spin, front: i < 2, rot: 0, steer: 0 };
    });
    if (spec.type === 'tank') { this.bodyG.visible = false; for (const w of this.wheels) w.pivot.visible = false; }
    // panneau de panne
    if (this.pannes.length) {
      const txt = this.pannes.map((p) => PANNES[p]);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.textTex(['⚠ PANNE ⚠', ...txt], { w: 512, h: 128 + 64 * txt.length, bg: '#d11', fg: '#fff', border: '#ffd21a' }), depthTest: true }));
      sp.scale.set(2.6, (2.6 * (128 + 64 * txt.length)) / 512, 1);
      sp.position.set(0, this.V.top + 0.95, 0); g.add(sp); this.sign = sp;
    }
    g.traverse((o) => { if (o.isMesh && o.material !== S.glass && o.material !== S.target && o.material.map == null) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(g);
    this.scene = scene;
    this.pos = new THREE.Vector3(); this.quat = new THREE.Quaternion(); this.vel = new THREE.Vector3();
    this.susp = [this.V.rest, this.V.rest, this.V.rest, this.V.rest]; this.steer = 0; this.speed = 0; this.flags = 0; this.th = 0;
    this.rpm = 900; this.gear = 1; this.skid = 0; this.thr = 0;
    this.seats = [0, 0, 0, 0];
    this.dmg = [0, 0, 0, 0, 0]; this.dmgKey = '';
    this.smokeT = 0; this.shownSteer = 0; this.stage = 0;
    if (spec.manche != null || spec.tag) this.makeLabel(spec.tag || `Manche ${spec.manche + 1}`, spec.hex ?? 0xffffff);
  }

  // accessoires qui font reconnaître chaque type de voiture
  addTypeParts(g, paint, S) {
    const T = this.T, V = this.V, key = this.spec.type;
    const M = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
    const roofY = ROOF * T.sy, hz = 2.1 * T.sz, hw = (W / 2) * T.sx;
    if (key === 'guimauve') {
      // guimauves sur le toit et pare-chocs en mousse
      const white = mat({ color: 0xfff4f8, roughness: 0.95 }), pink = mat({ color: 0xffb3d1, roughness: 0.95 });
      [[-0.45, 0.2, white], [0, -0.35, pink], [0.45, 0.25, white], [0, 0.55, pink]].forEach(([x, z, m]) => M(new THREE.CylinderGeometry(0.26, 0.26, 0.36, 16), m, x, roofY + 0.2, z - 0.2));
      for (const sz of [-1, 1]) { const b = M(new THREE.CapsuleGeometry(0.22, 1.3, 6, 12), pink, 0, 0.05, sz * (hz + 0.12)); b.rotation.z = Math.PI / 2; }
    } else if (key === 'brique') {
      // blindage gris, pare-buffle, grilles sur les vitres
      const steel = mat({ color: 0x6b6f75, roughness: 0.55, metalness: 0.7 }), dark = mat({ color: 0x2a2c30, roughness: 0.7, metalness: 0.5 });
      for (const sx of [-1, 1]) M(new THREE.BoxGeometry(0.08, 0.55, hz * 1.6), steel, sx * (hw + 0.16), 0.15, -0.1);
      M(new THREE.BoxGeometry(hw * 2 + 0.2, 0.5, 0.22), dark, 0, 0.05, hz + 0.2);
      for (let i = -2; i <= 2; i++) M(new THREE.BoxGeometry(0.08, 0.6, 0.12), steel, i * 0.38, 0.1, hz + 0.34);
      M(new THREE.BoxGeometry(hw * 1.7, 0.12, 1.6), steel, 0, roofY + 0.12, -0.3);
    } else if (key === 'toupie') {
      // grosse toupie qui tourne sur le toit
      const top = new THREE.Group(); top.position.set(0, roofY + 0.05, -0.2 * T.sz); g.add(top); this.spinTop = top;
      const cols = [0xff3b3b, 0xffd21a, 0x2d7cff, 0x2ecc71];
      cols.forEach((c, i) => { const m = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.5, 16, 1, true, (i / 4) * Math.PI * 2, Math.PI / 2), mat({ color: c, side: THREE.DoubleSide, roughness: 0.4 })); m.position.y = 0.55; m.rotation.x = Math.PI; top.add(m); });
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.1, 24), mat({ color: 0xffffff, roughness: 0.4 })); cap.position.y = 0.82; top.add(cap);
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 8), mat({ color: 0x8a5a2b })); stick.position.y = 1.1; top.add(stick);
    } else if (key === 'fusee') {
      // réacteur à l'arrière, ailerons, nez pointu
      const steel = mat({ color: 0xd7dde4, roughness: 0.3, metalness: 0.9 }), red = mat({ color: 0xe02020, roughness: 0.4 });
      const noz = M(new THREE.CylinderGeometry(0.32, 0.42, 0.9, 20), steel, 0, 0.55, -hz - 0.25); noz.rotation.x = Math.PI / 2;
      const ring = M(new THREE.TorusGeometry(0.42, 0.06, 8, 20), red, 0, 0.55, -hz - 0.7);
      ring.rotation.x = 0;
      for (const sx of [-1, 1]) { const f = M(new THREE.BoxGeometry(0.06, 0.6, 0.8), red, sx * (hw + 0.05), 0.75, -hz + 0.4); f.rotation.z = sx * 0.35; }
      M(new THREE.BoxGeometry(0.06, 0.7, 0.7), red, 0, roofY + 0.3, -hz + 0.5);
      const nose = M(new THREE.ConeGeometry(0.28, 0.7, 16), red, 0, 0.15, hz + 0.3); nose.rotation.x = Math.PI / 2;
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.6, 16), new THREE.MeshBasicMaterial({ color: 0xffa020, transparent: true, opacity: 0.85 }));
      fl.rotation.x = -Math.PI / 2; fl.position.set(0, 0.55, -hz - 1.5); fl.visible = false; g.add(fl); this.flame = fl;
    } else if (key === 'savonnette') {
      // bulles de savon autour du toit
      const bub = new THREE.MeshPhysicalMaterial({ color: 0xbfe8ff, roughness: 0.05, transmission: 0.6, transparent: true, opacity: 0.45, iridescence: 1 });
      [[-0.6, 0.3, 0.3, 0.32], [0.5, 0.5, -0.4, 0.42], [0.1, 0.8, 0.6, 0.24], [-0.3, 0.6, -0.9, 0.3], [0.7, 0.2, 1.0, 0.2]].forEach(([x, y, z, r]) => M(new THREE.SphereGeometry(r, 18, 12), bub, x, roofY + y, z));
      const soap = mat({ color: 0x7fd8ff, roughness: 0.2 });
      M(new THREE.BoxGeometry(0.9, 0.3, 0.6), soap, 0, roofY + 0.18, -0.3);
    } else if (key === 'monster') {
      // arceau, phares sur le toit, amortisseurs apparents
      const black = mat({ color: 0x1a1a1a, roughness: 0.5, metalness: 0.6 }), chrome = mat({ color: 0xeeeeee, roughness: 0.2, metalness: 1 });
      for (const sx of [-1, 1]) { const p = M(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 8), black, sx * hw * 0.85, roofY + 0.3, -0.4); p.rotation.x = 0.2; }
      const bar = M(new THREE.CylinderGeometry(0.05, 0.05, hw * 1.7, 8), black, 0, roofY + 0.72, -0.3); bar.rotation.z = Math.PI / 2;
      for (let i = -1.5; i <= 1.5; i++) M(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 12), chrome, i * 0.3, roofY + 0.82, -0.3).rotation.x = Math.PI / 2;
    } else if (key === 'limousine') {
      // fanions et antenne
      const chrome = mat({ color: 0xeeeeee, roughness: 0.2, metalness: 1 });
      M(new THREE.BoxGeometry(hw * 2 + 0.12, 0.05, 0.05), chrome, 0, 0.42, 0);
      for (const sx of [-1, 1]) { M(new THREE.CylinderGeometry(0.015, 0.015, 0.5, 6), chrome, sx * 0.7, 0.85, hz - 0.3); M(new THREE.BoxGeometry(0.02, 0.14, 0.22), mat({ color: sx > 0 ? 0xffd21a : 0xe02020 }), sx * 0.7, 1.03, hz - 0.4); }
    } else if (key === 'tank') {
      // char d'assaut : chenilles, caisse blindée, tourelle qui tourne, canon, mitrailleuse sur le toit
      const olive = mat({ color: 0x56622f, roughness: 0.75, metalness: 0.25 }), dark = mat({ color: 0x31381f, roughness: 0.8, metalness: 0.3 });
      const steel = mat({ color: 0x2a2c2e, roughness: 0.55, metalness: 0.8 });
      const tread = canvasTex(64, 64, (c, w) => { c.fillStyle = '#1c1c1c'; c.fillRect(0, 0, w, w); c.fillStyle = '#3a3a3a'; for (let i = 0; i < 4; i++) c.fillRect(0, i * 16 + 2, w, 9); c.fillStyle = '#555'; c.fillRect(28, 0, 8, w); }, { repeat: [1, 14] });
      this.trackTex = tread;
      const trackM = mat({ map: tread, roughness: 0.9, metalness: 0.3 });
      for (const sx of [-1, 1]) {
        const tr = M(new RoundedBoxGeometry(0.64, 0.72, 6.5, 3, 0.3), trackM, sx * 1.45, -0.62, 0);
        tr.receiveShadow = true;
        for (let k = 0; k < 6; k++) { const w = M(new THREE.CylinderGeometry(0.3, 0.3, 0.68, 16), dark, sx * 1.45, -0.66, -2.45 + k * 0.98); w.rotation.z = Math.PI / 2; }
        M(new THREE.BoxGeometry(0.72, 0.06, 6.7), olive, sx * 1.45, -0.2, 0); // garde-boue
      }
      M(new THREE.BoxGeometry(2.3, 0.7, 6.0), olive, 0, -0.45, 0); // caisse basse
      M(new THREE.BoxGeometry(3.5, 0.42, 5.6), olive, 0, 0.06, -0.25); // caisse haute
      const glacis = M(new THREE.BoxGeometry(3.3, 0.16, 1.5), olive, 0, -0.08, 2.9); glacis.rotation.x = 0.38;
      M(new THREE.BoxGeometry(3.2, 0.5, 0.2), dark, 0, -0.1, -3.1); // arrière
      for (const sx of [-1, 1]) { const ex = M(new THREE.CylinderGeometry(0.13, 0.13, 0.4, 10), steel, sx * 0.9, 0.05, -3.25); ex.rotation.x = Math.PI / 2; M(new THREE.BoxGeometry(0.5, 0.3, 0.9), dark, sx * 1.45, 0.42, -2.3); }
      const tur = (this.turret = new THREE.Group()); tur.position.set(0, 0.28, -0.4); g.add(tur);
      const TM = (geo, m, x, y, z, par = tur) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; par.add(o); return o; };
      TM(new RoundedBoxGeometry(2.15, 0.72, 2.9, 3, 0.18), olive, 0, 0.38, 0);
      TM(new THREE.CylinderGeometry(1.2, 1.3, 0.2, 24), dark, 0, 0.06, 0);
      TM(new THREE.BoxGeometry(1.0, 0.6, 0.5), dark, 0, 0.4, 1.5); // masque du canon
      TM(new THREE.BoxGeometry(1.3, 0.5, 0.7), olive, 0, 0.35, -1.65); // panier arrière
      const hatch = TM(new THREE.CylinderGeometry(0.38, 0.38, 0.1, 18), dark, -0.45, 0.8, -0.3);
      hatch.rotation.z = 0.05;
      const ant = TM(new THREE.CylinderGeometry(0.012, 0.02, 2.4, 5), steel, -0.85, 1.9, -1.2); ant.rotation.x = -0.2;
      const bar = (this.barrel = new THREE.Group()); bar.position.set(0, 0.42, 1.55); tur.add(bar);
      const tube = (this.barrelTube = new THREE.Group()); bar.add(tube);
      const b1 = TM(new THREE.CylinderGeometry(0.12, 0.15, 4.2, 14), steel, 0, 0, 2.1, tube); b1.rotation.x = Math.PI / 2;
      const b2 = TM(new THREE.CylinderGeometry(0.2, 0.2, 0.55, 14), steel, 0, 0, 4.25, tube); b2.rotation.x = Math.PI / 2;
      const b3 = TM(new THREE.CylinderGeometry(0.17, 0.17, 0.5, 14), dark, 0, 0, 1.4, tube); b3.rotation.x = Math.PI / 2;
      const flash = (this.muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffd070, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })));
      flash.position.set(0, 0, 4.9); flash.scale.set(1, 1, 2.2); flash.visible = false; tube.add(flash);
      const mg = (this.mg = new THREE.Group()); mg.position.set(0.55, 0.78, -0.25); tur.add(mg);
      TM(new THREE.CylinderGeometry(0.32, 0.32, 0.1, 16), dark, 0, 0, 0, mg);
      const mgp = (this.mgGun = new THREE.Group()); mgp.position.set(0, 0.32, 0.1); mg.add(mgp);
      TM(new THREE.BoxGeometry(0.16, 0.2, 0.7), steel, 0, 0, 0.1, mgp);
      const mb = TM(new THREE.CylinderGeometry(0.035, 0.04, 1.0, 8), steel, 0, 0.02, 0.9, mgp); mb.rotation.x = Math.PI / 2;
      TM(new THREE.BoxGeometry(0.5, 0.36, 0.05), dark, 0, 0.05, 0.42, mgp); // bouclier
      TM(new THREE.CylinderGeometry(0.04, 0.04, 0.34, 6), steel, 0, -0.17, 0, mgp);
      const mf = (this.mgFlash = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), flash.material)); mf.position.set(0, 0.02, 1.5); mf.scale.set(1, 1, 2); mf.visible = false; mgp.add(mf);
    } else if (key === 'kangourou') {
      // ressorts visibles au-dessus des roues, oreilles et queue
      const coilM = mat({ color: 0xc8c8c8, roughness: 0.3, metalness: 0.9 });
      this.coils = V.wheels.map(([x, y, z]) => {
        const c = new THREE.Group(); c.position.set(x * 0.92, y, z); g.add(c);
        for (let k = 0; k < 5; k++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.03, 6, 14), coilM); r.rotation.x = Math.PI / 2; r.position.y = -0.2 + k * 0.1; c.add(r); }
        return c;
      });
      const fur = mat({ color: 0xc98a4b, roughness: 0.9 });
      for (const sx of [-1, 1]) { const e = M(new THREE.ConeGeometry(0.14, 0.55, 10), fur, sx * 0.35, roofY + 0.3, -0.1); e.rotation.z = -sx * 0.25; }
      const tail = M(new THREE.ConeGeometry(0.16, 1.3, 10), fur, 0, 0.5, -hz - 0.5); tail.rotation.x = -Math.PI / 2 - 0.5;
    }
  }

  // s : tableau de l'instantané (voir Physics.snapshot)
  apply(s) {
    this.pos.set(s[0], s[1], s[2]); this.quat.set(s[3], s[4], s[5], s[6]); this.vel.set(s[7], s[8], s[9]);
    this.steer = s[10]; this.susp = [s[11], s[12], s[13], s[14]]; this.speed = s[15]; this.flags = s[16]; this.th = s[17];
    this.pushers = s[18] || 0;
    this.rpm = s[25] || 900; this.gear = s[26] || 1; this.skid = s[27] || 0; this.thr = s[28] || 0;
    if (Array.isArray(s[29])) this.dmg = s[29];
    this.rocketOn = s[33] || 0;
    // mode Boucle : usure (1 = moteur HS, 2 = roue arrachée) et mannequins fantômes assis
    const stage = s[30] || 0;
    if (stage !== this.stage) {
      this.stage = stage;
      const base = this.spec.pannes || [];
      this.pannes = [...base, ...(stage >= 1 && !base.includes('moteur') ? ['moteur'] : []), ...(stage >= 2 ? ['roue'] : [])];
      this.wheels[1].pivot.visible = stage < 2;
    }
    this.ghost = Array.isArray(s[31]) ? s[31] : null;
    // aplatie par le rouleau compresseur : une crêpe de tôle
    this.squash = s[35] || 0;
    const flat = s[32] || 0;
    if (flat !== (this.flat || 0)) {
      this.flat = flat;
      // pneu crevé : la roue est écrasée et on l'affiche dans les pannes
      const ws = this.T ? this.T.ws : 1;
      this.wheels.forEach((w, i) => { w.pivot.scale.set(ws, ws * (i === flat - 1 ? 0.62 : 1), ws * (i === flat - 1 ? 1.12 : 1)); });
      if (flat && !this.pannes.includes('pneu')) this.pannes = [...this.pannes, 'pneu'];
    }
  }

  // tôle enfoncée selon les dégâts (même résultat chez tout le monde : bruit déterministe)
  deform() {
    const [front, back, left, right, top] = this.dmg;
    const base = this.bodyBase, pos = this.bodyGeo.attributes.position, a = pos.array;
    for (let i = 0; i < a.length; i += 3) {
      let x = base[i], y = base[i + 1], z = base[i + 2];
      const n = noise3(Math.round(x * 6), Math.round(y * 6), Math.round(z * 6));
      if (front > 0) { const k = smooth(2.12 - 1.1 * front - 0.2, 2.12, z) * front; z -= k * (0.45 + 0.25 * n); y += k * (n - 0.4) * 0.12; x *= 1 - k * 0.06; }
      if (back > 0) { const k = smooth(-2.12 + 1.1 * back + 0.2, -2.12, z) * back; z += k * (0.4 + 0.25 * n); y += k * (n - 0.4) * 0.1; x *= 1 - k * 0.06; }
      const side = (d, sgn) => { if (d <= 0 || x * sgn < 0.3) return; const k = smooth(0.3, W / 2 + 0.1, x * sgn) * Math.exp(-((z + 0.2) ** 2) / 1.6) * d; x -= sgn * k * (0.3 + 0.15 * n); };
      side(left, 1); side(right, -1);
      if (top > 0 && y > 0.3) y -= (y - 0.3) * top * 0.4 * (0.7 + 0.6 * n);
      if (this.spec.type === 'limousine') { const fold = Math.min(1, Math.max(0, front + back + left + right - 0.6)); y -= fold * 0.55 * (1 - Math.min(1, Math.abs(z) / 1.4)) - fold * 0.25; }
      a[i] = x; a[i + 1] = y; a[i + 2] = z;
    }
    pos.needsUpdate = true; this.bodyGeo.computeVertexNormals();
    // capot : saute à l'avant, se froisse et raccourcit
    this.hood.rotation.x = front > 0.45 ? -0.35 - front * 0.4 : -front * 0.15;
    this.hoodPanel.scale.z = 1 - front * 0.3;
    this.hoodPanel.rotation.z = front > 0.45 ? (noise3(this.id, 1, 2) - 0.5) * 0.3 : 0;
    // pare-chocs : pendent d'un côté
    const dangle = (b, d, sz) => { b.rotation.set(0, d > 0.4 ? sz * 0.3 * d : 0, d > 0.6 ? -0.5 * d : 0); b.position.z = sz * (2.06 - (sz > 0 ? front : back) * 0.45); };
    dangle(this.bumpers[0], front, 1); dangle(this.bumpers[1], back, -1);
    // habitacle écrasé
    this.greenhouse.scale.y = 1 - top * 0.45;
    // pare-brise fissuré, vitres latérales éclatées
    const S = sharedMats();
    this.windshield.material = front > 0.35 || top > 0.3 ? S.cracked : S.glass;
    this.sideGlass.forEach((m, i) => { m.visible = !((i < 2 ? left : right) > 0.55); });
    this.doors.forEach((d) => { const dd = d.sx > 0 ? left : right; const k = dd * 0.22; d.d.position.x = d.sx * (W / 2 + 0.02 - k); d.handle.position.x = d.sx * (W / 2 + 0.09 - k); d.mirror.visible = dd < 0.5; });
    this.sideDecals.forEach((m) => { const dd = m.position.x > 0 ? left : right; m.position.x = Math.sign(m.position.x) * (W / 2 + 0.085 - dd * 0.25); });
    // un phare cassé
    this.lights[0].visible = front < 0.55; this.lights[1].visible = back < 0.55;
  }

  // « Manche N » et l'état de la voiture au-dessus d'elle (mode Boucle)
  makeLabel(n, hex) {
    const c = (this.labelCanvas = document.createElement('canvas')); c.width = 320; c.height = 128;
    const t = (this.labelTex = new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false }));
    sp.scale.set(2.2, 0.88, 1); sp.renderOrder = 6;
    this.scene.add(sp); this.label = sp; this.labelN = n; this.labelHex = hex; this.labelKey = '';
  }
  // étiquette au-dessus de la voiture : nom, et état en 4 paliers bien distincts
  drawLabel() {
    const h = Math.max(0, 1 - this.dmg.reduce((a, b) => a + b, 0) / 3), pct = Math.round(h * 100);
    const lvl = this.stage >= 2 ? 3 : this.stage >= 1 ? 2 : h < 0.8 ? 1 : 0;
    const key = pct + '|' + lvl;
    if (key === this.labelKey) return;
    this.labelKey = key;
    const STEPS = [['NEUVE', '#4dff7a'], ['ABÎMÉE', '#ffd21a'], ['MOTEUR HS : POUSSEZ', '#ff8a1a'], ['ÉPAVE : GRUE / CHARIOT', '#ff3030']];
    const x = this.labelCanvas.getContext('2d'), W = 320;
    x.clearRect(0, 0, W, 128);
    x.fillStyle = 'rgba(0,0,0,.65)'; x.beginPath(); x.roundRect(6, 4, W - 12, 120, 16); x.fill();
    x.fillStyle = '#' + this.labelHex.toString(16).padStart(6, '0'); x.fillRect(18, 14, 16, 36);
    x.font = '800 32px Arial'; x.textAlign = 'left'; x.fillStyle = '#fff'; x.fillText(String(this.labelN), 44, 44);
    x.font = '800 22px Arial'; x.textAlign = 'right'; x.fillStyle = '#ccc'; x.fillText(`${pct} %`, W - 18, 42);
    // 4 cases : celles déjà passées sont allumées
    for (let i = 0; i < 4; i++) {
      x.fillStyle = i <= lvl ? STEPS[i][1] : '#ffffff22';
      x.fillRect(18 + i * 72, 58, 64, 18);
    }
    x.textAlign = 'left'; x.font = '900 24px Arial'; x.fillStyle = STEPS[lvl][1];
    x.fillText(STEPS[lvl][0], 18, 108);
    this.labelTex.needsUpdate = true;
  }

  update(dt, t, fx) {
    const g = this.group;
    if (this.label) { this.drawLabel(); this.label.position.set(this.pos.x, this.pos.y + 2.1 + Math.sin(t * 2 + this.id) * 0.05, this.pos.z); }
    g.position.copy(this.pos); g.quaternion.copy(this.quat);
    g.scale.set(this.squash ? 1.08 : 1, this.squash ? 0.25 : 1, this.squash ? 1.04 : 1);
    const key = this.dmg.map((d) => Math.round(d * 20)).join(',');
    if (key !== this.dmgKey) { this.dmgKey = key; this.deform(); }
    // les roues braquent comme à la main (vitesse limitée), la physique, elle, braque tout de suite
    this.shownSteer += Math.sign(this.steer - this.shownSteer) * Math.min(Math.abs(this.steer - this.shownSteer), dt * 3.5);
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const target = this.V.wheels[i][1] - this.susp[i];
      w.pivot.position.y += (target - w.pivot.position.y) * Math.min(1, dt * 30);
      if (w.front) w.pivot.rotation.y = this.shownSteer;
      w.rot += (this.speed / this.V.wheelR) * dt;
      w.spin.rotation.x = w.rot;
    }
    this.steeringWheel.rotation.z = -this.shownSteer * 5;
    if (this.steeringWheel2) this.steeringWheel2.rotation.z = -this.shownSteer * 5;
    this.needle.rotation.z = 1.9 - Math.min(1, Math.max(0, (this.rpm - 0) / 7500)) * 3.9;
    const braking = this.flags & 1, rev = this.flags & 2, horn = this.flags & 4;
    this.tailMat.emissiveIntensity = braking ? 3.2 : 0.5;
    this.revMat.emissiveIntensity = rev ? 2.5 : 0;
    this.headMat.emissiveIntensity = horn ? 4 + Math.sin(t * 40) * 2 : 1.2;
    const blink = this.pannes.length && Math.sin(t * 6) > 0;
    this.blinkMat.emissiveIntensity = blink ? 3 : 0;
    if (this.sign) this.sign.position.y = this.V.top + 1 + Math.sin(t * 2.5) * 0.08;
    if (this.trackTex) this.trackTex.offset.y -= (this.speed * dt) / 0.47 * 0.08;
    if (this.turret) {
      // tourelle, canon, mitrailleuse : angles donnés par le jeu (mode Tank)
      const k = Math.min(1, dt * 12);
      this.turret.rotation.y += Math.atan2(Math.sin((this.ty || 0) - this.turret.rotation.y), Math.cos((this.ty || 0) - this.turret.rotation.y)) * k;
      this.barrel.rotation.x += (-(this.tp || 0) - this.barrel.rotation.x) * k;
      const myRel = (this.my || 0) - (this.ty || 0);
      this.mg.rotation.y += Math.atan2(Math.sin(myRel - this.mg.rotation.y), Math.cos(myRel - this.mg.rotation.y)) * k;
      this.mgGun.rotation.x += (-(this.mp || 0) - this.mgGun.rotation.x) * k;
      this.recoil = Math.max(0, (this.recoil || 0) - dt * 2.2);
      this.barrelTube.position.z = -this.recoil * 0.9;
      this.muzzle.visible = this.recoil > 0.86;
      this.mgFlash.visible = !!this.mgOn && Math.random() < 0.6;
    }
    if (this.spinTop) this.spinTop.rotation.y += dt * (4 + Math.abs(this.speed) * 0.8);
    if (this.flame) { const on = this.rocketOn; this.flame.visible = !!on; if (on) this.flame.scale.set(1, 1, 0.8 + Math.random() * 0.6); }
    if (this.coils) for (let i = 0; i < 4; i++) { const c = this.coils[i], w = this.wheels[i]; const top = this.V.wheels[i][1] + 0.1; const h = Math.max(0.1, top - w.pivot.position.y); c.position.y = w.pivot.position.y + h / 2; c.scale.y = h / 0.5; }
    // le pare-chocs arraché se balance
    if (this.dmg[0] > 0.6) this.bumpers[0].rotation.x = Math.sin(t * 7 + this.speed) * 0.05 * this.dmg[0];
    // fumée : moteur HS, moteur cabossé, pneus qui crissent
    this.smokeT -= dt;
    if (fx && this.smokeT < 0) {
      const front = this.dmg[0];
      if (this.pannes.includes('moteur') || front > 0.5) {
        fx.smoke(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.55, 1.4).applyQuaternion(this.quat).add(this.pos), front > 0.85 ? 0x222222 : 0x555555);
        this.smokeT = front > 0.85 ? 0.07 : 0.12;
        if (front > 0.85 && Math.random() < 0.2) fx.sparks(new THREE.Vector3(0, 0.5, 1.6).applyQuaternion(this.quat).add(this.pos), 3);
      }
      if (this.skid > 2.5 && this.susp.some((s) => s < this.V.rest - 0.005)) {
        for (const wi of [2, 3]) {
          const [x, , z] = this.V.wheels[wi];
          fx.smoke(new THREE.Vector3(x, -0.6, z).applyQuaternion(this.quat).add(this.pos), 0xdddddd);
        }
        this.smokeT = Math.min(this.smokeT > 0 ? this.smokeT : 1, 0.06);
      }
    }
  }

  seatWorld(i, out = new THREE.Vector3()) {
    const [x, y, z] = this.V.seats[i];
    return out.set(x, y + 0.8, z).applyQuaternion(this.quat).add(this.pos);
  }
  seatBase(i, out = new THREE.Vector3()) {
    const [x, y, z] = this.V.seats[i];
    return out.set(x, y, z).applyQuaternion(this.quat).add(this.pos);
  }
  yaw() { const f = new THREE.Vector3(0, 0, 1).applyQuaternion(this.quat); return Math.atan2(f.x, f.z); }
  upright() { return new THREE.Vector3(0, 1, 0).applyQuaternion(this.quat).y; }

  dispose() {
    this.scene.remove(this.group);
    if (this.label) { this.scene.remove(this.label); this.labelTex.dispose(); }
    const S = sharedMats(), keep = new Set(Object.values(S));
    this.group.traverse((o) => { if (o.geometry && !keep.has(o.geometry)) o.geometry.dispose(); });
  }
}
