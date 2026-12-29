// Ce qui se fait à deux, à l'essai : la chaîne entre deux voitures, l'aspiration derrière un copain, et la lame du
// bulldozer levée comme un bouclier. Un niveau les allume par son plan (`mecaniques`) ; le code n'est écrit qu'ici.
import * as THREE from 'three/webgpu';
import type { Fragile } from './moteur/world.ts';
import { SOLIDE } from './casse.ts';
import { textTex } from './textures.ts';

export type Mecanique = 'chaine' | 'aspiration' | 'lame';
export const MECA: Record<Mecanique, boolean> = { chaine: false, aspiration: false, lame: false };
export function reglerMecaniques(l: Mecanique[] = []): void {
  for (const k of Object.keys(MECA) as Mecanique[]) MECA[k] = l.includes(k);
}

// ------------------------------------------------------------------ la chaîne
export const CHAINE = {
  /** Sa longueur (m), jusqu'où elle s'étire avant de casser, et de combien près il faut être pour l'accrocher. */
  long: 15, casse: 30, prise: 16,
  /** La force (m/s² par mètre étiré), au plus. */
  raide: 9, max: 42,
  /** Elle scie quand une voiture roule au moins à cette allure (m/s) : tant de blocs à chaque dent, une dent tous les… (s). */
  allure: 5, dent: 4, rythme: 0.12,
} as const;
/** À quelle hauteur elle mord (m) : juste au-dessus du pied de pierre. */
const [BAS, HAUT] = [2.3, 4.3];
/** Les blocs que la chaîne tendue de a à b scie dans cette tour (aucun : elle ne la touche pas). */
export function scier(f: Fragile, a: { x: number; y: number }, b: { x: number; y: number }): number[] {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const l = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / l, dy / l];
  const u = (f.x - a.x) * ux + (f.y - a.y) * uy;
  const cote = Math.abs((f.x - a.x) * uy - (f.y - a.y) * ux);
  if (u < 1 || u > l - 1 || cote > f.rayon + 0.5) return [];
  const pris: [number, number][] = [];
  for (let s = 0; s < f.niveaux.length; s++) {
    const z = f.milieux[3 * s + 2];
    if (z < BAS || z > HAUT || f.niveaux[s] >= SOLIDE[f.matieres[s]]) continue;
    const d = Math.abs((f.milieux[3 * s] - a.x) * uy - (f.milieux[3 * s + 1] - a.y) * ux);
    if (d < 1.2) pris.push([d + (z - BAS) * 0.3, s]);
  }
  return pris.sort((p, q) => p[0] - q[0]).slice(0, CHAINE.dent).map((q) => q[1]);
}
const MAILLONS = 34;
export class Chaines {
  readonly object: THREE.InstancedMesh;
  constructor() {
    this.object = new THREE.InstancedMesh(new THREE.TorusGeometry(0.2, 0.055, 6, 12).scale(1.5, 1, 1), new THREE.MeshStandardMaterial({ color: 0xb9bec6, metalness: 0.85, roughness: 0.32 }), MAILLONS * 3);
    this.object.frustumCulled = false;
    this.object.castShadow = true;
    this.object.visible = false;
  }
  /** `scie` : la tour qu'elle scie (elle monte à sa hauteur). */
  image(l: { a: THREE.Vector3; b: THREE.Vector3; scie: { x: number; y: number } | null }[], t: number): void {
    this.object.visible = l.length > 0;
    const [m, q, x, r] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(1, 0, 0), new THREE.Quaternion()];
    let k = 0;
    for (const { a, b, scie } of l.slice(0, 3)) {
      const loin = a.distanceTo(b);
      const mou = Math.max(0, 1 - loin / CHAINE.long);
      const ou = scie ? Math.max(0.15, Math.min(0.85, ((scie.x - a.x) * (b.x - a.x) + (scie.y - a.y) * (b.y - a.y)) / (loin * loin))) : 0.5;
      const point = (u: number) => {
        const p = new THREE.Vector3().lerpVectors(a, b, u);
        const bosse = Math.max(0, 1 - Math.abs(u - ou) / 0.3);
        p.z = scie ? p.z + (2.7 - p.z) * Math.min(1, bosse * 1.8) + 0.08 * Math.sin(t * 60 + u * 40) : Math.max(0.12, p.z - Math.sin(Math.PI * u) * (0.15 + 5 * mou));
        return p;
      };
      let avant = point(0);
      for (let n = 1; n <= MAILLONS; n++) {
        const p = point(n / MAILLONS);
        const d = p.clone().sub(avant);
        q.setFromUnitVectors(x, d.clone().normalize()).multiply(r.setFromAxisAngle(x, n % 2 ? 0 : Math.PI / 2));
        this.object.setMatrixAt(k++, m.compose(avant.add(p).multiplyScalar(0.5), q, new THREE.Vector3(Math.max(0.8, d.length() / 0.5), 1, 1)));
        avant = p;
      }
    }
    this.object.count = Math.max(1, k);
    this.object.instanceMatrix.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ l'aspiration
export const ASPIRATION = {
  /** Derrière un copain : de tant à tant de mètres, décalé de tant au plus, à partir de cette allure (m/s). */
  de: 3.5, a: 19, cote: 2.6, allure: 9,
  /** Ce qu'elle pousse (m/s²), en combien de temps elle remplit la nitro (s), combien de temps la nitro dure (s) et pousse (m/s²). */
  pousse: 3.5, plein: 2.6, duree: 1.9, nitro: 15,
} as const;
interface Roule {
  position: THREE.Vector3;
  heading: number;
  velocity: THREE.Vector2;
}
/** À quel point `c` est dans l'aspiration de `d` : 0 à 1. */
export function aspire(c: Roule, d: Roule): number {
  if (c.velocity.length() < ASPIRATION.allure || d.velocity.length() < ASPIRATION.allure || Math.cos(c.heading - d.heading) < 0.85) return 0;
  const [cs, sn] = [Math.cos(d.heading), Math.sin(d.heading)];
  const [dx, dy] = [d.position.x - c.position.x, d.position.y - c.position.y];
  const u = dx * cs + dy * sn;
  const v = Math.abs(-dx * sn + dy * cs);
  return u < ASPIRATION.de || u > ASPIRATION.a || v > ASPIRATION.cote ? 0 : 1 - 0.5 * (u / ASPIRATION.a);
}
const TRAITS = 46;
/** Le vent de l'aspiration : des traits blancs qui filent le long de la voiture. */
export class Vent {
  readonly object: THREE.InstancedMesh;
  private readonly l = Array.from({ length: TRAITS }, () => ({ u: Math.random() * 12, a: Math.random() * 6.28, r: 1.3 + Math.random() * 0.9 }));
  constructor() {
    this.object = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.035, 0.035), new THREE.MeshBasicMaterial({ color: 0xdff2ff, transparent: true, opacity: 0.55, depthWrite: false, fog: false }), TRAITS);
    this.object.frustumCulled = false;
    this.object.visible = false;
  }
  image(dt: number, at: THREE.Object3D | null, force: number): void {
    this.object.visible = !!at && force > 0;
    if (!at || !force) return;
    const [m, p, e] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Vector3()];
    this.l.forEach((o, k) => {
      o.u -= dt * 34;
      if (o.u < -5) o.u += 14;
      p.set(o.u, Math.cos(o.a) * o.r, Math.max(-0.4, Math.sin(o.a) * o.r)).applyQuaternion(at.quaternion).add(at.position);
      this.object.setMatrixAt(k, m.compose(p, at.quaternion, e.set(1.6 + force * 1.6, 1, 1)));
    });
    this.object.instanceMatrix.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ la lame bouclier
