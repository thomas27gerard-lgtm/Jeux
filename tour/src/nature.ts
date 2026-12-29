// La nature autour du château : l'herbe qui bouge et que les engins fauchent, les ornières creusées dans la terre, les
// arbres et les buissons qui barrent le passage. L'herbe suit la caméra : quelques dizaines de milliers de touffes,
// toujours les mêmes, dont chacune se replace dans le carré autour de l'œil. Ce qui est fauché est retenu dans une carte.
import * as THREE from 'three/webgpu';
import { GARAGE } from './garage.ts';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { abs, attribute, cameraPosition, cameraViewMatrix, cos, dot, float, fract, length, max, mix, mx_noise_float, normalize, positionGeometry, positionWorld, select, sin, smoothstep, step, texture, time, uniform, uniformArray, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { BOIS, FORT, RONDE } from './batiments.ts';
import { dansLaRiviere, RIVIERE, VASE } from './riviere.ts';
import { PLAINE } from './carte.ts';
import { CHATEAU } from './jeu.ts';
import type { Obstacle } from './obstacles.ts';

// biome-ignore lint/suspicious/noExplicitAny: les nœuds TSL se typent mal
type N = any;

/** Où c'est de la terre (1) ou de l'herbe (0), au bruit près : pareil que `solDePlaine`. */
export function terreEn(x: number, y: number, marge = 0): number {
  let t = 0;
  for (const [a, b, r] of PLAINE.ronds) t = Math.max(t, (r + 5 + marge - Math.hypot(x - a, y - b)) / 5);
  for (const [ax, ay, bx, by, demi] of PLAINE.chemins) {
    const [dx, dy] = [bx - ax, by - ay];
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    t = Math.max(t, (demi + 1.6 + marge - Math.hypot(x - ax - u * dx, y - ay - u * dy)) / 1.6);
  }
  return Math.min(1, t);
}
/** Les mêmes ronds et chemins pour la carte graphique ; `replanter` les met à jour quand le niveau change. */
const RONDS = Array.from({ length: CHATEAU ? 6 : PLAINE.ronds.length }, () => new THREE.Vector4());
const CHEMINS = Array.from({ length: CHATEAU ? 6 : PLAINE.chemins.length }, () => [new THREE.Vector4(), new THREE.Vector4()]);
const rondsTSL: N = uniformArray(RONDS);
const cheminsTSL: N = uniformArray(CHEMINS.flat());
function reglerSol(): void {
  RONDS.forEach((v, k) => {
    const [x, y, r] = PLAINE.ronds[k] ?? [0, 0, -1e4];
    v.set(x, y, r, 0);
  });
  CHEMINS.forEach(([a, b], k) => {
    const [ax, ay, bx, by, demi] = PLAINE.chemins[k] ?? [0, 0, 1, 0, -1e4];
    a.set(ax, ay, bx - ax, by - ay);
    b.set(demi, 1 / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 0);
  });
}
/** La terre (1) ou l'herbe (0) en `p`, ourlée par `flou`, débordant de `marge` m. */
export function terreAuSol(p: N, flou: N, marge = 0): N {
  let t: N = float(0);
  for (let k = 0; k < RONDS.length; k++) {
    const r: N = rondsTSL.element(k);
    t = max(t, smoothstep(r.z.add(5 + marge), r.z.add(marge), length(p.sub(r.xy)).add(flou.mul(1.4))));
  }
  for (let k = 0; k < CHEMINS.length; k++) {
    const [a, b]: N[] = [cheminsTSL.element(2 * k), cheminsTSL.element(2 * k + 1)];
    const q: N = p.sub(a.xy);
    const u: N = dot(q, a.zw).mul(b.y).clamp(0, 1);
    t = max(t, smoothstep(b.x.add(1.6 + marge), b.x.add(marge), length(q.sub(a.zw.mul(u))).add(flou)));
  }
  return t;
}

// ------------------------------------------------------------------ les arbres et les buissons
interface Plante {
  x: number;
  y: number;
  /** Sa taille, et sa sorte : sapin, feuillu, buisson. */
  s: number;
  sorte: 0 | 1 | 2;
}
function semer(): Plante[] {
  let g = 4242;
  const hasard = () => (g = (g * 16807) % 2147483647) / 2147483647;
  const l: Plante[] = [];
  const libre = (x: number, y: number, ecart: number) => {
    const r = Math.hypot(x - FORT.x, y - FORT.y);
    if (r < 82 || Math.hypot(x, y) > PLAINE.limite - 6 || terreEn(x, y, 4) > 0) return false;
    // (Le camp, le trou, les tours et les rampes livrées restent dégagés)
    if (x > 250 && Math.abs(y - FORT.y) < 74) return false;
    if (Math.hypot(x - PLAINE.trou[0], y - PLAINE.trou[1]) < 34) return false;
    if ([...BOIS.map((t) => [t.x, t.y]), ...RONDE].some(([a, b]) => Math.hypot(x - a, y - b) < 18)) return false;
    return l.every((p) => Math.hypot(p.x - x, p.y - y) > ecart);
  };
  const plan = PLAINE.plan;
  if (plan) {
    const loinDeTout = (x: number, y: number) => [...plan.tours, ...plan.departs, ...plan.rampes, [FORT.x, FORT.y]].every(([a, b]) => Math.hypot(x - a, y - b) > 9);
    plan.arbres.forEach(([x, y], k) => l.push({ x, y, s: 1.15, sorte: (k % 2) as 0 | 1 }));
    for (const [x, y] of plan.forets) for (let k = 0; k < 60; k++) {
      const [a, d] = [hasard() * Math.PI * 2, 13 * Math.sqrt(hasard())];
      const [u, v, sorte] = [x + Math.cos(a) * d, y + Math.sin(a) * d, hasard() < 0.55 ? 0 : hasard() < 0.6 ? 1 : 2] as const;
      if (Math.hypot(u, v) < PLAINE.limite - 5 && loinDeTout(u, v) && !dansLaRiviere(u, v, 3) && l.every((p) => Math.hypot(p.x - u, p.y - v) > 4.6)) l.push({ x: u, y: v, s: 0.85 + hasard() * 0.6, sorte });
    }
    // Quelques bosquets tout au bord, hors du jeu
    for (let k = 0; k < 400 && l.length < 130; k++) {
      const [a, r] = [hasard() * Math.PI * 2, PLAINE.limite * (0.78 + 0.18 * hasard())];
      const [x, y] = [Math.cos(a) * r, Math.sin(a) * r];
      const [cx, cy] = PLAINE.camp;
      const ecarte = Math.hypot(x - cx, y - cy) > 48 && (!plan.trou || Math.hypot(x - plan.trou[0], y - plan.trou[1]) > 30) && plan.murs.flat().every(([u, v]) => Math.hypot(x - u, y - v) > 9);
      if (ecarte && terreEn(x, y, 4) <= 0 && loinDeTout(x, y) && !dansLaRiviere(x, y, 3) && l.every((p) => Math.hypot(p.x - x, p.y - y) > 7)) l.push({ x, y, s: 0.8 + hasard() * 0.6, sorte: hasard() < 0.45 ? 0 : hasard() < 0.6 ? 1 : 2 });
    }
    return l;
  }
  // Des bosquets de un à trois arbres, avec leurs buissons au pied
  for (let k = 0; k < 900 && l.length < 150; k++) {
    const a = hasard() * Math.PI * 2;
    const r = Math.sqrt(0.06 + 0.94 * hasard()) * 318;
    const [x, y] = [FORT.x + Math.cos(a) * r, FORT.y + Math.sin(a) * r];
    if (!libre(x, y, 24)) continue;
    const sorte = hasard() < 0.45 ? 0 : hasard() < 0.75 ? 1 : 2;
    l.push({ x, y, s: 0.85 + hasard() * 0.6, sorte });
    for (let n = Math.floor(hasard() * 4); n > 0; n--) {
      const [b, d] = [hasard() * Math.PI * 2, 4.5 + hasard() * 5];
      const [u, v] = [x + Math.cos(b) * d, y + Math.sin(b) * d];
      if (libre(u, v, 3.4)) l.push({ x: u, y: v, s: 0.75 + hasard() * 0.6, sorte: hasard() < 0.75 || sorte === 2 ? 2 : sorte });
    }
  }
  return l;
}
export const PLANTES = semer();
/** Les troncs, en murets que les engins contournent ou percutent. (Les buissons cèdent : on roule dedans.) */
const durcir = (p: Plante): Obstacle => {
  const c = 0.95 * p.s;
  return { x: p.x, y: p.y, cap: (p.x * 7) % 1.5, taille: [c, c, 6], course: 0, periode: 1, phase: 0 };
};
const troncs = () => PLANTES.filter((p) => p.sorte !== 2).map(durcir);
export const PLANTES_DURES: Obstacle[] = troncs();
reglerSol();

const peint = (g: THREE.BufferGeometry, hex: number, haut = 1.35): THREE.BufferGeometry => {
  const o = g.index ? g.toNonIndexed() : g;
  o.computeBoundingBox();
  const { min: bas, max: cime } = o.boundingBox!;
  const c = new THREE.Color(hex);
  const p = o.attributes.position;
  const l = new Float32Array(p.count * 3);
  // Plus clair vers le haut, et chaque facette un peu différente
  for (let k = 0; k < p.count; k += 3) {
    const z = (p.getZ(k) + p.getZ(k + 1) + p.getZ(k + 2)) / 3;
    const f = (0.72 + (haut - 0.72) * ((z - bas.z) / Math.max(0.01, cime.z - bas.z))) * (0.9 + 0.2 * Math.abs(Math.sin(k * 12.9898)));
    for (let j = 0; j < 3; j++) l.set([c.r * f, c.g * f, c.b * f], 3 * (k + j));
  }
  o.setAttribute('color', new THREE.BufferAttribute(l, 3));
  o.deleteAttribute('uv');
  o.computeVertexNormals();
  return o;
};
/** Une boule de feuilles, bosselée. */
const boule = (r: number, x: number, y: number, z: number, hex: number, plat = 0.85) => {
  const g = new THREE.IcosahedronGeometry(r, 1);
  const p = g.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const [a, b, c] = [p.getX(k), p.getY(k), p.getZ(k)];
    const f = 1 + 0.13 * Math.sin(a * 5.1 / r + x) * Math.cos(b * 4.3 / r + y) + 0.07 * Math.sin(c * 7 / r + z);
    p.setXYZ(k, a * f + x, b * f + y, c * f * plat + z);
  }
  return peint(g, hex);
};
const cone = (r: number, h: number, z: number, hex: number) => peint(new THREE.ConeGeometry(r, h, 9).rotateX(Math.PI / 2).translate(0, 0, z), hex);
const tronc = (bas: number, haut: number, h: number) => peint(new THREE.CylinderGeometry(haut, bas, h, 7).rotateX(Math.PI / 2).translate(0, 0, h / 2), 0x5e4027, 1);
const FORMES = () => [
  mergeGeometries([tronc(0.42, 0.3, 3), cone(2.9, 4.6, 4.1, 0x2c5a2a), cone(2.3, 4, 6.5, 0x346a30), cone(1.5, 3.4, 8.7, 0x417d3a)])!,
  mergeGeometries([tronc(0.44, 0.26, 4.4), boule(2.3, 0, 0, 5.7, 0x4f8a30), boule(1.6, 1.5, 0.5, 4.8, 0x477f2c), boule(1.5, -1.3, -0.9, 5, 0x5a9636), boule(1.3, 0.1, -1.4, 6.6, 0x64a23c)])!,
  mergeGeometries([boule(1.05, 0, 0, 0.62, 0x3f7429), boule(0.8, 0.8, 0.35, 0.48, 0x4a8330), boule(0.72, -0.75, 0.3, 0.45, 0x568f36), boule(0.62, 0.1, -0.8, 0.42, 0x467c2d)])!,
];

