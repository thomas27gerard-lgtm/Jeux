// Le parc : 4 voitures, 1 grue, 2 bulldozers, la voiture-bélier du château, les rampes, et les joueurs à pied. Chacun est conduit par un seul
// ordinateur (celui de son conducteur, ou l'hôte s'il est vide), les autres le suivent. Tout ce qui bouge est aussi
// une boîte dans le solveur, pour bousculer les gravats.
import * as THREE from 'three/webgpu';
import { BELIER, VoitureBelier } from './belier.ts';
import { combatDe, COUP, front, NET, reglageDe, TENDRES, TROP_LENT, traversable, tunnel } from './casse.ts';
import { DEHORS, DEPARTS, LIMITE, LIVRAISON, PIED, PLAINE, PLAQUE, PLAQUES, RAMPES, REMISE, ROQUETTES } from './carte.ts';
import { auGarage, GARAGE } from './garage.ts';
import { ASPIRATION, aspire, CHAINE, MECA } from './deux.ts';
import { relier, auPlus, SYNERGIE } from './synergie.ts';
import { Circuit, ELAN, JET, NITRO, ROQUETTE, TAILLE, Voiture } from './conduite.ts';
import { MODELES } from './formes.ts';
import { Bulldozer, GRAND_BULL, GRANDE, Grue, GRUE, Pieton, PIETON, RAMPE, Rampe, Remorque } from './engins.ts';
import { Equipement, LAME, LEURRE, PELLE } from './equipement.ts';
import { CLEARANCE, sweep } from './moteur/car.ts';
import { CHATEAU } from './jeu.ts';
import { DOME, dansLeDome } from './dome.ts';
import { Flames } from './moteur/flames.ts';
import type { CityPhysics } from './moteur/physics.ts';
import { SkidMarks } from './moteur/skids.ts';
import { type City, type Fragile, isGlass, Mat, State, VOXEL, voxelAt } from './moteur/world.ts';
import { REGLAGE } from './vagues.ts';
import { FRAGILE, gigaDe, TUNNEL_GELE } from './forces.ts';
import { dansLaRiviere, NOYE, RIVIERE, vaseEn } from './riviere.ts';
import { dansLeTrou, TROU } from './trou.ts';
import { direction, PLATEAU, versMonde } from './plateau.ts';
import { type Obstacle, Obstacles, ou } from './obstacles.ts';
import { avancerZone, profondeur, ZONE } from './zone.ts';

export type Genre = 'voiture' | 'grue' | 'bull' | 'belier' | 'pied';
/** Les voitures d'abord (au « Jeu du château », une par joueur), puis les autres engins, puis un joueur à pied par place dans la partie. */
export const VOITURES = CHATEAU ? 6 : 4;
export const ENGINS = VOITURES + 4;
export const [GRUE_I, BULL_I, BELIER_I] = [VOITURES, VOITURES + 1, VOITURES + 3];
export const GENRES: Genre[] = [...Array<Genre>(VOITURES).fill('voiture'), 'grue', 'bull', 'bull', 'belier', 'pied', 'pied', 'pied', 'pied', 'pied', 'pied'];
/** Le deuxième bulldozer : au « Jeu du château », le gros, à acheter. */
export const GROS_BULL_I = BULL_I + 1;
export const NOMS = [...['Voiture rouge', 'Voiture bleue', 'Voiture verte', 'Voiture violette', 'Voiture orange', 'Voiture blanche'].slice(0, VOITURES), 'Grue', CHATEAU ? 'Bulldozer' : 'Bulldozer jaune', CHATEAU ? 'Gros bulldozer' : 'Bulldozer orange', 'Voiture-bélier'];
const COULEURS = [0xd8322a, 0x2b7de0, 0x2fa84f, 0x8a45d6, 0xf08a1c, 0xe8e8ec].slice(0, VOITURES);
/** Rayon d'encombrement (m) : ce que les engins contournent. */
const RAYON = GENRES.map((g) => ({ voiture: 1.9, grue: 3.8, bull: 4.1, belier: 2.9, pied: 0.6 })[g]);
/** Ce que pèse un cube debout quand une voiture le percute : le point faible cède, les colonnes de métal arrêtent tout. */
const POIDS: Partial<Record<number, number>> = { [Mat.Leaf]: 2, [Mat.Wood]: 6, [Mat.Jaune]: 9, [Mat.Rouge]: 220, [Mat.Obsidienne]: 4000, [Mat.Porte]: 1500 };
/** Ce qu'une voiture a surtout touché : le son et les éclats en dépendent. */
export type Matiere = 'gris' | 'rouge' | 'obsidienne' | 'porte';
const matiere = (m: number): Matiere => (m === Mat.Obsidienne ? 'obsidienne' : m === Mat.Porte ? 'porte' : m === Mat.Rouge ? 'rouge' : 'gris');
const poids = (m: number) => (isGlass(m as Mat) ? 6 : (POIDS[m] ?? 42));
const MASSE = 1300;
/** Hors jeu pour de bon (s). */
export const JAMAIS = 1e9;
/** Un cube ou un engin plus bas que ça (m) est au fond du trou. */
export const FOND = -5.4;

/** Ce que veut le conducteur, de -1 à 1. `a`/`b` : la grue (tourner, allonger) ; `b` : la lame du bulldozer ; `cap` : où regarde le joueur à pied. */
export interface Commandes {
  gaz: number;
  tourne: number;
  frein: boolean;
  boost: boolean;
  /** Combien de fois la touche de saut a servi (château). */
  saut?: number;
  /** Le pouvoir spécial : combien de fois sa touche a servi, si elle est tenue, et lequel (0 à 2). */
  special?: number;
  tenue?: boolean;
  pouvoir?: number;
  a: number;
  b: number;
  cap?: number;
}
export const REPOS: Commandes = { gaz: 0, tourne: 0, frein: false, boost: false, a: 0, b: 0 };

/** Un choc, tel qu'il voyage : x, y, z, rayon, poussée (m/s), part réduite en poussière, genre (0 choc, 1 explosion, 2 chute, 3 bélier, 5 la tour `poussée` s'écroule, 6 une section s'abîme (casse.ts) : [bâtiment, section, niveau (0 : à l'hôte de le dire), points]). */
export type Coup = [number, number, number, number, number, number, number];
/** L'état d'un engin, tel qu'il voyage. */
export type Pose = { i: number; e: number[]; m?: number };

export interface Monde {
  city: City;
  tours: number[];
  obstacles: Obstacle[];
  glace: boolean;
  physics: CityPhysics;
  /** L'engin casse quelque chose. */
  frapper(coups: Coup[], i: number): void;
  /** Un choc encaissé (vitesse, m/s), pour le son et les étincelles. */
  heurt(i: number, at: THREE.Vector3, vitesse: number, passe: boolean, quoi?: Matiere): void;
  /** Elle décolle de la mini-rampe d'une remorque. */
  tremplin(i: number): void;
  /** Elle voulait sauter par-dessus la rivière sans rampe. */
  tropLarge(i: number): void;
  /** Son pouvoir spécial démarre. */
  special(i: number, quoi: number): void;
  /** En giga boost, elle entre dans une tour et la traverse. */
  traverse(i: number, at: THREE.Vector3): void;
  /** Cette tour est gelée : elle casse bien plus. */
  gelee(t: number): boolean;
  /** Cette tour ne tient plus qu'à un fil, ou ce choc (`nets`) va la finir ; et une voiture vient de la finir. */
  mure(t: number, nets?: number[]): boolean;
  acheve(i: number, at: THREE.Vector3): void;
  /** Un joueur donne une bouffée de propulseur (0 gauche, 1 droite, 2 haut, 3 bas). */
  jet(i: number, sens: number): void;
  /** Trop lente contre la pierre : elle ne l'abîme pas. */
  toc(i: number, at: THREE.Vector3): void;
  /** Ce bâtiment ne craint encore rien (il faut d'abord casser autre chose) ; une voiture vient de s'y cogner. */
  garde(t: number): boolean;
  gardee(i: number): void;
  /** Une tour cerclée de métal, que seule la voiture piégée abat ; une voiture vient de s'y cogner. */
  blindee(i: number, at: THREE.Vector3, vitesse: number): void;
  /** Au château, tout ce qui est bâti est trop lourd pour un bulldozer. */
  siege: boolean;
  lourd(i: number): void;
  /** L'engin bute contre le bouclier bleu. */
  bouclier(i: number, at: THREE.Vector3, vitesse: number): void;
  /** Une voiture se cogne au dôme du château. */
  dome(i: number, at: THREE.Vector3, vitesse: number): void;
  /** Une voiture est tombée dans la zone bleue : elle repart du départ. */
  renvoyer(i: number, at: THREE.Vector3): void;
  /** Une plaque de boost, une roquette ramassée. */
  elan(i: number, quoi: 'plaque' | 'roquette'): void;
  /** Impossible de la dégager : elle explose, et une neuve attend au départ. */
  exploser(i: number, at: THREE.Vector3): void;
  /** Coincée dans une tour, elle vient d'être reposée un peu en arrière. */
  degagee(i: number): void;
  avale(i: number): void;
  /** Tombé dans la rivière. */
  noyee(i: number, at: THREE.Vector3): void;
  /** Un engin d'un autre joueur est bousculé. */
  bousculer(i: number, dx: number, dy: number, vx: number, vy: number): void;
  maitre(i: number): boolean;
  /** Quelqu'un le conduit. */
  conduit(i: number): boolean;
}

type Machine = Voiture | Grue | Bulldozer | VoitureBelier | Pieton;
interface Etat {
  /** Vitesse verticale, en l'air ou non, inclinaison. */
  vz: number;
  vol: boolean;
  /** Depuis quand (s) la voiture est sur le toit ; sa dernière plaque de boost. */
  toit: number;
  /** Depuis quand (s) elle est coincée dans la tour, ou perchée sans bouger ; et le temps qui reste pour s'en dégager. */
  coince: number;
  perche: number;
  /** En l'air pour la dernière fois ; son dernier choc contre un mur (s). */
  air: number;
  toc: number;
  degage: number;
  plaque: number;
  /** Hors jeu jusqu'à (s) : explosé ou avalé. */
  mort: number;
  tombe: boolean;
  slots: number[];
  /** Cubes devant la lame à la dernière lecture. */
  charge: number;
  effort: number;
  /** Suivi d'un engin conduit ailleurs : où il va. */
  cible: { p: THREE.Vector3; v: THREE.Vector3; cap: number; w: number; q: THREE.Quaternion | null; vieux: number } | null;
  dernierLourd: number;
  /** Sa santé (1 : neuf ; 0 : détruit), et sa dernière blessure (s). Sert au siège du château. */
  vie: number;
  blesse: number;
  /** Elle brûle encore (s) ; prise dans la glace (0 à 1) ; combien de flèches dans son pare-brise. */
  feu: number;
  gel: number;
  vitre: number;
  /** Les propulseurs : bouffées restantes, la prochaine possible (s), les commandes au décollage, la dernière (numéro et sens). */
  jets: number;
  jetQuand: number;
  jetAu: [number, number] | null;
  jet: number;
  /** Dans l'eau depuis (s) ; 0 : au sec. */
  noie: number;
  /** Garée et vide depuis (s) : on ne la calcule plus. */
  garee: number;
  /** Gaz ouverts sans avancer : d'où, et depuis combien de temps (s). */
  fige: number;
  figeX: number;
  figeY: number;
}
/** Les améliorations achetées au château (ailleurs : le booster est donné, le reste absent). */
export const AMELIORATIONS = { booster: 1, air: 0, blindage: 0, chocs: 0, bull: 0, belier: 0, lame: 0, bombe: 0, charge: 0, leurre: 0, allure: 0, synergie: 0, plaques: 0, giga: 0, bouclier: 0, gel: 0, aBouclier: 0, aGel: 0 };
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const borne = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** L'emprise au sol : arrière, avant, demi-largeur (m). (Les bulldozers : dans leurs mesures.) */
const GRUE_RECT = [-4.4, 4.4, 1.9] as const;
const BELIER_RECT = [-3.4, 5.2, 1.6] as const;
/** (La vraie carrosserie, à un doigt près : deux voitures peuvent se frôler.) */
const VOITURE_RECT = [-TAILLE[0] / 2 + 0.05, TAILLE[0] / 2 - 0.05, TAILLE[1] / 2 - 0.05] as const;
const PIED_RECT = [-0.4, 0.4, 0.4] as const;
interface Posee {
  position: THREE.Vector3;
  heading: number;
}
/** Deux emprises qui se croisent : de combien (m, 0 ou moins : elles ne se touchent pas), et par où écarter la première. */
export function croise(a: Posee, ra: readonly number[], b: Posee, rb: readonly number[]): [number, number, number] {
  const coins = (m: Posee, r: readonly number[]) => {
    const [c, s] = [Math.cos(m.heading), Math.sin(m.heading)];
    return [[r[0], -r[2]], [r[0], r[2]], [r[1], -r[2]], [r[1], r[2]]].map(([u, v]) => [m.position.x + u * c - v * s, m.position.y + u * s + v * c]);
  };
  const [ca, cb] = [coins(a, ra), coins(b, rb)];
  let mieux: [number, number, number] = [Infinity, 1, 0];
  for (const h of [a.heading, a.heading + Math.PI / 2, b.heading, b.heading + Math.PI / 2]) {
    const [x, y] = [Math.cos(h), Math.sin(h)];
    const [pa, pb] = [ca, cb].map((l) => l.map((p) => p[0] * x + p[1] * y));
    // Sortir la première vers + ou vers -
    const plus = Math.max(...pb) - Math.min(...pa);
    const moins = Math.max(...pa) - Math.min(...pb);
    if (plus <= 0 || moins <= 0) return [0, 1, 0];
    if (plus < mieux[0]) mieux = [plus, x, y];
    if (moins < mieux[0]) mieux = [moins, -x, -y];
  }
  return mieux;
}
/** Ce qu'on laisse mordre sur le bouclier avant de cogner (m) : frôler ne gêne pas. */
const FROLE = 0.25;

