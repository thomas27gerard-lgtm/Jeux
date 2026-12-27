// Le décor : le labo de crash test de Crash-Trou (crash/src/arena.js), en gigantesque. Sol de résine quadrillé et ses
// pistes, murs blancs à bande bleue, salle de contrôle et l'œil d'É.V.A., charpente et néons, grands projecteurs,
// caméras sur trépied qui suivent les voitures, écrans géants qui affichent la partie.
import * as THREE from 'three/webgpu';
import { abs, atan, float, fract, fwidth, length, max, min, mix, mod, mx_noise_float, positionWorld, smoothstep, time, uniform, uv, vec3 } from 'three/tsl';
import { HALL, PISTE, PLAQUE, PLAQUES, ROQUETTES, BELIERS } from './carte.ts';
import { belier3D, roquette3D } from './conduite.ts';
import * as T from './textures.ts';
import { TROU } from './trou.ts';
import { ZONE } from './zone.ts';

/** 1 : le sol est gelé. */
export const gel = uniform(0);

type N = ReturnType<typeof float>;
const mat = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);

/** Le sol peint, en fonction de la position dans le monde. */
export function solDuLabo(): unknown {
  const p = positionWorld.xy;
  const aa = max(length(fwidth(p)), float(0.004));
  // Un trait de demi-largeur l autour de d = 0, adouci à la taille d'un pixel
  const trait = (d: N, l: number) => smoothstep(aa.add(l), float(l), abs(d)).mul(min(float(1), float(l * 2).div(aa)));
  const ligne = (v: N, pas: number, l: number) => trait(fract(v.div(pas).add(0.5)).sub(0.5).mul(pas) as unknown as N, l);
  const grille = (pas: number, l: number) => max(ligne(p.x as unknown as N, pas, l), ligne(p.y as unknown as N, pas, l));
  const bruit = mx_noise_float(vec3(p.mul(0.09), 0)).mul(0.5).add(0.5);
  const grain = mx_noise_float(vec3(p.mul(1.7), 3)).mul(smoothstep(float(0.5), float(0.1), aa));
  let c = vec3(0.23, 0.24, 0.26).mul(bruit.mul(0.16).add(0.9).add(grain.mul(0.05)));
  c = mix(c, vec3(0.12, 0.14, 0.19), grille(1, 0.012).mul(0.35));
  c = mix(c, vec3(0.07, 0.16, 0.42), grille(5, 0.035).mul(0.5));
  const r = length(p);
  // Les six pistes
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI) / 3;
    const u = p.x.mul(Math.cos(a)).add(p.y.mul(Math.sin(a)));
    const v = p.y.mul(Math.cos(a)).sub(p.x.mul(Math.sin(a))) as unknown as N;
    const la = smoothstep(float(24), float(24.3), r).mul(smoothstep(float(152), float(151.7), r));
    const dedans = smoothstep(float(PISTE / 2), float(PISTE / 2).sub(aa), abs(v)).mul(la);
    c = mix(c, c.mul(0.42), dedans);
    c = mix(c, vec3(0.82, 0.83, 0.85), trait(abs(v).sub(PISTE / 2) as unknown as N, 0.14).mul(la));
    const tirets = smoothstep(float(0.0), float(0.02), fract(u.div(6)).sub(0.5));
    c = mix(c, vec3(0.82, 0.83, 0.85), trait(v, 0.1).mul(tirets).mul(la));
  }
  // Les cercles d'impact autour de la tour
  c = mix(c, vec3(0.7, 0.04, 0.03), trait(r.sub(23) as unknown as N, 0.35));
  const angle = atan(p.y, p.x);
  c = mix(c, vec3(0.7, 0.04, 0.03), trait(r.sub(26) as unknown as N, 0.14).mul(smoothstep(float(0.48), float(0.5), fract(angle.mul(36 / Math.PI)))));
  // Le bord du bouclier, rayé jaune et noir
  const bord = max(abs(p.x), abs(p.y)).sub(ZONE.x1 + 0.5) as unknown as N;
  const rayures = smoothstep(float(0.45), float(0.55), abs(fract(p.x.add(p.y).div(1.8)).sub(0.5)).mul(2));
  c = mix(c, mix(vec3(0.03, 0.03, 0.03), vec3(0.85, 0.55, 0.03), rayures), trait(bord, 0.45));
  // La glace : bleu pâle, des fissures blanches, les marques au travers
  const fissure = smoothstep(float(0.05), float(0), abs(mx_noise_float(vec3(p.mul(0.13), 9)))).mul(0.5).add(smoothstep(float(0.04), float(0), abs(mx_noise_float(vec3(p.mul(0.5), 21)))).mul(0.25));
  const glace = mix(c, mix(vec3(0.34, 0.56, 0.72), vec3(0.62, 0.8, 0.9), bruit), 0.62).add(vec3(0.5, 0.6, 0.65).mul(fissure));
  c = mix(c, glace, gel);
  // La lumière des projecteurs, plus forte vers la tour
  return c.mul(smoothstep(float(150), float(20), r).mul(0.3).add(0.85));
}

