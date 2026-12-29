// Les chantiers : la grande tour aux arches et l'immeuble du coin (celui de la démo d'origine), le terrain
// autour (le sol du labo, avec six pistes qui mènent à la tour), et où tout attend au début.
import { decouper, eternel, peindreJaune } from './casse.ts';
import { BOIS, tourDe, modeleDe, rangDe, SOCLE, TOURS_PHASES, SOCLE_BOIS, tourEnBois, chateau, DONJON_I, jumelle, maison, manege, FORT, LONGE, forteresse, petitChateau, PETIT, reglerPlan, RONDE, tourDeGuet } from './batiments.ts';
import { CHATEAU, type Plan, PLANS, SIMULATEUR } from './jeu.ts';
import { reglerRiviere } from './riviere.ts';
import { type Obstacle, PARCOURS } from './obstacles.ts';
import { TROU } from './trou.ts';
import type { Sorte } from './zone.ts';
import { buildCity, type City, M, Mat, type WorldBuilder, worldBuilder } from './moteur/world.ts';

export interface Chantier {
  city: City;
  /** Les objets (indices de city.buildings) à démolir. */
  tours: number[];
}
interface Niveau {
  nom: string;
  /** Part d'un étage à casser avant qu'il cède (structure.ts margin). */
  marge: number;
  /** `graine` : le numéro de la partie, pour ce qui change d'une fois à l'autre. */
  construire: (graine?: number) => Chantier;
  /** Une phrase pour le menu et le début du niveau. */
  but: string;
  /** Difficulté, sur 5. */
  dur: number;
  /** Sous cette part encore debout, c'est démoli (30 % sinon). */
  seuil?: number;
  bouclier: { sorte: Sorte; haut: number };
  glace?: boolean;
  obstacles?: Obstacle[];
  /** Le bâtiment tourne sur lui-même (rad/s). */
  tourne?: number;
  /** Le siège du château : dehors, avec ses archers et ses cavaliers (siege.ts). */
  siege?: boolean;
  /** Tout est noir. */
  panne?: boolean;
  /** Un niveau du « Jeu du château » : son plan (jeu.ts). */
  plan?: Plan;
}
/** Un bâtiment à nous, avec le matériel d'essai autour. */
const chantier = (graine: number, batir: (w: WorldBuilder) => void, n = 1) => (): Chantier => {
  const w = worldBuilder(graine);
  batir(w);
  decor(w);
  const city = w.finish({ pitch: 46, street: 16, blocks: 0 });
  peindreJaune(city);
  return { city, tours: Array.from({ length: n }, (_, k) => k) };
};
/** La part du mur d'une rangée à percer, en plus du pilier du milieu, pour que plus rien ne porte la tour (casse.ts `sape`). */
const TIENT = 0.22;
/** Les tours en bois, découpées en blocs. (Le bois jaune du plan redevient du bois comme les autres : plus de point faible) */
function boiser(city: City, graine: number, seuil: number): void {
  city.fragiles = new Map(BOIS.map(({ i }, k) => {
    for (const v of city.buildings[i].cells) if (v >= 0 && city.material[v] === Mat.Jaune) city.material[v] = Mat.Wood;
    return [i, decouper(city, i, { matiere: 'bois', rang: k + 1, coupe: SOCLE_BOIS, tour: { rayon: 11.5, seuil }, face: modeleDe(k, graine)[1] })];
  }));
}
function chateauFort(graine = 0): Chantier {
  reglerPlan();
  const w = worldBuilder(31);
  forteresse(w);
  for (const k of [0, 1]) tourEnBois(w, k, graine);
  for (const [x, y] of RONDE) tourDeGuet(w, x, y);
  for (let k = 2; k < BOIS.length; k++) tourEnBois(w, k, graine);
  const city = w.finish({ pitch: 46, street: 16, blocks: 0 });
  // Tout s'use bloc par bloc (casse.ts)
  city.base = city.color.slice();
  boiser(city, graine, TIENT);
  for (let i = 0; i < 24; i++) {
    if (i === 17 || i === 18) continue;
    const matiere = TOURS_PHASES[2].includes(i) ? 'metal' : 'pierre';
    const commun = { matiere, rang: rangDe(i), coupe: SOCLE } as const;
    if (!commun.rang) {
      city.fragiles!.set(i, decouper(city, i, commun));
      continue;
    }
    const p = tourDe(i);
    city.fragiles!.set(i, decouper(city, i, { ...commun, tour: { rayon: p.rayon, seuil: matiere === 'metal' ? 0.2 : TIENT }, face: p.face }));
  }
  return { city, tours: [DONJON_I] };
}
/** Un niveau du « Jeu du château » : les tours en bois, puis le petit château et ses murets. */
const petit = (plan: Plan) => (graine = 0): Chantier => {
  reglerPlan(plan);
  const w = worldBuilder(41);
  BOIS.forEach((_, k) => tourEnBois(w, k, graine));
  petitChateau(w, plan);
  const city = w.finish({ pitch: 46, street: 16, blocks: 0 });
  city.base = city.color.slice();
  boiser(city, graine, TIENT);
  // Les morceaux du château et les murets s'usent ; sa muraille, jamais : il faut sauter par-dessus
  for (let i = BOIS.length; i < city.buildings.length; i++) {
    const t = PETIT.find((p) => p.i === i);
    city.fragiles!.set(i, t ? decouper(city, i, { matiere: 'muret', rang: rangDe(i), coupe: SOCLE_BOIS, tour: { rayon: t.r, seuil: TIENT }, face: t.face }) : i === BOIS.length + PETIT.length ? eternel(city, i) : decouper(city, i, { matiere: 'muret', rang: 0, coupe: 0 }));
  }
  // (Dans l'arène, seule celle du milieu est solide comme un château)
  if (!SIMULATEUR) for (const t of plan.arene ? PETIT.slice(-1) : PETIT) city.fragiles!.get(t.i)!.fort = true;
  return { city, tours: [PETIT[PETIT.length - 1].i] };
};
const immeuble = (): Chantier => {
  const city = buildCity();
  peindreJaune(city);
  return { city, tours: [0] };
};

