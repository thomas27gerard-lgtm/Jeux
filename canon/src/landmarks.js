import * as THREE from 'three';
import { LANDMARKS, heightAt, waterLevel, mulberry32 } from './world.js';

// Les points de repère de la forêt : lacs, cabanes, grand arbre, pierres levées,
// vieille tour, moulin. Les plus hauts dépassent de la brume et se voient de la colline.

const wood = new THREE.MeshLambertMaterial({ color: '#6b4a32', flatShading: true });
const woodDark = new THREE.MeshLambertMaterial({ color: '#4a3324', flatShading: true });
const stone = new THREE.MeshLambertMaterial({ color: '#7d7a76', flatShading: true });
const mossStone = new THREE.MeshLambertMaterial({ color: '#5b6a55', flatShading: true });
const roofMat = new THREE.MeshLambertMaterial({ color: '#7d3e2c', flatShading: true });
const windowMat = new THREE.MeshBasicMaterial({ color: '#ffb35c' });
const runeMat = new THREE.MeshBasicMaterial({ color: '#8fd8ff' });

function box(w, h, d, mat, x, y, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return m; }

function lake(l, ctx) {
  const g = new THREE.Group();
  const y = waterLevel(l);
  // eau : sombre et brillante, reflet de lune et rides animées
  const mat = new THREE.MeshStandardMaterial({ color: '#0e2236', roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.92 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = ctx.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying vec3 vWp;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float w1 = sin( vWp.x * 0.9 + uTime * 1.3 ) * sin( vWp.z * 0.7 - uTime );
        float w2 = sin( vWp.x * 2.3 - uTime * 2.0 + vWp.z * 1.7 );
        normal = normalize( normal + vec3( w1 * 0.08 + w2 * 0.03, 0.0, w2 * 0.06 ) );`);
  };
  const water = new THREE.Mesh(new THREE.CircleGeometry(l.r + 18, 48), mat);
  water.rotation.x = -Math.PI / 2; water.position.set(l.x, y, l.z);
  g.add(water);
  // nénuphars
  const rng = mulberry32(l.x * 7 + l.z);
  const padGeo = new THREE.CircleGeometry(0.7, 7, 0.3, Math.PI * 1.8);
  const padMat = new THREE.MeshLambertMaterial({ color: '#2f5b3c', side: THREE.DoubleSide });
  for (let i = 0; i < 40; i++) {
    const a = rng() * Math.PI * 2, r = l.r * (0.5 + rng() * 0.6);
    const p = new THREE.Mesh(padGeo, padMat); p.rotation.x = -Math.PI / 2; p.rotation.z = rng() * 6;
    p.position.set(l.x + Math.cos(a) * r, y + 0.03, l.z + Math.sin(a) * r); g.add(p);
  }
  // ponton avec une lanterne
  const a = 0.6, px = l.x + Math.cos(a) * (l.r + 10), pz = l.z + Math.sin(a) * (l.r + 10);
  const dock = new THREE.Group(); dock.position.set(px, y + 0.5, pz); dock.rotation.y = -a + Math.PI / 2; g.add(dock);
  dock.add(box(2.4, 0.15, 12, wood, 0, 0, -6));
  for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) dock.add(box(0.2, 2.2, 0.2, woodDark, sx * 1.1, -0.9, -i * 3.8));
  dock.add(box(0.12, 1.6, 0.12, woodDark, 1.0, 0.8, -11.5));
  const lamp = new THREE.Vector3(1.0, 1.7, -11.5); dock.updateMatrixWorld(true); dock.localToWorld(lamp);
  ctx.halos.add(lamp, '#ffb35c', 9, 0.1); ctx.lightSpots.push(lamp);
  const lb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), windowMat); lb.position.copy(lamp); g.add(lb);
  // barque
  const boat = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.5, 4, 8, 1, false, 0, Math.PI), wood);
  boat.rotation.z = Math.PI / 2; boat.rotation.y = 0.4; boat.position.set(l.x + l.r * 0.3, y + 0.25, l.z - l.r * 0.2); g.add(boat);
  return g;
}

function cabin(l, ctx) {
  const g = new THREE.Group(); const y = heightAt(l.x, l.z);
  g.position.set(l.x, y, l.z); g.rotation.y = (l.x * 0.013) % 6;
  // murs en rondins
  for (let i = 0; i < 9; i++) {
    for (const [w, d, x, z] of [[7, 0.5, 0, 2.75], [7, 0.5, 0, -2.75]]) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, w, 6), wood); log.rotation.z = Math.PI / 2; log.position.set(x, 0.25 + i * 0.42, z); g.add(log);
    }
    for (const x of [-3.25, 3.25]) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 6, 6), woodDark); log.rotation.x = Math.PI / 2; log.position.set(x, 0.45 + i * 0.42, 0); g.add(log);
    }
  }
  const roof = new THREE.Shape(); roof.moveTo(-4, 0); roof.lineTo(0, 2.6); roof.lineTo(4, 0);
  const r = new THREE.Mesh(new THREE.ExtrudeGeometry(roof, { depth: 7, bevelEnabled: false }), roofMat);
  r.rotation.y = Math.PI / 2; r.position.set(-3.5, 3.9, 0); g.add(r);
  g.add(box(6.6, 3.8, 5.2, woodDark, 0, 1.9, 0));
  const win = box(1.1, 0.9, 0.05, windowMat, 1.6, 2.0, 2.92); g.add(win);
  const win2 = box(0.05, 0.9, 1.1, windowMat, 3.42, 2.0, 0.5); g.add(win2);
  g.add(box(1.0, 2.0, 0.05, wood, -1.2, 1.0, 2.92));
  g.add(box(0.8, 2.4, 0.8, stone, -2.6, 4.6, -1.2)); // cheminée
  // porche avec lanterne
  const lamp = new THREE.Vector3(-0.4, 2.4, 3.3); g.updateMatrixWorld(true); g.localToWorld(lamp);
  ctx.halos.add(lamp, '#ffa64d', 12, 0.08); ctx.lightSpots.push(lamp);
  const w = new THREE.Vector3(1.6, 2.0, 3.0); g.localToWorld(w); ctx.halos.add(w, '#ffb35c', 8, 0.03);
  // tas de bois, billot
  for (let i = 0; i < 6; i++) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.4, 6), woodDark); lg.rotation.x = Math.PI / 2; lg.position.set(-4.2, 0.2 + Math.floor(i / 3) * 0.38, -1.5 + (i % 3) * 0.42); g.add(lg); }
  ctx.smokeSources.push(new THREE.Vector3(-2.6, 6, -1.2).applyMatrix4(g.matrixWorld));
  return g;
}

function bigTree(l, ctx) {
  // arbre gigantesque (55 m) : visible au-dessus de la brume
  const g = new THREE.Group(); const y = heightAt(l.x, l.z); g.position.set(l.x, y, l.z);
  const bark = new THREE.MeshLambertMaterial({ color: '#5a3e2e', flatShading: true });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 3.4, 42, 9, 4), bark); trunk.position.y = 21; g.add(trunk);
  for (let i = 0; i < 6; i++) { // racines
    const a = (i / 6) * Math.PI * 2;
    const root = new THREE.Mesh(new THREE.ConeGeometry(1.2, 8, 5), bark);
    root.position.set(Math.cos(a) * 3.5, 1.2, Math.sin(a) * 3.5); root.rotation.set(Math.sin(a) * 1.25, 0, -Math.cos(a) * 1.25); g.add(root);
  }
  const leaf = new THREE.MeshLambertMaterial({ color: '#2e5a47', flatShading: true });
  const leaf2 = new THREE.MeshLambertMaterial({ color: '#3c6d4f', flatShading: true });
  for (const [x, yy, z, r, m] of [[0, 46, 0, 11, leaf], [7, 41, 3, 8, leaf2], [-7, 42, -2, 8.5, leaf], [2, 52, -3, 7, leaf2], [-3, 38, 7, 7, leaf2], [4, 39, -7, 7, leaf]]) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), m); b.position.set(x, yy, z); g.add(b);
  }
  // cabane perchée + guirlande lumineuse
  const deck = new THREE.Group(); deck.position.y = 24; g.add(deck);
  deck.add(box(9, 0.3, 9, wood, 0, 0, 0));
  deck.add(box(4, 3, 4, woodDark, 3, 1.6, 0));
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const p = new THREE.Vector3(Math.cos(a) * 4.6, y + 25.6 + Math.sin(i * 1.7) * 0.2, Math.sin(a) * 4.6).add(new THREE.Vector3(l.x, 0, l.z));
    ctx.halos.add(p, i % 2 ? '#ffd27a' : '#8fe3ff', 3.2, 0.2);
  }
  ctx.lightSpots.push(new THREE.Vector3(l.x, y + 26, l.z));
  // échelle
  for (let i = 0; i < 30; i++) g.add(box(1.2, 0.08, 0.08, wood, 0, 0.8 * i, 3.25 - i * 0.03));
  return g;
}

function stones(l, ctx) {
  const g = new THREE.Group(); const y = heightAt(l.x, l.z); g.position.set(l.x, y, l.z);
  const rng = mulberry32(5);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const h = 4 + rng() * 3;
    const s = new THREE.Mesh(new THREE.BoxGeometry(1.4, h, 0.9), i % 3 ? stone : mossStone);
    s.position.set(Math.cos(a) * 11, h / 2 - 0.3, Math.sin(a) * 11); s.rotation.set((rng() - 0.5) * 0.15, -a, (rng() - 0.5) * 0.15); g.add(s);
    const rune = box(0.4, 0.6, 0.05, runeMat, 0, h * 0.15, 0.47); s.add(rune);
  }
  const altar = new THREE.Mesh(new THREE.CylinderGeometry(2, 2.4, 1, 8), mossStone); altar.position.y = 0.5; g.add(altar);
  ctx.halos.add(new THREE.Vector3(l.x, y + 1.6, l.z), '#6fd1ff', 14, 0.15);
  ctx.lightSpots.push(new THREE.Vector3(l.x, y + 2, l.z));
  return g;
}

function tower(l, ctx) {
  // vieille tour de guet en ruine, avec un feu rouge au sommet (visible de loin)
  const g = new THREE.Group(); const y = heightAt(l.x, l.z); g.position.set(l.x, y, l.z);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.2, 30, 10), stone); body.position.y = 15; g.add(body);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    if (i % 3 === 0) continue; // créneaux cassés
    const c = box(1.4, 1.6, 0.9, stone, Math.cos(a) * 3.3, 30.8, Math.sin(a) * 3.3); c.rotation.y = -a; g.add(c);
  }
  for (const h of [8, 16, 23]) g.add(box(0.7, 1.4, 0.1, windowMat, 0, h, 4.05 - h * 0.025));
  const top = new THREE.Vector3(l.x, y + 32.5, l.z);
  ctx.halos.add(top, '#ff4a3a', 20, 0.25);
  ctx.blinkers.push(top);
  ctx.lightSpots.push(new THREE.Vector3(l.x, y + 3, l.z + 5));
  return g;
}

function mill(l, ctx) {
  // moulin à vent : ailes qui tournent, visibles au-dessus de la brume
  const g = new THREE.Group(); const y = heightAt(l.x, l.z); g.position.set(l.x, y, l.z);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 4, 18, 8), new THREE.MeshLambertMaterial({ color: '#b7a58a', flatShading: true }));
  body.position.y = 9; g.add(body);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(3.2, 4, 8), roofMat); cap.position.y = 20; g.add(cap);
  g.add(box(0.9, 1.2, 0.1, windowMat, 0, 12, -3.0));
  g.add(box(1.2, 2.2, 0.1, wood, 0, 1.1, -3.9));
  const hub = new THREE.Group(); hub.position.set(0, 18, -3.6); g.add(hub);
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group(); arm.rotation.z = (i / 4) * Math.PI * 2; hub.add(arm);
    arm.add(box(0.3, 12, 0.2, woodDark, 0, 6, 0));
    arm.add(box(2.2, 9, 0.05, new THREE.MeshLambertMaterial({ color: '#d8cdb5', side: THREE.DoubleSide }), 1.2, 7, 0.1));
  }
  ctx.spinners.push(hub);
  const lamp = new THREE.Vector3(l.x, y + 3, l.z - 4.5); ctx.halos.add(lamp, '#ffb35c', 9, 0.1); ctx.lightSpots.push(lamp);
  return g;
}

export function createLandmarks(scene, halos) {
  const ctx = { halos, lightSpots: [], smokeSources: [], blinkers: [], spinners: [], uTime: { value: 0 } };
  const builders = { lake, cabin, bigtree: bigTree, stones, tower, mill };
  for (const l of LANDMARKS) scene.add(builders[l.type](l, ctx));
  return {
    lightSpots: ctx.lightSpots,
    smokeSources: ctx.smokeSources,
    update(t, dt, smokePs) {
      ctx.uTime.value = t;
      ctx.spinners.forEach((h) => (h.rotation.z += dt * 0.35));
      if (smokePs && Math.random() < dt * 3) {
        for (const s of ctx.smokeSources) smokePs.emit({ pos: s.clone(), vel: new THREE.Vector3(0.3, 1.2, 0.1), life: 6, size: 1.2, grow: 1.4, color: new THREE.Color('#7c8090'), alpha: 0.3, drag: 0.2 });
      }
    },
  };
}