interface Camera3 {
  g: THREE.Group;
  yaw: THREE.Group;
  pitch: THREE.Group;
  rec: THREE.Mesh;
}

export class Labo {
  readonly object = new THREE.Group();
  private readonly cams: Camera3[] = [];
  private readonly neons: THREE.MeshBasicMaterial;
  private readonly lampes = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.8, 4.2), fog: false });
  private readonly faisceaux: THREE.MeshBasicMaterial;
  private readonly toile = document.createElement('canvas');
  private readonly ecran: THREE.CanvasTexture;
  private cle = '';
  /** Le hall, caché quand on est dehors ; et ce qu'on ramasse, refait à chaque terrain. */
  private readonly salle = new THREE.Group();
  private readonly objets = new THREE.Group();
  private readonly gyros: THREE.Mesh[] = [];
  private readonly roquettes: THREE.Group[] = [];
  private readonly beliers: THREE.Group[] = [];
  private readonly oeil: THREE.MeshStandardMaterial;

  constructor() {
    // Construit comme l'arène de Crash-Trou, y en haut ; le groupe redresse (jeu : x, -z, y)
    const g = new THREE.Group();
    g.rotation.x = Math.PI / 2;
    this.salle.add(g);
    this.object.add(this.salle, this.objets);
    this.neons = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.6, 1.55) });
    this.faisceaux = new THREE.MeshBasicMaterial({ color: 0xfff2d0, transparent: true, opacity: 0.012, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
    this.oeil = mat({ color: 0x050505, emissive: 0x28e0ff, emissiveIntensity: 1 });
    this.toile.width = 1024;
    this.toile.height = 512;
    this.ecran = new THREE.CanvasTexture(this.toile);
    this.ecran.colorSpace = THREE.SRGBColorSpace;
    this.murs(g);
    this.charpente(g);
    this.projecteurs(g);
    this.trepieds(g);
    this.auSol();
    this.afficher('EN ATTENTE', '--:--', '', 'Cassez la tour');
  }

  private murs(g: THREE.Group): void {
    const { demi: h, haut } = HALL;
    const wm = mat({ map: T.wallTex((2 * h) / 12, (haut - 14) / 12), roughness: 0.75 });
    const raye = mat({ map: T.hazardTex((2 * h) / 6, 1), roughness: 0.6 });
    const bleu = mat({ color: 0x1f4fc4, roughness: 0.5 });
    const gris = mat({ color: 0x4a515c, roughness: 0.9 });
    const faces = [0, 1, 2, 3].map((k) => {
      const m = new THREE.Group();
      const a = (k * Math.PI) / 2;
      m.position.set(-Math.sin(a) * h, 0, -Math.cos(a) * h);
      m.rotation.y = a;
      const plan = (l: number, ht: number, y: number, z: number, mm: THREE.Material) => {
        const o = new THREE.Mesh(new THREE.PlaneGeometry(l, ht), mm);
        o.position.set(0, y, z);
        m.add(o);
        return o;
      };
      plan(2 * h, haut - 14, (haut - 14) / 2, 0, wm);
      plan(2 * h, 3.6, 1.8, 0.4, raye);
      plan(2 * h, 1.6, 15, 0.4, bleu);
      plan(2 * h, 14, haut - 7, 0, gris);
      // Des poteaux
      const poteaux = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, haut, 1.6), gris, 13);
      for (let i = 0; i < 13; i++) poteaux.setMatrixAt(i, new THREE.Matrix4().makeTranslation(-h + (i * h) / 6, haut / 2, 0.5));
      m.add(poteaux);
      g.add(m);
      return m;
    });
    const panneau = (m: THREE.Group, tex: THREE.Texture, l: number, ht: number, x: number, y: number, z = 2.4) => {
      const cadre = new THREE.Mesh(new THREE.BoxGeometry(l + 1.6, ht + 1.6, 0.8), mat({ color: 0x15171b, roughness: 0.6 }));
      cadre.position.set(x, y, z - 0.6);
      const o = new THREE.Mesh(new THREE.PlaneGeometry(l, ht), new THREE.MeshBasicMaterial({ map: tex, fog: false }));
      o.position.set(x, y, z);
      m.add(cadre, o);
    };
    const titre = T.textTex("CENTRE D'ESSAIS DE SÉCURITÉ PASSIVE", { w: 2048, h: 128, bg: '#e9ecef', fg: '#1f3a8a' });
    const demolition = T.textTex('LABO DE DÉMOLITION · ESSAI N° 06', { w: 2048, h: 128, bg: '#1f3a8a', fg: '#ffffff' });
    const salle = T.canvasTex(1024, 222, (c: CanvasRenderingContext2D, w: number, ht: number) => {
      const gr = c.createLinearGradient(0, 0, 0, ht);
      gr.addColorStop(0, '#0d2446');
      gr.addColorStop(1, '#06101f');
      c.fillStyle = gr;
      c.fillRect(0, 0, w, ht);
      for (let i = 0; i < 9; i++) {
        c.fillStyle = ['#2be0ff', '#7fffb0', '#ffd21a'][i % 3];
        c.globalAlpha = 0.8;
        c.fillRect(40 + i * 108, 70 + (i % 2) * 14, 70, 44);
      }
      c.globalAlpha = 1;
      c.fillStyle = '#020610';
      for (const x of [150, 420, 700, 880]) {
        c.beginPath();
        c.arc(x, 128, 22, 0, 7);
        c.fill();
        c.fillRect(x - 34, 150, 68, 80);
      }
    });
    faces.forEach((m, k) => {
      panneau(m, this.ecran, 64, 32, k % 2 ? 0 : 62, 40);
      panneau(m, k % 2 ? demolition : titre, 150, 9.4, 0, k % 2 ? 64 : 63);
      if (k % 2) {
        const cible = T.targetTex();
        for (const x of [-90, 90]) {
          const o = new THREE.Mesh(new THREE.CircleGeometry(15, 48), new THREE.MeshBasicMaterial({ map: cible, transparent: true }));
          o.position.set(x, 38, 0.6);
          m.add(o);
        }
        return;
      }
      panneau(m, salle, 84, 18, -62, 32);
      panneau(m, T.textTex('SALLE DE CONTRÔLE', { bg: '#1f3a8a', fg: '#fff' }), 30, 4.4, -62, 46);
      // L'œil d'É.V.A.
      const oeil = new THREE.Group();
      oeil.position.set(-128, 34, 2.4);
      const anneau = new THREE.Mesh(new THREE.TorusGeometry(9, 1.2, 12, 48), mat({ color: 0x222222, metalness: 0.7, roughness: 0.3 }));
      const lentille = new THREE.Mesh(new THREE.CircleGeometry(8, 40), this.oeil);
      const pupille = new THREE.Mesh(new THREE.CircleGeometry(2.6, 32), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      pupille.position.z = 0.3;
      const nom = new THREE.Mesh(new THREE.PlaneGeometry(16, 3), new THREE.MeshBasicMaterial({ map: T.textTex('É.V.A.', { bg: '#e9ecef', fg: '#222' }) }));
      nom.position.y = -13;
      oeil.add(anneau, lentille, pupille, nom);
      m.add(oeil);
    });
  }

  private charpente(g: THREE.Group): void {
    const { demi: h, haut } = HALL;
    const plafond = new THREE.Mesh(new THREE.PlaneGeometry(2 * h, 2 * h), mat({ color: 0x3a414c, roughness: 0.95 }));
    plafond.rotation.x = Math.PI / 2;
    plafond.position.y = haut;
    g.add(plafond);
    const acier = mat({ color: 0x5a616c, metalness: 0.5, roughness: 0.5 });
    // Des poutres en treillis : deux membrures et des diagonales
    const boites: THREE.Matrix4[] = [];
    const barre = (a: THREE.Vector3, b: THREE.Vector3, e: number) => {
      const l = a.distanceTo(b);
      boites.push(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.clone().sub(a).normalize()), new THREE.Vector3(e, e, l)));
    };
    const N = 8;
    for (let k = 1; k < N; k++) {
      const x = -h + (2 * h * k) / N;
      barre(new THREE.Vector3(x, haut - 2, -h), new THREE.Vector3(x, haut - 2, h), 1);
      barre(new THREE.Vector3(x, haut - 9, -h), new THREE.Vector3(x, haut - 9, h), 1);
      for (let j = 0; j < 24; j++) {
        const [z0, z1] = [-h + (2 * h * j) / 24, -h + (2 * h * (j + 1)) / 24];
        barre(new THREE.Vector3(x, haut - (j % 2 ? 2 : 9), z0), new THREE.Vector3(x, haut - (j % 2 ? 9 : 2), z1), 0.55);
      }
    }
    for (const z of [-0.5, 0, 0.5]) barre(new THREE.Vector3(-h, haut - 5, z * h), new THREE.Vector3(h, haut - 5, z * h), 0.9);
    const poutres = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), acier, boites.length);
    boites.forEach((m, i) => poutres.setMatrixAt(i, m));
    g.add(poutres);
    // Les rangées de néons
    const n = 11;
    const tubes = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.4, 18), this.neons, (N + 0) * n);
    let i = 0;
    for (let k = 0; k < N; k++) for (let j = 0; j < n; j++) tubes.setMatrixAt(i++, new THREE.Matrix4().makeTranslation(-h + (2 * h * (k + 0.5)) / N, haut - 6, -h + (2 * h * (j + 0.5)) / n));
    g.add(tubes);
  }

  /** Des projecteurs géants sur pied, dans les coins et le long des murs, tournés vers la tour. */
  private projecteurs(g: THREE.Group): void {
    const noir = mat({ color: 0x23262c, metalness: 0.5, roughness: 0.5 });
    const panneau = this.lampes;
    const cone = new THREE.CylinderGeometry(4.5, 26, 150, 32, 1, true).translate(0, -75, 0).rotateX(-Math.PI / 2);
    const lieux: [number, number, number][] = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) lieux.push([sx * 158, sz * 158, 46], [sx * 172, sz * 118, 32], [sx * 118, sz * 172, 32]);
    for (const [x, z, ht] of lieux) {
      const p = new THREE.Group();
      p.position.set(x, 0, z);
      p.rotation.y = Math.atan2(-x, -z);
      const pied = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, ht, 10), noir);
      pied.position.y = ht / 2;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4, 0.8, 16), noir);
      base.position.y = 0.4;
      const tete = new THREE.Group();
      tete.position.y = ht + 2;
      tete.rotation.x = Math.atan2(ht - 18, Math.hypot(x, z));
      tete.add(new THREE.Mesh(new THREE.BoxGeometry(15, 9.5, 1.8), noir));
      for (let i = 0; i < 8; i++) {
        const l = new THREE.Mesh(new THREE.CircleGeometry(1.55, 24), panneau);
        l.position.set(-5.4 + (i % 4) * 3.6, i < 4 ? 2.1 : -2.1, 1.35);
        tete.add(l);
      }
      const f = new THREE.Mesh(cone, this.faisceaux);
      f.position.z = 1;
      f.renderOrder = 3;
      tete.add(f);
      p.add(pied, base, tete);
      g.add(p);
    }
  }

  /** Des caméras à grande vitesse sur trépied : elles suivent la voiture la plus proche. */
  private trepieds(g: THREE.Group): void {
    const noir = mat({ color: 0x23262c, metalness: 0.5, roughness: 0.5 });
    const blanc = mat({ color: 0xe8e8e8, roughness: 0.4 });
    const verre = mat({ color: 0x113355, metalness: 1, roughness: 0 });
    const rouge = new THREE.MeshBasicMaterial({ color: 0xff2020 });
    const E = 4.5;
    for (let k = 0; k < 12; k++) {
      const a = ((k + 0.5) * Math.PI) / 6;
      const c = new THREE.Group();
      c.position.set(Math.cos(a) * 178, 0, Math.sin(a) * 178);
      c.scale.setScalar(E);
      for (let i = 0; i < 3; i++) {
        const j = (i / 3) * Math.PI * 2;
        const jambe = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.75, 6), noir);
        jambe.position.set(Math.sin(j) * 0.32, 0.8, Math.cos(j) * 0.32);
        jambe.rotation.set(-Math.cos(j) * 0.38, 0, Math.sin(j) * 0.38);
        c.add(jambe);
      }
      const yaw = new THREE.Group();
      yaw.position.y = 1.7;
      const pitch = new THREE.Group();
      yaw.add(pitch);
      const corps = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.5), blanc);
      const objectif = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.3, 16).rotateX(Math.PI / 2), noir);
      objectif.position.z = 0.38;
      const lentille = new THREE.Mesh(new THREE.CircleGeometry(0.1, 16), verre);
      lentille.position.z = 0.54;
      const rec = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), rouge);
      rec.position.set(0.1, 0.17, 0.2);
      pitch.add(corps, objectif, lentille, rec);
      c.add(yaw);
      g.add(c);
      this.cams.push({ g: c, yaw, pitch, rec });
    }
  }

  /** Au sol, en repère du jeu : textes peints, plaques de boost, roquettes à prendre, gyrophares du trou. */
  private auSol(): void {
    const peint = (m: THREE.Material, l: number, h: number, x: number, y: number, cap: number, z = 0.03) => {
      m.polygonOffset = true;
      m.polygonOffsetFactor = -3;
      m.polygonOffsetUnits = -3;
      const o = new THREE.Mesh(new THREE.PlaneGeometry(l, h), m);
      o.position.set(x, y, z);
      o.rotation.z = cap;
      o.receiveShadow = true;
      this.salle.add(o);
      return o;
    };
    const texte = (t: string, fg: string, l: number, x: number, y: number, cap: number) => {
      const tex = T.canvasTex(1024, 128, (c: CanvasRenderingContext2D) => {
        c.clearRect(0, 0, 1024, 128);
        c.fillStyle = fg;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = `900 ${Math.min(112, 1500 / t.length)}px Arial, sans-serif`;
        c.fillText(t, 512, 68);
      });
      peint(mat({ map: tex, transparent: true, roughness: 0.6, depthWrite: false }), l, l / 8, x, y, cap);
    };
    texte("ZONE D'IMPACT", '#f4f4f4', 26, 31, 0, -Math.PI / 2);
    texte("ZONE D'IMPACT", '#f4f4f4', 26, -31, 0, Math.PI / 2);
    texte('DÉPART VÉHICULES', '#ffc81a', 26, 147, 0, Math.PI / 2);
    texte('INTERDIT AUX VÉHICULES', '#5ab4ff', 24, 0, 16, Math.PI);
    texte('INTERDIT AUX VÉHICULES', '#5ab4ff', 24, 0, -16, 0);
    this.gyrophares();
    this.installer(false);
  }
  /** Le terrain du niveau : le hall ou non, ses plaques, ses roquettes, ses béliers. */
  installer(dehors: boolean): void {
    this.salle.visible = !dehors;
    this.objets.clear();
    this.roquettes.length = this.beliers.length = 0;
    // Les plaques de boost : des chevrons qui défilent
    const socle = mat({ color: 0x14181f, roughness: 0.4, metalness: 0.6 });
    const chevrons = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const local = new THREE.PlaneGeometry(PLAQUE.long - 0.6, PLAQUE.large - 0.6);
    const uvs = uv();
    const u = uvs.x.mul(PLAQUE.long).sub(abs(uvs.y.sub(0.5)).mul(-5)).sub(time.mul(7));
    const bande = smoothstep(float(0.42), float(0.5), mod(u, float(2.2)).div(2.2)).mul(smoothstep(float(1), float(0.92), mod(u, float(2.2)).div(2.2)));
    chevrons.colorNode = vec3(0.1, 1.5, 2.6) as unknown as THREE.Node<'color'>;
    chevrons.opacityNode = bande.mul(0.95).add(0.08);
    for (const [x, y, cap] of PLAQUES) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(PLAQUE.long, PLAQUE.large, 0.08), socle);
      s.position.set(x, y, 0.04);
      s.rotation.z = cap;
      s.receiveShadow = true;
      const c = new THREE.Mesh(local, chevrons);
      c.position.set(x, y, 0.1);
      c.rotation.z = cap;
      this.objets.add(s, c);
    }
    // Les roquettes flottent sur un disque lumineux
    const disque = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.7, 0.2), transparent: true, opacity: 0.7, depthWrite: false });
    for (const [x, y] of ROQUETTES) {
      const d = new THREE.Mesh(new THREE.RingGeometry(1.7, 2.1, 40), disque);
      d.position.set(x, y, 0.06);
      const r = roquette3D();
      r.scale.setScalar(1.5);
      r.position.set(x, y, 1.6);
      this.objets.add(d, r);
      this.roquettes.push(r);
    }
    // Les béliers, sur un disque bleu
    const bleu = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.1, 2.6), transparent: true, opacity: 0.7, depthWrite: false });
    for (const [x, y] of BELIERS) {
      const d = new THREE.Mesh(new THREE.RingGeometry(1.7, 2.1, 40), bleu);
      d.position.set(x, y, 0.06);
      const b = belier3D();
      b.scale.setScalar(1.3);
      b.position.set(x, y, 1.2);
      this.objets.add(d, b);
      this.beliers.push(b);
    }
  }
  private gyrophares(): void {
    // Quatre gyrophares orange autour du trou
    const noir = mat({ color: 0x222222 });
    const orange = mat({ color: 0xff7a00, emissive: 0xff6a00, emissiveIntensity: 2.5 });
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 2;
      const [x, y] = [TROU.x + Math.cos(a) * (TROU.demi + 2.2), TROU.y + Math.sin(a) * (TROU.demi + 2.2)];
      const poteau = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 2, 8).rotateX(Math.PI / 2), noir);
      poteau.position.set(x, y, 1);
      const lampe = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.4, 12).rotateX(Math.PI / 2), orange);
      lampe.position.set(x, y, 2.2);
      this.object.add(poteau, lampe);
      this.gyros.push(lampe);
    }
  }

  /** Les écrans géants. */
  afficher(titre: string, gros: string, milieu: string, bas: string): void {
    const cle = titre + gros + milieu + bas;
    if (cle === this.cle) return;
    this.cle = cle;
    const c = this.toile.getContext('2d')!;
    const [W, H] = [1024, 512];
    c.fillStyle = '#05080c';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#0d2340';
    c.fillRect(0, 0, W, 90);
    c.fillStyle = '#fff';
    c.font = '900 52px Arial';
    c.textAlign = 'left';
    c.fillText(titre, 30, 65);
    c.fillStyle = '#ff3030';
    c.beginPath();
    c.arc(W - 50, 45, 16, 0, 7);
    c.fill();
    c.fillStyle = '#fff';
    c.font = '700 30px Arial';
    c.textAlign = 'right';
    c.fillText('REC', W - 80, 56);
    c.fillStyle = '#ffd21a';
    c.font = '900 210px monospace';
    c.textAlign = 'center';
    c.fillText(gros, W / 2, 300);
    c.fillStyle = '#7fd4ff';
    c.font = '800 48px Arial';
    c.fillText(milieu, W / 2, 380);
    c.fillStyle = '#aab';
    c.font = '600 34px Arial';
    c.fillText(bas, W / 2, 460);
    this.ecran.needsUpdate = true;
  }
  /** Plein éclairage, ou les projecteurs seuls. */
  /** 0 : tout allumé, 1 : les projecteurs seuls, 2 : panne de courant. */
  tamiser(n: number): void {
    this.neons.color.setScalar([1.6, 0.028, 0.002][n]);
    this.faisceaux.opacity = [0.012, 0.028, 0][n];
    this.lampes.color.setRGB(5, 4.8, 4.2).multiplyScalar(n === 2 ? 0.001 : 1);
  }
  image(dt: number, t: number, voitures: THREE.Vector3[], prises: number[], beliers: number[], temps: number): void {
    for (const c of this.cams) {
      // (La caméra est dans le groupe redressé : x, y = haut, z = -y du jeu)
      const [x, z] = [c.g.position.x, c.g.position.z];
      let [dx, dy, dz, d] = [-x, 0, -z, Infinity];
      for (const p of voitures) {
        const l = Math.hypot(p.x - x, -p.y - z);
        if (l < d) [dx, dy, dz, d] = [p.x - x, p.z - 7, -p.y - z, l];
      }
      let v = Math.atan2(dx, dz) - c.yaw.rotation.y;
      v = Math.atan2(Math.sin(v), Math.cos(v));
      c.yaw.rotation.y += v * Math.min(1, dt * 4);
      c.pitch.rotation.x += (-Math.atan2(dy, Math.hypot(dx, dz)) - c.pitch.rotation.x) * Math.min(1, dt * 4);
      c.rec.visible = Math.sin(t * 5) > -0.3;
    }
    this.gyros.forEach((l, k) => l.scale.setScalar(1 + 0.25 * Math.max(0, Math.sin(t * 6 + k * 1.6))));
    this.oeil.emissiveIntensity = 1 + Math.sin(t * 1.5) * 0.25;
    this.roquettes.forEach((r, k) => {
      r.visible = temps >= prises[k];
      r.rotation.z = t * 1.2 + k;
      r.position.z = 1.6 + Math.sin(t * 2 + k) * 0.2;
    });
    this.beliers.forEach((b, k) => {
      b.visible = temps >= beliers[k];
      b.rotation.z = t * 0.9 + k;
      b.position.z = 1.2 + Math.sin(t * 2 + k) * 0.15;
    });
  }
}