export class Parc {
  /** (Au « Jeu du château » : les quatre du plan, la grande du magasin, les deux qui sortent du fossé, puis les dix de l'arène.) */
  readonly rampes = CHATEAU ? [...Array.from({ length: 7 }, (_, k) => new Rampe(false, k === 4 ? GRANDE : undefined)), ...MODELES.map((m) => new Rampe(m.vrille, m.vrille ? undefined : m.taille, m))] : RAMPES.map((_, k) => new Rampe(k === 2));
  /** Les remorques mini-rampes, achetées au château ; à un bout du monde tant qu'elles ne le sont pas. */
  readonly remorques = REMISE.map(() => new Remorque());
  private slotsRemorques: number[] = [];
  /** Chaque voiture roule dans son propre monde de conduite. */
  readonly circuits = COULEURS.map(() => new Circuit([...this.rampes, ...this.remorques]));
  readonly voitures = COULEURS.map((c, i) => new Voiture(this.circuits[i], c, i));
  /** Ce que porte chaque voiture au château (equipement.ts), et les engins qui attendent leur phase. */
  readonly equipe = COULEURS.map(() => 0);
  readonly verrous = new Set<number>();
  /** Combien de voitures attendent au camp : au « Jeu du château », une par joueur. */
  presentes = VOITURES;
  private readonly equipements = COULEURS.map(() => new Equipement());
  readonly grue = new Grue();
  readonly bulls = [new Bulldozer(0xf0b41c), new Bulldozer(0xf06a1c, 0xff8a55, GRAND_BULL)];
  readonly belier = new VoitureBelier();
  readonly pietons = [0, 1, 2, 3, 4, 5].map((k) => new Pieton(k));
  readonly tous: Machine[] = [...this.voitures, this.grue, ...this.bulls, this.belier, ...this.pietons];
  readonly etats: Etat[] = this.tous.map(() => ({ vz: 0, vol: false, toit: 0, coince: 0, perche: 0, air: -9, toc: -9, degage: 0, plaque: -9, mort: 0, tombe: false, slots: [], charge: 0, effort: 0, cible: null, dernierLourd: -9, vie: 1, blesse: -99, feu: 0, gel: 0, vitre: 0, jets: 0, jetQuand: 0, jetAu: null, jet: 0, garee: 0, fige: 0, figeX: 0, figeY: 0, noie: 0 }));
  readonly flammes = this.voitures.map(() => new Flames(2));
  readonly feux = this.voitures.map(() => new Flames(1));
  readonly traces = this.voitures.map(() => new SkidMarks(2));
  /** Quand chaque roquette posée au sol revient (s). */
  readonly roquettes = ROQUETTES.map(() => 0);
  readonly obstacles = new Obstacles();
  private slotsObstacles: number[] = [];
  readonly object = new THREE.Group();
  temps = 0;
  private slotsRampes: number[] = [];
  /** Où étaient les rampes au pas d'avant (leur boîte dans le solveur glisse de là à maintenant). */
  private readonly avantRampes: number[][] = [];
  monde!: Monde;

  constructor() {
    for (const m of [...this.tous, ...this.rampes, ...this.remorques, this.obstacles]) this.object.add(m.object);
    this.voitures.forEach((c, i) => c.object.add(this.equipements[i].object));
    for (const f of [...this.flammes, ...this.feux, ...this.traces]) this.object.add(f.object);
    for (const f of this.feux) for (const m of f.object.children) (m as THREE.Mesh).geometry = (m as THREE.Mesh).geometry.clone().scale(2.6, 3.4, 2.6);
  }

  /** Tout au départ, dans un solveur neuf. */
  installer(monde: Monde): void {
    this.monde = monde;
    this.equipe.fill(0);
    const { physics } = monde;
    this.tous.forEach((_, i) => {
      this.etats[i].slots = i < ENGINS ? this.boites(i).map((b) => physics.vehicle(b.taille, b.au)) : [];
      this.auDepart(i);
      this.etats[i].cible = null;
    });
    this.rampes.forEach((r, k) => {
      const [x, y, cap] = this.verrous.has(GRUE_I) ? [900, 800 + 20 * k, 0] : (RAMPES[k] ?? [900, 800 + 20 * k, 0]);
      r.place(x, y, cap);
      r.object.position.copy(r.position);
      r.object.rotation.z = cap;
      // (Les places du solveur sont comptées : celles de l'arène, loin des tours, n'arrêtent pas les débris)
      this.slotsRampes[k] = (CHATEAU && k > 6) || PLAINE.plan?.arene ? -1 : physics.vehicle(r.boite().taille, r.boite().au);
      this.avantRampes[k] = r.boite().au;
    });
    this.remorques.forEach((r, k) => {
      this.atteler(k, -1);
      r.place(900, 900 + 20 * k, 0);
      r.begin();
      this.slotsRemorques[k] = physics.vehicle(r.boite().taille, r.boite().au);
    });
    this.grue.tient = -1;
    this.roquettes.splice(0, 99, ...ROQUETTES.map(() => 0));
    for (const c of this.circuits) {
      c.city = monde.city;
      c.niveau(monde.obstacles, monde.glace);
    }
    // (Dehors, ce sont des arbres : `nature.ts` les dessine, et les cubes passent au travers)
    const blocs = monde.siege ? [] : monde.obstacles;
    this.obstacles.poser(blocs);
    this.slotsObstacles = blocs.map((o) => physics.vehicle(o.taille, [o.x, o.y, o.taille[2] / 2]));
    for (const t of this.traces) t.clear();
  }
  auDepart(i: number): void {
    // (Pas de voiture-bélier ailleurs qu'au château)
    const absent = i < ENGINS && !this.existe(i);
    const [x, y, cap] = absent ? [900, 900, 0] : DEPARTS[i] ?? [PIED[0], PIED[1] + 1.7 * (i - ENGINS), Math.PI];
    const m = this.tous[i];
    const e = this.etats[i];
    m.place(x, y, cap);
    m.object.visible = i < ENGINS && !absent;
    if (m instanceof Voiture) m.roquette = DEHORS && AMELIORATIONS.booster ? this.reserve()[0] : 0;
    if (m instanceof Voiture || m instanceof VoitureBelier) m.gel = 0;
    if (m instanceof Bulldozer) m.leve = 0;
    if (m instanceof Grue) Object.assign(m, { fleche: 0.6, portee: 12, crochet: 9 });
    Object.assign(e, { vz: 0, vol: false, toit: 0, coince: 0, perche: 0, air: -9, toc: -9, degage: 0, mort: absent ? JAMAIS : 0, tombe: false, charge: 0, cible: null, vie: 1, blesse: -99, feu: 0, gel: 0, vitre: 0, jets: 0, jetAu: null, garee: 0, noie: 0 });
  }
  /** Reposée au sol, un peu en arrière de là où elle regarde, là où rien ne la touche ; au pire, au départ. */
  private reculer(i: number, c: Voiture): void {
    const { x, y } = c.position;
    const cap = c.heading;
    for (let d = 7; d < 24; d++)
      for (const ecart of [0, 0.35, -0.35, 0.8, -0.8]) {
        const [u, v] = [x - Math.cos(cap + ecart) * d, y - Math.sin(cap + ecart) * d];
        if (Math.hypot(u, v) > LIMITE - 6 || this.gene(u, v, cap)) continue;
        c.place(u, v, cap);
        return;
      }
    this.auDepart(i);
  }
  /** Une voiture posée là toucherait un mur, une rampe ou un autre engin. */
  private gene(x: number, y: number, cap: number): boolean {
    return dansLaRiviere(x, y, 3) || dansLeDome(x, y, 0, 3) > 0 || sweep(this.monde.city, x, y, cap, [TAILLE[0] + 1, TAILLE[1] + 1, TAILLE[2]], 0.05).length > 0
      || [...this.rampes, ...this.remorques].some((r) => Math.hypot(r.position.x - x, r.position.y - y) < 8)
      || this.tous.some((m, k) => k < ENGINS && m.object.visible && m.position.z < 2 && Math.hypot(m.position.x - x, m.position.y - y) > 0.5 && Math.hypot(m.position.x - x, m.position.y - y) < 4);
  }
  /** Cet engin fait partie du niveau. */
  existe(i: number): boolean {
    return i >= ENGINS || (!!DEPARTS[i] && !this.verrous.has(i) && !(i < VOITURES && i >= this.presentes));
  }
  /** Cet engin arrive au camp (la grue, avec ses rampes). */
  ouvrir(i: number): void {
    if (!this.verrous.delete(i)) return;
    this.auDepart(i);
    if (i === GRUE_I) this.rampes.forEach((r, k) => Math.abs(r.position.x) > 600 && RAMPES[k] && r.place(...RAMPES[k]));
  }
  /** (Le mode test) Il disparaît, la petite rampe `k` aussi, ou la grande retourne où elle était. */
  fermer(i: number): void {
    this.verrous.add(i);
    this.auDepart(i);
  }
  ranger(): void {
    this.remorques.forEach((r, k) => {
      this.atteler(k, -1);
      Object.assign(r, { air: 0, retour: -1 });
      r.place(900, 900 + 20 * k, 0);
    });
  }
  rapetisser(): void {
    this.rampes[4].place(...(RAMPES[4] ?? [900, 880, 0]));
  }
  /** Il perd `d` de sa santé ; vrai s'il n'en a plus. */
  blesser(i: number, d: number): boolean {
    const e = this.etats[i];
    if (e.mort > 0) return false;
    // Le blindage acheté
    if (i < VOITURES) d *= 0.7 ** AMELIORATIONS.blindage * (this.equipe[i] === LEURRE ? 1.5 : 1);
    if (i === BELIER_I) d *= 0.6 ** AMELIORATIONS.belier;
    e.vie = Math.max(0, e.vie - d);
    e.blesse = this.temps;
    return e.vie <= 0;
  }

