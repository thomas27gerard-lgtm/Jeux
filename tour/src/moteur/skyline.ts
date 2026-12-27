// The city round the block: towers and mid-rises on the lots beyond the streets, for scale and
// a skyline behind the tower. Drawn only (one instanced mesh of boxes, a facade shader with
// floors, windows and lights left on): nothing here is in the physics, so it costs next to
// nothing. The lots south and south-west of the block stay open (parks), where the views of
// the tower are taken from.

import { abs, cameraPosition, float, floor, fract, hash, instanceIndex, normalWorld, positionWorld, select, smoothstep, step, varying, vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { random } from './world.ts';

const STOREY = 3.2;

/** (Démolition à 6: the buildings stand in rings outside the arena, from `inner` m out, instead of on city lots.) */
export function skyline(inner: number, seed = 17): THREE.Mesh {
  const rnd = random(seed);
  const boxes: { x: number; y: number; w: number; d: number; h: number; tone: number }[] = [];
  for (let ring = 0; ring < 3; ring++) {
    const r = inner + 14 + ring * 42;
    const n = Math.floor((2 * Math.PI * r) / 34);
    for (let k = 0; k < n; k++) {
      if (rnd() < 0.18) continue;
      const a = ((k + rnd() * 0.5) / n) * 2 * Math.PI;
      const size = 14 + rnd() * 9;
      const h = [8, 16, 30][ring] + rnd() * [14, 34, 70][ring];
      boxes.push({ x: Math.cos(a) * (r + rnd() * 10), y: Math.sin(a) * (r + rnd() * 10), w: size, d: size * (0.8 + rnd() * 0.4), h, tone: rnd() });
    }
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), facade(), boxes.length);
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  const palette = [0xb9b2a4, 0xa7a9ab, 0x8f8a80, 0xc8bda8, 0x7d8388, 0xd2cabb];
  boxes.forEach((b, k) => {
    m.makeScale(b.w, b.d, b.h).setPosition(b.x, b.y, b.h / 2);
    mesh.setMatrixAt(k, m);
    mesh.setColorAt(k, c.setHex(palette[Math.floor(b.tone * palette.length)]));
  });
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * Facades from world position, two kinds by building: glass curtain walls (glass floor to
 * floor, thin spandrels and mullions, reflecting the sky) and concrete blocks with ribbon
 * windows; a few rooms lit, dimly (it's day); roofs plain.
 */
function facade(): THREE.MeshStandardNodeMaterial {
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 });
  const p = varying(positionWorld) as unknown as THREE.Node<'vec3'>;
  const n = varying(normalWorld) as unknown as THREE.Node<'vec3'>;
  const curtain = varying(hash(instanceIndex.add(7))).greaterThan(0.55);
  const roof = n.z.greaterThan(0.5);
  const across = select(abs(n.x).greaterThan(0.5), p.y, p.x);
  const up = p.z.div(STOREY);
  const floorId = floor(up);
  const bay = floor(across.div(1.25));
  const inFloor = fract(up);
  const inBay = fract(across.div(1.25));
  // Curtain wall: glass but for a thin band at each floor and slim mullions; ribbon windows:
  // a band of glass along each floor, mullions every other bay
  const curtainGlass = step(0.14, inFloor).mul(step(0.06, inBay));
  const ribbon = step(0.34, inFloor).mul(step(inFloor, 0.84)).mul(step(0.05, fract(across.div(2.5))));
  const lobby = step(p.z, 4.2).mul(step(0.5, p.z));
  const glass = select(curtain, curtainGlass, ribbon).max(lobby).mul(select(roof, float(0), float(1))).mul(step(0.4, p.z));
  const isGlass = glass.greaterThan(0.5);
  const room = hash(floorId.mul(131).add(bay.mul(17)).add(floor(p.x.add(p.y).mul(0.1))));
  const lit = step(0.93, room).mul(glass);
  const wall = vec3(1).mul(hash(floorId.mul(7).add(floor(across.div(6)))).mul(0.06).add(0.94)).mul(select(roof, float(0.62), float(1)));
  const tint = select(curtain, vec3(0.1, 0.14, 0.18), vec3(0.06, 0.07, 0.08));
  const glassColour = tint.mul(hash(bay.add(floorId.mul(3))).mul(0.4).add(0.8));
  material.colorNode = select(isGlass, glassColour, wall) as unknown as THREE.Node<'color'>;
  material.roughnessNode = select(isGlass, select(curtain, float(0.06), float(0.15)), float(0.88));
  material.metalnessNode = select(isGlass, select(curtain, float(0.85), float(0.5)), float(0));
  const far = smoothstep(float(60), float(400), p.sub(cameraPosition).length());
  material.emissiveNode = vec3(1.0, 0.74, 0.46).mul(lit).mul(far.mul(0.3).add(0.35)) as unknown as THREE.Node<'color'>;
  return material;
}
