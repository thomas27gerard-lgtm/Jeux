import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WORLD, heightAt, plateauHeight } from './world.js';
import { spawnSmoke, spawnFire, spawnSparks, rand } from './particles.js';
import { boom, clank, Loop } from './audio.js';
import { DialConsole } from './dial.js';
import { CHARGES, SHELLS, BARREL_LEN as BL, seeded, gauss, rad } from './ballistics.js';

export const MAX_AMMO = 6;

// LE canon. Entièrement modélisé en code (pièces nommées) pour pouvoir animer
// chaque mécanisme : couronne dentée, pignons, volants, berceau, frein de recul,
// culasse à coin, plateau de chargement, douille éjectée…

export const MUZZLE_SPEED = 95; // m/s
export const GRAVITY = 9.81;
const PIVOT_H = 2.8; // hauteur des tourillons
const BARREL_LEN = 7.4; // de l'axe à la bouche
const RECOIL = 1.25;

const M = {
  steel: new THREE.MeshStandardMaterial({ color: '#4f5a55', metalness: 0.6, roughness: 0.45, flatShading: true }),
  dark: new THREE.MeshStandardMaterial({ color: '#2b302f', metalness: 0.7, roughness: 0.5, flatShading: true }),
  paint: new THREE.MeshStandardMaterial({ color: '#5d6b4a', metalness: 0.25, roughness: 0.7, flatShading: true }),
  paint2: new THREE.MeshStandardMaterial({ color: '#7a6a45', metalness: 0.25, roughness: 0.7, flatShading: true }),
  brass: new THREE.MeshStandardMaterial({ color: '#c9a043', metalness: 0.85, roughness: 0.3, flatShading: true }),
  chrome: new THREE.MeshStandardMaterial({ color: '#c8d0d4', metalness: 1, roughness: 0.15 }),
  concrete: new THREE.MeshLambertMaterial({ color: '#77736c', flatShading: true }),
  sand: new THREE.MeshLambertMaterial({ color: '#8f7d5a', flatShading: true }),
  red: new THREE.MeshStandardMaterial({ color: '#a33a2a', roughness: 0.6, flatShading: true }),
  amber: new THREE.MeshBasicMaterial({ color: '#ffae3a' }),
  wood: new THREE.MeshLambertMaterial({ color: '#6b4a30', flatShading: true }),
};

const heatMat = new THREE.MeshStandardMaterial({ color: '#4f5a55', metalness: 0.6, roughness: 0.45, flatShading: true, emissive: new THREE.Color('#ff4a10'), emissiveIntensity: 0 });

function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; return m;
}

// Roue dentée : disque + dents (fusionnées)
function gearGeometry(radius, teeth, thick, toothH = 0.12) {
  const parts = [new THREE.CylinderGeometry(radius, radius, thick, Math.max(12, teeth))];
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    const t = new THREE.BoxGeometry(toothH * 1.6, thick, (Math.PI * 2 * radius / teeth) * 0.5);
    t.translate(radius + toothH * 0.5, 0, 0); t.rotateY(a);
    parts.push(t);
  }
  return mergeGeometries(parts.map((g) => g.toNonIndexed()));
}

function handwheelGeometry(r = 0.38) {
  const parts = [new THREE.TorusGeometry(r, 0.045, 6, 18)];
  for (let i = 0; i < 4; i++) {
    const s = new THREE.BoxGeometry(r * 2, 0.04, 0.04); s.rotateZ((i / 4) * Math.PI); parts.push(s);
  }
  const hub = new THREE.CylinderGeometry(0.07, 0.07, 0.12, 8); hub.rotateX(Math.PI / 2); parts.push(hub);
  const knob = new THREE.CylinderGeometry(0.035, 0.035, 0.18, 6); knob.rotateX(Math.PI / 2); knob.translate(r, 0, 0.1); parts.push(knob);
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

export const SHELL_MATS = {};
for (const [id, sh] of Object.entries(SHELLS)) SHELL_MATS[id] = new THREE.MeshStandardMaterial({ color: sh.color, metalness: 0.6, roughness: 0.45, flatShading: true });
export const BAND_MATS = {};
for (const [id, sh] of Object.entries(SHELLS)) BAND_MATS[id] = new THREE.MeshBasicMaterial({ color: sh.band });
// obus typé : corps coloré + bague de couleur
export function typedShell(type, scale = 1) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(shellGeometry(scale), SHELL_MATS[type] || M.brass); g.add(body);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.135 * scale, 0.135 * scale, 0.09 * scale, 12), BAND_MATS[type] || M.amber);
  band.position.y = 0.32 * scale; g.add(band);
  return g;
}