  /** Les boîtes d'un engin dans le monde (milieu, taille). */
  private boites(i: number): { au: number[]; taille: number[] }[] {
    const m = this.tous[i];
    const [c, s] = [Math.cos(m.heading), Math.sin(m.heading)];
    const p = m.position;
    if (m instanceof Bulldozer) return m.mesures.boites.map(({ au, taille }, k) => ({ au: [p.x + au[0] * c - au[1] * s, p.y + au[0] * s + au[1] * c, p.z + au[2] + (k ? m.leve * m.mesures.leve : 0)], taille: [...taille] }));
    if (m instanceof Pieton) {
      const { au, long, large, haut } = PIETON.pelle;
      return [{ au: [p.x + au * c, p.y + au * s, p.z + haut / 2 + 0.03], taille: [long, large, haut] }];
    }
    if (m instanceof VoitureBelier) return [{ au: [p.x + BELIER.milieu * c, p.y + BELIER.milieu * s, p.z + 0.3 + BELIER.taille[2] / 2], taille: [...BELIER.taille] }];
    if (m instanceof Voiture && DEHORS) {
      // La lame : deux moitiés qui s'écartent avec son niveau, et deux ailes ; rangée, elle attend sous terre
      const large = this.equipe[i] === LAME ? PELLE.large[Math.max(1, AMELIORATIONS.lame)] : 0;
      const b = (x: number, y: number, z: number, taille: number[]) => {
        const o = new THREE.Vector3(x, y, z).applyQuaternion(m.q);
        return { au: large ? [p.x + o.x, p.y + o.y, p.z + 0.7 + o.z] : [p.x, p.y, -300], taille };
      };
      const z = PELLE.haut / 2 - 0.64;
      return [
        { au: [p.x, p.y, p.z + CLEARANCE + TAILLE[2] / 2], taille: [...TAILLE] },
        ...[-1, 1].map((s) => b(PELLE.au, (s * (large - PELLE.demi)) / 2, z, [0.5, PELLE.demi, PELLE.haut])),
        ...[-1, 1].map((s) => b(PELLE.au + PELLE.aile / 2, (s * large) / 2, z, [PELLE.aile + 0.3, 0.2, PELLE.haut])),
      ];
    }
    const taille: number[] = m instanceof Voiture ? [...TAILLE] : [...GRUE.taille];
    return [{ au: [p.x, p.y, p.z + CLEARANCE + taille[2] / 2], taille }];
  }

  /** Le sol sous un point : la rampe, un plancher encore debout, la terre, ou le fond du trou. */
  private sol(x: number, y: number, z: number, marche = 0.1): number {
    let h = dansLeTrou(x, y) ? -TROU.fond : dansLaRiviere(x, y, -0.4) ? -3.5 : 0;
    for (const r of [...this.rampes, ...this.remorques]) {
      const haut = r.hauteur(x, y);
      if (haut > 0) h = Math.max(h, haut);
    }
    // Un plancher de la tour, ou un reste de mur assez bas pour l'enjamber
    if (z > 0.8 || marche > 0.1) for (let k = 0; k < 5; k++) if (voxelAt(this.monde.city, x, y, z + marche - k * VOXEL) >= 0) return Math.max(h, (Math.floor((z + marche - k * VOXEL) / VOXEL) + 1) * VOXEL);
    return h;
  }

  pas(dt: number, commandes: (i: number) => Commandes): void {
    this.temps += dt;
    const { monde } = this;
    avancerZone(dt);
    for (const c of this.circuits) c.suivre();
    if (CHATEAU) this.lierVoitures();
    this.soignes = [];
    if (!monde.siege) monde.obstacles.forEach((o, k) => {
      const [x, y, vx, vy] = ou(o);
      if (this.slotsObstacles[k] >= 0 && (o.course || this.temps % 1 < dt)) monde.physics.drive(this.slotsObstacles[k], [x, y, o.taille[2] / 2], [0, 0, Math.sin(o.cap / 2), Math.cos(o.cap / 2)], [vx, vy, 0], [0, 0, 0]);
    });
    for (const [i, m] of this.tous.entries()) {
      const e = this.etats[i];
      // À l'abri un moment, il se répare
      // (Là où il y a un garage, il ne se remet tout seul que de quoi y rentrer)
      const seul = GARAGE.actif && i < ENGINS ? 0.35 : 1;
      if (e.vie < seul && this.temps - e.blesse > 4 && !e.feu) e.vie = Math.min(seul, e.vie + dt * 0.08);
      if (!e.mort && (i < ENGINS || monde.conduit(i)) && e.vie < 1 && auGarage(m.position.x, m.position.y)) this.soignes.push(i);
      if (monde.maitre(i) && !e.mort && (e.vie < 1 || e.feu || e.gel) && auGarage(m.position.x, m.position.y)) {
        e.vie = Math.min(1, e.vie + dt * GARAGE.soin);
        e.feu = e.gel = 0;
      }
      if (m instanceof Pieton && !this.present(i, m, e)) continue;
      const avant = this.boites(i).map((b) => b.au);
      const cap0 = m.heading;
      const q0 = m instanceof Voiture ? m.q.clone() : null;
      m.begin();
      if (e.mort > 0) {
        if (monde.maitre(i) && this.temps > e.mort) this.auDepart(i);
      } else if (!monde.maitre(i)) {
        // (Conduite ailleurs : elle n'est pas garée, même si elle l'était ici)
        if (monde.conduit(i)) e.garee = 0;
        this.suivre(i, dt);
      }
      else {
        e.cible = null;
        const k = commandes(i);
        if (m instanceof Voiture) this.voiture(i, m, e, dt, k);
        else if (m instanceof Bulldozer) this.bull(i, m, e, dt, k);
        else if (m instanceof Pieton) this.marcher(i, m, e, dt, k);
        else if (m instanceof VoitureBelier) this.enfoncer(i, m, e, dt, k);
        else this.conduireGrue(i, m, e, dt, k);
        if (this.limites(m, dt) > 7 && this.temps - e.toc > 0.6) {
          e.toc = this.temps;
          this.monde.toc(i, m.position.clone().setZ(0.8));
        }
        if (!(m instanceof Voiture)) this.contourner(m, RAYON[i] * 0.85);
      }
      if (m instanceof Voiture) m.conducteur = monde.conduit(i);
      if (m instanceof Pieton || m instanceof Grue || m instanceof VoitureBelier) m.animer(dt);
      // Sa boîte dans le solveur glisse d'où il était à où il est ; hors jeu, elle attend loin dessous
      const tourne = angle(m.heading - cap0);
      this.boites(i).forEach((b, k) => {
        if (!(e.slots[k] >= 0)) return;
        const [a, n] = [avant[k], b.au];
        if (e.mort > 0) return monde.physics.drive(e.slots[k], [500 + 20 * i, 500 + 12 * k, -300], [0, 0, 0, 1], [0, 0, 0], [0, 0, 0]);
        const loin = Math.hypot(n[0] - a[0], n[1] - a[1], n[2] - a[2]) > 3;
        const v = loin ? [0, 0, 0] : n.map((x, j) => (x - a[j]) / dt);
        if (q0) {
          const { q } = m as Voiture;
          const d = q.clone().multiply(q0.clone().invert());
          const f = (loin ? 0 : 2 / dt) * (d.w < 0 ? -1 : 1);
          return monde.physics.drive(e.slots[k], loin ? n : a, loin ? q.toArray() : q0.toArray(), v, [d.x * f, d.y * f, d.z * f]);
        }
        monde.physics.drive(e.slots[k], loin ? n : a, [0, 0, Math.sin(cap0 / 2), Math.cos(cap0 / 2)], v, [0, 0, loin ? 0 : tourne / dt]);
      });
    }
    this.entreEux(dt);
    this.remorques.forEach((r, k) => this.remorquer(r, k, dt));
    this.rampes.forEach((r, k) => {
      if (this.slotsRampes[k] < 0) return;
      const b = r.boite();
      const a = this.avantRampes[k];
      const loin = Math.hypot(b.au[0] - a[0], b.au[1] - a[1]) > 3;
      monde.physics.drive(this.slotsRampes[k], loin ? b.au : a, b.q, loin ? [0, 0, 0] : b.au.map((v, j) => (v - a[j]) / dt), [0, 0, 0]);
      this.avantRampes[k] = b.au;
    });
  }

  /** Une remorque suit sa voiture (chacun la calcule chez lui) ; voiture détruite ou repartie du départ, elle reste là. */
  private remorquer(r: Remorque, k: number, dt: number): void {
    r.begin();
    if (r.par >= 0) {
      const c = this.voitures[r.par];
      const loin = Math.hypot(c.position.x - r.position.x, c.position.y - r.position.y) > 11;
      if (this.etats[r.par].mort > 0 || loin) this.atteler(k, -1);
      else r.tirer(c.position, c.heading, dt);
    } else if (r.position.z !== 0) r.position.z = Math.max(0, r.position.z - 8 * dt);
    if (r.par < 0 && !r.air && (dansLeTrou(r.position.x, r.position.y, 1) || dansLaRiviere(r.position.x, r.position.y, 1))) r.place(...REMISE[k]);
    const v = [r.position.x - r.avantX, r.position.y - r.avantY, 0].map((d) => (Math.abs(d) > 3 ? 0 : d / dt));
    r.vitesse.set(v[0], v[1]);
    if (!(this.slotsRemorques[k] >= 0)) return;
    const b = r.boite();
    this.monde.physics.drive(this.slotsRemorques[k], [b.au[0] - v[0] * dt, b.au[1] - v[1] * dt, b.au[2]], b.q, v, [0, 0, 0]);
  }
  /** Chez tous : la remorque `k` est tirée par la voiture `i` (-1 : décrochée, là où elle est, ou en `au`). */
  atteler(k: number, i: number, au?: number[]): void {
    const r = this.remorques[k];
    if (r.par >= 0) this.circuits[r.par].sans = null;
    r.par = i;
    if (au) r.place(au[0], au[1], au[2]);
    if (i >= 0) this.circuits[i].sans = r;
  }
  /** La remorque libre dont l'anneau est à portée de l'arrière de la voiture `i`, ou -1. */
  remorqueProche(i: number, portee = 5): number {
    const c = this.voitures[i];
    const [x, y] = [c.position.x - Math.cos(c.heading) * 2.1, c.position.y - Math.sin(c.heading) * 2.1];
    const l = this.remorques.map((r, k) => ({ k, d: r.par >= 0 || !r.blocs ? 99 : Math.min(Math.hypot(r.anneau().x - x, r.anneau().y - y), Math.hypot(r.position.x - x, r.position.y - y)) })).sort((a, b) => a.d - b.d);
    return l[0].d < portee ? l[0].k : -1;
  }

  /** Un joueur à pied n'est là que si quelqu'un marche ; sa boîte dans le solveur aussi. */
  private present(i: number, p: Pieton, e: Etat): boolean {
    const la = this.monde.conduit(i);
    p.object.visible = la && e.mort <= 0;
    if (la && !e.slots.length) e.slots = this.boites(i).map((b) => this.monde.physics.vehicle(b.taille, b.au));
    if (!la && e.slots.length) {
      for (const s of e.slots) if (s >= 0) this.monde.physics.release(s);
      e.slots = [];
    }
    return la;
  }

  /** Le plein de la nitro (s), et ce qui revient par seconde. */
  private reserve(): [number, number] {
    if (!CHATEAU) return [ROQUETTE.duree, 0.3];
    const plein = NITRO.duree[Math.min(2, AMELIORATIONS.booster)];
    return [plein, plein / NITRO.recharge];
  }
  /** Les engins que le garage répare en ce moment. */
  soignes: number[] = [];
  /** La synergie : les paires de voitures reliées par l'arc, et la taille du groupe de chacune. */
  liens: [number, number][] = [];
  groupes = new Map<number, number>();
  private lierVoitures(): void {
    const l = this.voitures.flatMap((c, i) => (this.monde.conduit(i) && !this.etats[i].mort ? [{ i, x: c.position.x, y: c.position.y, z: c.position.z, cap: c.heading, vite: c.velocity.length() }] : []));
    ({ liens: this.liens, taille: this.groupes } = l.length > 1 ? relier(l, auPlus(AMELIORATIONS.synergie)) : { liens: [], taille: new Map<number, number>() });
  }

