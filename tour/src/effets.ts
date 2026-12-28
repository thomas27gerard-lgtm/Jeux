// Ce que les attaques font aux voitures, vu du dedans et du dehors : les flèches plantées dans le pare-brise qui se
// fissure, le givre et la glace, les flammes, la fumée d'une voiture presque morte ; et les petits propulseurs d'air.
import { CHATEAU } from './jeu.ts';
import * as THREE from 'three/webgpu';
import { regrouper } from './regrouper.ts';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Trait } from './batiments.ts';
import type { Particles } from './moteur/particles.ts';
import { AMELIORATIONS, BELIER_I, type Parc, VOITURES } from './parc.ts';
import { canvasTex } from './textures.ts';

const [L, H] = [512, 288];
/** Le pare-brise, dans l'habitacle (voir voiture3d.ts) : en bas à gauche, à droite, puis en haut. */
const COIN = [[0.85, 0, 0.84], [-0.85, 0, 0.84], [-0.77, 0.45, 0.1], [0.77, 0.45, 0.1]] as const;
/** Un point du pare-brise : u de gauche à droite, v de bas en haut (0 à 1). */
const surVitre = (u: number, v: number) => new THREE.Vector3(...COIN[0]).lerp(new THREE.Vector3(...COIN[1]), u).lerp(new THREE.Vector3(...COIN[3]).lerp(new THREE.Vector3(...COIN[2]), u), v);
const DEHORS = new THREE.Vector3(0, 0.85, 0.52).normalize();
const FEU_VIF = [new THREE.Color(2.6, 1.5, 0.35), new THREE.Color(2.2, 0.45, 0.05), new THREE.Color(0.35, 0.05, 0.02)];
/** Les cibles des archers. */
export const CIBLES = [...Array(VOITURES).keys(), BELIER_I];
const FLECHES_MAX = 26;

function vitre(texture: THREE.Texture, ecart: number): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const g = new THREE.BufferGeometry();
  const p = [0, 1, 2, 0, 2, 3].flatMap((k) => new THREE.Vector3(...COIN[k]).addScaledVector(DEHORS, ecart).toArray());
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  m.renderOrder = 4;
  return m;
}
/** Du givre : des aiguilles qui poussent depuis les bords. */
export function dessinerGivre(x: CanvasRenderingContext2D, w: number, h: number, n = 900): void {
  const g = x.createRadialGradient(w / 2, h / 2, h * 0.12, w / 2, h / 2, w * 0.6);
  g.addColorStop(0, 'rgba(200,232,255,.12)');
  g.addColorStop(0.5, 'rgba(208,236,255,.4)');
  g.addColorStop(1, 'rgba(232,247,255,.96)');
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  for (let k = 0; k < n; k++) {
    const t = Math.random() * 2 * (w + h);
    let [a, b] = t < w ? [t, 0] : t < w + h ? [w, t - w] : t < 2 * w + h ? [t - w - h, h] : [0, t - 2 * w - h];
    let cap = Math.atan2(h / 2 - b, w / 2 - a) + (Math.random() - 0.5) * 1.2;
    x.strokeStyle = `rgba(255,255,255,${0.15 + Math.random() * 0.5})`;
    x.lineWidth = 0.6 + Math.random() * 1.5;
    x.beginPath();
    x.moveTo(a, b);
    for (let j = 0; j < 4 + Math.random() * 5; j++) {
      const l = h * (0.02 + Math.random() * 0.05);
      [a, b] = [a + Math.cos(cap) * l, b + Math.sin(cap) * l];
      x.lineTo(a, b);
      for (const s of [-1, 1]) {
        x.lineTo(a + Math.cos(cap + s) * l * 0.5, b + Math.sin(cap + s) * l * 0.5);
        x.moveTo(a, b);
      }
      cap += (Math.random() - 0.5) * 0.5;
    }
    x.stroke();
  }
}