// ------------------------------------------------------------------ l'herbe
/** Le carré d'herbe autour de l'œil (m), sa hauteur (m), les touffes selon la qualité. */
const CARRE = 104;
const HAUT = 0.8;
/** Les fleurs, selon la qualité. */
const FLEURS = { high: 15000, medium: 8000, low: 3000 } as Record<string, number>;
/** Coquelicot, marguerite, bleuet, bouton d'or : leurs pétales. */
const PETALES = [0xe0220f, 0xf6f1e4, 0x3f5fe0, 0xffc713];
const TOUFFES = { high: 90000, medium: 42000, low: 16000 } as Record<string, number>;
/** La carte de ce qui est fauché : tant de points pour tant de mètres. */
const POINTS = 2048;
const ETENDUE = 700;
const ENGINS_MAX = CHATEAU ? 10 : 8;
/** Les brins, les pétales et les mottes en l'air. */
const VOLANTS = 1500;

/** Les trois rampes les plus proches de l'œil : [x, y, cos, sin] et leur demi-emprise (m). Ni herbe ni fleurs dessous : elles passaient au travers. */
const SOUS = Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 1, 0));
const sousTSL: N = uniformArray(SOUS);
export function couvrir(oeil: { x: number; y: number }, rampes: { position: { x: number; y: number }; heading: number; taille: { long: number; large: number }; blocs: number }[]): void {
  const pres = rampes.map((r) => ({ r, d: r.blocs ? Math.hypot(r.position.x - oeil.x, r.position.y - oeil.y) : 1e9 })).sort((a, b) => a.d - b.d);
  for (let k = 0; k < 3; k++) {
    const q = pres[k];
    if (!q || q.d > 200) SOUS[2 * k + 1].set(0, 0, 0, 0);
    else {
      SOUS[2 * k].set(q.r.position.x, q.r.position.y, Math.cos(q.r.heading), Math.sin(q.r.heading));
      SOUS[2 * k + 1].set(q.r.taille.long / 2 + 0.5, q.r.taille.large / 2 + 0.4, 0, 0);
    }
  }
}
function sousRampe(p: N): N {
  let t: N = float(0);
  for (let k = 0; k < 3; k++) {
    const [a, b]: N[] = [sousTSL.element(2 * k), sousTSL.element(2 * k + 1)];
    const q: N = p.sub(a.xy);
    const u: N = abs(q.x.mul(a.z).add(q.y.mul(a.w)));
    const v: N = abs(q.y.mul(a.z).sub(q.x.mul(a.w)));
    t = max(t, step(u, b.x).mul(step(v, b.y)));
  }
  return t;
}

