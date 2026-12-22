// Ce qu'on tient, ce qu'on ramasse, ce qu'on déblaie dans « Gloire à Lindomitus » (méthodes ajoutées à FossilMode) :
// - une seule chose en main : un outil OU un trésor. Les outils se prennent et se rangent sur la TABLE.
// - les pépites d'or se ramassent une à une (bourse à la ceinture) et se vendent au chariot.
// - les déchets font des tas qui ralentissent : la pelle les emporte dans la fosse.
// - la gelée verte contamine ceux qui s'approchent trop.
// - le tableau des scores (Tab).
//
// Dans l'état envoyé par l'hôte (fo) :
//   ou : les outils [sorte, où, x, z] ; où = 0 sur la table, -1 par terre, sinon le numéro du moine qui le tient
//   po : les pépites par terre [n°, x, z, valeur, taille en cm, n° dans le rocher] ; bo : les bourses { moine: [combien, valeur] }
//   ta : les tas de déchets [n°, x, z, combien] ; pl : les pelles { moine: combien }
//   co : les moines contaminés ; sc : les scores { moine: { n, c: cassé, d: déblayé, v: vendu } }
import * as THREE from 'three';
import * as A from './audio.js';
import { CATH } from './cathedral.js';
import { rouiller } from './matieres.js';
import { CART, ROCK } from './fossil.js';
import { lvl, cartCap, bourseCap, cartMult, pelleCap, goulotte, DECHET_FIN, TAS, TAS_MAX, vie } from './quete.js';

export const OUTILS = ['Petit marteau', 'Grosse masse', 'Jet d\'eau', 'Pelle', 'Scanner'];
export const TABLE = { x: 12, z: -12.4, hx: 3, hz: 0.75, y: 0.95 };
const BASSIN = { x: 16.4, z: -12.4 }; // l'eau bénite : se laver seul, quand personne ne peut le faire
const FOSSE = (p) => p.x > CATH.PIT.x0 - 0.6 && p.x < CATH.PIT.x1 + 0.6 && Math.abs(p.z) < CATH.PIT.z1 + 0.6;
const OUBLI = 90; // un outil laissé par terre retourne à la table (s)
const TROP_PRES = 1.0; // la distance à la gelée où l'on est contaminé (m)
const rz = (p, x, z) => Math.hypot(p.x - x, p.z - z);
const net = (s) => String(s || 'Moine').replace(/[<>&]/g, '');
const nb = (v) => Math.round(v).toLocaleString('fr-FR');

let geoPep = null;
export function geosPepite() { // trois formes d'or brut, cabossées
  return (geoPep ||= [11, 23, 37].map((s) => {
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.82 + 0.3 * Math.sin(x * 3.1 + s) * Math.cos(y * 2.7 + s * 2) + 0.12 * Math.sin(z * 6.3 + s * 3); p.setXYZ(i, x * k, y * k * 0.75, z * k); }
    g.computeVertexNormals(); return g;
  }));
}
let matPep = null;
export const orMat = () => (matPep ||= new THREE.MeshStandardMaterial({ color: 0xffc21a, metalness: 0.85, roughness: 0.32, emissive: 0xffa010, emissiveIntensity: 0.55, flatShading: true }));

