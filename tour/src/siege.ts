// Le siège de « Spécial château » : les archers des tours (normaux, de feu, de glace), leurs flèches, les rampes qui
// cassent bloc par bloc, les vagues de cavaliers, et la bannière du camp qu'ils viennent parfois brûler. L'hôte décide (qui tire, qui meurt, où courent les chevaux) ; chacun dessine, et celui qui
// conduit une voiture compte lui-même les flèches qu'elle reçoit : ce qu'il a esquivé chez lui est esquivé.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARCHERS, ARCHERS_MAX, BOIS, EMBUSCADE, FORT, POSTE, rangDe, RONDE, type Trait, TRAITS } from './batiments.ts';
import { BANNIERE, LIMITE, PLAINE, REMISE } from './carte.ts';
import { CHATEAU } from './jeu.ts';
import type { Archers, Cavaliers } from './cavalier.ts';
import { CIBLES, type Flammes } from './effets.ts';
import { RAMPE, Remorque, type Rampe } from './engins.ts';
import { vagueDeGel } from './forces.ts';
import { LEURRE } from './equipement.ts';
import { type City, voxelAt } from './moteur/world.ts';
import { dansLaRiviere, RIVIERE, rive } from './riviere.ts';
import { BELIER_I, BULL_I, ENGINS, GENRES, GROS_BULL_I, GRUE_I, type Parc, VOITURES } from './parc.ts';
import type { Message } from './reseau.ts';
import { PLANTES } from './nature.ts';
import { pencher } from './penche.ts';
import { color, normalView, positionViewDirection } from 'three/tsl';
import { TROU } from './trou.ts';
import { Voiture } from './conduite.ts';
import { abrite, MECA } from './deux.ts';
import { type MondeTroupe, Troupe } from './troupe.ts';
import { combien, type Ennemi, ENSEMBLE, PAUSE, REGLAGE, vague, viePour } from './vagues.ts';
import type { Bulldozer } from './engins.ts';

/** Les tours seules, que les cavaliers contournent : [x, y, rayon]. */
const PILIERS: number[][] = [];
const piliers = () => [...BOIS.map(({ x, y }) => [x, y, 9]), ...(CHATEAU ? [] : RONDE.map(([x, y]) => [x, y, 9])), ...PLANTES.filter((p) => p.sorte !== 2).map((p) => [p.x, p.y, 3.5])];

/** Leur portée (m) sur les voitures et sur les rampes ; le temps entre deux flèches (s) ; la vitesse d'une flèche (m/s) ; ce
 * qu'elle blesse ; le temps de bander l'arc (s) : on voit la pointe s'allumer, on entend la corde, on peut esquiver. */
/** Une mini-rampe détruite revient au camp après ce temps (s). */
export const RETOUR = 20;
/** Au « Jeu du château », les archers visent aussi le bulldozer : aux voitures de les écarter. */
const AVEC_BULL = CHATEAU ? [...CIBLES, BULL_I, GROS_BULL_I] : [...CIBLES, BULL_I];
export const TIR = { voiture: 105, rampe: 78, recharge: CHATEAU ? 2.3 : 3, vitesse: 62, blesse: CHATEAU ? 0.022 : 0.05, bull: CHATEAU ? 0.01 : 0.02, apied: 60, belier: 0.03, elan: 0.5 } as const;
/** Ce que les flèches font à la voiture-bélier selon le nombre de joueurs : seul, on ne peut pas l'escorter. */
const ESCORTE = [0.22, 0.22, 0.55, 0.8, 1, 1.1];
/** Au « Jeu du château », ce que fait une flèche selon le nombre de joueurs : seul, on les prend toutes. */
const PLUIE = CHATEAU ? [0.5, 0.5, 0.75, 0.95, 1.05, 1.1, 1.15] : [1, 1, 1, 1, 1, 1, 1];
/** Les vagues : la première (s), puis combien de temps après ; leur vitesse (m/s) ; au plus ; une sur `camp` vise la bannière. */
const HORDE = { premiere: [35, 50], apres: [38, 62], vitesse: [9, 14], max: 36, camp: 3 } as const;
const TRAIT_N: Trait[] = ['normal', 'feu', 'glace'];
const hasard = ([a, b]: readonly [number, number] | readonly number[]) => a + Math.random() * (b - a);
const FLECHES = 420;
/** Les charrettes d'archers, à partir de la phase 3 : tous les combien (s), leur allure (m/s), à quelle distance elles tournent (m), leurs archers, le temps entre deux flèches (s). */
const CHAR = { apres: [26, 44], vitesse: 11.5, loin: [26, 46], archers: 3, recharge: 2.2, max: 4 } as const;
/** Combien on peut en dessiner, et combien de chevaux : L'arène en fait venir plus que les niveaux. */
const CHARS = Math.max(CHAR.max, ENSEMBLE.char);
const MONTURES = Math.max(HORDE.max, ENSEMBLE.cavalier) + 2 * CHARS;
/** Où se tiennent ses archers, et ses deux chevaux (m, devant son milieu). */
const BANCS = [[0.75, 0], [-0.55, 0.5], [-0.55, -0.5]] as const;
/** (« Le jeu du château » : un seul cheval, entre deux brancards.) */
const CHEVAUX: readonly (readonly [number, number])[] = CHATEAU ? [[4.3, 0]] : [[4.3, 0.85], [4.3, -0.85]];
const G = 9.81;
/** La tour de chaque archer : son rang dans penche.ts (0 : ce qui ne penche pas). */
const RANGS: number[] = [];
/** « Le jeu du château » : les premières vagues, plus petites et plus rares. */
const PETITE_HORDE = { premiere: [50, 65], apres: [55, 80], base: 4, max: 9 } as const;

export interface MondeSiege {
  city(): City;
  parc: Parc;
  hote(): boolean;
  joueurs(): number;
  conduit(i: number): boolean;
  maitre(i: number): boolean;
  /** À tous les autres. */
  envoyer(m: Message): void;
  /** L'engin (ou le joueur) `i` perd `d` de sa santé (0 à 1). */
  blesser(i: number, d: number, par: Trait | 'cavalier'): void;
  /** Le dernier archer est tombé. */
  ouvert(): void;
  annoncer(t: string): void;
  son: { corde(d: number, trait: Trait): void; fleche(d: number, trait: Trait): void; pique(d: number, metal: boolean, trait: Trait): void; corne(n: number, camp: boolean): void; sabots(d: number, n: number): void; };
  /** Une vague sort (chez tous) ; elle a été repoussée ; la bannière prend un coup ; elle est tombée. */
  vague(n: number, numero: number, camp: boolean): void;
  /** Une charrette d'archers sort ; elle encaisse un choc, ou vole en éclats. */
  charrette(): void;
  bris(at: THREE.Vector3, fin: boolean): void;
  repoussee(): void;
  banniere(vie: number): void;
  perdu(): void;
  /** La lame d'un bulldozer arrête une flèche. */
  paree(at: THREE.Vector3): void;
  /** Une flèche se plante dans l'engin `i`. */
  plante(i: number, trait: Trait): void;
  /** Le bouclier de l'engin `i` est levé ; il arrête une flèche. */
  protege(i: number): boolean;
  pare(i: number, at: THREE.Vector3): void;
  /** Le mode triche : le camp ne craint rien. */
  triche(): boolean;
  /** Un bloc de la rampe `k` saute (`fin` : c'était le dernier). */
  rampe(k: number, at: number[], fin: boolean): void;
  /** Une mini-rampe détruite est de retour. */
  revenue(at: THREE.Vector3): void;
  poussiere(at: number[], force: number): void;
  /** (L'arène) La vague `n` commence, avec `q` ennemis ; elle est finie ; et ce que font les soldats à pied (troupe.ts `dire`). */
  manche(n: number, nom: string, dit: string, q: number): void;
  mancheFinie(n: number): void;
  soldat(quoi: number, at: THREE.Vector3, i: number): void;
  /** Un coup de vitesse (m/s) à l'engin `i`. */
  pousser(i: number, vx: number, vy: number): void;
  /** Un cavalier ou un archer meurt ; `v` : l'élan reçu, de l'engin `i` (-1 : aucun). */
  choc(qui: 'cavalier' | 'archer' | 'porteur' | 'costaud', at: THREE.Vector3, cap: number, v: number[], i: number): void;
}
interface Char {
  id: number;
  x: number;
  y: number;
  cap: number;
  vx: number;
  vy: number;
  vie: number;
  sens: number;
  pas: number;
  recharge: number;
  touche: number;
  /** Pris dans une zone de gel jusque-là. */
  gele?: number;
}
interface Cavalier {
  /** (Le mode expert) Les chocs qu'il encaisse encore, et le dernier reçu (s). */
  vie?: number;
  touche?: number;
  id: number;
  x: number;
  y: number;
  cap: number;
  /** Où il est dessiné, et sa foulée. */
  vx: number;
  vy: number;
  pas: number;
  frappe: number;
  /** Son allure, par quel côté il contourne le château, et ce qu'il attaque (0 : rampes, puis grue, puis joueurs ; 3 : la bannière). */
  vit: number;
  sens: number;
  gout: number;
  /** De combien il s'écarte de la ligne droite (m) : ils chargent de front, pas en file. */
  ecart: number;
  gele?: number;
}