export function shellGeometry(scale = 1) {
  // obus : douille en laiton + ogive
  const pts = [
    [0, 0], [0.13, 0], [0.135, 0.03], [0.12, 0.05], [0.12, 0.7], [0.115, 0.72],
    [0.11, 0.78], [0.115, 0.8], [0.11, 0.95], [0.085, 1.12], [0.045, 1.24], [0, 1.28],
  ].map(([r, y]) => new THREE.Vector2(r * scale, y * scale));
  const g = new THREE.LatheGeometry(pts, 12);
  g.rotateX(-Math.PI / 2); // pointe vers -Z
  return g;
}

export class Cannon {
  constructor(scene, fx) {
    this.fx = fx; // { smoke, glow, shake(amount), spawnShell(pos, vel), listener() }
    const base = WORLD.cannon;
    this.root = new THREE.Group();
    this.root.position.set(base.x, plateauHeight(), base.z);
    scene.add(this.root);

    this.yaw = 0; // regarde vers le nord (la forêt)
    this.pitch = 0.05;
    this.targetYaw = this.yaw; this.targetPitch = this.pitch;
    this.recoil = 0; this.breech = 0; this.loadT = 0; this.trayT = 0;
    this.phase = 'ready'; this.phaseT = 0; this.loaded = true; this.hasCasing = false;
    this.casings = []; this.beaconT = 0; this.aimed = false;
    this.rack = ['HE', 'AP']; this.lastDist = null; this.shot = null; this.heat = 0;

    this.buildBase();
    this.buildTurret();
    this.syncRack();
    this.root.updateMatrixWorld(true);

    this.gearSound = new Loop('gears', this.root.position.clone().add(new THREE.Vector3(0, 2, 0)));
    this.muzzleLight = new THREE.PointLight('#ffb060', 0, 120, 1.6);
    scene.add(this.muzzleLight);
    this.beaconLight = new THREE.PointLight('#ffae3a', 0, 25, 2);
    this.beaconLight.position.set(0, 4.6, 2.4);
    this.turret.add(this.beaconLight);
    this.applyPose();
  }