export const PISTE = 18;
export const PLAQUE = { long: 7, large: 6 } as const;
/** Un terrain : sa limite (rayon, m), le hall (demi-côté, hauteur), et où tout attend au début. */
export interface Terrain {
  limite: number;
  hall: { demi: number; haut: number };
  /** Le milieu du trou : [x, y]. */
  trou: [number, number];
  /** [x, y, cap]. Les quatre voitures, la grue, les deux bulldozers, et la voiture-bélier là où il y a une porte à enfoncer. */
  departs: [number, number, number][];
  /** Où arrivent les joueurs à pied : [x, y]. */
  pied: [number, number];
  /** Les plaques de boost : [x, y, sens]. */
  plaques: [number, number, number][];
  /** Les roquettes à ramasser : [x, y]. */
  roquettes: [number, number][];
  /** Où les rampes sont livrées : deux droites, la vrillée, puis deux droites à acheter (très loin là où elles ne servent pas). */
  rampes: [number, number, number][];
  /** Dehors : le milieu du campement et ses tentes, la terre battue ([x, y, rayon]) et les chemins ([x, y, x, y, demi-largeur]). */
  camp: [number, number];
  tentes: [number, number][];
  ronds: [number, number, number][];
  chemins: [number, number, number, number, number][];
  /** Les arbres, les bosquets et les flaques de boue qu'un plan a posés (sinon : semés au hasard). */
  plan?: Plan;
}
/** Deux plaques par piste, vers le bâtiment. */
const plaques = (x: number, y: number, rayons: number[]) =>
  [0, 1, 2, 3, 4, 5].flatMap((k) => {
    const a = (k * Math.PI) / 3;
    return rayons.map((r): [number, number, number] => [x + Math.cos(a) * r, y + Math.sin(a) * r, a + Math.PI]);
  });
