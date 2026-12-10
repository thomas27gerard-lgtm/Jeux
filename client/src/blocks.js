import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getGroundHeight } from './world.js';

// Blocs de béton "Lego" : on les empile, ils s'alignent tout seuls sur une grille.
export const CELL = 1.2; // taille d'une case de la grille (m)
export const BLOCK = { length: 2 * CELL, width: CELL, height: CELL }; // un bloc = 2 cases × 1 case
// Les pièces de construction : taille en cases (sx le long, sz en travers, h en hauteur)
export const PIECES = {
  bloc: { name: 'Bloc', sx: 2, sz: 1, h: 1 },
  pilier: { name: 'Pilier', sx: 1, sz: 1, h: 2 },
};

// Texture de béton (un peu de bruit et de taches)
function concreteTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#a3a19a';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2500; i++) {
    const v = 120 + Math.random() * 70;
    g.fillStyle = `rgba(${v},${v},${v - 6},${Math.random() * 0.35})`;
    const s = Math.random() * 3 + 0.5;
    g.fillRect(Math.random() * 256, Math.random() * 256, s, s);
  }
  for (let i = 0; i < 12; i++) {
    g.fillStyle = `rgba(70,68,60,${Math.random() * 0.12})`;
    g.beginPath();
    g.arc(Math.random() * 256, Math.random() * 256, 10 + Math.random() * 30, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Forme d'une pièce : un pavé + des "plots" ronds sur le dessus (comme un Lego). L'origine est en bas au centre.
function pieceGeometry({ sx, sz, h }) {
  const L = sx * CELL;
  const W = sz * CELL;
  const H = h * CELL;
  const body = new THREE.BoxGeometry(L - 0.04, H, W - 0.04);
  body.translate(0, H / 2, 0);
  // un petit chanfrein visuel : une bande plus sombre en bas (rainure)
  const parts = [body];
  for (let i = 0; i < sx; i++) {
    const stud = new THREE.CylinderGeometry(0.3, 0.3, 0.16, 20);
    stud.translate((i - (sx - 1) / 2) * CELL, H + 0.08, 0);
    parts.push(stud);
  }
  return mergeGeometries(parts);
}
const typeOf = (obj) => PIECES[obj.userData.type || 'bloc'];

export class BlockSystem {
  constructor(scene, colliders) {
    this.scene = scene;
    this.colliders = colliders;
    this.blocks = [];
    this.geometries = Object.fromEntries(Object.entries(PIECES).map(([k, p]) => [k, pieceGeometry(p)]));
    this.geometry = this.geometries.bloc;
    this.material = new THREE.MeshStandardMaterial({ map: concreteTexture(), roughness: 0.95 });

    // Aperçu de l'endroit où le bloc va se poser (fantôme vert fluo)
    this.ghost = new THREE.Mesh(
      this.geometry,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7dff3a).multiplyScalar(1.6), transparent: true, opacity: 0.28, depthWrite: false })
    );
    this.ghost.visible = false;
    scene.add(this.ghost);

    // Grille lumineuse qui apparaît quand on transporte un bloc
    this.grid = new THREE.GridHelper(64.8, 54, 0x7dff3a, 0x7dff3a);
    this.grid.material.transparent = true;
    this.grid.material.opacity = 0;
    this.grid.material.depthWrite = false;
    this.grid.position.y = 0.04;
    scene.add(this.grid);
  }

  // Crée une pièce posée sur la grille, au-dessus de ce qu'il y a déjà (type : "bloc" ou "pilier")
  spawn(x, z, rotY = 0, type = 'bloc') {
    const m = new THREE.Mesh(this.geometries[type], this.material);
    m.userData.type = type;
    m.castShadow = m.receiveShadow = true;
    m.userData.isBlock = true;
    m.rotation.y = rotY;
    m.position.set(x, 100, z); // on le "lâche" de haut : il se pose sur ce qu'il y a dessous
    this.scene.add(m);
    this.snap(m);
    m.position.y = this.landingHeight(m);
    m.userData.collider = new THREE.Box3();
    this.updateCollider(m);
    this.colliders.push(m.userData.collider);
    this.blocks.push(m);
    return m;
  }

  // Boîte de collision : sans les plots, pour que le bloc du dessus s'emboîte
  updateCollider(obj) {
    const [x0, x1, z0, z1] = this.footprint(obj);
    obj.userData.collider.min.set(x0, obj.position.y, z0);
    obj.userData.collider.max.set(x1, obj.position.y + typeOf(obj).h * CELL, z1);
    obj.updateMatrixWorld(true);
  }

  // Aligne un bloc sur la grille (position et rotation par quarts de tour)
  snap(obj) {
    const quarter = Math.round(obj.rotation.y / (Math.PI / 2));
    obj.rotation.y = quarter * (Math.PI / 2);
    const alongX = quarter % 2 === 0;
    // un côté de 2 cases est centré sur une ligne de la grille, un côté de 1 case au milieu d'une case
    const onLine = (v) => Math.round(v / CELL) * CELL;
    const inCell = (v) => (Math.floor(v / CELL) + 0.5) * CELL;
    const t = typeOf(obj);
    const nx = alongX ? t.sx : t.sz;
    const nz = alongX ? t.sz : t.sx;
    obj.position.x = nx % 2 === 0 ? onLine(obj.position.x) : inCell(obj.position.x);
    obj.position.z = nz % 2 === 0 ? onLine(obj.position.z) : inCell(obj.position.z);
  }

  // Empreinte au sol (x0, x1, z0, z1) d'un bloc à sa position / rotation actuelles
  footprint(obj) {
    const alongX = Math.round(obj.rotation.y / (Math.PI / 2)) % 2 === 0;
    const t = typeOf(obj);
    const hx = ((alongX ? t.sx : t.sz) * CELL) / 2 - 0.02;
    const hz = ((alongX ? t.sz : t.sx) * CELL) / 2 - 0.02;
    return [obj.position.x - hx, obj.position.x + hx, obj.position.z - hz, obj.position.z + hz];
  }

  // Hauteur où le bloc va atterrir : le sol, ou le dessus de ce qu'il y a dessous
  landingHeight(obj, ignore = null) {
    const [x0, x1, z0, z1] = this.footprint(obj);
    let floor = Math.max(getGroundHeight(x0, z0), getGroundHeight(x1, z1), getGroundHeight(obj.position.x, obj.position.z));
    for (const c of this.colliders) {
      if (c === ignore || c.isEmpty()) continue;
      if (x1 < c.min.x || x0 > c.max.x || z1 < c.min.z || z0 > c.max.z) continue;
      if (c.max.y <= obj.position.y + 0.2 && c.max.y > floor) floor = c.max.y;
    }
    // les plots du bloc du dessous rentrent dans celui du dessus
    return floor;
  }

  // Montre où atterrira le bloc transporté (ou cache l'aperçu si obj est null)
  preview(obj, dt) {
    const target = obj ? 0.22 : 0;
    const mat = this.grid.material;
    mat.opacity += (target - mat.opacity) * Math.min(1, dt * 4);
    this.grid.visible = mat.opacity > 0.01;
    if (!obj) {
      this.ghost.visible = false;
      return;
    }
    const g = this.ghost;
    g.geometry = this.geometries[obj.userData.type || 'bloc'];
    g.userData.type = obj.userData.type;
    g.position.copy(obj.position);
    g.rotation.set(0, obj.rotation.y, 0);
    this.snap(g);
    g.position.y = this.landingHeight(g, obj.userData.collider);
    g.visible = true;
  }

  // Le top d'un bloc, pour savoir si on est assez près pour l'accrocher
  top(obj) {
    return obj.position.y + typeOf(obj).h * CELL + 0.16;
  }

  // Retire une pièce du chantier (démontage)
  remove(obj) {
    this.scene.remove(obj);
    this.blocks.splice(this.blocks.indexOf(obj), 1);
    const i = this.colliders.indexOf(obj.userData.collider);
    if (i >= 0) this.colliders.splice(i, 1);
    // ce qui était posé dessus retombe
    this.settleAll();
  }

  // Fait retomber les pièces qui flottent (après un démontage ou une poussée)
  settleAll() {
    const sorted = [...this.blocks].sort((a, b) => a.position.y - b.position.y);
    for (const b of sorted) {
      if (b.userData.carried) continue;
      const saveY = b.position.y;
      b.position.y += 0.1;
      const y = this.landingHeight(b, b.userData.collider);
      b.position.y = Math.min(saveY, y);
      if (y < saveY) b.position.y = y;
      this.updateCollider(b);
    }
  }
}