interface Voiture3D {
  objet: THREE.Object3D;
  peinture: THREE.MeshStandardMaterial;
  neuve: THREE.Color;
  toile: CanvasRenderingContext2D;
  fissures: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  givre: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  habitacle: THREE.Object3D;
  glace: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  fleches: THREE.Mesh[];
  gel: number;
  vitre: number;
  fumee: number;
  equipement: { air: THREE.Object3D; blindage: THREE.Object3D[] } | null;
  cabosser?: (d: number) => void;
}
const SUIE = new THREE.Color(0x2a2522);
export interface Sonore {
  jet(d: number): void;
  degel(d: number): void;
  toux(d: number): void;
}

export class Effets {
  readonly object = new THREE.Group();
  readonly flammes = new Flammes();
  private readonly parc: Parc;
  private readonly vues = new Map<number, Voiture3D>();
  private readonly geometrie: THREE.BufferGeometry;
  private readonly bois: Record<Trait, THREE.Material>;
  private readonly jets: { m: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; t: number }[] = [];
  private readonly eclats: THREE.InstancedMesh;
  private readonly morceaux = Array.from({ length: 160 }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), a: 0, s: 0, t: 0 }));
  private suivant = 0;

  constructor(parc: Parc, fleche: THREE.BufferGeometry) {
    this.parc = parc;
    this.geometrie = fleche;
    const m = (c: number, e = 0, f = 0) => new THREE.MeshStandardMaterial({ vertexColors: true, color: c, roughness: 0.6, emissive: e, emissiveIntensity: f });
    this.bois = { normal: m(0xffffff), feu: m(0xff9a55, 0x662000, 0.8), glace: m(0x9fdcff, 0x1c6fa0, 0.8) };
    const givre = canvasTex(L, H, (x: CanvasRenderingContext2D) => dessinerGivre(x, L, H));
    const cristal = glacons();
    for (const i of CIBLES) {
      const { mesh, object } = i === BELIER_I ? parc.belier : parc.voitures[i];
      const c = Object.assign(document.createElement('canvas'), { width: L, height: H });
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      const v: Voiture3D = {
        objet: object, peinture: mesh.paint, neuve: mesh.paint.color.clone(), toile: c.getContext('2d')!, habitacle: mesh.greenhouse,
        fissures: vitre(t, 0.012), givre: vitre(givre, 0.02), fleches: [], gel: 0, vitre: 0, fumee: 0, equipement: null, cabosser: i === BELIER_I ? undefined : (d) => (mesh as unknown as { cabosser(d: number): void }).cabosser(d),
        glace: new THREE.Mesh(cristal, new THREE.MeshStandardMaterial({ color: 0xa8e4ff, emissive: 0x1a5f8a, emissiveIntensity: 0.5, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.8, flatShading: true })),
      };
      v.givre.material.opacity = 0;
      v.glace.visible = false;
      v.habitacle.add(v.fissures, v.givre);
      mesh.group.add(v.glace);
      if (i < VOITURES) v.equipement = this.equiper(object);
      this.vues.set(i, v);
    }
    // (Dense à la tuyère, effacé au bout)
    const souffle = canvasTex(4, 64, (x: CanvasRenderingContext2D) => {
      const g = x.createLinearGradient(0, 0, 0, 64);
      g.addColorStop(0, '#fff');
      g.addColorStop(0.4, '#777');
      g.addColorStop(1, '#000');
      x.fillStyle = g;
      x.fillRect(0, 0, 4, 64);
    });
    const cone = new THREE.ConeGeometry(0.34, 2.6, 12, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 1.3);
    for (let k = 0; k < 16; k++) {
      const jet = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ map: souffle, color: new THREE.Color(1.1, 1.25, 1.4), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
      jet.visible = false;
      this.jets.push({ m: jet, t: 1 });
    }
    this.eclats = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), new THREE.MeshStandardMaterial({ color: 0xb8ebff, emissive: 0x2a7fb0, emissiveIntensity: 0.5, roughness: 0.1, flatShading: true }), this.morceaux.length);
    this.eclats.frustumCulled = false;
    this.object.add(this.eclats, this.flammes.object);
  }
  /** Ce qu'on achète se voit : les tuyères d'air aux quatre coins, les plaques du blindage. */
  private equiper(o: THREE.Object3D): { air: THREE.Object3D; blindage: THREE.Object3D[] } {
    const acier = new THREE.MeshStandardMaterial({ color: 0xc9d2da, roughness: 0.25, metalness: 0.9 });
    const fonce = new THREE.MeshStandardMaterial({ color: 0x4b525b, roughness: 0.45, metalness: 0.8 });
    const air = new THREE.Group();
    for (const x of [1.05, -1.15]) for (const s of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.06, 0.2, 12, 1, true).rotateX((s * -Math.PI) / 2).rotateX(Math.PI), acier);
      m.position.set(x, s * 1.02, 0.3);
      (m.material as THREE.Material).side = THREE.DoubleSide;
      air.add(m);
    }
    const blindage = [0, 1, 2].map((k) => {
      const g = new THREE.Group();
      const plaque = (l: number, w: number, h: number, x: number, y: number, z: number) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(l, w, h), fonce);
        m.position.set(x, y, z);
        m.castShadow = true;
        g.add(m);
      };
      if (k === 0) plaque(0.12, 1.7, 0.34, 2.12, 0, 0.12), plaque(0.1, 0.12, 0.5, 2.16, 0.5, 0.18), plaque(0.1, 0.12, 0.5, 2.16, -0.5, 0.18);
      if (k === 1) for (const s of [-1, 1]) plaque(1.5, 0.06, 0.34, -0.1, s * 1.0, 0.1);
      if (k === 2) plaque(0.9, 1.1, 0.05, -0.45, 0, 1.13);
      return g;
    });
    for (const g of [air, ...blindage]) regrouper(g);
    o.add(air, ...blindage);
    return { air, blindage };
  }

  /** Une flèche se plante dans le pare-brise de la voiture `i`, et le verre se fissure. */
  planter(i: number, trait: Trait): void {
    const v = this.vues.get(i);
    if (!v) return;
    const [u, w] = [0.06 + Math.random() * 0.88, 0.12 + Math.random() * 0.76];
    if (v.fleches.length < FLECHES_MAX) {
      const m = new THREE.Mesh(this.geometrie, this.bois[trait]);
      const dir = new THREE.Vector3((Math.random() - 0.5) * 0.7, -0.25 - Math.random() * 0.4, -1).normalize();
      m.position.copy(surVitre(u, w)).addScaledVector(dir, -0.17 + Math.random() * 0.07);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
      m.scale.set(0.62, 0.36, 0.36);
      v.habitacle.add(m);
      v.fleches.push(m);
    }
    this.fissurer(v.toile, u * L, (1 - w) * H, trait);
    v.fissures.material.map!.needsUpdate = true;
  }
  private fissurer(x: CanvasRenderingContext2D, a: number, b: number, trait: Trait): void {
    if (trait === 'feu') {
      const g = x.createRadialGradient(a, b, 4, a, b, 95);
      g.addColorStop(0, 'rgba(12,8,5,.92)');
      g.addColorStop(0.5, 'rgba(26,15,8,.55)');
      g.addColorStop(1, 'rgba(26,15,8,0)');
      x.fillStyle = g;
      x.fillRect(a - 95, b - 95, 190, 190);
    }
    const blanc = trait === 'glace' ? '200,238,255' : '238,244,250';
    const rayon = 60 + Math.random() * 75;
    const n = 9 + Math.floor(Math.random() * 6);
    const g = x.createRadialGradient(a, b, 2, a, b, rayon * 0.6);
    g.addColorStop(0, `rgba(${blanc},.85)`);
    g.addColorStop(0.35, `rgba(${blanc},.38)`);
    g.addColorStop(1, `rgba(${blanc},0)`);
    x.fillStyle = g;
    x.beginPath();
    x.arc(a, b, rayon * 0.6, 0, 7);
    x.fill();
    const bouts: number[][][] = [];
    for (let k = 0; k < n; k++) {
      let cap = (k / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const l = rayon * (0.6 + Math.random() * 1.1);
      const pts = [[a, b]];
      for (let j = 1; j <= 5; j++) {
        cap += (Math.random() - 0.5) * 0.35;
        pts.push([pts[j - 1][0] + (Math.cos(cap) * l) / 5, pts[j - 1][1] + (Math.sin(cap) * l) / 5]);
      }
      bouts.push(pts);
      x.strokeStyle = `rgba(${blanc},.9)`;
      for (let j = 1; j <= 5; j++) {
        x.lineWidth = 2.6 * (1 - j / 6);
        x.beginPath();
        x.moveTo(pts[j - 1][0], pts[j - 1][1]);
        x.lineTo(pts[j][0], pts[j][1]);
        x.stroke();
      }
    }
    // La toile d'araignée
    x.lineWidth = 1.2;
    x.strokeStyle = `rgba(${blanc},.65)`;
    for (const j of [1, 2, 3]) for (let k = 0; k < n; k++) if (Math.random() < 0.8) {
      x.beginPath();
      x.moveTo(bouts[k][j][0], bouts[k][j][1]);
      x.lineTo(bouts[(k + 1) % n][j][0], bouts[(k + 1) % n][j][1]);
      x.stroke();
    }
  }
  /** Une voiture neuve : pare-brise propre, plus une flèche. */
  nettoyer(i: number): void {
    const v = this.vues.get(i);
    if (!v || !v.fleches.length) return;
    for (const f of v.fleches.splice(0)) f.removeFromParent();
    v.toile.clearRect(0, 0, L, H);
    v.fissures.material.map!.needsUpdate = true;
  }
  /** Une bouffée d'air : pousser à gauche (0), à droite (1), vers le haut (2), vers le bas (3) ; le jet part à l'opposé. */
  jet(i: number, sens: number, fumee: Particles): void {
    const o = this.vues.get(i)?.objet;
    if (!o) return;
    const vers = [new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 0, 1)][sens];
    for (const x of [1.05, -1.15]) {
      const j = this.jets.reduce((a, b) => (b.t > a.t ? b : a));
      j.t = 0;
      j.m.position.set(x, vers.y * 1.02, sens === 2 ? -0.25 : sens === 3 ? 0.7 : 0.3);
      j.m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), vers);
      o.add(j.m);
      const p = new THREE.Vector3(x, vers.y * 1.9, 0.3 + vers.z * 1.4).applyQuaternion(o.quaternion).add(o.position);
      fumee.tyreSmoke(p.toArray(), 0.7);
    }
  }
  /** La glace éclate. */
  private briser(at: THREE.Vector3): void {
    for (let k = 0; k < 38; k++) {
      const m = this.morceaux[this.suivant++ % this.morceaux.length];
      const a = Math.random() * 6.28;
      m.p.set(at.x + (Math.random() - 0.5) * 2.4, at.y + (Math.random() - 0.5) * 2.4, at.z + Math.random());
      m.v.set(Math.cos(a) * (2 + Math.random() * 5), Math.sin(a) * (2 + Math.random() * 5), 2 + Math.random() * 5);
      Object.assign(m, { a: Math.random() * 6, s: 0.06 + Math.random() * 0.15, t: 1.6 });
    }
  }

  image(dt: number, temps: number, camera: THREE.Camera, dedans: number, son: Sonore, fumee: Particles, siege: boolean): void {
    const oeil = camera.position;
    const bleu = new THREE.Color(0x8fd8ff);
    for (const [i, v] of this.vues) {
      const e = this.parc.etats[i];
      const mort = e.mort > 0;
      if (mort || (v.vitre > 0 && !e.vitre)) this.nettoyer(i);
      v.vitre = e.vitre;
      const gel = mort ? 0 : e.gel;
      if (v.gel > 0.06 && gel <= 0.06) {
        if (!mort) this.briser(v.objet.position);
        son.degel(oeil.distanceTo(v.objet.position));
      }
      v.gel = gel;
      v.glace.visible = gel > 0.06;
      if (v.glace.visible) {
        v.glace.scale.setScalar(0.55 + 0.45 * Math.min(1, gel * 1.6));
        v.glace.material.opacity = Math.min(0.85, 0.3 + gel);
      }
      // La tôle suit la vie : elle se froisse et se salit, puis se redresse au garage
      if (CHATEAU && siege && !mort) v.cabosser?.(1 - e.vie);
      v.peinture.color.copy(v.neuve).lerp(SUIE, CHATEAU && siege ? 0.5 * (1 - e.vie) : 0).lerp(bleu, Math.min(0.85, gel * 1.4));
      v.givre.material.opacity = Math.min(0.97, gel * 1.25);
      v.givre.visible = gel > 0.02;
      if (v.equipement) {
        v.equipement.air.visible = AMELIORATIONS.air > 0;
        v.equipement.blindage.forEach((g, k) => (g.visible = k < AMELIORATIONS.blindage));
      }
      if (mort || !siege) continue;
      v.fumee -= dt;
      if (e.feu > 0) {
        const s = Math.min(1, 0.5 + e.feu * 0.2) * (i === BELIER_I ? 1.6 : 1);
        // (De sa place, le conducteur ne voit que les flammes du bout du capot)
        for (const [x, y, z] of i === dedans ? [[2.1, 0.7, 0.3], [2.1, -0.7, 0.3]] : [[1.3, 0.4, 0.55], [1.2, -0.45, 0.55], [-1.5, 0, 0.65], [-0.4, 0.6, 1.05]]) this.flammes.ajouter(new THREE.Vector3(x, y, z).multiplyScalar(i === BELIER_I ? 1.5 : 1).applyQuaternion(v.objet.quaternion).add(v.objet.position), 0.75 * s, x * 7 + y);
      }
      if (v.fumee <= 0 && (e.feu > 0 || e.vie < 0.35)) {
        v.fumee = 0.13;
        fumee.engineSmoke(new THREE.Vector3(1.5, 0, 0.6).applyQuaternion(v.objet.quaternion).add(v.objet.position).toArray(), e.vie < 0.35 ? 1 : 0.6);
        if (e.vie < 0.35 && Math.random() < 0.07) son.toux(oeil.distanceTo(v.objet.position));
      }
    }
    for (const j of this.jets) {
      j.t = Math.min(1, j.t + dt / 0.24);
      j.m.visible = j.t < 1;
      j.m.scale.set(0.5 + j.t, 0.5 + j.t, 0.6 + 1.1 * Math.sqrt(j.t));
      j.m.material.opacity = 0.85 * (1 - j.t) ** 1.4;
    }
    const [m, q, x] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(0.6, 0.5, 0.62)];
    let n = 0;
    for (const p of this.morceaux) {
      if (p.t <= 0) continue;
      p.t -= dt;
      p.v.z -= 12 * dt;
      p.p.addScaledVector(p.v, dt);
      if (p.p.z < 0.05) p.p.z = 0.05, p.v.multiplyScalar(0.4), (p.v.z = Math.abs(p.v.z));
      p.a += dt * 6;
      this.eclats.setMatrixAt(n++, m.compose(p.p, q.setFromAxisAngle(x, p.a), new THREE.Vector3().setScalar(p.s * Math.min(1, p.t * 2))));
    }
    if (!n) this.eclats.setMatrixAt(0, m.makeScale(0, 0, 0));
    this.eclats.count = Math.max(1, n);
    this.eclats.instanceMatrix.needsUpdate = true;
    this.flammes.dessiner(temps, camera);
  }
}

