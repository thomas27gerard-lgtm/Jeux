// Les pouvoirs qu'on voit autour de la voiture. La bulle du bouclier ; la zone de gel, une vague de glace qui part de la
// voiture et s'étale jusqu'au bord en figeant chaque ennemi au passage ; le sillage du giga boost. Chaque amélioration se
// voit : `niveau` (combien de cases achetées) ajoute des anneaux, des plaques, des cristaux et change la couleur.
// Les règles sont dans conduite.ts (SPECIAL), forces.ts, parc.ts et siege.ts.
import * as THREE from 'three/webgpu';
import { abs, cameraPosition, float, fract, length, max, mix, normalWorld, positionLocal, positionWorld, sin, smoothstep, uniform, vec3 } from 'three/tsl';
import { ETALE, NAIT, quandGele, vagueDeGel } from './forces.ts';

/** Un cube de tour gelé : bleu glacier, avec sa couleur d'avant qu'on devine encore (les dégâts restent lisibles). */
export function givrer(hex: number): number {
  const glace = [84, 178, 255];
  return [16, 8, 0].reduce((n, d, k) => n | (Math.round(((hex >> d) & 255) * 0.32 + glace[k] * 0.68) << d), 0);
}

const [ZONES, PICS, BLOCS, ONDES, PLAQUES, ECLATS] = [6, 170, 160, 90, 8, 64];
/** Les couleurs de chaque pouvoir, de la base à la dernière amélioration (au-delà de 1 : elles brillent). */
const TEINTES = {
  bouclier: [[0.2, 1.5, 1.15], [0.15, 1.3, 1.9], [0.35, 0.8, 2.6], [1.2, 0.6, 2.8], [2, 1.1, 1.4], [2.6, 1.7, 0.45]],
  giga: [[1.6, 0.6, 3.2], [2.4, 0.4, 2.6], [3.2, 0.6, 1.2], [3.4, 1.3, 0.3], [3.4, 2.7, 1.1]],
  gel: [[0.45, 1, 1.7], [0.4, 1.15, 2.1], [0.55, 1.35, 2.5], [1.2, 1.7, 2.9]],
} as const;
export const teinteDe = (quoi: keyof typeof TEINTES, n: number): readonly [number, number, number] => TEINTES[quoi][Math.min(TEINTES[quoi].length - 1, n)] as readonly [number, number, number];

interface Bulle {
  m: THREE.Mesh;
  force: { value: number };
  choc: { value: number };
  teinte: { value: THREE.Color };
  niveau: { value: number };
  taille: number;
  avait: number;
}
interface Zone {
  x: number;
  y: number;
  t: number;
  r: number;
  duree: number;
  niveau: number;
  fini: boolean;
  sol: THREE.Mesh;
  mur: THREE.Mesh;
  front: { value: number };
  reste: { value: number };
  teinte: { value: THREE.Color };
  pics: number[][];
  /** La boule de glace : sur quelle voiture elle naît, son enveloppe, son cœur, et les éclats qu'elle jette dans tous les sens. */
  i: number;
  boule: THREE.Mesh;
  coeur: THREE.Mesh;
  force: { value: number };
  plein: { value: number };
  eclate: boolean;
  eclats: number[][];
}
/** Un anneau de lumière qui grandit et s'éteint : d'où, vers où il regarde, de quelle taille à quelle taille (m). */
interface Onde {
  p: THREE.Vector3;
  q: THREE.Quaternion;
  de: number;
  a: number;
  t: number;
  vie: number;
  c: readonly number[];
}
const PLAT = new THREE.Quaternion();
export class Pouvoirs {
  readonly object = new THREE.Group();
  private readonly bulles: Bulle[];
  private readonly temps = uniform(0);
  private readonly zones: Zone[];
  private readonly iPics: THREE.InstancedMesh;
  private readonly iBlocs: THREE.InstancedMesh;
  private readonly iEclats: THREE.InstancedMesh;
  private readonly iOndes: THREE.InstancedMesh;
  private readonly iPlaques: THREE.InstancedMesh;
  private ondes: Onde[] = [];
  /** Depuis combien de temps chaque voiture n'a pas laissé d'anneau derrière son giga boost. */
  private readonly sillages: number[];
  /** Chaque zone qui se brise : où, jusqu'où, quel niveau. */
  briser: (x: number, y: number, r: number, niveau: number) => void = () => {};

