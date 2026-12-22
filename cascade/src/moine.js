// Le moine ouvrier de Lindomitus (mode Rocher à fossiles) : robe de bure, capuche pointue, visage dans l'ombre.
// Il garde les articulations et les poses du mannequin (dummy.js) ; seule la robe est déformée en plus.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Dummy, DUMMY_COLORS } from './dummy.js';
import { canvasTex } from './textures.js';
import { cuir, rouiller } from './matieres.js';

const ROBES = [0x6b4a30, 0x4e4a50, 0x8a6c48, 0x4c5044]; // brun, gris noir, bure claire, gris vert
const LONGUEUR = 0.86; // de la taille à l'ourlet

// la toile de bure : une trame grossière, avec des taches d'usure
let toile = null;
function bureTex() {
  return (toile ||= canvasTex(256, 256, (g, w) => {
    g.fillStyle = '#b4b0aa'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 60; i++) { const r = 14 + Math.random() * 40, x = Math.random() * w, y = Math.random() * w, d = g.createRadialGradient(x, y, 0, x, y, r); d.addColorStop(0, 'rgba(40,32,26,0.09)'); d.addColorStop(1, 'rgba(40,32,26,0)'); g.fillStyle = d; g.fillRect(x - r, y - r, r * 2, r * 2); }
    for (let y = 0; y < w; y += 4) for (let x = 0; x < w; x += 4) {
      const v = ((x + y) / 4) % 2 ? 255 : 0; g.fillStyle = `rgba(${v},${v},${v},${0.06 + Math.random() * 0.13})`; g.fillRect(x, y, 4, 3);
    }
  }));
}
export function bureMat(slot) {
  const t = bureTex(); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const c = new THREE.Color(ROBES[slot % 4]).multiplyScalar(1.35);
  return new THREE.MeshStandardMaterial({ color: c, map: t, bumpMap: t, bumpScale: 1.5, emissive: c, emissiveMap: t, emissiveIntensity: 0.1, roughness: 0.96, side: THREE.DoubleSide });
}

