// Dehors, autour du château : le ciel et ses nuages, l'herbe et les chemins de terre, des collines, une forêt au bord
// du terrain, et le camp des assiégeants d'où partent les engins.
import { CHATEAU } from './jeu.ts';
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { float, fwidth, length, max, mix, mx_fractal_noise_float, mx_noise_float, normalize, positionLocal, positionWorld, smoothstep, time, uniform, vec3 } from 'three/tsl';
import { PLAINE } from './carte.ts';
import { dansLaRiviere } from './riviere.ts';
import { faucheEn, terreAuSol, useEn } from './nature.ts';
import { regrouper } from './regrouper.ts';

type N = ReturnType<typeof float>;
/** L'herbe, les chemins vers le château, un grand rond de terre autour. */
export function solDePlaine(): [unknown, unknown] {
  const p = positionWorld.xy;
  const aa = max(length(fwidth(p)), float(0.004));
  const gros = mx_noise_float(vec3(p.mul(0.021), 1)).mul(0.5).add(0.5);
  const moyen = mx_noise_float(vec3(p.mul(0.16), 5)).mul(0.5).add(0.5);
  const fin = mx_noise_float(vec3(p.mul(2.6), 3)).mul(smoothstep(float(0.6), float(0.05), aa));
  let c = mix(vec3(0.075, 0.15, 0.032), vec3(0.17, 0.24, 0.055), gros);
  c = mix(c, vec3(0.05, 0.115, 0.026), moyen.mul(0.5)).mul(fin.mul(0.35).add(1));
  // L'herbe fauchée laisse une bande plus claire
  c = mix(c, vec3(0.27, 0.29, 0.1).mul(fin.mul(0.4).add(1)), (faucheEn(p) as N).mul(0.55));
  const terre = mix(vec3(0.24, 0.165, 0.095), vec3(0.34, 0.25, 0.15), moyen).mul(fin.mul(0.22).add(1));
  const cailloux = smoothstep(float(0.42), float(0.6), mx_noise_float(vec3(p.mul(5.5), 11))).mul(smoothstep(float(0.35), float(0.05), aa));
  const flou = moyen.sub(0.5).mul(3.4).add(fin.mul(0.7));
  // La terre battue autour des murs et du trou, sous le camp, et sur les chemins
  const chemin = terreAuSol(p, flou) as N;
  c = mix(c, mix(terre, vec3(0.46, 0.4, 0.32), cailloux.mul(0.55)), chemin);
  // À force de passages : la terre à nu, puis la boue, sombre et mouillée
  const use = (useEn(p) as N).add(moyen.sub(0.5).mul(0.16)).add(fin.mul(0.1));
  const vrai = smoothstep(float(0.02), float(0.12), useEn(p) as N);
  c = mix(c, terre.mul(0.8), smoothstep(float(0.2), float(0.38), use).mul(vrai));
  const boue = smoothstep(float(0.48), float(0.78), use).mul(vrai) as unknown as N;
  const flaque = smoothstep(float(0.52), float(0.68), mx_noise_float(vec3(p.mul(0.9), 21)).mul(0.5).add(0.5)).mul(boue);
  c = mix(c, mix(vec3(0.085, 0.052, 0.028), vec3(0.13, 0.085, 0.048), moyen).mul(fin.mul(0.5).add(1)), boue);
  c = mix(c, vec3(0.045, 0.036, 0.03), flaque.mul(0.8));
  return [c, mix(mix(float(0.92), float(0.42), boue), float(0.08), flaque)];
}

export class Campagne {
  readonly object = new THREE.Group();
  readonly soleil = uniform(new THREE.Vector3(0.5, -0.4, 0.75).normalize());
  readonly horizon = uniform(new THREE.Color(0.62, 0.76, 0.92));
  readonly zenith = uniform(new THREE.Color(0.13, 0.3, 0.66));
  readonly lueur = uniform(new THREE.Color(1, 0.94, 0.8));

  private dome!: THREE.Mesh;
  /** La forêt du bord et le camp : ils changent avec le niveau. */
  private bord = new THREE.Group();