/** Des glaçons sur le capot, le toit, les ailes, et des stalactites sous les flancs (y en haut, z devant). */
function glacons(): THREE.BufferGeometry {
  let g = 5;
  const h = () => ((g = (g * 16807) % 2147483647) / 2147483647);
  const l: THREE.BufferGeometry[] = [];
  const bloc = (x: number, y: number, z: number, r: number, p = 0.5) => l.push(new THREE.IcosahedronGeometry(r, 0).scale(1, p, 1.1).rotateY(h() * 6).translate(x, y, z));
  for (let k = 0; k < 14; k++) bloc((h() - 0.5) * 1.5, 0.6 + h() * 0.05, 1.05 + h() * 0.95, 0.14 + h() * 0.16);
  for (let k = 0; k < 10; k++) bloc((h() - 0.5) * 1.3, 1.12, -0.95 + h() * 0.95, 0.14 + h() * 0.17);
  for (let k = 0; k < 8; k++) bloc((h() - 0.5) * 1.5, 0.66, -1.5 - h() * 0.5, 0.13 + h() * 0.15);
  for (const s of [-1, 1]) for (let k = 0; k < 13; k++) {
    const r = 0.2 + h() * 0.35;
    l.push(new THREE.ConeGeometry(0.05 + h() * 0.05, r, 5).rotateX(Math.PI).translate(s * 0.96, 0.12 - r / 2, -1.7 + (k / 12) * 3.4).toNonIndexed());
    if (k % 2) bloc(s * 0.95, 0.35 + h() * 0.2, -1.7 + (k / 12) * 3.4, 0.12 + h() * 0.1, 0.9);
  }
  return mergeGeometries(l)!;
}

