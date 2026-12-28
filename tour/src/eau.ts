// La rivière qu'on voit : ses berges de terre, son eau qui coule, l'écume au bord, des pierres et des roseaux ; et les ronds
// que fait une voiture qui tombe dedans.
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraViewMatrix, float, length, max, mix, mx_noise_float, normalize, positionWorld, sin, smoothstep, time, uniform, vec3, vec4 } from 'three/tsl';
import { bords, EAU, RIVIERE } from './riviere.ts';

// biome-ignore lint/suspicious/noExplicitAny: les nœuds TSL se typent mal
type N = any;

export class Eau {
  readonly object = new THREE.Group();
  /** Les ronds dans l'eau : où (x, y), et depuis quand (s ; très grand : aucun). */
  private readonly ronds = [0, 1, 2].map(() => uniform(new THREE.Vector4(0, 0, 99, 0)));
  private suivant = 0;
  private readonly matiere = this.liquide();
  private readonly terre = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });

  private liquide(): THREE.Material {
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.09, metalness: 0 });
    const uv: N = attribute('cours', 'vec2');
    const p: N = (positionWorld as N).xy;
    // Le courant : deux couches de vaguelettes qui filent, l'une plus vite que l'autre
    const long: N = uv.x.sub(time.mul(2.6));
    const vague = (dx: number, dy: number): N => mx_noise_float(vec3(long.mul(0.55).add(dx), uv.y.mul(3.4).add(dy), time.mul(0.35))).add(mx_noise_float(vec3(long.mul(1.7).add(dx * 3), uv.y.mul(9).add(dy * 3), time.mul(0.8))).mul(0.45));
    const v0: N = vague(0, 0);
    let pente: N = vec3(v0.sub(vague(0.2, 0)), v0.sub(vague(0, 0.2)), 0).mul(0.55);
    const bord: N = smoothstep(float(0.62), float(1.02), abs(uv.y).add(v0.mul(0.07)));
    let ecume: N = smoothstep(float(0.86), float(0.99), abs(uv.y).add(v0.mul(0.1)));
    // Des filets d'écume au fil de l'eau
    ecume = max(ecume, smoothstep(float(0.5), float(0.74), mx_noise_float(vec3(long.mul(0.16), uv.y.mul(5.5), 4))).mul(0.4));
    for (const r of this.ronds as N[]) {
      const d: N = length(p.sub(r.xy));
      const force: N = smoothstep(float(3.2), float(0), r.z).mul(smoothstep(float(13), float(2), d));
      const onde: N = sin(d.mul(2.6).sub(r.z.mul(11))).mul(force).mul(smoothstep(r.z.mul(6).add(1.5), r.z.mul(6), d));
      pente = pente.add(vec3(p.sub(r.xy).div(d.max(0.3)).mul(onde.mul(0.5)), 0));
      ecume = max(ecume, onde.max(0).mul(0.8).add(smoothstep(float(4.5), float(0), d).mul(smoothstep(float(1.6), float(0), r.z))));
    }
    const fond: N = mix(vec3(0.012, 0.075, 0.098), vec3(0.055, 0.17, 0.145), bord);
    m.colorNode = mix(fond, vec3(0.78, 0.86, 0.88), ecume.clamp(0, 1).mul(0.85)) as N;
    m.roughnessNode = mix(float(0.07), float(0.6), ecume.clamp(0, 1)) as N;
    m.normalNode = normalize((cameraViewMatrix as N).mul(vec4(normalize(vec3(pente.xy.negate(), 1)), 0)).xyz) as N;
    return m;
  }
  /** Un nouveau niveau : la rivière du plan, ou rien. */
  placer(): void {
    for (const o of [...this.object.children]) {
      this.object.remove(o);
      (o as THREE.Mesh).geometry?.dispose();
    }
    for (const r of this.ronds) r.value.set(0, 0, 99, 0);
    this.object.visible = RIVIERE.actif;
    if (!RIVIERE.actif) return;
    const { demi, points } = RIVIERE;
    const bande = (lignes: number[][][], couleurs?: number[]) => {
      // `lignes` : [x, y, z] à chaque point, d'un bord à l'autre
      const [pos, col, ind]: number[][] = [[], [], []];
      const c = new THREE.Color();
      lignes.forEach((l, j) => l.forEach((p) => (pos.push(...p), couleurs && col.push(...c.setHex(couleurs[j]).toArray()))));
      const n = points.length;
      for (let j = 0; j + 1 < lignes.length; j++) for (let k = 0; k + 1 < n; k++) {
        const [a, b] = [j * n + k, (j + 1) * n + k];
        ind.push(a, b, a + 1, a + 1, b, b + 1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      if (couleurs) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(ind);
      return g;
    };
    const pli = (k: number, a: number) => 0.35 * Math.sin(k * 1.7 + a) + 0.25 * Math.sin(k * 0.61 + a * 2);
    const bord = (cote: 0 | 1, r: number, z: number, flou = 0) => bords(r).map((b, k) => {
      const e = flou * pli(k, cote * 3);
      const [x, y] = b[cote];
      const [mx, my] = points[k];
      return [x + ((x - mx) / r) * e, y + ((y - my) / r) * e, z];
    });
    const [HERBE, HAUT, BAS] = [0x4d4425, 0x5f4429, 0x2b1f14];
    for (const cote of [0, 1] as const) {
      // (Le haut dépasse un peu sous le sol : aucun jour au bord)
      const g = bande([bord(cote, demi + 0.4, -0.02), bord(cote, demi, -0.02), bord(cote, demi - 0.55, -0.4, 1), bord(cote, demi - 2.6, -1.7)], [HERBE, HERBE, HAUT, BAS]);
      g.computeVertexNormals();
      // (Ses triangles regardent le ciel des deux côtés de l'eau : une face vue de dos serait noire)
      const n = g.attributes.normal as THREE.BufferAttribute;
      let haut = 0;
      for (let k = 0; k < n.count; k++) haut += n.getZ(k);
      if (haut < 0) {
        g.setIndex(Array.from(g.index!.array).reverse());
        g.computeVertexNormals();
      }
      const o = new THREE.Mesh(g, this.terre);
      o.receiveShadow = true;
      this.object.add(o);
    }
    // L'eau : cinq bandes en travers, et le chemin parcouru pour la faire couler
    const travers = [-1, -0.7, 0, 0.7, 1];
    const [b, cours]: [ReturnType<typeof bords>, number[]] = [bords(demi - 0.3), []];
    let s = 0;
    const longs = points.map(([x, y], k) => (s += k ? Math.hypot(x - points[k - 1][0], y - points[k - 1][1]) : 0));
    const g = bande(travers.map((v) => b.map(([p, q]) => [0, 1].map((a) => ((1 + v) * p[a] + (1 - v) * q[a]) / 2).concat(EAU))));
    for (const v of travers) for (const l of longs) cours.push(l, v);
    g.setAttribute('cours', new THREE.Float32BufferAttribute(cours, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: travers.length * points.length * 3 }, (_, k) => (k % 3 === 2 ? 1 : 0)), 3));
    // (Les deux faces : on ne sait pas de quel côté tournent ses triangles)
    this.matiere.side = THREE.DoubleSide;
    const eau = new THREE.Mesh(g, this.matiere);
    eau.receiveShadow = true;
    eau.frustumCulled = false;
    this.object.add(eau);
    this.garnir(longs[longs.length - 1]);
  }
  /** Des pierres au ras de l'eau et des touffes de roseaux sur les berges. */
  private garnir(long: number): void {
    let g = 77;
    const hasard = () => (g = (g * 16807) % 2147483647) / 2147483647;
    const [m, q, z] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(0, 0, 1)];
    const { demi, points } = RIVIERE;
    const semer = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, ou: () => [number, number], taille: () => [number, number, number], teinte: () => THREE.Color) => {
      const i = new THREE.InstancedMesh(geo, mat, n);
      for (let k = 0; k < n; k++) {
        const [r, h] = ou();
        const j = 1 + Math.floor(hasard() * (points.length - 2));
        const t = hasard();
        const [a, b] = [points[j - 1], points[j]];
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const s = hasard() < 0.5 ? r : -r;
        const [x, y] = [a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / d) * s, a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / d) * s];
        i.setMatrixAt(k, m.compose(new THREE.Vector3(x, y, h), q.setFromAxisAngle(z, hasard() * 6.3), new THREE.Vector3(...taille())));
        i.setColorAt(k, teinte());
      }
      i.castShadow = i.receiveShadow = true;
      i.frustumCulled = false;
      this.object.add(i);
    };
    const c = new THREE.Color();
    semer(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true }), Math.round(long * 0.5), () => {
      const u = hasard();
      return [demi - 0.2 - 1.5 * u, -0.25 - 0.45 * u];
    }, () => [0.6 + hasard() * 1.5, 0.5 + hasard() * 1.1, 0.5 + hasard() * 0.7], () => c.setHSL(0.09, 0.06, 0.3 + 0.25 * hasard()));
    const roseau = new THREE.ConeGeometry(0.035, 1.5, 4).rotateX(Math.PI / 2).translate(0, 0, 0.7);
    semer(roseau, new THREE.MeshStandardMaterial({ roughness: 0.9 }), Math.round(long * 2.2), () => [demi - 0.5 - 0.8 * hasard(), -0.55], () => [1, 1, 0.6 + 0.8 * hasard()], () => c.setHSL(0.2 + 0.05 * hasard(), 0.45, 0.22 + 0.12 * hasard()));
  }
  /** Quelque chose vient d'y tomber. */
  plouf(x: number, y: number): void {
    this.ronds[this.suivant].value.set(x, y, 0, 0);
    this.suivant = (this.suivant + 1) % this.ronds.length;
  }
  image(dt: number): void {
    for (const r of this.ronds) if (r.value.z < 90) r.value.z += dt;
  }
}