  constructor() {
    this.ciel();
    this.collines();
    this.replanter();
    regrouper(this.object);
    this.object.visible = false;
  }
  replanter(): void {
    this.bord.removeFromParent();
    this.bord.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.bord = new THREE.Group();
    this.foret();
    if (CHATEAU) this.rochers();
    this.camp();
    regrouper(this.bord);
    this.object.add(this.bord);
  }
  private ciel(): void {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false });
    const d = normalize(positionLocal);
    const s = d.dot(this.soleil as never).max(0);
    let c = mix(vec3(this.horizon as never), vec3(this.zenith as never), smoothstep(float(0), float(0.62), d.z));
    const u = d.xy.div(d.z.max(0.06)).mul(1.5).add(vec3(time.mul(0.004), time.mul(0.002), 0).xy);
    const n = mx_fractal_noise_float(vec3(u, 2), 5).mul(0.5).add(0.5);
    const nuage = smoothstep(float(0.5), float(0.78), n).mul(smoothstep(float(0.05), float(0.28), d.z));
    c = mix(c, mix(vec3(0.72, 0.77, 0.85), vec3(1.15, 1.12, 1.06), smoothstep(float(0.85), float(0.55), n)).mul(vec3(this.lueur as never)), nuage.mul(0.85));
    m.colorNode = c.add(vec3(this.lueur as never).mul(s.pow(9).mul(0.22).add(s.pow(900).mul(9)))) as unknown as THREE.Node<'color'>;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1350, 48, 24), m);
    dome.renderOrder = -10;
    dome.frustumCulled = false;
    // Il suit la caméra : on n'en atteint jamais le bord
    this.dome = dome;
    this.object.add(dome);
  }
  suivre(oeil: THREE.Vector3): void {
    this.dome.position.set(oeil.x, oeil.y, 0);
  }
  private collines(): void {
    const g = new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2);
    const i = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), 46);
    const [m, c] = [new THREE.Matrix4(), new THREE.Color()];
    for (let k = 0; k < 46; k++) {
      const a = (k / 46) * Math.PI * 2 + Math.sin(k * 7.3) * 0.05;
      const loin = k % 2;
      const r = loin ? 900 + 90 * Math.sin(k * 3.1) : 600 + 60 * Math.sin(k * 5.7);
      const [l, h] = [130 + 50 * Math.sin(k * 2.3), loin ? 120 + 60 * Math.sin(k * 1.9) : 42 + 18 * Math.sin(k * 4.1)];
      i.setMatrixAt(k, m.compose(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, -4), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a), new THREE.Vector3(l * 0.8, l * 1.3, h)));
      i.setColorAt(k, c.setHex(loin ? 0x6d86a0 : 0x4f7a3a).offsetHSL(0, 0, Math.sin(k * 9.1) * 0.03));
    }
    i.frustumCulled = false;
    this.object.add(i);
  }
  /** Le bord du terrain se voit : une couronne de gros rochers, juste là où on s'arrête, et des montagnes derrière la forêt. */
  private rochers(): void {
    let g = 31;
    const h = () => ((g = (g * 16807) % 2147483647) / 2147483647);
    const bosse = (graine: number, d: number, neige = 0) => {
      const f = new THREE.IcosahedronGeometry(1, d);
      const q = f.attributes.position;
      const c = new Float32Array(q.count * 3);
      for (let k = 0; k < q.count; k++) {
        const [x, y, z] = [q.getX(k), q.getY(k), q.getZ(k)];
        const e = 1 + 0.22 * Math.sin(x * 3.1 + graine) * Math.cos(y * 2.7 - graine) + 0.14 * Math.sin(z * 5 + x * 4 + graine * 2);
        q.setXYZ(k, x * e, y * e, z * e);
        const v = neige && z * e > neige ? 1.9 : 0.82 + 0.26 * Math.sin(x * 9 + y * 7 + graine);
        c.set([v, v, v], 3 * k);
      }
      f.setAttribute('color', new THREE.BufferAttribute(c, 3));
      f.computeVertexNormals();
      return f;
    };
    const [m, c, e, haut] = [new THREE.Matrix4(), new THREE.Color(), new THREE.Euler(), new THREE.Vector3(0, 0, 1)];
    const matiere = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
    const R = PLAINE.limite;
    for (let sorte = 0; sorte < 3; sorte++) {
      const n = Math.ceil((2 * Math.PI * R) / 13);
      const i = new THREE.InstancedMesh(bosse(sorte * 2.1 + 1, 1), matiere, n);
      for (let k = 0; k < n; k++) {
        const a = ((k + sorte / 3 + (h() - 0.5) * 0.25) / n) * Math.PI * 2;
        const s = 2.8 + 3.2 * h() ** 1.5;
        const r = R + 2.2 + s * 0.8 + 2 * h();
        const [x, y] = [Math.cos(a) * r, Math.sin(a) * r];
        const la = dansLaRiviere(x, y, s) ? 0.001 : s;
        i.setMatrixAt(k, m.compose(new THREE.Vector3(x, y, s * 0.15), new THREE.Quaternion().setFromEuler(e.set(h() * 0.6, h() * 0.6, h() * 6)), new THREE.Vector3(la * 1.15, la, la * (0.9 + 0.7 * h()))));
        i.setColorAt(k, c.setHex(h() < 0.5 ? 0x8b877d : 0x77756f).offsetHSL(0, 0, (h() - 0.5) * 0.06));
      }
      i.frustumCulled = false;
      i.castShadow = i.receiveShadow = true;
      this.bord.add(i);
    }
    const monts = new THREE.InstancedMesh(bosse(4.4, 3, 0.62), matiere, 34);
    for (let k = 0; k < 34; k++) {
      const a = ((k + h() * 0.5) / 34) * Math.PI * 2;
      const [r, l] = [R + 250 + 110 * h(), 62 + 46 * h()];
      const s = dansLaRiviere(Math.cos(a) * r, Math.sin(a) * r, l) ? 0.001 : l;
      monts.setMatrixAt(k, m.compose(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, -8), new THREE.Quaternion().setFromAxisAngle(haut, h() * 6), new THREE.Vector3(s, s, s * (0.95 + 0.6 * h()))));
      monts.setColorAt(k, c.setHex(0x7d8189).offsetHSL(0, 0, (h() - 0.5) * 0.06));
    }
    monts.frustumCulled = false;
    this.bord.add(monts);
  }
  private foret(): void {
    const peint = (g: THREE.BufferGeometry, hex: number) => {
      const c = new THREE.Color(hex);
      const l = new Float32Array(g.attributes.position.count * 3);
      for (let k = 0; k < l.length; k += 3) l.set([c.r, c.g, c.b], k);
      return g.setAttribute('color', new THREE.BufferAttribute(l, 3));
    };
    const cone = (r: number, h: number, z: number, hex: number) => peint(new THREE.ConeGeometry(r, h, 8).rotateX(Math.PI / 2).translate(0, 0, z), hex);
    const sapin = mergeGeometries([peint(new THREE.CylinderGeometry(0.35, 0.5, 3, 6).rotateX(Math.PI / 2).translate(0, 0, 1.5), 0x5a3d24), cone(3.4, 5, 4.6, 0x2c5a2a), cone(2.7, 4.4, 7.3, 0x346a30), cone(1.8, 3.8, 9.8, 0x3f7a38)])!;
    const n = 900;
    const i = new THREE.InstancedMesh(sapin, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), n);
    const m = new THREE.Matrix4();
    let g = 7;
    const hasard = () => ((g = (g * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < n; k++) {
      const a = hasard() * Math.PI * 2;
      const r = PLAINE.limite + (CHATEAU ? 15 : 9) + 190 * hasard() ** 1.6;
      // (Un arbre au milieu de l'eau : on le range sous terre)
      const s = dansLaRiviere(Math.cos(a) * r, Math.sin(a) * r, 4) ? 0.001 : 0.8 + hasard() * 0.9;
      i.setMatrixAt(k, m.compose(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, -0.2), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), hasard() * 6), new THREE.Vector3(s, s, s * (0.9 + hasard() * 0.4))));
      i.setColorAt(k, new THREE.Color().setScalar(0.8 + hasard() * 0.4));
    }
    i.frustumCulled = false;
    i.castShadow = i.receiveShadow = true;
    this.bord.add(i);
  }
  /** Des tentes rayées et des drapeaux derrière le départ. */
  private camp(): void {
    const toile = (hex: number) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.85, side: THREE.DoubleSide });
    const [rouge, creme, bois] = [toile(0xb3261e), toile(0xefe6d0), toile(0x6b4526)];
    const met = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      parent.add(o);
      return o;
    };
    PLAINE.tentes.forEach(([x, y], k) => {
      const t = new THREE.Group();
      t.position.set(x, y, 0);
      met(new THREE.CylinderGeometry(4, 4.3, 3, 16, 1, true).rotateX(Math.PI / 2), k % 2 ? creme : rouge, 0, 0, 1.5, t);
      met(new THREE.ConeGeometry(5, 3.6, 16, 1, true).rotateX(Math.PI / 2), k % 2 ? rouge : creme, 0, 0, 4.8, t);
      met(new THREE.CylinderGeometry(0.08, 0.08, 3, 6).rotateX(Math.PI / 2), bois, 0, 0, 7.6, t);
      met(new THREE.PlaneGeometry(1.8, 0.9).rotateX(Math.PI / 2), rouge, 0.95, 0, 8.6, t);
      this.bord.add(t);
    });
  }
}