  constructor(voitures: number) {
    this.sillages = Array<number>(voitures).fill(0);
    this.bulles = Array.from({ length: voitures }, () => {
      const [force, choc, niveau] = [uniform(0), uniform(0), uniform(0)];
      const teinte = uniform(new THREE.Color(0.2, 1.5, 1.15));
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
      const bord = float(1).sub(abs(cameraPosition.sub(positionWorld).normalize().dot(normalWorld))).pow(2.2);
      const bande = smoothstep(float(0.86), float(1), fract(positionLocal.z.mul(1.4).sub(this.temps.mul(0.9))));
      // (Une maille qui apparaît avec les améliorations, et tourne doucement)
      const [px, py, pz] = [positionLocal.x, positionLocal.y, positionLocal.z];
      const maille = smoothstep(float(0.82), float(1), max(max(abs(sin(px.mul(7).add(pz.mul(4)).add(this.temps.mul(0.7)))), abs(sin(py.mul(7).sub(pz.mul(4)).add(this.temps.mul(0.5))))), abs(sin(pz.mul(8))))).mul(niveau.mul(0.25).clamp(0, 1));
      m.colorNode = (teinte as unknown as THREE.Node<'vec3'>).add(vec3(1.4, 1.2, 0.9).mul(choc)).mul(maille.mul(0.9).add(1)) as unknown as THREE.Node<'color'>;
      m.opacityNode = float(0.07).add(bord.mul(0.6)).add(bande.mul(0.14)).add(maille.mul(0.22)).add(choc.mul(0.35)).mul(force).clamp(0, 0.9);
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), m);
      mesh.frustumCulled = false;
      mesh.scale.setScalar(0.001);
      this.object.add(mesh);
      return { m: mesh, force, choc, teinte: teinte as unknown as { value: THREE.Color }, niveau, taille: 0, avait: 0 };
    });
    this.zones = Array.from({ length: ZONES }, () => {
      const [front, reste] = [uniform(0), uniform(0)];
      const teinte = uniform(new THREE.Color(0.45, 1, 1.7));
      // Le sol gelé : des veines de glace en étoile, et un liseré blanc là où passe la vague
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
      const d = length(positionLocal.xy);
      const ici = smoothstep(float(0), float(0.03), front.sub(d));
      const vague = smoothstep(float(0.2), float(0), abs(front.sub(d))).mul(ici);
      const [x, y] = [positionWorld.x, positionWorld.y];
      const veine = smoothstep(float(0.16), float(0), abs(sin(x.mul(0.9).add(sin(y.mul(0.8)).mul(1.4))).add(sin(y.mul(1.1).add(sin(x.mul(0.7)).mul(1.7))))));
      m.colorNode = mix(teinte as unknown as THREE.Node<'vec3'>, vec3(2.2, 2.8, 3.2), max(veine.mul(0.7), vague)) as unknown as THREE.Node<'color'>;
      m.opacityNode = float(0.3).add(veine.mul(0.4)).add(vague.mul(0.55)).mul(ici).mul(reste).clamp(0, 0.95);
      const sol = new THREE.Mesh(new THREE.CircleGeometry(1, 72), m);
      sol.renderOrder = 2;
      // Le rideau de brume glacée, debout sur la vague
      const n = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, blending: THREE.AdditiveBlending });
      n.colorNode = teinte as unknown as THREE.Node<'color'>;
      const haut = positionLocal.z;
      n.opacityNode = float(1).sub(haut).pow(1.6).mul(sin(positionWorld.x.mul(2.3).add(positionWorld.y.mul(1.9))).mul(0.25).add(0.6)).mul(reste);
      const mur = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 64, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), n);
      mur.renderOrder = 3;
      // La boule : une coque de givre qui brille au bord, et un cœur blanc
      const [force, plein] = [uniform(0), uniform(0)];
      const b = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
      const arete = float(1).sub(abs(cameraPosition.sub(positionWorld).normalize().dot(normalWorld))).pow(1.7);
      const [bx, by, bz] = [positionLocal.x, positionLocal.y, positionLocal.z];
      const givre = smoothstep(float(0.72), float(1), max(abs(sin(bx.mul(9).add(sin(by.mul(6)).mul(1.5)))), max(abs(sin(by.mul(9).add(sin(bz.mul(6)).mul(1.5)))), abs(sin(bz.mul(9).add(sin(bx.mul(6)).mul(1.5)))))));
      b.colorNode = mix(teinte as unknown as THREE.Node<'vec3'>, vec3(1.1, 1.9, 3), max(givre.mul(0.6), arete.mul(0.8))) as unknown as THREE.Node<'color'>;
      b.opacityNode = arete.mul(0.85).add(givre.mul(0.4)).add(0.14).add(plein.mul(0.35)).mul(force).clamp(0, 0.96);
      const boule = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 5), b);
      const c = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
      c.colorNode = vec3(1.1, 2, 3.2) as unknown as THREE.Node<'color'>;
      c.opacityNode = float(1).sub(arete).pow(3).mul(force).mul(0.4);
      const coeur = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), c);
      boule.renderOrder = coeur.renderOrder = 4;
      for (const o of [sol, mur, boule, coeur]) {
        o.frustumCulled = false;
        o.scale.setScalar(0.001);
        this.object.add(o);
      }
      return { x: 0, y: 0, t: -99, r: 10, duree: 3, niveau: 0, fini: true, sol, mur, front, reste, teinte: teinte as unknown as { value: THREE.Color }, pics: [], i: -1, boule, coeur, force, plein, eclate: true, eclats: [] };
    });
    const lot = (g: THREE.BufferGeometry, n: number, m: THREE.Material) => {
      const i = new THREE.InstancedMesh(g, m, n);
      i.frustumCulled = false;
      i.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0));
      i.count = 1;
      this.object.add(i);
      return i;
    };
    const glace = (opacity: number) => new THREE.MeshStandardMaterial({ color: 0xa8e4ff, emissive: 0x2a86c0, emissiveIntensity: 0.6, roughness: 0.12, transparent: true, opacity, flatShading: true });
    this.iPics = lot(new THREE.ConeGeometry(0.32, 1, 5).rotateX(Math.PI / 2).translate(0, 0, 0.5), ZONES * PICS, glace(0.85));
    this.iEclats = lot(new THREE.ConeGeometry(0.16, 1, 4).rotateX(Math.PI / 2), ZONES * ECLATS, glace(0.9));
    this.iBlocs = lot(new THREE.IcosahedronGeometry(1, 0), BLOCS, glace(0.5));
    const lumiere = () => new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.iOndes = lot(new THREE.RingGeometry(0.86, 1, 48), ONDES, lumiere());
    this.iPlaques = lot(new THREE.CylinderGeometry(0.62, 0.62, 0.07, 6), voitures * PLAQUES, lumiere());
    for (const i of [this.iOndes, this.iPlaques]) i.setColorAt(0, new THREE.Color(0, 0, 0));
  }
  vider(): void {
    for (const z of this.zones) [z.t, z.fini] = [-99, true];
    for (const b of this.bulles) b.taille = b.avait = 0;
    this.ondes = [];
  }
  /** La bulle de la voiture `i` arrête un coup. */
  parer(i: number): void {
    if (this.bulles[i]) this.bulles[i].choc.value = 1;
  }
  /** Un anneau de lumière. `axe` : il est de face pour qui regarde le long de cette direction ; sans, il est à plat. */
  onde(p: THREE.Vector3, de: number, a: number, vie: number, c: readonly number[], axe?: THREE.Vector3): void {
    if (this.ondes.length >= ONDES) this.ondes.shift();
    this.ondes.push({ p: p.clone(), q: axe ? new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), axe) : PLAT, de, a, t: 0, vie, c });
  }
  /** Le giga boost démarre : une détonation d'anneaux, de plus en plus nombreux. */
  detoner(p: THREE.Vector3, axe: THREE.Vector3, niveau: number): void {
    const c = teinteDe('giga', niveau);
    for (let k = 0; k <= niveau + 1; k++) this.onde(p.clone().addScaledVector(axe, -1.2 * k), 0.6, 3.5 + 1.3 * niveau - 0.5 * k, 0.45 + 0.09 * k, c, axe);
    this.onde(new THREE.Vector3(p.x, p.y, 0.15 + p.z), 1, 7 + 2.5 * niveau, 0.55, c);
  }
  /** Elle file en giga boost : des anneaux restent derrière elle ; plus il est amélioré, plus ils sont serrés et larges. */
  sillage(i: number, dt: number, p: THREE.Vector3, axe: THREE.Vector3, niveau: number): void {
    if ((this.sillages[i] -= dt) > 0) return;
    this.sillages[i] = 0.13 - 0.02 * niveau;
    const c = teinteDe('giga', niveau);
    this.onde(p.clone().addScaledVector(axe, -2).add(new THREE.Vector3(0, 0, 0.5)), 0.9, 2.2 + 0.7 * niveau, 0.35 + 0.08 * niveau, c, axe);
    if (niveau >= 3) this.onde(new THREE.Vector3(p.x, p.y, p.z + 0.12), 1, 4 + niveau, 0.4, [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5]);
  }
  /** La voiture `i` lâche son gel : la boule grossit sur elle, puis explose en (x, y). */
  geler(i: number, x: number, y: number, t: number, rayon: number, duree: number, niveau: number): void {
    const z = this.zones.reduce((a, b) => (b.t < a.t ? b : a));
    // Des pointes en rayons depuis la voiture, une couronne au bord, et de gros cristaux avec les améliorations
    const n = Math.min(PICS, 74 + 32 * niveau);
    const rayons = 9 + 2 * niveau;
    const pics = Array.from({ length: n }, (_, k) => {
      const couronne = k < 0.4 * n;
      const a = couronne ? (k / (0.4 * n)) * 2 * Math.PI : ((k % rayons) / rayons) * 2 * Math.PI + (Math.random() - 0.5) * 0.22;
      const r = rayon * (couronne ? 0.93 + 0.08 * Math.random() : 0.2 + 0.72 * Math.random());
      const gros = !couronne && Math.random() < 0.09 * niveau;
      return [x + Math.cos(a) * r, y + Math.sin(a) * r, (couronne ? 1.1 : 0.5 + (0.9 * r) / rayon) * (0.7 + 0.6 * Math.random()) * (1 + 0.16 * niveau) * (gros ? 2 : 1), a, r / rayon, gros ? 2.2 : 1];
    });
    const c = teinteDe('gel', niveau);
    // Des éclats jetés dans tous les sens, vers le haut surtout : direction, élan, taille
    const eclats = Array.from({ length: Math.min(ECLATS, 34 + 10 * niveau) }, (_, k) => {
      const a = k * 2.39996;
      const h = 0.05 + 0.9 * ((k * 0.618) % 1);
      const plat = Math.sqrt(1 - h * h);
      return [Math.cos(a) * plat, Math.sin(a) * plat, h, rayon * (0.55 + 0.6 * Math.random()), 0.7 + 1.1 * Math.random()];
    });
    Object.assign(z, { i, x, y, t, r: rayon, duree, niveau, pics, eclats, fini: false, eclate: false });
    z.teinte.value.setRGB(c[0], c[1], c[2]);
  }
  /** `voitures` : où est chacune, ce qu'il reste à sa bulle (s), et si on est assis dedans ; `geles` : les ennemis pris ; `niveau` : celui du bouclier. */
  image(t: number, dt: number, voitures: { p: THREE.Vector3; bulle: number; dedans: boolean }[], geles: { x: number; y: number; z: number; gros: number }[], niveau: number): void {
    this.temps.value = t;
    const [m, q, p, s, c] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Color()];
    const c2 = new THREE.Vector3();
    const teinte = teinteDe('bouclier', niveau);
    let plaques = 0;
    voitures.forEach(({ p: ou, bulle, dedans }, i) => {
      const b = this.bulles[i];
      if (bulle > 0 && b.avait <= 0) {
        // Il s'allume : une onde au sol, une de plus par amélioration
        for (let k = 0; k <= niveau; k++) this.onde(p.set(ou.x, ou.y, ou.z + 0.2 + 0.35 * k), 1, 4.5 + 1.1 * niveau - 0.6 * k, 0.4 + 0.08 * k, teinte);
        b.choc.value = 1;
      }
      b.avait = bulle;
      b.taille += ((bulle > 0 ? 1 : 0) - b.taille) * (1 - Math.exp(-dt * 11));
      b.choc.value *= Math.exp(-dt * 6);
      b.niveau.value = niveau;
      b.teinte.value.setRGB(teinte[0], teinte[1], teinte[2]);
      // (Elle clignote quand elle va lâcher)
      const fin = bulle > 0 && bulle < 1.5 ? 0.55 + 0.45 * Math.sin(t * 22) : 1;
      b.force.value = b.taille * fin * (dedans ? 0.3 : 1);
      b.m.position.set(ou.x, ou.y, ou.z + 0.4);
      const r = b.taille < 0.02 ? 0.001 : b.taille * (1 + 0.05 * b.choc.value);
      b.m.scale.set(3.1 * r, 3.1 * r, 2.3 * r);
      // Dès la deuxième amélioration, des plaques de lumière tournent autour
      const n = b.taille > 0.05 && niveau >= 2 ? Math.min(PLAQUES, 2 * niveau - 1) : 0;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * 2 * Math.PI + t * 1.9;
        q.setFromAxisAngle(s.set(0, 0, 1), a - Math.PI / 2);
        const g = b.taille * (dedans ? 0.5 : 1);
        this.iPlaques.setMatrixAt(plaques, m.compose(p.set(ou.x + Math.cos(a) * 3.5, ou.y + Math.sin(a) * 3.5, ou.z + 0.6 + 0.35 * Math.sin(t * 2.6 + 2 * k)), q, s.setScalar(g)));
        this.iPlaques.setColorAt(plaques++, c.setRGB(teinte[0], teinte[1], teinte[2]).multiplyScalar((0.35 + 0.5 * b.choc.value) * fin));
      }
    });
    this.poser(this.iPlaques, plaques);
    let n = 0;
    let jetes = 0;
    for (const z of this.zones) {
      const age = t - z.t;
      const la = age >= 0 && age < z.duree;
      if (!la) {
        if (!z.fini) {
          // La glace se brise d'un coup
          z.fini = true;
          const teinte = teinteDe('gel', z.niveau);
          for (let k = 0; k <= z.niveau; k++) this.onde(p.set(z.x, z.y, 0.4 + 0.5 * k), z.r * 0.35, z.r * (1.02 + 0.06 * k), 0.3 + 0.07 * k, teinte);
          this.briser(z.x, z.y, z.r, z.niveau);
        }
        z.sol.scale.setScalar(0.001);
        z.mur.scale.setScalar(0.001);
        z.boule.scale.setScalar(0.001);
        z.coeur.scale.setScalar(0.001);
        continue;
      }
      // La boule : d'abord sur la voiture, elle enfle en tremblant ; puis elle explose et se déploie jusqu'au bord
      const sur = voitures[z.i]?.p;
      if (age < NAIT && sur) {
        const u = age / NAIT;
        const r = 0.6 + 2.3 * u ** 1.6 + 0.12 * Math.sin(t * 90);
        z.boule.position.set(sur.x, sur.y, sur.z + 0.7);
        z.boule.scale.setScalar(r);
        z.coeur.scale.setScalar(0.75 * r);
        z.force.value = 0.5 + 0.5 * u;
        z.plein.value = u;
      } else {
        const u = (age - NAIT) / 0.62;
        if (!z.eclate) {
          z.eclate = true;
          z.boule.position.set(z.x, z.y, 0.9);
          const teinte = teinteDe('gel', z.niveau);
          for (let k = 0; k <= z.niveau + 1; k++) this.onde(p.set(z.x, z.y, 0.4 + 0.6 * k), 1.5, z.r * (1.1 - 0.11 * k), ETALE - NAIT + 0.1 * k, teinte);
        }
        const r = u < 1 ? Math.max(2.9, z.r * Math.min(1, vagueDeGel(age) * 0.97 + 0.03)) : 0.001;
        z.boule.scale.set(r, r, Math.max(0.001, r * (0.92 - 0.25 * Math.min(1, u))));
        z.coeur.scale.setScalar(u < 0.45 ? 2.2 + 2.5 * u : 0.001);
        z.force.value = Math.max(0, 1 - u) ** 1.3;
        z.plein.value = Math.max(0, 1 - 4 * u);
      }
      z.coeur.position.copy(z.boule.position);
      const vole = (age - NAIT) / 0.85;
      if (vole > 0 && vole < 1) for (const [ex, ey, ez, elan, gros] of z.eclats) {
        const d = elan * (1 - (1 - vole) ** 2.2);
        p.set(z.x + ex * d, z.y + ey * d, 0.9 + ez * d * 0.8 - 5 * vole * vole);
        if (p.z < 0) continue;
        q.setFromUnitVectors(s.set(0, 0, 1), c2.set(ex, ey, ez - 0.9 * vole).normalize());
        this.iEclats.setMatrixAt(jetes++, m.compose(p, q, s.set(gros, gros, 1.6 * gros).multiplyScalar(1 - vole ** 3)));
      }
      const part = vagueDeGel(age);
      // (À la fin, elle craque : un frisson, puis plus rien)
      const reste = Math.min(1, (z.duree - age) / 0.25);
      const frisson = z.duree - age < 0.6 ? 0.04 * Math.sin(t * 70) : 0;
      z.front.value = part * 1.03;
      z.reste.value = reste;
      z.sol.position.set(z.x, z.y, 0.09);
      z.sol.scale.set(z.r, z.r, 1);
      const debout = Math.max(0, 1 - Math.max(0, age - ETALE) / 0.35);
      z.mur.position.set(z.x, z.y, 0);
      if (debout > 0) z.mur.scale.set(z.r * Math.max(0.01, part), z.r * Math.max(0.01, part), (1.6 + 0.8 * z.niveau) * debout);
      else z.mur.scale.setScalar(0.001);
      for (const [x, y, h, a, d, gros] of z.pics) {
        // Chaque pointe jaillit quand la vague passe, dépasse un peu, puis se pose
        const u = (age - quandGele(d)) / 0.2;
        if (u <= 0) continue;
        const k = (u < 1 ? 1.3 * Math.sin((u * Math.PI) / 1.62) : 1 + 0.25 * Math.exp(-3 * (u - 1)) * Math.cos(5 * (u - 1))) * (0.5 + 0.5 * reste) + frisson;
        q.setFromAxisAngle(p.set(-Math.sin(a), Math.cos(a), 0), 0.42);
        this.iPics.setMatrixAt(n++, m.compose(p.set(x, y, -0.05), q, s.set(k * gros, k * gros, h * k)));
      }
    }
    this.poser(this.iPics, n);
    this.poser(this.iEclats, jetes);
    geles.slice(0, BLOCS).forEach((g, k) => {
      q.setFromAxisAngle(p.set(0, 0, 1), g.x * 3 + g.y);
      this.iBlocs.setMatrixAt(k, m.compose(p.set(g.x, g.y, g.z + 0.85 * g.gros), q, s.set(0.75 * g.gros, 0.75 * g.gros, 1.15 * g.gros)));
    });
    this.poser(this.iBlocs, Math.min(BLOCS, geles.length));
    for (const o of this.ondes) o.t += dt;
    this.ondes = this.ondes.filter((o) => o.t < o.vie);
    this.ondes.forEach((o, k) => {
      const u = o.t / o.vie;
      this.iOndes.setMatrixAt(k, m.compose(o.p, o.q, s.setScalar(o.de + (o.a - o.de) * (1 - (1 - u) ** 2.2))));
      this.iOndes.setColorAt(k, c.setRGB(o.c[0], o.c[1], o.c[2]).multiplyScalar((1 - u) ** 1.4));
    });
    this.poser(this.iOndes, this.ondes.length);
  }
  /** (Toujours un au moins, invisible : la carte graphique est prête au premier gel.) */
  private poser(i: THREE.InstancedMesh, n: number): void {
    if (!n) i.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0));
    i.count = Math.max(1, n);
    i.instanceMatrix.needsUpdate = true;
    if (i.instanceColor) i.instanceColor.needsUpdate = true;
  }
}
