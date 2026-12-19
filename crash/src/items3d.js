// Modèles 3D des objets de Crash-Duel (tenus en main, lancés, en vol). Tout est fait avec des formes simples.
import * as THREE from 'three';

const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o });
const G = (color) => new THREE.MeshBasicMaterial({ color });
const add = (g, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); return m;
};
const R = Math.PI / 2;

// la roquette elle-même (pointe vers +z) : corps, ogive rouge, ailerons, tuyère
export function makeRocket(scale = 1) {
  const g = new THREE.Group();
  add(g, new THREE.CylinderGeometry(0.09, 0.09, 0.7, 12), M(0xe8e8e0, { metalness: 0.3 }), 0, 0, 0, R);
  add(g, new THREE.ConeGeometry(0.09, 0.26, 12), M(0xff2a1a), 0, 0, 0.48, R);
  add(g, new THREE.CylinderGeometry(0.092, 0.092, 0.06, 12), M(0x222222), 0, 0, 0.2, R);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const f = add(g, new THREE.BoxGeometry(0.02, 0.16, 0.2), M(0xff2a1a), Math.cos(a) * 0.12, Math.sin(a) * 0.12, -0.26);
    f.rotation.z = a;
  }
  add(g, new THREE.CylinderGeometry(0.06, 0.08, 0.08, 10), M(0x333333, { metalness: 0.7 }), 0, 0, -0.38, R);
  g.scale.setScalar(scale);
  return g;
}

