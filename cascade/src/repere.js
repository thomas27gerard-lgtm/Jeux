// Montrer quelque chose aux autres (clic molette) : un repère à l'endroit visé, ou l'objet visé en surbrillance.
import * as THREE from 'three';
import * as A from './audio.js';

const DUREE = 6, COUL = [0xff8a1a, 0x4fc3ff, 0x7dff6a, 0xff6ad0];

function etiquette(txt, coul) {
  const c = document.createElement('canvas'), g = c.getContext('2d'); g.font = '900 44px Arial'; const w = Math.min(900, g.measureText(txt).width + 50); c.width = w; c.height = 72;
  g.fillStyle = '#000b'; g.beginPath(); g.roundRect(0, 0, w, 72, 18); g.fill(); g.font = '900 44px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#' + new THREE.Color(coul).getHexString(); g.fillText(txt, w / 2, 39, w - 20);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, sizeAttenuation: false, toneMapped: false, transparent: true, fog: false })); s.scale.set(0.034 * w / 72, 0.034, 1); s.center.set(0.5, 0); s.renderOrder = 31; return s;
}

export class Reperes {
  constructor(game) { this.g = game; this.L = []; this.attente = 0; }
  // clic molette : l'objet du mode s'il y en a un sous le viseur, sinon le premier décor touché
  montrer() {
    const g = this.g, now = performance.now(); if (now < this.attente) return; this.attente = now + 350;
    const cam = g.camera, o = cam.getWorldPosition(new THREE.Vector3()), dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.getWorldQuaternion(new THREE.Quaternion()));
    const sol = this.toucher(o, dir), F = g.st.gm === 'fossile' ? g.fossil : null, ob = F?.viserObjet(o, dir, (sol ? sol.distanceTo(o) : 60) + 0.6, true);
    const autre = ob ? null : g.objetTouche(this.vuObj);
    if (autre) { g.net.act('repere', { ...autre, n: g.myName, sl: g.mySlot || 0 }); return; }
    if (ob) g.net.act('repere', { o: ob.t, i: ob.i, n: g.myName, sl: g.mySlot || 0 });
    else if (sol) g.net.act('repere', { x: +sol.x.toFixed(2), y: +sol.y.toFixed(2), z: +sol.z.toFixed(2), n: g.myName, sl: g.mySlot || 0 });
  }
  toucher(o, dir) {
    const g = this.g, F = g.st.gm === 'fossile' ? g.fossil : null, r = new THREE.Raycaster(o, dir, 0.9, 160); r.camera = g.camera;
    const L = []; const voir = (x) => {
      if (!x.visible || x === g.camera || x === F?.rock || x.isSprite || x.isPoints || x === this.groupe) return;
      if (x.isMesh && !x.isInstancedMesh && !x.isSkinnedMesh && ![].concat(x.material).some((m) => m.transparent || m.blending === THREE.AdditiveBlending)) L.push(x);
      for (const c of x.children) voir(c);
    };
    voir(g.scene); let best = null;
    for (const x of L) { const h = []; x.raycast(r, h); for (const q of h) if (q.distance >= 0.9 && (!best || q.distance < best.distance)) best = q; }
    const d = best ? best.distance : 1e9, roche = F?.aim(o, dir, 60); // le rocher : la pierre qui reste vraiment
    this.vuObj = null; if (roche && roche.dist < d) return F.toWorld(roche.p);
    this.vuObj = best?.object;
    return best ? best.point.clone() : null;
  }
  ajouter(m) {
    const g = this.g; if (!this.groupe) { this.groupe = new THREE.Group(); } if (this.groupe.parent !== g.scene) g.scene.add(this.groupe);
    for (const e of [...this.L]) if (e.par === m.par) this.retirer(e); // un seul repère par joueur
    const coul = COUL[(m.sl | 0) % 4], G = new THREE.Group(), e = { par: m.par, t: 0, G, coul, mats: [] }, nom = String(m.n || 'Joueur').slice(0, 14);
    if (m.o) {
      const q = (g.st.gm === 'fossile' ? g.fossil?.objetPing(m.o, m.i) : null) || g.objetPing(m.o, m.i); if (!q) return;
      e.suivre = q; e.brille = q.meshes.map((x) => { const mat = new THREE.MeshBasicMaterial({ color: coul, transparent: true, opacity: 0.6, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }); e.mats.push(mat); const c = new THREE.Mesh(x.geometry, mat); c.matrixAutoUpdate = false; c.renderOrder = 30; c.frustumCulled = false; this.groupe.add(c); return [x, c]; });
      G.add(etiquette(`${nom} : ${q.nom}`, coul));
    } else {
      G.position.set(+m.x || 0, +m.y || 0, +m.z || 0);
      const mat = (o) => { const x = new THREE.MeshBasicMaterial({ color: coul, transparent: true, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide, ...o }); e.mats.push(x); return x; };
      e.anneau = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.55, 32).rotateX(-Math.PI / 2), mat({ opacity: 0.9, depthTest: false })); e.anneau.position.y = 0.04; e.anneau.renderOrder = 30;
      const trait = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 6).translate(0, 0.85, 0), mat({ opacity: 0.7, depthTest: false })), fl = (e.fleche = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 4).rotateX(Math.PI), mat({ opacity: 1, depthTest: false }))); trait.renderOrder = fl.renderOrder = 30;
      const n = etiquette(nom, coul); n.position.y = 1.75; G.add(e.anneau, trait, fl, n);
    }
    this.groupe.add(G); this.L.push(e); A.repere(!!m.o);
  }
  retirer(e) { this.L.splice(this.L.indexOf(e), 1); e.G.removeFromParent(); for (const [, c] of e.brille || []) c.removeFromParent(); for (const m of e.mats) m.dispose(); e.G.traverse((o) => { if (o.isSprite) { o.material.map.dispose(); o.material.dispose(); } else o.geometry?.dispose(); }); }
  update(dt) {
    for (const e of [...this.L]) {
      e.t += dt; const f = Math.min(1, (DUREE - e.t) / 0.6), p = e.suivre?.pos(); if (e.t > DUREE || (e.suivre && !p)) { this.retirer(e); continue; }
      if (e.suivre) {
        e.G.position.copy(p); e.G.position.y += e.suivre.h || 0.5; const b = 0.45 + 0.35 * Math.sin(e.t * 9); for (const m of e.mats) m.opacity = b * f;
        for (const [x, c] of e.brille) { c.visible = e.suivre.vu(); x.updateWorldMatrix(true, false); c.matrix.copy(x.matrixWorld).scale(new THREE.Vector3(1.04, 1.04, 1.04)); c.matrixWorldNeedsUpdate = true; }
      } else { const u = (e.t * 1.3) % 1; e.anneau.scale.setScalar(0.7 + u * 1.3); e.anneau.material.opacity = (1 - u) * 0.9 * f; e.fleche.position.y = 0.3 + Math.abs(Math.sin(e.t * 4)) * 0.25; }
    }
  }
}
