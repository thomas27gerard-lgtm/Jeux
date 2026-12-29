// Les deux petites scènes du « Jeu du château » : le trou qui s'ouvre dans le sol, et le bulldozer livré par avion dans une
// caisse géante qui se déplie. Chaque ordinateur joue la sienne, lancée par la même étape ; la caméra la suit.
import * as THREE from 'three/webgpu';
import { regrouper } from './regrouper.ts';
import { TROU } from './trou.ts';

export interface MondeFilm {
  /** Le trou a ce rayon (m) ; il est ouvert pour de bon. */
  creuser(rayon: number): void;
  ouvrir(): void;
  /** Le bulldozer est là. */
  livrer(gros: boolean): void;
  /** La petite rampe pend à cette hauteur (m) sous son parachute ; 0 : posée. */
  porter(haut: number): void;
  /** L'air des livraisons, pour tant de secondes ; 0 : on l'arrête. */
  musique(duree: number): void;
  secouer(force: number): void;
  poussiere(at: number[], force: number): void;
  etincelles(at: number[], n: number, vite: number): void;
  dire(gros: string, texte: string): void;
  confettis(): void;
  son(quoi: 'gronde' | 'ouvre' | 'avion' | 'lache' | 'voile' | 'pose' | 'clac' | 'deplie' | 'corne' | 'ici', at: THREE.Vector3): void;
  /** Les cavaliers sortent. */
  charge(): void;
  /** Où ils sont, et où ils vont ; `null` : personne. */
  horde(): { x: number; y: number; cap: number } | null;
  finie(quoi: Scene): void;
}
/** (`gros` : le colis, avec le gros bulldozer dedans.) */
export type Scene = 'trou' | 'colis' | 'gros' | 'rampe' | 'riviere' | 'cavaliers' | 'charrette';
/** Combien de temps (s) dure chaque scène. */
export const DUREE = { trou: 6.4, colis: 15.5, gros: 15.5, rampe: 13.5, riviere: 8, cavaliers: 6, charrette: 6 } as const;
/** La caisse (m) : demi-longueur, demi-largeur, hauteur ; d'où l'avion la lâche. */
const [LONG, LARGE, HAUT, CIEL] = [5.4, 5.2, 5.8, 44];
/** Quand (s) : lâchée, posée, dépliée ; puis ses planches s'enfoncent. */
const [LACHE, POSE, DEPLIE, RANGE] = [4.4, 9.8, 11.4, 20];
const lisse = (t: number) => t * t * (3 - 2 * t);
const borne = (t: number) => Math.max(0, Math.min(1, t));
/** Tombe et rebondit deux fois. */
const rebond = (t: number) => (t < 0.6 ? (t / 0.6) ** 2 : t < 0.84 ? 1 - 0.11 * (1 - ((t - 0.72) / 0.12) ** 2) : t < 1 ? 1 - 0.03 * (1 - ((t - 0.92) / 0.08) ** 2) : 1);

export class Film {
  readonly object = new THREE.Group();
  /** La scène en cours. */
  quoi: Scene | null = null;
  /** Le survol de la rivière : les points de l'œil, et de ce qu'il regarde. */
  survol: { oeil: number[][]; regard: number[][] } | null = null;
  private t = 0;
  private readonly la = new THREE.Vector3();
  private readonly monde: MondeFilm;
  private readonly faits = new Set<string>();
  private readonly avion = new THREE.Group();
  private readonly helices: THREE.Object3D[] = [];
  private readonly caisse = new THREE.Group();
  private readonly pans: THREE.Group[] = [];
  private readonly couvercle = new THREE.Group();
  private readonly voile = new THREE.Group();
  /** La caméra qui suit les cavaliers : où elle va, et où elle en est. */
  private readonly oeilH = new THREE.Vector3();
  private readonly regardH = new THREE.Vector3();
  private readonly oeilL = new THREE.Vector3();
  private readonly regardL = new THREE.Vector3();
  private suivie = false;
  /** C'est le gros qui est dans la caisse. */
  private gros = false;
  /** Les planches traînent encore au sol, la scène finie. */
  private restes = false;