/** Le bruit qui ourle les chemins, et la terre : comme `solDePlaine`, sans le grain fin (on est dans les sommets). */
function terreNoeud(p: N): N {
  const moyen = mx_noise_float(vec3(p.mul(0.16), 5)).mul(0.5).add(0.5);
  const flou = moyen.sub(0.5).mul(3.4);
  return max(terreAuSol(p, flou, 0.9), sousRampe(p));
}

const carte = new Uint8Array(POINTS * POINTS);
const carteTex = new THREE.DataTexture(carte, POINTS, POINTS, THREE.RedFormat, THREE.UnsignedByteType);
carteTex.minFilter = carteTex.magFilter = THREE.LinearFilter;
carteTex.needsUpdate = true;
/** Le sol usé par les passages : 0 l'herbe, puis la terre, 1 la boue. Une carte plus grosse, renvoyée moins souvent. */
const CASES = 1024;
const usure = new Uint8Array(CASES * CASES);
const usureTex = new THREE.DataTexture(usure, CASES, CASES, THREE.RedFormat, THREE.UnsignedByteType);
usureTex.minFilter = usureTex.magFilter = THREE.LinearFilter;
usureTex.needsUpdate = true;
export const useEn = (p: N): N => (texture(usureTex, p.div(ETENDUE).add(0.5)) as N).level(0).r;
/** La boue sous une roue (0 à 1), pour la conduite. */
export function boueEn(x: number, y: number): number {
  const [i, j] = [Math.floor((x / ETENDUE + 0.5) * CASES), Math.floor((y / ETENDUE + 0.5) * CASES)];
  if (i < 0 || j < 0 || i >= CASES || j >= CASES) return 0;
  return Math.max(0, Math.min(1, (usure[j * CASES + i] / 255 - 0.45) / 0.4));
}
/** Où poussent les fleurs, par grandes taches (-1 à 1), et lesquelles : pareil sur la carte graphique et ici. */
const champ = (x: number, y: number) => Math.sin(x * 0.061 + 1.3 * Math.sin(y * 0.047)) * Math.sin(y * 0.073 + 1.7 * Math.sin(x * 0.039));
const coquelicots = (x: number, y: number) => Math.sin(x * 0.031 + y * 0.043 + 2);
/** Ce qui est fauché en `p` (0 à 1). */
export const faucheEn = (p: N): N => (texture(carteTex, p.div(ETENDUE).add(0.5)) as N).level(0).r;

// ------------------------------------------------------------------ les ornières
const TRACES = 26000;
const PAS = 0.5;
/** Voiture, bulldozer, grue : la largeur dessinée (m) et la profondeur du creux (m). */
const LARGE = [0.86, 2.3, 1.9];
const FOND = [0.085, 0.24, 0.17];

export interface Roulant {
  x: number;
  y: number;
  z: number;
  cap: number;
  vite: number;
  /** Son emprise (long, large), et où ses roues arrière touchent (en travers, m) et leur largeur. */
  long: number;
  large: number;
  voie: number;
  roue: number;
  /** Le dessin de ses traces : 0 des pneus de voiture, 1 des chenilles, 2 les gros pneus jumelés de la grue. */
  genre: 0 | 1 | 2;
  /** Il touche le sol, il est là. */
  sol: boolean;
}

export class Nature {
  readonly object = new THREE.Group();
  readonly soleil = uniform(new THREE.Vector3(0.5, 0.8, 0.3).normalize());
  readonly lueur = uniform(new THREE.Color(1, 0.8, 0.5));
  private readonly herbe: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private readonly fleurs: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private useSale = false;
  private quandUse = 0;
  /** Un engin fauche (combien d'herbe d'un coup), ou patauge dans la boue. */
  coupe: (k: number, x: number, y: number, combien: number) => void = () => {};
  patauge: (k: number, x: number, y: number, vite: number) => void = () => {};
  private readonly rect = uniformArray(Array.from({ length: ENGINS_MAX }, () => new THREE.Vector4(0, 0, 1, 0)));
  private readonly demi = uniformArray(Array.from({ length: ENGINS_MAX }, () => new THREE.Vector4(-1, -1, 0, 0)));
  private sale = false;
  private quandCarte = 0;
  private readonly avant: { x: number; y: number }[] = [];
  private readonly traces: THREE.InstancedMesh;
  private readonly infos: THREE.InstancedBufferAttribute;
  private readonly bouts: (THREE.Vector3 | null)[] = [];
  private readonly longs: number[] = [];
  private suivante = 0;
  private readonly vites: number[] = [];
  private readonly foule: { i: THREE.InstancedMesh; k: number; m: THREE.Matrix4; t: number; ux: number; uy: number }[] = [];
  /** Un engin vient de percuter un arbre (m/s). */
  percute: (k: number, x: number, y: number, vite: number) => void = () => {};
  private readonly brins: { p: THREE.Vector3; v: THREE.Vector3; t: number; r: number; motte: boolean; petale: boolean }[] = [];
  private readonly volants: THREE.InstancedMesh;
  private brin = 0;

