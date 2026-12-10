import * as THREE from 'three';
import { PIECES, CELL } from './blocks.js';
import { getGroundHeight } from './world.js';

// Outil de construction (touche 2) : on vise, on pose, on démonte. Un peu comme dans Satisfactory.
//  - clic gauche : poser la pièce (bloc ou pilier) là où on vise
//  - clic droit : démonter la pièce visée (elle revient dans le stock)
//  - molette : changer de pièce (bloc, pilier, lampe de chantier) · R : tourner d'un quart de tour
const REACH = 22; // portée de l'outil (m)

export class BuildTool {
  constructor({ scene, camera, player, blocks, colliders, toast, hud, isBusy, world, sounds = {}, listener = null }) {
    this.world = world;
    this.lamps = world?.workLights ?? [];
    this.scene = scene;
    this.camera = camera;
    this.player = player;
    this.blocks = blocks;
    this.colliders = colliders;
    this.toast = toast;
    this.hud = hud;
    this.isBusy = isBusy; // vrai si on conduit (l'outil ne sert qu'à pied)
    this.active = false;
    // les blocs ne se posent qu'avec la grue : l'outil ne sert plus qu'aux lampes de chantier
    this.types = ['lampe'];
    this.type = 'lampe';
    this.rot = 0;
    this.stock = { bloc: 10, pilier: 6, lampe: 0 };
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = REACH;

    const ghostMat = (color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.32, depthWrite: false });
    this.okMat = ghostMat(new THREE.Color(0x5affc8).multiplyScalar(1.3));
    this.badMat = ghostMat(new THREE.Color(0xff3a3a).multiplyScalar(1.3));
    this.ghost = new THREE.Mesh(blocks.geometries.bloc, this.okMat);
    this.ghost.visible = false;
    scene.add(this.ghost);
    // contour rouge autour de la pièce qu'on va démonter
    // fantôme de la lampe de chantier (une copie transparente du modèle)
    this.lampGhost = new THREE.Group();
    const lampModel = world?.lampTemplate;
    if (lampModel) {
      const copy = lampModel.clone();
      copy.position.set(0, 0, 0);
      copy.rotation.set(0, 0, 0);
      copy.traverse((m) => m.isMesh && (m.material = this.okMat));
      this.lampGhost.add(copy);
    }
    this.lampGhost.visible = false;
    scene.add(this.lampGhost);
    this.outline = new THREE.Box3Helper(new THREE.Box3(), 0xff5a3a);
    this.outline.visible = false;
    scene.add(this.outline);