  // --- Socle fixe : dalle béton, sacs de sable, couronne dentée ---------------
  buildBase() {
    const r = this.root;
    const pad = mesh(new THREE.CylinderGeometry(6.8, 7.2, 0.8, 16), M.concrete, 0, 0.0, 0); r.add(pad);
    const pad2 = mesh(new THREE.CylinderGeometry(4.2, 4.4, 0.3, 24), M.concrete, 0, 0.55, 0); r.add(pad2);
    // sacs de sable en arc (ouverts à l'arrière)
    const bagGeo = new THREE.CapsuleGeometry(0.32, 0.9, 3, 6); bagGeo.rotateZ(Math.PI / 2);
    const bags = new THREE.InstancedMesh(bagGeo, M.sand, 3 * 26);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1);
    let k = 0;
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 26; i++) {
        const a = -Math.PI * 0.85 + (i / 25) * Math.PI * 1.7 + (row % 2) * 0.03 + Math.PI / 2 + Math.PI;
        const R = 7.6 - row * 0.12;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a + Math.PI / 2);
        m4.compose(new THREE.Vector3(Math.cos(a) * R, 0.35 + row * 0.55, Math.sin(a) * R), q, s);
        bags.setMatrixAt(k++, m4);
      }
    }
    r.add(bags);
    // couronne dentée fixe (la tourelle tourne dessus)
    this.ring = mesh(gearGeometry(3.25, 72, 0.3, 0.16), M.dark, 0, 0.85, 0); r.add(this.ring);
    // boulons de la couronne
    const bolt = new THREE.CylinderGeometry(0.06, 0.06, 0.12, 6);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      r.add(mesh(bolt, M.steel, Math.cos(a) * 2.9, 1.04, Math.sin(a) * 2.9));
    }
    // caisses de munitions à côté
    for (let i = 0; i < 3; i++) {
      const crate = mesh(new THREE.BoxGeometry(1.2, 0.6, 0.7), M.wood, 5.2, 0.7 + i * 0.62, 3.6 + (i % 2) * 0.1);
      crate.rotation.y = 0.3 + i * 0.05; r.add(crate);
    }
    const sh = shellGeometry(1.1);
    for (let i = 0; i < 5; i++) {
      const s1 = new THREE.Mesh(sh, M.brass); s1.rotation.x = Math.PI / 2;
      s1.position.set(-5.4 + i * 0.32, 0.4, 3.9); r.add(s1);
    }
  }

  // --- Partie tournante --------------------------------------------------------
  buildTurret() {
    const t = new THREE.Group(); t.position.y = 1.0; this.root.add(t); this.turret = t;
    t.add(mesh(new THREE.CylinderGeometry(3.05, 3.1, 0.35, 32), M.paint, 0, 0.15, 0));
    // plancher strié
    const deck = mesh(new THREE.BoxGeometry(3.4, 0.12, 5.2), M.dark, 0, 0.38, 0.6); t.add(deck);
    for (let i = 0; i < 14; i++) t.add(mesh(new THREE.BoxGeometry(3.2, 0.04, 0.06), M.steel, 0, 0.46, -1.8 + i * 0.36));

    // flasques (côtés du support)
    const shape = new THREE.Shape();
    shape.moveTo(-2.2, 0); shape.lineTo(2.4, 0); shape.lineTo(1.4, 1.2); shape.lineTo(0.7, 2.1);
    shape.lineTo(-0.7, 2.1); shape.lineTo(-1.6, 1.3); shape.lineTo(-2.2, 0.6); shape.closePath();
    const hole = new THREE.Path(); hole.absarc(0.3, 0.9, 0.35, 0, Math.PI * 2, true); shape.holes.push(hole);
    const cheekGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.18, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1 });
    cheekGeo.rotateY(Math.PI / 2);
    for (const sx of [-1, 1]) {
      const c = mesh(cheekGeo, M.paint, sx * 1.05 - (sx > 0 ? 0.18 : 0), 0.4, 0);
      t.add(c);
      // rivets
      for (let i = 0; i < 8; i++) t.add(mesh(new THREE.SphereGeometry(0.045, 5, 4), M.steel, sx * (1.05 + 0.03 * sx) + (sx > 0 ? 0 : 0), 0.6 + (i % 2) * 1.0, -1.6 + Math.floor(i / 2) * 0.95));
      // paliers des tourillons
      const bearing = mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.35, 14), M.dark, sx * 1.25, PIVOT_H - 1.0 + 1.0, 0);
      bearing.rotation.z = Math.PI / 2; t.add(bearing);
      const cap = mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.1, 6), M.steel, sx * 1.45, PIVOT_H, 0);
      cap.rotation.z = Math.PI / 2; t.add(cap);
    }

    // pignon de pointage en direction (engrène la couronne) + volant
    this.travPinion = mesh(gearGeometry(0.32, 12, 0.28, 0.1), M.steel, 2.85, -0.15, -0.9); t.add(this.travPinion);
    const travShaft = mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 6), M.chrome, 2.85, 0.5, -0.9); t.add(travShaft);
    const gbox = mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), M.paint2, 2.7, 1.2, -0.9); t.add(gbox);
    this.travWheel = mesh(handwheelGeometry(0.36), M.red, 2.7, 1.3, -0.55);
    this.travWheel.rotation.y = 0; t.add(this.travWheel);

    // pignon + volant de hausse (côté gauche)
    this.elevPinion = mesh(gearGeometry(0.22, 10, 0.2, 0.08), M.steel, -0.55, PIVOT_H - 1.55, 0.25);
    this.elevPinion.rotation.z = Math.PI / 2; t.add(this.elevPinion);
    const ebox = mesh(new THREE.BoxGeometry(0.4, 0.6, 0.6), M.paint2, -2.45, 1.2, 0.2); t.add(ebox);
    const eshaft = mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.9, 6), M.chrome, -1.5, 1.2, 0.2);
    eshaft.rotation.z = Math.PI / 2; t.add(eshaft);
    this.elevWheel = mesh(handwheelGeometry(0.42), M.red, -2.75, 1.3, 0.2);
    this.elevWheel.rotation.y = Math.PI / 2; t.add(this.elevWheel);

    // siège du pointeur (avec dossier, repose-pieds et accoudoir)
    const seat = new THREE.Group(); seat.position.set(-2.1, 0.9, 2.1); t.add(seat); this.seat = seat;
    seat.add(mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.4, 8), M.steel, 0, 0.2, 0));
    seat.add(mesh(new THREE.BoxGeometry(0.55, 0.08, 0.5), M.dark, 0, 0.93, 0));
    seat.add(mesh(new THREE.BoxGeometry(0.5, 0.12, 0.45), new THREE.MeshStandardMaterial({ color: '#5a3b26', roughness: 0.8 }), 0, 1.0, 0));
    seat.add(mesh(new THREE.BoxGeometry(0.5, 0.6, 0.08), new THREE.MeshStandardMaterial({ color: '#5a3b26', roughness: 0.8 }), 0, 1.35, 0.25));
    seat.add(mesh(new THREE.BoxGeometry(0.06, 0.06, 0.7), M.steel, 0, 0.35, -0.45));
    seat.add(mesh(new THREE.BoxGeometry(0.5, 0.04, 0.16), M.dark, 0, 0.35, -0.8));
        // bouclier (deux ailes inclinées avec rivets)
    for (const sx of [-1, 1]) {
      const w = mesh(new THREE.BoxGeometry(1.5, 2.6, 0.08), M.paint, sx * 1.35, 2.3, -2.0);
      w.rotation.y = sx * 0.35; w.rotation.x = -0.08; t.add(w);
      for (let i = 0; i < 5; i++) {
        const rv = mesh(new THREE.SphereGeometry(0.04, 4, 3), M.steel, 0, 0, 0);
        rv.position.set(-0.6 + i * 0.3, 1.1, -0.06); w.add(rv);
        const rv2 = rv.clone(); rv2.position.y = -1.1; w.add(rv2);
      }
    }
    // râtelier d'obus à l'arrière
    const rack = mesh(new THREE.BoxGeometry(2.0, 0.1, 0.6), M.dark, 0, 0.95, 3.0); t.add(rack);
    this.rackShells = [];
    this.rackGroup = new THREE.Group(); t.add(this.rackGroup);
    // gyrophare orange sur mât
    t.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.0, 6), M.steel, 0, 3.4, 2.4));
    this.beacon = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.25, 10), M.amber, 0, 4.5, 2.4); t.add(this.beacon);
    this.beaconMat = M.amber;

    this.buildCradle();
    this.dial = new DialConsole(t);
  }

  // --- Berceau (bascule en hauteur) et tube (recule) ---------------------------
  buildCradle() {
    const c = new THREE.Group(); c.position.y = PIVOT_H; this.turret.add(c); this.cradle = c;
    // tourillons
    const tr = mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.4, 12), M.steel); tr.rotation.z = Math.PI / 2; c.add(tr);
    // manchon de berceau
    const sleeve = mesh(new THREE.CylinderGeometry(0.52, 0.52, 3.2, 16), M.paint);
    sleeve.rotation.x = Math.PI / 2; sleeve.position.z = -0.3; c.add(sleeve);
    for (const z of [-1.8, 1.2]) {
      const band = mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.16, 16), M.dark);
      band.rotation.x = Math.PI / 2; band.position.z = z; c.add(band);
    }
    // cylindres de frein de recul et récupérateur (au-dessus)
    this.rods = [];
    for (const sx of [-0.3, 0.3]) {
      const cyl = mesh(new THREE.CylinderGeometry(0.17, 0.17, 2.9, 12), M.steel);
      cyl.rotation.x = Math.PI / 2; cyl.position.set(sx, 0.68, -0.5); c.add(cyl);
      const capF = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 12), M.dark); capF.rotation.x = Math.PI / 2; capF.position.set(sx, 0.68, -1.95); c.add(capF);
    }
    // secteur denté de hausse (sous l'axe)
    const arc = new THREE.Shape();
    const a0 = Math.PI * 0.95, a1 = Math.PI * 1.55, R1 = 1.65, R0 = 1.35;
    arc.absarc(0, 0, R1, a0, a1, false);
    arc.lineTo(Math.cos(a1) * R0, Math.sin(a1) * R0);
    arc.absarc(0, 0, R0, a1, a0, true);
    const arcGeo = new THREE.ExtrudeGeometry(arc, { depth: 0.16, bevelEnabled: false, curveSegments: 20 });
    arcGeo.rotateY(Math.PI / 2); // forme dans le plan (z, y)
    const sector = mesh(arcGeo, M.dark, -0.62, 0, 0); c.add(sector);
    for (let i = 0; i <= 22; i++) {
      const a = a0 + (a1 - a0) * (i / 22);
      // dans le plan (z,y) après rotation : z = -cos(a)·R, y = sin(a)·R
      const tooth = mesh(new THREE.BoxGeometry(0.16, 0.1, 0.07), M.steel, -0.54, Math.sin(a) * (R1 + 0.04), -Math.cos(a) * (R1 + 0.04));
      tooth.rotation.x = -a; c.add(tooth);
    }
    // bras du secteur
    const arm = mesh(new THREE.BoxGeometry(0.12, 0.12, 1.7), M.paint, -0.55, -0.6, 0.55); arm.rotation.x = 0.8; c.add(arm);

    // ----- le tube (groupe qui recule) -----
    const b = new THREE.Group(); c.add(b); this.barrel = b;
    const prof = [
      [0, -0.2], [0.45, -0.2], [0.45, 0.0], [0.42, 0.05], [0.42, 1.3], [0.37, 1.5], [0.35, 3.0], [0.31, 5.5],
      [0.28, 7.2], [0.28, 7.6], [0.18, 7.6], [0.18, 7.3], [0.16, 6.0], [0.16, 0.3], [0, 0.3],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const tubeGeo = new THREE.LatheGeometry(prof, 20);
    tubeGeo.rotateX(-Math.PI / 2); tubeGeo.translate(0, 0, 1.6 - 0.2);
    b.add(mesh(tubeGeo, heatMat));
    // bagues de renfort
    for (const [z, r] of [[-1.2, 0.41], [-2.6, 0.38], [-4.1, 0.35]]) {
      const band = mesh(new THREE.CylinderGeometry(r, r, 0.18, 18), M.dark); band.rotation.x = Math.PI / 2; band.position.z = z; b.add(band);
    }
    // frein de bouche (avec fentes)
    const mb = new THREE.Group(); mb.position.z = -BARREL_LEN + 1.65 - 1.6 - 0.15; b.add(mb); this.muzzleBrake = mb;
    mb.position.z = -(7.6 - 1.4) - 0.35;
    mb.add(mesh(new THREE.BoxGeometry(0.78, 0.6, 0.95), M.dark));
    for (const sx of [-1, 1]) for (const z of [-0.25, 0.1]) mb.add(mesh(new THREE.BoxGeometry(0.05, 0.42, 0.2), new THREE.MeshBasicMaterial({ color: '#0b0b0b' }), sx * 0.4, 0, z));
    const bore = mesh(new THREE.CircleGeometry(0.16, 12), new THREE.MeshBasicMaterial({ color: '#050505' }), 0, 0, -0.48);
    bore.rotation.y = Math.PI; mb.add(bore);
    // bloc de culasse (anneau) + coin coulissant
    b.add(mesh(new THREE.BoxGeometry(1.15, 1.15, 0.9), M.paint2, 0, 0, 1.55));
    b.add(mesh(new THREE.BoxGeometry(1.2, 0.18, 0.95), M.dark, 0, 0.5, 1.55));
    this.wedge = mesh(new THREE.BoxGeometry(0.85, 0.75, 0.55), M.steel, 0, 0, 1.6); b.add(this.wedge);
    this.lever = new THREE.Group(); this.lever.position.set(0.62, 0.2, 1.75); b.add(this.lever);
    this.lever.add(mesh(new THREE.BoxGeometry(0.08, 0.08, 0.8), M.chrome, 0, 0, 0.35));
    this.lever.add(mesh(new THREE.SphereGeometry(0.09, 8, 6), M.red, 0, 0, 0.75));
    // tiges de piston (sortent des cylindres quand le tube recule)
    for (const sx of [-0.3, 0.3]) {
      const rod = mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.2, 8), M.chrome);
      rod.rotation.x = Math.PI / 2; rod.position.set(sx, 0.68, 0.4); b.add(rod);
      const clamp = mesh(new THREE.BoxGeometry(0.3, 0.3, 0.2), M.dark, sx, 0.68, 1.45); b.add(clamp);
    }
    // obus en cours de chargement (dans l'espace du berceau, derrière la culasse)
    this.loadShell = new THREE.Mesh(shellGeometry(1.15), M.brass);
    this.loadShell.visible = false; c.add(this.loadShell);
    // plateau de chargement articulé
    this.tray = new THREE.Group(); this.tray.position.set(0, -0.25, 2.1); c.add(this.tray);
    this.tray.add(mesh(new THREE.BoxGeometry(0.5, 0.06, 1.6), M.steel, 0, 0, 0.8));
    for (const sx of [-0.25, 0.25]) this.tray.add(mesh(new THREE.BoxGeometry(0.05, 0.18, 1.6), M.steel, sx, 0.08, 0.8));
    // refouloir
    this.rammer = mesh(new THREE.BoxGeometry(0.16, 0.16, 0.5), M.red, 0, 0.05, 3.6); c.add(this.rammer);
    this.rammer.visible = false;
  }

  // ---------------------------------------------------------------------------
  pivotWorld(out = new THREE.Vector3()) {
    return out.set(this.root.position.x, this.root.position.y + 1.0 + PIVOT_H, this.root.position.z);
  }

  muzzleWorld(out = new THREE.Vector3()) {
    this.muzzleBrake.updateWorldMatrix(true, false);
    return out.setFromMatrixPosition(this.muzzleBrake.matrixWorld);
  }

  dirWorld(out = new THREE.Vector3()) {
    return out.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
  }

  // Calcule l'orientation pour toucher (x, z). Renvoie {ok, reason, dist, time}
  solve(x, z) {
    const p = this.pivotWorld();
    const ty = heightAt(x, z) + 0.5;
    const dx = x - p.x, dz = z - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 60) return { ok: false, reason: 'Trop près du canon' };
    const L = BARREL_LEN;
    const v = MUZZLE_SPEED, g = GRAVITY;
    // on résout depuis la bouche (itération : la bouche dépend de l'angle)
    let pitch = 0.1;
    for (let it = 0; it < 4; it++) {
      const dd = d - Math.cos(pitch) * L;
      const dy = ty - (p.y + Math.sin(pitch) * L);
      const disc = v ** 4 - g * (g * dd * dd + 2 * dy * v * v);
      if (disc < 0) return { ok: false, reason: 'Hors de portée' };
      pitch = Math.atan((v * v - Math.sqrt(disc)) / (g * dd)); // tir tendu
    }
    if (pitch > 0.8) return { ok: false, reason: 'Hors de portée' };
    this.lastDist = d;
    if (pitch < -0.1) pitch = -0.1;
    const yaw = Math.atan2(-dx, -dz);
    const time = (d - Math.cos(pitch) * L) / (v * Math.cos(pitch));
    return { ok: true, yaw, pitch, dist: d, time };
  }

  aimAt(x, z) {
    const s = this.solve(x, z);
    if (!s.ok) return s;
    // chemin le plus court en rotation
    let dy = s.yaw - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.targetYaw = this.yaw + dy;
    this.targetPitch = s.pitch;
    this.aimed = true;
    return s;
  }

  get isAiming() { return Math.abs(this.targetYaw - this.yaw) > 0.002 || Math.abs(this.targetPitch - this.pitch) > 0.002; }
  get ammo() { return this.rack.length; }
  get canFire() { return this.phase === 'ready' && !this.isAiming && this.rack.length > 0; }

  addAmmo(type = 'HE') {
    if (this.rack.length >= MAX_AMMO) return false;
    this.rack.push(type); this.syncRack(); clank(this.pivotWorld(), 1.6); return true;
  }
  setRack(list) { if (list.join() !== this.rack.join()) { this.rack = list.slice(); this.syncRack(); } }
  syncRack() {
    this.rackGroup.clear();
    this.rack.forEach((type, i) => { const s = typedShell(type, 1.1); s.rotation.x = -Math.PI / 2; s.position.set(-0.8 + i * 0.32, 1.0, 3.0); this.rackGroup.add(s); });
  }
  // pointage direct en degrés (azimut depuis le nord, hausse)
  aimDegrees(az, el) {
    let dy = -rad(az) - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.targetYaw = this.yaw + dy; this.targetPitch = rad(el); this.aimed = true;
  }
  get azimuth() { let a = -this.yaw * 180 / Math.PI; a = ((a % 360) + 360) % 360; return a; }
  get elevation() { return this.pitch * 180 / Math.PI; }

  // position du siège (monde) et point de chargement (arrière de la tourelle)
  seatWorld(out = new THREE.Vector3()) { return this.seat.localToWorld(out.set(0, 1.05, 0)); }
  loadPointWorld(out = new THREE.Vector3()) { return this.turret.localToWorld(out.set(0, 1.0, 3.3)); }

  // spec : { type, charge, seed, yaw, pitch } (identique chez tous les joueurs)
  fire(spec) {
    if (this.phase !== 'ready') return false;
    this.shot = spec;
    if (spec.yaw != null) { this.yaw = this.targetYaw = spec.yaw; this.pitch = this.targetPitch = spec.pitch; }
    const i = this.rack.indexOf(spec.type); if (i >= 0) { this.rack.splice(i, 1); this.syncRack(); }
    this.loadShell.material = SHELL_MATS[spec.type] || M.brass;
    this.setPhase('open');
    return true;
  }

  setPhase(p) { this.phase = p; this.phaseT = 0; }

  applyPose() {
    this.turret.rotation.y = this.yaw;
    this.cradle.rotation.x = this.pitch;
    // engrenages couplés à l'orientation
    this.travPinion.rotation.y = -this.yaw * (3.25 / 0.32);
    this.travWheel.rotation.z = this.yaw * 18;
    this.elevPinion.rotation.y = this.pitch * (1.65 / 0.22);
    this.elevWheel.rotation.z = -this.pitch * 30;
    this.barrel.position.z = this.recoil * RECOIL;
    this.wedge.position.x = this.breech * 0.78;
    this.lever.rotation.y = -this.breech * 1.2;
  }

  update(dt, t) {
    // pointage : vitesse limitée, petit amorti
    const prevYaw = this.yaw, prevPitch = this.pitch;
    const ys = 0.42 * dt, ps = 0.22 * dt;
    this.yaw += THREE.MathUtils.clamp(this.targetYaw - this.yaw, -ys, ys);
    this.pitch += THREE.MathUtils.clamp(this.targetPitch - this.pitch, -ps, ps);
    const moving = Math.abs(this.yaw - prevYaw) + Math.abs(this.pitch - prevPitch) > 1e-5;
    this.gearSound.set(moving ? 0.22 : 0, moving ? 70 + Math.random() * 6 : 70);

    this.phaseT += dt;
    const P = this.phaseT;
    switch (this.phase) {
      case 'open': // la culasse s'ouvre (et éjecte la douille du tir précédent)
        this.breech = Math.min(1, P / 0.45);
        if (P > 0.45) {
          clank(this.pivotWorld(), 0.8);
          if (this.hasCasing) { this.ejectCasing(); this.hasCasing = false; }
          this.setPhase('load');
          this.loadShell.visible = true; this.rammer.visible = true;
        }
        break;
      case 'load': { // le plateau se lève, le refouloir pousse l'obus dans la chambre
        const k = Math.min(1, P / 1.1);
        this.tray.rotation.x = -0.15 * Math.sin(k * Math.PI);
        const z = THREE.MathUtils.lerp(3.6, 0.9, easeInOut(k));
        this.loadShell.position.set(0, 0, z);
        this.rammer.position.z = z + 1.55;
        if (P > 1.1) { clank(this.pivotWorld(), 1.2); this.loadShell.visible = false; this.rammer.visible = false; this.setPhase('close'); }
        break;
      }
      case 'close':
        this.breech = 1 - Math.min(1, P / 0.35);
        if (P > 0.35) { clank(this.pivotWorld(), 1.0); this.setPhase('arm'); }
        break;
      case 'arm':
        if (P > 0.45) this.shoot();
        break;
      case 'recoil': // recul brutal puis retour lent par le récupérateur
        if (P < 0.09) this.recoil = P / 0.09;
        else this.recoil = Math.max(0, 1 - easeInOut(Math.min(1, (P - 0.25) / 1.6)) );
        if (P > 0.25 && P < 2.0 && Math.random() < 0.5) {
          const m = this.muzzleWorld();
          spawnSmoke(this.fx.smoke, m, 1, { spread: 0.2, up: 1.0, size: 0.7, life: 2.5, color: '#9a9aa5', alpha: 0.35 });
        }
        if (P > 2.0) { this.recoil = 0; this.setPhase('ready'); }
        break;
    }
    this.applyPose();
    this.updateCasings(dt);
    this.dial.update(dt, { aiming: moving, ready: this.canFire, ammo: this.rack.length, dist: this.lastDist, rack: this.rack });
    this.heat = Math.max(0, this.heat - dt * 0.12);
    heatMat.emissiveIntensity = this.heat * 2.2;

    // gyrophare : tourne et clignote pendant les manœuvres
    const busy = moving || this.phase !== 'ready';
    this.beaconT += dt;
    const on = busy && Math.sin(this.beaconT * 12) > 0;
    this.beaconLight.intensity = on ? 30 : 0;
    this.beacon.material.color.set(on ? '#ffbb44' : '#6b4a1a');
    this.muzzleLight.intensity *= Math.exp(-dt * 14);
  }

  shoot() {
    this.setPhase('recoil');
    this.hasCasing = true;
    const m = this.muzzleWorld();
    const spec = this.shot || { type: 'HE', charge: 2, seed: 1 };
    // dispersion reproductible (même graine chez tous les joueurs)
    const rng = seeded(spec.seed);
    const yaw = this.yaw + rad(0.12) * gauss(rng), pitch = this.pitch + rad(0.08) * gauss(rng);
    const v = CHARGES[spec.charge] * SHELLS[spec.type].speed * (1 + 0.004 * gauss(rng));
    const dir = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    const start = this.pivotWorld().addScaledVector(dir, BL + 0.6);
    this.fx.spawnShell(start, dir.clone().multiplyScalar(v), spec);
    this.heat = 1;
    this.fx.onShot?.(m, dir, spec.charge);
    // flash, flammes, fumée vers l'avant et par les fentes du frein de bouche
    this.muzzleLight.position.copy(m).addScaledVector(dir, 2);
    this.muzzleLight.intensity = 6000;
    spawnFire(this.fx.glow, m.clone().addScaledVector(dir, 1.5), 40, { spread: 2, speed: 22, size: 2.6, life: 0.35 });
    const side = new THREE.Vector3(dir.z, 0, -dir.x).normalize();
    for (const s of [-1, 1]) {
      spawnFire(this.fx.glow, m.clone().addScaledVector(side, s * 0.6), 12, { spread: 0.6, speed: 10, size: 1.5, life: 0.25 });
      spawnSmoke(this.fx.smoke, m.clone().addScaledVector(side, s * 0.8), 14, { spread: 0.8, up: 1.5, size: 2.2, life: 3.5, color: '#a3a3ad', alpha: 0.5, dir: side.clone().multiplyScalar(s), speed: 14 });
    }
    spawnSmoke(this.fx.smoke, m.clone().addScaledVector(dir, 3), 40, { spread: 1.5, up: 1.2, size: 3.2, life: 5, color: '#b0afb8', alpha: 0.55, dir, speed: 18 });
    // poussière soulevée autour de la dalle (onde de choc)
    const base = this.root.position;
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const p = new THREE.Vector3(base.x + Math.cos(a) * 6, base.y + 0.5, base.z + Math.sin(a) * 6);
      this.fx.smoke.emit({ pos: p, vel: new THREE.Vector3(Math.cos(a) * 9, 1.5, Math.sin(a) * 9), life: 2.2, size: 2.2, grow: 2.5, color: new THREE.Color('#7d6d55'), alpha: 0.4, drag: 1.8 });
    }
    spawnSparks(this.fx.glow, m, 18, { speed: 30, life: 0.7 });
    this.fx.shake(1.0);
    boom(m, this.fx.listener(), { big: 1.3, delayed: false });
  }

  ejectCasing() {
    const geo = shellGeometry(1.1);
    const casing = new THREE.Mesh(geo, M.brass);
    // la douille sort par l'arrière de la culasse
    const p = new THREE.Vector3(0, 0, 2.2);
    this.cradle.localToWorld(p);
    casing.position.copy(p);
    casing.quaternion.copy(this.cradle.getWorldQuaternion(new THREE.Quaternion()));
    this.root.parent.add(casing);
    const back = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.casings.push({
      mesh: casing, life: 25,
      vel: back.multiplyScalar(3.5).add(new THREE.Vector3(rand(-0.6, 0.6), 2.5, rand(-0.6, 0.6))),
      spin: new THREE.Vector3(rand(-6, 6), rand(-3, 3), rand(-6, 6)),
    });
    if (this.casings.length > 8) { const old = this.casings.shift(); old.mesh.removeFromParent(); }
  }

  updateCasings(dt) {
    const floor = this.root.position.y + 1.45;
    for (const c of this.casings) {
      c.life -= dt;
      c.vel.y -= 9.81 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.spin.x * dt; c.mesh.rotation.y += c.spin.y * dt; c.mesh.rotation.z += c.spin.z * dt;
      // sol : plancher de la tourelle (approx.) puis la dalle
      const r = Math.hypot(c.mesh.position.x - this.root.position.x, c.mesh.position.z - this.root.position.z);
      const fl = r < 3 ? floor : this.root.position.y + 0.5;
      if (c.mesh.position.y < fl) {
        c.mesh.position.y = fl;
        if (Math.abs(c.vel.y) > 1.2) clank(c.mesh.position, 2.2);
        c.vel.y = -c.vel.y * 0.35; c.vel.x *= 0.6; c.vel.z *= 0.6; c.spin.multiplyScalar(0.5);
        if (Math.abs(c.vel.y) < 0.3) { c.vel.y = 0; c.spin.set(0, 0, 0); }
      }
    }
  }
}

function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