const AILLEURS = [0, 1, 2].map((k): [number, number, number] => [700, 700 + 40 * k, 0]);
const LABO: Terrain = {
  limite: 172,
  hall: { demi: 186, haut: 86 },
  trou: [0, -36],
  departs: [
    [136, 4.2, Math.PI],
    [136, -4.2, Math.PI],
    [146, 4.2, Math.PI],
    [146, -4.2, Math.PI],
    [56, 21, Math.PI],
    [-24, -36, Math.PI / 2],
    [24, -36, Math.PI / 2],
  ],
  pied: [24, 10],
  plaques: plaques(0, 0, [118, 78]),
  // Au départ des voitures, puis sur les pistes
  roquettes: [[128, 0], [60, 104], [-60, 104], [-128, 0], [-60, -104], [60, -104]],
  // À côté de la grue, à installer
  rampes: [[68, 30, Math.PI / 2], [54, 33, Math.PI / 2], AILLEURS[0], AILLEURS[1], AILLEURS[2]],
  camp: [0, 0],
  tentes: [],
  ronds: [],
  chemins: [],
};
/**
 * Dehors, autour du château : bien plus grand, pour s'élancer de loin. Tout le matériel attend au campement, hors de
 * portée des archers ; la première rampe et la vrillée visent déjà chacune un avant-poste.
 */
const SPECIAL: Terrain = {
  limite: 330,
  hall: { demi: 345, haut: 200 },
  trou: [228, FORT.y - 46],
  departs: [
    [310, FORT.y + 4.2, Math.PI],
    [310, FORT.y - 4.2, Math.PI],
    [319, FORT.y + 4.2, Math.PI],
    [319, FORT.y - 4.2, Math.PI],
    [292, FORT.y + 38, Math.PI],
    [294, FORT.y - 32, Math.PI],
    [294, FORT.y - 46, Math.PI],
    [300, FORT.y + 17, Math.PI],
  ],
  pied: [304, FORT.y - 19],
  plaques: plaques(FORT.x, FORT.y, [225, 170]),
  // (Au château, le booster s'achète)
  roquettes: [],
  rampes: [[259, FORT.y + 16, Math.PI], [276, FORT.y + 42, Math.PI], [259, FORT.y - 16, Math.PI], AILLEURS[1], AILLEURS[2]],
  camp: [304, FORT.y - 2],
  tentes: [[326, 22], [322, 35], [312, 48], [325, -22], [320, -44], [308, -58]].map(([x, y]) => [x, FORT.y + y]),
  // Autour des murs, du trou, et sous le camp ; six chemins vers le château
  ronds: [[FORT.x, FORT.y, 44], [228, FORT.y - 46, TROU.demi + 8], [304, FORT.y - 2, 20]],
  chemins: [0, 1, 2].map((k) => {
    const [c, s] = [Math.cos((k * Math.PI) / 3) * 304, Math.sin((k * Math.PI) / 3) * 304];
    return [FORT.x - c, FORT.y - s, FORT.x + c, FORT.y + s, 7];
  }),
};
/** Le terrain d'un niveau du « Jeu du château ». */
function terrainDe(p: Plan): Terrain {
  const [cx, cy] = p.camp;
  const fort = 16 * p.chateau.echelle + 8;
  // Six voitures au plus : la même paire de places, de plus en plus en arrière
  const places = Array.from({ length: 6 }, (_, k): [number, number, number] => [p.departs[k % 2][0] + 9 * Math.floor(k / 2), p.departs[k % 2][1], Math.PI]);
  // (Ni grue ni voiture-bélier : leur place reste vide)
  if (p.bulldozer) places[7] = [...p.bulldozer, Math.PI];
  if (p.bulldozer2) places[8] = [...p.bulldozer2, Math.PI];
  const chemin = (a: number[], b: number[]): [number, number, number, number, number] => [a[0], a[1], b[0], b[1], 5.5];
  const route = [p.camp, ...p.tours, [FORT.x, FORT.y]];
  return {
    limite: p.limite,
    hall: { demi: p.limite + 15, haut: 200 },
    trou: p.trou ?? [120, -100],
    departs: places,
    pied: [cx - 8, cy - 3],
    plaques: [],
    roquettes: [],
    // (Quatre sur le plan, la grande du magasin, puis celles qui sortent du fossé, posées sur la muraille)
    rampes: p.arene ? [...[...AILLEURS, ...AILLEURS, ...AILLEURS].slice(0, 7), ...p.rampes] : [...[...p.rampes, ...AILLEURS, ...AILLEURS].slice(0, 5), ...p.sorties.map((d): [number, number, number] => {
      // (Le long de la muraille : tout un tour pour prendre son élan, puis elle s'envole par-dessus en biais)
      const [a, r] = [(d * Math.PI) / 180, FORT.demi - LONGE];
      return [FORT.x + Math.cos(a) * r, FORT.y + Math.sin(a) * r, a - Math.PI / 2];
    })],
    plan: p,
    camp: p.camp,
    tentes: [[17, 19], [20, 7], [21, -6], [16, -19]].map(([x, y]) => [cx + x, cy + y]),
    ronds: [[FORT.x, FORT.y, fort + 5], [cx, cy, 17], ...p.boue.map(([x, y]): [number, number, number] => [x, y, 5]), ...(p.trou ? [[...p.trou, TROU.demi + 6] as [number, number, number]] : []), ...(p.bulldozer ? [[...p.bulldozer, 13] as [number, number, number]] : [])],
    chemins: p.chemins ? p.chemins.flatMap((l) => l.slice(1).map((q, k) => chemin(l[k], q))) : [...route.slice(1).map((q, k) => chemin(route[k], q)), ...p.rampes.slice(1).map(([x, y]) => chemin([x + 22 * Math.sign(x), y + 1.2 * (y - FORT.y)], [FORT.x, FORT.y])), ...(p.trou ? [chemin(p.camp, p.trou)] : [])],
  };
}
/** Le terrain dehors, celui du niveau en cours : `reglerTerrain` le remplit. */
export const PLAINE: Terrain = { ...(CHATEAU ? terrainDe(PLANS[0]) : SPECIAL) };
/** Où la grue trouve les rampes achetées, et la bannière du camp. */
export const LIVRAISON: [number, number, number][] = [[272, FORT.y + 56, Math.PI], [288, FORT.y + 64, Math.PI]];
/** Et les remorques achetées. */
export const REMISE: [number, number, number][] = [[298, FORT.y - 11, Math.PI], [298, FORT.y + 10.5, Math.PI]];
export const BANNIERE: [number, number] = [308, FORT.y - 30];
// Le terrain du niveau en cours (ces noms changent avec lui, partout où ils sont lus)
export let LIMITE = LABO.limite;
/** On joue dehors, au château. */
export let DEHORS = false;
export let HALL = LABO.hall;
export let DEPARTS = LABO.departs;
export let PIED = LABO.pied;
export let PLAQUES = LABO.plaques;
export let ROQUETTES = LABO.roquettes;
export let RAMPES = LABO.rampes;
export function reglerTerrain(dehors: boolean, plan?: Plan): void {
  if (plan) {
    Object.assign(PLAINE, terrainDe(plan));
    const [x, y] = plan.camp;
    BANNIERE.splice(0, 2, x + 4, y + 10);
    // (La petite rampe mobile attend au milieu du camp)
    REMISE.splice(0, 2, [x - 9, y + 7, Math.PI], [x - 9, y - 12, Math.PI]);
  }
  reglerRiviere(dehors ? plan?.riviere : undefined);
  const t = dehors ? PLAINE : LABO;
  DEHORS = dehors;
  [TROU.x, TROU.y] = t.trou;
  TROU.ouvert = !plan;
  [LIMITE, HALL, DEPARTS, PIED, PLAQUES, ROQUETTES, RAMPES] = [t.limite, t.hall, t.departs, t.pied, t.plaques, t.roquettes, t.rampes];
}