  constructor(monde: MondeFilm) {
    this.monde = monde;
    this.batirAvion();
    this.batirCaisse();
    this.object.add(this.avion, this.caisse);
    this.vider();
  }
  vider(): void {
    if (this.quoi) this.monde.musique(0);
    if (this.quoi === 'rampe') this.monde.porter(0);
    this.quoi = null;
    this.restes = false;
    this.avion.visible = this.caisse.visible = false;
    this.faits.clear();
  }
  jouer(quoi: Scene, x: number, y: number): void {
    this.vider();
    if (quoi === 'colis' || quoi === 'gros' || quoi === 'rampe') this.monde.musique(DUREE[quoi]);
    // (La rampe pend telle quelle sous le parachute : pas de caisse)
    for (const p of this.pans) p.parent!.visible = quoi !== 'rampe';
    this.quoi = quoi;
    this.gros = quoi === 'gros';
    this.suivie = false;
    this.t = 0;
    this.la.set(x, y, 0);
  }

  private batirAvion(): void {
    const met = (g: THREE.BufferGeometry, c: number, x: number, y: number, z: number, vers: THREE.Object3D = this.avion) => {
      const o = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.25 }));
      o.position.set(x, y, z);
      o.castShadow = true;
      vers.add(o);
      return o;
    };
    const [GRIS, ROUGE, NOIR, VITRE] = [0xc9ced4, 0xc8322a, 0x23262b, 0x25445c];
    // Il vole vers +x, dans son repère : un gros cargo ventru à deux hélices
    met(new THREE.CapsuleGeometry(2.6, 15, 8, 20).rotateZ(Math.PI / 2), GRIS, 0, 0, 0);
    met(new THREE.CylinderGeometry(2.64, 2.64, 1.6, 20).rotateZ(Math.PI / 2), ROUGE, 3.4, 0, 0);
    met(new THREE.BoxGeometry(3.6, 30, 0.5), GRIS, 1.4, 0, 2.3);
    for (const s of [-1, 1]) {
      met(new THREE.BoxGeometry(3.62, 3.4, 0.52), ROUGE, 1.4, s * 13.4, 2.3);
      met(new THREE.CapsuleGeometry(0.85, 3.4, 6, 14).rotateZ(Math.PI / 2), GRIS, 2.6, s * 6, 1.7);
      const h = new THREE.Group();
      h.position.set(5.4, s * 6, 1.7);
      met(new THREE.ConeGeometry(0.4, 0.9, 12).rotateZ(-Math.PI / 2), ROUGE, 0.2, 0, 0, h);
      for (let k = 0; k < 3; k++) met(new THREE.BoxGeometry(0.12, 0.42, 5).rotateX((k * Math.PI) / 3), NOIR, 0, 0, 0, h);
      this.avion.add(h);
      this.helices.push(h);
    }
    met(new THREE.BoxGeometry(2.4, 11, 0.35), GRIS, -8.6, 0, 1.4);
    met(new THREE.BoxGeometry(3, 0.4, 5), ROUGE, -8.8, 0, 4);
    met(new THREE.BoxGeometry(2.2, 3.6, 1.1), VITRE, 8.3, 0, 1.3);
    met(new THREE.BoxGeometry(5, 3.6, 0.3).rotateY(0.35), NOIR, -6.4, 0, -2.6);
    regrouper(this.avion, this.helices);
  }
  private batirCaisse(): void {
    // Des planches clouées, un cadre, et des lettres au pochoir
    const planches = (l: number, h: number, titre: string) => {
      const c = Object.assign(document.createElement('canvas'), { width: 1024, height: Math.round((1024 * h) / l) });
      const x = c.getContext('2d')!;
      const n = 7;
      for (let k = 0; k < n; k++) {
        x.fillStyle = ['#a87943', '#9c6e3a', '#b1824b', '#a07340'][k % 4];
        x.fillRect(0, (k * c.height) / n, 1024, c.height / n);
        x.fillStyle = 'rgba(60,34,12,.55)';
        x.fillRect(0, (k * c.height) / n, 1024, 5);
        for (let j = 0; j < 26; j++) {
          x.fillStyle = `rgba(70,40,14,${0.06 + 0.1 * Math.random()})`;
          x.fillRect(Math.random() * 1024, ((k + Math.random()) * c.height) / n, 80 + Math.random() * 260, 2);
        }
      }
      x.strokeStyle = '#6b4320';
      x.lineWidth = 74;
      x.strokeRect(37, 37, 1024 - 74, c.height - 74);
      x.fillStyle = '#2a2d32';
      for (const [u, v] of [[37, 37], [987, 37], [37, c.height - 37], [987, c.height - 37]]) x.beginPath(), x.arc(u, v, 13, 0, 7), x.fill();
      x.fillStyle = 'rgba(190,34,24,.92)';
      x.textAlign = 'center';
      x.font = '900 112px sans-serif';
      titre.split('|').forEach((mot, k, l) => x.fillText(mot, 512, c.height / 2 + 40 + (k - (l.length - 1) / 2) * 124));
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const pan = (l: number, h: number, titre: string) => {
      const [bois, face] = [new THREE.MeshStandardMaterial({ color: 0x9c6e3a, roughness: 0.85 }), new THREE.MeshStandardMaterial({ map: planches(l, h, titre), roughness: 0.85 })];
      const m = new THREE.Mesh(new THREE.BoxGeometry(l, 0.24, h), [bois, bois, face, face, bois, bois]);
      m.castShadow = m.receiveShadow = true;
      return m;
    };
    // Quatre côtés, chacun sur sa charnière en bas ; le couvercle
    for (let k = 0; k < 4; k++) {
      const g = new THREE.Group();
      const long = k % 2 === 0;
      const m = pan(2 * (long ? LARGE : LONG), HAUT, long ? 'COLIS|SPÉCIAL' : 'LIVRAISON|EXPRESS');
      m.position.z = HAUT / 2;
      m.rotation.z = Math.PI;
      const charniere = new THREE.Group();
      charniere.add(m);
      g.add(charniere);
      g.rotation.z = (k * Math.PI) / 2 - Math.PI / 2;
      const a = (k * Math.PI) / 2;
      g.position.set(Math.cos(a) * LONG, Math.sin(a) * LARGE, 0);
      this.pans.push(charniere);
      this.caisse.add(g);
    }
    const dessus = pan(2 * LONG, 2 * LARGE, 'HAUT');
    dessus.rotation.x = Math.PI / 2;
    this.couvercle.add(dessus);
    this.caisse.add(this.couvercle);
    // Le parachute, à quartiers rouges et crème, et ses suspentes
    for (let k = 0; k < 12; k++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(9, 5, 10, (k * Math.PI) / 6, Math.PI / 6, 0, Math.PI * 0.46).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: k % 2 ? 0xd0342a : 0xf6ecd8, side: THREE.DoubleSide, roughness: 0.8 }));
      m.position.z = 9;
      m.castShadow = true;
      this.voile.add(m);
    }
    const fils: THREE.Vector3[] = [];
    for (let k = 0; k < 12; k++) fils.push(new THREE.Vector3(Math.cos((k * Math.PI) / 6) * 8.9, Math.sin((k * Math.PI) / 6) * 8.9, 10.1), new THREE.Vector3(k % 2 ? LONG : -LONG, k % 4 < 2 ? LARGE : -LARGE, 0));
    this.voile.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(fils), new THREE.LineBasicMaterial({ color: 0xe8e2d4 })));
    this.voile.position.z = HAUT;
    this.caisse.add(this.voile);
  }

  /** Une chose qui n'arrive qu'une fois, passé `quand`. */
  private une(cle: string, quand: number, f: () => void): void {
    if (this.t < quand || this.faits.has(cle)) return;
    this.faits.add(cle);
    f();
  }
  /** Où regarder ; null : la caméra du joueur. */
  vue(oeil: THREE.Vector3, regard: THREE.Vector3): boolean {
    const { t, la } = this;
    if (this.quoi === 'trou') {
      // On plonge doucement vers le bord
      const u = lisse(borne(t / 4.6));
      const a = 0.5 + 0.5 * u;
      const r = 40 - 17 * u;
      oeil.set(la.x + Math.cos(a) * r, la.y + Math.sin(a) * r, 21 - 7 * u);
      regard.set(la.x, la.y, 1 - 2.5 * u);
      return true;
    }
    if (this.quoi === 'riviere') {
      const s = this.survol!;
      const u = lisse(borne(t / (DUREE.riviere - 0.3)));
      const ou = (l: number[][], v: THREE.Vector3) => new THREE.CatmullRomCurve3(l.map((p) => new THREE.Vector3(...p))).getPoint(u, v);
      ou(s.oeil, oeil);
      ou(s.regard, regard);
      return true;
    }
    if (this.quoi === 'cavaliers' || this.quoi === 'charrette') {
      // D'abord la plaine devant le château, puis la caméra galope juste devant eux et se laisse dépasser
      const h = this.monde.horde();
      const u = lisse(borne(t / 5.5));
      if (h) {
        const [c, s] = [Math.cos(h.cap), Math.sin(h.cap)];
        const [av, co] = [17 - 15 * u, 7 + 2 * u];
        this.oeilH.set(h.x + c * av - s * co, h.y + s * av + c * co, 3.6 + 1.2 * u);
        this.regardH.set(h.x, h.y, 1.8);
        if (!this.suivie) {
          this.suivie = true;
          this.oeilL.copy(this.oeilH);
          this.regardL.copy(this.regardH);
        }
        this.oeilL.lerp(this.oeilH, 0.08);
        this.regardL.lerp(this.regardH, 0.16);
      } else if (!this.suivie) {
        this.oeilL.set(la.x + 26, la.y - 14, 4);
        this.regardL.set(la.x, la.y, 3);
      }
      oeil.copy(this.oeilL);
      regard.copy(this.regardL);
      return true;
    }
    if (this.quoi !== 'colis' && this.quoi !== 'gros' && this.quoi !== 'rampe') return false;
    if (t < POSE + 0.5) {
      // D'en bas : l'avion passe, la caisse descend
      const z = this.caisse.visible ? this.caisse.position.z : CIEL;
      const suit = lisse(borne((t - LACHE) / 1.2));
      oeil.set(la.x - 26, la.y + 17, 5);
      regard.set(la.x + (this.avion.position.x - la.x) * (1 - suit), la.y + (Math.max(-60, Math.min(60, this.avion.position.y - la.y))) * (1 - suit), (CIEL - 4) * (1 - suit) + (z + 5) * suit);
      return true;
    }
    const u = lisse(borne((t - POSE - 0.5) / 3.8));
    const a = 2.57 + 1.15 * u;
    const r = (this.quoi === 'rampe' ? 0.72 : 1) * (31.1 - 9.5 * u);
    oeil.set(la.x + Math.cos(a) * r, la.y + Math.sin(a) * r, 5 + 5 * u);
    regard.set(la.x, la.y, 5 - 2.4 * u);
    return true;
  }
  image(dt: number): void {
    if (!this.quoi && !this.restes) return;
    this.t += dt;
    if (this.quoi === 'trou') this.trou();
    else if (this.quoi === 'riviere') this.une('dit', 0.2, () => this.monde.dire('LA RIVIÈRE', 'Personne ne la traverse à la nage : il faut sauter par-dessus !'));
    else if (this.quoi === 'cavaliers') {
      this.une('dit', 0.1, () => (this.monde.son('corne', this.la), this.monde.dire('LES CAVALIERS !', 'Ils sortent du château. Roule-leur dessus avant qu’ils cassent tes rampes')));
      this.une('charge', 0.2, () => this.monde.charge());
    } else if (this.quoi === 'charrette') {
      this.une('dit', 0.1, () => this.monde.dire('LA CHARRETTE !', 'Ses archers tirent en roulant. Fonce-lui dedans pour la réduire en miettes'));
      this.une('charge', 0.2, () => this.monde.charge());
    } else this.colis(dt);
    if (this.quoi && this.t > DUREE[this.quoi]) {
      const quoi = this.quoi;
      this.restes = quoi === 'colis' || quoi === 'gros';
      this.gros = quoi === 'gros';
      this.quoi = null;
      this.avion.visible = false;
      if (quoi === 'rampe') this.caisse.visible = false;
      this.monde.finie(quoi);
    }
  }
  private trou(): void {
    const { t, la, monde } = this;
    this.une('gronde', 0.1, () => (monde.son('gronde', la), monde.dire('', 'La terre tremble…')));
    // Le sol gronde, la poussière saute en rond
    for (let k = 0; k < 9; k++) this.une(`p${k}`, 0.2 + k * 0.17, () => {
      monde.secouer(0.35 + 0.05 * k);
      const [a, r] = [k * 2.4, 1 + k * 0.8];
      monde.poussiere([la.x + Math.cos(a) * r, la.y + Math.sin(a) * r, 0.3], 8 + k);
    });
    if (t < 1.7) return;
    this.une('ouvre', 1.7, () => (monde.son('ouvre', la), monde.secouer(1.3), monde.dire('LE TROU S’OUVRE', 'Tout ce que tu jettes dedans te rapporte des points')));
    const u = borne((t - 1.7) / 1.5);
    // Il s'ouvre d'un coup, dépasse un peu, et se cale
    if (u < 1 || !this.faits.has('ouvert')) monde.creuser(TROU.demi * Math.max(0.06, 1 - (1 - u) ** 3 * Math.cos(u * 5)));
    for (let k = 0; k < 14; k++) this.une(`b${k}`, 1.75 + k * 0.1, () => {
      const [a, r] = [k * 2.4, 2 + k * 0.5];
      monde.poussiere([la.x + Math.cos(a) * r, la.y + Math.sin(a) * r, 0.4], 16);
      monde.etincelles([la.x + Math.cos(a) * r, la.y + Math.sin(a) * r, 0.5], 14, 9);
    });
    this.une('ouvert', 3.2, () => (monde.creuser(TROU.demi), monde.ouvrir()));
  }
  private colis(dt: number): void {
    const { t, la, monde, avion, caisse, voile } = this;
    const rampe = this.quoi === 'rampe';
    // (Le parachute, plus petit pour la rampe ; et à quelle hauteur de la charge il s'attache)
    const [e, attache] = rampe ? [0.6, 1.5] : [1, HAUT];
    this.une('avion', 0, () => (monde.son('avion', la), rampe ? monde.dire('LA RAMPE ARRIVE', 'L’avion revient avec ta petite rampe mobile…') : monde.dire('LIVRAISON SPÉCIALE', 'Un avion arrive avec un gros colis…')));
    if (rampe && t < LACHE) monde.porter(-1);
    avion.visible = !!this.quoi && t < DUREE.colis;
    const y = la.y + 42 * (t - LACHE - 0.15);
    avion.position.set(la.x, y, CIEL + 5 + 0.25 * Math.max(0, t - LACHE) ** 2);
    avion.rotation.set(0.05 * Math.sin(t * 1.3), 0, Math.PI / 2);
    this.helices.forEach((h, k) => (h.rotation.x = t * 41 * (k ? -1 : 1)));
    if (t < LACHE) return;
    this.une('lache', LACHE, () => {
      monde.son('lache', la);
      caisse.visible = voile.visible = true;
      this.couvercle.visible = !rampe;
      voile.position.set(0, 0, attache);
      caisse.scale.setScalar(1);
      this.pans.forEach((p) => (p.rotation.x = 0));
    });
    // Elle tombe, puis le parachute la retient ; elle se balance
    const ouvert = lisse(borne((t - LACHE - 0.55) / 0.7));
    this.une('voile', LACHE + 0.6, () => monde.son('voile', la));
    const d = t - LACHE;
    const chute = d < 0.7 ? 4.6 * d * d : 2.25 + ((CIEL - 2.25) * (d - 0.7)) / (POSE - LACHE - 0.7);
    const z = Math.max(0, CIEL - chute);
    const vol = z > 0 ? 1 : 0;
    const balance = vol * 0.13 * Math.sin(d * 2.1) * Math.min(1, z / 8);
    caisse.position.set(la.x + 6 * balance, la.y - 7 * Math.exp(-2.4 * d) * vol, z);
    caisse.rotation.set(0, balance, 0);
    voile.scale.set(0.12 + 0.88 * ouvert, 0.12 + 0.88 * ouvert, 0.4 + 0.6 * ouvert).multiplyScalar(e);
    if (rampe) monde.porter(z);
    this.une('pose', POSE, () => {
      monde.son('pose', la);
      monde.secouer(1.4);
      for (let k = 0; k < 16; k++) monde.poussiere([la.x + Math.cos(k * 0.4) * 7, la.y + Math.sin(k * 0.4) * 7, 0.4], 18);
    });
    if (t < POSE) return;
    // Posée, elle s'écrase un peu et se redresse ; la voile s'affale à côté
    const p = t - POSE;
    caisse.scale.z = this.faits.has('deplie') ? 1 : 1 - 0.14 * Math.exp(-p * 7) * Math.cos(p * 22);
    const affale = lisse(borne(p / 1.1));
    voile.position.set((rampe ? 8 : -11) * affale, (rampe ? -7 : 5) * affale, attache * (1 - affale) + 0.1);
    voile.scale.set(1 + 0.15 * affale, 1 + 0.15 * affale, Math.max(0.02, 1 - affale)).multiplyScalar(e);
    if (t > POSE + 2.6) voile.visible = false;
    if (rampe) {
      // Elle rebondit une fois sur ses roues, et la voilà
      monde.porter(p < 0.55 ? 2.6 * p * (0.55 - p) * 4 : 0);
      this.une('rebond', POSE + 0.55, () => (monde.son('clac', la), monde.secouer(0.6), monde.poussiere([la.x, la.y, 0.3], 24)));
      this.une('rampe', POSE + 0.9, () => {
        monde.son('ici', la);
        monde.confettis();
        monde.dire('LA RAMPE MOBILE !', 'Accroche-la à une voiture et emmène-la où tu veux');
      });
      return;
    }
    // Clac, clac, clac : les verrous sautent, la caisse tressaute
    for (let k = 0; k < 3; k++) this.une(`c${k}`, POSE + 0.75 + k * 0.24, () => {
      monde.son('clac', la);
      monde.secouer(0.25);
      monde.etincelles([la.x + (k % 2 ? LONG : -LONG), la.y + (k - 1) * LARGE, 3], 18, 7);
    });
    if (t < DEPLIE) {
      if (p > 0.75) caisse.rotation.z = 0.014 * Math.sin(p * 60);
      this.couvercle.position.set(0, 0, HAUT);
      this.couvercle.rotation.set(0, 0, 0);
      return;
    }
    caisse.rotation.z = 0;
    this.une('deplie', DEPLIE, () => {
      monde.son('deplie', la);
      monde.livrer(this.gros);
      monde.secouer(0.8);
      monde.confettis();
      if (this.gros) monde.dire('LE GROS BULLDOZER !', 'Deux fois plus large : il ramasse tout sur son passage');
      else monde.dire('LE BULLDOZER !', 'Il pousse les débris de la tour dans le trou');
    });
    const q = t - DEPLIE;
    this.pans.forEach((c, k) => {
      const u = borne((q - 0.07 * k) / 0.95);
      c.rotation.x = (-Math.PI / 2) * rebond(u) * 0.995;
      this.une(`s${k}`, DEPLIE + 0.07 * k + 0.57, () => {
        const a = (k * Math.PI) / 2;
        monde.son('clac', la);
        monde.secouer(0.55);
        for (const e of [-3, 0, 3]) monde.poussiere([la.x + Math.cos(a) * (LONG + HAUT * 0.8) - Math.sin(a) * e, la.y + Math.sin(a) * (LARGE + HAUT * 0.8) + Math.cos(a) * e, 0.3], 14);
      });
    });
    // Le couvercle saute en l'air et retombe plus loin
    this.couvercle.position.set(9 * q, -13 * q, Math.max(0.14, HAUT + 17 * q - 8 * q * q));
    this.couvercle.rotation.set(this.couvercle.position.z > 0.2 ? q * 4.2 : 0, this.couvercle.position.z > 0.2 ? q * 2 : 0, 0);
    if (q > 2.6) this.couvercle.position.set(9 * 2.45, -13 * 2.45, 0.14);
    this.une('corne', DEPLIE + 1.6, () => monde.son('corne', la));
    // Bien plus tard, les planches s'enfoncent et disparaissent
    if (t > RANGE) caisse.position.z = -(t - RANGE) * 0.3;
    if (t > RANGE + 2) {
      caisse.visible = false;
      this.restes = false;
    }
    void dt;
  }
}