export const objets = {
  // ======================= chez chaque joueur =======================
  buildObjets() {
    const R = this.root, bois = new THREE.MeshStandardMaterial({ color: 0x4a3018, roughness: 0.8 }), fer = rouiller(new THREE.MeshStandardMaterial({ color: 0x3a3a40, metalness: 0.75, roughness: 0.45 }));
    const T = TABLE, bx = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; R.add(b); return b; };
    for (let k = 0; k < 4; k++) bx(T.hx * 2, 0.08, 0.36, bois, T.x, T.y - 0.04, T.z - 0.56 + k * 0.375);
    for (const sz of [-1, 1]) bx(T.hx * 2 + 0.08, 0.12, 0.06, fer, T.x, T.y - 0.06, T.z + sz * (T.hz + 0.03));
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) bx(0.14, T.y - 0.1, 0.14, fer, T.x + sx * (T.hx - 0.2), (T.y - 0.1) / 2, T.z + sz * (T.hz - 0.15));
    const cv = document.createElement('canvas'); cv.width = 1536; cv.height = 256; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    this.tableSg = { cv, tex, key: '' };
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(6, 1), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); sg.position.set(T.x, 2.5, T.z - T.hz); R.add(sg);
    for (const sx of [-1, 1]) bx(0.08, 2.9, 0.08, fer, T.x + sx * T.hx, 1.45, T.z - T.hz - 0.06);
    const l = new THREE.PointLight(0xffc070, 20, 8, 1.5); l.position.set(T.x, 3.1, T.z + 1.4); R.add(l);
    // le bassin d'eau bénite
    const pierre = new THREE.MeshStandardMaterial({ color: 0x4a453f, roughness: 0.9 });
    const pied = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.38, 0.8, 8), pierre); pied.position.set(BASSIN.x, 0.4, BASSIN.z); R.add(pied);
    const cuve = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.35, 0.3, 12), pierre); cuve.position.set(BASSIN.x, 0.9, BASSIN.z); cuve.castShadow = true; R.add(cuve);
    const eau = new THREE.Mesh(new THREE.CircleGeometry(0.52, 20), new THREE.MeshStandardMaterial({ color: 0x4ab8ff, emissive: 0x1060a0, emissiveIntensity: 0.6, roughness: 0.05, metalness: 0.2 })); eau.rotation.x = -Math.PI / 2; eau.position.set(BASSIN.x, 1.06, BASSIN.z); R.add(eau);
    this.colliders.push({ x: T.x, y: T.y / 2, z: T.z, hx: T.hx, hy: T.y / 2, hz: T.hz, level: true }, { x: BASSIN.x, y: 0.5, z: BASSIN.z, hx: 0.5, hy: 0.5, hz: 0.5, level: true });
    // pépites et tas
    this.pepV = new Map(); this.pepI = geosPepite().map((g) => { const m = new THREE.InstancedMesh(g, orMat(), 160); m.count = 0; m.frustumCulled = false; m.castShadow = true; R.add(m); return m; });
    const gt = new THREE.IcosahedronGeometry(1, 3), p = gt.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.85 + 0.22 * Math.sin(x * 7.3 + z * 3) * Math.cos(z * 8.1 - y * 4) + 0.1 * Math.sin((x - z) * 17); p.setXYZ(i, x * k, Math.max(-0.1, y) * k, z * k); }
    gt.computeVertexNormals();
    this.tasI = new THREE.InstancedMesh(gt, new THREE.MeshStandardMaterial({ color: 0x35302b, roughness: 0.95, flatShading: true }), TAS_MAX + 2); this.tasI.count = 0; this.tasI.frustumCulled = false; this.tasI.receiveShadow = true; R.add(this.tasI);
    this.tasV = new Map(); this.outM = []; this.tool = -1; this.objNear = null;
  },
  drawTable(fo) {
    const ok = [1, lvl(fo, 'masse'), 1, 1, lvl(fo, 'scanner')], key = ok.map((v) => +!!v).join(''), s = this.tableSg; if (s.key === key) return; s.key = key;
    const g = s.cv.getContext('2d'), w = s.cv.width, h = s.cv.height;
    g.fillStyle = '#1c1410'; g.fillRect(0, 0, w, h); g.strokeStyle = '#8a6a2a'; g.lineWidth = 12; g.strokeRect(6, 6, w - 12, h - 12);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffd34a'; g.font = '900 84px Georgia, serif'; g.fillText('TABLE DES OUTILS', w / 2, 74);
    OUTILS.forEach((n, k) => { g.font = '700 38px Arial'; g.fillStyle = ok[k] ? '#f0e0c0' : '#7a6a58'; g.fillText((ok[k] ? '' : '🔒 ') + n, w * (0.1 + 0.2 * k), 178, w * 0.19); if (!ok[k]) { g.font = '700 24px Arial'; g.fillText('à la boutique', w * (0.1 + 0.2 * k), 218); } });
    s.tex.needsUpdate = true;
  },
  // où est posé cet outil (celui qu'un moine tient n'est nulle part)
  posOutil(i) {
    const L = this.g.st.fo?.ou || [], o = L[i]; if (!o || o[1] > 0) return null;
    if (o[1] === -1) return new THREE.Vector3(o[2], 0.1, o[3]);
    let r = 0; for (let k = 0; k < i; k++) if (L[k][0] === o[0] && L[k][1] === 0) r++; // plusieurs pareils : côte à côte
    return new THREE.Vector3(TABLE.x + (o[0] - 2) * 1.2 + (r - 1) * 0.26, TABLE.y + 0.07, TABLE.z + 0.15);
  },
  meshOutil(k) {
    const g = new THREE.Group(), o = (k < 2 ? (k ? this.mart.masse : this.mart.petit) : [this.lance, this.bucketM, this.scanM][k - 2]).clone(true);
    o.visible = true; o.scale.setScalar(k < 2 ? 0.85 : 1); o.position.set(0, k === 4 ? 0.1 : 0, 0); o.rotation.set(k < 2 ? -Math.PI / 2 : 0, 0, 0);
    o.traverse((m) => { m.renderOrder = 0; if (m.isMesh) m.castShadow = true; if (m.userData.main) m.visible = false; });
    if (k >= 2) o.traverse((m) => { if (m.isMesh && m.userData.debris) m.visible = false; });
    g.add(o); return g;
  },
  // les outils posés, les pépites et les tas, d'après l'état de l'hôte
  objetsVisuels(dt, fo) {
    this.drawTable(fo);
    (fo.ou || []).forEach((o, i) => {
      let m = this.outM[i]; if (!m || m.k !== o[0]) { m?.g.removeFromParent(); m = this.outM[i] = { k: o[0], g: this.meshOutil(o[0]) }; this.root.add(m.g); }
      const p = this.posOutil(i); m.g.visible = !!p; if (p) { m.g.position.copy(p); m.g.rotation.y = o[1] === -1 ? i * 1.7 : 0; }
    });
    // pépites : elles sautent du rocher, puis restent par terre
    const V = this.pepV, vus = new Set();
    for (const [id, x, z, v, t, gi] of fo.po || []) {
      vus.add(id); let e = V.get(id);
      if (!e) {
        e = { id, x, z, v, s: t / 100, k: id % 3, t: 1, p: new THREE.Vector3(x, 0, z), r: new THREE.Quaternion().setFromEuler(new THREE.Euler(id * 1.3, id * 2.1, id * 0.7)) }; V.set(id, e);
        const gm = gi >= 0 ? this.gems?.[gi] : null;
        if (gm && !gm.out) { gm.out = true; gm.mesh.visible = false; if (this.rock.visible) { e.de = this.toWorld(new THREE.Vector3(...gm.p)); e.t = 0; this.jaillit(e.de); } }
      }
      e.x = x; e.z = z;
    }
    for (const [id, e] of V) if (!vus.has(id)) { V.delete(id); for (let k = 0; k < 4; k++) this.g.fx.spawn(e.p.clone(), { color: 0xffd040, size: 0.08, grow: 0.3, life: 0.4, opacity: 1, additive: true, vel: new THREE.Vector3((Math.random() - 0.5), 1 + Math.random(), (Math.random() - 0.5)) }); }
    const m = new THREE.Matrix4(), n = [0, 0, 0], sc = new THREE.Vector3();
    for (const e of V.values()) {
      if (n[e.k] >= 160) continue;
      if (e.t < 1) {
        e.t = Math.min(1, e.t + dt / 0.8); const u = e.t;
        e.p.set(e.de.x + (e.x - e.de.x) * u, e.de.y * (1 - u * u) + 2.4 * u * (1 - u) + e.s * 0.6, e.de.z + (e.z - e.de.z) * u);
        if (u >= 1) A.pebble(e.p, 0.04, 6);
      } else { e.p.x += (e.x - e.p.x) * Math.min(1, dt * 6); e.p.z += (e.z - e.p.z) * Math.min(1, dt * 6); e.p.y = e.s * 0.6; }
      this.pepI[e.k].setMatrixAt(n[e.k]++, m.compose(e.p, e.r, sc.setScalar(e.s)));
    }
    this.pepI.forEach((im, k) => { im.count = n[k]; im.instanceMatrix.needsUpdate = true; });
    // tas de déchets : ils poussent et fondent ; quand on déblaie, les vrais débris autour partent aussi
    const W = this.tasV, vt = new Set(); let c = 0;
    for (const [id, x, z, q] of fo.ta || []) {
      vt.add(id); let e = W.get(id); if (!e) W.set(id, (e = { q, v: 0 }));
      if (q < e.q) this.balaye(x, z, (e.q - q) / e.q); e.q = q; e.x = x; e.z = z;
    }
    for (const [id, e] of W) { if (!vt.has(id)) { if (e.q) { this.balaye(e.x, e.z, 1); e.q = 0; } if (e.v < 0.5) { W.delete(id); continue; } } e.v += (e.q - e.v) * Math.min(1, dt * 8); if (c >= TAS_MAX + 2) continue; const r = this.rayonTas(e.v); this.tasI.setMatrixAt(c++, m.makeScale(r, 0.1 + 0.075 * Math.sqrt(e.v), r * 0.9).setPosition(e.x, 0, e.z)); }
    this.tasI.count = c; this.tasI.instanceMatrix.needsUpdate = true;
    // contamination : l'écran et les moines verdissent
    const moi = !!fo.co?.[this.g.myId()]; if (moi !== this.coMoi) { this.coMoi = moi; document.getElementById('fo-conta')?.classList.toggle('on', moi); if (moi) { A.squelch(this.g.me.pos, 1); this.g.hud.big('CONTAMINÉ', '#7dff3a', 4, this.seul() ? 'La gelée te ronge : lave-toi au <b>bassin</b> (à droite de la table des outils), puis prie (<b>G</b>)' : 'La gelée te ronge : un autre moine doit t\'asperger au <b>jet d\'eau</b>, puis prie (<b>G</b>)'); } else if (moi === false && this.coVu) this.g.hud.pop('Tu es propre ! <b>G</b> : prier pour te soigner', 0); this.coVu = true; }
    for (const [id, d] of this.g.dummies) if (fo.co?.[id] && Math.random() < dt * 14) this.g.fx.spawn(d.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, 0.3 + Math.random() * 1.5, (Math.random() - 0.5) * 0.7)), { color: Math.random() < 0.5 ? 0x5fc81e : 0xc4f57a, size: 0.14 + Math.random() * 0.14, grow: 0.4, life: 0.8, opacity: 0.85, gravity: 3, vel: new THREE.Vector3(0, 0.2, 0) });
  },
  rayonTas(q) { return 0.3 + 0.13 * Math.sqrt(q); },
  jaillit(p) { A.gem(p, 1); for (let k = 0; k < 6; k++) this.g.fx.spawn(p.clone(), { color: 0xffc21a, size: 0.12, grow: 0.4, life: 0.6, opacity: 1, additive: true, vel: new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 3, (Math.random() - 0.5) * 3) }); },
  // enlève une part des débris posés autour d'un tas
  balaye(x, z, part) {
    const m0 = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.chunks.length; i++) { const c = this.chunks[i]; if (c?.rest && rz(c.p, x, z) < 3.2 && Math.random() < part) { this.chunks[i] = null; this.cm.setMatrixAt(i, m0); } }
    for (let k = this.debris.length - 1; k >= 0; k--) { const d = this.debris[k]; if (d.rest && rz(d.mesh.position, x, z) < 3.2 && Math.random() < part) { this.root.remove(d.mesh); d.mesh.geometry.dispose(); this.debris.splice(k, 1); } }
  },
  // les gros tas ralentissent (de 0 à 55 %)
  frein() {
    const p = this.g.me.pos; let k = 0; if (p.y > 1) return 1;
    for (const [, x, z, q] of this.g.st.fo?.ta || []) if (q > 15 && rz(p, x, z) < this.rayonTas(q)) k = Math.max(k, q / TAS);
    return 1 - 0.55 * Math.min(1, k);
  },
  // l'objet que je regarde : trésor, pépite ou outil. loin : pour montrer du doigt (ping)
  viserObjet(o, dir, R = 2.8, loin = false) {
    const fo = this.g.st.fo || {}; let best = null; const v = new THREE.Vector3();
    const voir = (t, i, p, r) => {
      v.copy(p).sub(o); const d = v.length(); if (d > R) return; const a = v.dot(dir); if (a <= 0) return;
      const e = Math.sqrt(Math.max(0, d * d - a * a)), lim = r + (loin ? 0.12 + d * 0.012 : 0.3); if (e > lim) return;
      const s = e / lim + a * 0.02; if (!best || s < best.s) best = { t, i, p: p.clone(), d, s };
    };
    for (const f of this.fos || []) { if (f.s === 1) voir('tresor', f.i, f.mesh.position, 0.45); else if (loin && f.s === 0 && f.exp >= 0.1) voir('tresor', f.i, this.toWorld(new THREE.Vector3(...f.p)), f.rl * this.S * 0.8); }
    for (const e of this.pepV.values()) if (e.t >= 1) voir('pepite', e.id, e.p, e.s);
    (fo.ou || []).forEach((q, i) => { const p = this.posOutil(i); if (p) voir('outil', i, p, q[1] === 0 ? 0.1 : 0.3); });
    if (!best && !loin) { // rien au centre de l'écran : ce qui est à mes pieds
      const p = this.g.me.pos; let bd = 1.2; const pres = (t, i, x, z) => { const d = rz(p, x, z); if (d < bd) { bd = d; best = { t, i }; } };
      for (const f of this.fos || []) if (f.s === 1) pres('tresor', f.i, f.x, f.z);
      for (const e of this.pepV.values()) if (e.t >= 1) pres('pepite', e.id, e.x, e.z);
      (fo.ou || []).forEach((q, i) => { if (q[1] === -1) pres('outil', i, q[2], q[3]); });
    }
    return best;
  },
  nearTable(p = this.g.me.pos) { return Math.abs(p.x - TABLE.x) < TABLE.hx + 1.4 && Math.abs(p.z - TABLE.z) < TABLE.hz + 1.9; },
  nearBassin(p = this.g.me.pos) { return rz(p, BASSIN.x, BASSIN.z) < 1.9; },
  seul() { const g = this.g; return g.solo || g.net.roster.filter((p) => p.online !== false).length < 2; },
  bourse(id = this.g.myId()) { return this.g.st.fo?.bo?.[id] || [0, 0]; },
  // suivre ce que l'hôte dit que je tiens
  mainSync(fo) {
    const id = this.g.myId(), k = (fo.ou || []).find((o) => o[1] === id)?.[0] ?? -1; if (k !== this.tool) this.setTool(k);
    this.bucket = fo.pl?.[id] || 0;
    const [n, v] = this.bourse(id), av = this.bouV || [0, 0];
    if (n > av[0]) { A.gem(null, 1); this.moneyPop(`+1 pépite (${nb(v - av[1])} 💰)`, 0xffc21a); }
    this.bouV = [n, v];
    const c = fo.cart || 0; if (c > (this.cartN ?? c)) { const p = new THREE.Vector3(CART.x, 1.2, CART.z); A.gem(p, 1); A.pebble(p, 0.05, 8); } this.cartN = c;
  },
  // E sur un objet
  prendre(o) {
    const g = this.g, fo = g.st.fo;
    if (o.t === 'pepite') { if (this.bourse()[0] >= bourseCap(fo)) { A.nope(); g.hud.big('Bourse pleine', '#ff9a5a', 1.8, 'Va la vider dans le <b>chariot</b> (enseigne VENTE)'); } else g.net.act('fpepite', { n: o.i }); }
    else if (o.t === 'outil') g.net.act('fprend', { n: o.i });
    else g.net.act('fgrab', { i: o.i });
  },
  // la touche F : ranger l'outil sur la table, ou le poser par terre
  poser() {
    const g = this.g, me = g.me; if (this.tool < 0) return;
    if (this.nearTable()) g.net.act('frange');
    else g.net.act('flache', { x: +(me.pos.x - Math.sin(me.yaw) * 0.9).toFixed(2), z: +(me.pos.z - Math.cos(me.yaw) * 0.9).toFixed(2) });
  },
  // les touches 1 à 5, à la table seulement
  choisir(k) {
    const g = this.g, fo = g.st.fo;
    if (!this.nearTable()) { g.hud.pop('Une seule chose en main : change d\'outil à la <b>TABLE DES OUTILS</b>', 0); return; }
    if ((k === 1 && !lvl(fo, 'masse')) || (k === 4 && !lvl(fo, 'scanner'))) { A.nope(); g.hud.big(`${OUTILS[k]} pas encore débloqué${k === 1 ? 'e' : ''}`, '#ff9a5a', 2, k === 1 ? 'Finis le premier rocher, puis achète-la à la boutique (MARTEAUX)' : 'Il s\'achète à la boutique (EAU & SCANNER)'); return; }
    const i = fo.ou.findIndex((o) => o[0] === k && o[1] === 0); if (i < 0) { if (this.tool !== k) { A.nope(); g.hud.pop('Il n\'en reste plus sur la table', 0); } } else g.net.act('fprend', { n: i });
  },
  // la pelle : prendre dans un tas, jeter dans la fosse
  pelleter(dt, on) {
    const g = this.g, fo = g.st.fo, PL = lvl(fo, 'pelle'), CAP = pelleCap(fo), t = g.t;
    this.lame.scale.set(1 + PL * 0.22, 1 + PL * 0.15, 1 + PL * 0.12); // la lame grandit, pas le manche
    const k = this.bucket / CAP; this.bucketFill.visible = k > 0.01; this.bucketFill.scale.set(0.5 + k * 0.7, 0.2 + k * 0.6, 0.5 + k * 0.7);
    this.pourT = Math.max(0, (this.pourT || 0) - dt); const w = this.pourT > 0 ? Math.sin((this.pourT / 0.5) * Math.PI) : 0;
    this.bucketM.rotation.x = -0.35 + (w ? -w * 0.9 : on ? Math.sin(t * 14) * 0.12 : 0); this.bucketM.rotation.z = w * 0.9;
    this.scoopT -= dt; if (!on || this.scoopT > 0) return; this.scoopT = 0.22;
    if (FOSSE(g.me.pos)) {
      if (this.bucket <= 0 || this.pourT > 0) return;
      g.net.act('fjette'); this.pourT = 0.5; const p = g.me.pos.clone().add(new THREE.Vector3(-Math.sin(g.me.yaw), 0.8, -Math.cos(g.me.yaw))); A.pebble(p, 0.1, 10); g.fx.dust(p, 2);
      for (let j = 0; j < 14; j++) { const c = this.chunk(p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, Math.random() * 0.3, (Math.random() - 0.5) * 0.7)), new THREE.Vector3((Math.random() - 0.5), -0.5, (Math.random() - 0.5)), 0.05 + Math.random() * 0.05, new THREE.Color(0x2a2420)); if (c) c.life = 1.8; }
      return;
    }
    if (this.bucket >= CAP) { if (!(this.fullT > t)) { this.fullT = t + 2.5; g.hud.pop('Pelle pleine ! Va la jeter dans la <b>FOSSE</b>, devant la statue', 0); } return; }
    const T = this.tasProche(fo, g.me.pos); if (T) { g.net.act('fpelle'); A.pebble(g.me.pos, 0.06, 6); g.fx.dust(new THREE.Vector3(T[1], 0.2, T[2]), 1); }
  },
  tasProche(fo, p) { let b = null, bd = 1.5; for (const t of fo.ta || []) { const d = rz(p, t[1], t[2]) - this.rayonTas(t[3]); if (d < bd) { bd = d; b = t; } } return b; },
  // trop près de la gelée ? (chaque moine surveille pour lui)
  gelee(dt) {
    const g = this.g, me = g.me, fo = g.st.fo; this.geleePres = 9;
    if (this.jGone || fo.jx || !this.R || this.rockGone || me.mode !== 'foot' || this.phase !== 'jeu' || this.atP) { this.coT = 0; return; }
    this.loc.updateWorldMatrix(true, false); const inv = this.loc.matrixWorld.clone().invert(), S = this.S, jt = this.jellyTh || 0.06, q = new THREE.Vector3(); let m = 9;
    for (const y of [0.4, 1.1, 1.8]) {
      q.set(me.pos.x, me.pos.y + y, me.pos.z).applyMatrix4(inv); const d = (-this.R.D(q.x, q.y, q.z) - jt) * S; if (d > 3 || d > m) continue;
      let lave = false; for (const h of fo.jh || []) if (Math.hypot(q.x - h[0], q.y - h[1], q.z - h[2]) < h[3] + Math.max(0.3, d) / S) { lave = true; break; } // cet endroit est déjà propre
      if (!lave) m = d;
    }
    this.geleePres = m; if (fo.co?.[g.myId()]) return;
    this.coT = m < TROP_PRES ? (this.coT || 0) + dt : 0; if (this.coT > 0.35) { this.coT = -1.5; g.net.act('fconta'); }
  },
  objetsPrompt(fo) {
    const o = this.objNear, id = this.g.myId(), [n, v] = this.bourse();
    if (fo.co?.[id]) return this.seul() ? (this.nearBassin() ? '<b>E</b> : te laver dans l\'eau bénite' : '<span class="warn">CONTAMINÉ : lave-toi au bassin, à droite de la table des outils</span>') : '<span class="warn">CONTAMINÉ : va vers un autre moine, il doit t\'asperger au jet d\'eau</span>';
    if (this.geleePres < 2.2) return '<span class="warn">Recule ! La gelée verte contamine. Lave-la de loin au jet d\'eau.</span>';
    if (o?.t === 'pepite') { const e = this.pepV.get(o.i); return n >= bourseCap(fo) ? 'Bourse pleine : vide-la dans le <b>chariot</b>' : `<b>E</b> : ramasser la pépite (${nb((e?.v || 0) * cartMult(fo))} 💰)`; }
    if (o?.t === 'outil') return `<b>E</b> : ${this.tool >= 0 ? 'échanger contre' : 'prendre'} <b>${OUTILS[fo.ou[o.i]?.[0]] || ''}</b>`;
    if (this.nearCart() && n) return fo.cart >= cartCap(fo) ? 'Le chariot est plein : tourne la <b>manivelle</b>' : `<b>E</b> : vider ta bourse dans le chariot (${n} pépites, ${nb(v * cartMult(fo))} 💰)`;
    if (this.nearTable()) return this.tool >= 0 ? `<b>F</b> : ranger ${OUTILS[this.tool].toLowerCase()} · ou regarde un autre outil et <b>E</b>` : 'Regarde un outil et <b>E</b> pour le prendre (ou <b>1</b> à <b>5</b>)';
    if (this.tool === 3) { const f = FOSSE(this.g.me.pos); return this.bucket > 0 && f ? '<b>Clic gauche</b> : jeter les déchets dans la fosse' : `Pelle <b>${Math.round(this.bucket)} / ${pelleCap(fo)}</b> · <b>clic gauche</b> sur un tas de déchets, puis jette-les dans la <b>fosse</b> devant la statue`; }
    return '';
  },
  // ---------- le tableau des scores (Tab maintenu) ----------
  scores(on) {
    const e = document.getElementById('fo-stats'); if (!e) return; e.classList.toggle('on', on); if (!on) return;
    const fo = this.g.st.fo, S = Object.entries(fo.sc || {}), max = (k) => Math.max(0, ...S.map(([, s]) => s[k]));
    const C = [['c', '⛏ Cassé', 'morceaux'], ['d', '🧹 Nettoyé', 'déchets'], ['v', '💰 Vendu', '']], M = C.map(([k]) => max(k)), T = ['Roi de la masse', 'Fée du logis', 'Marchand sacré'];
    const h = `<h2>LES MOINES</h2><table><tr><th></th>${C.map((c) => `<th>${c[1]}</th>`).join('')}</tr>${S.map(([id, s]) => `<tr class="${+id === this.g.myId() ? 'moi' : ''}"><td>${net(s.n)}</td>${C.map(([k], j) => `<td class="${M[j] > 0 && s[k] === M[j] ? 'top' : ''}">${M[j] > 0 && s[k] === M[j] ? '👑 ' : ''}${nb(s[k])}</td>`).join('')}</tr>`).join('')}</table><div class="tt">${C.map((c, j) => { const w = S.find(([, s]) => M[j] > 0 && s[c[0]] === M[j]); return w ? `${T[j]} : <b>${net(w[1].n)}</b>` : ''; }).filter(Boolean).join(' · ') || 'Personne n\'a encore rien fait. Au travail !'}</div>`;
    if (e._h !== h) { e.innerHTML = h; e._h = h; }
  },

  // ======================= l'hôte =======================
  score(fo, id) { const g = this.g; const s = ((fo.sc ||= {})[id] ||= { n: '', c: 0, d: 0, v: 0 }); s.n = (g.solo ? g.myName : g.nameOf(id)) || s.n; return s; },
  // le point le plus proche hors du rocher (là où l'on peut ramasser)
  dehors(x, z) {
    if (['vide', 'monte', 'trappe', 'leve', 'jette'].includes(this.g.hs.fo.s) || !this.R) return this.borne(x, z);
    const c = Math.cos(this.g.hs.fo.cr || 0), s = Math.sin(this.g.hs.fo.cr || 0), dx = x - ROCK.x, dz = z - ROCK.z, HX = this.R.ax * this.S * 0.95 + 0.8, HZ = this.R.az * this.S * 0.95 + 0.8;
    let lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (Math.abs(lx) < HX && Math.abs(lz) < HZ) { if (HX - Math.abs(lx) < HZ - Math.abs(lz)) lx = (lx < 0 ? -1 : 1) * (HX + Math.random() * 0.9); else lz = (lz < 0 ? -1 : 1) * (HZ + Math.random() * 0.9); }
    return this.borne(ROCK.x + lx * c + lz * s, ROCK.z - lx * s + lz * c);
  },
  borne(x, z) { return [+Math.max(-10.2, Math.min(15, x)).toFixed(2), +Math.max(-9.2, Math.min(8.8, z)).toFixed(2)]; },
  pepite(fo, gi, x, z) { const gm = this.R.gems[gi]; fo.pid = (fo.pid || 0) + 1; (fo.po ||= []).push([fo.pid, x, z, gm.v, Math.round(gm.s * 100), gi]); if (fo.po.length > 300) { const o = fo.po.shift(); fo.po[0][3] += o[3]; } },
  dechets(fo, x, z, q) {
    q = Math.round(q); if (q <= 0) return; fo.ta ||= [];
    let b = null, bd = 1.8; for (const t of fo.ta) { const d = rz({ x, z }, t[1], t[2]); if (d < bd && t[3] < TAS) { bd = d; b = t; } }
    if (!b && fo.ta.length >= TAS_MAX) b = fo.ta.reduce((a, t) => (t[3] < a[3] ? t : a));
    if (b) b[3] = Math.min(TAS * 2, b[3] + q); else { fo.tid = (fo.tid || 0) + 1; fo.ta.push([fo.tid, x, z, q]); }
  },
  // pépites et trésors que plus aucune pierre ne tient
  hostPepites(fo) {
    this.R.gems.forEach((gm, i) => {
      if (fo.pp.includes(i) || this.sample(gm.p[0], gm.p[1], gm.p[2]) > 0) return;
      fo.pp.push(i);
      if (Math.random() < goulotte(fo) && !fo.ck && (fo.cart || 0) < cartCap(fo)) { fo.cart = (fo.cart || 0) + 1; fo.cv = (fo.cv || 0) + gm.v; return; }
      const p = this.toWorld(new THREE.Vector3(...gm.p)); this.pepite(fo, i, ...this.dehors(p.x, p.z));
    });
  },
  // le reste du rocher s'est écrasé : toutes ses pépites et un gros tas de déchets restent par terre
  hostEcrase(fo) {
    const cr = fo.cr || 0, c = Math.cos(cr), s = Math.sin(cr), pt = () => { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()), lx = Math.cos(a) * r * this.R.ax * this.S, lz = Math.sin(a) * r * this.R.az * this.S; return this.borne(ROCK.x + lx * c + lz * s, ROCK.z - lx * s + lz * c); };
    this.R.gems.forEach((gm, i) => { if (!fo.pp.includes(i)) { fo.pp.push(i); this.pepite(fo, i, ...pt()); } });
    const q = DECHET_FIN[fo.size ?? 0]; for (let k = 0; k < 4; k++) this.dechets(fo, ...pt(), q / 4);
  },
  // un moine lâche son outil : 0 = sur la table, sinon par terre ; une pelle chargée se renverse
  lacher(fo, id, x = null, z = null) {
    const o = fo.ou.find((q) => q[1] === id); if (!o) return;
    if (o[0] === 3 && fo.pl?.[id]) { const p = this.ouEst(id); if (p) this.dechets(fo, ...this.borne(p.x, p.z), fo.pl[id]); delete fo.pl[id]; }
    if (x == null) { o[1] = 0; o[2] = o[3] = 0; } else { o[1] = -1; [o[2], o[3]] = [+x.toFixed(2), +z.toFixed(2)]; (this.ouT ||= {})[fo.ou.indexOf(o)] = 0; }
  },
  ouEst(id) { const g = this.g; return id === g.myId() ? g.me.pos : g.dummies.get(id)?.target; },
  hostObjets(fo, dt) {
    const g = this.g, L = (fo.ou ||= []), ids = g.solo ? [g.myId()] : g.net.roster.filter((p) => p.online !== false).map((p) => p.id), n = Math.max(1, ids.length), m = Math.ceil(n / 2);
    // assez d'outils pour tout le monde ; chacun commence avec un petit marteau
    [n, lvl(fo, 'masse') ? n : 0, Math.max(m, n > 1 ? 2 : 1), m, lvl(fo, 'scanner') ? m : 0].forEach((w, k) => { for (let c = L.filter((o) => o[0] === k).length; c < w; c++) L.push([k, 0, 0, 0]); });
    for (const id of ids) if (!(fo.vu ||= {})[id]) { fo.vu[id] = 1; this.score(fo, id); const o = L.find((q) => q[0] === 0 && q[1] === 0); if (o && !L.some((q) => q[1] === id)) o[1] = id; }
    L.forEach((o, i) => {
      if (o[1] > 0 && !ids.includes(o[1])) this.lacher(fo, o[1]);
      if (o[1] !== -1) return; const t = ((this.ouT ||= {})[i] = (this.ouT[i] || 0) + dt);
      if (t > OUBLI || (fo.s === 'trappe' && fo.t > 1 && FOSSE({ x: o[2], z: o[3] }))) { o[1] = 0; g.net.broadcast('fretour', { k: o[0] }); }
    });
    // la bourse d'un moine parti va au chariot
    for (const id of Object.keys(fo.bo || {})) if (!ids.includes(+id)) { fo.cart = (fo.cart || 0) + fo.bo[id][0]; fo.cv = (fo.cv || 0) + fo.bo[id][1]; delete fo.bo[id]; }
    for (const id of Object.keys(fo.co || {})) { // la gelée ronge
      if (!ids.includes(+id)) { delete fo.co[id]; continue; }
      const v = Math.max(0, vie(fo, id) - 2 * dt); (fo.vie ||= {})[id] = +v.toFixed(2); if (v <= 0) (fo.ko ||= {})[id] = 1;
    }
    // rien ne reste sous un rocher qu'on vient de poser ou de tourner
    if (fo.s !== 'jeu') this.degT = null;
    else if (this.degT !== fo.cr) { this.degT = fo.cr; const B = (a) => { [a[1], a[2]] = this.dehors(a[1], a[2]); }; (fo.po || []).forEach(B); (fo.ta || []).forEach(B); for (const o of L) if (o[1] === -1) [o[2], o[3]] = this.dehors(o[2], o[3]); for (const e of fo.f || []) if (e[0] === 1) [e[2], e[3]] = this.dehors(e[2], e[3]); }
    // les morceaux qui ne tiennent plus à rien tombent
    if (fo.s === 'jeu' && this.creuxSale && (this.flotT = (this.flotT || 0) - dt) <= 0) {
      this.flotT = 0.4; this.creuxSale = false; const runs = this.creuxFlottants();
      if (runs) { const u = `c${++this.uid}-${g.t.toFixed(1)}`; g.net.broadcast('fflotte', { u, rk: this.rk, runs }); this.creuxTombe(u, runs); this.hostPepites(fo); this.hostLibere(fo); }
    }
  },
  // renvoie true si l'action était pour ici
  hostObjetsAct(m, fo, from) {
    const L = fo.ou || [], tient = L.find((o) => o[1] === from), porte = fo.f.some((e) => e[0] === 2 && e[4] === from), P = this.ouEst(from);
    switch (m.a) {
      case 'fprend': {
        const o = L[m.n]; if (!o || o[1] > 0 || porte || (o[0] === 1 && !lvl(fo, 'masse'))) return true;
        const [, ou, x, z] = o; if (tient) { if (ou === 0) this.lacher(fo, from); else this.lacher(fo, from, x, z); }
        o[1] = from; return true;
      }
      case 'frange': this.lacher(fo, from); return true;
      case 'flache': if (tient) { const x = +m.x || 0, z = +m.z || 0; this.lacher(fo, from, Math.max(-38, Math.min(38, x)), Math.max(-18, Math.min(18, z))); } return true;
      case 'fpepite': {
        const i = (fo.po || []).findIndex((e) => e[0] === m.n), b = ((fo.bo ||= {})[from] ||= [0, 0]); if (i < 0 || b[0] >= bourseCap(fo) || porte) return true;
        const [e] = fo.po.splice(i, 1); b[0]++; b[1] += e[3]; return true;
      }
      case 'fverse': {
        const b = fo.bo?.[from], place = cartCap(fo) - (fo.cart || 0); if (!b?.[0] || place <= 0 || fo.ck) return true;
        const n = Math.min(place, b[0]), v = n === b[0] ? b[1] : Math.round(b[1] * n / b[0]); b[0] -= n; b[1] -= v; fo.cart = (fo.cart || 0) + n; fo.cv = (fo.cv || 0) + v; this.score(fo, from).v += Math.round(v * cartMult(fo)); return true;
      }
      case 'fpelle': {
        if (tient?.[0] !== 3 || !P) return true; const t = this.tasProche(fo, P), a = (fo.pl ||= {})[from] || 0; if (!t) return true;
        const q = Math.min(8 + 4 * lvl(fo, 'pelle'), t[3], pelleCap(fo) - a); fo.pl[from] = a + q; t[3] -= q; if (t[3] <= 0) fo.ta.splice(fo.ta.indexOf(t), 1); return true;
      }
      case 'fjette': { const q = fo.pl?.[from]; if (!q || !P || !FOSSE(P)) return true; delete fo.pl[from]; this.score(fo, from).d += q; return true; }
      case 'fconta': if (!fo.jx && !fo.co?.[from]) { (fo.co ||= {})[from] = 1; (fo.vie ||= {})[from] = Math.min(vie(fo, from), 80); } return true;
      case 'flave': { // un moine en asperge un autre (ou le bassin, quand on est seul)
        if (!fo.co?.[m.qui]) return true; const a = this.ouEst(m.qui);
        if (m.qui === from) { if (this.seul() && P && this.nearBassin(P)) delete fo.co[from]; return true; }
        if (tient?.[0] !== 2 || !P || !a || P.distanceTo(a) > 9) return true;
        const w = (this.lav ||= {}); w[m.qui] = (w[m.qui] || 0) + 1; if (w[m.qui] >= 10) { w[m.qui] = 0; delete fo.co[m.qui]; } return true; // environ 1 s d'eau
      }
    }
    return false;
  },
};
