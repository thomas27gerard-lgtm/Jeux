// La synergie : des voitures conduites côte à côte se relient par un arc électrique. Reliées, elles accélèrent. Et si
// plusieurs cassent la même tour presque en même temps, c'est un combo : les dégâts de tous sont multipliés.
// À 2 pour commencer, puis 3 et 4 avec les améliorations du magasin (`AMELIORATIONS.synergie`).
import * as THREE from 'three/webgpu';
import type { Coup } from './parc.ts';
import { front, NET } from './casse.ts';
import type { Fragile } from './moteur/world.ts';

export const SYNERGIE = {
  /** Jusqu'où l'arc tient (m), à partir de quelle allure (m/s). */
  loin: 11, allure: 5,
  /** Ce qu'il donne à 2, 3 et 4 voitures : la poussée (m/s²), et l'allure au-delà de laquelle il ne pousse plus (m/s). */
  pousse: [4.5, 6.5, 8.5], plafond: [40, 45, 50],
  /** Deux chocs plus proches que ça (s) sur la même tour font un combo. */
  ensemble: 1.6,
  /** Sur une tour gelée, le combo attend plus longtemps : le gel prépare, l’équipe frappe. */
  gelee: 4,
} as const;
/** Combien de voitures au plus se relient, avec `n` améliorations. */
export const auPlus = (n: number) => 2 + Math.min(2, n);

export interface Mobile {
  i: number;
  x: number;
  y: number;
  z: number;
  cap: number;
  vite: number;
}
/** Qui est relié à qui : des paires de voitures, et la taille du groupe de chacune. */
export function relier(l: Mobile[], max: number): { liens: [number, number][]; taille: Map<number, number> } {
  const liens: [number, number][] = [];
  const taille = new Map<number, number>();
  const la = l.filter((v) => v.vite > SYNERGIE.allure);
  const pris = new Set<number>();
  for (const v of la) {
    if (pris.has(v.i)) continue;
    const groupe = [v];
    pris.add(v.i);
    while (groupe.length < max) {
      let mieux: { d: number; a: Mobile; b: Mobile } | null = null;
      for (const a of groupe) for (const b of la) {
        if (pris.has(b.i) || Math.cos(a.cap - b.cap) < 0.6) continue;
        const d = Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * 1.5);
        if (d < SYNERGIE.loin && d < (mieux?.d ?? 1e9)) mieux = { d, a, b };
      }
      if (!mieux) break;
      groupe.push(mieux.b);
      pris.add(mieux.b.i);
      liens.push([mieux.a.i, mieux.b.i]);
    }
    if (groupe.length > 1) for (const g of groupe) taille.set(g.i, groupe.length);
  }
  return { liens, taille };
}

/** (Hôte) Les chocs récents sur chaque tour, pour les combos. */
export class Combos {
  private chocs: { t: number; i: number; b: number; n: number }[] = [];
  vider(): void {
    this.chocs = [];
  }
  /**
   * La voiture `i` casse ces blocs. Si d'autres viennent de toucher la même tour, le coup grossit : les dégâts de tout le
   * groupe sont multipliés par le nombre de voitures. Rend qui a participé (vide : pas de combo).
   */
  frapper(f: Fragile, coups: Coup[], i: number, t: number, max: number, gelee = false): number[] {
    const nets = coups.filter((c) => c[6] === 6 && c[3] >= NET);
    if (!nets.length || !f.tour) return [];
    const b = nets[0][0];
    this.chocs = this.chocs.filter((c) => t - c.t < SYNERGIE.gelee);
    const avant = this.chocs.filter((c) => c.b === b && c.i !== i && t - c.t < (gelee ? SYNERGIE.gelee : SYNERGIE.ensemble));
    const autres = [...new Set(avant.map((c) => c.i))].slice(0, max - 1);
    // (Une voiture qui traverse frappe plusieurs fois de suite : elle ne grossit qu'une fois)
    const deja = this.chocs.some((c) => c.b === b && c.i === i && t - c.t < 1);
    this.chocs.push({ t, i, b, n: nets.length });
    if (!autres.length || deja) return [];
    const total = nets.length + avant.reduce((s, c) => s + c.n, 0);
    const [x, y, z] = [0, 1, 2].map((k) => nets.reduce((s, c) => s + f.milieux[3 * c[1] + k], 0) / nets.length);
    const mis = new Set(nets.map((c) => c[1]));
    const plus = front(f, [x, y, z], nets.length + total * autres.length).nets.filter((s) => !mis.has(s));
    for (const s of plus) coups.push([b, s, 0, NET, 0, 0, 6]);
    return [i, ...autres];
  }
}

const [SEGMENTS, BRINS, LIENS] = [9, 3, 6];
const TEINTES = [0x6fc8ff, 0xb48cff, 0xffd45a];
/** Les arcs électriques, dessinés d'un seul coup. */
export class Arcs {
  readonly object: THREE.InstancedMesh;
  private quand = 0;
  constructor() {
    const m = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.object = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), m, SEGMENTS * BRINS * LIENS);
    this.object.frustumCulled = false;
    this.object.setColorAt(0, new THREE.Color());
    this.object.visible = false;
  }
  image(t: number, liens: { a: THREE.Vector3; b: THREE.Vector3; n: number }[]): void {
    this.object.visible = liens.length > 0;
    if (!liens.length || t < this.quand) return;
    this.quand = t + 0.035;
    const [m, q, x, d, p, avant, e] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(1, 0, 0), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const c = new THREE.Color();
    let k = 0;
    for (const { a, b, n } of liens.slice(0, LIENS)) {
      const teinte = TEINTES[Math.min(2, n - 2)];
      for (let brin = 0; brin < BRINS; brin++) {
        const [large, fort, secoue] = brin ? [0.045, 3.2, 0.42] : [0.2, 0.55, 0.2];
        avant.copy(a);
        for (let s = 1; s <= SEGMENTS; s++) {
          const u = s / SEGMENTS;
          p.lerpVectors(a, b, u);
          p.z += Math.sin(Math.PI * u) * 0.7;
          if (s < SEGMENTS) p.add(e.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2 * secoue));
          d.subVectors(p, avant);
          const l = d.length();
          q.setFromUnitVectors(x, d.divideScalar(l || 1));
          this.object.setMatrixAt(k, m.compose(e.addVectors(p, avant).multiplyScalar(0.5), q, new THREE.Vector3(l * 1.06, large, large)));
          this.object.setColorAt(k++, c.set(brin === 1 ? 0xffffff : teinte).multiplyScalar(fort * (0.7 + Math.random() * 0.6)));
          avant.copy(p);
        }
      }
    }
    this.object.count = k;
    this.object.instanceMatrix.needsUpdate = this.object.instanceColor!.needsUpdate = true;
  }
}
