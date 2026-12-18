// La voiture d'essai affichée : carrosserie, vitres, intérieur (on la voit de dedans !),
// roues qui tournent et braquent, suspension, feux, cibles de crash test, panneau de panne.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CAR, VEH } from './physics.js';
import { CAR_COLORS, PANNES } from './levels.js';
import * as T from './textures.js';

const mat = (o) => new THREE.MeshStandardMaterial(o);
let shared = null;
function sharedMats() {
  if (shared) return shared;
  const target = T.targetTex();
  shared = {
    tire: mat({ color: 0x1a1a1a, roughness: 0.95 }),
    rim: mat({ color: 0xc9ccd2, metalness: 0.8, roughness: 0.3 }),
    black: mat({ color: 0x15161a, roughness: 0.7 }),
    interior: mat({ color: 0x2a2c31, roughness: 0.9 }),
    seat: mat({ color: 0x3d3f46, roughness: 0.95 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xa8d0ff, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.4, side: THREE.DoubleSide, depthWrite: false }),
    target: new THREE.MeshBasicMaterial({ map: target, transparent: true, alphaTest: 0.5 }),
    hub: new THREE.MeshStandardMaterial({ map: target, roughness: 0.5 }),
    plate: new THREE.MeshBasicMaterial({ map: T.textTex('ESSAI', { w: 256, h: 64, bg: '#fff', fg: '#111' }) }),
    tireGeo: new THREE.CylinderGeometry(CAR.wheelR, CAR.wheelR, 0.26, 22),
    rimGeo: new THREE.CylinderGeometry(CAR.wheelR * 0.62, CAR.wheelR * 0.62, 0.27, 16),
    hubGeo: new THREE.CircleGeometry(CAR.wheelR * 0.5, 20),
  };
  shared.tireGeo.rotateZ(Math.PI / 2);
  shared.rimGeo.rotateZ(Math.PI / 2);
  return shared;
}

