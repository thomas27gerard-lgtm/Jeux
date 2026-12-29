// Le danger au pied des tours. Une tour en pierre verse de l'huile bouillante sur ce qui traîne près d'elle : y passer
// lentement sans bouclier coûte vite toute la vie de la voiture. Une tour en bois jette des pierres sur ce qui s'arrête.
// Le rond au sol prévient avant d'entrer. Gelée, protégée par le dôme ou tombée, une tour ne fait plus rien.
import * as THREE from 'three/webgpu';
import { float, fract, positionLocal, positionWorld, sin, smoothstep, uniform, vec3, atan } from 'three/tsl';

export type Garde = 'pierre' | 'bois' | 'chateau';
/** `portee` : au-delà du mur (m) ; au-dessous de `lent` (m/s) on prend tout (`mal`, part de vie par seconde), au-dessus de `vite` seulement `file` ; `delai` : le temps (s) avant le premier coup. */
export const DANGER: Record<Garde, { portee: number; lent: number; vite: number; mal: number; file: number; delai: number }> = {
  pierre: { portee: 8, lent: 7, vite: 18, mal: 0.3, file: 0.015, delai: 0.35 },
  // (Les petites tours du château sont serrées : leur huile porte moins loin et brûle moins)
  chateau: { portee: 4.5, lent: 5, vite: 14, mal: 0.13, file: 0.01, delai: 0.5 },
  bois: { portee: 6, lent: 2.5, vite: 6, mal: 0.08, file: 0, delai: 1 },
};
/** Un bouclier ne laisse passer que cette part jusqu'à sa propre solidité. */
export const SOUS_BULLE = 0.35;
/** Ce que perd par seconde une voiture à `v` m/s dans la zone. */
export function souffre(g: Garde, v: number): number {
  const d = DANGER[g];
  return d.file + (d.mal - d.file) * Math.max(0, Math.min(1, (d.vite - v) / (d.vite - d.lent)));
}
export interface Zone {
  x: number;
  y: number;
  /** Le rayon de la tour, sa hauteur (m), et le bord de la zone. */
  rayon: number;
  haut: number;
  bord: number;
  garde: Garde;
  /** Elle agit (debout, pas gelée) ; et sur qui elle verse, de 0 à 1. */
  vive: boolean;
  vise: { x: number; y: number; fort: number } | null;
}
const [TOURS, GOUTTES] = [14, 26];
export class Dangers {
  readonly object = new THREE.Group();
  private readonly temps = uniform(0);
  private readonly ronds: Record<'huile' | 'pierres', { mur: THREE.InstancedMesh; sol: THREE.InstancedMesh }>;
  private readonly huile: THREE.InstancedMesh;
  private readonly cailloux: THREE.InstancedMesh;
  private readonly forts = new Float32Array(TOURS);
  constructor() {
    const rond = (c: [number, number, number], flaques: boolean) => {
      const teinte = vec3(...c);
      const tour = atan(positionLocal.y, positionLocal.x).div(2 * Math.PI);
      // Une palissade de lumière en pointillés, basse, qui tourne doucement : on la voit de loin, même dans l'herbe
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, blending: THREE.AdditiveBlending });
      const trait = smoothstep(float(0.4), float(0.5), abs2(fract(tour.mul(flaques ? 36 : 22).add(this.temps.mul(flaques ? 0.35 : 0.12))).sub(0.5)).mul(2));
      m.colorNode = teinte as unknown as THREE.Node<'color'>;
      m.opacityNode = float(1).sub(positionLocal.z).pow(1.5).mul(trait.mul(0.75).add(0.12)).mul(sin(this.temps.mul(flaques ? 5 : 2)).mul(0.15).add(0.85));
      const mur = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 72, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), m, TOURS);
      // Par terre : l'huile qui fume, ou juste une ombre
      const n = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
      const [x, y] = [positionWorld.x, positionWorld.y];
      const tache = smoothstep(float(0.35), float(0.9), sin(x.mul(0.8).add(sin(y.mul(0.7)).mul(1.6))).mul(sin(y.mul(0.9).add(sin(x.mul(0.6)).mul(1.9)))).mul(0.5).add(0.5));
      n.colorNode = teinte.mul(tache.mul(0.8).add(0.25)) as unknown as THREE.Node<'color'>;
      n.opacityNode = tache.mul(flaques ? 0.5 : 0.16).add(0.1);
      const sol = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 48), n, TOURS);
      sol.renderOrder = 1;
      mur.renderOrder = 3;
      for (const o of [mur, sol]) {
        o.frustumCulled = false;
        this.object.add(o);
      }
      return { mur, sol };
    };
    this.ronds = { huile: rond([2.6, 0.75, 0.12], true), pierres: rond([1.3, 1.05, 0.55], false) };
    const lot = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const i = new THREE.InstancedMesh(g, m, TOURS * GOUTTES);
      i.frustumCulled = false;
      this.object.add(i);
      return i;
    };
    this.huile = lot(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.05, 0.16), fog: false }));
    this.cailloux = lot(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0x6d6a64, roughness: 1, flatShading: true }));
  }
  image(t: number, dt: number, zones: Zone[]): void {
    this.temps.value = t;
    const [m, q, p, s, e] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Euler()];
    const n = { huile: 0, pierres: 0 };
    const chute = { huile: 0, pierres: 0 };
    zones.slice(0, TOURS).forEach((z, k) => {
      const fort = z.vive && z.vise ? z.vise.fort : 0;
      this.forts[k] += (fort - this.forts[k]) * (1 - Math.exp(-dt * (fort > this.forts[k] ? 9 : 3)));
      if (!z.vive) return;
      const quoi = z.garde === 'bois' ? 'pierres' : 'huile';
      const r = this.ronds[quoi];
      q.identity();
      r.mur.setMatrixAt(n[quoi], m.compose(p.set(z.x, z.y, 0.05), q, s.set(z.bord, z.bord, (quoi === 'huile' ? 1.1 : 0.7) + 1.2 * this.forts[k])));
      r.sol.setMatrixAt(n[quoi]++, m.compose(p.set(z.x, z.y, 0.08), q, s.set(z.bord, z.bord, 1)));
      // Ce qui tombe du haut : quelques gouttes tout autour, puis des seaux entiers sur celui qui traîne
      const vers = z.vise ? Math.atan2(z.vise.y - z.y, z.vise.x - z.x) : 0;
      const loin = z.vise ? Math.hypot(z.vise.x - z.x, z.vise.y - z.y) : 0;
      const combien = quoi === 'huile' ? 5 + Math.round((GOUTTES - 5) * this.forts[k]) : Math.round(0.4 * GOUTTES * this.forts[k]);
      for (let g = 0; g < combien; g++) {
        const libre = g < 5 && quoi === 'huile';
        const duree = libre ? 1.3 : 0.75;
        const tour = Math.floor(t / duree + g * 0.618);
        const u = (t / duree + g * 0.618) % 1;
        const h = Math.abs(Math.sin(tour * 12.9898 + g * 78.233 + k) * 43758.5453) % 1;
        const h2 = Math.abs(Math.sin(tour * 39.3468 + g * 11.135 + k) * 24634.6345) % 1;
        const a = libre ? h * 2 * Math.PI : vers + (h - 0.5) * 0.55;
        const au = z.rayon + 0.8 + ((libre ? 0.4 * (z.bord - z.rayon) : Math.max(1, loin - z.rayon - 0.8)) + (h2 - 0.5) * 3) * u;
        p.set(z.x + Math.cos(a) * au, z.y + Math.sin(a) * au, z.haut * (1 - u * u));
        const gros = quoi === 'huile' ? 0.16 + 0.16 * h2 : 0.22 + 0.25 * h2;
        if (quoi === 'huile') s.set(gros, gros, gros * (1.4 + 3.4 * u));
        else s.setScalar(gros);
        q.setFromEuler(quoi === 'huile' ? e.set(0, 0, 0) : e.set(t * 6 + g, t * 5, g));
        (quoi === 'huile' ? this.huile : this.cailloux).setMatrixAt(chute[quoi]++, m.compose(p, q, s));
      }
    });
    for (const quoi of ['huile', 'pierres'] as const) for (const o of [this.ronds[quoi].mur, this.ronds[quoi].sol]) this.poser(o, n[quoi]);
    this.poser(this.huile, chute.huile);
    this.poser(this.cailloux, chute.pierres);
  }
  /** (Toujours un au moins, invisible : la carte graphique est prête d'avance.) */
  private poser(i: THREE.InstancedMesh, n: number): void {
    if (!n) i.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0));
    i.count = Math.max(1, n);
    i.instanceMatrix.needsUpdate = true;
  }
}
const abs2 = (n: THREE.Node<'float'>) => n.abs();
