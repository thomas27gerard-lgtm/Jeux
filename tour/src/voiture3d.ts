// @ts-nocheck
// La voiture d'essai : reprise de Crash-Trou (crash/src/carmesh.js).
// La voiture d'essai affichée : caisse profilée (passages de roue, capot plongeant, coffre), habitacle vitré
// qu'on voit de l'intérieur, jantes à bâtons, pneus arrondis, feux, cibles de crash test, panneau de panne.
import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
const CAR = { wheelR: 0.36, rest: 0.35, wheels: [[-0.8, -0.08, 1.32], [0.8, -0.08, 1.32], [-0.8, -0.08, -1.3], [0.8, -0.08, -1.3]], seats: [[0.42, -0.05, 0.0], [-0.42, -0.05, 0.0], [0.42, -0.05, -0.9], [-0.42, -0.05, -0.9]] };
const VEH = { car: CAR };
const CAR_COLORS = [0xf2f2ee], PANNES = {};
import * as T from './textures.ts';
import { regrouper } from './regrouper.ts';

const mat = (o) => new THREE.MeshStandardMaterial(o);
const W = 1.74; // largeur de la caisse (sans les arrondis)
const BELT = 0.62; // haut des portières
const ROOF = 1.07;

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

/** Les bosses : où (x, y, z), vers où elles enfoncent, leur rayon, leur profondeur (m), et à partir de quels dégâts. */
const BOSSES = [
  [0.75, 0.1, 2.05, -0.3, 0.05, -1, 0.62, 0.42, 0], [-0.95, 0.1, 0.35, 1, 0, 0, 0.55, 0.2, 0.08], [-0.6, 0.36, 1.5, 0.1, -1, 0, 0.5, 0.2, 0.15],
  [0.6, 0.2, -2.05, -0.2, 0, 1, 0.6, 0.36, 0.22], [0.95, 0.12, -0.5, -1, 0, 0, 0.6, 0.22, 0.3], [-0.8, 0.05, 2.05, 0.4, 0.1, -1, 0.6, 0.45, 0.38],
  [0.35, 0.42, 1.1, 0, 1, 0, 0.42, 0.24, 0.45], [-0.7, 0.3, -1.95, 0.3, -0.4, 1, 0.6, 0.4, 0.52], [0.95, 0.15, 1.3, -1, 0.1, -0.2, 0.5, 0.26, 0.6],
  [0, 0.45, -1.75, 0, -1, 0.3, 0.6, 0.28, 0.66], [0, 0.1, 2.1, 0, 0.35, -1, 0.75, 0.4, 0.74], [-0.95, 0.15, -1.2, 1, 0, 0.1, 0.55, 0.28, 0.8],
];
/** Déplace un point de la caisse (repère de la voiture) selon les dégâts. L'habitacle bouge à peine : on conduit dedans. */
function froisser(p, d) {
  const [x, y, z] = [p.x, p.y, p.z];
  const calme = y > 0.42 && z > -1.45 && z < 0.95 ? 0.18 : 1;
  for (const [bx, by, bz, dx, dy, dz, r, fond, des] of BOSSES) {
    if (d <= des) continue;
    const q = ((x - bx) ** 2 + (y - by) ** 2 + (z - bz) ** 2) / (r * r);
    if (q > 4) continue;
    const f = Math.exp(-q * 1.6) * 1.45 * fond * Math.min(1, (d - des) * 3.2) * calme;
    p.x += dx * f; p.y += dy * f; p.z += dz * f;
  }
  // De petits plis sur toute la tôle
  const pli = 0.035 * d * calme;
  p.x += Math.sin(z * 7 + y * 9) * pli;
  p.y += Math.sin(x * 8 + z * 6.3) * pli;
}

