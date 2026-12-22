// Le mannequin de crash test (vu par les autres joueurs) : marche, assis en voiture, éjecté.
import * as THREE from 'three';
import * as T from './textures.js';

export const DUMMY_COLORS = [0xffc61a, 0xff7a1a, 0x4fc8ff, 0x9be02a];
export const DUMMY_CSS = ['#ffc61a', '#ff7a1a', '#4fc8ff', '#9be02a'];
let target = null;

export class Dummy {
  constructor(scene, slot, name) {
    this.group = new THREE.Group();
    this.corps(slot);
    this.etiquette(name);
    scene.add(this.group);
    this.scene = scene;
    this.walkT = 0; this.spin = 0;
  }

  // le corps : bassin, torse, tête, bras et jambes (le moine a le sien, voir moine.js)
  corps(slot) {
    target ||= T.targetTex();
    const skin = new THREE.MeshStandardMaterial({ color: DUMMY_COLORS[slot % 4], roughness: 0.55 });
    const joint = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.6, metalness: 0.3 });
    const g = this.group;
    const part = (geo, m, x, y, z, parent = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
    const limb = (len, r) => new THREE.CapsuleGeometry(r, len, 4, 8).translate(0, -len / 2 - r * 0.4, 0);
    // bassin, torse
    this.hips = new THREE.Group(); this.hips.position.y = 0.95; g.add(this.hips);
    part(new THREE.BoxGeometry(0.36, 0.2, 0.22), skin, 0, 0, 0, this.hips);
    this.torso = new THREE.Group(); this.torso.position.y = 0.08; this.hips.add(this.torso);
    part(new THREE.CapsuleGeometry(0.17, 0.3, 4, 10).scale(1.15, 1, 0.75), skin, 0, 0.3, 0, this.torso);
    // côtes noires sur la poitrine
    for (let i = 0; i < 3; i++) part(new THREE.BoxGeometry(0.3, 0.025, 0.02), joint, 0, 0.24 + i * 0.08, 0.135, this.torso);
    part(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 8), joint, 0, 0.6, 0, this.torso);
    // tête avec cibles sur les côtés
    this.head = new THREE.Group(); this.head.position.y = 0.72; this.torso.add(this.head);
    part(new THREE.SphereGeometry(0.15, 16, 12).scale(0.92, 1.1, 1), skin, 0, 0.05, 0, this.head);
    const tm = new THREE.MeshBasicMaterial({ map: target, transparent: true, alphaTest: 0.5 });
    for (const s of [-1, 1]) { const d = part(new THREE.CircleGeometry(0.07, 16), tm, s * 0.142, 0.06, 0, this.head); d.rotation.y = s * Math.PI / 2; d.castShadow = false; }
    // « yeux » : deux traits noirs
    for (const s of [-1, 1]) part(new THREE.BoxGeometry(0.05, 0.015, 0.01), joint, s * 0.05, 0.08, 0.145, this.head);
    // bras et jambes (épaule/hanche = pivot)
    const arm = (s) => {
      const sh = new THREE.Group(); sh.position.set(s * 0.25, 0.5, 0); this.torso.add(sh);
      part(new THREE.SphereGeometry(0.06, 8, 8), joint, 0, 0, 0, sh);
      part(limb(0.2, 0.055), skin, 0, 0, 0, sh);
      const el = new THREE.Group(); el.position.y = -0.3; sh.add(el);
      part(new THREE.SphereGeometry(0.05, 8, 8), joint, 0, 0, 0, el);
      part(limb(0.2, 0.05), skin, 0, 0, 0, el);
      return { sh, el };
    };
    const leg = (s) => {
      const hp = new THREE.Group(); hp.position.set(s * 0.11, -0.06, 0); this.hips.add(hp);
      part(limb(0.3, 0.07), skin, 0, 0, 0, hp);
      const kn = new THREE.Group(); kn.position.y = -0.42; hp.add(kn);
      part(new THREE.SphereGeometry(0.06, 8, 8), joint, 0, 0, 0, kn);
      part(limb(0.3, 0.06), skin, 0, 0, 0, kn);
      part(new THREE.BoxGeometry(0.11, 0.07, 0.24), joint, 0, -0.42, 0.05, kn);
      return { hp, kn };
    };
    this.armL = arm(1); this.armR = arm(-1); this.legL = leg(1); this.legR = leg(-1);
  }

  // nom au-dessus de la tête
  etiquette(name) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const x = c.getContext('2d'); x.font = '800 34px Arial'; x.textAlign = 'center'; x.lineWidth = 6; x.strokeStyle = '#000'; x.fillStyle = '#fff';
    x.strokeText(name, 128, 44); x.fillText(name, 128, 44);
    const st = new THREE.CanvasTexture(c); st.colorSpace = THREE.SRGBColorSpace;
    this.label = new THREE.Sprite(new THREE.SpriteMaterial({ map: st, depthTest: false }));
    this.label.scale.set(1.2, 0.3, 1); this.label.position.y = 2.05; this.label.renderOrder = 5; this.group.add(this.label);
  }

  // pose : 'walk' (vitesse), 'sit' (driver: mains au volant), 'fly' (éjecté)
  pose(kind, dt, speed = 0, driver = false) {
    const { armL, armR, legL, legR } = this;
    if (kind === 'sit') {
      this.hips.position.y = 0.0; this.hips.rotation.set(0, 0, 0); this.torso.rotation.x = -0.15;
      legL.hp.rotation.x = legR.hp.rotation.x = -1.45; legL.kn.rotation.x = legR.kn.rotation.x = 1.4;
      if (driver) { armL.sh.rotation.set(-1.25, 0, 0.25); armR.sh.rotation.set(-1.25, 0, -0.25); armL.el.rotation.x = armR.el.rotation.x = -0.35; }
      else { armL.sh.rotation.set(-0.3, 0, 0.1); armR.sh.rotation.set(-0.3, 0, -0.1); armL.el.rotation.x = armR.el.rotation.x = -0.9; }
      return;
    }
    if (kind === 'pray') { // à genoux, mains jointes, tête un peu baissée
      this.spin = 0;
      this.hips.position.y = 0.52; this.hips.rotation.set(0, 0, 0); this.torso.rotation.x = 0.12;
      legL.hp.rotation.x = legR.hp.rotation.x = 0.05; legL.kn.rotation.x = legR.kn.rotation.x = 1.55;
      armL.sh.rotation.set(-0.95, 0, -0.42); armR.sh.rotation.set(-0.95, 0, 0.42); armL.el.rotation.x = armR.el.rotation.x = -1.25;
      this.head.rotation.x = 0.3;
      return;
    }
    this.head.rotation.x = 0;
    if (kind === 'fly') {
      this.spin += dt * 9;
      this.hips.position.y = 0.95; this.hips.rotation.set(this.spin, 0, this.spin * 0.6);
      armL.sh.rotation.set(Math.sin(this.spin * 2) * 1.5, 0, 2.2); armR.sh.rotation.set(Math.cos(this.spin * 2) * 1.5, 0, -2.2);
      legL.hp.rotation.x = Math.sin(this.spin * 3) * 1.2; legR.hp.rotation.x = -Math.sin(this.spin * 3) * 1.2;
      return;
    }
    this.spin = 0;
    this.hips.rotation.set(0, 0, 0); this.torso.rotation.x = Math.min(0.25, speed * 0.03);
    this.walkT += dt * (2 + speed * 1.6);
    const a = Math.min(1, speed / 4) * 0.75, s = Math.sin(this.walkT);
    this.hips.position.y = 0.95 + Math.abs(Math.cos(this.walkT)) * 0.04 * Math.min(1, speed);
    legL.hp.rotation.x = s * a; legR.hp.rotation.x = -s * a;
    legL.kn.rotation.x = Math.max(0, -Math.cos(this.walkT)) * a * 1.2; legR.kn.rotation.x = Math.max(0, Math.cos(this.walkT)) * a * 1.2;
    armL.sh.rotation.set(-s * a * 0.9, 0, 0.12); armR.sh.rotation.set(s * a * 0.9, 0, -0.12);
    armL.el.rotation.x = armR.el.rotation.x = -0.3 - a * 0.4;
    if (this.cam) { armL.sh.rotation.set(-1.2, 0, -0.35); armR.sh.rotation.set(-1.2, 0, 0.35); armL.el.rotation.x = armR.el.rotation.x = -0.7; }
  }

  // le caméraman tient l'appareil à deux mains devant lui
  setCam(on) {
    if (!!this.cam === !!on) return;
    if (on) {
      const g = (this.cam = makeHandCam());
      g.position.set(0, 0.52, 0.3); this.torso.add(g);
    } else { this.torso.remove(this.cam); this.cam = null; }
  }

  dispose() { this.scene.remove(this.group); }
}

// petit appareil photo / caméra de tournage (aussi affiché en vue subjective)
export function makeHandCam() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.17, 0.14), new THREE.MeshStandardMaterial({ color: 0x1c1d21, roughness: 0.5 }));
  g.add(body);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.12, 16), new THREE.MeshStandardMaterial({ color: 0x0c0c0e, metalness: 0.7, roughness: 0.2 }));
  lens.rotation.x = Math.PI / 2; lens.position.set(0.03, 0, 0.12); g.add(lens);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.045, 16), new THREE.MeshStandardMaterial({ color: 0x224466, metalness: 1, roughness: 0 }));
  glass.position.set(0.03, 0, 0.181); g.add(glass);
  const flash = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.02), new THREE.MeshBasicMaterial({ color: 0xeeeeee }));
  flash.position.set(-0.08, 0.06, 0.075); g.add(flash);
  const rec = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2020 }));
  rec.position.set(0.1, 0.07, 0.07); g.add(rec);
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, 0.02), new THREE.MeshStandardMaterial({ color: 0xffc61a }));
  strap.position.set(0, 0.09, -0.02); g.add(strap);
  return g;
}
