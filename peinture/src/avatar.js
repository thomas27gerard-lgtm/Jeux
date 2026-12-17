// Le personnage : une « goutte » avec de grands yeux et un réservoir d'encre dans le dos.
// Deux formes : debout (tir) et flaque (plongée dans l'encre).
import * as THREE from 'three';
import { TEAM_COLORS } from './paint.js';

const eyeWhite = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 });
const pupilMat = new THREE.MeshStandardMaterial({ color: 0x111122, roughness: 0.2 });
const darkMat = new THREE.MeshStandardMaterial({ color: 0x33353d, roughness: 0.5, metalness: 0.3 });
const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transmission: 0, transparent: true, opacity: 0.28, depthWrite: false });

export class Avatar {
  constructor(team, name = '') {
    this.team = team;
    const col = TEAM_COLORS[team];
    this.color = col;
    this.root = new THREE.Group();
    this.bodyMat = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2, emissive: col, emissiveIntensity: 0.08 });
    this.inkMat = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.1, clearcoat: 1, emissive: col, emissiveIntensity: 0.25 });

    // --- forme debout ---
    const stand = new THREE.Group();
    this.stand = stand;
    this.root.add(stand);
    this.squashG = new THREE.Group(); stand.add(this.squashG);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 0.45, 8, 16), this.bodyMat);
    body.position.y = 0.62; body.castShadow = true;
    this.squashG.add(body);
    // goutte sur la tête
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.3, 14), this.bodyMat);
    tip.position.set(0, 1.25, -0.05); tip.rotation.x = -0.35; tip.castShadow = true;
    this.squashG.add(tip);
    this.tip = tip;
    // yeux
    this.eyes = [];
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), eyeWhite);
      e.position.set(0.14 * s, 0.9, 0.3); e.scale.set(1, 1.25, 0.8);
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), pupilMat);
      p.position.set(0, 0.01, 0.09);
      e.add(p);
      this.squashG.add(e);
      this.eyes.push(e);
    }
    // pieds
    this.feet = [];
    for (const s of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), darkMat);
      f.scale.set(1, 0.6, 1.4); f.position.set(0.16 * s, 0.06, 0.05); f.castShadow = true;
      stand.add(f); this.feet.push(f);
    }
    // réservoir
    const tank = new THREE.Group();
    tank.position.set(0, 0.72, -0.36);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.5, 16, 1, true), glassMat);
    tank.add(glass);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 1, 16), this.inkMat);
    tank.add(inner);
    this.tankInk = inner;
    for (const y of [-0.26, 0.26]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.05, 16), darkMat); c.position.y = y; tank.add(c); }
    this.squashG.add(tank);
    // pistolet
    const gun = new THREE.Group();
    gun.position.set(0.42, 0.68, 0.12);
    const gb = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.42), darkMat); gb.castShadow = true; gun.add(gb);
    const nz = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.22, 10), this.bodyMat); nz.rotation.x = Math.PI / 2; nz.position.z = 0.3; gun.add(nz);
    const tankS = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), this.inkMat); tankS.position.set(0, 0.12, -0.05); gun.add(tankS);
    this.squashG.add(gun);
    this.gun = gun;
    // rouleau
    const roller = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.95, 8), darkMat);
    handle.position.set(0, 0.42, 0.42); handle.rotation.x = 0.95; roller.add(handle);
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 1.1, 18), this.inkMat);
    cyl.rotation.z = Math.PI / 2; cyl.position.set(0, 0.17, 0.78); cyl.castShadow = true; roller.add(cyl);
    this.rollerCyl = cyl;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 0.06), darkMat); frame.position.set(0, 0.36, 0.78); roller.add(frame);
    stand.add(roller);
    this.roller = roller;

    // --- forme flaque ---
    const blob = new THREE.Group();
    this.blob = blob;
    const bm = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 14), this.inkMat);
    bm.scale.set(1, 0.42, 1.2); bm.position.y = 0.18; bm.castShadow = true;
    blob.add(bm);
    this.blobMesh = bm;
    this.blobEyes = new THREE.Group();
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), eyeWhite);
      e.position.set(0.12 * s, 0.34, 0.32);
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), pupilMat); p.position.z = 0.06; e.add(p);
      this.blobEyes.add(e);
    }
    blob.add(this.blobEyes);
    blob.visible = false;
    this.root.add(blob);

    // nom au-dessus
    if (name) {
      const c = document.createElement('canvas'); c.width = 256; c.height = 64;
      const g = c.getContext('2d');
      g.font = 'bold 34px system-ui, sans-serif'; g.textAlign = 'center';
      g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.strokeText(name, 128, 44);
      g.fillStyle = '#' + col.getHexString(); g.fillText(name, 128, 44);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
      sp.scale.set(1.6, 0.4, 1); sp.position.y = 1.75; sp.renderOrder = 10;
      this.root.add(sp); this.label = sp;
    }

    this.sq = 1; this.sqV = 0; this.walk = 0; this.flash = 0; this.recoil = 0;
    this.yaw = 0;
  }

  bump(k) { this.sqV += k; } // >0 étire, <0 écrase
  hitFlash() { this.flash = 1; }
  kick() { this.recoil = 1; }

  // s : { form: 'stand'|'dive', submerged, speed, onGround, ink (0-1), weapon, yaw, pitch, alive, climbing }
  update(dt, s) {
    this.root.visible = s.alive;
    if (!s.alive) return;
    // ressort d'écrasement
    this.sqV += (1 - this.sq) * 220 * dt;
    this.sqV *= Math.exp(-dt * 14);
    this.sq += this.sqV * dt;
    const sq = Math.max(0.55, Math.min(1.5, this.sq));
    const side = 1 / Math.sqrt(sq);

    this.root.rotation.y = s.yaw;
    const dive = s.form === 'dive';
    this.stand.visible = !dive;
    this.blob.visible = dive;
    this.flash = Math.max(0, this.flash - dt * 6);
    this.bodyMat.emissiveIntensity = 0.08 + this.flash * 1.2;
    this.inkMat.emissiveIntensity = 0.25 + this.flash * 1.2;
    if (!dive) {
      this.walk += dt * s.speed * 2.2;
      const w = s.onGround ? Math.min(1, s.speed / 5) : 0;
      this.squashG.scale.set(side, sq, side);
      this.squashG.position.y = Math.abs(Math.sin(this.walk)) * 0.08 * w;
      this.squashG.rotation.z = Math.sin(this.walk) * 0.06 * w;
      this.feet[0].position.z = 0.05 + Math.sin(this.walk) * 0.18 * w;
      this.feet[1].position.z = 0.05 - Math.sin(this.walk) * 0.18 * w;
      this.feet[0].position.y = 0.06 + Math.max(0, Math.sin(this.walk)) * 0.08 * w;
      this.feet[1].position.y = 0.06 + Math.max(0, -Math.sin(this.walk)) * 0.08 * w;
      this.tankInk.scale.y = Math.max(0.02, s.ink * 0.48);
      this.tankInk.position.y = -0.24 + Math.max(0.02, s.ink * 0.48) / 2;
      this.gun.visible = s.weapon !== 'roller';
      this.roller.visible = s.weapon === 'roller';
      this.recoil = Math.max(0, this.recoil - dt * 12);
      this.gun.position.z = 0.12 - this.recoil * 0.08;
      this.gun.rotation.x = -s.pitch * 0.8 - this.recoil * 0.2;
      if (s.weapon === 'roller') this.rollerCyl.rotation.x += s.speed * dt * 5;
      this.tip.rotation.z = Math.sin(this.walk * 0.5) * 0.15 * w;
    } else {
      const sub = s.submerged;
      const t = performance.now() * 0.001;
      const wob = 1 + Math.sin(t * 14) * 0.05 * Math.min(1, s.speed / 4);
      const k = sub ? 0.5 : 1;
      this.blobMesh.scale.set(1 * side * k * wob, 0.42 * sq * (sub ? 0.35 : 1), 1.2 * side * k / wob);
      this.blobMesh.position.y = sub ? 0.02 : 0.18;
      this.blobEyes.visible = !sub;
      if (s.climbing) { this.blob.rotation.x = -Math.PI / 2 * 0.9; this.blob.position.y = 0.4; }
      else { this.blob.rotation.x = 0; this.blob.position.y = 0; }
    }
  }
}