export class CarMesh {
  [cle: string]: any;
  constructor(scene, spec, id) {
    const S = sharedMats();
    this.id = id; this.spec = spec;
    this.kind = 'car'; this.V = VEH.car;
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
    const floorIn = (this.plancher = new THREE.Mesh(new THREE.PlaneGeometry(1.62, 2.15), S.interior));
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

    // --- roues : pivot de braquage + roue qui tourne (jante à 5 bâtons, cible sur le moyeu) ---
    this.wheels = CAR.wheels.map(([x, y, z], i) => {
      const pivot = new THREE.Group(); pivot.position.set(x, y - CAR.rest * 0.75, z);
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
    // panneau de panne
    if (this.pannes.length) {
      const txt = this.pannes.map((p) => PANNES[p]);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.textTex(['⚠ PANNE ⚠', ...txt], { w: 512, h: 128 + 64 * txt.length, bg: '#d11', fg: '#fff', border: '#ffd21a' }), depthTest: true }));
      sp.scale.set(2.6, (2.6 * (128 + 64 * txt.length)) / 512, 1);
      sp.position.set(0, 2.0, 0); g.add(sp); this.sign = sp;
    }
    g.traverse((o) => { if (o.isMesh && o.material !== S.glass && o.material !== S.target && o.material.map == null) { o.castShadow = true; o.receiveShadow = true; } });
    // (La peinture noircit au feu : elle garde sa matière à elle)
    paint.userData.seule = true;
    regrouper(g, [this.plancher, this.needle, this.steeringWheel, ...this.wheels.flatMap((w) => [w.pivot, w.spin])]);
    // Ce qui se cabosse : toute la caisse, sauf ce qui bouge
    const fixes = new Set([this.plancher, this.needle, this.steeringWheel, ...this.wheels.flatMap((w) => [w.pivot, w.spin])]);
    this.toles = [];
    const ramasser = (o) => {
      for (const e of o.children) {
        if (fixes.has(e)) continue;
        if (e.isMesh && e.geometry?.attributes.position && e.material !== S.target && !e.material.map) this.toles.push(e);
        ramasser(e);
      }
    };
    ramasser(g);
    this.cabosse = 0;
    scene.add(g);
    this.scene = scene;
    this.pos = new THREE.Vector3(); this.quat = new THREE.Quaternion(); this.vel = new THREE.Vector3();
    this.susp = [CAR.rest, CAR.rest, CAR.rest, CAR.rest]; this.steer = 0; this.speed = 0; this.flags = 0; this.th = 0;
    this.rpm = 900; this.gear = 1; this.skid = 0; this.thr = 0;
    this.seats = [0, 0, 0, 0];
    this.dmg = [0, 0, 0, 0, 0]; this.dmgKey = '';
    this.smokeT = 0; this.shownSteer = 0; this.stage = 0;
    if (spec.manche != null || spec.tag) this.makeLabel(spec.tag || `Manche ${spec.manche + 1}`, spec.hex ?? 0xffffff);
  }

  /** Vu du siège : le grand plancher noir sous le volant s'efface (la planche de bord et le compte-tours restent). */
  dedans(oui) {
    this.plancher.visible = !oui;
  }

  /**
   * La tôle froissée : `d` de 0 (neuve) à 1 (une épave). Elle se redresse quand `d` redescend. À appeler à chaque image : le
   * travail s'étale sur une dizaine (d'un coup, il prenait 40 ms et le jeu sautait à chaque choc).
   */
  cabosser(d) {
    if (!this.froisse) {
      d = Math.round(Math.max(0, Math.min(1, d)) * 16) / 16;
      if (d === this.cabosse) return;
      this.cabosse = d;
      this.froisse = { m: 0, i: 0 };
    }
    d = this.cabosse;
    const ou = this.froisse;
    let reste = 2500;
    const g = this.group;
    g.updateWorldMatrix(true, true);
    const inv = g.matrixWorld.clone().invert();
    const [p, a, b, n, u, v] = Array.from({ length: 6 }, () => new THREE.Vector3());
    const E = 0.03;
    for (; ou.m < this.toles.length && reste > 0; ou.m++, ou.i = 0) {
      const m = this.toles[ou.m];
      let k = m.userData.neuve;
      if (!k) {
        m.geometry = m.geometry.clone();
        const vers = inv.clone().multiply(m.matrixWorld);
        k = m.userData.neuve = { p: m.geometry.attributes.position.array.slice(), n: m.geometry.attributes.normal.array.slice(), vers, de: vers.clone().invert() };
      }
      const [pos, nor] = [m.geometry.attributes.position, m.geometry.attributes.normal];
      const fin = Math.min(pos.count, ou.i + reste);
      reste -= fin - ou.i;
      for (let i = ou.i; i < fin; i++) {
        p.fromArray(k.p, 3 * i).applyMatrix4(k.vers);
        n.fromArray(k.n, 3 * i).transformDirection(k.vers);
        u.set(Math.abs(n.y) > 0.8 ? 1 : 0, Math.abs(n.y) > 0.8 ? 0 : 1, 0).cross(n).normalize();
        v.crossVectors(n, u);
        a.copy(p).addScaledVector(u, E);
        b.copy(p).addScaledVector(v, E);
        froisser(p, d); froisser(a, d); froisser(b, d);
        n.copy(a.sub(p)).cross(b.sub(p)).normalize().transformDirection(k.de);
        p.applyMatrix4(k.de).toArray(pos.array, 3 * i);
        n.toArray(nor.array, 3 * i);
      }
      ou.i = fin;
      if (fin < pos.count) return;
      pos.needsUpdate = nor.needsUpdate = true;
    }
    if (ou.m >= this.toles.length) this.froisse = null;
  }

  /** Roues, volant, feux. */
  animer(roule, braque, regime, freine, recule) {
    for (const w of this.wheels) {
      if (w.front) w.pivot.rotation.y = braque;
      w.spin.rotation.x = roule;
    }
    this.steeringWheel.rotation.z = -braque * 5;
    this.needle.rotation.z = 1.9 - Math.min(1, Math.max(0, regime)) * 3.9;
    this.tailMat.emissiveIntensity = freine ? 3.2 : 0.5;
    this.revMat.emissiveIntensity = recule ? 2.5 : 0;
  }
}