const peindre = (g: THREE.BufferGeometry, couleur: number): THREE.BufferGeometry => {
  const c = new THREE.Color(couleur);
  const n = g.attributes.position.count;
  const l = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) l.set([c.r, c.g, c.b], 3 * k);
  g.setAttribute('color', new THREE.BufferAttribute(l, 3));
  g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
};
const boite = (l: number, w: number, h: number, c: number, x: number, y: number, z: number, ry = 0) => peindre(new THREE.BoxGeometry(l, w, h).rotateY(ry).translate(x, y, z), c);
/** La même forme, le rouge de sa tunique changé en `habit` : on reconnaît de loin les archers de feu et de glace. */
function rhabiller(g: THREE.BufferGeometry, habit: number): THREE.BufferGeometry {
  const n = g.clone();
  const c = n.attributes.color;
  const [h, l] = [new THREE.Color(habit), new THREE.Color()];
  for (let k = 0; k < c.count; k++) {
    l.fromBufferAttribute(c as THREE.BufferAttribute, k);
    if (l.r > 0.08 && l.r > 3.4 * l.g && l.r > 3.4 * l.b) c.setXYZ(k, h.r * l.r * 2.4, h.g * l.r * 2.4, h.b * l.r * 2.4);
  }
  return n;
}
/** La charrette (m) : un plateau de planches, des ridelles, un timon ; ses roues à part, elles tournent. */
const charrette = () => mergeGeometries([
  boite(3.4, 2, 0.14, 0x7a5230, 0, 0, 0.95),
  ...[-1, 1].flatMap((s) => [boite(3.4, 0.09, 0.2, 0x5a3a20, 0, s * 1, 1.25), boite(3.4, 0.09, 0.2, 0x8a6238, 0, s * 1, 1.6), ...[-1.5, 0, 1.5].map((x) => boite(0.12, 0.12, 0.85, 0x452b16, x, s * 1, 1.35)), boite(1.2, 0.05, 0.9, 0xa8231c, 0.9, s * 1.07, 1.4)]),
  boite(0.09, 2, 0.7, 0x5a3a20, -1.68, 0, 1.35), boite(0.1, 2.5, 0.12, 0x30343a, -0.1, 0, 0.72), 
  ...(CHATEAU ? [-0.62, 0.62].map((y) => boite(4, 0.11, 0.11, 0x452b16, 3.6, y, 0.98)) : [boite(4.2, 0.13, 0.13, 0x452b16, 3.6, 0, 0.95)]), boite(0.1, 2.2, 0.1, 0x452b16, 2.4, 0, 0.98),
])!;
const roue = () => mergeGeometries([peindre(new THREE.TorusGeometry(0.62, 0.09, 6, 20).rotateX(Math.PI / 2), 0x452b16), ...[0, 1, 2, 3].map((k) => boite(1.2, 0.07, 0.08, 0x8a6238, 0, 0, 0, (k * Math.PI) / 4)), boite(0.24, 0.26, 0.24, 0x30343a, 0, 0, 0)])!;
export const fleche = () => mergeGeometries([boite(1.5, 0.05, 0.05, 0xb98a55, -0.6, 0, 0), boite(0.24, 0.1, 0.1, 0x30343a, 0.22, 0, 0), boite(0.34, 0.02, 0.2, 0xf4f0e6, -1.2, 0, 0), boite(0.34, 0.2, 0.02, 0xd0281c, -1.2, 0, 0)])!;