  /** Les voitures reliées par une chaîne. */
  chaines: [number, number][] = [];
  /** La chaîne tendue tire chaque voiture vers l'autre. */
  private retenir(i: number, c: Voiture, dt: number): void {
    for (const l of this.chaines) {
      if (!l.includes(i)) continue;
      const o = this.voitures[l[0] === i ? l[1] : l[0]];
      const [dx, dy] = [o.position.x - c.position.x, o.position.y - c.position.y];
      const d = Math.hypot(dx, dy);
      if (d < CHAINE.long) continue;
      const [ux, uy] = [dx / d, dy / d];
      const fuit = Math.max(0, -(c.velocity.x - o.velocity.x) * ux - (c.velocity.y - o.velocity.y) * uy);
      c.tirer(ux, uy, Math.min(CHAINE.max, (d - CHAINE.long) * CHAINE.raide + fuit * 2.2), dt);
    }
  }
  /** Derrière une autre voiture, l'air porte : la nitro se remplit. */
  private sAspirer(i: number, c: Voiture, dt: number, k: Commandes): void {
    c.aspire = Math.max(0, ...this.voitures.map((o, j) => (j !== i && this.monde.conduit(j) && !this.etats[j].mort ? aspire(c, o) : 0)));
    if (!c.aspire || k.boost) return;
    c.roquette = Math.max(c.roquette, Math.min(ASPIRATION.duree, c.roquette + (dt * ASPIRATION.duree) / ASPIRATION.plein));
    c.lancer(c.velocity.x + Math.cos(c.heading) * ASPIRATION.pousse * dt, c.velocity.y + Math.sin(c.heading) * ASPIRATION.pousse * dt, c.vz);
  }
  /** Une rampe attend juste devant, dans l'axe : la berge ne freine pas l'élan. */
  private versUneRampe(c: Voiture): boolean {
    return [...this.rampes, ...this.remorques].some((r) => {
      if (!r.blocs || Math.cos(r.heading - c.heading) < 0.8) return false;
      const [u, v] = r.local(c.position.x, c.position.y);
      return u > -26 && u < r.taille.long && Math.abs(v) < r.taille.large / 2 + 1.6;
    });
  }
  /** Une voiture : la conduite des autres jeux (conduite.ts), et ce qu'elle percute de la tour. */
  private voiture(i: number, c: Voiture, e: Etat, dt: number, k: Commandes): void {
    const conduite = this.monde.conduit(i);
    c.allumee = k.boost && c.roquette > 0;
    // Le booster acheté au château se recharge tout seul
    const [plein, recharge] = this.reserve();
    if (DEHORS && AMELIORATIONS.booster && !k.boost) c.roquette = Math.max(c.roquette, Math.min(plein, c.roquette + dt * recharge));
    if (MECA.aspiration) this.sAspirer(i, c, dt, k);
    c.poussee = CHATEAU && MECA.aspiration && !AMELIORATIONS.booster ? ASPIRATION.nitro : CHATEAU ? NITRO.poussee[Math.min(2, AMELIORATIONS.booster)] : ROQUETTE.poussee;
    const lies = this.groupes.get(i) ?? 0;
    c.synergie = lies > 1 ? SYNERGIE.pousse[lies - 2] : 0;
    c.plafond = lies > 1 ? SYNERGIE.plafond[lies - 2] : 0;
    c.gel = e.gel;
    const vite = Math.hypot(c.velocity.length(), c.vz);
    if (RIVIERE.actif && c.auSol && c.position.z < 0.4) {
      // Les berges : on s'embourbe en fonçant vers l'eau, sauf dans l'axe d'une rampe
      const boue = vaseEn(c.position.x, c.position.y, c.velocity.x, c.velocity.y);
      if (boue && !this.versUneRampe(c)) {
        const trop = Math.max(0, 1 - (30 - 24 * boue) / Math.max(1, vite));
        const f = 1 - trop * (1 - Math.exp(-dt * 7));
        c.lancer(c.velocity.x * f, c.velocity.y * f, c.vz);
      }
    }
    if (RIVIERE.actif) {
      const eau = dansLaRiviere(c.position.x, c.position.y, -0.5);
      this.circuits[i].noyer(eau || e.noie > 0);
      if (!e.noie && eau && c.position.z < -0.3) {
        this.monde.noyee(i, c.position.clone());
        e.noie = 1e-3;
      }
      if (e.noie) {
        // Elle flotte un instant, puis elle s'enfonce, le nez en avant
        e.noie += dt;
        const f = Math.exp(-dt * 3.2);
        c.lancer(c.velocity.x * f, c.velocity.y * f, e.noie < 0.5 ? c.vz * f : -1.3);
        this.circuits[i].world.step(dt);
        c.apres(dt);
        if (e.noie > 1.7) this.couler(i, e);
        return;
      }
    }
    // Garée et vide, elle ne coûte rien
    e.garee = !conduite && !k.gaz && c.auSol && vite < 0.15 && e.degage <= 0 && c.position.z < 0.3 ? e.garee + dt : 0;
    if (e.garee > 1.5 && !dansLeTrou(c.position.x, c.position.y, 2)) return;
    if (CHATEAU) {
      // La rivière se passe par la rampe, pas d'un saut
      const alEau = () => RIVIERE.actif && [0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.5].some((t) => dansLaRiviere(c.position.x + c.velocity.x * t, c.position.y + c.velocity.y * t));
      const libre = conduite && e.degage <= 0;
      if (c.sauter(dt, libre ? k.saut : undefined, alEau) < 0) this.monde.tropLarge(i);
      if (c.special(dt, libre ? k.special : undefined, !!k.tenue, k.pouvoir ?? 0, AMELIORATIONS.giga)) this.monde.special(i, k.pouvoir ?? 0);
      if (c.vise) e.fige = e.garee = 0;
    }
    if (AMELIORATIONS.air) this.propulser(i, c, e, k);
    const n = Math.max(1, Math.min(6, Math.ceil((vite * dt) / 0.35)));
    const h = dt / n;
    const touches = () => (Math.hypot(c.position.x, c.position.y) > 260 ? [] : sweep(this.monde.city, c.position.x, c.position.y, c.heading, TAILLE, c.position.z));
    let dedans = touches().length;
    let bute = false;
    if (e.degage > 0) this.degager(c, e, dt, dedans);
    const avant = new THREE.Vector3();
    for (let part = 0; part < n; part++) {
      avant.copy(c.position);
      c.piloter(h, { gaz: k.gaz, tourne: k.tourne, frein: k.frein || !conduite }, conduite);
      if (this.chaines.length) this.retenir(i, c, dt);
      this.circuits[i].world.step(h);
      c.apres(h);
      if (e.degage > 0) continue;
      // Le dôme du château : on s'y cogne comme à un mur (du dehors ; qui est déjà dedans y roule librement)
      const etait = dansLeDome(avant.x, avant.y, avant.z, 1.8);
      if (etait < 1 && dansLeDome(c.position.x, c.position.y, c.position.z, 1.8) > etait) {
        bute = true;
        const v = Math.hypot(c.velocity.length(), c.vz);
        if (v > 1.5 && this.temps - e.toc > 0.4) {
          e.toc = this.temps;
          this.monde.dome(i, c.position.clone().add(new THREE.Vector3(c.forward.x * 2, c.forward.y * 2, 0.7)), v);
        }
        c.rebondir(avant);
        break;
      }
      const touche = touches();
      if (CHATEAU && touche.length && !c.perce && this.achever(i, c, touche)) continue;
      if (CHATEAU && (c.giga || c.perce) && touche.length && this.percer(i, c, touche)) continue;
      if (touche.length > dedans && !this.sEcarte(c, touche) && !this.percuter(i, c, touche)) {
        bute = true;
        if (this.monde.city.fragiles?.has(this.monde.city.building[touche[0]])) c.rebondir(avant);
        else c.bloquer(avant, 0.25);
        break;
      }
      dedans = Math.min(dedans, touche.length);
    }
    if (DEHORS) this.debloquer(i, c, e, dt, k);
    // Les rampes qui sortent du château lancent toutes seules : même sans élan, on passe la muraille
    const { sous } = this.circuits[i];
    if (CHATEAU && c.surRampe && !c.vise && k.gaz > 0 && sous && [5, 6].includes(this.rampes.indexOf(sous)) && Math.cos(c.heading - sous.heading) > 0.8) {
      const f = c.forward;
      const v = c.speed;
      if (v < 15) c.lancer(c.velocity.x + f.x * Math.min(15 - v, 45 * dt), c.velocity.y + f.y * Math.min(15 - v, 45 * dt), c.vz);
    }
    // Une rampe turbo pousse la voiture qui la monte
    if (CHATEAU && sous?.boost && c.surRampe && k.gaz > 0 && Math.cos(c.heading - sous.heading) > 0.8) {
      const f = c.forward;
      if (c.speed < 36) c.lancer(c.velocity.x + f.x * 34 * dt, c.velocity.y + f.y * 34 * dt, c.vz);
      if (this.temps - e.plaque > 1.5) this.monde.elan(i, 'plaque');
      e.plaque = this.temps;
    }
    // Une lame bien chargée la freine
    if (e.charge > 25 && c.auSol) c.ralentir(Math.exp(-dt * Math.min(0.9, e.charge / 420)));
    e.vol = !c.auSol;
    if (e.vol && c.position.z > 0.8) e.air = this.temps;
    if (c.saute) {
      c.saute = false;
      this.monde.tremplin(i);
    }
    e.vz = c.vz;
    if (c.cogne > 2.5) this.monde.bouclier(i, new THREE.Vector3(c.position.x + Math.cos(c.heading) * 2, c.position.y + Math.sin(c.heading) * 2, c.position.z + 0.7), c.cogne);
    c.cogne = 0;
    const { x, y, z } = c.position;
    const lente = Math.hypot(c.velocity.length(), c.vz) < 1.8;
    const { fragiles } = this.monde.city;
    if (fragiles) {
      // Dans une tour du château, perchée dessus ou accrochée à son mur : elle est reposée un peu en arrière
      const dedansTour = [...fragiles.values()].some((f) => f.tour && Math.hypot(x - f.x, y - f.y) < 0.75 * f.rayon);
      const prise = lente && !c.surRampe && (dedansTour || z > 1.2 || (z > 0.6 && (bute || dedans > 0)) || (dedans > 0 && k.gaz !== 0));
      e.coince = prise ? e.coince + dt : Math.max(0, e.coince - dt * 2);
      if (e.coince > 1.1) {
        e.coince = 0;
        this.reculer(i, c);
        this.monde.degagee(i);
        return;
      }
    } else {
      // Coincée dans la tour : elle recule toute seule et retombe. Perchée pour de bon : elle explose
      const retenue = (bute || dedans > 0) && lente && e.degage <= 0 && (z > 0.8 || k.gaz !== 0);
      e.coince = retenue ? e.coince + dt : Math.max(0, e.coince - dt * 2);
      if (e.coince > (z > 0.8 && !c.auSol ? 0.45 : 1.5)) {
        e.coince = 0;
        e.degage = 1.6;
      }
      e.perche = z > 1.2 && lente && !c.surRampe ? e.perche + dt : Math.max(0, e.perche - dt * 0.7);
      if (e.perche > 4.5) {
        this.monde.exploser(i, new THREE.Vector3(x, y, z + 0.7));
        this.hors(i, 1.6);
        e.perche = 0;
        return;
      }
    }
    // Le dessus du bouclier ne porte pas : elle passe au travers et repart aussitôt du départ. (La cage monte jusqu'en
    // haut et on y entre par ses trous : là, c'est en touchant le bas)
    const toit = ZONE.sorte === 'cage' ? 1.6 : ZONE.bas + ZONE.haut - 0.9;
    if (profondeur(x, y) > 0 && z < toit && z > ZONE.bas - 1) {
      this.monde.renvoyer(i, new THREE.Vector3(x, y, z + 0.7));
      this.auDepart(i);
      return;
    }
    if (z < 1 && c.auSol && AMELIORATIONS.booster && this.temps - e.plaque > 0.9)
      for (const [px, py, cap] of PLAQUES) {
        const [dx, dy, cs, sn] = [x - px, y - py, Math.cos(cap), Math.sin(cap)];
        if (Math.abs(dx * cs + dy * sn) > PLAQUE.long / 2 + 1 || Math.abs(-dx * sn + dy * cs) > PLAQUE.large / 2 + 0.6) continue;
        e.plaque = this.temps;
        const f = c.forward.multiplyScalar(Math.sign(c.speed || 1) * ELAN);
        c.lancer(c.velocity.x + f.x, c.velocity.y + f.y, c.vz);
        this.monde.elan(i, 'plaque');
      }
    // Sur le toit : elle se remet sur ses roues toute seule
    e.toit = c.renversee && vite < 4 ? e.toit + dt : 0;
    if (e.toit > 1.5) {
      e.toit = 0;
      c.place(x, y, c.heading, Math.max(0, z) + 0.4);
    }
    if (z < FOND) this.perdre(i, e);
  }