// objet tenu en main (vers -z = devant la caméra)
export function makeItem(kind) {
  const g = new THREE.Group();
  if (kind === 'roquette') {
    // lance-roquettes : tube vert avec poignée et viseur, la roquette dépasse devant
    add(g, new THREE.CylinderGeometry(0.11, 0.11, 0.95, 14, 1, true), M(0x4a5a2a, { side: THREE.DoubleSide }), 0, 0, 0, R);
    add(g, new THREE.TorusGeometry(0.11, 0.025, 6, 16), M(0x2a3218), 0, 0, -0.47);
    add(g, new THREE.TorusGeometry(0.11, 0.025, 6, 16), M(0x2a3218), 0, 0, 0.47);
    add(g, new THREE.BoxGeometry(0.05, 0.16, 0.07), M(0x222222), 0, -0.16, 0.05);
    add(g, new THREE.BoxGeometry(0.05, 0.14, 0.07), M(0x222222), 0, -0.15, 0.25);
    add(g, new THREE.BoxGeometry(0.06, 0.07, 0.14), M(0x111111), 0.0, 0.15, 0.1);
    add(g, new THREE.CircleGeometry(0.03, 10), G(0xff3020), 0.0, 0.15, 0.171);
    const r = makeRocket(0.85); r.rotation.y = Math.PI; r.position.z = -0.42; g.add(r); g.userData.ammo = r;
  } else if (kind === 'mine') {
    add(g, new THREE.CylinderGeometry(0.2, 0.23, 0.09, 18), M(0x3a4a2a, { roughness: 0.7 }), 0, 0, 0);
    add(g, new THREE.CylinderGeometry(0.07, 0.07, 0.05, 12), M(0x666666, { metalness: 0.6 }), 0, 0.06, 0);
    const led = add(g, new THREE.SphereGeometry(0.035, 8, 6), G(0xff2020), 0.12, 0.06, 0); g.userData.led = led;
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; add(g, new THREE.BoxGeometry(0.04, 0.02, 0.04), M(0xcccc22), Math.cos(a) * 0.17, 0.05, Math.sin(a) * 0.17); }
  } else if (kind === 'glace') {
    // pistolet à glace : réservoir bleu, canon blanc, bobines lumineuses
    add(g, new THREE.BoxGeometry(0.12, 0.13, 0.36), M(0xeef6ff), 0, 0, 0.05);
    add(g, new THREE.CylinderGeometry(0.045, 0.06, 0.4, 12), M(0xdfe8f0, { metalness: 0.4 }), 0, 0.02, -0.3, R);
    for (let i = 0; i < 3; i++) add(g, new THREE.TorusGeometry(0.065, 0.015, 6, 14), new THREE.MeshBasicMaterial({ color: 0x7fe6ff }), 0, 0.02, -0.18 - i * 0.1);
    add(g, new THREE.CylinderGeometry(0.06, 0.06, 0.2, 12), new THREE.MeshStandardMaterial({ color: 0x5ad0ff, transparent: true, opacity: 0.7, emissive: 0x1a6080 }), 0, 0.12, 0.08, R);
    add(g, new THREE.BoxGeometry(0.06, 0.16, 0.08), M(0x334455), 0, -0.13, 0.14, -0.3);
  } else if (kind === 'iem') {
    // klaxon IEM : gros pavillon violet sur une poignée, avec une batterie
    add(g, new THREE.CylinderGeometry(0.2, 0.05, 0.38, 18, 1, true), M(0x8a3cff, { side: THREE.DoubleSide, metalness: 0.3 }), 0, 0, -0.25, -R);
    add(g, new THREE.TorusGeometry(0.2, 0.02, 6, 20), new THREE.MeshBasicMaterial({ color: 0xd2a0ff }), 0, 0, -0.44);
    add(g, new THREE.BoxGeometry(0.14, 0.14, 0.2), M(0x2a2a30), 0, 0, 0.05);
    add(g, new THREE.BoxGeometry(0.05, 0.16, 0.07), M(0x111111), 0, -0.14, 0.08);
    add(g, new THREE.SphereGeometry(0.03, 8, 6), G(0x40ff60), 0.05, 0.08, 0.1);
  } else if (kind === 'turbo') {
    // bouteille de nitro rouge avec manomètre
    add(g, new THREE.CylinderGeometry(0.09, 0.09, 0.42, 16), M(0xd81e1e, { metalness: 0.4, roughness: 0.3 }), 0, 0, 0, R);
    add(g, new THREE.SphereGeometry(0.09, 16, 8, 0, Math.PI * 2, 0, R), M(0xd81e1e, { metalness: 0.4, roughness: 0.3 }), 0, 0, -0.21, -R);
    add(g, new THREE.CylinderGeometry(0.03, 0.03, 0.1, 10), M(0xbbbbbb, { metalness: 0.8 }), 0, 0, -0.33, R);
    add(g, new THREE.CylinderGeometry(0.045, 0.045, 0.03, 14), M(0xffffff), 0, 0.1, -0.05);
    add(g, new THREE.BoxGeometry(0.19, 0.05, 0.12), M(0xffffff), 0, 0, 0.05).scale.set(1, 1, 1);
  } else if (kind === 'sniper') {
    // fusil de précision : long canon, crosse, grosse lunette, bipied replié
    const dark = M(0x222428, { metalness: 0.6, roughness: 0.35 }), olive = M(0x5a6a3a);
    add(g, new THREE.CylinderGeometry(0.018, 0.022, 0.8, 10), dark, 0, 0.02, -0.55, R);
    add(g, new THREE.CylinderGeometry(0.032, 0.032, 0.1, 10), dark, 0, 0.02, -0.97, R);
    add(g, new THREE.BoxGeometry(0.07, 0.09, 0.42), olive, 0, 0, -0.05);
    add(g, new THREE.BoxGeometry(0.06, 0.13, 0.26), olive, 0, -0.03, 0.27).rotation.x = -0.15;
    add(g, new THREE.BoxGeometry(0.04, 0.12, 0.05), dark, 0, -0.1, 0.05).rotation.x = 0.3;
    add(g, new THREE.CylinderGeometry(0.035, 0.035, 0.3, 14), dark, 0, 0.1, -0.08, R);
    add(g, new THREE.CylinderGeometry(0.045, 0.035, 0.06, 14), dark, 0, 0.1, -0.25, R);
    add(g, new THREE.CircleGeometry(0.04, 14), new THREE.MeshStandardMaterial({ color: 0x103050, metalness: 1, roughness: 0.05, emissive: 0x0a2040 }), 0, 0.1, -0.281, 0, Math.PI, 0);
    for (const s of [-1, 1]) add(g, new THREE.CylinderGeometry(0.008, 0.008, 0.25, 6), dark, s * 0.02, -0.03, -0.75, R + 0.15, 0, s * 0.1);
  } else if (kind === 'laser') {
    // télécommande du satellite : boîtier jaune, antenne, gros bouton rouge
    add(g, new THREE.BoxGeometry(0.16, 0.06, 0.26), M(0xffc61a), 0, 0, 0);
    add(g, new THREE.CylinderGeometry(0.035, 0.04, 0.03, 14), G(0xff2020), 0, 0.045, -0.04);
    add(g, new THREE.CylinderGeometry(0.008, 0.008, 0.3, 6), M(0x222222), 0.05, 0.15, 0.1, 0.3);
    add(g, new THREE.SphereGeometry(0.02, 8, 6), G(0xff4040), 0.095, 0.29, 0.14);
    add(g, new THREE.BoxGeometry(0.1, 0.01, 0.06), new THREE.MeshBasicMaterial({ color: 0x40ff80 }), 0, 0.031, 0.07);
  }
  g.userData.recoil = kind === 'roquette' || kind === 'sniper';
  return g;
}

// satellite de chantier (vu dans le ciel au-dessus de la cible avant le tir)
export function makeSatellite() {
  const g = new THREE.Group();
  add(g, new THREE.BoxGeometry(1.2, 1.2, 1.6), M(0xd8d8d8, { metalness: 0.5 }));
  for (const s of [-1, 1]) add(g, new THREE.BoxGeometry(3, 0.05, 1.3), M(0x1a3a8a, { metalness: 0.6, roughness: 0.3 }), s * 2.2, 0, 0);
  add(g, new THREE.CylinderGeometry(0.2, 0.45, 0.6, 12), M(0x333333), 0, -0.85, 0);
  add(g, new THREE.SphereGeometry(0.22, 10, 8), G(0xff2010), 0, -1.15, 0);
  return g;
}