export class Siege {
  readonly object = new THREE.Group();
  actif = false;
  /** 1 : debout. */
  readonly vivants = new Uint8Array(ARCHERS_MAX);
  cavaliers: Cavalier[] = [];
  chars: Char[] = [];
  /** La phase de l'assaut (1 à 5) : les charrettes sortent à partir de la troisième. */
  phase = 1;
  private prochainChar = 0;
  /** « Le jeu du château » : les charrettes du plan sortent (après leur scène). */
  roulent = false;
  private readonly iChars: THREE.InstancedMesh;
  private readonly iRoues: THREE.InstancedMesh;
  private monde: MondeSiege;
  /** « L'arène » : ses ennemis à pied ; la vague en cours, ce qu'il en reste à sortir, par quelles portes ; et quand vient la suivante (s). */
  readonly troupe: Troupe;
  manche = { en: false, total: 0, reste: 0, suite: 0 };
  private aSortir: Ennemi[] = [];
  private portes: [number, number][] = [];
  private quandSort = 0;
  private debutManche = 0;
  private readonly recharges = new Float32Array(ARCHERS_MAX);
  private readonly caps = new Float32Array(ARCHERS_MAX);
  private temps = 0;
  /** Les zones de gel ; et jusqu'à quand chaque archer est figé. */
  private gels: { x: number; y: number; r: number; debut: number; fin: number; la: { x: number; y: number; r: number }[] }[] = [];
  private readonly fige = new Float32Array(ARCHERS_MAX).fill(-9);
  private prochaine = 0;
  /** (Hôte) La suite d'une horde : quand, combien. */
  private renforts: [number, number][] = [];
  private numero = 0;
  private quandEnvoi = 0;
  private quandRepare = 0;
  private quandSabots = 0;
  private aTirer: number[][] = [];
  /** Les flèches : d'où, vitesse, partie quand, arrive quand, sur quoi (0, 1 : une voiture ; 10, 11 : une rampe). */
  private readonly vols = Array.from({ length: FLECHES }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), t0: -99, t1: -99, fini: true, cible: -1, bloc: 0, trait: 0, siffle: true }));
  private flecheSuivante = 0;
  /** Quand chaque archer lâchera sa flèche (l'arc se bande, la pointe s'allume). */
  private readonly lache = new Float32Array(ARCHERS_MAX).fill(-9);
  /** Ce qui brûle par terre ou sur une rampe : où, jusqu'à quand. */
  private feux: { p: THREE.Vector3; t: number; s: number }[] = [];
  /** (Hôte) Les rampes qui brûlent : laquelle, le prochain bloc (s), combien encore. */
  private brulis: { k: number; t: number; n: number }[] = [];
  /** La vie de la bannière (0 à 1), la vague en cours, et si elle vise le camp. */
  banniere = 1;
  vague = 0;
  camp = false;
  private quandCoup = -99;
  /** Le roi court : plus de vagues. */
  paix = false;
  private readonly blocsVus: number[] = [];
  private readonly iArchers: THREE.InstancedMesh[];
  private readonly iPointes: THREE.InstancedMesh;
  /** Une par pose du galop. */
  private readonly iMontures: THREE.InstancedMesh[];
  private readonly iFleches: THREE.InstancedMesh;

  constructor(monde: MondeSiege, modele: Cavaliers, archers: Archers) {
    this.monde = monde;
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
    // Les ennemis rougeoient, surtout sur les bords : on les voit de loin, dans l'herbe comme sur les tours
    const vif = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.75 });
    const bord = normalView.dot(positionViewDirection).clamp(0, 1).oneMinus().pow(1.6);
    vif.emissiveNode = color(0xff1a08).mul(bord.mul(1.5).add(0.16));
    const lot = (g: THREE.BufferGeometry, n: number, ombre = true, ennemi = false) => {
      const i = new THREE.InstancedMesh(g, ennemi && CHATEAU ? vif : m, n);
      i.frustumCulled = false;
      i.castShadow = ombre;
      i.receiveShadow = true;
      i.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.object.add(i);
      return i;
    };
    this.iArchers = [archers.corps, rhabiller(archers.corps, 0xff6a10), rhabiller(archers.corps, 0x2fa8ff)].map((g) => lot(g, ARCHERS_MAX + CHARS * CHAR.archers, true, true));
    this.iChars = lot(charrette(), CHARS);
    this.iRoues = lot(roue(), CHARS * 2);
    this.iPointes = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), ARCHERS_MAX + FLECHES);
    this.iPointes.frustumCulled = false;
    this.iPointes.setColorAt(0, new THREE.Color());
    this.object.add(this.iPointes);
    this.iMontures = modele.galop.map((g) => lot(g, MONTURES, true, true));
    for (const i of this.iMontures) i.setColorAt(0, new THREE.Color());
    this.iFleches = lot(fleche(), FLECHES, false);
    this.iFleches.setColorAt(0, new THREE.Color(1, 1, 1));
    const troupe: MondeTroupe = {
      parc: monde.parc,
      proies: () => this.proies(),
      longer: (x, y, bx, by, cote) => this.longer(x, y, bx, by, cote),
      tirer: (x, y, cap, i) => {
        const at = this.devancer(i, x, y, 0);
        const tir = [-1, ...[at.x, at.y, at.z].map((v) => Math.round(v * 10) / 10), i, 0, Math.round((x + Math.cos(cap) * 0.4) * 10) / 10, Math.round((y + Math.sin(cap) * 0.4) * 10) / 10, 0];
        if (monde.joueurs() > 1) this.aTirer.push(tir);
        this.lancer(tir);
      },
      blesser: (i, d) => monde.blesser(i, d, 'cavalier'),
      pousser: (i, vx, vy) => monde.pousser(i, vx, vy),
      dire: (k, x, y, i) => {
        monde.envoyer({ t: 'soldat', k, x, y, i });
        monde.soldat(k, new THREE.Vector3(x, y, 1.2), i);
      },
      tuer: (id, v, i) => {
        monde.envoyer({ t: 'mort', q: 's', k: id, v, i });
        this.coucher(id, v, i);
      },
    };
    this.troupe = new Troupe(troupe, archers, boite, rhabiller, (g, n) => lot(g, CHATEAU ? n : 1, true, true));
    this.object.visible = false;
  }

  installer(actif: boolean): void {
    this.actif = this.object.visible = actif;
    this.vivants.fill(0).fill(actif ? 1 : 0, 0, ARCHERS.length);
    POSTE.forEach((p, k) => p === EMBUSCADE && (this.vivants[k] = 0));
    PILIERS.splice(0, PILIERS.length, ...piliers());
    RANGS.splice(0, RANGS.length, ...POSTE.map(rangDe));
    this.lache.fill(-9);
    this.gels = [];
    this.fige.fill(-9);
    this.feux = [];
    this.brulis = [];
    this.banniere = 1;
    this.vague = 0;
    this.camp = this.paix = false;
    this.quandCoup = -99;
    this.cavaliers = [];
    this.chars = [];
    this.troupe.vider();
    this.aSortir = [];
    this.manche = { en: false, total: 0, reste: 0, suite: PAUSE.premiere };
    this.phase = 1;
    this.roulent = false;
    this.prochainChar = 0;
    this.aTirer.length = this.renforts.length = 0;
    this.temps = this.quandEnvoi = this.quandRepare = 0;
    // (Au « Jeu du château », des cavaliers seulement là où le plan en met)
    this.prochaine = PLAINE.plan?.arene ? Infinity : !PLAINE.plan ? hasard(HORDE.premiere) : PLAINE.plan.cavaliers && !PLAINE.plan.etapes.includes('cavaliers') ? hasard(PETITE_HORDE.premiere) : Infinity;
    for (const v of this.vols) Object.assign(v, { t0: -99, t1: -99, fini: true });
    ARCHERS.forEach(([x, y], k) => {
      this.recharges[k] = 1 + Math.random() * TIR.recharge;
      this.caps[k] = Math.atan2(y - FORT.y, x - FORT.x);
    });
    this.rampes.forEach((r, k) => (r.blocs = this.blocsVus[k] = 0xffffffff));
    for (const r of this.monde.parc.remorques) r.retour = -1;
  }
  /** Une rampe permanente du plan : rien ne la détruit, personne ne la vise. */
  private permanente(k: number): boolean {
    return !!PLAINE.plan && k < this.monde.parc.rampes.length;
  }
  /** Tout ce qu'ils peuvent casser : les grandes rampes, puis les remorques mini-rampes. */
  private get rampes(): Rampe[] {
    const { parc } = this.monde;
    return [...parc.rampes, ...parc.remorques];
  }
  /** Ceux qui sont encore debout, pour les flèches et la minicarte. */
  ennemis(): { x: number; y: number; z: number; gros?: boolean }[] {
    const l: { x: number; y: number; z: number; gros?: boolean }[] = this.cavaliers.map((c) => ({ x: c.x, y: c.y, z: 0 }));
    for (const c of this.chars) l.push({ x: c.x, y: c.y, z: 0, gros: true });
    for (const c of this.troupe.soldats) l.push({ x: c.x, y: c.y, z: 0, gros: c.s === 2 });
    ARCHERS.forEach(([x, y, z], k) => this.vivants[k] && l.push({ x, y, z }));
    return l;
  }
  /** (Hôte) La glace éclate : ceux qu'elle tenait dans ces ronds meurent avec. */
  eclater(la: { x: number; y: number; r: number }[]): void {
    const dans = (x: number, y: number) => la.some((g) => Math.hypot(x - g.x, y - g.y) < g.r);
    const v = () => [(Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, 4];
    for (const c of [...this.cavaliers]) if (dans(c.x, c.y)) this.abattre(c, v(), -1);
    for (const c of [...this.chars]) if (dans(c.x, c.y)) {
      const q = { t: 'bris', k: c.id, n: 0, v: v(), i: -1 };
      this.monde.envoyer(q);
      this.briser(q);
    }
    this.troupe.eclater(dans);
    ARCHERS.forEach(([x, y], k) => this.vivants[k] && dans(x, y) && this.tuer(k, v(), -1));
  }
  /** Une zone de gel (et les tours qu'elle prend) fige tout ce qu'elle touche, `duree` s. Rend combien d'ennemis. */
  geler(la: { x: number; y: number; r: number }[], duree: number): number {
    const fin = this.temps + duree;
    // (La vague fige chacun en passant, et ceux qui entrent dans la zone après : givrer())
    this.gels.push({ ...la[0], debut: this.temps, fin, la });
    const dans = (x: number, y: number) => la.some((g) => Math.hypot(x - g.x, y - g.y) < g.r);
    let n = [...this.cavaliers, ...this.chars].filter((c) => Math.hypot(c.x - la[0].x, c.y - la[0].y) < la[0].r).length + this.troupe.soldats.filter((c) => Math.hypot(c.x - la[0].x, c.y - la[0].y) < la[0].r).length;
    ARCHERS.forEach(([x, y], k) => this.vivants[k] && dans(x, y) && n++);
    return n;
  }
  /** La vague de glace avance : tout ce qu'elle a dépassé est figé jusqu'à la fin. */
  private givrer(): void {
    this.gels = this.gels.filter((g) => g.fin > this.temps);
    for (const g of this.gels) {
      const r = g.r * vagueDeGel(this.temps - g.debut);
      for (const c of [...this.cavaliers, ...this.chars]) if (Math.hypot(c.x - g.x, c.y - g.y) < r) c.gele = g.fin;
      this.troupe.geler(g.x, g.y, r, g.fin - this.temps);
      ARCHERS.forEach(([x, y], k) => {
        if (this.vivants[k] && this.fige[k] < g.fin && Math.min(g.r, Math.hypot(x - g.x, y - g.y)) <= r && g.la.some((o) => Math.hypot(x - o.x, y - o.y) < o.r)) this.fige[k] = g.fin;
      });
    }
  }
  /** Les ennemis figés, pour dessiner leur bloc de glace. */
  geles(): { x: number; y: number; z: number; gros: number }[] {
    const l = [...this.cavaliers.filter((c) => this.estGele(c)).map((c) => ({ x: c.x, y: c.y, z: 0, gros: 1.7 })), ...this.chars.filter((c) => this.estGele(c)).map((c) => ({ x: c.x, y: c.y, z: 0, gros: 2.4 })), ...this.troupe.soldats.filter((c) => this.troupe.estGele(c)).map((c) => ({ x: c.x, y: c.y, z: 0, gros: c.s === 2 ? 2.4 : 1 }))];
    ARCHERS.forEach(([x, y, z], k) => this.vivants[k] && this.fige[k] > this.temps && l.push({ x, y, z, gros: 1 }));
    return l;
  }
  private estGele(c: { gele?: number }): boolean {
    return (c.gele ?? -1) > this.temps;
  }
  /** L'heure du siège (s). */
  get heure(): number {
    return this.temps;
  }
  get archers(): number {
    return this.vivants.reduce((a, b) => a + b, 0);
  }

  // ---------------------------------------------------------------- le temps qui passe
  pas(dt: number): void {
    if (!this.actif) return;
    this.temps += dt;
    this.givrer();
    if (PLAINE.plan?.arene) this.troupe.avancer(dt, this.monde.hote());
    this.voler();
    this.galoper(dt);
    this.brulerEngins(dt);
    this.suivreRampes();
    this.revenir(dt);
    if (!this.monde.hote()) return;
    this.tomber();
    if (!this.paix) this.viser(dt);
    this.mener(dt);
    this.atteler(dt);
    if (PLAINE.plan?.arene && !this.paix) {
      this.troupe.mener(dt);
      this.mancher(PLAINE.plan.arene.portes);
    }
    const t = this.temps;
    // La bannière se répare toute seule quand plus personne ne la touche
    if (this.banniere > 0 && this.banniere < 1 && t - this.quandCoup > 6) this.banniere = Math.min(1, this.banniere + dt * 0.012);
    this.brulis = this.brulis.filter((f) => {
      if (t < f.t) return true;
      f.t = t + 1.1;
      const { blocs } = this.rampes[f.k];
      const la = Array.from({ length: 32 }, (_, b) => b).filter((b) => (blocs >>> b) & 1);
      if (la.length) this.casser(f.k, la[Math.floor(Math.random() * la.length)]);
      return --f.n > 0;
    });
    if (t - this.quandRepare > 0.25) {
      this.quandRepare = t;
      // Pendue à la grue, la rampe se reconstruit toute seule
      const k = this.monde.parc.grue.tient;
      if (k >= 0) this.reparer(k, 2);
      // Ramenée au camp, une remorque se répare aussi, sauf avec des cavaliers autour
      this.monde.parc.remorques.forEach((r, n) => {
        const [x, y] = REMISE[n];
        if (r.blocs && Math.hypot(r.position.x - x, r.position.y - y) < 24 && !this.cavaliers.some((c) => Math.hypot(c.x - r.position.x, c.y - r.position.y) < 15)) this.reparer(this.monde.parc.rampes.length + n, 1);
      });
    }
    if (t - this.quandEnvoi > (this.cavaliers.length + this.chars.length + this.troupe.soldats.length ? 0.1 : 0.4)) {
      this.quandEnvoi = t;
      const dix = (v: number) => Math.round(v * 100) / 100;
      this.monde.envoyer({ t: 'siege', a: this.etat(), r: this.rampes.map((r) => r.blocs), b: Math.round(this.banniere * 1000) / 1000, w: this.vague, c: this.cavaliers.map((c) => [c.id, dix(c.x), dix(c.y), dix(c.cap)]), h: this.chars.map((c) => [c.id, dix(c.x), dix(c.y), dix(c.cap), c.vie]), ...(PLAINE.plan?.arene ? { f: this.troupe.etat(), m: [this.manche.en ? 1 : 0, this.manche.total, this.manche.reste, dix(Math.min(9999, this.manche.suite - t))] } : {}) });
    }
    if (this.aTirer.length && t % 0.12 < dt) this.monde.envoyer({ t: 'tirs', l: this.aTirer.splice(0) });
  }

  /** Une mini-rampe détruite revient toute seule au camp : chacun compte, l'hôte la remet debout. */
  private revenir(dt: number): void {
    const { parc } = this.monde;
    parc.remorques.forEach((r, n) => {
      if (r.blocs) {
        if (r.retour >= 0) this.monde.revenue(r.position);
        r.retour = -1;
        return;
      }
      if (Math.abs(r.position.x) > 600) return;
      const la = REMISE[n];
      if (r.retour < 0) {
        r.retour = RETOUR;
        parc.atteler(n, -1);
        r.place(...la);
      }
      r.retour = Math.max(0, r.retour - dt);
      // (Jamais sous une voiture ou une autre remorque : elle attend que la place soit libre)
      const pris = [...parc.tous.filter((_, i) => i < ENGINS && !parc.etats[i].mort), ...parc.remorques.filter((o) => o !== r && o.blocs)].some((o) => Math.hypot(o.position.x - la[0], o.position.y - la[1]) < 6);
      if (!r.retour && !pris && this.monde.hote()) r.blocs = 0xffffffff;
    });
  }

  /** (Hôte) Un archer meurt si une voiture passe sur lui, ou si sa tour ne le porte plus. */
  private tomber(): void {
    const { parc } = this.monde;
    const city = this.monde.city();
    ARCHERS.forEach(([x, y, z], k) => {
      if (!this.vivants[k]) return;
      const apied = POSTE[k] < 0;
      for (const [i, c] of parc.voitures.entries()) {
        if (parc.etats[i].garee > 1 || parc.etats[i].mort || Math.abs(c.position.z - z) > 2.6 || Math.hypot(c.position.x - x, c.position.y - y) > 2.7) continue;
        return this.tuer(k, [c.velocity.x, c.velocity.y, 2.5], i);
      }
      // Le bulldozer aussi, avec toute sa largeur
      for (const [n, b] of parc.bulls.entries()) {
        const i = BULL_I + n;
        if (parc.etats[i].mort || !b.object.visible || Math.abs(b.position.z - z) > 2.6 || b.velocity.length() < 0.5) continue;
        const [r0, r1, l] = parc.emprise(i);
        const [cs, sn, dx, dy] = [Math.cos(b.heading), Math.sin(b.heading), x - b.position.x, y - b.position.y];
        const [u, v] = [dx * cs + dy * sn, -dx * sn + dy * cs];
        if (u > r0 - 0.5 && u < r1 + 0.6 && Math.abs(v) < l + 0.5) return this.tuer(k, [b.velocity.x * 1.5, b.velocity.y * 1.5, 2.5], i);
      }
      if (!apied && voxelAt(city, x, y, z - 0.12) < 0 && voxelAt(city, x, y, z - 0.37) < 0) this.tuer(k, [(x - FORT.x) * 0.08, (y - FORT.y) * 0.08, 2], -1);
    });
  }
  /** Ceux de l'embuscade surgissent (chez tous) : où ils sont. */
  surgir(): [number, number][] {
    const la: [number, number][] = [];
    POSTE.forEach((p, k) => {
      if (p !== EMBUSCADE || this.vivants[k]) return;
      this.vivants[k] = 1;
      this.recharges[k] = 1.5 + Math.random() * 2.5;
      la.push([ARCHERS[k][0], ARCHERS[k][1]]);
    });
    return la;
  }
  /** Combien de l'embuscade sont encore debout. */
  get embusques(): number {
    return POSTE.reduce((n, p, k) => n + (p === EMBUSCADE ? this.vivants[k] : 0), 0);
  }
  private tuer(k: number, v: number[], i: number): void {
    this.monde.envoyer({ t: 'mort', q: 'a', k, v, i });
    this.mourir(k, v, i);
  }
  private mourir(k: number, v: number[], i: number): void {
    if (!this.vivants[k]) return;
    this.vivants[k] = 0;
    const [x, y, z] = ARCHERS[k];
    this.monde.choc('archer', new THREE.Vector3(x, y, z), this.caps[k], v, i);
    const n = this.archers;
    if (n === 0 && !PLAINE.plan?.arene) this.monde.ouvert();
  }
  /** Le sol brûle autour d'un boulet tombé là. */
  embraser(at: THREE.Vector3): void {
    for (let k = 0; k < 9; k++) this.feux.push({ p: new THREE.Vector3(at.x + Math.cos(k * 2.4) * k * 0.7, at.y + Math.sin(k * 2.4) * k * 0.7, 0.1), t: this.temps + 5 + Math.random() * 4, s: 1.6 - 0.09 * k });
  }
  readonly oeil = new THREE.Vector3();

  /** (Hôte) Chaque archer rechargé choisit une voiture à portée, ou une rampe, et tire là où elle sera. */
  private viser(dt: number): void {
    const { parc } = this.monde;
    const leurres = this.leurres();
    const { rampes } = this;
    ARCHERS.forEach(([x, y, z], k) => {
      if (!this.vivants[k] || this.fige[k] > this.temps || (this.recharges[k] -= dt) > 0) return;
      // Un leurre à portée : toutes les flèches sont pour lui
      const l = leurres.filter((i) => Math.hypot(parc.tous[i].position.x - x, parc.tous[i].position.y - y) < TIR.voiture * 1.15);
      const pris = l.length > 0;
      // D'abord les petites rampes à portée, puis les grandes ; de temps en temps, une voiture quand même
      if (!pris && Math.random() < 0.7) {
        const la = rampes.map((r, i) => (r.blocs && !this.permanente(i) && r.position.z < 0.3 && Math.hypot(r.position.x - x, r.position.y - y) < TIR.rampe ? i : -1)).filter((i) => i >= 0);
        const petites = la.filter((i) => rampes[i] instanceof Remorque);
        l.push(...(petites.length ? petites : la).map((i) => 10 + i));
      }
      // (Seule l'embuscade vise le bulldozer ; les archers à pied tirent moins loin que ceux des tours)
      if (!l.length) for (const i of POSTE[k] === EMBUSCADE ? AVEC_BULL : CIBLES) {
        const c = parc.tous[i];
        // (La voiture-bélier fait envie : elle compte double)
        if (!parc.etats[i].mort && this.monde.conduit(i) && !this.couvert(i) && Math.hypot(c.position.x - x, c.position.y - y) < (POSTE[k] < 0 ? TIR.apied : TIR.voiture)) l.push(...(i === BELIER_I ? [i, i] : [i]));
      }
      if (!l.length) return void (this.recharges[k] = 0.3 + Math.random() * 0.4);
      this.recharges[k] = TIR.recharge * (0.75 + Math.random() * 0.5);
      const cible = l[Math.floor(Math.random() * l.length)];
      let at = new THREE.Vector3();
      let bloc = 0;
      if (cible >= 10) {
        const r = rampes[cible - 10];
        const la = Array.from({ length: 32 }, (_, b) => b).filter((b) => (r.blocs >>> b) & 1);
        bloc = la[Math.floor(Math.random() * la.length)];
        at.set(...r.ouBloc(bloc));
        // Tirée par une voiture : là où elle sera
        if (r instanceof Remorque) {
          const T = TIR.elan + Math.hypot(at.x - x, at.y - y, at.z - z) / TIR.vitesse;
          at.x += r.vitesse.x * T;
          at.y += r.vitesse.y * T;
        }
      } else {
        at = this.devancer(cible, x, y, z);
      }
      const tir = [k, ...at.toArray().map((v) => Math.round(v * 10) / 10), cible, bloc];
      if (this.monde.joueurs() > 1) this.aTirer.push(tir);
      this.lancer(tir);
    });
  }
  /** Les voitures qui portent un leurre (même garées). */
  private leurres(): number[] {
    const { parc } = this.monde;
    return parc.equipe.map((q, i) => (q === LEURRE && !parc.etats[i].mort ? i : -1)).filter((i) => i >= 0);
  }
  /** Où sera l'engin `i` quand une flèche partie de là l'atteindra, à peu près. */
  private devancer(i: number, x: number, y: number, z: number): THREE.Vector3 {
    const c = this.monde.parc.tous[i];
    const T = TIR.elan + Math.hypot(c.position.x - x, c.position.y - y, c.position.z - z) / TIR.vitesse;
    const v = c.velocity.length();
    const [e, a] = [(0.6 + v * 0.1) * Math.sqrt(Math.random()), Math.random() * Math.PI * 2];
    return new THREE.Vector3(c.position.x + c.velocity.x * T + Math.cos(a) * e, c.position.y + c.velocity.y * T + Math.sin(a) * e, Math.max(0, c instanceof Voiture && !c.auSol ? c.position.z + c.vz * T - (G / 2) * T * T : c.position.z) + 0.6);
  }
  /** (Hôte) Les charrettes : elles tournent autour de leur proie, à distance, et leurs archers tirent en roulant. */
  private atteler(dt: number): void {
    const { parc } = this.monde;
    const j = this.monde.joueurs();
    if (this.paix) return;
    const plan = PLAINE.plan?.charrettes;
    if ((PLAINE.plan ? this.roulent && plan : this.phase >= 3) && (this.prochainChar -= dt) < 0) {
      this.prochainChar = hasard(plan?.apres ?? CHAR.apres);
      if (this.chars.length < Math.min(CHAR.max, (plan?.max ?? 1) + (plan ? Math.floor(j / 2) : Math.ceil(j / 2)))) this.sortirChar();
    }
    const leurres = this.leurres();
    const proies = leurres.length ? leurres : CIBLES.filter((i) => !parc.etats[i].mort && this.monde.conduit(i));
    for (const c of [...this.chars]) {
      if (this.heurterChar(c) || this.estGele(c)) continue;
      const but = proies.map((i) => ({ i, d: Math.hypot(parc.tous[i].position.x - c.x, parc.tous[i].position.y - c.y) })).sort((a, b) => a.d - b.d)[0];
      const p = but ? parc.tous[but.i].position : new THREE.Vector3(BANNIERE[0] - 60, BANNIERE[1], 0);
      let [dx, dy] = [p.x - c.x, p.y - c.y];
      const d = Math.hypot(dx, dy) || 1;
      // Ni trop près, ni trop loin : entre les deux, elle tourne autour
      const u = Math.max(-1, Math.min(1, (d - CHAR.loin[0]) / (CHAR.loin[1] - CHAR.loin[0]) * 2 - 1));
      const w = Math.sqrt(1 - u * u) * c.sens;
      [dx, dy] = this.longer(c.x, c.y, c.x + (dx * u - dy * w) * (30 / d), c.y + (dy * u + dx * w) * (30 / d), c.sens);
      const veut = Math.atan2(dy, dx);
      const tour = Math.atan2(Math.sin(veut - c.cap), Math.cos(veut - c.cap));
      c.cap += Math.max(-1.7 * dt, Math.min(1.7 * dt, tour));
      c.x += Math.cos(c.cap) * CHAR.vitesse * REGLAGE.vitesse * dt;
      c.y += Math.sin(c.cap) * CHAR.vitesse * REGLAGE.vitesse * dt;
      if (Math.hypot(c.x, c.y) > LIMITE - 12) c.sens = -c.sens;
      c.recharge -= dt * CHAR.archers;
      if (!but || but.d > 80 || c.recharge > 0) continue;
      c.recharge = CHAR.recharge * (0.7 + 0.6 * Math.random());
      const at = this.devancer(but.i, c.x, c.y, 2);
      const tir = [-1, ...[at.x, at.y, at.z].map((v) => Math.round(v * 10) / 10), but.i, 0, ...[c.x + Math.cos(c.cap) * CHAR.vitesse * TIR.elan, c.y + Math.sin(c.cap) * CHAR.vitesse * TIR.elan, 1.2].map((v) => Math.round(v * 10) / 10)];
      if (j > 1) this.aTirer.push(tir);
      this.lancer(tir);
    }
  }
  /** (Hôte) Une charrette sort du château. */
  sortirChar(): void {
    const [x, y] = PLAINE.plan?.cavaliers ?? [FORT.x + 36, FORT.y];
    this.chars.push({ id: ++this.numero, x, y, cap: 0, vx: 0, vy: 0, vie: 2, sens: Math.random() < 0.5 ? -1 : 1, pas: 0, recharge: 3, touche: -9 });
    this.monde.envoyer({ t: 'char' });
    this.monde.charrette();
  }
  /** Les charrettes suivantes viendront toutes seules, la première dans `dans` s. */
  rouler(dans: number): void {
    this.roulent = true;
    this.prochainChar = dans;
  }
  /** Cet engin est caché sous les arbres d'un bosquet : les archers ne le voient pas. */
  couvert(i: number): boolean {
    const { plan } = PLAINE;
    const p = this.monde.parc.tous[i].position;
    return !!plan?.couvert && p.z < 2 && plan.forets.some(([x, y]) => Math.hypot(p.x - x, p.y - y) < 14);
  }
  /** (Hôte) Un engin percute une charrette : lancé, il la réduit en miettes ; sinon il faut s'y reprendre. */
  private heurterChar(c: Char): boolean {
    const { parc } = this.monde;
    for (let i = 0; i < ENGINS; i++) {
      const m = parc.tous[i];
      const v = m.velocity.length();
      if (parc.etats[i].mort || m.position.z > 2.6 || v < 5 || this.temps - c.touche < 0.7) continue;
      const [cs, sn] = [Math.cos(c.cap), Math.sin(c.cap)];
      const [dx, dy] = [m.position.x - c.x, m.position.y - c.y];
      const [a, b] = [dx * cs + dy * sn, Math.abs(-dx * sn + dy * cs)];
      const r = i < VOITURES ? 1.8 : 3.8;
      if (a < -2 - r || a > 5.6 + r || b > 1.2 + r) continue;
      c.touche = this.temps;
      c.vie -= v > 15 ? 2 : 1;
      const q = { t: 'bris', k: c.id, n: c.vie, v: [m.velocity.x, m.velocity.y, 2 + v * 0.08], i };
      this.monde.envoyer(q);
      this.briser(q);
      return c.vie <= 0;
    }
    return false;
  }
  private briser({ k, n, v, i }: { k: number; n: number; v: number[]; i: number }): void {
    const c = this.chars.find((o) => o.id === k);
    if (!c) return;
    c.vie = n;
    const la = (u: number, w: number, z: number) => new THREE.Vector3(c.x + Math.cos(c.cap) * u - Math.sin(c.cap) * w, c.y + Math.sin(c.cap) * u + Math.cos(c.cap) * w, z);
    this.monde.bris(la(0, 0, 1), n <= 0);
    if (n > 0) return;
    this.chars = this.chars.filter((o) => o !== c);
    BANCS.forEach(([u, w], b) => this.monde.choc('archer', la(u, w, 1.1), c.cap, [v[0] * (0.6 + 0.25 * b), v[1] * (0.6 + 0.25 * b), v[2] + 2], i));
    for (const [u, w] of CHEVAUX) this.monde.choc('cavalier', la(u, w, 0), c.cap, v, i);
  }
  private lancer([k, x, y, z, cible, bloc, ...ou]: number[]): void {
    const de = k < 0 ? ou : ARCHERS[k];
    const f = this.vols[this.flecheSuivante++ % FLECHES];
    f.p.set(de[0], de[1], de[2] + 1.7);
    const T = Math.max(0.15, f.p.distanceTo(new THREE.Vector3(x, y, z)) / TIR.vitesse);
    f.v.set((x - f.p.x) / T, (y - f.p.y) / T, (z - f.p.z) / T + (G * T) / 2);
    // L'arc se bande d'abord
    const t0 = this.temps + TIR.elan;
    Object.assign(f, { t0, t1: t0 + T, fini: false, cible, bloc, trait: k < 0 ? 0 : TRAIT_N.indexOf(TRAITS[k]), siffle: false });
    this.monde.son.corde(this.oeil.distanceTo(f.p), k < 0 ? 'normal' : TRAITS[k]);
    if (k < 0) return;
    this.lache[k] = t0;
    this.caps[k] = Math.atan2(y - de[1], x - de[0]);
  }
  /** Les flèches qui arrivent. */
  private voler(): void {
    const { parc } = this.monde;
    for (const f of this.vols) {
      if (f.fini) continue;
      const trait = TRAIT_N[f.trait];
      if (!f.siffle && this.temps >= f.t0) {
        f.siffle = true;
        this.monde.son.fleche(this.oeil.distanceTo(f.p), trait);
      }
      if (this.temps < f.t1) continue;
      f.fini = true;
      const T = f.t1 - f.t0;
      const at = f.p.clone().addScaledVector(f.v, T);
      at.z -= (G / 2) * T * T;
      if (f.cible >= 10) {
        const r = this.rampes[f.cible - 10];
        if (this.monde.hote()) {
          // (Cinquante archers visent la même rampe : un bloc saute de temps en temps, pas à chaque flèche)
          if (this.temps > this.tientJusque[f.cible - 10]) {
            this.tientJusque[f.cible - 10] = this.temps + (r instanceof Remorque ? 0.7 : 1.5);
            this.casser(f.cible - 10, f.bloc);
          }
          if (trait === 'feu' && this.brulis.length < 2) this.brulis.push({ k: f.cible - 10, t: this.temps + 1.1, n: 1 });
        }
        if (trait === 'feu') this.feux.push({ p: at, t: this.temps + 4.5, s: 0.9 });
        if (Math.hypot(r.position.x - at.x, r.position.y - at.y) < 8) {
          this.monde.poussiere(at.toArray(), 3);
          this.monde.son.pique(this.oeil.distanceTo(at), false, trait);
        }
        f.t0 = -99;
        continue;
      }
      // Une lame de bulldozer levée entre l'archer et sa cible
      if (MECA.lame && [BULL_I, GROS_BULL_I].some((b) => parc.existe(b) && !parc.etats[b].mort && Math.hypot(parc.tous[b].position.x - at.x, parc.tous[b].position.y - at.y) < 20 && abrite(parc.tous[b] as Bulldozer, f.p, at))) {
        f.t0 = -99;
        this.monde.son.pique(this.oeil.distanceTo(at) * 0.6, true, trait);
        this.monde.paree(at);
        continue;
      }
      let touche = false;
      for (const i of PLAINE.plan ? AVEC_BULL : CIBLES) {
        const d = at.clone().sub(parc.tous[i].position);
        if (parc.etats[i].mort || Math.hypot(d.x, d.y) > (i === BELIER_I ? 3 : 1.9) || d.z < -0.8 || d.z > (i === BELIER_I ? 4 : 2.4)) continue;
        f.t0 = -99;
        touche = true;
        if (this.monde.protege(i)) {
          this.monde.pare(i, at);
          if (this.monde.maitre(i)) this.monde.blesser(i, TIR.blesse * PLUIE[Math.min(6, this.monde.joueurs())], trait);
          break;
        }
        if (GENRES[i] !== 'bull') this.monde.plante(i, trait);
        this.monde.son.pique(this.oeil.distanceTo(at), true, trait);
        if (this.monde.maitre(i)) this.monde.blesser(i, i === BELIER_I ? TIR.belier * ESCORTE[Math.min(5, this.monde.joueurs())] : (GENRES[i] === 'bull' ? TIR.bull : TIR.blesse) * PLUIE[Math.min(6, this.monde.joueurs())], trait);
        break;
      }
      if (touche) continue;
      // Ratée : celle de feu continue de brûler par terre
      if (trait === 'feu') this.feux.push({ p: at, t: this.temps + 5.5, s: 1 });
      if (this.oeil.distanceTo(at) < 40) this.monde.son.pique(this.oeil.distanceTo(at) * 1.5, false, trait);
    }
  }

  // ---------------------------------------------------------------- l'arène
  /** Les engins et les joueurs à pied qu'on peut attaquer. */
  private proies(): number[] {
    const { parc } = this.monde;
    return parc.tous.map((_, i) => i).filter((i) => this.monde.conduit(i) && !parc.etats[i].mort);
  }
  /** (Hôte) Les vagues sans fin : elles sortent peu à peu, chacune par une porte ou deux, loin des joueurs. */
  private mancher(portes: [number, number][]): void {
    const { manche: m, temps: t } = this;
    m.reste = this.aSortir.length + this.cavaliers.length + this.chars.length + this.troupe.soldats.length;
    const lasse = t - this.debutManche > PAUSE.traine && m.reste <= PAUSE.peu;
    if (m.en && !this.aSortir.length && (!m.reste || lasse)) {
      m.en = false;
      m.suite = t + REGLAGE.pause;
      this.monde.envoyer({ t: 'manche', w: this.vague, fin: 1 });
      this.monde.mancheFinie(this.vague);
    }
    if (!m.en && t > m.suite && (REGLAGE.auto || this.demandee)) {
      this.demandee = false;
      const v = vague(++this.vague, this.monde.joueurs());
      m.en = true;
      m.total = combien(v);
      this.debutManche = t;
      // (Mélangés, mais les cavaliers restent ensemble : ils chargent en ligne)
      const l = Object.entries(v.qui).flatMap(([k, n]) => Array.from({ length: n }, () => k as Ennemi));
      const rang = new Map(l.map((k) => [k, Math.random()]));
      this.aSortir = l.map((k) => [k, k === 'cavalier' ? rang.get(k)! : Math.random()] as const).sort((a, b) => a[1] - b[1]).map(([k]) => k);
      const { parc } = this.monde;
      const loin = (p: [number, number]) => Math.min(...this.proies().map((i) => Math.hypot(parc.tous[i].position.x - p[0], parc.tous[i].position.y - p[1])), 999);
      const libres = portes.filter((p) => loin(p) > 80);
      this.portes = (libres.length > 1 ? libres : [...portes]).sort(() => Math.random() - 0.5).slice(0, this.vague < 4 ? 1 : 2);
      this.monde.envoyer({ t: 'manche', w: this.vague, n: m.total });
      this.monde.manche(this.vague, v.nom, v.dit, m.total);
    }
    if (!this.aSortir.length || t < this.quandSort) return;
    const pris: Record<Ennemi, number> = { archer: this.troupe.compter('archer'), porteur: this.troupe.compter('porteur'), costaud: this.troupe.compter('costaud'), cavalier: this.cavaliers.length, char: this.chars.length };
    const k = this.aSortir.findIndex((e) => pris[e] < ENSEMBLE[e]);
    this.quandSort = t + 0.1;
    if (k < 0) return;
    const [e] = this.aSortir.splice(k, 1);
    const [px, py] = this.portes[this.numero % this.portes.length];
    const cap = Math.atan2(-py, -px);
    const cote = (Math.random() - 0.5) * 26;
    this.naitre(e, px - Math.sin(cap) * cote, py + Math.cos(cap) * cote, cap, cote);
  }
  private naitre(e: Ennemi, x: number, y: number, cap: number, cote: number): void {
    if (e === 'cavalier') this.cavaliers.push({ id: ++this.numero, x, y, cap, vx: 0, vy: 0, pas: Math.random() * 6, frappe: 0, ecart: cote * 0.8, vit: 11 + Math.random() * 3, sens: Math.random() < 0.5 ? -1 : 1, gout: 2, vie: viePour(1) });
    else if (e === 'char') this.chars.push({ id: ++this.numero, x, y, cap, vx: 0, vy: 0, vie: viePour(2), sens: Math.random() < 0.5 ? -1 : 1, pas: 0, recharge: 3, touche: -9 });
    else this.troupe.ajouter(++this.numero, e, x, y);
  }
  /** (Hôte, mode expert) La vague `n` sort tout de suite, à la place de celle qui sortait. */
  private demandee = false;
  lancerVague(n: number): void {
    this.aSortir = [];
    this.vague = n - 1;
    this.demandee = true;
    Object.assign(this.manche, { en: false, suite: this.temps - 1 });
  }
  /** `n` ennemis apparaissent autour de (x, y), tournés vers `cap`. Rend combien : il n'y a pas toujours la place. */
  apparaitre(e: Ennemi, n: number, x: number, y: number, cap: number): number {
    const la = e === 'cavalier' ? this.cavaliers.length : e === 'char' ? this.chars.length : this.troupe.compter(e);
    n = Math.min(n, ENSEMBLE[e] - la);
    const pas = { archer: 3, porteur: 3, cavalier: 3.4, char: 9, costaud: 7 }[e];
    for (let k = 0; k < n; k++) {
      const [u, w] = [Math.floor(k / 10) * pas, ((k % 10) - (Math.min(10, n) - 1) / 2) * pas];
      this.naitre(e, x - Math.cos(cap) * u - Math.sin(cap) * w, y - Math.sin(cap) * u + Math.cos(cap) * w, cap, w);
    }
    return Math.max(0, n);
  }
  /** Plus rien ne sort ; `tous` : ceux qui sont là disparaissent aussi. */
  arreter(tous: boolean): void {
    this.aSortir = [];
    this.demandee = false;
    if (tous) {
      this.cavaliers = [];
      this.chars = [];
      this.troupe.soldats = [];
    }
    Object.assign(this.manche, { en: false, suite: this.temps + REGLAGE.pause });
  }
  /** Un soldat à pied tombe. */
  private coucher(id: number, v: number[], i: number): void {
    const c = this.troupe.retirer(id);
    if (c) this.monde.choc(c.sorte, new THREE.Vector3(c.x, c.y, 0), c.cap, v, i);
  }
  /** Chez tous : la tour `b` se relève, avec ses archers. */
  revivre(b: number): void {
    POSTE.forEach((p, k) => {
      if (p !== b) return;
      this.vivants[k] = 1;
      this.fige[k] = -9;
      this.recharges[k] = 2 + Math.random() * TIR.recharge;
    });
  }

  // ---------------------------------------------------------------- les rampes
  private tientJusque = [0, 0, 0, 0, 0, 0, 0];
  private casser(k: number, bloc: number): void {
    const r = this.rampes[k];
    if (this.permanente(k) || !((r.blocs >>> bloc) & 1)) return;
    r.blocs = (r.blocs & ~(1 << bloc)) >>> 0;
  }
  /** Chez tous : des blocs qui sautent se voient et s'entendent. */
  private suivreRampes(): void {
    this.rampes.forEach((r, k) => {
      const partis = (this.blocsVus[k] & ~r.blocs) >>> 0;
      this.blocsVus[k] = r.blocs;
      if (!partis) return;
      r.tremble = 0.5;
      this.monde.rampe(k, r.ouBloc(31 - Math.clz32(partis)), !r.blocs);
    });
  }
  /** Le feu brûle, la glace fond (chez celui qui conduit) ; un feu par terre prend sur la voiture qui le traverse. */
  private brulerEngins(dt: number): void {
    const { parc } = this.monde;
    this.feux = this.feux.filter((f) => f.t > this.temps);
    for (const i of CIBLES) {
      const e = parc.etats[i];
      if (e.mort || !this.monde.maitre(i)) continue;
      e.gel = Math.max(0, e.gel - dt * (e.gel > 0.05 ? 0.15 : 1));
      const p = parc.tous[i].position;
      if (e.feu < 0.8 && p.z < 1.2 && this.feux.some((f) => Math.hypot(f.p.x - p.x, f.p.y - p.y) < 1.8)) e.feu = 1.2;
      if (e.feu <= 0) continue;
      // (Le feu fait fondre la glace)
      e.gel = Math.max(0, e.gel - dt * 0.25);
      const avant = Math.floor(e.feu * 2);
      e.feu = Math.max(0, e.feu - dt);
      if (Math.floor(e.feu * 2) < avant) this.monde.blesser(i, i === BELIER_I ? 0.006 : 0.012, 'feu');
    }
  }
  /** (Hôte) `n` blocs de la rampe reviennent, du bas vers le haut. */
  reparer(k: number, n: number): void {
    const r = this.rampes[k];
    for (let b = 0; b < 32 && n > 0; b++)
      if (!((r.blocs >>> b) & 1)) {
        r.blocs = (r.blocs | (1 << b)) >>> 0;
        n--;
      }
  }
  /** La rampe abîmée la plus proche d'un joueur à pied, ou -1. */
  aReparer(x: number, y: number): number {
    if (!this.actif) return -1;
    return this.rampes.findIndex((r) => r.blocs !== 0xffffffff && !(r instanceof Remorque && !r.blocs) && r.position.z < 0.3 && Math.hypot(r.position.x - x, r.position.y - y) < RAMPE.long / 2 + 3);
  }

  // ---------------------------------------------------------------- les cavaliers
  /** (Hôte) `n` cavaliers franchissent la porte, serrés ou en désordre ; tous n'ont pas la même idée. */
  private sortir(n: number, camp = this.camp): void {
    n = Math.min(n, HORDE.max - this.cavaliers.length);
    if (n < 1) return;
    const [x0, y0] = PLAINE.plan?.cavaliers ?? [FORT.x + 34, FORT.y];
    // (Au « Jeu du château », sur une seule ligne, épaule contre épaule)
    const large = CHATEAU ? 3.4 + Math.random() * 1.6 : 2.2;
    const [front, serre] = [CHATEAU ? n : 1 + Math.floor(Math.random() * 3), 2.8 + Math.random() * 3];
    const [vit, cote, disperse] = [hasard(HORDE.vitesse), Math.random() < 0.5 ? -1 : 1, Math.random() < 0.45];
    for (let k = 0; k < n; k++) this.cavaliers.push({
      id: ++this.numero, x: x0 - Math.floor(k / front) * serre * (0.8 + Math.random() * 0.4), y: y0 + ((k % front) - (front - 1) / 2) * large + Math.random() - 0.5,
      cap: 0, vx: 0, vy: 0, pas: Math.random() * 6, frappe: 0,
      ecart: CHATEAU ? ((k % front) - (front - 1) / 2) * large * 1.3 : 0,
      vit: vit * (CHATEAU ? 0.96 + Math.random() * 0.08 : 0.88 + Math.random() * 0.24), sens: disperse && Math.random() < 0.5 ? -cote : cote, gout: camp ? 3 : Math.random() < 0.65 ? 0 : 1 + Math.floor(Math.random() * 2),
    });
    this.monde.envoyer({ t: 'horde', n, w: this.vague, camp });
    this.sonner(n, camp);
  }
  /** (Hôte) Les vagues commencent, dans `dans` s. */
  sonnerLaCharge(dans: number): void {
    this.prochaine = Math.min(this.prochaine, this.temps + dans);
  }
  /** (Hôte) La horde sort par la porte, contourne le château et le trou, et charge. */
  private mener(dt: number): void {
    const { parc } = this.monde;
    if (!this.paix && this.temps > this.prochaine && this.cavaliers.length < 5) {
      // Chaque vague est plus grosse que la précédente ; parfois des renforts suivent de près
      const j = this.monde.joueurs();
      const w = ++this.vague;
      this.camp = !CHATEAU && w >= HORDE.camp && w % HORDE.camp === 0;
      const { base, max } = PLAINE.plan?.vagues ?? PETITE_HORDE;
      this.sortir(CHATEAU ? Math.min(max, base + w - 1) + j - 1 : Math.min(HORDE.max, Math.round((3 + 1.2 * w) * (0.85 + 0.15 * j) * (0.9 + Math.random() * 0.25))));
      if (!CHATEAU && w > 3 && Math.random() < 0.4) this.renforts.push([this.temps + 5 + Math.random() * 9, 2 + Math.floor(Math.random() * (2 + w / 2))]);
      this.prochaine = this.temps + hasard(CHATEAU ? (PLAINE.plan?.vagues ?? PETITE_HORDE).apres : HORDE.apres);
    }
    if (this.renforts.length && this.temps > this.renforts[0][0]) this.sortir(this.renforts.shift()![1]);
    // D'abord les rampes (les petites d'abord : elles comptent pour deux fois plus proches), puis la grue, puis les joueurs
    const toutes = this.rampes;
    const rampes = toutes.filter((r, k) => r.blocs && !this.permanente(k) && r.position.z < 0.3 && Math.abs(r.position.x) < 600).map((r) => ({ x: r.position.x, y: r.position.y, rayon: r instanceof Remorque ? 2.8 : 5, rampe: toutes.indexOf(r), i: -1, envie: r instanceof Remorque ? 0.5 : 1 }));
    const engin = (i: number) => ({ x: parc.tous[i].position.x, y: parc.tous[i].position.y, rayon: i >= ENGINS ? 1.6 : i < VOITURES ? 2.8 : 5, rampe: -1, i, envie: 1 });
    const joueurs = parc.tous.map((_, i) => i).filter((i) => i !== GRUE_I && this.monde.conduit(i) && !parc.etats[i].mort && parc.tous[i].position.z < 3);
    const ordre = [rampes, parc.etats[GRUE_I].mort || !parc.existe(GRUE_I) ? [] : [engin(GRUE_I)], joueurs.map(engin)];
    // D'habitude dans l'ordre ; quelques-uns foncent d'abord sur la grue, ou sur les joueurs
    const selon = [[0, 1, 2], [1, 0, 2], [2, 0, 1]].map((o) => ordre[o.find((k) => ordre[k].length) ?? 0]);
    selon.push([{ x: BANNIERE[0], y: BANNIERE[1], rayon: 2.6, rampe: -2, i: -1, envie: 1 }]);
    for (const c of [...this.cavaliers]) {
      if (this.ecrase(c) || this.estGele(c)) continue;
      const buts = selon[c.gout];
      let but = null as (typeof rampes)[number] | null;
      let d = Infinity;
      // (Ils ne traversent pas la rivière : seulement ce qui est de leur côté)
      const cote = rive(c.x, c.y);
      for (const b of RIVIERE.actif ? [...buts, ...ordre.flat()] : buts) {
        if (but && !buts.includes(b)) break;
        if (RIVIERE.actif && rive(b.x, b.y) !== cote) continue;
        const l = Math.hypot(b.x - c.x, b.y - c.y) * b.envie;
        if (l < d) [but, d] = [b, l];
      }
      if (!but) continue;
      d /= but.envie;
      // (Chacun vise à côté du but, à sa place dans la ligne ; ils se resserrent en arrivant)
      const e = (c.ecart * Math.max(0, Math.min(1, (d - 10) / 22))) / Math.max(1, d);
      const [dx, dy] = this.longer(c.x, c.y, but.x - (but.y - c.y) * e, but.y + (but.x - c.x) * e, c.sens);
      // Ils ne se marchent pas dessus
      let [sx, sy] = [0, 0];
      for (const o of this.cavaliers) {
        const l = Math.hypot(c.x - o.x, c.y - o.y);
        if (o !== c && l < 2.6) [sx, sy] = [sx + ((c.x - o.x) / (l + 0.1)) * (2.6 - l), sy + ((c.y - o.y) / (l + 0.1)) * (2.6 - l)];
      }
      let veut = Math.atan2(dy, dx);
      if (RIVIERE.actif) for (const e of [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2]) {
        const a = Math.atan2(dy, dx) + e * c.sens;
        if (dansLaRiviere(c.x + Math.cos(a) * 7, c.y + Math.sin(a) * 7, 1.5)) continue;
        veut = a;
        break;
      }
      const [vieuxX, vieuxY] = [c.x, c.y];
      c.cap += Math.max(-3.2 * dt, Math.min(3.2 * dt, Math.atan2(Math.sin(veut - c.cap), Math.cos(veut - c.cap))));
      const contact = d < but.rayon + 1.6;
      const v = contact ? 0 : c.vit * REGLAGE.vitesse;
      c.x += (Math.cos(c.cap) * v + sx * 4) * dt;
      c.y += (Math.sin(c.cap) * v + sy * 4) * dt;
      if (dansLaRiviere(c.x, c.y, 1.2)) [c.x, c.y] = [vieuxX, vieuxY];
      c.frappe -= dt;
      if (!contact || c.frappe > 0) continue;
      c.frappe = 1.3;
      if (but.rampe >= 0) {
        const { blocs } = toutes[but.rampe];
        const la = Array.from({ length: 32 }, (_, b) => b).filter((b) => (blocs >>> b) & 1);
        if (la.length) this.casser(but.rampe, la[Math.floor(Math.random() * la.length)]);
      } else if (but.rampe === -2) this.frapperBanniere();
      else this.monde.blesser(but.i, but.i >= ENGINS ? 0.34 : 0.035, 'cavalier');
    }
  }
  /** La direction de (x, y) vers (bx, by). Le château, le trou et les tours barrent le chemin : on les longe. */
  private longer(x: number, y: number, bx: number, by: number, cote: number): [number, number] {
    let [dx, dy] = [bx - x, by - y];
    for (const [ox, oy, r0] of [[FORT.x, FORT.y, PLAINE.plan?.arene ? 9 : FORT.demi + 20], ...(PLAINE.plan?.arene?.pierres.map(([a, b]) => [a, b, 9]) ?? []), [TROU.x, TROU.y, TROU.ouvert ? TROU.demi + 4 : 0], ...PILIERS]) {
      const r = Math.min(r0, Math.max(5, Math.hypot(bx - ox, by - oy) - 3));
      const [ux, uy] = [x - ox, y - oy];
      const l = Math.hypot(dx, dy) || 1;
      const t = -(ux * dx + uy * dy) / l;
      if (t <= 0 || t > l) continue;
      const [px, py] = [ux + (dx / l) * t, uy + (dy / l) * t];
      if (Math.hypot(px, py) > r) continue;
      // Pile en face : chacun choisit son côté
      const sens = Math.hypot(px, py) < r * 0.55 ? cote : Math.sign(ux * dy - uy * dx) || 1;
      const loin = Math.hypot(ux, uy) || 1;
      const dehors = Math.max(0, (r + 1.5 - loin) * 0.5);
      [dx, dy] = [((-uy * sens) / loin + (ux / loin) * dehors) * l, ((ux * sens) / loin + (uy / loin) * dehors) * l];
    }
    return [dx, dy];
  }
  private frapperBanniere(): void {
    if (this.banniere <= 0 || this.monde.triche()) return;
    this.quandCoup = this.temps;
    // (Au-delà de huit, ils se gênent : on garde une chance d'arriver)
    this.banniere = Math.max(0, this.banniere - 0.007 * Math.min(1, 8 / this.cavaliers.length));
    this.monde.banniere(this.banniere);
    if (!this.banniere) this.monde.perdu();
  }
  private dire(k: number, x: number, y: number, i: number): void {
    this.monde.envoyer({ t: 'soldat', k, x, y, i });
    this.monde.soldat(k, new THREE.Vector3(x, y, 1.2), i);
  }
  /** (Hôte) Un engin lui roule dessus. */
  private ecrase(c: Cavalier): boolean {
    const { parc } = this.monde;
    for (let i = 0; i < ENGINS; i++) {
      const m = parc.tous[i];
      const v = m.velocity.length();
      if (parc.etats[i].mort || m.position.z > 2.6 || v < (i < VOITURES ? 5 : 1.5)) continue;
      const [cs, sn] = [Math.cos(m.heading), Math.sin(m.heading)];
      const [dx, dy] = [c.x - m.position.x, c.y - m.position.y];
      const [a, b] = [Math.abs(dx * cs + dy * sn), Math.abs(-dx * sn + dy * cs)];
      const [l, w] = { voiture: [3, 1.7], grue: [6, 2.8], bull: i === GROS_BULL_I || !CHATEAU ? [6, 5] : [4, 2.8], belier: [5.4, 2.2], pied: [0, 0] }[GENRES[i]];
      if (a > l || b > w) continue;
      if ((c.vie ?? 1) > 1) {
        if (this.temps - (c.touche ?? -9) < 0.7) continue;
        c.vie!--;
        c.touche = this.temps;
        [c.x, c.y] = [c.x + (m.velocity.x / v) * 3, c.y + (m.velocity.y / v) * 3];
        this.dire(3, c.x, c.y, i);
        continue;
      }
      this.abattre(c, [m.velocity.x, m.velocity.y, 1.6 + v * 0.07], i);
      return true;
    }
    return false;
  }
  private abattre(c: Cavalier, v: number[], i: number): void {
    this.monde.envoyer({ t: 'mort', q: 'c', k: c.id, v, i });
    this.desarconner(c.id, v, i);
  }
  private desarconner(id: number, v: number[], i: number): void {
    const c = this.cavaliers.find((o) => o.id === id);
    if (!c) return;
    this.cavaliers = this.cavaliers.filter((o) => o !== c);
    this.monde.choc('cavalier', new THREE.Vector3(c.x, c.y, 0), c.cap, v, i);
    if (!this.cavaliers.length && !PLAINE.plan?.arene) this.monde.repoussee();
  }
  /** (Hôte) Le coup de pelle d'un joueur à pied désarçonne les cavaliers devant lui. */
  pelle(at: number[], cap: number): void {
    if (!this.actif || !this.monde.hote()) return;
    for (const c of [...this.troupe.soldats]) if (c.s < 2 && Math.hypot(c.x - at[0] - Math.cos(cap) * 1.5, c.y - at[1] - Math.sin(cap) * 1.5) < 2.6) {
      const v = [Math.cos(cap) * 8, Math.sin(cap) * 8, 4];
      this.monde.envoyer({ t: 'mort', q: 's', k: c.id, v, i: -1 });
      this.coucher(c.id, v, -1);
    }
    for (const c of [...this.cavaliers]) if (Math.hypot(c.x - at[0] - Math.cos(cap) * 1.5, c.y - at[1] - Math.sin(cap) * 1.5) < 2.8) this.abattre(c, [Math.cos(cap) * 8, Math.sin(cap) * 8, 4], -1);
  }
  private sonner(n: number, camp: boolean): void {
    this.camp = camp;
    this.monde.son.corne(n, camp);
    this.monde.vague(n, this.vague, camp);
  }
  /** Chez tous : ils avancent entre deux messages, et on les entend. */
  private galoper(dt: number): void {
    const hote = this.monde.hote();
    let proche = Infinity;
    for (const c of this.cavaliers) {
      if (this.estGele(c)) continue;
      if (!hote) [c.x, c.y] = [c.x + c.vx * dt, c.y + c.vy * dt];
      c.pas += dt * 11;
      if (Math.random() < dt * 1.5) this.monde.poussiere([c.x - Math.cos(c.cap), c.y - Math.sin(c.cap), 0.3], 3.5);
      proche = Math.min(proche, Math.hypot(c.x - this.oeil.x, c.y - this.oeil.y));
    }
    for (const c of this.chars) {
      if (this.estGele(c)) continue;
      if (!hote) [c.x, c.y] = [c.x + c.vx * dt, c.y + c.vy * dt];
      c.pas += dt * 11;
      if (Math.random() < dt * 5) this.monde.poussiere([c.x - Math.cos(c.cap) * 1.5, c.y - Math.sin(c.cap) * 1.5, 0.3], 4);
      proche = Math.min(proche, Math.hypot(c.x - this.oeil.x, c.y - this.oeil.y));
    }
    if (proche < 90 && this.temps - this.quandSabots > 0.13) {
      this.quandSabots = this.temps;
      this.monde.son.sabots(proche, this.cavaliers.length + 2 * this.chars.length);
    }
  }

  // ---------------------------------------------------------------- réseau
  /** Pour celui qui arrive en cours de siège : qui est encore debout, sans revoir tomber les autres. */
  etat(): string {
    return Array.from(this.vivants).join('');
  }
  prendre(a: string, b: number, w: number): void {
    if (!this.actif) return;
    [this.banniere, this.vague] = [b, w];
    const avant = this.archers;
    for (let k = 0; k < this.vivants.length; k++) this.vivants[k] = a[k] === '1' ? 1 : 0;
    if (avant && !this.archers && !PLAINE.plan?.arene) this.monde.ouvert();
  }
  recevoir(m: Message): void {
    if (!this.actif) return;
    if (m.t === 'tirs') for (const l of m.l as number[][]) this.lancer(l);
    else if (m.t === 'horde') {
      this.vague = m.w;
      this.sonner(m.n, m.camp);
    }
    else if (m.t === 'char') this.monde.charrette();
    else if (m.t === 'soldat') this.monde.soldat(m.k, new THREE.Vector3(m.x, m.y, 1.2), m.i);
    else if (m.t === 'manche') {
      this.vague = m.w;
      if (m.fin) return this.monde.mancheFinie(m.w);
      const { nom, dit } = vague(m.w);
      this.monde.manche(m.w, nom, dit, m.n);
    }
    else if (m.t === 'bris') this.briser(m as unknown as { k: number; n: number; v: number[]; i: number });
    else if (m.t === 'mort') {
      if (m.q === 'a') this.mourir(m.k, m.v, m.i ?? -1);
      else if (m.q === 's') this.coucher(m.k, m.v, m.i ?? -1);
      else this.desarconner(m.k, m.v, m.i ?? -1);
    } else if (m.t === 'siege') {
      const a = m.a as string;
      for (let k = 0; k < this.vivants.length; k++) if (this.vivants[k] && a[k] === '0') this.mourir(k, [0, 0, 3], -1);
      this.rampes.forEach((r, k) => (r.blocs = m.r[k] >>> 0));
      const coup = m.b < this.banniere - 0.0005;
      [this.banniere, this.vague] = [m.b, m.w];
      if (coup) this.monde.banniere(m.b);
      const avant = new Map(this.cavaliers.map((c) => [c.id, c]));
      this.cavaliers = (m.c as number[][]).map(([id, x, y, cap]) => {
        const c = avant.get(id);
        if (!c || Math.hypot(c.x - x, c.y - y) > 8) return { id, x, y, cap, vx: 0, vy: 0, pas: Math.random() * 6, frappe: 0, vit: hasard(HORDE.vitesse), sens: id % 2 ? 1 : -1, gout: 0, ecart: ((id % 7) - 3) * 4 };
        // Il glisse vers sa vraie place en un dixième de seconde
        return Object.assign(c, { vx: (x - c.x) * 8 + c.vx * 0.2, vy: (y - c.y) * 8 + c.vy * 0.2, cap });
      });
      const chars = new Map(this.chars.map((c) => [c.id, c]));
      this.chars = ((m.h ?? []) as number[][]).map(([id, x, y, cap, vie]) => {
        const c = chars.get(id);
        if (!c || Math.hypot(c.x - x, c.y - y) > 8) return { id, x, y, cap, vie, vx: 0, vy: 0, sens: 1, pas: 0, recharge: 3, touche: -9 };
        return Object.assign(c, { vx: (x - c.x) * 8 + c.vx * 0.2, vy: (y - c.y) * 8 + c.vy * 0.2, cap, vie });
      });
      if (m.f) {
        this.troupe.prendre(m.f);
        const [en, total, reste, suite] = m.m as number[];
        this.manche = { en: !!en, total, reste, suite: this.temps + (suite ?? 0) };
      }
      for (const c of [...this.cavaliers, ...this.chars, ...this.troupe.soldats]) this.numero = Math.max(this.numero, c.id);
      if (this.cavaliers.length && !PLAINE.plan?.arene) this.prochaine = this.temps + HORDE.apres[1];
    }
  }

  // ---------------------------------------------------------------- le dessin
  image(flammes: Flammes): void {
    if (!this.actif) return;
    if (CHATEAU) this.troupe.image();
    for (const f of this.feux) flammes.ajouter(f.p, f.s * Math.min(1, f.t - this.temps), f.p.x + f.p.y);
    const [m, q, un, cache] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1), new THREE.Matrix4().makeScale(0, 0, 0)];
    const Z = new THREE.Vector3(0, 0, 1);
    const teinte = new THREE.Color();
    const a = [0, 0, 0];
    let lueurs = 0;
    const lueur = (p: THREE.Vector3, trait: number, r: number) => {
      this.iPointes.setMatrixAt(lueurs, m.makeScale(r, r, r).setPosition(p));
      this.iPointes.setColorAt(lueurs++, trait === 1 ? teinte.setRGB(1.7, 0.45, 0.04) : teinte.setRGB(0.08, 0.5, 1.7));
    };
    const n = this.iMontures.map(() => 0);
    const poser = (c: Char, u: number, w: number, z: number) => new THREE.Vector3(c.x + Math.cos(c.cap) * u - Math.sin(c.cap) * w, c.y + Math.sin(c.cap) * u + Math.cos(c.cap) * w, z);
    this.chars.slice(0, CHARS).forEach((c, k) => {
      const cahot = 0.05 * Math.sin(c.pas * 1.7);
      q.setFromAxisAngle(Z, c.cap);
      this.iChars.setMatrixAt(k, m.compose(poser(c, 0, 0, cahot), q, un));
      const tourne = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.pas * 1.6));
      [-1, 1].forEach((s, b) => this.iRoues.setMatrixAt(2 * k + b, m.compose(poser(c, -0.1, s * 1.2, 0.72), tourne, un)));
      BANCS.forEach(([u, w], b) => this.iArchers[0].setMatrixAt(a[0]++, m.compose(poser(c, u, w, 1.02 + cahot), q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Z, [0, 1.3, -1.3][b])), un)));
      CHEVAUX.forEach(([u, w], b) => {
        const g = Math.floor((c.pas + b) / (2 * Math.PI) * n.length) % n.length;
        this.iMontures[g].setMatrixAt(n[g], m.compose(poser(c, u, w, 0), q, un));
        this.iMontures[g].setColorAt(n[g]++, teinte.setScalar(0.5));
      });
    });
    ARCHERS.forEach(([x0, y0, z0], k) => {
      if (!this.vivants[k]) return;
      const [x, y, z] = pencher(RANGS[k], x0, y0, z0);
      // L'arc se bande : il se penche en arrière, la pointe s'allume ; puis le recul du tir
      const trait = TRAIT_N.indexOf(TRAITS[k]);
      const avant = this.lache[k] - this.temps;
      const bande = avant > 0 ? 1 - avant / TIR.elan : 0;
      const recul = avant > 0 ? 0.22 * bande : Math.max(0, 0.25 + avant) * -0.7;
      if (trait) lueur(new THREE.Vector3(x + Math.cos(this.caps[k]) * 0.95, y + Math.sin(this.caps[k]) * 0.95, z + 1.85), trait, 0.13 + 0.3 * bande + 0.03 * Math.sin(this.temps * 13 + k));
      this.iArchers[trait].setMatrixAt(a[trait]++, m.compose(new THREE.Vector3(x - Math.cos(this.caps[k]) * recul, y - Math.sin(this.caps[k]) * recul, z), q.setFromAxisAngle(Z, this.caps[k]), un));
    });
    for (const c of this.cavaliers) {
      // À l'arrêt (il frappe), il piaffe
      const k = Math.floor((c.pas / (2 * Math.PI)) * n.length) % n.length;
      const i = this.iMontures[k];
      i.setMatrixAt(n[k], m.compose(new THREE.Vector3(c.x, c.y, 0), q.setFromAxisAngle(Z, c.cap), un));
      // Des robes plus ou moins sombres
      i.setColorAt(n[k]++, teinte.setScalar(0.62 + 0.38 * ((c.id * 0.618) % 1)));
    }
    const X = new THREE.Vector3(1, 0, 0);
    this.vols.forEach((f, k) => {
      const t = Math.min(this.temps, f.t1) - f.t0;
      // Plantée au sol, elle reste un moment
      if (f.t0 < 0 || this.temps > f.t1 + 5) return this.iFleches.setMatrixAt(k, cache);
      const p = f.p.clone().addScaledVector(f.v, t);
      p.z -= (G / 2) * t * t;
      if (t < 0) return this.iFleches.setMatrixAt(k, cache);
      if (f.trait) lueur(p, f.trait, this.temps < f.t1 ? 0.34 : 0.16);
      this.iFleches.setColorAt(k, f.trait === 2 ? teinte.setRGB(0.5, 0.9, 1.5) : f.trait ? teinte.setRGB(1.3, 0.7, 0.4) : teinte.setRGB(1, 1, 1));
      this.iFleches.setMatrixAt(k, m.compose(p, q.setFromUnitVectors(X, new THREE.Vector3(f.v.x, f.v.y, f.v.z - G * t).normalize()), un));
    });
    for (const [i, combien] of [...this.iArchers.map((o, k) => [o, a[k]] as const), [this.iFleches, FLECHES], [this.iPointes, lueurs], [this.iChars, Math.min(CHARS, this.chars.length)], [this.iRoues, 2 * Math.min(CHARS, this.chars.length)], ...this.iMontures.map((o, k) => [o, n[k]] as const)] as const) {
      // (Toujours une au moins, invisible : la carte graphique est prête quand la première horde sort)
      if (!combien) i.setMatrixAt(0, cache);
      i.count = Math.max(1, combien);
      i.instanceMatrix.needsUpdate = true;
      if (i.instanceColor) i.instanceColor.needsUpdate = true;
    }
  }
}
