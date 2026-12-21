// Effets : fumée, poussière, étincelles, flashs des caméras.
import * as THREE from 'three';

function softTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class Fx {
  constructor(scene) {
    this.scene = scene;
    this.tex = softTex();
    this.parts = [];
    this.flashes = [];
    // lumière de flash réutilisée
    this.flashLight = new THREE.PointLight(0xffffff, 0, 40, 1.2);
    scene.add(this.flashLight);
  }

  spawn(pos, { color = 0xffffff, size = 0.6, grow = 1.5, life = 1.2, vel = null, opacity = 0.6, gravity = 0, additive = false }) {
    if (this.parts.length > 260) return;
    const m = new THREE.SpriteMaterial({ map: this.tex, color, transparent: true, opacity, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    const s = new THREE.Sprite(m); s.position.copy(pos); s.scale.setScalar(size);
    this.scene.add(s);
    this.parts.push({ s, vel: vel || new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.6 + Math.random() * 0.4, (Math.random() - 0.5) * 0.4), life, max: life, size, grow, opacity, gravity });
  }

  smoke(pos, color = 0x666666) { this.spawn(pos, { color, size: 0.5, grow: 2.2, life: 1.6, opacity: 0.45 }); }
  dust(pos, n = 4) {
    for (let i = 0; i < n; i++) this.spawn(pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.1, (Math.random() - 0.5) * 0.6)), { color: 0xcfcac0, size: 0.5, grow: 2.5, life: 0.9, opacity: 0.35, vel: new THREE.Vector3((Math.random() - 0.5) * 2, 0.5 + Math.random(), (Math.random() - 0.5) * 2) });
  }
  sparks(pos, n = 12) {
    for (let i = 0; i < n; i++) this.spawn(pos, { color: 0xffc040, size: 0.12, grow: 0.2, life: 0.4 + Math.random() * 0.3, opacity: 1, additive: true, gravity: 12, vel: new THREE.Vector3((Math.random() - 0.5) * 8, 2 + Math.random() * 4, (Math.random() - 0.5) * 8) });
  }
  // rayon laser vertical (zone interdite) : le mannequin est carbonisé
  laser(pos) {
    if (!this.beamGeo) {
      this.beamGeo = new THREE.CylinderGeometry(0.22, 0.22, 1, 12, 1, true).translate(0, 0.5, 0);
      this.coreGeo = new THREE.CylinderGeometry(0.07, 0.07, 1, 8, 1, true).translate(0, 0.5, 0);
    }
    const g = new THREE.Group(); g.position.set(pos.x, 0, pos.z);
    const glow = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ color: 0xff2010, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
    const core = new THREE.Mesh(this.coreGeo, new THREE.MeshBasicMaterial({ color: 0xffe0d0, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.y = core.scale.y = 12; g.add(glow, core);
    const light = new THREE.PointLight(0xff3010, 60, 14, 1.5); light.position.y = 1; g.add(light);
    this.scene.add(g);
    this.beams = this.beams || []; this.beams.push({ g, glow, core, light, t: 0.7 });
    const p = new THREE.Vector3(pos.x, 0.9, pos.z);
    this.sparks(p, 30);
    for (let i = 0; i < 8; i++) this.spawn(p.clone().add(new THREE.Vector3(0, i * 0.15, 0)), { color: 0x1a1a1a, size: 0.6, grow: 3, life: 2 + Math.random(), opacity: 0.6, vel: new THREE.Vector3((Math.random() - 0.5) * 0.6, 1 + Math.random(), (Math.random() - 0.5) * 0.6) });
    for (let i = 0; i < 6; i++) this.spawn(p, { color: 0xff6020, size: 0.5, grow: 1.5, life: 0.5, opacity: 0.9, additive: true, vel: new THREE.Vector3((Math.random() - 0.5) * 2, 1 + Math.random() * 2, (Math.random() - 0.5) * 2) });
  }

  // flash des caméras haute vitesse
  flash(pos) {
    this.flashLight.position.copy(pos).add(new THREE.Vector3(0, 4, 0));
    this.flashLight.intensity = 400;
  }

  update(dt) {
    if (this.beams) this.beams = this.beams.filter((b) => {
      b.t -= dt; const k = Math.max(0, b.t / 0.7);
      b.glow.material.opacity = 0.6 * k; b.core.material.opacity = k; b.light.intensity = 60 * k;
      b.glow.scale.x = b.glow.scale.z = 0.6 + k;
      if (b.t <= 0) { this.scene.remove(b.g); b.glow.material.dispose(); b.core.material.dispose(); return false; }
      return true;
    });
    this.flashLight.intensity *= Math.exp(-dt * 12);
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) { this.scene.remove(p.s); p.s.material.dispose(); this.parts.splice(i, 1); continue; }
      p.vel.y -= p.gravity * dt;
      p.s.position.addScaledVector(p.vel, dt);
      const k = 1 - p.life / p.max;
      p.s.scale.setScalar(p.size * (1 + k * p.grow));
      p.s.material.opacity = p.opacity * (1 - k);
    }
  }
}