/** Levée au-delà, la lame arrête les flèches ; jusqu'à combien de mètres derrière elle on est à l'abri. */
export const LAME_BOUCLIER = { levee: 0.55, abri: 13 } as const;
/** Une flèche venue de `de` va toucher `au` : cette lame est-elle entre les deux ? */
export function abrite(lame: { position: THREE.Vector3; heading: number; leve: number }, de: { x: number; y: number }, au: { x: number; y: number }): boolean {
  if (lame.leve < LAME_BOUCLIER.levee) return false;
  const l = Math.hypot(de.x - au.x, de.y - au.y) || 1;
  const [ux, uy] = [(de.x - au.x) / l, (de.y - au.y) / l];
  // (Elle doit faire face à l'archer)
  if (Math.cos(lame.heading) * ux + Math.sin(lame.heading) * uy < 0.45) return false;
  const [dx, dy] = [lame.position.x + Math.cos(lame.heading) * 3 - au.x, lame.position.y + Math.sin(lame.heading) * 3 - au.y];
  const u = dx * ux + dy * uy;
  return u > -1 && u < LAME_BOUCLIER.abri && Math.abs(dx * uy - dy * ux) < 4.2;
}
/** Le bouclier qu'on voit au-dessus de la lame levée ; il s'allume quand une flèche s'y plante. */
export class Bouclier2 {
  readonly object = new THREE.Group();
  private readonly verre: THREE.MeshBasicMaterial;
  private eclat = 0;
  constructor() {
    this.verre = new THREE.MeshBasicMaterial({ color: 0x59c8ff, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false, fog: false });
    const arc = new THREE.CylinderGeometry(6, 6, 3.6, 20, 1, true, -0.55, 1.1).rotateX(Math.PI / 2);
    const m = new THREE.Mesh(arc, this.verre);
    m.rotation.z = Math.PI / 2;
    m.position.set(-2.2, 0, 3.6);
    this.object.add(m);
    this.object.visible = false;
  }
  toucher(): void {
    this.eclat = 1;
  }
  image(dt: number, lame: { object: THREE.Object3D; leve: number } | null): void {
    this.object.visible = !!lame && lame.leve >= LAME_BOUCLIER.levee && lame.object.visible;
    this.eclat = Math.max(0, this.eclat - dt * 4);
    if (!lame) return;
    this.object.position.copy(lame.object.position);
    this.object.quaternion.copy(lame.object.quaternion);
    this.verre.opacity = 0.24 + 0.5 * this.eclat;
  }
}

/** Les panneaux du terrain d'essai : ce qu'il faut faire, à chaque coin. */
export function panneaux(l: { x: number; y: number; dit: string[] }[], large = 13, haut = 7.5): THREE.Group {
  const g = new THREE.Group();
  for (const { x, y, dit } of l) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: textTex(dit, { w: 1024, h: 110 * dit.length, bg: 'rgba(16,17,22,0.88)', fg: '#ffd98a', border: '#ffb347' as never }) as unknown as THREE.Texture, transparent: true, fog: false }));
    s.scale.set(large, (large * 110 * dit.length) / 1024, 1);
    s.position.set(x, y, haut);
    g.add(s);
  }
  return g;
}