export class CarMesh {
  constructor(scene, spec, id) {
    const S = sharedMats();
    this.id = id;
    this.spec = spec;
    this.kind = 'car'; this.V = VEH.car;
    this.pannes = spec.pannes || [];
    const g = (this.group = new THREE.Group());
    const color = CAR_COLORS[spec.color % CAR_COLORS.length];
    const paint = (this.paint = mat({ color, roughness: 0.35, metalness: 0.25 }));
    // carrosserie basse
    const body = new THREE.Mesh(new RoundedBoxGeometry(CAR.hx * 2, 0.66, CAR.hz * 2, 3, 0.16), paint);
    body.position.y = 0.08; g.add(body);
    // capot légèrement plus bas que la ceinture de caisse : on ajoute un « nez » arrondi
    const nose = new THREE.Mesh(new RoundedBoxGeometry(CAR.hx * 2 - 0.04, 0.3, 0.6, 3, 0.12), paint);
    nose.position.set(0, -0.06, CAR.hz - 0.15); g.add(nose);
    // plancher de l'habitacle (ce qu'on voit d'en haut, depuis l'intérieur)
    const floorIn = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.05), S.interior);
    floorIn.rotation.x = -Math.PI / 2; floorIn.position.set(0, 0.418, -0.2); g.add(floorIn);
    // tableau de bord
    const dash = new THREE.Mesh(new RoundedBoxGeometry(1.6, 0.18, 0.45, 2, 0.06), S.interior); dash.position.set(0, 0.47, 0.75); g.add(dash);
    // compteur lumineux
    const gauge = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.12), new THREE.MeshBasicMaterial({ color: 0x40e0ff }));
    gauge.position.set(0.42, 0.565, 0.6); gauge.rotation.x = -1.1; g.add(gauge);
    // volant
    const wheelPivot = (this.steeringWheel = new THREE.Group());
    wheelPivot.position.set(0.42, 0.5, 0.45); wheelPivot.rotation.x = -0.75;
    const sw = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 8, 24), S.black); wheelPivot.add(sw);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.03), S.black); wheelPivot.add(bar);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12), mat({ color: 0xffd21a })); pad.rotation.x = Math.PI / 2; wheelPivot.add(pad);
    g.add(wheelPivot);
    // auto-école : un 2e volant côté passager (double commande)
    if (spec.ecole) {
      const w2 = (this.steeringWheel2 = wheelPivot.clone());
      w2.position.x = -0.42; g.add(w2);
      const roof = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.26, 0.3, 2, 0.06), mat({ color: 0x1a4fd6 }));
      roof.position.set(0, 1.18, -0.3); g.add(roof);
      const a = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.2), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      const big = T.textTex ? new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.22), new THREE.MeshBasicMaterial({ map: T.textTex('AUTO-ÉCOLE', { w: 256, h: 64, bg: '#1a4fd6', fg: '#fff' }) })) : a;
      for (const sz of [1, -1]) { const m = big.clone(); m.position.set(0, 1.18, -0.3 + sz * 0.152); if (sz < 0) m.rotation.y = Math.PI; g.add(m); }
    }
    // sièges
    for (const [x, , z] of CAR.seats) {
      const back = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.62, 0.12, 2, 0.04), S.seat); back.position.set(x, 0.32, z - 0.3); back.rotation.x = -0.12; g.add(back);
      const head = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.18, 0.1, 2, 0.04), S.seat); head.position.set(x, 0.74, z - 0.34); g.add(head);
    }
    // haut des portières (on ne voit pas le sol à travers la carrosserie depuis l'intérieur)
    for (const sx of [-1, 1]) {
      const d = new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.18, 2.3, 2, 0.04), paint); d.position.set(sx * (CAR.hx - 0.06), 0.47, -0.25); g.add(d);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 2.1), S.interior); trim.position.set(sx * (CAR.hx - 0.13), 0.47, -0.25); g.add(trim);
    }
    // toit et montants
    const roof = new THREE.Mesh(new RoundedBoxGeometry(1.56, 0.08, 1.55, 2, 0.04), paint); roof.position.set(0, 1.02, -0.3); g.add(roof);
    const pillar = (x, z, tilt) => { const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.66, 0.07), paint); p.position.set(x, 0.72, z); p.rotation.x = tilt; g.add(p); };
    pillar(-0.76, 0.66, -0.55); pillar(0.76, 0.66, -0.55); pillar(-0.76, -1.15, 0.45); pillar(0.76, -1.15, 0.45);
    pillar(-0.77, -0.32, 0); pillar(0.77, -0.32, 0);
    // vitres
    const glass = (w, h, x, y, z, rx, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), S.glass); m.position.set(x, y, z); m.rotation.set(rx, ry, 0, 'YXZ'); m.renderOrder = 2; g.add(m); };
    glass(1.5, 0.74, 0, 0.71, 0.68, -0.98, 0); // pare-brise (incliné)
    glass(1.5, 0.7, 0, 0.71, -1.16, 0.85, 0); // lunette arrière
    glass(1.85, 0.56, -0.78, 0.71, -0.25, 0, Math.PI / 2);
    glass(1.85, 0.56, 0.78, 0.71, -0.25, 0, -Math.PI / 2);
    // pare-chocs
    for (const z of [CAR.hz + 0.02, -CAR.hz - 0.02]) { const b = new THREE.Mesh(new RoundedBoxGeometry(1.86, 0.2, 0.18, 2, 0.06), S.black); b.position.set(0, -0.12, z); g.add(b); }
    // feux
    this.headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6d8, emissiveIntensity: 1.2 });
    this.tailMat = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1a1a, emissiveIntensity: 0.4 });
    this.revMat = new THREE.MeshStandardMaterial({ color: 0x888888, emissive: 0xffffff, emissiveIntensity: 0 });
    this.blinkMat = new THREE.MeshStandardMaterial({ color: 0x663300, emissive: 0xff8a00, emissiveIntensity: 0 });
    for (const s of [-1, 1]) {
      const h = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.14, 0.06, 2, 0.03), this.headMat); h.position.set(s * 0.6, 0.2, CAR.hz + 0.01); g.add(h);
      const t = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.14, 0.06, 2, 0.03), this.tailMat); t.position.set(s * 0.6, 0.24, -CAR.hz - 0.01); g.add(t);
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.05), this.revMat); r.position.set(s * 0.28, 0.24, -CAR.hz - 0.01); g.add(r);
      for (const z of [CAR.hz - 0.05, -CAR.hz + 0.05]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.16), this.blinkMat); b.position.set(s * (CAR.hx + 0.005), 0.24, z); g.add(b); }
    }
    // cibles de crash test (portières, capot, toit) et numéro d'essai
    const decal = (x, y, z, ry, size = 0.36, rx = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), S.target); m.position.set(x, y, z); m.rotation.set(rx, ry, 0, 'YXZ'); g.add(m); };
    for (const s of [-1, 1]) { decal(s * (CAR.hx + 0.012), 0.12, 0.45, s * Math.PI / 2); decal(s * (CAR.hx + 0.012), 0.12, -0.95, s * Math.PI / 2); }
    decal(0, 0.418, 1.55, 0, 0.42, -Math.PI / 2);
    decal(0, 1.066, -0.3, 0, 0.42, -Math.PI / 2);
    const num = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.15), new THREE.MeshBasicMaterial({ map: T.textTex(`ESSAI ${String(id + 1).padStart(2, '0')}`, { w: 256, h: 64, bg: '#111', fg: '#ffd21a' }) }));
    for (const s of [-1, 1]) { const n = num.clone(); n.position.set(s * (CAR.hx + 0.012), -0.08, -0.25); n.rotation.y = s * Math.PI / 2; g.add(n); }
    // roues : pivot de braquage + roue qui tourne
    this.wheels = CAR.wheels.map(([x, y, z], i) => {
      const pivot = new THREE.Group(); pivot.position.set(x, y, z);
      const spin = new THREE.Group(); pivot.add(spin);
      const tire = new THREE.Mesh(S.tireGeo, S.tire); spin.add(tire);
      const rim = new THREE.Mesh(S.rimGeo, S.rim); spin.add(rim);
      // cible sur le moyeu : on la voit tourner
      const hub = new THREE.Mesh(S.hubGeo, S.hub); hub.position.x = x > 0 ? 0.14 : -0.14; hub.rotation.y = x > 0 ? Math.PI / 2 : -Math.PI / 2; spin.add(hub);
      g.add(pivot);
      return { pivot, spin, front: i < 2, rot: 0 };
    });
    // panneau de panne (bien visible) + fumée
    if (this.pannes.length) {
      const txt = this.pannes.map((p) => PANNES[p]);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.textTex(['⚠ PANNE ⚠', ...txt], { w: 512, h: 128 + 64 * txt.length, bg: '#d11', fg: '#fff', border: '#ffd21a' }), depthTest: true }));
      sp.scale.set(2.6, (2.6 * (128 + 64 * txt.length)) / 512, 1);
      sp.position.set(0, 2.0, 0); g.add(sp); this.sign = sp;
    }
    g.traverse((o) => { if (o.isMesh && o.material !== S.glass && o.material !== S.target) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(g);
    this.scene = scene;
    // état affiché (interpolé)
    this.pos = new THREE.Vector3(); this.quat = new THREE.Quaternion(); this.vel = new THREE.Vector3();
    this.susp = [CAR.rest, CAR.rest, CAR.rest, CAR.rest]; this.steer = 0; this.speed = 0; this.flags = 0; this.th = 0;
    this.seats = [0, 0, 0, 0];
    this.smokeT = 0;
  }

  // s : tableau de l'instantané (voir Physics.snapshot)
  apply(s) {
    this.pos.set(s[0], s[1], s[2]); this.quat.set(s[3], s[4], s[5], s[6]); this.vel.set(s[7], s[8], s[9]);
    this.steer = s[10]; this.susp = [s[11], s[12], s[13], s[14]]; this.speed = s[15]; this.flags = s[16]; this.th = s[17];
    this.pushers = s[18] || 0;
  }

  update(dt, t, fx) {
    const g = this.group;
    g.position.copy(this.pos); g.quaternion.copy(this.quat);
    const visSteer = this.pannes.includes('inverse') ? this.steer : this.steer;
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      // suspension : la roue descend ou remonte
      const target = CAR.wheels[i][1] - this.susp[i];
      w.pivot.position.y += (target - w.pivot.position.y) * Math.min(1, dt * 30);
      if (w.front) w.pivot.rotation.y = visSteer;
      w.rot += (this.speed / CAR.wheelR) * dt;
      w.spin.rotation.x = w.rot;
    }
    this.steeringWheel.rotation.z = -visSteer * 4;
    if (this.steeringWheel2) this.steeringWheel2.rotation.z = -visSteer * 4;
    const braking = this.flags & 1, rev = this.flags & 2, horn = this.flags & 4;
    this.tailMat.emissiveIntensity = braking ? 3.2 : 0.5;
    this.revMat.emissiveIntensity = rev ? 2.5 : 0;
    this.headMat.emissiveIntensity = horn ? 4 + Math.sin(t * 40) * 2 : 1.2;
    // feux de détresse sur les voitures en panne
    const blink = this.pannes.length && Math.sin(t * 6) > 0;
    this.blinkMat.emissiveIntensity = blink ? 3 : 0;
    if (this.sign) this.sign.position.y = 2.05 + Math.sin(t * 2.5) * 0.08;
    // fumée du capot (moteur HS) ou des pneus qui patinent
    this.smokeT -= dt;
    if (fx && this.smokeT < 0) {
      if (this.pannes.includes('moteur')) {
        fx.smoke(new THREE.Vector3(0, 0.45, 1.5).applyQuaternion(this.quat).add(this.pos), 0x555555);
        this.smokeT = 0.12;
      }
    }
  }

  // position d'un siège (tête du mannequin) dans le monde
  seatWorld(i, out = new THREE.Vector3()) {
    const [x, y, z] = this.V.seats[i];
    return out.set(x, y + 0.8, z).applyQuaternion(this.quat).add(this.pos);
  }
  // position des hanches (pour poser le mannequin)
  seatBase(i, out = new THREE.Vector3()) {
    const [x, y, z] = this.V.seats[i];
    return out.set(x, y, z).applyQuaternion(this.quat).add(this.pos);
  }

  yaw() {
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(this.quat);
    return Math.atan2(f.x, f.z);
  }
  upright() { return new THREE.Vector3(0, 1, 0).applyQuaternion(this.quat).y; }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => { if (o.geometry && !Object.values(sharedMats()).includes(o.geometry)) o.geometry.dispose(); });
  }
}
