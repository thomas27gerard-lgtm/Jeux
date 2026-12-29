// Le dessus d'une rampe : une seule surface lisse, exactement celle où roulent les voitures, avec sa tranche en acier.
// (En cubes, une longue rampe montait par marches de 12 cm : on aurait dit des plaques posées l'une sur l'autre.)
import * as THREE from 'three/webgpu';

/** Ce qu'il faut savoir d'une rampe pour la dessiner. */
export interface Forme3D {
  taille: { readonly long: number; readonly large: number };
  /** Deux voies à des hauteurs différentes : une joue entre les deux. */
  double: boolean;
  /** Un point du dessus, à (u, v) m de son milieu. */
  surface(u: number, v: number): number[];
}
/** L'épaisseur du tablier (m) ; il passe un rien au-dessus du sol à son pied. */
const [EPAIS, LEVE] = [0.3, 0.03];
/** Les blocs en long et en travers (engins.ts), et les tranches de chaque bloc : assez pour une courbe bien ronde. */
const [NL, NW, PAS] = [8, 4, 6];
const ACIER = new THREE.MeshStandardMaterial({ color: 0x8a9098, roughness: 0.5, metalness: 0.25, side: THREE.DoubleSide });

/** Des chevrons vers le haut entre deux bandes jaunes et noires. */
function peinture(long: number, large: number, couleur: number): THREE.CanvasTexture {
  const m = Math.min(64, 1024 / long);
  const c = document.createElement('canvas');
  [c.width, c.height] = [Math.round(long * m), Math.round(large * m)];
  const g = c.getContext('2d')!;
  g.scale(m, m);
  g.fillStyle = `#${couleur.toString(16).padStart(6, '0')}`;
  g.fillRect(0, 0, long, large);
  g.strokeStyle = '#f3efe4';
  g.lineWidth = 0.7;
  const n = Math.max(2, Math.round(long / 2.75));
  for (let k = 0; k < n; k++) {
    const x = ((k + 0.72) * long) / n;
    const recul = Math.min(1.5, large / 3);
    g.beginPath();
    g.moveTo(x - recul, 0);
    g.lineTo(x, large / 2);
    g.lineTo(x - recul, large);
    g.stroke();
  }
  const bande = 0.3;
  const p = Math.round(long / 1.5);
  for (const y of [0, large - bande])
    for (let k = 0; k < p; k++) {
      g.fillStyle = k % 2 ? '#17181a' : '#f0b41c';
      g.fillRect((k * long) / p, y, long / p + 0.01, bande);
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export class Tablier {
  readonly object = new THREE.Group();
  private readonly dessus: THREE.Mesh;
  private readonly tranche: THREE.Mesh;
  private readonly rampe: Forme3D;
  constructor(rampe: Forme3D, couleur: number) {
    this.rampe = rampe;
    const { long, large } = rampe.taille;
    this.dessus = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ map: peinture(long, large, couleur), roughness: 0.5, metalness: 0.1, side: THREE.DoubleSide }));
    this.tranche = new THREE.Mesh(new THREE.BufferGeometry(), ACIER);
    for (const m of [this.dessus, this.tranche]) m.castShadow = m.receiveShadow = true;
    this.object.add(this.dessus, this.tranche);
    this.former(0xffffffff);
  }
  /** Il ne reste que ces blocs. */
  former(blocs: number): void {
    const { taille: { long, large }, double } = this.rampe;
    const la = (i: number, j: number) => i >= 0 && i < NL && j >= 0 && j < NW && ((blocs >>> (i * NW + j)) & 1) === 1;
    const [haut, uv, bord]: number[][] = [[], [], []];
    const [a, b, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    /** Le dessus (`bas` 0) ou le dessous d'un point ; `j` : la voie, pour la rampe double. */
    const point = (s: number, w: number, j: number, bas: number) => {
      // (Juste au milieu de la double, chaque voie garde sa hauteur)
      const v = double && Math.abs(w) < 1e-6 ? (j < NW / 2 ? -1e-4 : 1e-4) : w * large;
      const u = (s - 0.5) * long;
      const p = new THREE.Vector3(...(this.rampe.surface(u, v) as [number, number, number]));
      p.z += LEVE;
      if (!bas) return p;
      const e = 0.02;
      const du = Math.min(long / 2 - e, u);
      a.set(...(this.rampe.surface(du + e, v) as [number, number, number])).sub(b.set(...(this.rampe.surface(du - e, v) as [number, number, number])));
      const [v0, v1] = v > 0 ? [v - e, v] : [v, v + e];
      b.set(...(this.rampe.surface(u, v1) as [number, number, number])).sub(n.set(...(this.rampe.surface(u, v0) as [number, number, number])));
      n.crossVectors(a, b).normalize();
      p.addScaledVector(n, -EPAIS);
      p.z = Math.max(0.005, p.z);
      return p;
    };
    const carre = (l: number[], ...q: THREE.Vector3[]) => {
      for (const k of [0, 1, 2, 0, 2, 3]) l.push(q[k].x, q[k].y, q[k].z);
    };
    for (let i = 0; i < NL; i++)
      for (let j = 0; j < NW; j++) {
        if (!la(i, j)) continue;
        const [w0, w1] = [j / NW - 0.5, (j + 1) / NW - 0.5];
        const joue = double && (j === NW / 2 - 1 || j === NW / 2);
        for (let k = 0; k < PAS; k++) {
          const [s0, s1] = [(i + k / PAS) / NL, (i + (k + 1) / PAS) / NL];
          const [p, q, r, t] = [point(s0, w0, j, 0), point(s1, w0, j, 0), point(s1, w1, j, 0), point(s0, w1, j, 0)];
          const [P, Q, R, T] = [point(s0, w0, j, 1), point(s1, w0, j, 1), point(s1, w1, j, 1), point(s0, w1, j, 1)];
          carre(haut, p, q, r, t);
          for (const [s, w] of [[s0, w0], [s1, w0], [s1, w1], [s0, w0], [s1, w1], [s0, w1]]) uv.push(s, 0.5 - w);
          carre(bord, P, T, R, Q);
          if (!la(i, j - 1) || (joue && j === NW / 2)) carre(bord, p, P, Q, q);
          if (!la(i, j + 1) || (joue && j < NW / 2)) carre(bord, t, r, R, T);
          if (k === 0 && !la(i - 1, j)) carre(bord, p, t, T, P);
          if (k === PAS - 1 && !la(i + 1, j)) carre(bord, q, Q, R, r);
        }
      }
    const forme = (m: THREE.Mesh, l: number[], coins?: number[]) => {
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(l, 3));
      if (coins) g.setAttribute('uv', new THREE.Float32BufferAttribute(coins, 2));
      g.computeVertexNormals();
      m.geometry.dispose();
      m.geometry = g;
      m.visible = l.length > 0;
    };
    forme(this.dessus, haut, uv);
    forme(this.tranche, bord);
  }
}