  /** Ce qu'elle touche est derrière elle : elle s'en va, rien ne la retient. */
  private sEcarte(c: Voiture, touche: number[]): boolean {
    if (!DEHORS || c.velocity.length() > 9) return false;
    let d = 0;
    const { position } = this.monde.city;
    for (const u of touche) d += (position[3 * u] - c.position.x) * c.velocity.x + (position[3 * u + 1] - c.position.y) * c.velocity.y;
    return d < 0;
  }
  /** Gaz ouverts et elle n'avance pas : une poussée dans l'autre sens, puis, si rien n'y fait, elle est reposée un peu en arrière. */
  private debloquer(i: number, c: Voiture, e: Etat, dt: number, k: Commandes): void {
    const { x, y } = c.position;
    if (!k.gaz || k.frein || c.vise || e.gel > 0.5 || Math.hypot(x - e.figeX, y - e.figeY) > 0.9) {
      e.fige = 0;
      [e.figeX, e.figeY] = [x, y];
      return;
    }
    const avant = e.fige;
    e.fige += dt;
    if (avant < 0.8 && e.fige >= 0.8) {
      const f = c.forward.multiplyScalar(-Math.sign(k.gaz) * 5);
      c.lancer(f.x, f.y, 1.2);
    } else if (e.fige > 2.2) {
      e.fige = 0;
      this.reculer(i, c);
      this.monde.degagee(i);
    }
  }

  /** Elle s'arrache des blocs, vers l'extérieur de la tour (ou en marche arrière si elle est en plein milieu). */
  private degager(c: Voiture, e: Etat, dt: number, dedans: number): void {
    const { x, y } = c.position;
    const r = Math.hypot(x, y);
    const f = c.forward;
    const [dx, dy] = !DEHORS && r > 4 && r < 60 ? [x / r, y / r] : [-f.x, -f.y];
    c.lancer(dx * 6, dy * 6, e.degage > 1.55 ? 1.5 : c.vz);
    e.degage -= dt;
    // Libre : la physique normale reprend, avec un peu d'élan pour s'écarter
    if (!dedans && e.degage < 1.35) e.degage = 0;
  }

  /** La voiture rentre dans des cubes debout : elle passe à travers si elle a assez d'élan, sinon elle les entame. */
  private percuter(i: number, c: Voiture, touche: number[]): boolean {
    const { city } = this.monde;
    const v = Math.hypot(c.velocity.length(), c.vz);
    if (this.creuser(i, c, touche, v)) return false;
    let masse = 0;
    const nez = new THREE.Vector3();
    const compte: Record<Matiere, number> = { gris: 0, rouge: 0, obsidienne: 0, porte: 0 };
    for (const u of touche) {
      compte[matiere(city.material[u])]++;
      masse += poids(city.material[u]);
      nez.x += city.position[3 * u] / touche.length;
      nez.y += city.position[3 * u + 1] / touche.length;
      nez.z += city.position[3 * u + 2] / touche.length;
    }
    const garde = MASSE / (MASSE + 0.55 * masse);
    const quoi = (Object.keys(compte) as Matiere[]).reduce((a, b) => (compte[b] > compte[a] ? b : a));
    // (Les cubes sont dans le repère du bâtiment ; on frappe là, et on entend et voit le choc dans le monde)
    const la = new THREE.Vector3(...versMonde(nez.toArray()));
    const cm = (a: number) => Math.round(a * 100) / 100;
    const [fx, fy] = PLATEAU.actif && Math.hypot(nez.x, nez.y) < PLATEAU.rayon ? direction([c.velocity.x, c.velocity.y, 0]) : [c.velocity.x, c.velocity.y];
    const f = new THREE.Vector2(fx, fy).normalize();
    const passe = v * garde > 5;
    if (v < 6) {
      if (!passe && v > 2) this.monde.heurt(i, la, v, false, quoi);
      if (!passe) return false;
    }
    // Plus elle va vite, plus le trou est gros
    const gros = (0.72 + borne((v - 10) / 40, 0, 1) * 1.1) * (passe ? 1 : 0.9) * (1 + 0.2 * AMELIORATIONS.chocs);
    const coups: Coup[] = [[cm(nez.x), cm(nez.y), cm(nez.z), cm(gros), cm(v * 0.5), 0.15, 0]];
    if (passe) for (const o of [-0.8, 0.8]) coups.push([cm(nez.x - f.y * o), cm(nez.y + f.x * o), cm(nez.z), cm(Math.max(0.7, gros * 0.75)), cm(v * 0.45), 0.12, 0]);
    this.monde.frapper(coups, i);
    this.monde.heurt(i, la, v, passe, quoi);
    if (passe) c.ralentir(garde);
    return passe;
  }

  /**
   * Au château, la règle de casse (casse.ts) : on creuse, bloc par bloc. Les deux blocs pris de plein fouet cassent (quatre
   * avec le booster ou en retombant d'un saut), leurs voisins s'abîment d'un cran, ceux de derrière n'ont rien ; et elle
   * rebondit, toujours.
   */
  private creuser(i: number, c: Voiture, touche: number[], v: number): boolean {
    const { city } = this.monde;
    if (!city.fragiles || !touche.length) return false;
    const t = city.building[touche[0]];
    const f = city.fragiles.get(t);
    if (!f) return false;
    const e = this.etats[i];
    const nez = c.position.clone().add(new THREE.Vector3(c.forward.x * 2, c.forward.y * 2, 0.7));
    const vite = c.velocity.length();
    const [dx, dy] = vite > 1 ? [c.velocity.x / vite, c.velocity.y / vite] : [c.forward.x, c.forward.y];
    const compte = new Map<number, number>();
    let obsidienne = 0;
    // (Un peu plus loin que le nez : la face d'une tour est ronde)
    for (const u of new Set([...touche, ...sweep(city, c.position.x + dx * 0.4, c.position.y + dy * 0.4, c.heading, TAILLE, c.position.z)])) {
      if (city.building[u] !== t) continue;
      const s = f.de.get(u);
      if (s === undefined) obsidienne++;
      else compte.set(s, (compte.get(s) ?? 0) + 1);
    }
    const [s0] = [...compte].reduce((m, x) => (x[1] > m[1] ? x : m), [-1, 0]);
    const n0 = [...compte.values()].reduce((n, x) => n + x, 0);
    const fort = v > TROP_LENT;
    // (Une seule brèche par saut : prise dans la tour, elle rebondit sans tout casser)
    if (this.temps - e.toc < (fort ? 1.3 : 0.7)) return true;
    if (v > 2) e.toc = this.temps;
    const cogner = (quoi: Matiere) => {
      if (v > 2) this.monde.heurt(i, nez, v, false, quoi);
      return true;
    };
    // (Le socle noir ne casse pas, sauf à passer au-dessus)
    if (n0 < 2 && (nez.z < 1.9 || !f.tour)) return cogner('obsidienne');
    if (obsidienne > 2 * n0 && n0 < 5 && nez.z < 1.9) return cogner('obsidienne');
    const m = f.matieres[Math.max(0, s0)];
    if (m === 'porte') return cogner('porte');
    if (m === 'metal') {
      if (v > 3) this.monde.blindee(i, nez, v);
      return true;
    }
    if (!fort) {
      if (v > 2) this.monde.toc(i, nez);
      return true;
    }
    if (this.monde.garde(t)) {
      this.monde.heurt(i, nez, v, false, 'gris');
      this.monde.gardee(i);
      return true;
    }
    const r = reglageDe(f);
    const { nets, voisins } = this.choc(f, t, c, nez, v);
    this.monde.frapper([...nets.map((s): Coup => [t, s, 0, NET, 0, 0, 6]), ...voisins.map((s): Coup => [t, s, 0, r.autour * COUP + AMELIORATIONS.chocs, 0, 0, 6])], i);
    this.monde.heurt(i, nez, v, false, 'gris');
    return true;
  }
  /** Les blocs qu'un choc de plein fouet casse, et ceux qu'il abîme. */
  private choc(f: Fragile, t: number, c: Voiture, nez: THREE.Vector3, v: number): { nets: number[]; voisins: number[] } {
    const r = reglageDe(f);
    return front(f, nez.toArray(), Math.round((c.giga ? gigaDe(AMELIORATIONS.giga).choc * REGLAGE.boost : 1) * combatDe(f).choc * (this.monde.gelee(t) ? FRAGILE : 1) * (r.blocs + (c.allumee ? r.roquette * (CHATEAU ? 0.4 : 1) : 0) + r.vitesse * Math.max(0, (v * 3.6 - 70) / 10))));
  }
  /**
   * Le choc de trop : la tour ne tenait plus qu'à un fil, ou ce coup-là la fait tomber. La voiture ne rebondit pas : elle passe
   * au travers en gardant son élan, et tout éclate autour d'elle à cet instant. Faux si la tour tient encore.
   */
  private achever(i: number, c: Voiture, touche: number[]): boolean {
    const { city } = this.monde;
    const v = Math.hypot(c.velocity.length(), c.vz);
    const e = this.etats[i];
    if (v <= TROP_LENT || this.temps - e.toc < 0.5) return false;
    const t = city.building[touche[0]];
    const f = city.fragiles?.get(t);
    if (!f?.tour || !TENDRES.has(f.matieres[0]) || this.monde.garde(t)) return false;
    const vite = Math.max(1, c.velocity.length());
    const nez = c.position.clone().add(new THREE.Vector3((c.velocity.x / vite) * 2, (c.velocity.y / vite) * 2, 0.7));
    const { nets, voisins } = this.choc(f, t, c, nez, v);
    // (Au pied, sur la pierre noire, un choc ne casse rien : il faut qu'elle soit déjà prête à tomber)
    const noir = touche.every((u) => !f.de.has(u));
    if (!this.monde.mure(t, noir ? undefined : nets)) return false;
    // (Le premier coup porte la marque : l'hôte fait tout tomber d'un bloc)
    const s0 = nets[0] ?? voisins[0] ?? 0;
    c.troues.clear();
    this.monde.frapper([[t, s0, 0, NET, 1, 0, 6], ...nets.slice(1).map((s): Coup => [t, s, 0, NET, 0, 0, 6])], i);
    this.monde.acheve(i, nez);
    // (Le temps de ressortir de l'autre côté : le socle noir, lui, ne tombe pas)
    c.perce = 0.9;
    c.acheve = t;
    return this.percer(i, c, touche);
  }
  /**
   * Le giga boost amélioré traverse une tour en bois : il casse une part de ce qui est dans son tunnel, et abîme le reste. On traverse
   * aussi, sans boost, une tour qu'on vient d'achever. Sur toutes les autres, faux : elle cogne et rebondit. Les murailles, le métal
   * et ce qui ne craint encore rien l'arrêtent comme d'habitude (faux) ; la pierre noire ne casse pas, il passe au-dessus.
   */
  private percer(i: number, c: Voiture, touche: number[]): boolean {
    const { city } = this.monde;
    if (!city.fragiles) return false;
    const bats = new Set(touche.map((u) => city.building[u]));
    let monte = 0;
    for (const t of bats) {
      const f = city.fragiles.get(t);
      if (!f || this.monde.garde(t)) return false;
      if (f.tour && !(c.perce && c.acheve === t) && !(gigaDe(AMELIORATIONS.giga).perceBois && traversable(f))) return false;
      const noirs = touche.filter((u) => city.building[u] === t && !f.de.has(u));
      const dur = touche.some((u) => city.building[u] === t && f.de.has(u) && !TENDRES.has(f.matieres[f.de.get(u)!]));
      if (dur || (noirs.length && !f.tour)) return false;
      if (noirs.length && c.position.z < 2.4) monte = Math.min(0.45, Math.max(0.05, 2.4 - c.position.z));
    }
    const e = this.etats[i];
    const vite = Math.max(1, c.velocity.length());
    const [dx, dy] = c.velocity.length() > 3 ? [c.velocity.x / vite, c.velocity.y / vite] : [c.forward.x, c.forward.y];
    const { x, y, z } = c.position;
    const coups: Coup[] = [];
    for (const t of bats) {
      const f = city.fragiles.get(t)!;
      const { nets, voisins } = tunnel(f, [x, y, z], [dx, dy], gigaDe(AMELIORATIONS.giga).tunnel * (this.monde.gelee(t) ? TUNNEL_GELE : 1));
      // (Chaque bloc ne prend qu'un coup par passage, même si la voiture reste longtemps dans la tour)
      const neufs = (l: number[]) => l.filter((s) => !c.troues.has(65536 * t + s) && c.troues.add(65536 * t + s));
      const abime = reglageDe(f).autour * COUP + AMELIORATIONS.chocs;
      const part = f.tour ? gigaDe(AMELIORATIONS.giga).part * REGLAGE.boost : 1;
      for (const s of neufs(nets)) coups.push([t, s, 0, Math.random() < part ? NET : abime, 0, 0, 6]);
      for (const s of neufs(voisins)) coups.push([t, s, 0, abime, 0, 0, 6]);
    }
    if (!c.perce) {
      const nez = new THREE.Vector3(x + dx * 2, y + dy * 2, z + 0.7);
      this.monde.traverse(i, nez);
      this.monde.heurt(i, nez, vite, true, 'gris');
    }
    if (coups.length) this.monde.frapper(coups, i);
    e.toc = this.temps;
    e.coince = e.fige = 0;
    c.traverser(monte);
    return true;
  }
  /** Un joueur à pied : il marche, court, saute, et pousse les gravats avec sa pelle. Le bouclier ne l'arrête pas. */
  private marcher(i: number, p: Pieton, e: Etat, dt: number, k: Commandes): void {
    const cap = k.cap ?? p.heading;
    const [c, s] = [Math.cos(cap), Math.sin(cap)];
    const veut = new THREE.Vector2(c * k.gaz - s * k.tourne, s * k.gaz + c * k.tourne);
    const l = veut.length();
    if (l > 0) {
      veut.multiplyScalar((k.boost ? PIETON.course : PIETON.marche) / l);
      const tour = angle(Math.atan2(veut.y, veut.x) - p.heading);
      p.yawRate = borne(tour * 10, -7, 7);
    } else p.yawRate = 0;
    p.heading += p.yawRate * dt;
    p.velocity.lerp(veut, 1 - Math.exp(-dt * (e.vol ? 1.5 : this.monde.glace && p.position.z < 0.5 ? 2.4 : 10)));
    const dans = (x: number, y: number, z: number) => sweep(this.monde.city, x, y, 0, [0.6, 0.6, 1.6], z).length;
    const { x, y, z } = p.position;
    const deja = dans(x, y, z);
    // Un axe après l'autre : il glisse le long des murs
    for (const axe of ['x', 'y'] as const) {
      const old = p.position[axe];
      p.position[axe] += p.velocity[axe] * dt;
      const sol = this.sol(p.position.x, p.position.y, p.position.z, 0.6);
      const haut = Math.max(p.position.z, sol);
      if (sol - p.position.z > 0.75 || dans(p.position.x, p.position.y, haut) > deja) {
        p.position[axe] = old;
        p.velocity[axe] = 0;
      }
    }
    const sol = this.sol(p.position.x, p.position.y, p.position.z, 0.6);
    if (!e.vol && k.frein) {
      e.vol = true;
      e.vz = 5.4;
    }
    if (e.vol || sol < z - 0.5) {
      e.vol = true;
      e.vz -= 9.81 * dt;
      p.position.z += e.vz * dt;
      if (p.position.z <= sol && e.vz <= 0) {
        p.position.z = sol;
        e.vz = 0;
        e.vol = false;
      }
    } else p.position.z += (sol - p.position.z) * Math.min(1, dt * 15);
    p.enLair = e.vol;
    if (p.position.z < NOYE && dansLaRiviere(p.position.x, p.position.y)) return this.couler(i, e);
    if (p.position.z < FOND) this.perdre(i, e);
  }
  /** Le grand coup de pelle : d'où part la poussée. */
  coupDePelle(i: number): number[] | null {
    const p = this.tous[i];
    if (!(p instanceof Pieton) || p.coup > 0 || this.etats[i].mort) return null;
    p.coup = 0.7;
    const f = p.forward;
    return [p.position.x + f.x * 0.2, p.position.y + f.y * 0.2, p.position.z + 0.1];
  }