    addEventListener('mousedown', (e) => {
      if (!this.usable()) return;
      if (e.button === 0) this.place();
      if (e.button === 2) this.dismantle();
    });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('wheel', (e) => {
      if (!this.usable()) return;
      const i = this.types.indexOf(this.type);
      this.type = this.types[(i + (e.deltaY > 0 ? 1 : this.types.length - 1)) % this.types.length];
    });
    addEventListener('keydown', (e) => {
      if (!this.usable() || e.repeat) return;
      if (e.code === 'KeyR') this.rot = (this.rot + 1) % 4;
    });
  }

  usable() {
    return this.active && this.player.locked && !this.isBusy();
  }

  // Ce qu'on vise : une pièce (pour la démonter) et l'endroit où poser
  aim() {
    this.camera.getWorldDirection(this._dir || (this._dir = new THREE.Vector3()));
    const origin = this.camera.getWorldPosition(this._o || (this._o = new THREE.Vector3()));
    this.raycaster.set(origin, this._dir);
    const free = [];
    const lampGroups = this.lamps.filter((l) => !l.stored).map((l) => l.group);
    const hit = this.raycaster.intersectObjects([...free, ...lampGroups], true).find((h) => free.includes(h.object) || h.object.userData.workLight);
    if (hit && hit.object.userData.workLight) return { target: hit.object.userData.workLight, point: null };
    let point = null;
    if (hit) {
      // on vise une pièce : on pose à côté (ou dessus), du côté de la face visée
      const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      point = hit.point.clone().addScaledVector(n, 0.3);
    } else {
      // sinon on cherche le sol le long du regard
      for (let t = 0.5; t <= REACH; t += 0.25) {
        const p = origin.clone().addScaledVector(this._dir, t);
        if (p.y <= getGroundHeight(p.x, p.z)) {
          point = p;
          break;
        }
      }
    }
    return { target: hit?.object ?? null, point };
  }

  // La pièce fantôme gênerait-elle quelque chose (engin, conteneur, joueur…) ?
  blocked(g) {
    const [x0, x1, z0, z1] = this.blocks.footprint(g);
    const y0 = g.position.y + 0.05;
    const y1 = g.position.y + PIECES[this.type].h * CELL - 0.05;
    for (const c of this.colliders) {
      if (c.isEmpty()) continue;
      if (c.max.y <= y0 || c.min.y >= y1) continue;
      if (x1 > c.min.x + 0.05 && x0 < c.max.x - 0.05 && z1 > c.min.z + 0.05 && z0 < c.max.z - 0.05) return true;
    }
    // ne pas s'enfermer dans le béton !
    const p = this.player.position;
    if (p.x > x0 - 0.35 && p.x < x1 + 0.35 && p.z > z0 - 0.35 && p.z < z1 + 0.35 && p.y < y1 && p.y + 1.7 > y0) return true;
    return false;
  }

  update() {
    const on = this.usable();
    this.ghost.visible = this.outline.visible = this.lampGhost.visible = false;
    this.valid = false;
    this.target = null;
    if (!on) return;
    const { target, point } = this.aim();
    this.target = target;
    if (target) {
      this.outline.box.copy(target.collider ?? target.userData.collider).expandByScalar(0.03);
      this.outline.visible = true;
    }
    if (!point) return;
    if (this.type === 'lampe') {
      // la lampe se pose où l'on vise, tournée dans le sens du regard
      const d = this._dir;
      const g = this.lampGhost;
      g.position.set(point.x, getGroundHeight(point.x, point.z), point.z);
      g.rotation.set(0, Math.atan2(-d.x, -d.z) + (this.rot * Math.PI) / 2, 0);
      const box = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(point.x, g.position.y + 3.5, point.z), new THREE.Vector3(1.2, 6.8, 1.2));
      const hitsSomething = this.colliders.some((c) => !c.isEmpty() && c.intersectsBox(box));
      this.valid = !hitsSomething && this.stock.lampe > 0 && this.player.position.distanceTo(g.position) > 1.2;
      g.traverse((m) => m.isMesh && (m.material = this.valid ? this.okMat : this.badMat));
      g.visible = true;
      return;
    }
    const g = this.ghost;
    g.geometry = this.blocks.geometries[this.type];
    g.userData.type = this.type;
    g.rotation.set(0, (this.rot * Math.PI) / 2, 0);
    g.position.set(point.x, 100, point.z);
    this.blocks.snap(g);
    g.position.y = this.blocks.landingHeight(g);
    this.valid = !this.blocked(g) && this.stock[this.type] > 0 && g.position.y < 16;
    g.material = this.valid ? this.okMat : this.badMat;
    g.visible = true;
  }

  place() {
    if (this.type === 'lampe') {
      if (this.stock.lampe <= 0) return this.toast('Aucune lampe en stock : démonte d’abord une lampe (clic droit dessus)');
      if (!this.lampGhost.visible || !this.valid) return;
      const lamp = this.lamps.find((l) => l.stored);
      if (!lamp) return;
      lamp.moveTo(this.lampGhost.position.x, this.lampGhost.position.z, this.lampGhost.rotation.y);
      lamp.store(false);
      this.world.refreshLights();
      this.stock.lampe--;
      this.blocks.playAt('metal_drop', lamp.group.position, 0.9);
      this.blocks.playAt('light_switch', lamp.group.position.clone().setY(lamp.group.position.y + 6), 1);
      return;
    }
    if (!this.ghost.visible) return;
    if (this.stock[this.type] <= 0) {
      this.toast(`Plus de ${PIECES[this.type].name.toLowerCase()}s en stock : démonte-en ou fabrique-en à l'usine`);
      return;
    }
    if (!this.valid) return;
    this.blocks.spawn(this.ghost.position.x, this.ghost.position.z, this.ghost.rotation.y, this.type, true);
    this.stock[this.type]--;
    this.blocks.onPlaced?.();
  }

  dismantle() {
    const t = this.target;
    if (!t) return;
    if (t.group) {
      // une lampe de chantier : elle part dans le stock
      t.store(true);
      this.world.refreshLights();
      this.stock.lampe++;
      this.blocks.playAt('click_heavy', t.group.position, 0.9);
      this.toast('Lampe rangée : choisis « Lampe » avec la molette pour la reposer ailleurs');
      return;
    }
    const type = t.userData.type || 'bloc';
    this.blocks.remove(t);
    this.stock[type] = (this.stock[type] || 0) + 1;
    this.blocks.onRemoved?.(t);
  }

  // Texte affiché en bas de l'écran
  hudText() {
    if (!this.active) return '';
    return this.types.map((k) => `${k === this.type ? '▶ ' : ''}${PIECES[k]?.name ?? 'Lampe'} ×${this.stock[k]}`).join('   ');
  }
}