export const NIVEAUX_CHATEAU: Niveau[] = PLANS.map((plan) => ({ nom: plan.nom, but: plan.but, dur: plan.dur, seuil: 0.5, marge: 1.2, construire: petit(plan), bouclier: { sorte: 'bas', haut: 0.1 }, siege: true, plan }));
export const NIVEAUX_TOUR: Niveau[] = [
  { nom: 'La maison de briques', but: 'Pour apprendre : un petit bouclier, une maison fragile.', dur: 1, seuil: 0.45, marge: 1.4, construire: chantier(5, maison), bouclier: { sorte: 'bas', haut: 3.5 } },
  { nom: 'La tour aux arches', but: 'La grande tour. Saute le bouclier et vise les blocs jaunes.', dur: 2, marge: 2.4, construire: tourAuxArches, bouclier: { sorte: 'bas', haut: 7 } },
  { nom: 'Le château de glace', but: 'Le sol est gelé : freine tôt, prends ton élan de loin.', dur: 2, seuil: 0.62, marge: 1.8, construire: chantier(9, chateau), bouclier: { sorte: 'bas', haut: 7 }, glace: true },
  { nom: 'Le parcours d’obstacles', but: 'Des murets et des blocs qui bougent barrent les pistes.', dur: 3, marge: 1.6, construire: immeuble, bouclier: { sorte: 'bas', haut: 7 }, obstacles: PARCOURS },
  { nom: 'Le bouclier ascenseur', but: 'La zone bleue monte et descend : saute quand elle est en bas, passe dessous quand elle est en haut.', dur: 3, marge: 2.6, construire: tourAuxArches, bouclier: { sorte: 'ascenseur', haut: 7 } },
  { nom: 'Le bouclier gruyère', but: 'La zone bleue couvre tout. Vise les trous orange !', dur: 4, marge: 1.6, construire: immeuble, bouclier: { sorte: 'cage', haut: 40 } },
  { nom: 'Les tours jumelles', but: 'Fais tomber la première sur la deuxième.', dur: 4, seuil: 0.35, marge: 2, construire: chantier(13, (w) => { jumelle(w, 27, 0x2f7fd0); jumelle(w, -27, 0xe08a2a); }, 2), bouclier: { sorte: 'bas', haut: 7 } },
  { nom: 'La panne de courant', but: 'Tout est noir ! Un joueur à pied éclaire la tour avec le projecteur.', dur: 5, marge: 2.4, construire: tourAuxArches, bouclier: { sorte: 'bas', haut: 7 }, panne: true },
  { nom: 'La plaque tournante', but: 'Le bâtiment tourne ! Attends que les blocs jaunes arrivent en face de toi.', dur: 4, marge: 1.9, construire: chantier(21, manege), bouclier: { sorte: 'bas', haut: 7 }, tourne: 0.2 },
  { nom: 'Spécial château', but: 'Cinq phases : les tourelles, les tours en pierre, les tours du château, la porte, puis le roi. Pousse les débris dans le trou pour débloquer tes outils (B) !', dur: 5, seuil: 0.5, marge: 1.2, construire: chateauFort, bouclier: { sorte: 'bas', haut: 0.1 }, siege: true },
];
/** Les niveaux du jeu où l'on est. (Thomas a retiré « Spécial château » : son code reste, mais on n'y accède plus.) */
export const NIVEAUX = CHATEAU ? NIVEAUX_CHATEAU : NIVEAUX_TOUR.filter((n) => !n.siege);

