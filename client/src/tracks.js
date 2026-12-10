import * as THREE from 'three';

// Traces de roues et de chenilles dans la terre de la clairière.
// On dessine les traces dans une grande image posée sur le sol (comme un calque).
const HALF = 40; // la zone couverte fait 80 m × 80 m (la clairière, qui est plate)
const RES = 1024; // pixels de l'image (≈ 13 pixels par mètre)
const PX = RES / (HALF * 2);

export class Tracks {
  constructor(scene) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = RES;
    this.g = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({
      map: this.texture,
      transparent: true,
      depthWrite: false,
      roughness: 1,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2).rotateX(-Math.PI / 2), mat);
    plane.position.y = 0.02;
    plane.receiveShadow = true;
    scene.add(plane);
    this.dirty = false;
    this.timer = 0;
    this.last = new Map(); // dernière position marquée pour chaque engin
  }

  // Un "coup de tampon" : un petit rectangle sombre tourné dans le sens de la marche
  stamp(x, z, heading, width, length, alpha, treads) {
    if (Math.abs(x) > HALF || Math.abs(z) > HALF) return;
    const g = this.g;
    g.save();
    g.translate((x + HALF) * PX, (z + HALF) * PX);
    g.rotate(-heading);
    g.fillStyle = `rgba(48,34,22,${alpha})`;
    g.fillRect((-width / 2) * PX, (-length / 2) * PX, width * PX, length * PX);
    if (treads) {
      // les crampons des chenilles : de petites barres plus sombres
      g.fillStyle = `rgba(30,20,12,${alpha * 1.4})`;
      for (let k = -length / 2; k < length / 2; k += 0.22) g.fillRect((-width / 2) * PX, k * PX, width * PX, 0.07 * PX);
    }
    g.restore();
    this.dirty = true;
  }

  // À chaque image : les engins qui roulent laissent des traces
  update(dt, vehicles) {
    for (const v of vehicles) {
      if (!v.trackMarks) continue;
      const p = v.root.position;
      const last = this.last.get(v);
      if (!last) {
        this.last.set(v, p.clone());
        continue;
      }
      const moved = Math.hypot(p.x - last.x, p.z - last.z);
      if (moved < 0.2) continue;
      last.copy(p);
      const { halfWidth, width, axles, treads } = v.trackMarks;
      const s = Math.sin(v.heading);
      const c = Math.cos(v.heading);
      for (const az of axles) {
        for (const side of [-1, 1]) {
          const lx = side * halfWidth;
          this.stamp(p.x + lx * c + az * s, p.z - lx * s + az * c, v.heading, width, 0.3, treads ? 0.16 : 0.12, treads);
        }
      }
    }
    // on renvoie l'image à la carte graphique 5 fois par seconde (c'est assez, et ça ne fait pas ramer)
    this.timer -= dt;
    if (this.dirty && this.timer <= 0) {
      this.texture.needsUpdate = true;
      this.dirty = false;
      this.timer = 0.2;
    }
  }
}
