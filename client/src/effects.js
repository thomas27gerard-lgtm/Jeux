import * as THREE from 'three';

// Petits effets visuels pour l'ambiance de nuit :
// cônes de lumière, matériaux qui brillent (néons), lucioles, étoiles, fumée.

/** Matériau qui "brille" : ses couleurs dépassent 1, donc l'effet bloom le fait rayonner. */
export function glowMaterial(color, strength = 4) {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength) });
}

// Cône de lumière visible (comme quand un phare éclaire dans la brume)
const coneVertex = /* glsl */ `
  varying float vAlong;
  varying float vFacing;
  void main() {
    vAlong = uv.y;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * normal);
    vFacing = abs(dot(n, normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }
`;
const coneFragment = /* glsl */ `
  uniform vec3 color;
  uniform float opacity;
  varying float vAlong;
  varying float vFacing;
  void main() {
    float a = pow(vAlong, 2.2) * pow(vFacing, 1.6) * opacity;
    gl_FragColor = vec4(color * a, 1.0);
  }
`;

/**
 * Crée un cône de lumière qui part de l'origine et pointe vers +Z.
 * À placer dans un objet tourné avec lookAt() vers la cible.
 */
export function lightCone(color, length = 12, radius = 4, opacity = 0.25) {
  const geo = new THREE.ConeGeometry(radius, length, 32, 1, true);
  geo.translate(0, -length / 2, 0);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, opacity: { value: opacity } },
    vertexShader: coneVertex,
    fragmentShader: coneFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 10;
  return mesh;
}

/**
 * Un projecteur : vraie lumière (SpotLight) + cône visible + ampoule qui brille.
 * pos et target en coordonnées du parent.
 */
export function makeSpot(parent, { pos, target, color = 0xfff0d0, intensity = 80, distance = 35, angle = 0.55, shadow = false, cone = 0.22, coneLength, withLight = true }) {
  const light = new THREE.SpotLight(color, withLight ? intensity : 0, distance, angle, 0.5, 1.4);
  light.visible = withLight;
  light.position.copy(pos);
  light.target.position.copy(target);
  if (shadow) {
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.bias = -0.0005;
    light.shadow.normalBias = 0.03;
  }
  parent.add(light, light.target);

  const holder = new THREE.Object3D();
  holder.position.copy(pos);
  parent.add(holder);
  // on tourne le cône (qui pointe vers +Z) dans la direction de la cible
  holder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), target.clone().sub(pos).normalize());
  const len = coneLength ?? Math.min(distance * 0.6, pos.distanceTo(target) * 1.1);
  const c = lightCone(color, len, Math.tan(angle) * len * 0.85, cone);
  holder.add(c);

  // disque lumineux tourné vers l'avant : on ne voit briller le phare que si on est devant
  const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.14, 16), glowMaterial(color, 6));
  holder.add(bulb);
  return { light, holder, cone: c, bulb };
}

/** Étoiles (pas trop : c'est le début de la nuit). */
export function makeStars(count = 900) {
  const pos = [];
  const col = [];
  const rand = Math.random;
  for (let i = 0; i < count; i++) {
    const y = 0.15 + rand() * 0.85; // seulement au-dessus de l'horizon
    const r = Math.sqrt(1 - y * y);
    const a = rand() * Math.PI * 2;
    pos.push(Math.cos(a) * r * 450, y * 450, Math.sin(a) * r * 450);
    const b = 0.5 + rand() * 0.8;
    col.push(b, b, b * (0.9 + rand() * 0.2));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true, opacity: 0.8, depthWrite: false });
  const stars = new THREE.Points(geo, mat);
  stars.renderOrder = -1;
  return stars;
}

// Petite texture ronde et floue (pour les lucioles et la fumée)
function softDot() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.5)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
}
const DOT = softDot();

/** Lucioles qui flottent et clignotent en bordure de forêt. */
export function makeFireflies(count, pickPoint, heightAt) {
  const base = [];
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const [x, z] = pickPoint();
    base.push({ x, z, y: heightAt(x, z) + 0.4 + Math.random() * 2.2, p: Math.random() * 100, s: 0.3 + Math.random() * 0.7 });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.35,
    map: DOT,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  const tint = new THREE.Color(0xc8ff60);
  points.userData.update = (t) => {
    for (let i = 0; i < count; i++) {
      const b = base[i];
      const k = t * b.s + b.p;
      pos[i * 3] = b.x + Math.sin(k * 0.7) * 1.5;
      pos[i * 3 + 1] = b.y + Math.sin(k * 1.3) * 0.4;
      pos[i * 3 + 2] = b.z + Math.cos(k * 0.5) * 1.5;
      const blink = Math.max(0, Math.sin(k * 2.1)) ** 3 * 6; // > 1 : ça brille (bloom)
      col[i * 3] = tint.r * blink;
      col[i * 3 + 1] = tint.g * blink;
      col[i * 3 + 2] = tint.b * blink;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  };
  return points;
}

/** Fumée d'échappement : petites bouffées grises qui montent et grossissent. */
export class Smoke {
  constructor(parent, localPos, scene) {
    this.parent = parent;
    this.localPos = localPos;
    this.scene = scene;
    this.puffs = [];
    this.timer = 0;
    this.material = new THREE.SpriteMaterial({ map: DOT, color: 0x4a4a4a, transparent: true, depthWrite: false, opacity: 0 });
    for (let i = 0; i < 40; i++) {
      const s = new THREE.Sprite(this.material.clone());
      s.visible = false;
      scene.add(s);
      this.puffs.push({ s, life: 0, max: 1, v: new THREE.Vector3() });
    }
  }
  update(dt, rate) {
    this.timer -= dt;
    if (rate > 0 && this.timer <= 0) {
      this.timer = 1 / (6 + rate * 30);
      const p = this.puffs.find((p) => p.life <= 0);
      if (p) {
        this.parent.localToWorld(p.s.position.copy(this.localPos));
        p.max = p.life = 1.2 + Math.random() * 1.2;
        p.v.set((Math.random() - 0.5) * 0.4, 1.2 + rate * 1.5, (Math.random() - 0.5) * 0.4);
        p.s.visible = true;
        p.dark = 0.3 + rate * 0.5;
      }
    }
    for (const p of this.puffs) {
      if (p.life <= 0) continue;
      p.life -= dt;
      const k = 1 - p.life / p.max;
      p.s.position.addScaledVector(p.v, dt);
      p.v.multiplyScalar(1 - dt * 0.8);
      p.s.scale.setScalar(0.3 + k * 2.2);
      p.s.material.opacity = (1 - k) * p.dark * 0.6;
      if (p.life <= 0) p.s.visible = false;
    }
  }
}