/** Pierre claire, pierre sombre, cuivre, dorures. */
const PIERRE = 0xd9c7a2;
const PIERRE_OMBRE = 0xb89f78;
const CUIVRE = 0x3f8f7a;
const OR = 0xe0a92e;

/**
 * La tour aux arches (58 m) : quatre piles reliées par quatre grandes arches qui se croisent en voûte (on passe
 * dessous en voiture), une corniche avec quatre clochetons, un fût de huit étages à fenêtres en arc, une horloge
 * sur chaque face, un beffroi ouvert avec sa cloche, et une flèche en cuivre.
 */
function tourAuxArches(): Chantier {
  const w = worldBuilder(23);
  const C = 40; // le milieu de la grille
  const BASE = 34; // demi-largeur des piles
  const [ARC, NAISSANCE] = [21, 27]; // l'arche : demi-ouverture, hauteur où elle commence à tourner
  const CORNICHE = 54;
  const FUT = 21;
  const ETAGE = 12;
  const ETAGES = 8;
  const HAUT = CORNICHE + 2 + ETAGES * ETAGE;
  const BEFFROI = 26;
  const FLECHE = 50;
  const H = HAUT + BEFFROI + FLECHE + 6;

  /** Ouvert sous l'arche, à `a` du milieu de la face et à la hauteur z. */
  const sousArche = (a: number, z: number, demi: number, naissance: number) => (z < naissance ? Math.abs(a) < demi : a * a + (z - naissance) ** 2 < demi * demi);
  const socle = (x: number, y: number, z: number) => z >= 0 && z < CORNICHE && Math.max(Math.abs(x), Math.abs(y)) < BASE && !sousArche(x, z, ARC, NAISSANCE) && !sousArche(y, z, ARC, NAISSANCE);

  w.place(-C, -C, 2 * C, 2 * C, H, (put0) => {
    const put = (x: number, y: number, z: number, m: Mat, c?: number) => put0(Math.floor(x + C), Math.floor(y + C), z, m, c);
    const chaque = (demi: number, f: (x: number, y: number) => void) => {
      for (let y = -demi + 0.5; y < demi; y++) for (let x = -demi + 0.5; x < demi; x++) f(x, y);
    };
    // Le socle : creux, ses parois épaisses de deux cubes, un liseré sombre le long des arches, des assises marquées
    for (let z = 0; z < CORNICHE; z++)
      chaque(BASE, (x, y) => {
        if (!socle(x, y, z)) return;
        const bord = !socle(x + 2, y, z) || !socle(x - 2, y, z) || !socle(x, y + 2, z) || !socle(x, y - 2, z) || (z >= 2 && !socle(x, y, z - 2)) || z >= CORNICHE - 1;
        const face = Math.max(Math.abs(x), Math.abs(y)) > BASE - 1;
        const a = Math.abs(x) > Math.abs(y) ? y : x;
        // Au cœur de chaque pile, une grosse colonne de métal : très solide
        const [px, py] = [Math.abs(Math.abs(x) - 28), Math.abs(Math.abs(y) - 28)];
        if (px < 2 && py < 2) return put(x, y, z, Mat.Rouge);
        // Ses points faibles, au-dessus du bouclier, sur les faces et tenus aux colonnes : un pan jaune par pile
        const tendre = z >= 32 && z < 41;
        const fragile = tendre && Math.floor((z - 32) / 3) !== 1;
        const devant = bord && Math.abs(Math.abs(a) - 28) < 4;
        if (fragile && (devant || px < 2 || py < 2)) return put(x, y, z, Mat.Jaune);
        // Un plancher dans les piles, pour les tenir
        if (!bord && z % 16 !== 15) return;
        const lisere = face && sousArche(a, z, ARC + 3, NAISSANCE);
        const joint = z % 8 === 7;
        put(x, y, z, lisere ? Mat.Trim : Mat.Plaster, lisere ? 0xf1e6cc : joint ? PIERRE_OMBRE : PIERRE);
      });
    // La corniche, et une balustrade
    for (let z = CORNICHE; z < CORNICHE + 2; z++) chaque(BASE + 2, (x, y) => put(x, y, z, Mat.Concrete, 0xe6dcc4));
    chaque(BASE + 2, (x, y) => {
      const d = BASE + 2 - Math.max(Math.abs(x), Math.abs(y));
      if (d < 1) {
        const a = Math.floor(Math.abs(x) > Math.abs(y) ? y : x);
        if (((a % 3) + 3) % 3 === 0) for (let k = 2; k < 5; k++) put(x, y, CORNICHE + k, Mat.Trim);
        put(x, y, CORNICHE + 5, Mat.Trim);
      }
    });
    // Quatre clochetons aux coins
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        const c = BASE - 5;
        for (let k = 0; k < 30; k++) {
          const demi = k < 16 ? 4 : Math.max(0.6, 4.6 - (k - 16) * 0.32);
          for (let y = -5 + 0.5; y < 5; y++)
            for (let x = -5 + 0.5; x < 5; x++) {
              const r = Math.max(Math.abs(x), Math.abs(y));
              if (r > demi || (r < demi - 1.6 && k < 26)) continue;
              const porte = k < 16 && r > demi - 1 && sousArche(Math.abs(x) > Math.abs(y) ? y : x, k, 1.6, 10) && k > 2;
              if (!porte) put(sx * c + x, sy * c + y, CORNICHE + 2 + k, k < 16 ? Mat.Plaster : Mat.Steel, k < 16 ? PIERRE : CUIVRE);
            }
        }
      }
    // Le fût : murs de deux cubes, une grande fenêtre en arc par travée, pilastres, planchers, colonnes
    for (let z = CORNICHE + 2; z < HAUT; z++) {
      const e = Math.floor((z - CORNICHE - 2) / ETAGE);
      const k = (z - CORNICHE - 2) % ETAGE;
      chaque(FUT + 1, (x, y) => {
        const d = FUT - Math.max(Math.abs(x), Math.abs(y));
        const a = Math.abs(x) > Math.abs(y) ? y : x;
        const pilastre = Math.abs(a) > FUT - 3 || Math.abs(Math.abs(a) - 7) < 1;
        if (d < 0) {
          if (k === 0 || (pilastre && Math.abs(a) < FUT + 1)) put(x, y, z, Mat.Trim, 0xeadfc6);
          return;
        }
        if (d >= 2) {
          if (k === 0) put(x, y, z, Mat.Concrete);
          else if (Math.abs(Math.abs(x) - 9.5) < 1.1 && Math.abs(Math.abs(y) - 9.5) < 1.1) put(x, y, z, Mat.Rouge);
          else if ((Math.max(Math.abs(x), Math.abs(y)) < 4 && Math.max(Math.abs(x), Math.abs(y)) > 2.6)) put(x, y, z, Mat.Concrete);
          // Un étage sur trois est fragile : des piles de blocs jaunes derrière les pilastres
          else if (e % 3 === 0 && k < 10 && d < 5 && Math.abs(Math.abs(a) - 13) < 2) put(x, y, z, Mat.Jaune);
          return;
        }
        // Une horloge à l'avant-dernier niveau, haute de deux étages
        const hz = z - (CORNICHE + 2 + (ETAGES - 1) * ETAGE);
        const r = Math.hypot(a, hz);
        if (r < 9.5) {
          const aiguille = (Math.abs(a) < 1 && hz > 0 && hz < 7) || (Math.abs(hz) < 1 && a > 0 && a < 5);
          const heure = r > 7 && r < 8.6 && (Math.abs(a) < 1 || Math.abs(hz) < 1);
          put(x, y, z, Mat.Plaster, r > 8.6 ? OR : d < 1 && (aiguille || heure) ? 0x1b1d22 : 0xf6f0de);
          return;
        }
        const travee = Math.abs(a) < 6 ? a : Math.abs(a) - 13;
        const fenetre = k > 1 && !pilastre && sousArche(travee, k, Math.abs(a) < 6 ? 4.2 : 3.2, 7);
        if (fenetre) {
          if (d >= 1) put(x, y, z, (Math.imul(e * 31 + Math.floor((a + 40) / 8) * 7 + (Math.abs(x) > Math.abs(y) ? 3 : 0), 2654435761) >>> 29) < 2 ? Mat.LitGlass : Mat.Glass);
        } else if (e % 3 === 0 && pilastre && k > 1 && k < 10 && Math.abs(a) < FUT - 3) put(x, y, z, Mat.Jaune);
        else if (Math.abs(a) > FUT - 2 && k < ETAGE - 1) put(x, y, z, e % 3 === 0 ? Mat.Plaster : Mat.Rouge, e % 3 === 0 ? PIERRE : undefined);
        else put(x, y, z, Mat.Plaster, k === ETAGE - 1 ? PIERRE_OMBRE : PIERRE);
      });
    }
    // Le beffroi : une dalle, quatre grandes arches ouvertes, la cloche pendue à une poutre
    for (let z = HAUT; z < HAUT + 2; z++) chaque(FUT + 2, (x, y) => put(x, y, z, Mat.Trim, 0xeadfc6));
    for (let k = 2; k < BEFFROI; k++)
      chaque(FUT - 3, (x, y) => {
        const d = FUT - 3 - Math.max(Math.abs(x), Math.abs(y));
        const a = Math.abs(x) > Math.abs(y) ? y : x;
        if (k >= BEFFROI - 2) put(x, y, HAUT + k, Mat.Concrete, 0xe6dcc4);
        else if (d < 3 && !sousArche(a, k, 10, 11)) put(x, y, HAUT + k, Mat.Plaster, sousArche(a, k, 12, 11) ? 0xf1e6cc : PIERRE);
        else {
          const r = Math.hypot(x, y);
          if (k > 17 && r < 1.5) put(x, y, HAUT + k, Mat.Wood);
          const cloche = 3 + (17 - k) * 0.35;
          if (k >= 8 && k <= 17 && r < cloche && (r > cloche - 1.6 || k === 17)) put(x, y, HAUT + k, Mat.Steel, OR);
        }
      });
    // La flèche
    for (let k = 0; k < FLECHE; k++) {
      const demi = (FUT - 1) * (1 - k / FLECHE) ** 1.25 + 0.6;
      chaque(FUT, (x, y) => {
        const r = Math.max(Math.abs(x), Math.abs(y));
        if (r < demi && (r > demi - 2.2 || k % 12 === 0)) put(x, y, HAUT + BEFFROI + k, Mat.Steel, k % 6 === 0 ? 0x357c6a : CUIVRE);
      });
    }
    for (let k = 0; k < 6; k++) put(0.5, 0.5, HAUT + BEFFROI + FLECHE + k, Mat.Steel, OR);
  });
  decor(w);
  const city = w.finish({ pitch: 46, street: 16, blocks: 0 });
  peindreJaune(city);
  return { city, tours: [0] };
}

