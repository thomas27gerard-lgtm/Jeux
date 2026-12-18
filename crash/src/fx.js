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
  // flash des caméras haute vitesse
  flash(pos) {
    this.flashLight.position.copy(pos).add(new THREE.Vector3(0, 4, 0));
    this.flashLight.intensity = 400;
  }

  update(dt) {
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