// Un pan de tissu à plis. profil = [[y, rayon], …] du haut vers le bas ; a0/arc = la part du tour (0 = devant, +z).
function pan(profil, { a0 = -Math.PI, arc = Math.PI * 2, seg = 40, plis = 9, creux = 0.05, ovale = 0.82, plus = 0, f0 = 0 } = {}) {
  const pos = [], uv = [], idx = [], n = profil.length;
  for (let j = 0; j < n; j++) for (let i = 0; i <= seg; i++) {
    const a = a0 + arc * i / seg, f = f0 + (1 - f0) * j / (n - 1), [y, r] = profil[j];
    const rr = r * (1 + creux * f * (Math.sin(a * plis) + 0.5 * Math.sin(a * (plis + 4) + 1.3))) + plus;
    pos.push(Math.sin(a) * rr, y, Math.cos(a) * rr * ovale); uv.push((a * 0.32) * 2.5, -y * 2.5);
    if (i < seg && j < n - 1) { const p = j * (seg + 1) + i, q = p + seg + 1; idx.push(p, q, p + 1, q, q + 1, p + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals(); g.userData = { seg, n, tour: arc > 6.2 };
  coudre(g);
  return g;
}
// un tour complet : les deux bords de la couture ont la même normale, sinon on voit un trait dans le dos
function coudre(g) {
  const { seg, n, tour } = g.userData; if (!tour) return;
  const N = g.attributes.normal, v = new THREE.Vector3(), w = new THREE.Vector3();
  for (let j = 0; j < n; j++) { const a = j * (seg + 1), b = a + seg; v.fromBufferAttribute(N, a).add(w.fromBufferAttribute(N, b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); }
}

// la capuche : une boule ouverte devant, étirée en pointe vers le haut et l'arrière
const R_CAP = 0.215, OUVERT = 0.62;
const pointe = (v) => { const t = Math.max(0, v.y / R_CAP); v.y += t * t * 0.13; v.z -= t * t * 0.1; if (v.z > 0) v.z *= 1.12; return v; };
function capucheGeo() {
  const g = new THREE.SphereGeometry(R_CAP, 28, 18, Math.PI / 2 + OUVERT, Math.PI * 2 - OUVERT * 2), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { pointe(v.fromBufferAttribute(p, i)); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
}
function bordCapuche() {
  const pts = [];
  for (const s of [-1, 1]) for (let k = 1; k <= 12; k++) {
    const th = (s < 0 ? k : 13 - k) / 13 * Math.PI, ph = Math.PI / 2 + s * OUVERT;
    pts.push(pointe(new THREE.Vector3(-R_CAP * Math.cos(ph) * Math.sin(th), R_CAP * Math.cos(th), R_CAP * Math.sin(ph) * Math.sin(th))));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 48, 0.011, 6, true);
}

export class Moine extends Dummy {
  corps(slot) {
    const vif = DUMMY_COLORS[slot % 4], g = this.group;
    const bure = bureMat(slot), S = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o });
    const lisere = S({ color: new THREE.Color(vif).multiplyScalar(0.55) });
    const peau = cuir(S({ color: 0x4a3020 }), { gain: 1.8, lueur: 0.05 }), fer = rouiller(S({ color: 0x5a3220 }), { taille: 0.3, gain: 1.8, lueur: 0.05 }), corde = S({ color: 0xa08a5c }), noir = new THREE.MeshBasicMaterial({ color: 0x010101 });
    const part = (geo, m, x, y, z, parent) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o; };

    this.hips = new THREE.Group(); this.hips.position.y = 0.95; g.add(this.hips);
    // la jupe de la robe et le tablier de cuir : déformés à chaque image par draper()
    const prof = Array.from({ length: 10 }, (_, j) => { const f = j / 9; return [0.06 - f * LONGUEUR, 0.205 + 0.15 * f ** 0.8]; });
    const jupe = part(pan(prof, { creux: 0.075 }), bure, 0, 0, 0, this.hips);
    const tablier = part(pan(prof.slice(0, 7), { a0: -0.5, arc: 1, seg: 12, creux: 0.05, plus: 0.02 }), peau, 0, 0, 0, this.hips); peau.side = THREE.DoubleSide;
    const ourlet = part(pan([[prof[9][0] + 0.035, prof[9][1] - 0.004], [prof[9][0], prof[9][1]]], { creux: 0.075, plus: 0.006, f0: 0.96 }), lisere, 0, 0, 0, this.hips); lisere.side = THREE.DoubleSide;
    this.tissus = [jupe, tablier, ourlet].map((m) => { m.frustumCulled = false; return { geo: m.geometry, base: m.geometry.attributes.position.array.slice() }; });
    // la corde à la taille et ses deux bouts qui pendent, avec un nœud
    const tour = []; for (let k = 0; k <= 60; k++) { const a = k / 60 * Math.PI * 2, r = 0.222; tour.push([a, r]); }
    const brin = (d) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tour.map(([a, r]) => new THREE.Vector3(Math.sin(a) * (r + 0.011 * Math.cos(a * 16 + d)), 0.07 + 0.011 * Math.sin(a * 16 + d), Math.cos(a) * (r + 0.011 * Math.cos(a * 16 + d)) * 0.84))), 90, 0.013, 5);
    const bout = (x, l) => new THREE.CapsuleGeometry(0.013, l, 3, 6).translate(x, 0.05 - l / 2, 0.225);
    part(mergeGeometries([brin(0), brin(Math.PI), bout(0.07, 0.34), bout(0.105, 0.26), new THREE.SphereGeometry(0.032, 8, 6).translate(0.087, 0.06, 0.205), new THREE.SphereGeometry(0.022, 8, 6).translate(0.07, -0.29, 0.225), new THREE.SphereGeometry(0.022, 8, 6).translate(0.105, -0.21, 0.225)].map((x) => x.toNonIndexed())), corde, 0, 0, 0, this.hips);

    // le buste, la pèlerine et son liseré
    this.torso = new THREE.Group(); this.torso.position.y = 0.08; this.hips.add(this.torso);
    part(pan([[0.64, 0.1], [0.56, 0.2], [0.42, 0.245], [0.25, 0.245], [0.1, 0.225], [-0.06, 0.205]], { creux: 0.03 }), bure, 0, 0, 0, this.torso);
    const pel = { creux: 0.05, plis: 8, ovale: 0.74 };
    part(pan([[0.68, 0.11], [0.64, 0.17], [0.58, 0.27], [0.48, 0.335], [0.36, 0.355]], pel), bure, 0, 0, 0, this.torso);
    part(pan([[0.385, 0.352], [0.355, 0.357]], { ...pel, plus: 0.007, f0: 0.95 }), lisere, 0, 0, 0, this.torso);
    // le chapelet de boulons, avec un écrou qui pend
    const ecrous = [], trou = new THREE.Path().absarc(0, 0, 0.013, 0, Math.PI * 2, true);
    const hexa = (r) => { const s = new THREE.Shape(Array.from({ length: 6 }, (_, k) => new THREE.Vector2(Math.cos(k * Math.PI / 3) * r, Math.sin(k * Math.PI / 3) * r))); s.holes.push(trou); return new THREE.ExtrudeGeometry(s, { depth: 0.018, bevelEnabled: false, curveSegments: 6 }); };
    for (let k = 0; k <= 14; k++) { const a = -1.25 + 2.5 * k / 14, b = 1 - (a / 1.25) ** 2; ecrous.push(hexa(0.026).rotateZ(a).translate(Math.sin(a) * 0.23, 0.56 - 0.2 * b, 0.17 + 0.095 * b)); }
    ecrous.push(hexa(0.055).translate(0, 0.29, 0.265));
    part(mergeGeometries(ecrous), fer, 0, 0, 0, this.torso);

    // la tête : du noir, deux yeux de la couleur du joueur, la capuche
    this.head = new THREE.Group(); this.head.position.y = 0.72; this.torso.add(this.head);
    part(new THREE.SphereGeometry(0.175, 16, 12), noir, 0, 0.02, 0, this.head).castShadow = false;
    part(capucheGeo(), bure, 0, 0.04, 0, this.head); part(bordCapuche(), lisere, 0, 0.04, 0, this.head);
    const oeil = new THREE.MeshBasicMaterial({ color: new THREE.Color(vif).lerp(new THREE.Color(0xffffff), 0.25), toneMapped: false });
    const lueur = new THREE.SpriteMaterial({ map: canvasTex(64, 64, (c) => { const d = c.createRadialGradient(32, 32, 0, 32, 32, 32); d.addColorStop(0, 'rgba(255,255,255,0.8)'); d.addColorStop(0.3, 'rgba(255,255,255,0.25)'); d.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = d; c.fillRect(0, 0, 64, 64); }), color: vif, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    for (const s of [-1, 1]) {
      const o = part(new THREE.SphereGeometry(0.021, 10, 8).scale(1.25, 0.75, 0.6), oeil, s * 0.06, 0.05, 0.168, this.head); o.rotation.z = s * 0.2; o.castShadow = false;
      const h = new THREE.Sprite(lueur); h.scale.setScalar(0.15); h.position.set(s * 0.06, 0.05, 0.19); this.head.add(h);
    }

    // bras : manches larges, gants de travail
    const bras = (s) => {
      const sh = new THREE.Group(); sh.position.set(s * 0.25, 0.5, 0); this.torso.add(sh);
      part(pan([[0.07, 0.05], [0.03, 0.095], [-0.12, 0.1], [-0.33, 0.092]], { seg: 16, plis: 4, ovale: 1 }), bure, 0, 0, 0, sh);
      const el = new THREE.Group(); el.position.y = -0.3; sh.add(el);
      part(pan([[0.07, 0.06], [0.03, 0.092], [-0.12, 0.112], [-0.26, 0.142]], { seg: 18, plis: 4, creux: 0.07, ovale: 1 }), bure, 0, 0, 0, el);
      part(pan([[-0.24, 0.139], [-0.264, 0.143]], { seg: 18, plis: 4, creux: 0.07, ovale: 1, plus: 0.004, f0: 0.95 }), lisere, 0, 0, 0, el);
      part(gantGeo(s), peau, 0, -0.32, 0.01, el);
      return { sh, el };
    };
    // jambes : on ne voit que les bottes
    const jambe = (s) => {
      const hp = new THREE.Group(); hp.position.set(s * 0.11, -0.06, 0); this.hips.add(hp);
      const kn = new THREE.Group(); kn.position.y = -0.42; hp.add(kn);
      part(mergeGeometries([new THREE.CylinderGeometry(0.075, 0.08, 0.3, 12).translate(0, -0.27, 0), new THREE.SphereGeometry(0.085, 12, 8).scale(1, 0.8, 1.7).translate(0, -0.4, 0.06), new THREE.BoxGeometry(0.165, 0.04, 0.3).translate(0, -0.45, 0.055)]), peau, 0, 0, 0, kn);
      return { hp, kn };
    };
    this.armL = bras(1); this.armR = bras(-1); this.legL = jambe(1); this.legR = jambe(-1);
  }

  etiquette(nom) { super.etiquette(nom); this.label.position.y = 2.36; }

  pose(kind, dt, speed = 0, driver = false) {
    super.pose(kind, dt, speed, driver);
    const { legL, legR } = this;
    if (kind === 'walk') for (const l of [legL, legR]) { l.hp.rotation.x *= 0.5; l.kn.rotation.x *= 0.5; } // sous une robe, on fait des petits pas
    this.draper(kind === 'pray' ? 1 : 0, legL.hp.rotation.x, legR.hp.rotation.x);
  }

  // la robe suit les jambes ; à genoux elle s'étale sur le sol, vers l'arrière
  draper(genou, l, r) {
    if (!this.group.visible) return;
    const cle = `${genou}|${l.toFixed(2)}|${r.toFixed(2)}`; if (cle === this.pli) return; this.pli = cle;
    const dl = -Math.sin(l) * 0.8, dr = -Math.sin(r) * 0.8;
    for (const { geo, base } of this.tissus) {
      const p = geo.attributes.position, a = p.array;
      for (let i = 0; i < a.length; i += 3) {
        const x = base[i], y = base[i + 1], z = base[i + 2], f = Math.max(0, (0.06 - y) / LONGUEUR), c = Math.max(0, Math.min(1, x / 0.3 + 0.5)), d = dr + (dl - dr) * c;
        // chaque côté du tissu est surtout poussé par la jambe qui vient contre lui
        const pousse = d * f * (d * z > 0 ? 1 : 0.45);
        a[i] = x * (1 + genou * f * 0.12);
        a[i + 1] = genou ? 0.06 - (0.06 - y) * 0.66 : y;
        a[i + 2] = z + pousse + genou * f * f * (z < 0 ? -0.36 : 0.06);
      }
      p.needsUpdate = true; geo.computeVertexNormals(); coudre(geo);
    }
  }

  dispose() { super.dispose(); this.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); }
}

// un gros gant de travail fermé (aussi utilisé en vue à la première personne)
export function gantGeo(s = 1) {
  const b = [new THREE.CylinderGeometry(0.05, 0.062, 0.09, 12).translate(0, 0.05, 0), new THREE.SphereGeometry(0.058, 12, 10).scale(0.9, 1, 1.05)];
  for (let k = 0; k < 4; k++) b.push(new THREE.CapsuleGeometry(0.017, 0.05, 3, 8).rotateZ(Math.PI / 2).translate(-s * 0.012, -0.012 - 0.004 * k, 0.045 - k * 0.03).translate(0, -0.035, 0));
  b.push(new THREE.CapsuleGeometry(0.019, 0.045, 3, 8).rotateX(0.9).translate(s * 0.035, -0.02, 0.05));
  return mergeGeometries(b);
}