  constructor() {
    this.planter();
    this.herbe = this.pousser();
    this.fleurs = this.fleurir();
    // ---- les traces
    const g = new THREE.PlaneGeometry(1, 1);
    this.infos = new THREE.InstancedBufferAttribute(new Float32Array(TRACES * 4), 4);
    this.infos.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('infos', this.infos);
    this.traces = new THREE.InstancedMesh(g, this.matiereTrace(), TRACES);
    this.traces.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.traces.count = 1;
    this.traces.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0));
    this.traces.frustumCulled = false;
    this.traces.receiveShadow = true;
    this.traces.renderOrder = 1;
    // ---- les brins et les mottes qui volent
    this.volants = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.05, 0.24), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1 }), VOLANTS);
    this.volants.frustumCulled = false;
    for (let k = 0; k < VOLANTS; k++) {
      this.brins.push({ p: new THREE.Vector3(0, 0, -9), v: new THREE.Vector3(), t: 0, r: k, motte: false, petale: false });
      this.volants.setColorAt(k, new THREE.Color(0x5f8f2c));
      this.volants.setMatrixAt(k, new THREE.Matrix4().makeTranslation(0, 0, -9));
    }
    this.object.add(this.herbe, this.fleurs, this.traces, this.volants);
    this.object.visible = false;
  }

  private readonly arbres: THREE.InstancedMesh[] = [];
  /** Un autre plan : ses arbres, sa terre. */
  replanter(): void {
    PLANTES.splice(0, PLANTES.length, ...semer());
    PLANTES_DURES.splice(0, PLANTES_DURES.length, ...troncs());
    reglerSol();
    for (const a of this.arbres.splice(0)) {
      this.object.remove(a);
      a.geometry.dispose();
      a.dispose();
    }
    this.foule.length = 0;
    this.planter();
  }
  private planter(): void {
    const matiere = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
    FORMES().forEach((forme, sorte) => {
      const l = PLANTES.filter((p) => p.sorte === sorte);
      const i = new THREE.InstancedMesh(forme, matiere, Math.max(1, l.length));
      const z = new THREE.Vector3(0, 0, 1);
      l.forEach((p, k) => {
        i.setMatrixAt(k, new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, -0.05), new THREE.Quaternion().setFromAxisAngle(z, p.x * 3 + p.y), new THREE.Vector3(p.s, p.s, p.s * (0.92 + ((p.y * 13) % 1) * 0.12))));
        const m = new THREE.Matrix4();
        i.getMatrixAt(k, m);
        this.foule[PLANTES.indexOf(p)] = { i, k, m, t: 0, ux: 0, uy: 0 };
        i.setColorAt(k, new THREE.Color().setHSL(0.08 + 0.05 * Math.sin(p.x), 0.2, 0.92));
      });
      i.castShadow = i.receiveShadow = true;
      i.frustumCulled = false;
      this.object.add(i);
      this.arbres.push(i);
    });
  }

  /** Ce qui est couché ou fauché en `p` (0 à 1) : sous un engin (et juste derrière), tout de suite ; la carte suit. */
  private couche(p: N): N {
    let couche: N = max(faucheEn(p), smoothstep(float(0.1), float(0.3), useEn(p)));
    for (let k = 0; k < ENGINS_MAX; k++) {
      const r: N = this.rect.element(k);
      const d: N = p.sub(r.xy);
      const u: N = d.x.mul(r.z).add(d.y.mul(r.w));
      const v: N = d.y.mul(r.z).sub(d.x.mul(r.w));
      const h: N = this.demi.element(k);
      couche = max(couche, smoothstep(float(0), float(-0.25), max(abs(u.add(h.z)).sub(h.x), abs(v).sub(h.y))));
    }
    return couche;
  }
  /** Les fleurs : une tige, cinq pétales en coupe plus ou moins ouverte, un cœur. Par taches, coquelicots en tête. */
  private fleurir(): THREE.Mesh<THREE.InstancedBufferGeometry> {
    // [x, y, z, quoi : 0 la tige, 1 un pétale, 2 le cœur]
    const pts: number[] = [];
    const w = 0.014;
    for (const [c, s] of [[1, 0], [0, 1]]) for (const [u, z] of [[-w, 0], [w, 0], [w, 1], [-w, 0], [w, 1], [-w, 1]]) pts.push(u * c, u * s, z, 0);
    for (let k = 0; k < 5; k++) {
      const pt = (a: number, r: number) => {
        const t = (k / 5) * Math.PI * 2 + a;
        pts.push(Math.cos(t) * r, Math.sin(t) * r, r * r, 1);
      };
      for (const [a, r] of [[0, 0.08], [-0.6, 0.72], [0, 1], [0, 0.08], [0, 1], [0.6, 0.72]]) pt(a, r);
    }
    for (let k = 0; k < 5; k++) for (const j of [0, 1, 2]) {
      const t = ((k + (j === 2 ? 1 : 0)) / 5) * Math.PI * 2;
      pts.push(j ? Math.cos(t) * 0.27 : 0, j ? Math.sin(t) * 0.27 : 0, j ? 0.1 : 0.26, 2);
    }
    const nb = pts.length / 4;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nb * 3).map((_, k) => pts[Math.floor(k / 3) * 4 + (k % 3)]), 3));
    g.setAttribute('quoi', new THREE.BufferAttribute(new Float32Array(nb).map((_, k) => pts[4 * k + 3]), 1));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nb * 3).map((_, k) => (k % 3 === 2 ? 1 : 0)), 3));
    const n = FLEURS.high;
    const semis = new Float32Array(n * 4).map(() => Math.random());
    g.setAttribute('semis', new THREE.InstancedBufferAttribute(semis, 4));
    g.instanceCount = n;
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.75 });
    const s: N = attribute('semis', 'vec4');
    const quoi: N = attribute('quoi', 'float');
    const l: N = positionGeometry;
    const oeil: N = (cameraPosition as N).xy;
    const rel: N = fract(s.xy.sub(oeil.div(CARRE)).add(0.5)).sub(0.5).mul(CARRE);
    const p: N = oeil.add(rel);
    const loin: N = length(rel);
    const tache: N = sin(p.x.mul(0.061).add(sin(p.y.mul(0.047)).mul(1.3))).mul(sin(p.y.mul(0.073).add(sin(p.x.mul(0.039)).mul(1.7))));
    const rouge: N = sin(p.x.mul(0.031).add(p.y.mul(0.043)).add(2)).mul(0.35).add(0.5);
    // Une touffe de la même sorte : un tirage par carré de 1,6 m, un peu mélangé
    const tirage: N = fract(sin(dot(p.div(1.6).floor(), vec2(12.99, 78.23))).mul(4375.85)).mul(0.8).add(s.w.mul(0.2));
    const sorte: N = varying(select(tirage.lessThan(rouge), float(0), select(s.w.lessThan(0.4), float(1), select(s.w.lessThan(0.7), float(2), float(3)))));
    const la: N = smoothstep(float(-0.25), float(0.55), tache.add(s.z.sub(0.5).mul(0.7)))
      .mul(float(1).sub(terreNoeud(p)))
      .mul(smoothstep(float(CARRE / 2), float(CARRE * 0.4), loin))
      .mul(float(1).sub(this.couche(p)));
    const haut: N = s.w.mul(0.32).add(0.66).mul(smoothstep(float(0.35), float(0.6), la));
    const vague: N = sin(p.x.mul(0.11).add(p.y.mul(0.07)).add(time.mul(1.5))).mul(0.5).add(0.5);
    const balance: N = vec2(0.8, 0.45).mul(vague.mul(vague).mul(0.3).add(sin(time.mul(2.3).add(s.z.mul(40))).mul(0.07)).add(0.06));
    // Le coquelicot est grand et en coupe ; la marguerite, à plat
    const taille: N = select(sorte.lessThan(0.5), float(0.17), select(sorte.lessThan(1.5), float(0.13), float(0.105))).mul(s.z.mul(0.4).add(0.8)).mul(loin.mul(0.012).add(1));
    const coupe: N = select(sorte.lessThan(0.5), float(0.75), select(sorte.lessThan(1.5), float(0.08), float(0.45)));
    const a: N = s.z.mul(37);
    const xy: N = vec2(l.x.mul(cos(a)).sub(l.y.mul(sin(a))), l.x.mul(sin(a)).add(l.y.mul(cos(a))));
    const tige: N = vec3(p.add(xy.mul(loin.mul(0.03).add(1))).add(balance.mul(l.z.mul(l.z)).mul(haut)), l.z.mul(haut));
    // (La tête penche un peu vers l'œil : on voit ses couleurs de loin)
    const vers: N = rel.div(loin.max(0.5)).negate();
    const bas: N = dot(xy, vers).mul(-0.5);
    const tete: N = vec3(p.add(balance.mul(haut)).add(xy.mul(taille)), haut.add(select(quoi.lessThan(1.5), l.z.mul(coupe), l.z).add(bas).mul(taille)));
    m.positionNode = mix(vec3(0, 0, -50), select(quoi.lessThan(0.5), tige, tete), step(float(0.05), haut)) as N;
    m.normalNode = normalize((cameraViewMatrix as N).mul(vec4(normalize(vec3(xy.mul(0.35).add(vers.mul(0.4)), 1)), 0)).xyz) as N;
    const ton = (h: number): N => vec3(...new THREE.Color(h).toArray());
    const petale: N = select(sorte.lessThan(0.5), ton(PETALES[0]), select(sorte.lessThan(1.5), ton(PETALES[1]), select(sorte.lessThan(2.5), ton(PETALES[2]), ton(PETALES[3])))).mul(l.z.mul(0.35).add(0.75));
    const coeur: N = select(sorte.lessThan(0.5), ton(0x1a1210), select(sorte.lessThan(1.5), ton(0xf2b010), ton(0x4a3208)));
    const teinte: N = varying(select(quoi.lessThan(0.5), vec3(0.09, 0.2, 0.04), select(quoi.lessThan(1.5), petale, coeur)));
    m.colorNode = teinte as N;
    // Le soleil au travers des pétales
    m.emissiveNode = teinte.mul(vec3(this.lueur as N)).mul(varying(select(quoi.lessThan(0.5), float(0.02), float(0.16)))) as N;
    const o = new THREE.Mesh(g, m);
    o.frustumCulled = false;
    o.receiveShadow = true;
    return o;
  }
  private pousser(): THREE.Mesh<THREE.InstancedBufferGeometry> {
    // Une touffe : cinq brins en éventail, trois triangles chacun
    const [pos, brin]: number[][] = [[], []];
    for (let b = 0; b < 5; b++) {
      const a = b * 2.4 + 0.3;
      const [ox, oy] = [Math.cos(a * 1.7) * 0.15 * (b ? 1 : 0), Math.sin(a * 1.7) * 0.15 * (b ? 1 : 0)];
      const s = 0.65 + ((b * 0.37) % 0.4);
      const [cx, cy] = [Math.cos(a), Math.sin(a)];
      const pt = (u: number, v: number) => {
        pos.push(ox + cx * u, oy + cy * u, v);
        brin.push(-cy * 0.5 + 0.2, cx * 0.5, s);
      };
      const w = 0.032;
      for (const [u, v] of [[-w, 0], [w, 0], [w * 0.75, 0.55], [-w, 0], [w * 0.75, 0.55], [-w * 0.75, 0.55], [-w * 0.75, 0.55], [w * 0.75, 0.55], [0, 1]]) pt(u, v);
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('brin', new THREE.BufferAttribute(new Float32Array(brin), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).map((_, k) => (k % 3 === 2 ? 1 : 0)), 3));
    const n = TOUFFES.high;
    const semis = new Float32Array(n * 4);
    for (let k = 0; k < n; k++) semis.set([Math.random(), Math.random(), Math.random(), Math.random()], 4 * k);
    g.setAttribute('semis', new THREE.InstancedBufferAttribute(semis, 4));
    g.instanceCount = n;

    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.9 });
    const s: N = attribute('semis', 'vec4');
    const b: N = attribute('brin', 'vec3');
    const l: N = positionGeometry;
    const oeil: N = (cameraPosition as N).xy;
    const rel: N = fract(s.xy.sub(oeil.div(CARRE)).add(0.5)).sub(0.5).mul(CARRE);
    const p: N = oeil.add(rel);
    const loin: N = length(rel);
    const couche: N = this.couche(p);
    const gros: N = mx_noise_float(vec3(p.mul(0.021), 1)).mul(0.5).add(0.5);
    const touffu: N = mx_noise_float(vec3(p.mul(0.33), 9)).mul(0.5).add(0.5);
    const reste: N = float(1).sub(terreNoeud(p)).mul(smoothstep(float(CARRE / 2), float(CARRE * 0.36), loin));
    const haut: N = b.z.mul(s.z.mul(0.5).add(0.65)).mul(touffu.mul(0.75).add(0.5)).mul(HAUT).mul(smoothstep(float(0.02), float(0.4), reste)).mul(float(1).sub(couche.mul(0.985)));
    // Le vent : de grandes vagues qui traversent le champ, et un frisson par touffe
    const vague: N = sin(p.x.mul(0.11).add(p.y.mul(0.07)).add(time.mul(1.5))).mul(0.5).add(0.5);
    const frisson: N = sin(time.mul(3.1).add(s.w.mul(40)).add(p.x)).mul(0.12);
    const vent: N = vec2(0.8, 0.45).mul(vague.mul(vague).mul(0.42).add(frisson).add(0.1));
    const v2: N = l.z.mul(l.z);
    const a: N = s.w.mul(6.283);
    const tourne = (w: N): N => vec2(w.x.mul(cos(a)).sub(w.y.mul(sin(a))), w.x.mul(sin(a)).add(w.y.mul(cos(a))));
    const epais: N = loin.mul(0.028).add(0.9).mul(float(1).sub(couche.mul(0.55)));
    const penche: N = vent.add(tourne(b.xy).mul(0.45)).mul(v2).mul(haut);
    const sommet: N = vec3(p.add(tourne(l.xy.mul(epais))).add(penche), l.z.mul(haut).mul(float(1).sub(v2.mul(0.12))));
    // (Ce qui n'a pas de hauteur disparaît)
    m.positionNode = mix(vec3(0, 0, -50), sommet, smoothstep(float(0.015), float(0.03), haut)) as N;
    m.normalNode = normalize((cameraViewMatrix as N).mul(vec4(normalize(vec3(penche.mul(0.8), 1)), 0)).xyz) as N;
    const herbe: N = mix(vec3(0.075, 0.15, 0.032), vec3(0.17, 0.24, 0.055), gros);
    const pointe: N = mix(vec3(0.2, 0.33, 0.07), vec3(0.42, 0.42, 0.13), s.z.mul(0.6).add(gros.mul(0.4)));
    m.colorNode = varying(mix(herbe.mul(0.75), pointe, l.z.mul(l.z.mul(0.35).add(0.65)))) as N;
    // Le soleil passe à travers les brins quand on le regarde
    const vue: N = normalize(vec3(p, 0.4).sub(cameraPosition as N));
    const travers: N = max(dot(vue, this.soleil as N), 0);
    m.emissiveNode = varying(vec3(this.lueur as N).mul(vec3(0.5, 0.62, 0.12)).mul(travers.mul(travers).mul(travers)).mul(l.z).mul(0.55)) as N;
    const o = new THREE.Mesh(g, m);
    o.frustumCulled = false;
    o.receiveShadow = true;
    return o;
  }

  /** Une ornière : un creux avec le dessin du pneu, deux bourrelets de terre, éclairés par leur vraie pente. */
  private matiereTrace(): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const i: N = attribute('infos', 'vec4');
    // [où elle commence le long de la trace (m), son cap, sa demi-largeur de roue, son genre × 2 + sa force (terre 1, herbe 0,45)]
    const le: N = i.x.add(uv().x.mul(PAS));
    const ca: N = varying(cos(i.y));
    const sa: N = varying(sin(i.y));
    const roue: N = varying(i.z);
    const genre: N = i.w.mul(0.5).floor();
    const force: N = varying(i.w.sub(genre.mul(2)));
    const selon = (l: number[]): N => varying(select(genre.lessThan(0.5), float(l[0]), select(genre.lessThan(1.5), float(l[1]), float(l[2]))));
    const large: N = selon(LARGE);
    const fond: N = selon(FOND);
    const chenille: N = selon([0, 1, 0]);
    const jumele: N = selon([0, 0, 1]);
    // Les bourrelets de terre rejetée sur les bords : largeur, hauteur
    const talus: N = selon([0.13, 0.42, 0.3]);
    const haut: N = selon([0.05, 0.15, 0.09]);
    const oeil: N = normalize((cameraPosition as N).sub(positionWorld));
    // Parallaxe : le fond du creux se décale selon d'où on regarde
    const enTravers: N = oeil.y.mul(ca).sub(oeil.x.mul(sa)).div(oeil.z.max(0.22));
    const a0: N = uv().y.sub(0.5).mul(large);
    const fond0: N = smoothstep(roue.add(0.04), roue.sub(0.03), abs(a0));
    const a: N = a0.add(enTravers.mul(fond0.mul(fond.mul(0.53))).mul(force));
    const relief = (x: N, s: N): N => {
      // (La grue : deux pneus côte à côte, une crête de terre entre les deux)
      const creux: N = smoothstep(roue.add(0.05), roue.sub(0.03), abs(x)).mul(jumele.mul(smoothstep(float(0.09), float(0.02), abs(x))).oneMinus());
      const bord: N = smoothstep(talus, float(0), abs(abs(x).sub(roue.add(talus.mul(0.58)))));
      // Les crampons : des chevrons dans le fond
      const chevron: N = smoothstep(float(0.35), float(0.65), fract(s.mul(4.2).add(abs(x).mul(5)))).mul(smoothstep(float(0.012), float(0.03), abs(x)));
      // Les patins des chenilles : des barres en travers, tous les 36 cm ; les pavés de la grue : en quinconce
      const patin: N = smoothstep(float(0.62), float(0.7), fract(s.mul(2.8))).mul(smoothstep(float(1), float(0.92), fract(s.mul(2.8))));
      const pave: N = smoothstep(float(0.44), float(0.54), fract(s.mul(2).add(step(float(0), x).mul(0.5)).add(abs(x).mul(0.45))));
      const dessin: N = mix(mix(chevron.mul(0.028), patin.mul(0.13), chenille), pave.mul(0.075), jumele);
      const motte: N = mx_noise_float(vec3(x.mul(9), s.mul(6), 3)).mul(0.5).add(0.5);
      return bord.mul(motte.mul(0.7).add(0.6)).mul(haut).sub(creux.mul(fond)).add(creux.mul(dessin));
    };
    const E = 0.012;
    const h: N = relief(a, le).toVar();
    const da: N = relief(a.add(E), le).sub(h).div(E).mul(force);
    const ds: N = relief(a, le.add(E)).sub(h).div(E).mul(force);
    const pres: N = smoothstep(float(130), float(25), length((cameraPosition as N).sub(positionWorld)));
    const n: N = normalize(vec3(sa.mul(da).sub(ca.mul(ds)).mul(pres), ca.mul(da).negate().sub(sa.mul(ds)).mul(pres), 1));
    m.normalNode = normalize((cameraViewMatrix as N).mul(vec4(n, 0)).xyz) as N;
    const creux: N = smoothstep(float(0.0), fond.mul(-0.8), h);
    const terre: N = mix(vec3(0.3, 0.215, 0.125), vec3(0.085, 0.055, 0.032), creux);
    m.colorNode = terre as N;
    m.roughnessNode = mix(float(0.95), float(0.42), creux.mul(force.min(1))) as N;
    const bout: N = smoothstep(large.mul(0.5), large.mul(0.5).sub(0.16), abs(a0));
    const grain: N = mx_noise_float(vec3(positionWorld.xy.mul(5), 2)).mul(0.5).add(0.5);
    m.opacityNode = bout.mul(mix(max(creux, smoothstep(float(0.01), float(0.05), h).mul(0.75)), float(1), creux)).mul(mix(grain.mul(0.5).add(0.35), float(0.96), force.min(1))) as N;
    return m;
  }

  /** Un champ tout neuf. */
  neuve(): void {
    carte.fill(0);
    usure.fill(0);
    // Les flaques de boue du plan
    for (const [x, y] of PLAINE.plan?.boue ?? []) for (let v = -8; v <= 8; v += 0.5) for (let u = -8; u <= 8; u += 0.5) {
      const d = Math.hypot(u, v) + 1.4 * Math.sin(3 * Math.atan2(v, u) + x);
      const [i, j] = [Math.floor(((x + u) / ETENDUE + 0.5) * CASES), Math.floor(((y + v) / ETENDUE + 0.5) * CASES)];
      if (d < 6.5) usure[j * CASES + i] = Math.round(255 * Math.min(0.95, (6.5 - d) / 2.5));
    }
    // Pas d'herbe dans le garage
    if (GARAGE.actif) for (let v = -5; v <= 5; v += 0.4) for (let u = -6.5; u <= 6.5; u += 0.4) {
      const [cs, sn] = [Math.cos(GARAGE.cap), Math.sin(GARAGE.cap)];
      usure[Math.floor(((GARAGE.y + u * sn + v * cs) / ETENDUE + 0.5) * CASES) * CASES + Math.floor(((GARAGE.x + u * cs - v * sn) / ETENDUE + 0.5) * CASES)] = 90;
    }
    // Pas d'herbe dans l'eau : la berge est en terre
    const bord = RIVIERE.demi + VASE;
    if (RIVIERE.actif) RIVIERE.points.slice(1).forEach(([bx, by], k) => {
      const [ax, ay] = RIVIERE.points[k];
      const n = Math.ceil(Math.hypot(bx - ax, by - ay));
      for (let t = 0; t < n; t++) for (let v = -bord; v <= bord; v += 0.5) for (let u = -bord; u <= bord; u += 0.5) {
        if (u * u + v * v > bord * bord) continue;
        const [i, j] = [Math.floor(((ax + ((bx - ax) * t) / n + u) / ETENDUE + 0.5) * CASES), Math.floor(((ay + ((by - ay) * t) / n + v) / ETENDUE + 0.5) * CASES)];
        if (i < 0 || j < 0 || i >= CASES || j >= CASES) continue;
        // De la terre sous l'eau, puis une berge de boue qui se perd dans l'herbe
        const d = Math.hypot(u, v) - RIVIERE.demi + 1.6 * Math.sin(ax * 0.31 + u) * Math.sin(ay * 0.27 + v);
        const q = d < -0.5 ? 90 : 235 * Math.min(1, (VASE - d) / (VASE * 0.55));
        if (q > usure[j * CASES + i]) usure[j * CASES + i] = q;
      }
    });
    carteTex.needsUpdate = usureTex.needsUpdate = true;
    this.avant.length = this.bouts.length = 0;
    this.suivante = 0;
    this.traces.count = 1;
    this.traces.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0));
    this.traces.instanceMatrix.needsUpdate = true;
  }
  regler(qualite: string): void {
    this.herbe.geometry.instanceCount = TOUFFES[qualite] ?? TOUFFES.medium;
    this.fleurs.geometry.instanceCount = FLEURS[qualite] ?? FLEURS.medium;
  }

  image(dt: number, temps: number, engins: Roulant[]): void {
    const [rects, demis] = [this.rect.array as THREE.Vector4[], this.demi.array as THREE.Vector4[]];
    engins.forEach((e, k) => {
      const [c, s] = [Math.cos(e.cap), Math.sin(e.cap)];
      this.heurter(e, k);
      const posee = e.sol && e.z < 0.6;
      rects[k].set(e.x, e.y, c, s);
      // (L'emprise déborde vers l'arrière de ce que la carte ne montre pas encore)
      const queue = posee ? Math.min(6, e.vite * 0.16) : 0;
      demis[k].set(posee ? e.long / 2 + queue / 2 : -1, posee ? e.large / 2 : -1, queue / 2, 0);
      const a = (this.avant[k] ??= { x: e.x, y: e.y });
      const d = Math.hypot(e.x - a.x, e.y - a.y);
      if (!posee || d > 6) {
        [a.x, a.y] = [e.x, e.y];
        this.bouts[2 * k] = this.bouts[2 * k + 1] = null;
        return;
      }
      if (d > 0.2) {
        this.faucher(e, d, c, s, k);
        this.user(e, d, c, s);
        [a.x, a.y] = [e.x, e.y];
      }
      const boue = boueEn(e.x, e.y);
      const terre = Math.max(terreEn(e.x, e.y), boue);
      if (boue > 0.25 && e.vite > 3) {
        this.patauge(k, e.x, e.y, e.vite);
        // La boue gicle des deux côtés
        for (let n = Math.random() * dt * e.vite * (e.genre ? 14 : 7) * boue; n > Math.random(); n--) {
          const cote = Math.random() < 0.5 ? 1 : -1;
          this.jeter(e.x - c * e.long * 0.3 - s * e.voie * cote, e.y - s * e.long * 0.3 + c * e.voie * cote, c - s * cote * 0.8, s + c * cote * 0.8, e.vite, true, 0.2, 0x2a1a0e);
        }
      }
      for (const j of [0, 1]) this.creuser(2 * k + j, e.x - c * e.long * 0.3 - s * e.voie * (j ? 1 : -1), e.y - s * e.long * 0.3 + c * e.voie * (j ? 1 : -1), e.roue, e.genre);
      // Les roues arrachent des mottes dans la terre
      if (terre > 0.4 && e.vite > (e.genre ? 1.5 : 9) && Math.random() < dt * e.vite * (e.genre ? 3 : 0.9)) this.jeter(e.x - c * 1.6 - s * e.voie * (Math.random() < 0.5 ? 1 : -1), e.y - s * 1.6 + c * e.voie, c, s, e.vite, true);
    });
    for (let k = engins.length; k < ENGINS_MAX; k++) demis[k].set(-1, -1, 0, 0);
    if (this.sale && temps - this.quandCarte > 0.12) {
      this.sale = false;
      this.quandCarte = temps;
      carteTex.needsUpdate = true;
    }
    if (this.useSale && temps - this.quandUse > 0.2) {
      this.useSale = false;
      this.quandUse = temps;
      usureTex.needsUpdate = true;
    }
    this.voler(dt);
    this.trembler(dt);
  }
  /** Un engin qui perd d'un coup sa vitesse contre une plante : elle tremble et perd des feuilles. Chacun le voit chez lui. */
  private heurter(e: Roulant, k: number): void {
    const perdu = (this.vites[k] ?? 0) - e.vite;
    this.vites[k] = e.vite;
    if (!e.long || e.z > 3 || (perdu < 3 && e.vite < 3)) return;
    const j = PLANTES.findIndex((p, n) => (perdu >= 3 || p.sorte === 2) && this.foule[n].t < 0.3 && Math.hypot(p.x - e.x, p.y - e.y) < (perdu >= 3 ? e.long / 2 + 1.5 * p.s : e.large / 2 + 0.9 * p.s));
    const p = PLANTES[j];
    if (!p || this.foule[j].t > 0.6) return;
    const d = Math.hypot(p.x - e.x, p.y - e.y) || 1;
    Object.assign(this.foule[j], { t: 1, ux: (p.x - e.x) / d, uy: (p.y - e.y) / d });
    this.percute(k, p.x, p.y, Math.max(perdu, e.vite * 0.35));
    for (let n = 0; n < 34; n++) {
      const [a, r] = [Math.random() * 7, Math.random() * 2.4 * p.s];
      this.jeter(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 0, 0, 0, false, p.sorte === 2 ? 1 : 2.5 + Math.random() * 4 * p.s);
    }
  }
  private trembler(dt: number): void {
    const z = new THREE.Vector3();
    for (const f of this.foule) {
      if (f.t <= 0) continue;
      f.t = Math.max(0, f.t - dt * 0.9);
      const m = f.m.clone();
      const a = Math.sin((1 - f.t) * 26) * 0.16 * f.t * f.t;
      z.setFromMatrixPosition(f.m);
      m.setPosition(0, 0, 0).premultiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(-f.uy, f.ux, 0), a)).setPosition(z);
      f.i.setMatrixAt(f.k, m);
      f.i.instanceMatrix.needsUpdate = true;
    }
  }
  private faucher(e: Roulant, d: number, c: number, s: number, k: number): void {
    const pas = ETENDUE / POINTS;
    let coupe = 0;
    for (let u = -e.long / 2; u < -e.long / 2 + d + pas; u += pas * 0.7)
      for (let v = -e.large / 2; v <= e.large / 2; v += pas * 0.7) {
        const [i, j] = [Math.floor((e.x + c * u - s * v) / pas + POINTS / 2), Math.floor((e.y + s * u + c * v) / pas + POINTS / 2)];
        if (i < 0 || j < 0 || i >= POINTS || j >= POINTS) continue;
        if (carte[j * POINTS + i] < 200) {
          coupe++;
          carte[j * POINTS + i] = 215 + Math.random() * 40;
        }
      }
    if (!coupe) return;
    this.sale = true;
    if (terreEn(e.x, e.y) > 0.4) return;
    this.coupe(k, e.x, e.y, coupe);
    // Les brins et les pétales s'envolent en gerbe, de l'avant et sur les côtés
    const fleuri = Math.max(0, champ(e.x, e.y) + 0.25);
    const rouge = 0.5 + 0.35 * coquelicots(e.x, e.y);
    for (let n = Math.min(14, coupe * 0.9); n > 0; n--) {
      const v = (Math.random() - 0.5) * e.large;
      const cote = (2 * v) / e.large;
      const fleur = Math.random() < fleuri * 0.9;
      const u = e.long * (0.45 - 0.5 * Math.random());
      this.jeter(e.x + c * u - s * v, e.y + s * u + c * v, c * 0.7 - s * cote * 0.5, s * 0.7 + c * cote * 0.5, e.vite, false, 0.5, fleur ? PETALES[Math.random() < rouge ? 0 : 1 + Math.floor(Math.random() * 3)] : undefined);
    }
  }
  /** Chaque passage use le sol : beaucoup sous les roues, un peu sous la caisse, bien plus avec les gros engins. */
  private user(e: Roulant, d: number, c: number, s: number): void {
    const pas = ETENDUE / CASES;
    const demi = Math.max(e.roue, pas * 0.55);
    for (let v = -e.large / 2; v <= e.large / 2; v += pas * 0.6) {
      const dose = (Math.abs(Math.abs(v) - e.voie) < demi ? [46, 95, 70][e.genre] : [9, 26, 14][e.genre]) * (0.75 + 0.5 * Math.random());
      const n = Math.max(1, Math.ceil(d / (pas * 0.6)));
      for (let k = 0; k < n; k++) {
        const u = -e.long * 0.3 + (d * k) / n;
        const [i, j] = [Math.floor((e.x + c * u - s * v) / pas + CASES / 2), Math.floor((e.y + s * u + c * v) / pas + CASES / 2)];
        if (i < 0 || j < 0 || i >= CASES || j >= CASES) continue;
        // (Une case reçoit la dose d'un passage quand l'engin l'a parcourue en entier ; elle sert à deux files voisines)
        const plus = dose * 0.6 * (d / n / pas);
        usure[j * CASES + i] = Math.min(255, usure[j * CASES + i] + Math.floor(plus + Math.random()));
      }
    }
    this.useSale = true;
  }
  private creuser(k: number, x: number, y: number, roue: number, genre: number): void {
    const de = this.bouts[k];
    if (!de) {
      this.bouts[k] = new THREE.Vector3(x, y, 0);
      this.longs[k] = 0;
      return;
    }
    const d = Math.hypot(x - de.x, y - de.y);
    if (d < PAS) return;
    if (d > 6) return void de.set(x, y, 0);
    const cap = Math.atan2(y - de.y, x - de.x);
    const n = Math.floor(d / PAS);
    for (let j = 0; j < n; j++) {
      const [mx, my] = [de.x + Math.cos(cap) * PAS * 0.5, de.y + Math.sin(cap) * PAS * 0.5];
      const i = this.suivante;
      this.suivante = (i + 1) % TRACES;
      const m = new THREE.Matrix4().makeRotationZ(cap).scale(new THREE.Vector3(PAS * 1.02, LARGE[genre], 1));
      m.setPosition(mx, my, 0.014);
      this.traces.setMatrixAt(i, m);
      this.infos.setXYZW(i, this.longs[k] % 1000, cap, roue, 2 * genre + Math.min(1.9, (genre ? 0.7 + 0.3 * terreEn(mx, my) : 0.4 + 0.6 * terreEn(mx, my)) + 0.8 * boueEn(mx, my)));
      this.traces.instanceMatrix.addUpdateRange(i * 16, 16);
      this.infos.addUpdateRange(i * 4, 4);
      this.traces.count = Math.max(this.traces.count, i + 1);
      this.longs[k] += PAS;
      de.x += Math.cos(cap) * PAS;
      de.y += Math.sin(cap) * PAS;
    }
    this.traces.instanceMatrix.needsUpdate = this.infos.needsUpdate = true;
  }
  private readonly teinte = new THREE.Color();
  private jeter(x: number, y: number, c: number, s: number, vite: number, terre: boolean, haut = 0.25, teinte?: number): void {
    const i = (this.brin = (this.brin + 1) % this.brins.length);
    const b = this.brins[i];
    b.p.set(x, y, haut);
    const arriere = terre ? -0.25 : 0.35;
    b.v.set(c * vite * arriere + (Math.random() - 0.5) * 5, s * vite * arriere + (Math.random() - 0.5) * 5, 2 + Math.random() * (2 + vite * 0.09));
    b.motte = terre;
    b.petale = !terre && teinte !== undefined;
    b.t = b.petale ? 2.4 + Math.random() : haut > 1 ? 2.2 : 1.3;
    this.volants.setColorAt(i, teinte !== undefined ? this.teinte.setHex(teinte) : terre ? this.teinte.setHex(0x5b4027) : this.teinte.setHSL(0.24 + Math.random() * 0.05, 0.55, 0.3 + Math.random() * 0.15));
    this.volants.instanceColor!.needsUpdate = true;
  }
  private voler(dt: number): void {
    const [m, q, e] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Euler()];
    const [un, motte, petale] = [new THREE.Vector3(1.1, 1.5, 1), new THREE.Vector3(3, 0.6, 1), new THREE.Vector3(2.6, 0.55, 1)];
    this.brins.forEach((b, k) => {
      if (b.t <= 0) return;
      b.t -= dt;
      // (Un pétale retombe en voletant)
      b.v.z -= (b.petale ? 3.6 : 9.8) * dt;
      b.v.multiplyScalar(Math.exp(-dt * (b.petale ? 1.9 : 1.2)));
      b.p.addScaledVector(b.v, dt);
      if (b.t <= 0 || b.p.z < 0) [b.t, b.p.z] = [0, -9];
      this.volants.setMatrixAt(k, m.compose(b.p, q.setFromEuler(e.set(b.r + b.t * 9, b.r * 2 + b.t * 7, b.r)), b.motte ? motte : b.petale ? petale : un));
    });
    this.volants.instanceMatrix.needsUpdate = true;
  }
}