/** Autour, entre les pistes et loin du trou : du matériel d'essai qui se casse (caisses, blocs de mousse, cibles, plots). */
function decor(w: WorldBuilder): void {
  const au = (r: number, deg: number): [number, number] => [Math.round(Math.cos((deg * Math.PI) / 180) * r * M), Math.round(Math.sin((deg * Math.PI) / 180) * r * M)];
  // Des piles de caisses
  for (const [r, deg] of [
    [62, 170],
    [70, 62 + 28],
    [92, 210],
  ]) {
    const [x, y] = au(r, deg);
    w.place(x, y, 16, 8, 16, (put) => {
      for (let e = 0; e < 4; e++) for (let c = 0; c < 4 - e; c++) w.box(put, e * 2 + c * 4, 0, e * 4, e * 2 + c * 4 + 4, 8, e * 4 + 4, Mat.Wood, (c + e) % 2 ? 0xa87c4c : 0x8f6438);
    });
  }
  // Des murs de mousse bleue
  for (const [r, deg] of [
    [84, 30],
    [96, 150],
    [104, 330],
    [84, 270 - 62],
  ]) {
    const [x, y] = au(r, deg);
    w.place(x - 10, y - 10, 20, 20, 12, (put) => {
      for (let z = 0; z < 12; z++) for (let b = 0; b < 20; b++) for (let e = 0; e < 4; e++) put(deg % 60 ? b : e, deg % 60 ? e : b, z, Mat.Plaster, (Math.floor(b / 4) + Math.floor(z / 4)) % 2 ? 0x2a4fb0 : 0x4f77d8);
    });
  }
  // Des cibles de crash test : un disque à quartiers noir et jaune sur un pied
  for (const [r, deg] of [
    [112, 26],
    [112, 94],
    [112, 146],
    [112, 214],
    [112, 326],
  ]) {
    const [x, y] = au(r, deg);
    w.place(x - 10, y - 10, 20, 20, 24, (put) => {
      const long = Math.abs(Math.cos((deg * Math.PI) / 180)) < 0.5;
      const pose = (a: number, e: number, z: number, m: Mat, c: number) => put(long ? a : 9 + e, long ? 9 + e : a, z, m, c);
      for (let a = 0; a < 20; a++)
        for (let z = 0; z < 24; z++) {
          const [u, v] = [a - 9.5, z - 13.5];
          if (z < 5 && Math.abs(Math.abs(u) - 5) < 1) for (const e of [0, 1]) pose(a, e, z, Mat.Steel, 0x2c3034);
          if (Math.hypot(u, v) < 10) for (const e of [0, 1]) pose(a, e, z, Mat.Plaster, Math.hypot(u, v) > 9 ? 0x111111 : u * v > 0 ? 0x151515 : 0xffd21a);
        }
    });
  }
  // Des plots orange le long de la piste principale
  for (let k = 0; k < 7; k++)
    for (const c of [-1, 1])
      w.place(Math.round((52 + k * 12) * M), Math.round(c * 11 * M), 3, 3, 4, (put) => {
        for (let z = 0; z < 4; z++) for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) if (z === 0 || (x === 1 && y === 1)) put(x, y, z, Mat.Plaster, z === 2 ? 0xf6f6f0 : 0xff6a1a);
      });
}