  /** Tombé à l'eau : il revient au camp. */
  private couler(i: number, e: Etat): void {
    if (e.mort > 0) return;
    if (!e.noie) this.monde.noyee(i, this.tous[i].position.clone());
    this.hors(i, 1.2);
  }
  private perdre(i: number, e: Etat): void {
    if (e.mort > 0) return;
    this.hors(i, 2);
    this.monde.avale(i);
  }
  /** Hors jeu un moment, puis retour au départ. */
  hors(i: number, duree: number): void {
    this.etats[i].mort = this.temps + duree;
    this.tous[i].object.visible = false;
    if (i === GRUE_I) this.lacher();
  }

  private bull(i: number, b: Bulldozer, e: Etat, dt: number, k: Commandes): void {
    const { city, tours } = this.monde;
    const M = b.mesures;
    const grand = M === GRAND_BULL;
    // Chargé, il ralentit
    const force = 1 / (1 + e.charge / 1100);
    b.leve = borne(b.leve + k.b * dt * 0.9, 0, 1);
    const boite = (de: number, long: number, large: number, haut = 0) => {
      const f = b.forward;
      return sweep(city, b.position.x + f.x * de, b.position.y + f.y * de, b.heading, [long, large, grand ? 2.3 : 1.7], b.position.z + haut);
    };
    const debout = () => [...boite(...M.corps), ...boite(...M.lame, b.leve * M.leve)];
    const dedans = debout().length;
    b.avancer(dt, k.gaz, k.tourne, ((k.boost ? 10 : 8) + (DEHORS ? 4 : 0) + 3 * AMELIORATIONS.bull) * force, 1.05);
    this.buter(i, b, M.rect);
    e.effort = Math.min(1, e.charge / 450) * Math.min(1, Math.abs(b.speed) / 2);
    const chute = this.sol(b.position.x, b.position.y, b.position.z);
    if (chute < b.position.z - 0.3) {
      e.vz -= 9.81 * dt;
      b.position.z += e.vz * dt;
      if (b.position.z < NOYE && dansLaRiviere(b.position.x, b.position.y)) return this.couler(i, e);
      if (b.position.z < FOND) return this.perdre(i, e);
    } else {
      e.vz = 0;
      if (chute - b.position.z > 0.4 || this.surRampe(b.position, b.heading, grand ? 6 : 4.6, grand ? 5 : 3.4)) return b.undo();
      b.position.z = Math.max(0, chute);
    }
    const touche = debout();
    if (!touche.length || touche.length <= dedans) return;
    // Il ne pousse qu'une colonne aussi haute que lui : la tour est trop lourde
    const haut = Math.ceil(M.taille[2] / VOXEL);
    const lourd = touche.some((v) => {
      const o = city.building[v];
      if (!this.monde.siege && !tours.includes(o)) return false;
      const { w, d, h, cells } = city.buildings[o];
      let n = 0;
      for (let c = city.cell[v] % (w * d); n <= haut && c < w * d * h; c += w * d) if (cells[c] >= 0 && city.state[cells[c]] === State.Fixed) n++;
      return n > haut;
    });
    // Au château, un muret cède sous la lame, bloc par bloc
    const murets: Coup[] = [];
    for (const v of touche) {
      const o = city.building[v];
      const f = city.fragiles?.get(o);
      if (!f || f.tour || !f.sections.length) continue;
      const q = f.de.get(v);
      if (q !== undefined && f.matieres[q] === 'muret' && !murets.some((c) => c[0] === o && c[1] === q)) murets.push([o, q, 0, NET, 0, 0, 6]);
    }
    if (murets.length) {
      if (this.temps - e.toc < 0.18) return b.undo();
      e.toc = this.temps;
      this.monde.frapper(murets, i);
      this.monde.heurt(i, b.position.clone().add(new THREE.Vector3(b.forward.x * M.lame[0], b.forward.y * M.lame[0], 0.8)), 6, false, 'gris');
      return b.undo();
    }
    if (lourd) {
      if (Math.abs(b.speed) > 0.3 && this.temps - e.dernierLourd > 2.5) {
        e.dernierLourd = this.temps;
        this.monde.lourd(i);
      }
      return b.undo();
    }
    const coups: Coup[] = [];
    for (const v of touche) {
      const p = [0, 1, 2].map((a) => city.position[3 * v + a]);
      if (coups.length < 10 && !coups.some((c) => Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]) < 0.6)) coups.push([p[0], p[1], p[2], 0.7, 3, 0, 0]);
    }
    this.monde.frapper(coups, i);
  }

  /** Dans les airs, une nouvelle pression sur une direction lâche une bouffée ; la garder enfoncée en lâche d'autres. */
  private propulser(i: number, c: Voiture, e: Etat, k: Commandes): void {
    if (c.auSol || c.position.z < 0.5) {
      e.jetAu = null;
      e.jets = JET.combien;
      return;
    }
    // (Les gaz tenus depuis le sol ne comptent pas : il faut réappuyer)
    e.jetAu ??= [k.gaz, k.tourne];
    if (k.gaz !== e.jetAu[0]) e.jetAu[0] = NaN;
    if (k.tourne !== e.jetAu[1]) e.jetAu[1] = NaN;
    const [haut, cote] = [Number.isNaN(e.jetAu[0]) ? k.gaz : 0, Number.isNaN(e.jetAu[1]) ? k.tourne : 0];
    if ((!haut && !cote) || e.jets <= 0 || this.temps < e.jetQuand) return;
    e.jetQuand = this.temps + JET.repos;
    e.jets--;
    c.bouffee(cote, haut);
    for (const [v, s] of [[cote, cote > 0 ? 0 : 1], [haut, haut > 0 ? 2 : 3]]) if (v) this.monde.jet(i, s);
    e.jet = ((e.jet >> 4) + 1) * 16 + (cote > 0 ? 1 : cote < 0 ? 2 : 0) + (haut > 0 ? 4 : haut < 0 ? 8 : 0);
  }

  /** La voiture-bélier : très lente ; ce que son tronc touche, elle l'enfonce, puis elle recule d'un pas. */
  private enfoncer(i: number, b: VoitureBelier, e: Etat, dt: number, k: Commandes): void {
    b.gel = e.gel;
    const boite = () => {
      const f = b.forward;
      return sweep(this.monde.city, b.position.x + f.x * BELIER.milieu, b.position.y + f.y * BELIER.milieu, b.heading, [...BELIER.taille], b.position.z + 0.3);
    };
    const devant = () => {
      const [x, y, z] = b.tete();
      const f = b.forward;
      return sweep(this.monde.city, x - f.x * 0.4, y - f.y * 0.4, b.heading, [1.6, 1, 1], z - 0.7);
    };
    const dedans = boite().length;
    const allure = BELIER.vitesse * (1 - 0.65 * e.gel) * (1 + 0.2 * AMELIORATIONS.allure);
    if (b.recul > 0) b.avancer(dt, -0.8, 0, allure, 0.7);
    else b.avancer(dt, k.gaz, k.tourne, allure, 0.75);
    this.buter(i, b, BELIER_RECT);
    if (dansLeTrou(b.position.x, b.position.y)) {
      e.vz -= 9.81 * dt;
      b.position.z += e.vz * dt;
      if (b.position.z < FOND) this.perdre(i, e);
      return;
    }
    e.vz = 0;
    if (this.surRampe(b.position, b.heading, 8, 3)) return b.undo();
    const v = b.speed;
    const tete = devant();
    if (tete.length && v > BELIER.minimum && b.recul <= 0) {
      const { city } = this.monde;
      const at = b.tete();
      const compte: Record<Matiere, number> = { gris: 0, rouge: 0, obsidienne: 0, porte: 0 };
      for (const u of tete) compte[matiere(city.material[u])]++;
      const quoi: Matiere = compte.porte ? 'porte' : compte.gris ? 'gris' : compte.rouge ? 'rouge' : 'obsidienne';
      const cm = (a: number) => Math.round(a * 100) / 100;
      if (quoi !== 'obsidienne') this.monde.frapper([[cm(at[0] + b.forward.x * 0.5), cm(at[1] + b.forward.y * 0.5), cm(at[2]), cm(BELIER.trou + 0.4 * AMELIORATIONS.belier), 9, 0.15, 3]], i);
      this.monde.heurt(i, new THREE.Vector3(...at), 24, quoi !== 'obsidienne', quoi);
      b.undo();
      b.cogner();
      b.quand = this.temps;
      return;
    }
    const bute = boite();
    if (bute.length <= dedans) return;
    b.undo();
    // La caisse bute sur ce que le tronc a laissé : on cogne là, tant qu'on pousse
    const { city } = this.monde;
    const reste = bute.filter((u) => matiere(city.material[u]) !== 'obsidienne');
    if (k.gaz <= 0.1 || b.recul > 0 || this.temps - b.quand < 1.3 || !reste.length) return;
    b.quand = this.temps;
    const u0 = reste[Math.floor(Math.random() * reste.length)];
    const au = [0, 1, 2].map((a) => Math.round(100 * city.position[3 * u0 + a]) / 100);
    this.monde.frapper([[au[0], au[1], au[2], BELIER.trou + 0.4 * AMELIORATIONS.belier, 9, 0.15, 3]], i);
    this.monde.heurt(i, new THREE.Vector3(...au), 24, true, matiere(city.material[reste[0]]));
    b.cogner();
  }

  private conduireGrue(i: number, g: Grue, e: Etat, dt: number, k: Commandes): void {
    const long = GRUE.taille[0];
    const dedans = sweep(this.monde.city, g.position.x, g.position.y, g.heading, [...GRUE.taille]).length;
    g.avancer(dt, k.gaz, k.tourne, DEHORS ? 11 : 6.5, 0.7);
    this.buter(i, g, GRUE_RECT);
    if (dansLeTrou(g.position.x, g.position.y)) {
      e.vz -= 9.81 * dt;
      g.position.z += e.vz * dt;
      if (g.position.z < FOND) this.perdre(i, e);
      return;
    }
    if (sweep(this.monde.city, g.position.x, g.position.y, g.heading, [...GRUE.taille]).length > dedans || this.surRampe(g.position, g.heading, long, 4)) g.undo();
    g.fleche = angle(g.fleche + k.a * dt * 0.8);
    g.portee = borne(g.portee + k.b * dt * 7, GRUE.portee[0], GRUE.portee[1]);
    const veut = g.tient >= 0 ? RAMPE.haut + (this.rampes[g.tient].vrille ? 5.2 : 3.2) : 7;
    g.crochet += borne(veut - g.crochet, -7 * dt, 7 * dt);
    if (g.tient >= 0) {
      const p = g.auCrochet();
      const r = this.rampes[g.tient];
      r.position.set(p.x, p.y, Math.max(0, g.crochet - RAMPE.haut - (r.vrille ? 2.6 : 0.6)));
      r.heading += g.yawRate * dt + k.a * dt * 0.8;
    }
  }
  /** Espace : accrocher la rampe sous le crochet, ou poser celle qu'on tient. */
  crocheter(): 'prise' | 'posée' | 'rien' | 'non' {
    const g = this.grue;
    if (g.tient >= 0) {
      const { x, y } = this.rampes[g.tient].position;
      if (dansLeTrou(x, y, 4) || profondeur(x, y, 5.6) > 0 || Math.hypot(x, y) > LIMITE - 6) return 'non';
      if (this.rampes.some((r, k) => k !== g.tient && Math.hypot(r.position.x - x, r.position.y - y) < RAMPE.large)) return 'non';
      this.lacher();
      return 'posée';
    }
    const p = g.auCrochet();
    let proche = -1;
    let d = 5;
    this.rampes.forEach((r, k) => {
      const l = Math.hypot(r.position.x - p.x, r.position.y - p.y);
      if (l < d) [proche, d] = [k, l];
    });
    if (proche < 0) return 'rien';
    g.tient = proche;
    g.crochet = RAMPE.haut + 0.6;
    return 'prise';
  }
  /** « Le jeu du château » : la grande rampe remplace la première, face à la deuxième tour et au château derrière. */
  grandir(): void {
    const [x, y] = PLAINE.plan!.tours[1];
    this.rampes[4].place(x + 39, y, Math.PI);
  }
  /** Les plaques latérales du petit bulldozer. */
  elargir(oui: boolean): void {
    this.bulls[0].plaquer(oui, 0xf0b41c);
  }
  /** Une rampe achetée arrive au campement. */
  livrer(n: number): void {
    this.rampes[3 + n]?.place(...LIVRAISON[n]);
  }
  livrerRemorque(n: number, parAvion = false): void {
    const r = this.remorques[n];
    if (!r) return;
    r.blocs = 0xffffffff;
    r.retour = -1;
    r.air = parAvion ? -1 : 0;
    r.place(...REMISE[n]);
  }
  /** La petite rampe `k`, laissée loin, revient à sa place au camp ; faux si on ne peut pas. */
  rappelable(k: number): boolean {
    const r = this.remorques[k];
    const [x, y] = REMISE[k] ?? [0, 0];
    return !!r?.blocs && !r.air && Math.abs(r.position.x) < 600 && Math.hypot(r.position.x - x, r.position.y - y) > 10
      && !this.tous.some((m, i) => i < ENGINS && !this.etats[i].mort && Math.hypot(m.position.x - x, m.position.y - y) < 5);
  }
  rappeler(k: number): void {
    this.atteler(k, -1);
    this.remorques[k].place(...REMISE[k]);
    this.remorques[k].begin();
  }
  private lacher(): void {
    if (this.grue.tient < 0) return;
    const r = this.rampes[this.grue.tient];
    r.position.z = 0;
    if (dansLeTrou(r.position.x, r.position.y, 4)) r.place(...RAMPES[this.grue.tient]);
    this.grue.tient = -1;
  }

  /**
   * De combien (m) un engin (son rectangle : arrière, avant, demi-largeur) mord sur la zone du bouclier, et par où il
   * en sort au plus court. Les deux rectangles sont comparés suivant les axes de chacun : de biais, le coin compte
   * pour de vrai, pas un grand carré autour de l'engin.
   */
  private dansZone(m: Machine, [u0, u1, w]: readonly number[]): { fond: number; nx: number; ny: number } {
    const [c, s] = [Math.cos(m.heading), Math.sin(m.heading)];
    const [u, l] = [(u0 + u1) / 2, (u1 - u0) / 2];
    const [zx, zy] = [(ZONE.x0 + ZONE.x1) / 2, (ZONE.y0 + ZONE.y1) / 2];
    const [hx, hy] = [(ZONE.x1 - ZONE.x0) / 2 - FROLE, (ZONE.y1 - ZONE.y0) / 2 - FROLE];
    const [dx, dy] = [m.position.x + u * c - zx, m.position.y + u * s - zy];
    // Le bouclier est monté : on passe dessous
    if (ZONE.bas > 4.4) return { fond: 0, nx: 0, ny: 0 };
    let sortie = { fond: Infinity, nx: 0, ny: 0 };
    for (const [ax, ay] of [[1, 0], [0, 1], [c, s], [-s, c]]) {
      const d = dx * ax + dy * ay;
      const portee = Math.abs(c * ax + s * ay) * l + Math.abs(-s * ax + c * ay) * w + Math.abs(ax) * hx + Math.abs(ay) * hy;
      const fond = portee - Math.abs(d);
      if (fond < sortie.fond) sortie = { fond, nx: ax * Math.sign(d || 1), ny: ay * Math.sign(d || 1) };
    }
    return sortie;
  }
  /** Le bouclier arrête l'engin : il glisse le long, et ne cogne que s'il fonce dedans. */
  private buter(i: number, m: Grue | Bulldozer | VoitureBelier, rect: readonly number[]): void {
    const { fond, nx, ny } = this.dansZone(m, rect);
    if (fond <= 0) return;
    // (Pris dessous quand il redescend : il le pousse dehors sans à-coup)
    const pas = fond > 0.8 ? 0.12 : Math.min(fond, 0.4);
    m.position.x += nx * pas;
    m.position.y += ny * pas;
    const vers = -(m.velocity.x * nx + m.velocity.y * ny);
    if (vers <= 0) return;
    m.velocity.x += vers * nx;
    m.velocity.y += vers * ny;
    if (vers > 2.5 && this.temps - this.etats[i].dernierLourd > 1) {
      this.etats[i].dernierLourd = this.temps;
      const f = m.forward;
      this.monde.bouclier(i, new THREE.Vector3(borne(m.position.x + f.x * rect[1], ZONE.x0, ZONE.x1), borne(m.position.y + f.y * rect[1], ZONE.y0, ZONE.y1), 1.5), vers);
    }
  }

  /** Une rampe posée sous l'emprise d'un engin (long × large). */
  private surRampe(p: THREE.Vector3, cap: number, long: number, large: number): boolean {
    const [c, s] = [Math.cos(cap), Math.sin(cap)];
    for (const u of [-0.5, 0, 0.5]) for (const v of [-0.5, 0.5]) for (const r of this.rampes) if (r.occupe(p.x + u * long * c - v * large * s, p.y + u * long * s + v * large * c)) return true;
    return false;
  }

  /** Un muret ou un bloc mobile repousse les engins et les joueurs à pied (les voitures le heurtent pour de vrai). */
  private contourner(m: Machine, rayon: number): void {
    for (const o of this.monde.obstacles) {
      const [x, y] = ou(o);
      const [c, s] = [Math.cos(o.cap), Math.sin(o.cap)];
      const [dx, dy] = [m.position.x - x, m.position.y - y];
      if (Math.abs(dx) + Math.abs(dy) > 16 || m.position.z > o.taille[2]) continue;
      const [u, v] = [dx * c + dy * s, -dx * s + dy * c];
      const [a, b] = [o.taille[0] / 2, o.taille[1] / 2];
      let [nu, nv] = [u - borne(u, -a, a), v - borne(v, -b, b)];
      let d = Math.hypot(nu, nv);
      if (d >= rayon) continue;
      if (d < 0.01) [nu, nv, d] = [Math.sign(u) || 1, 0, 1];
      const trop = Math.min(0.3, rayon - (Math.abs(u) < a && Math.abs(v) < b ? 0 : d));
      m.position.x += ((nu * c - nv * s) / d) * trop;
      m.position.y += ((nu * s + nv * c) / d) * trop;
    }
  }
  private limites(m: Machine, dt: number): number {
    const v = m.velocity.length();
    const { x, y } = m.position;
    if (!(m instanceof Voiture) && dansLeDome(x, y, 0, m instanceof Pieton ? 0.4 : 3)) {
      const [d, R] = [Math.hypot(x - DOME.x, y - DOME.y) || 1, DOME.r + (m instanceof Pieton ? 0.4 : 3)];
      m.position.x = DOME.x + ((x - DOME.x) * R) / d;
      m.position.y = DOME.y + ((y - DOME.y) * R) / d;
    }
    const r = Math.hypot(x, y);
    if (r > LIMITE) {
      m.position.x *= LIMITE / r;
      m.position.y *= LIMITE / r;
      m.velocity.multiplyScalar(Math.exp(-dt * 6));
      return v;
    }
    return 0;
  }
  /** Les roquettes au sol : la première voiture qui passe la prend sur son toit. Tous les ordinateurs le voient pareil. */
  ramasser(): void {
    ROQUETTES.forEach(([x, y], k) => {
      if (this.temps < this.roquettes[k]) return;
      for (const [i, c] of this.voitures.entries()) {
        if (this.etats[i].mort || Math.hypot(c.position.x - x, c.position.y - y) > 3.2 || c.position.z > 2) continue;
        if (c.roquette >= ROQUETTE.duree * 0.95) continue;
        this.roquettes[k] = this.temps + 12;
        if (this.monde.maitre(i)) {
          c.roquette = ROQUETTE.duree;
          this.monde.elan(i, 'roquette');
        }
        break;
      }
    });
  }

  /** L'emprise d'un engin : arrière, avant, demi-largeur (m). */
  emprise(i: number): readonly [number, number, number] {
    const g = GENRES[i];
    if (g === 'voiture') return VOITURE_RECT;
    if (g === 'grue') return GRUE_RECT;
    if (g === 'belier') return BELIER_RECT;
    if (g === 'pied') return PIED_RECT;
    return (this.tous[i] as Bulldozer).mesures.rect;
  }

  /** Les engins ne se traversent pas : chacun s'écarte, et la vitesse passe de l'un à l'autre. */
  private entreEux(dt: number): void {
    for (let i = 0; i < this.tous.length; i++)
      for (let j = 0; j < this.tous.length; j++) {
        if (i === j || (i >= ENGINS && !this.monde.conduit(i)) || (j >= ENGINS && !this.monde.conduit(j)) || !this.monde.maitre(i) || this.etats[i].mort || this.etats[j].mort) continue;
        const [a, b] = [this.tous[i], this.tous[j]];
        if (Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y) > 14) continue;
        const [trop, ux, uy] = croise(a, this.emprise(i), b, this.emprise(j));
        if (trop <= 0 || Math.abs(a.position.z - b.position.z) > (i < VOITURES && j < VOITURES ? 0.85 : 2.2)) continue;
        // Le plus léger s'écarte : le piéton devant tout le monde, la voiture devant les engins
        const rang = (n: number) => (n >= ENGINS ? 0 : n < VOITURES ? 1 : 2);
        const part = rang(i) < rang(j) ? 1 : rang(i) > rang(j) ? 0 : 0.5;
        if (!part) continue;
        a.position.x += ux * trop * part;
        a.position.y += uy * trop * part;
        const choc = (a.velocity.x - b.velocity.x) * ux + (a.velocity.y - b.velocity.y) * uy;
        if (choc >= 0) continue;
        a.velocity.x -= ux * choc * 0.7;
        a.velocity.y -= uy * choc * 0.7;
        if (i >= ENGINS && choc < -7) {
          this.etats[i].vz = Math.min(8, -choc * 0.4);
          this.etats[i].vol = true;
        }
        if (choc < -4) this.monde.heurt(i, new THREE.Vector3((a.position.x + b.position.x) / 2, (a.position.y + b.position.y) / 2, a.position.z + 0.7), -choc, false);
        if (j < VOITURES) this.monde.bousculer(j, -ux * trop * 0.3, -uy * trop * 0.3, ux * choc * 0.5, uy * choc * 0.5);
        void dt;
      }
  }
  bousculer(i: number, dx: number, dy: number, vx: number, vy: number): void {
    const m = this.tous[i];
    m.position.x += borne(dx, -0.5, 0.5);
    m.position.y += borne(dy, -0.5, 0.5);
    m.velocity.x += borne(vx, -25, 25);
    m.velocity.y += borne(vy, -25, 25);
  }

  // ---------------------------------------------------------------- réseau
  pose(i: number): Pose {
    const m = this.tous[i];
    const e = this.etats[i];
    const r = (v: number) => Math.round(v * 1000) / 1000;
    const vals = [m.position.x, m.position.y, m.position.z, m.heading, m.velocity.x, m.velocity.y, e.vol ? e.vz || 0.01 : 0, m.yawRate];
    if (m instanceof Voiture) vals.push(...m.q.toArray(), m.steer, m.skid, m.revs, m.gear, m.freine ? 1 : 0, m.roquette, m.allumee ? 1 : 0, e.vie, e.feu, e.gel, e.vitre, e.jet, this.equipe[i], m.etincelle + 4 * m.niveauTurbo, m.patin, m.salto, m.bulle);
    if (m instanceof Grue) vals.push(m.fleche, m.portee, m.crochet, m.tient);
    if (m instanceof Bulldozer) vals.push(e.effort, m.leve, e.vie);
    if (m instanceof VoitureBelier) vals.push(e.vie, e.feu, e.gel, e.vitre, m.recul);
    if (m instanceof Pieton) vals.push(...m.vise);
    return e.mort > 0 ? { i, e: vals.map(r), m: r(e.mort - this.temps) } : { i, e: vals.map(r) };
  }
  recevoir(p: Pose, tout = false): void {
    const m = this.tous[p.i];
    const e = this.etats[p.i];
    if (!m || (!tout && this.monde.maitre(p.i))) return;
    const [x, y, z, cap, vx, vy, vz, w] = p.e;
    if (p.m) {
      if (!e.mort) this.hors(p.i, p.m);
      e.mort = this.temps + p.m + 1;
      return;
    }
    if (e.mort > 0) {
      e.mort = 0;
      m.object.visible = true;
      m.place(x, y, cap);
    }
    if (tout || Math.hypot(m.position.x - x, m.position.y - y) > 12) {
      m.place(x, y, cap);
      m.position.z = z;
      m.begin();
    }
    e.cible = { p: new THREE.Vector3(x, y, z), v: new THREE.Vector3(vx, vy, vz), cap, w, q: null, vieux: 0 };
    e.vol = vz !== 0;
    e.vz = vz;
    if (m instanceof Voiture) {
      const v = p.e.slice(8);
      e.cible.q = new THREE.Quaternion(v[0], v[1], v[2], v[3]).normalize();
      [m.steer, m.skid, m.revs, m.gear] = v.slice(4);
      m.freine = v[8] > 0;
      m.roquette = v[9];
      m.allumee = v[10] > 0;
      [e.vie, e.feu, m.gel, e.vitre] = v.slice(11);
      e.gel = m.gel;
      const jet = v[15] ?? 0;
      if (jet !== e.jet && !tout) [1, 2, 4, 8].forEach((b, s) => jet & b && this.monde.jet(p.i, s));
      e.jet = jet;
      this.equipe[p.i] = v[16] ?? 0;
      m.etincelle = (v[17] ?? 0) % 4;
      m.niveauTurbo = Math.floor((v[17] ?? 0) / 4);
      m.patin = v[18] ?? 0;
      m.salto = v[19] ?? 0;
      m.bulle = v[20] ?? 0;
      m.auSol = !e.vol;
    } else if (m instanceof Grue) [m.fleche, m.portee, m.crochet, m.tient] = p.e.slice(8);
    else if (m instanceof Bulldozer) [e.effort, m.leve, e.vie] = p.e.slice(8);
    else if (m instanceof VoitureBelier) {
      const recul = p.e[12];
      [e.vie, e.feu, e.gel, e.vitre] = p.e.slice(8);
      m.gel = e.gel;
      if (recul > m.recul + 0.2) m.cogner();
    } else if (m instanceof Pieton) [m.vise[0], m.vise[1]] = p.e.slice(8);
  }
  private suivre(i: number, dt: number): void {
    const { cible } = this.etats[i];
    const m = this.tous[i];
    if (!cible) return;
    cible.vieux += dt;
    // On prolonge son élan entre deux messages, un quart de seconde au plus
    if (cible.vieux < 0.25) {
      cible.p.addScaledVector(cible.v, dt);
      cible.cap += cible.w * dt;
    }
    const k = 1 - Math.exp(-dt * 14);
    m.position.addScaledVector(cible.v, cible.vieux < 0.25 ? dt : 0).lerp(cible.p, k);
    m.heading += cible.w * (cible.vieux < 0.25 ? dt : 0);
    m.heading += angle(cible.cap - m.heading) * k;
    m.velocity.set(cible.v.x, cible.v.y);
    m.yawRate = cible.w;
    if (m instanceof Pieton) m.enLair = this.etats[i].vol;
    if (m instanceof Voiture) {
      if (cible.q) m.q.slerp(cible.q, k);
      m.roll += (m.speed / 0.36) * dt;
      m.vz = cible.v.z;
      m.imposer();
    }
    if (m instanceof Grue && m.tient >= 0) {
      const p = m.auCrochet();
      const r = this.rampes[m.tient];
      r.position.set(p.x, p.y, Math.max(0, m.crochet - RAMPE.haut - (r.vrille ? 2.6 : 0.6)));
    }
  }
  dessiner(alpha: number): void {
    for (const m of this.tous) m.draw(alpha);
    for (const [k, b] of this.bulls.entries()) b.vibrer(this.temps, this.etats[BULL_I + k].effort);
    this.rampes.forEach((r, k) => {
      r.draw();
      r.montrerFantome(this.temps, this.grue.tient === k);
    });
    for (const r of this.remorques) {
      r.dessiner(alpha);
      r.montrerFantome(this.temps, false, r.retour);
    }
    this.equipements.forEach((q, i) => q.montrer(this.equipe[i], AMELIORATIONS.lame, this.temps + i, AMELIORATIONS.charge));
    this.belier.renfort = AMELIORATIONS.belier;
  }

  /** Les gravats posés sous le nez des engins qui roulent, à réveiller pour qu'ils soient poussés. */
  gravatsDevant(physics: CityPhysics): number[] {
    const zones = this.tous
      .map((m, i) => ({ m, i, bull: m instanceof Bulldozer ? m.mesures : null }))
      .filter(({ m, i }) => !this.etats[i].mort && (i < ENGINS || this.monde.conduit(i)) && (m.velocity.length() > 0.4 || Math.abs(m.yawRate) > 0.1))
      .map(({ m, bull, i }) => {
        const voiture = i < VOITURES;
        const lame = voiture && this.equipe[i] === LAME ? PELLE.large[Math.max(1, AMELIORATIONS.lame)] / 2 + 0.2 : 0;
        if (lame) return { m, bull, u0: -2.4, u1: PELLE.au + PELLE.aile + Math.min(3.5, m.velocity.length() * 0.12), v: lame, z: 1.6 };
        const v = voiture ? Math.min(3.5, m.velocity.length() * 0.12) : 0.4;
        if (m instanceof Pieton) return { m, bull, u0: -0.4, u1: 2.1, v: 1.5, z: 1.6 };
        return bull ? { m, bull, u0: bull === GRAND_BULL ? -3.3 : -2.5, u1: bull.devant.au + bull.devant.long / 2, v: bull.devant.large / 2, z: bull.taille[2] } : { m, bull, u0: voiture ? -2.4 : -5, u1: (voiture ? 2.4 : 5.4) + v, v: voiture ? 1.4 : 2.5, z: 1.6 };
      });
    const out: number[] = [];
    if (!zones.length) return out;
    for (const u of physics.rubble) {
      const [x, y, z] = [physics.rest[7 * u], physics.rest[7 * u + 1], physics.rest[7 * u + 2]];
      for (const { m, u0, u1, v, z: haut } of zones) {
        const [dx, dy, dz] = [x - m.position.x, y - m.position.y, z - m.position.z];
        if (dx * dx + dy * dy > 110 || dz < -0.4 || dz > haut) continue;
        const [c, s] = [Math.cos(m.heading), Math.sin(m.heading)];
        const [a, b] = [dx * c + dy * s, -dx * s + dy * c];
        if (a > u0 && a < u1 && Math.abs(b) < v) {
          out.push(u);
          break;
        }
      }
    }
    return out;
  }
  /** Compte les cubes libres devant chaque lame (`data` : 12 nombres par cube, positions d'abord). */
  peser(data: Float32Array): void {
    this.voitures.forEach((c, i) => {
      let n = 0;
      if (this.equipe[i] === LAME) {
        const w = PELLE.large[Math.max(1, AMELIORATIONS.lame)] / 2 + 0.2;
        const [cs, sn] = [Math.cos(c.heading), Math.sin(c.heading)];
        for (let o = 0; o < data.length; o += 12) {
          const [dx, dy] = [data[o] - c.position.x, data[o + 1] - c.position.y];
          const a = dx * cs + dy * sn;
          if (a > 2.4 && a < 6 && Math.abs(-dx * sn + dy * cs) < w && Math.abs(data[o + 2] - c.position.z) < 2.5) n++;
        }
      }
      this.etats[i].charge = n;
    });
    this.bulls.forEach((b, k) => {
      let n = 0;
      const [c, s] = [Math.cos(b.heading), Math.sin(b.heading)];
      for (let o = 0; o < data.length; o += 12) {
        const [dx, dy] = [data[o] - b.position.x, data[o + 1] - b.position.y];
        const a = dx * c + dy * s;
        if (a > 2.5 && a < 8 && Math.abs(-dx * s + dy * c) < 4.9 && data[o + 2] > -0.5 && data[o + 2] < 4) n++;
      }
      this.etats[BULL_I + k].charge = n;
    });
  }
}