/** Une langue de feu, floue sur les bords (blanche : la couleur vient de chaque flamme). */
function langue(): THREE.Texture {
  return canvasTex(64, 64, (x: CanvasRenderingContext2D) => {
    const d = x.createImageData(64, 64);
    for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) {
      const [u, v] = [(i - 31.5) / 32, 1 - j / 63];
      const large = 0.75 * Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.min(1, v * 0.95 + 0.04)))) * (1.15 - 0.75 * v);
      const a = Math.max(0, 1 - Math.abs(u) / Math.max(0.01, large));
      d.data.set([255, 255, 255, 255 * a ** 1.5 * Math.min(1, v * 8) * Math.min(1, (1 - v) * 5)], 4 * (j * 64 + i));
    }
    x.putImageData(d, 0, 0);
  });
}
const LANGUES = 7;
/** Des flammes : à chaque image, on dit où ça brûle, elles se dessinent toutes ensemble. */
export class Flammes {
  readonly object: THREE.InstancedMesh;
  private readonly foyers: { p: THREE.Vector3; s: number; f: number; bleu: boolean; teinte?: readonly number[] }[] = [];
  constructor(max = 130) {
    this.object = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: langue(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), max * LANGUES);
    this.object.frustumCulled = false;
    this.object.setColorAt(0, new THREE.Color());
  }
  ajouter(p: THREE.Vector3, taille: number, phase = 0, bleu = false, teinte?: readonly number[]): void {
    this.foyers.push({ p, s: taille, f: phase, bleu, teinte });
  }
  dessiner(t: number, camera: THREE.Camera): void {
    const oeil = camera.position;
    // Elles font toujours face à la caméra
    const q = camera.quaternion;
    const [m, e, p, c] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Color()];
    let n = 0;
    const max = this.object.instanceMatrix.count;
    // Les plus proches d'abord : loin, il y en a trop pour tout montrer
    if (this.foyers.length * LANGUES > max) this.foyers.sort((a, b) => a.p.distanceToSquared(oeil) - b.p.distanceToSquared(oeil));
    for (const f of this.foyers) {
      for (let k = 0; k < LANGUES && n < max; k++) {
        const u = (t * (1.3 + 0.13 * k) + k / LANGUES + f.f * 0.37) % 1;
        const a = k * 2.4 + f.f * 5 + t * 1.5;
        const r = f.s * 0.36 * (1 - u * 0.6);
        p.set(f.p.x + Math.cos(a) * r, f.p.y + Math.sin(a) * r, f.p.z + f.s * (0.15 + 1.7 * u));
        const g = f.s * 0.62 * (1 - u) ** 0.8 * (0.8 + 0.2 * Math.sin(t * 19 + k * 3));
        this.object.setMatrixAt(n, m.compose(p, q, e.set(g, g, g * 1.7)));
        if (f.teinte) c.setRGB(f.teinte[0], f.teinte[1], f.teinte[2]).multiplyScalar(1 - u);
        else if (f.bleu) c.setRGB(0.4, 1.2, 2.4).multiplyScalar(1 - u);
        else u < 0.5 ? c.copy(FEU_VIF[0]).lerp(FEU_VIF[1], u * 2) : c.copy(FEU_VIF[1]).lerp(FEU_VIF[2], u * 2 - 1);
        this.object.setColorAt(n++, c);
      }
    }
    this.foyers.length = 0;
    if (!n) this.object.setMatrixAt(0, m.makeScale(0, 0, 0));
    this.object.count = Math.max(1, n);
    this.object.instanceMatrix.needsUpdate = this.object.instanceColor!.needsUpdate = true;
  }
}
