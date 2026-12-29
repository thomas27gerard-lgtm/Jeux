// Démolition à 6 : casser la grande tour en voiture, installer les rampes à la grue, sortir les blocs du bouclier à
// pied, les pousser dans le trou au bulldozer, tout en même temps, dans un gigantesque labo de crash test. Moteur : three-voxel-destruction (MIT, moteur/LICENSE).
//
// À plusieurs : la tour debout découle de la suite des coups, que l'hôte numérote ; tous les appliquent dans le même
// ordre. Les gravats volent chez chacun, et l'hôte dit où ils se posent et lesquels le trou a avalés.
import * as THREE from 'three/webgpu';
import { Ambiance, QUALITES } from './ambiance.ts';
import { Bouclier } from './bouclier.ts';
import { Dome } from './dome.ts';
import { BOIS as TOURS_BOIS, FORT, LA_PORTE, PETIT, PORTE_I, reglerPlan, TOURS_PHASES, type Trait } from './batiments.ts';
import { DUREE, Film } from './film.ts';
import { aPart, CHATEAU, type Etape, type Plan, ESSAI, SIMULATEUR } from './jeu.ts';
import { Eau } from './eau.ts';
import { bords, dansLaRiviere, RIVIERE, rive } from './riviere.ts';
import { achats, acheter, ARBRE, ARTICLES, avantDe, bloque, BULLDOZER, DEPART, depense, fixer, GRANDE_RAMPE, GROS_BULLDOZER, MIEUX, ouvertes, PETIT_MAGASIN, PHASES, prix, remettre, REMORQUES } from './boutique.ts';
import { BOULET, Boulets } from './boulet.ts';
import { BOMBE, LAME, LEURRE, NOMS_EQUIPEMENT } from './equipement.ts';
import { Banniere } from './banniere.ts';
import { Campagne, solDePlaine } from './campagne.ts';
import { BANNIERE, NIVEAUX, REMISE, reglerTerrain } from './carte.ts';
import { Effets } from './effets.ts';
import { PENTE, Pieton, RAMPE } from './engins.ts';
import { coderDebout, coderListe, coderPoses, empreinte, lireDebout, lireListe, lirePoses } from './etat.ts';
import { Fosse } from './fosse.ts';
import { Interface } from './interface.ts';
import { gel, Labo, solDuLabo } from './labo.ts';
import { chargerModeles } from './modeles.ts';
import { Sounds } from './moteur/audio.ts';
import { chooseProfile, type DeviceProfile, deviceKey, measureFrames, measurePhysics, savedProfile, saveProfile } from './moteur/calibrate.ts';
import { Chips } from './moteur/chips.ts';
import { type BlastResult, blasts, type Hit, within } from './moteur/destruction.ts';
import { Impacts } from './moteur/impacts.ts';
import { Loader } from './moteur/loader.ts';
import { bodyCapacity, CityPhysics, PARKED_BELOW } from './moteur/physics.ts';
import { CityRenderer } from './moteur/render.ts';
import { Structure } from './moteur/structure.ts';
import { type City, emptyCity, Mat, raycast, State, voxelAt } from './moteur/world.ts';
import { AMELIORATIONS, BELIER_I, BULL_I, type Commandes, type Coup, ENGINS, FOND, GENRES, GROS_BULL_I, GRUE_I, type Matiere, NOMS, Parc, type Pose, REPOS, VOITURES } from './parc.ts';
import { type Message, Reseau } from './reseau.ts';
import { Etincelles, TEINTES as TEINTES_KART } from './derapage.ts';
import { achat as montrerAchat, couleurDe, ouvrirVolume, reglerVolume, salon as montrerSalon, tableau, volumes, votes as montrerVotes } from './equipe.ts';
import { type Ennemi, type Etiquette, type Plan2D, Reperes } from './reperes.ts';
import { Stats } from './stats.ts';
import { GARAGE, Garage, reglerGarage } from './garage.ts';
import { Arcs, auPlus, Combos } from './synergie.ts';
import { aCote, circuit, estRobot, garer, ROBOT } from './robot.ts';
import { ASPIRATION, Bouclier2, CHAINE, Chaines, MECA, panneaux, reglerMecaniques, scier, Vent } from './deux.ts';
import { Essai, type Options } from './essai.ts';
import { type Ennemi as SorteEnnemi, GAIN, NORMAL, REGLAGE } from './vagues.ts';
import { Votes } from './votes.ts';
import { type Musique } from './musique.ts';
import { Pings } from './ping.ts';
import { Disque, PLATEAU, versBatiment, versMonde } from './plateau.ts';
import { ASPIRE, dansLeTrou, TROU } from './trou.ts';
import { Panne } from './panne.ts';
import { Carnage } from './carnage.ts';
import { chargerArchers, chargerCavaliers } from './cavalier.ts';
import { Roi } from './roi.ts';
import { abime, CASSE, cede, combatDe, COUP, force as forceDe, front, MURE, NET, part, reglageDe, restants, souche, sape, SOLIDE, TENDRES, tombent, traversable, verser } from './casse.ts';
import { LUEURS, PENCHES } from './penche.ts';
import { Mures } from './mures.ts';
import { Simulateur, type Tir } from './simulateur.ts';
import { couvrir, Nature, PLANTES_DURES, type Roulant } from './nature.ts';
import { echauffer } from './echauffer.ts';
import { assoupir } from './regrouper.ts';
import { fleche, RETOUR, Siege } from './siege.ts';
import { horloge, ouvrirZone, reglerPlateau, reglerZone, ZONE } from './zone.ts';
import { Combo, COMBO, pouvoir, POUVOIRS } from './combo.ts';
import { PanneauCombo } from './comboecran.ts';
import { bouclierDe, ECLAT, gelDe, gigaDe, NAIT, quandGele } from './forces.ts';
import { DANGER, Dangers, type Garde, souffre, SOUS_BULLE, type Zone as ZoneDanger } from './danger.ts';
import { givrer, Pouvoirs, teinteDe } from './pouvoirs.ts';
import { Voiture } from './conduite.ts';

const essai = new URLSearchParams(location.search).has('test');
const view = new CityRenderer(document.querySelector('#view') as HTMLCanvasElement);
const sons = new Sounds();
const ui = new Interface();
const reseau = new Reseau();
const reperes = new Reperes(document.querySelector('#reperes') as HTMLCanvasElement);
const garage = new Garage();
const arcs = new Arcs();
const chaines = new Chaines();
const vent = new Vent();
const boucliers = [new Bouclier2(), new Bouclier2()];
let affiches = new THREE.Group();
const combos = new Combos();
const votes = new Votes();
/** (Hôte) Qui a fait quoi, pour l'écran de fin. */
const stats = new Stats();
/** On attend que l'hôte lance la partie : personne ne bouge, les ennemis non plus. */
let salon = false;
const [cavaliers, archers] = await Promise.all([chargerCavaliers(), chargerArchers(), chargerModeles()]);
const parc = new Parc();
const labo = new Labo();
const bouclier = new Bouclier();
const dome = new Dome();
const panne = new Panne();
const fosse = new Fosse();
const pings = new Pings();
const disque = new Disque();
const campagne = new Campagne();
/** Les pantins, le sang : ce qui arrive aux chevaliers percutés. */
const carnage = new Carnage(parc, () => city, cavaliers, archers);
/** Ce que les attaques font aux voitures ; la bannière du camp ; le roi, tout à la fin. */
const effets = new Effets(parc, fleche());
const banniere = new Banniere();
const roi = new Roi();
const nature = new Nature();
const pouvoirs = new Pouvoirs(VOITURES);
const dangers = new Dangers();
/** La glace se brise : des éclats partout dans la zone, de plus en plus. */
pouvoirs.briser = (x, y, r, n) => {
  const d = distance(new THREE.Vector3(x, y, 1));
  sons.degel(d);
  if (d > 140) return;
  for (let k = 0; k < 5 + 4 * n; k++) {
    const [a, l] = [Math.random() * 2 * Math.PI, r * Math.sqrt(Math.random())];
    ambiance.fumee.impact([x + Math.cos(a) * l, y + Math.sin(a) * l, 0.6], 10 + 4 * n, BLEUTE);
  }
  if (n >= 3) {
    ambiance.fumee.sparks([x, y, 1], 60, 14);
    impacts.hit([x, y, 0.5], [0, 0, 1], r, 0.5, BLEUTE, 1);
    secousse = Math.max(secousse, d < 40 ? 0.8 : 0);
  }
};
nature.percute = (k, x, y, vite) => {
  const force = Math.min(1, vite / 20);
  sons.arbre(Math.max(0, 1 - Math.hypot(view.camera.position.x - x, view.camera.position.y - y) / 110), force);
  if (k === monEngin) secousse = Math.max(secousse, 0.2 + 0.3 * force);
};
const proche = (x: number, y: number) => 1 / (1 + Math.hypot(view.camera.position.x - x, view.camera.position.y - y) / 12);
nature.coupe = (_, x, y, n) => sons.faucher(proche(x, y), Math.min(1, n / 14));
nature.patauge = (_, x, y, v) => sons.patauger(proche(x, y), Math.min(1, v / 24));
carnage.onEcrase = (i, at, v) => {
  sons.craquer(distance(at));
  if (i === monEngin) secousse = Math.max(secousse, Math.min(0.5, 0.2 + v / 90));
};
/** Le siège de « Spécial château » (les archers, leurs flèches, les cavaliers). */
const siege = new Siege({
  city: () => city,
  parc,
  hote: () => reseau.estHote,
  joueurs: () => enLigne().length,
  conduit: (i) => conducteurs[i] >= 0,
  maitre: (i) => maitre(i),
  envoyer: (m) => reseau.tous({ ...m, p: partie }),
  blesser: (i, d, par) => {
    d *= REGLAGE.degats;
    if (!d) return;
    if (maitre(i)) blesse(i, d, par);
    else reseau.a(conducteurs[i], { t: 'blesse', p: partie, i, d, par });
  },
  ouvert: () => {
    sons.fanfare();
    ui.gros('PLUS UN ARCHER');
    ui.annoncer(CHATEAU ? 'Plus un seul archer !' : 'La voie est libre pour la voiture-bélier !', 5000);
  },
  annoncer: (t) => ui.annoncer(t, 3200),
  son: { corde: (d, t) => sons.corde(d, t), fleche: (d, t) => sons.trait(d, t), pique: (d, m, t) => sons.impact(d, m, t), corne: (n) => sons.corne(n), sabots: (d, n) => sons.sabots(d, n) },
  vague: (n, numero, camp) => {
    ambiancer(0);
    ui.gros(`VAGUE ${numero}`);
    ui.annoncer(camp ? `${n} cavaliers foncent sur le camp : protège la bannière !` : `${n} cavaliers sortent du château : roule-leur dessus !`, 4200);
    if (camp) setTimeout(() => sons.alarme(3), 2600);
  },
  charrette: () => {
    sons.corne(4);
    ui.annoncer('Une charrette d’archers sort du château : fonce-lui dedans !', 3200);
  },
  bris: (at, fin) => {
    const d = distance(at);
    ambiance.fumee.impact(at.toArray(), fin ? 26 : 10, BOIS);
    if (fin) ambiance.fumee.dust([at.x, at.y, at.z, at.x + 1, at.y, at.z + 0.5, at.x - 1, at.y, at.z], 1, BOIS);
    sons.briser(d, fin);
    impacts.hit(at.toArray(), [0, 0, 1], fin ? 5 : 2.5, 0.5, ANNEAU, 0.7);
    if (d < 30) secousse = Math.max(secousse, fin ? 0.8 : 0.4);
    if (fin) gagner(GAIN.char);
    if (fin && d < 60) ui.annoncer('Charrette pulvérisée !', 1500);
  },
  triche: () => optTest.intuable,
  repoussee: () => {
    ui.annoncer(`Vague ${siege.vague} repoussée !`, 2200);
    sons.fanfare();
    ambiancer(3);
  },
  banniere: (v) => {
    const at = new THREE.Vector3(BANNIERE[0], BANNIERE[1], 2);
    banniere.toucher();
    sons.dechire(distance(at));
    ui.touche('lcamp');
    ambiance.fumee.sparks([BANNIERE[0], BANNIERE[1], 1.8], 8, 5);
    if (parc.temps - alerte < 9) return;
    alerte = parc.temps;
    sons.alarme();
    pings.montrer([BANNIERE[0], BANNIERE[1], 0], 6, 'CAMP ATTAQUÉ');
    ui.annoncer(v < 0.35 ? 'La bannière va tomber ! Tous au camp !' : 'Le camp est attaqué !', 3000);
  },
  perdu: () => {
    reseau.tous({ t: 'defaite', p: partie });
    perdre();
  },
  paree: (at) => {
      const k = [BULL_I, GROS_BULL_I].map((b) => at.distanceTo(parc.tous[b].position));
      boucliers[k[0] < k[1] ? 0 : 1].toucher();
      impacts.hit([at.x, at.y, at.z + 1.5], [0, 0, 1], 0.6, 0.3, new THREE.Color(0.5, 1.4, 2.4), 0.3);
    },
  protege: (i) => protege(i),
  pare: (i, at) => {
    pouvoirs.parer(i);
    sons.parer(distance(at));
    impacts.hit(at.toArray(), [0, 0, 1], 0.7, 0.3, new THREE.Color(0.4, 2, 1.5), 0.4);
  },
  plante: (i, trait) => {
    effets.planter(i, trait);
    if (i !== monEngin) return;
    secousse = Math.max(secousse, 0.42);
    ui.touche('compteur');
  },
  rampe: (k, at, fin) => {
    const d = distance(new THREE.Vector3(...at));
    ambiance.fumee.impact(at, fin ? 14 : 5, BETON);
    sons.sledge(d, fin ? 6 : 2);
    if (!fin) return;
    sons.collapse(2500, d);
    ui.annoncer(k >= parc.rampes.length ? `Une mini-rampe est détruite : elle revient au camp dans ${RETOUR} s` : `${k === 2 ? 'La rampe vrillée' : 'Une rampe'} est détruite : répare-la avec la grue`, 3500);
  },
  revenue: (at) => {
    sons.atteler(distance(at), true);
    ambiance.fumee.impact([at.x, at.y, 0.4], 8, BETON);
    ui.annoncer('La mini-rampe est revenue au camp !', 2600);
  },
  choc: (qui, at, cap, v, i) => choc(qui, at, cap, v, i),
  poussiere: (at, f) => ambiance.fumee.impact(at, f, BETON),
  manche: (n, nom, dit, q) => {
    ambiancer(0);
    ui.gros(`VAGUE ${n}`);
    ui.annoncer(`${nom} : ${q} ennemis. ${dit}`, 5000);
    sons.corne(Math.min(12, 3 + n));
  },
  mancheFinie: (n) => {
    ui.annoncer(`Vague ${n} repoussée ! La suivante arrive`, 2600);
    sons.fanfare();
    ambiancer(3);
    gagner(GAIN.vague + GAIN.suite * Math.min(20, n));
  },
  soldat: (quoi, at, i) => {
    const d = distance(at);
    const moi = i === monEngin && i >= 0;
    if (quoi === 0) {
      sons.parer(d);
      sons.sledge(d, 3);
      ambiance.fumee.sparks(at.toArray(), 34, 10);
      if (moi) conseil('Son bouclier t’arrête ! Prends-le de côté, par derrière, ou en boost');
    } else if (quoi === 1) {
      sons.blast(5, d);
      ambiance.fumee.impact([at.x, at.y, 0.3], 30, BETON);
      impacts.hit([at.x, at.y, 0.2], [0, 0, 1], 9, 0.5, ANNEAU, 0.8);
      secousse = Math.max(secousse, Math.min(1, 14 / (d + 8)));
    } else if (quoi === 3) {
      sons.sledge(d, 4);
      ambiance.fumee.sparks(at.toArray(), 14, 6);
    } else {
      sons.sledge(d, 6);
      ambiance.fumee.sparks(at.toArray(), 24, 8);
      if (moi) figure('costaud', 'Costaud sonné', 200);
    }
    if (moi) secousse = Math.max(secousse, 0.8);
  },
  pousser: (i, vx, vy) => {
    // (En deux fois : bousculer() borne chaque coup)
    for (let k = 0; k < 2; k++) {
      if (maitre(i)) parc.bousculer(i, 0, 0, vx / 2, vy / 2);
      else reseau.a(conducteurs[i], { t: 'choc', i, d: [0, 0, vx / 2, vy / 2] });
    }
  },
}, cavaliers, archers);
let alerte = -99;
/** Les boulets de feu sur les grandes rampes qui traînent. */
const boulets = new Boulets({
  rampes: parc.rampes,
  tenue: () => parc.grue.tient,
  hote: () => reseau.estHote,
  envoyer: (k, at) => reseau.tous({ t: 'boulet', p: partie, k, at }),
  part: (_, at) => {
    sons.boulet(BOULET.vol, distance(at));
    secousse = Math.max(secousse, 0.35);
    ui.cine(true);
    ui.annoncer('Boulet de feu sur la rampe ! Écartez-vous', 3500);
  },
  traine: (p) => ambiance.fumee.tyreSmoke(p.toArray(), 1),
  tombe: (at) => {
    const d = distance(at);
    ui.cine(false);
    ambiance.explosion(at.toArray(), 8);
    sons.blast(9, d * 0.6);
    sons.collapse(3000, d);
    impacts.hit([at.x, at.y, 0.3], [0, 0, 1], 14, 0.9, new THREE.Color(3, 1, 0.2), 1);
    view.glow = 1.6;
    secousse = Math.max(secousse, Math.min(1.6, 30 / (d + 12)));
    siege.embraser(at);
    physics.blast(at.toArray(), 8, 14, 4, 6);
    derange = true;
    if (reseau.estHote) for (const r of [...parc.rampes, ...parc.remorques]) if (r.position.z < 0.3 && Math.hypot(r.position.x - at.x, r.position.y - at.y) < 6) r.blocs = 0;
    parc.tous.forEach((m, i) => {
      const l = m.position.distanceTo(at);
      if (l > BOULET.souffle || i === GRUE_I || !maitre(i) || parc.etats[i].mort || (i >= ENGINS && conducteurs[i] < 0)) return;
      const f = 1 - l / BOULET.souffle;
      m.velocity.x += ((m.position.x - at.x) / (l + 0.1)) * 14 * f;
      m.velocity.y += ((m.position.y - at.y) / (l + 0.1)) * 14 * f;
      if (i < VOITURES || i === BELIER_I) blesse(i, 0.25 + 0.6 * f, 'feu');
    });
  },
});
/** La musique du moment (0 : la bataille), sans relancer celle qui joue déjà. */
function ambiancer(k: number): void {
  if (musique && musique.numero !== k) musique.mettre(k);
}
roi.onPhase = (p) => {
  const d = distance(roi.position);
  if (p === 1) {
    siege.paix = true;
    ambiancer(2);
    sons.fanfare(true);
    sons.collapse(4000, 20);
    ui.gros('LE ROI S’ENFUIT !');
    ui.annoncer('Attrape-le à pied, ou roule-lui dessus !', 6000);
  } else if (p === 2) sons.sledge(d, 5);
  else if (p === 4) sons.sledge(d, 3);
  else if (p >= 5) {
    sons.fanfare(true);
    if (p === 6) sons.wreck(d, 30);
    ui.gros(p === 5 ? 'ATTRAPÉ !' : 'ÉCRASÉ !');
    ui.annoncer('Le château est à vous !', 4500);
    ui.confettis();
    if (p === 6) carnage.gicler(roi.position.clone().setZ(1.2), new THREE.Vector3(4, 0, 2), 0.3);
  }
};
roi.onPris = () => setTimeout(() => {
  if (fini) return;
  const st = stats.bilan(enLigne());
  reseau.tous({ t: 'fin', p: partie, st });
  finir(st);
}, 4200);
/** Le camp est tombé. */
function perdre(): void {
  if (fini) return;
  fini = true;
  siege.paix = true;
  ui.cine(false);
  document.exitPointerLock?.();
  sons.defaite();
  sons.collapse(3000, 20);
  ui.gros('PERDU');
  ui.ouvrirBoutique(0, false);
  setTimeout(() => ui.fin(`La bannière est tombée à la vague ${siege.vague}.<br>Gardez toujours une voiture près du camp.`, reseau.estHote, () => allerAuNiveau(niveau), true), 2600);
}
/** Un cavalier ou un archer se fait percuter : le pantin, le sang, le bruit, et la secousse pour celui qui conduit. */
const serie = { n: 0, t: 0 };
function choc(qui: 'cavalier' | 'archer' | 'porteur' | 'costaud', at: THREE.Vector3, cap: number, v: number[], i: number): void {
  if (reseau.estHote && i >= 0) stats.ajouter(conducteurDe(i), 'ennemis');
  if (i >= 0) gagner(GAIN[qui]);
  const elan = new THREE.Vector3(v[0], v[1], v[2]);
  const vit = Math.hypot(v[0], v[1]);
  const force = i < 0 ? 0 : Math.min(1, Math.max(0.12, (vit - 5) / 24));
  const milieu = at.clone().setZ(at.z + 1.2);
  const d = distance(milieu);
  if (qui === 'cavalier') {
    carnage.tomber('cheval', at, cap, elan.clone().multiplyScalar(0.82), force * 0.8);
    carnage.tomber('cavalier', at, cap, elan.clone().setZ(v[2] + 1.5), force);
  } else carnage.tomber('archer', at, cap, elan, force);
  if (i < 0) return void sons.craquer(d);
  carnage.gicler(milieu, elan, force);
  sons.carnage(d, force, qui === 'cavalier');
  if (parc.voitures[i]) carnage.tacher(i, Math.round(4 + 8 * force));
  if (i !== monEngin) return;
  secousse = Math.max(secousse, (qui === 'cavalier' ? 0.6 : 0.45) + 0.5 * force);
  // Un cheval, c'est lourd : elle le sent passer
  if (maitre(i)) parc.voitures[i]?.ralentir(qui === 'cavalier' ? 0.93 : 0.97);
  if (parc.voitures[i]) ui.sang(force);
  const t = performance.now();
  serie.n = t - serie.t < 2500 ? serie.n + 1 : 1;
  serie.t = t;
  const [cle, nom, points] = ({ cavalier: ['ennemi', 'Cavalier écrasé', 200], archer: ['ennemi', 'Archer écrasé', 150], porteur: ['porteur', 'Bouclier débordé', 250], costaud: ['geant', 'COSTAUD ABATTU', 1000] } as const)[qui];
  figure(cle, nom, points);
  if (CHATEAU ? serie.n >= 8 : serie.n > 1) ui.gros(serie.n >= 8 ? `CARNAGE ×${serie.n}` : `×${serie.n}`);
}
/** Le bouclier de la voiture `i` est levé. */
const protege = (i: number): boolean => (parc.voitures[i]?.bulle ?? 0) > 0;
/** Chez tous : ces voitures reçoivent une bulle (chacune est tenue par l'ordinateur de son conducteur). */
function buller(l: number[]): void {
  const { duree, solide } = bouclierDe(AMELIORATIONS.bouclier);
  for (const i of l) {
    const c = parc.voitures[i];
    if (!c || parc.etats[i].mort) continue;
    [c.bulle, c.solide] = [duree, solide];
    Object.assign(parc.etats[i], { feu: 0, gel: 0 });
    c.gel = 0;
    if (i === monEngin && i !== l[0]) ui.annoncer('Un allié te couvre de son bouclier !', 1800);
  }
  if (l[0] === monEngin && l.length > 1) ui.annoncer(`Ton bouclier couvre ${l.length - 1} allié${l.length > 2 ? 's' : ''}`, 1800);
}
/** Ce qui abîme un engin : une flèche, un cavalier, ou ce que les tours jettent à leur pied (danger.ts). */
type Blessure = Trait | 'cavalier' | 'huile' | 'pierres';
/** Une flèche ou un cavalier abîme ce que je conduis. */
function blesse(i: number, d: number, par: Blessure): void {
  if (optTest.intuable) return;
  const c = parc.voitures[i];
  if (protege(i)) {
    // La bulle prend le coup ; trop de coups, elle casse
    pouvoirs.parer(i);
    if ((c.solide -= d * (par === 'huile' || par === 'pierres' ? SOUS_BULLE : 1)) > 0) return;
    c.bulle = 0;
    if (i === monEngin) ui.annoncer('Bouclier cassé !', 1500);
    return;
  }
  const e = parc.etats[i];
  // (Les petites brûlures n'ajoutent pas de flèche)
  if (d > (CHATEAU ? 0.006 : 0.02) && par !== 'cavalier' && par !== 'huile' && par !== 'pierres') {
    e.vitre++;
    const avant = e.gel;
    if (par === 'feu') e.feu = Math.min(7, Math.max(e.feu, 0) + 3.5);
    if (par === 'glace') e.gel = Math.min(1, e.gel + 0.4);
    if (i === monEngin && par === 'glace' && avant < 0.05) ui.annoncer('Gelé ! Ta voiture se traîne', 1600);
    if (i === monEngin && par === 'feu' && e.feu <= 3.5) ui.annoncer('Tu brûles !', 1400);
  }
  if (i === monEngin && par === 'cavalier') secousse = Math.max(secousse, 0.5);
  if (!parc.blesser(i, d)) return;
  const { x, y, z } = parc.tous[i].position;
  if (i >= ENGINS) {
    parc.hors(i, 3);
    if (i === monEngin) ui.annoncer('Un cavalier t’a renversé ! Tu reviens dans 3 secondes');
    return;
  }
  const la = versBatiment([x, y, z + 0.7]);
  frapper([[la[0], la[1], la[2], 1.7, 11, 0.4, 1]], i);
  parc.hors(i, 1.6);
  if (i === monEngin) ui.annoncer(GENRES[i] === 'bull' ? 'Les archers ont eu ton bulldozer ! Écrase-les d’abord en voiture' : par === 'huile' ? 'L’huile bouillante a eu ta voiture ! Passe vite, ou prends ton bouclier' : par === 'pierres' ? 'Écrasée par les pierres de la tour ! Reste en mouvement' : par === 'cavalier' ? 'Les cavaliers ont détruit ton engin !' : par === 'feu' ? 'Ta voiture a brûlé ! Une neuve t’attend au camp' : i === BELIER_I ? 'Le bélier est détruit ! Attire les flèches avec un leurre' : 'Criblée de flèches ! Va plus vite et zigzague');
}
let musique: Musique | null = null;
let ambiance: Ambiance;
let device: GPUDevice;

// ------------------------------------------------------------------ le chantier
/** Sous cette part encore debout, la tour compte comme démolie. */
let seuil = 0.3;
/** Gravats posés gardés au plus : au-delà, ils partent en poussière (il en vient toujours d'autres de la tour). */
const GRAVATS = 12000;
let city: City = emptyCity();
let structure = new Structure(city);
let physics: CityPhysics;
let tours: number[] = [];
let volume = 1;
let niveau = 0;
/** Numéro de partie : un message d'un chantier précédent ne compte pas. */
let partie = 0;
let coupsVus = 0;
let avales = 0;
let objectif = 4000;
let debutPartie = 0;
let fini = false;
/** Chez un invité : ce que l'hôte a dit des gravats, pas encore appliqué (null : disparu). */
const attente = new Map<number, { pose: Float32Array | null; t: number }>();
/** Chez l'hôte : les cubes dont il a déjà annoncé la disparition. */
let annonces = new Uint8Array(0);
/** Mes coups envoyés, pas encore revenus de l'hôte. */
let enVol = 0;

const eclats = new Chips(city);
const verre = Chips.glass(city);
const impacts = new Impacts();
view.scene.add(view.camera, pouvoirs.object, dangers.object, eclats.object, verre.object, impacts.object, parc.object, labo.object, carnage.object, fosse.object, bouclier.object, dome.object, panne.object, pings.object, disque.object, campagne.object, siege.object, boulets.object, effets.object, banniere.object, roi.object, nature.object);

/** « Le jeu du château » : le plan posé sur le terrain ; depuis quand on est à cette étape ; quand sa scène commence (s ; -1 : pas de scène). */
let planPose: Plan | undefined = CHATEAU ? NIVEAUX[0].plan : undefined;
let [quandEtape, quandFilm] = [0, -1];
const etapeEnCours = (): Etape | undefined => NIVEAUX[niveau].plan?.etapes[ARBRE.phase - 1];
/** Les tours en bois à casser avant ou pendant l'étape `p` (la première : 1). */
const toursVues = (p: number): number => NIVEAUX[niveau].plan!.etapes.slice(0, p).filter((e) => e === 'tour').length;
/** On est dans « L'arène ». */
const arene = () => NIVEAUX[niveau].plan?.arene;
/** Sous son dôme, le château ne craint rien tant qu'il reste une tour en bois. */
const gardee = (t: number): boolean => !!NIVEAUX[niveau].plan && etapeEnCours() !== 'chateau' && PETIT.some((p) => p.i === t);
/** Les bâtiments que l'étape `p` demande de casser. */
const ciblesDe = (p: number): number[] => {
  const { etapes, riviere, libre: ordreLibre } = NIVEAUX[niveau].plan!;
  const e = etapes[p - 1];
  // (À la rivière et dans la forêt, les tours en bois tombent dans l'ordre qu'on veut)
  if (e === 'tour' && (riviere || ordreLibre)) return TOURS_BOIS.map((t) => t.i);
  return e === 'tour' ? TOURS_PHASES[toursVues(p) - 1] : e === 'chateau' ? TOURS_PHASES[TOURS_PHASES.length - 1] : [];
};
/** Le trou s'ouvre pour de bon : dans les calculs, sous les roues et à l'écran. */
function ouvrirTrou(): void {
  if (TROU.ouvert) return;
  TROU.ouvert = true;
  view.digPit(TROU.x, TROU.y, TROU.demi);
  physics.openPit();
  for (const c of parc.circuits) c.creuser();
  fosse.object.visible = true;
  fosse.object.scale.setScalar(1);
  derange = true;
}
const film = new Film({
  creuser: (r) => {
    view.digPit(TROU.x, TROU.y, r);
    fosse.object.visible = true;
    fosse.object.scale.setScalar(r / TROU.demi);
    fosse.avaler(6);
  },
  ouvrir: ouvrirTrou,
  charge: () => reseau.estHote && (film.quoi === 'charrette' ? siege.sortirChar() : siege.sonnerLaCharge(0)),
  horde: () => {
    const l: { x: number; y: number; cap: number }[] = film.quoi === 'charrette' ? siege.chars : siege.cavaliers;
    if (!l.length) return null;
    const somme = (f: (c: (typeof l)[number]) => number) => l.reduce((t, c) => t + f(c), 0);
    return { x: somme((c) => c.x) / l.length, y: somme((c) => c.y) / l.length, cap: Math.atan2(somme((c) => Math.sin(c.cap)), somme((c) => Math.cos(c.cap))) };
  },
  livrer: (gros) => {
    parc.ouvrir(gros ? GROS_BULL_I : BULL_I);
    placesChangees();
  },
  porter: (haut) => (parc.remorques[0].air = haut),
  secouer: (f) => (secousse = Math.max(secousse, f)),
  poussiere: (at, f) => ambiance.fumee.impact(at, f, BETON),
  etincelles: (at, n, v) => ambiance.fumee.sparks(at, n, v),
  dire: (gros, texte) => {
    if (gros) ui.gros(gros);
    ui.annoncer(texte, 4000);
  },
  confettis: () => ui.confettis(),
  son: (quoi, at) => {
    const d = Math.min(26, distance(at));
    if (quoi === 'gronde') sons.collapse(3500, d);
    else if (quoi === 'ouvre') sons.blast(9, d * 0.6), sons.avaler(40, d);
    else if (quoi === 'avion') sons.avion();
    else if (quoi === 'lache') sons.atteler(d, true);
    else if (quoi === 'voile') sons.envole(d * 0.4);
    else if (quoi === 'pose') sons.blast(6, d), sons.briser(d, false);
    else if (quoi === 'clac') sons.sledge(d * 0.6, 4);
    else if (quoi === 'ici') sons.fanfare(true);
    else if (quoi === 'deplie') sons.fanfare(true), sons.briser(d, true);
    else sons.corne(6);
  },
  musique: (duree) => musique?.scene(duree),
  finie: (quoi) => {
    ui.cine(false);
    if (quoi === 'rampe') ui.annoncer('Une voiture la tire (F), une autre saute dessus : va casser l’autre tour !', 8000);
  },
});
view.scene.add(film.object);
const eau = new Eau();
view.scene.add(eau.object, garage.object, arcs.object, chaines.object, vent.object, ...boucliers.map((b) => b.object));
const ECUME = new THREE.Color(0.8, 0.9, 0.95);
/** Au « Jeu du château », autant de voitures que de joueurs. */
function compterVoitures(placer = true): void {
  if (!NIVEAUX[niveau].plan) return void (parc.presentes = VOITURES);
  const avant = parc.presentes;
  parc.presentes = Math.min(VOITURES, Math.max(1, enLigne().length, ...conducteurs.slice(0, VOITURES).map((c, i) => (c >= 0 ? i + 1 : 0))));
  if (placer) for (let i = Math.min(avant, parc.presentes); i < Math.max(avant, parc.presentes); i++) parc.auDepart(i);
}
/** Ce qu'on a déjà acheté en arrivant au niveau `n` : ce que donne son plan, et ce qu'on a gardé du niveau d'avant. */
const GARDES = 'chateau-acquis';
function acquisPour(n: number): number[] {
  const { plan } = NIVEAUX[n];
  if (!plan?.deja) return [];
  let l: number[] = [];
  try {
    l = JSON.parse(localStorage.getItem(GARDES) ?? '{}')[n] ?? [];
  } catch {
    // pas de stockage
  }
  // (Tout reste pour toujours, sauf ce que le niveau demande d'acheter, et le gros bulldozer là où il n'a pas de place)
  // (Avant, le bouclier et le gel étaient donnés : qui a déjà joué les garde)
  if (l.length && l.length < 24) l[22] = l[23] = 1;
  const absent = (k: number) => k === plan.cle || (k === GROS_BULLDOZER && !plan.bulldozer2);
  return ARTICLES.map((a, k) => Math.min(a.prix.length, Math.max(plan.deja![k] ?? 0, absent(k) ? 0 : Number(l[k]) || 0)));
}
function garderAcquis(): void {
  try {
    const t = JSON.parse(localStorage.getItem(GARDES) ?? '{}');
    t[niveau + 1] = achats.map((x, k) => Math.max(x, t[niveau + 1]?.[k] ?? 0));
    localStorage.setItem(GARDES, JSON.stringify(t));
  } catch {
    // pas de stockage
  }
}
/** Les niveaux dont on a déjà vu le survol. */
const survols = new Set<number>();
function construire(n: number, p: number, acquis: number[] = []): void {
  niveau = n % NIVEAUX.length;
  partie = p;
  aChauffer = 3;
  combo.perdre();
  dernierChoc.clear();
  physics?.destroy();
  const ce = NIVEAUX[niveau];
  // (Le plan d'abord : les rampes de sortie se posent d'après la taille de son château)
  if (ce.plan) reglerPlan(ce.plan);
  reglerTerrain(!!ce.siege, ce.plan);
  if (ce.plan && ce.plan !== planPose) {
    planPose = ce.plan;
    nature.replanter();
    campagne.replanter();
  }
  MILIEU.set(TROU.x, TROU.y, 0);
  fosse.placer();
  fosse.object.visible = TROU.ouvert;
  fosse.object.scale.setScalar(1);
  const b = RIVIERE.actif ? bords(RIVIERE.demi) : [];
  view.river = [...b.map((q) => q[0]), ...b.map((q) => q[1]).reverse()];
  eau.placer();
  view.digPit(TROU.x, TROU.y, TROU.ouvert ? TROU.demi : 0.01);
  film.vider();
  ARBRE.phase = 1;
  ARBRE.magasin = !ce.plan || !!ce.plan.arene;
  ARBRE.arene = !!ce.plan?.arene;
  ARBRE.engins = !!ce.plan?.bulldozer;
  // (La rampe améliorée se pose face à la deuxième tour, et le bulldozer a besoin de sa place : sans elles, on ne les vend pas)
  ARBRE.etal = [...(ce.plan?.etal ?? PETIT_MAGASIN), ...(CHATEAU ? MIEUX : [])].filter((k) => !ce.plan || ((k !== GRANDE_RAMPE || ce.plan.tours.length > 1) && (k !== BULLDOZER || !!ce.plan.bulldozer)));
  reglerTest();
  [quandEtape, quandFilm] = [0, -1];
  [releve, releves] = [0, 2];
  [aCouvert, ditCouvert] = [false, 0];
  remettre(!!ce.siege, parc);
  parc.verrous.clear();
  if (ce.siege) for (const i of ce.plan ? [...(acquis[BULLDOZER] ? [] : [BULL_I]), ...(acquis[GROS_BULLDOZER] ? [] : [GROS_BULL_I])] : [GRUE_I, BELIER_I]) parc.verrous.add(i);
  compterVoitures(false);
  boulets.vider();
  ui.cine(false);
  labo.allumees.value = ce.siege ? 0.04 : 1;
  banniere.object.visible = !!ce.siege;
  banniere.neuve();
  roi.installer();
  nature.object.visible = !!ce.siege;
  // Le mini garage, entre les deux premières places du camp
  const { plan: pl } = NIVEAUX[niveau];
  const [d0, d1] = pl?.departs ?? [];
  reglerGarage(!pl || SIMULATEUR ? null : (pl.garage ?? [(d0[0] + d1[0]) / 2, (d0[1] + d1[1]) / 2, Math.atan2(d1[0] - d0[0], d0[1] - d1[1])]));
  garage.placer();
  installerEssai(pl);
  nature.neuve();
  ui.ouvrirBoutique(0, false);
  if (ce.siege) reglerZone(ce.bouclier.sorte, ce.bouclier.haut, FORT.x, FORT.y, FORT.demi + 5);
  else reglerZone(ce.bouclier.sorte, ce.bouclier.haut);
  if (campagne.object.visible !== !!ce.siege) {
    campagne.object.visible = !!ce.siege;
    labo.installer(!!ce.siege);
    if (ce.siege) {
      const [couleur, rugueux] = solDePlaine();
      view.setFloor(couleur, 0.9, rugueux);
    } else view.setFloor(solDuLabo(), 0.5);
  }
  bouclier.object.visible = !ce.siege;
  reglerPlateau(ce.tourne ?? 0);
  bouclier.placer();
  // (Le laser part du toit de chaque tour en bois)
  const garde = ce.plan && !SIMULATEUR && !ce.plan.arene;
  dome.placer(FORT.x, FORT.y, garde ? FORT.demi + 4 : 0, garde ? TOURS_BOIS.map((t): [number, number, number, number] => [t.i, t.x, t.y, 17]) : []);
  gel.value = ce.glace ? 1 : 0;
  view.floorRoughness(ce.glace ? 0.16 : ce.siege ? 0.95 : 0.5);
  panne.object.visible = !!ce.panne;
  if (ambiance) {
    ambiance.panne(!!ce.panne, !!ce.siege);
    eclairerDehors();
  }
  ({ city, tours } = ce.construire(p % 1000));
  neuves = ce.plan?.arene ? city.material.slice() : null;
  relevent.clear();
  structure = new Structure(city);
  structure.margin = ce.marge;
  seuil = ce.seuil ?? 0.3;
  volume = tours.reduce((a, t) => a + structure.standing(t), 0);
  pleines = ce.siege ? TOURS_PHASES.flat().map((t) => [t, structure.standing(t), structure.eternal(t)]) : [];
  abattues.clear();
  porte = ce.siege && !ce.plan ? Array.from(city.buildings[PORTE_I].cells).filter((v) => v >= 0 && city.material[v] === Mat.Porte) : [];
  blessures.clear();
  tries.clear();
  eclairs = [];
  usees.clear();
  cedent.length = 0;
  gelees.clear();
  givres.clear();
  eclats2 = [];
  pouvoirs.vider();
  for (const v of PENCHES) v.set(0, 0, 0, 0);
  LUEURS.fill(0);
  acheves.clear();
  donjonTombe = false;
  quandFin = -1;
  eclats.city = verre.city = city;
  eclats.clear();
  verre.clear();
  ambiance?.fumee.clear();
  physics = new CityPhysics(device, city, view.attachVoxels(bodyCapacity(city), city));
  physics.onCarry = (b, parent, o) => view.setLinks(b, parent, o);
  if (ambiance?.profil) physics.solver.params.iterations = ambiance.profil.iterations;
  view.setPaints(city, physics.voxelOf);
  view.attachBalls(physics.spares);
  if (TROU.ouvert) physics.openPit();
  if (ce.siege) ouvrirZone();
  attente.clear();
  annonces = new Uint8Array(city.count);
  degats.clear();
  chutes.length = 0;
  repos = new Float32Array(city.count);
  poussiereVue = new Float32Array(city.count);
  coupsVus = enVol = avales = offert = 0;
  debloque = false;
  entres.clear();
  votes.vider();
  combos.vider();
  montrerVotes([], -1, 0);
  stats.vider();
  fini = false;
  debutPartie = performance.now();
  parc.installer({
    city,
    tours,
    obstacles: ce.siege ? PLANTES_DURES : (ce.obstacles ?? []),
    glace: !!ce.glace,
    siege: !!ce.siege,
    jet: (i, sens) => {
      effets.jet(i, sens, ambiance.fumee);
      sons.pshit(i === monEngin ? 0 : distance(parc.tous[i].position));
    },
    physics,
    frapper,
    heurt,
    toc: (i, at) => {
      sons.mat(distance(at));
      ambiance.fumee.dust([at.x, at.y, at.z], 0.3, BETON);
      if (i === monEngin) ui.annoncer('Trop lent ! Prends de l’élan', 1500);
    },
    garde: gardee,
    gardee: (i) => {
      if (i === monEngin) conseil('Le château ne craint rien pour l’instant : casse d’abord les tours en bois');
    },
    blindee: (i, at, v) => {
      const d = distance(at);
      ambiance.fumee.sparks(at.toArray(), 16, 6 + v * 0.2);
      sons.sledge(d, 3 + v * 0.1);
      impacts.hit(at.toArray(), [0, 0, 1], 2.5, 0.35, BLEUTE, 0.6);
      if (i !== monEngin) return;
      secousse = Math.max(secousse, Math.min(0.9, v / 34));
      conseil(ARBRE.phase < 3 ? 'Les tours du château sont trop solides pour l’instant' : parc.equipe[i] === BOMBE ? 'Contre la tour : appuyez sur le gros bouton !' : AMELIORATIONS.bombe ? 'Seule la voiture piégée abat ces tours : X pour la préparer' : 'Seule la voiture piégée abat ces tours : débloque-la, touche B');
    },
    lourd: (i) => {
      if (i === monEngin) ui.annoncer('Trop lourd pour le bulldozer ! Il faut plus de vitesse : prends une voiture');
      sons.sledge(distance(parc.tous[i].position), 4);
    },
    dome: (i, at, v) => {
      dome.frapper(at);
      sons.zap();
      if (i !== monEngin) return;
      secousse = Math.max(secousse, Math.min(0.9, v / 30));
      const n = ciblesDome().length;
      ui.annoncer(n > 1 ? `Bouclier ! ${n} tours en bois l’alimentent : suis les lasers et abats-les` : 'Bouclier ! La tour en bois l’alimente : suis le laser et abats-la', 2600);
    },
    renvoyer: (i, at) => {
      bouclier.frapper(at);
      sons.zap();
      if (i !== monEngin) return;
      secousse = Math.max(secousse, 0.5);
      ui.annoncer('Tombée dans la zone bleue : retour au départ', 1800);
    },
    bouclier: (i, at, v) => {
      bouclier.frapper(at);
      sons.zap();
      if (i !== monEngin) return;
      secousse = Math.max(secousse, Math.min(0.9, v / 30));
      ui.annoncer(GENRES[i] === 'voiture' ? { bas: 'Bouclier ! Prends une rampe pour sauter par-dessus', cage: 'Bouclier ! Prends une rampe et vise un trou orange', ascenseur: 'Bouclier ! Passe dessous quand il est en haut, ou saute quand il est en bas' }[ZONE.sorte] : 'Bouclier ! Les joueurs à pied doivent d’abord sortir les blocs');
    },
    elan: (i, quoi) => {
      const d = distance(parc.tous[i].position);
      if (quoi === 'plaque') sons.pop(d);
      else sons.click();
      parc.flammes[i]?.fire();
      if (i !== monEngin) return;
      if (quoi === 'plaque') elan = 1;
      else ui.annoncer('Roquette fixée ! Maj pour l’allumer', 2000);
    },
    tropLarge: (i) => {
      if (i === monEngin) ui.annoncer('Trop large pour un saut : prends la rampe', 1800);
    },
    special: (i, quoi) => {
      const { x: x0, y: y0 } = parc.tous[i].position;
      // (La boule de glace explose un instant après : là où la voiture sera)
      const [x, y] = parc.tous[i] instanceof Voiture ? [x0 + (parc.tous[i] as Voiture).velocity.x * NAIT, y0 + (parc.tous[i] as Voiture).velocity.y * NAIT] : [x0, y0];
      const dix = (v: number) => Math.round(v * 10) / 10;
      if (quoi === 1) {
        // Moi, puis les alliés au volant les plus proches
        const { allies, loin } = bouclierDe(AMELIORATIONS.bouclier);
        const l = parc.voitures.map((c, k) => ({ k, d: c.position.distanceTo(parc.tous[i].position) })).filter(({ k, d }) => k !== i && d < loin && conducteurs[k] >= 0 && !parc.etats[k].mort).sort((a, b) => a.d - b.d).slice(0, allies);
        reseau.aHote({ t: 'bulle', p: partie, l: [i, ...l.map((o) => o.k)] });
      }
      if (quoi === 2) reseau.aHote({ t: 'gel', p: partie, i, x: dix(x), y: dix(y) });
      if (i !== monEngin) return;
      combo.jauge = 0;
    },
    traverse: (i, at) => {
      sons.traverser(i === monEngin ? 0 : distance(at));
      ambiance.fumee.sparks(at.toArray(), 60, 12);
      if (i !== monEngin) return;
      secousse = Math.max(secousse, 1.3);
    },
    gelee: estGelee,
    mure: (t, nets) => {
      if (abattues.has(t)) return false;
      const f = city.fragiles?.get(t);
      return !!f && (!!blessures.get(t)?.mure || (!!nets && cede(f, city, enLigne().length, nets)));
    },
    acheve: (i, at) => {
      const d = i === monEngin ? 0 : distance(at);
      sons.traverser(d);
      sons.blast(4, d);
      ambiance.explosion(at.toArray(), 3.2);
      ambiance.fumee.sparks(at.toArray(), 80, 15);
      impacts.hit(at.toArray(), [0, 0, 1], 12, 0.6, new THREE.Color(3, 1.3, 0.25), 1);
      if (i !== monEngin) return;
      secousse = Math.max(secousse, 1.4);
      view.glow = 1.3;
    },
    tremplin: (i) => {
      const p = parc.tous[i].position;
      sons.tremplin(distance(p));
      ambiance.fumee.dust([p.x, p.y, p.z + 0.2], 0.8, BETON);
      if (i === monEngin) secousse = Math.max(secousse, 0.3);
    },
    exploser: (i, at) => {
      const la = versBatiment(at.toArray());
      frapper([[la[0], la[1], la[2], 1.7, 11, 0.4, 1]], i);
      if (i === monEngin) ui.annoncer('Voiture coincée ! Elle explose, une neuve t’attend au départ');
    },
    degagee: (i) => {
      if (i === monEngin) ui.annoncer('Voiture coincée : je te remets un peu en arrière', 2000);
    },
    noyee: (i) => {
      if (i !== monEngin) return;
      secousse = Math.max(secousse, 0.7);
      ui.annoncer(GENRES[i] === 'pied' ? 'À l’eau ! Tu reviens au camp' : 'À l’eau ! Prends la rampe à fond pour sauter par-dessus la rivière', 3200);
    },
    avale: (i) => {
      if (i === monEngin) ui.annoncer('Tombé dans le trou !');
    },
    bousculer: (i, dx, dy, vx, vy) => {
      if (maitre(i)) parc.bousculer(i, dx, dy, vx, vy);
      else if (Math.hypot(vx, vy) > 1) reseau.a(conducteurs[i], { t: 'choc', i, d: [dx, dy, vx, vy] });
    },
    maitre,
    conduit: (i) => conducteurs[i] >= 0,
  });
  // (Les rampes et les remorques viennent d'être rangées : ce qu'on a déjà revient au camp)
  if (acquis.length) {
    remettre(true, parc, acquis);
    offert = depense();
  }
  if (ce.plan?.etapes[0] === 'riviere' && !survols.has(niveau)) quandFilm = parc.temps + 1.2;
  siege.installer(!!ce.siege);
  if (triche) avantTest = [...achats];
  debloque = triche;
  pupitre?.dessiner();
  carnage.vider();
  ambiancer(ce.siege ? 3 : 1);
  ui.fin(null, false);
  ui.partie(reseau.code, reseau.joueurs, niveau, reseau.estHote, triche);
}
/** Chaque tour ennemie : son bâtiment, ses cubes au départ, ceux que rien ne casse. */
let pleines: number[][] = [];
const abattues = new Set<number>();
let donjonTombe = false;
/** Les cubes de la grande porte ; ce qu'il en reste debout (0 à 1). */
let porte: number[] = [];
const resteDePorte = () => porte.reduce((n, v) => n + (city.state[v] === State.Fixed ? 1 : 0), 0) / Math.max(1, porte.length);
/** La même chose pour la jauge, qui descend à chaque coup de bélier. */
const vieDePorte = () => {
  const f = city.fragiles?.get(PORTE_I);
  return Math.min(resteDePorte(), f ? 1 - part(f, 0) : 1);
};
/** Combien de tours de la phase `p` (1 à 3) tiennent encore. */
const restent = (p: number) => TOURS_PHASES[p - 1].filter((t) => !abattues.has(t)).length;
/** Les tours en bois tombées ; et si une voiture conduite est posée de l'autre côté de la rivière. */
const tombees = () => TOURS_BOIS.filter((t) => abattues.has(t.i)).length;
const surLAutreRive = () => parc.voitures.some((c, i) => conducteurs[i] >= 0 && !parc.etats[i].mort && c.position.z > -0.2 && c.position.z < 0.5 && rive(c.position.x, c.position.y) === 1 && !dansLaRiviere(c.position.x, c.position.y));
/** Les tours en bois se cassent dans n'importe quel ordre. */
const libre = (p: Plan): boolean => !!(p.riviere || p.essai || p.libre);
/** Ce qu'il faut de points pour passer l'étape des débris, et combien on en a. */
const butDebris = (): number => ARTICLES[NIVEAUX[niveau].plan?.cle ?? REMORQUES].prix[0];
const versLeBut = (): number => (NIVEAUX[niveau].plan?.cle ? Math.max(0, monOr()) : avales);
/** (Hôte) La phase où on en est, d'après ce qui est tombé. */
function phaseAtteinte(): number {
  const { plan } = NIVEAUX[niveau];
  if (plan) {
    const [p, depuis] = [ARBRE.phase, parc.temps - quandEtape];
    const e = etapeEnCours();
    const finie = e === 'riviere' ? surLAutreRive() || tombees() > 0 : e === 'cavaliers' ? depuis > DUREE.cavaliers + 0.6 : e === 'charrettes' ? depuis > DUREE.charrette + 0.6 : e === 'tour' && libre(plan) ? tombees() >= toursVues(p) : e === 'trou' ? depuis > ATTENTE + DUREE.trou + 0.4 : e === 'colis' ? depuis > DUREE.colis + 0.4 : e === 'magasin' ? achats[BULLDOZER] > 0 && depuis > 1 : e === 'debris' ? achats[plan.cle ?? REMORQUES] > 0 : ciblesDe(p).every((t) => abattues.has(t));
    return finie && p < plan.etapes.length ? p + 1 : p;
  }
  let p = ARBRE.phase;
  while (p < 4 && !restent(p)) p++;
  return p === 4 && resteDePorte() < 0.45 ? 5 : p;
}
/** Le temps (s) de voir la tour s'écrouler avant que le trou s'ouvre. */
const ATTENTE = 6;
/** « Le jeu du château » : l'étape `p` commence. `muet` : on rattrape une partie en cours, sans les scènes. */
function passerEtape(p: number, muet: boolean): void {
  const { etapes } = NIVEAUX[niveau].plan!;
  for (let k = ARBRE.phase + 1; k <= p; k++) {
    const [avant, e] = [etapes[k - 2], etapes[k - 1]];
    // Ce que l'étape d'avant laisse derrière elle, scène vue ou pas
    if (avant === 'trou') {
      ouvrirTrou();
      ARBRE.magasin = true;
    }
    if (avant === 'colis') parc.ouvrir(BULL_I);
    if (avant === 'debris' && NIVEAUX[niveau].plan!.cle === GROS_BULLDOZER && (muet || k < p)) parc.ouvrir(GROS_BULL_I);
    if (avant === 'cavaliers' && reseau.estHote) siege.sonnerLaCharge(30);
    if (avant === 'charrettes') siege.rouler(25);
    if (NIVEAUX[niveau].plan!.vagues?.quand === k) siege.sonnerLaCharge(15);
    ARBRE.phase = k;
    if (e === 'chateau') dome.eclater(muet);
    quandEtape = parc.temps;
    quandFilm = muet || k < p ? -1 : e === 'trou' ? parc.temps + ATTENTE : e === 'colis' || e === 'cavaliers' || e === 'charrettes' || (avant === 'debris' && [undefined, GROS_BULLDOZER].includes(NIVEAUX[niveau].plan!.cle)) ? parc.temps : -1;
    if (e === 'debris') surgir(muet);
  }
  placesChangees();
  if (muet || quandFilm >= 0) return;
  const e = etapes[p - 1];
  if (e === 'magasin') {
    sons.fanfare(true);
    ui.touche('or');
    ui.gros('MAGASIN DÉBLOQUÉ');
    return ui.annoncer('Le trou a débloqué le magasin ! Appuie sur B et prends le bulldozer : il est gratuit', 12000);
  }
  if (e === 'debris' && NIVEAUX[niveau].plan!.cle) {
    sons.fanfare(true);
    ui.touche('or');
    const { cle } = NIVEAUX[niveau].plan!;
    ui.gros(cle === GROS_BULLDOZER ? 'LE GROS BULLDOZER EST EN VENTE' : `${ARTICLES[cle!].nom.toUpperCase()} EN VENTE`);
    return ui.annoncer(`${NIVEAUX[niveau].plan!.embuscade ? 'Des archers barrent le chemin du trou ! ' : ''}Pousse les débris dans le trou : il coûte ${butDebris().toLocaleString('fr')} points (B)`, 9000);
  }
  if (NIVEAUX[niveau].plan!.essai && etapes[p - 2] === 'trou') {
    sons.fanfare(true);
    ui.touche('or');
    ui.gros('MAGASIN DÉBLOQUÉ');
    return ui.annoncer('Pousse des débris dans le trou avec le bulldozer, puis appuie sur B', 9000);
  }
  if (etapes[p - 2] === 'charrettes') return ui.annoncer('D’autres charrettes viendront : percute-les à pleine vitesse, et continue les tours', 7000);
  if (etapes[p - 2] === 'cavaliers') return ui.annoncer('Roule sur les cavaliers avant qu’ils cassent ta petite rampe, et continue les tours', 7000);
  if (e === 'debris') return ui.annoncer('Des archers barrent le chemin du trou ! Écrase-les en voiture, puis pousse les débris au bulldozer', 9000);
  sons.fanfare(true);
  ui.confettis();
  if (e === 'chateau') {
    setTimeout(() => {
      ui.gros('LE BOUCLIER TOMBE');
      sons.blast(5, 60);
      ui.annoncer(MISSIONS.chateau, 6000);
    }, 1500);
  } else setTimeout(() => ui.annoncer(MISSIONS[e], 6000), 1800);
}
/** Les archers de l'embuscade surgissent sur le chemin du trou, chez tous. */
function surgir(muet: boolean): void {
  const la = siege.surgir();
  if (muet || !la.length) return;
  for (const [x, y] of la) ambiance.fumee.impact([x, y, 0.6], 14, BETON);
  sons.corne(4);
}
/** (Hôte) L'embuscade est tombée : quand la relève arrive (s) ; et combien il en reste à venir. */
let [releve, releves] = [0, 0];
/** Je suis caché sous les arbres ; pas avant quand (s) on me le redit. */
let [aCouvert, ditCouvert] = [false, 0];
function relever(): void {
  if (etapeEnCours() !== 'debris' || siege.embusques || !releves || !NIVEAUX[niveau].plan!.embuscade || avales > 0.75 * butDebris()) return void (releve = parc.temps + 45);
  if (parc.temps < releve) return;
  releves--;
  reseau.tous({ t: 'releve', p: partie });
  relevePrete();
}
function relevePrete(): void {
  surgir(false);
  ui.annoncer('La relève arrive : encore des archers sur le chemin du trou !', 4000);
}
const MISSIONS: Record<Etape, string> = {
  riviere: 'Prends la rampe à fond et saute par-dessus la rivière',
  cavaliers: 'Les cavaliers sortent du château !',
  charrettes: 'Une charrette d’archers sort du château !',
  tour: 'Prends la rampe et creuse la tour, saut après saut',
  trou: 'La terre tremble…',
  magasin: 'Appuie sur B : prends le bulldozer au magasin, il est gratuit',
  colis: 'Une livraison spéciale arrive par avion',
  debris: 'Pousse les débris dans le trou, puis prends la petite rampe mobile (B)',
  chateau: 'Saute par-dessus les murailles et abats les tours du château',
};
/** Chez tous : une phase s'ouvre, avec ses engins et son palier de l'arbre. */
function passerPhase(p: number, muet = false): void {
  if (p <= ARBRE.phase) return;
  if (NIVEAUX[niveau].plan) return passerEtape(p, muet);
  ARBRE.phase = siege.phase = p;
  if (p >= 2) parc.ouvrir(GRUE_I);
  if (p >= 4) parc.ouvrir(BELIER_I);
  placesChangees();
  if (muet) return;
  sons.fanfare(true);
  ui.confettis();
  ui.touche('or');
  setTimeout(() => {
    ui.gros(`PHASE ${p}`);
    ui.annoncer(['', '', 'La grue et les grandes rampes arrivent au camp ! Le château vise celles qui restent 30 secondes', 'La voiture piégée se débloque : un conducteur, un passager, un gros bouton', 'Le bélier est prêt : escorte-le jusqu’à la porte ! Le leurre attire les flèches', 'La porte est enfoncée ! Casse le donjon pour faire sortir le roi'][p], 7000);
  }, 1500);
}
/** Les tours en bois encore debout, qui nourrissent le dôme. */
const ciblesDome = () => TOURS_BOIS.filter((t) => !abattues.has(t.i));
let ralenti = 0;
/** (Hôte) Le château est à terre : la partie finit à (s). */
let quandFin = -1;
/**
 * Le mode test de l'hôte (touche 9), pour toute l'équipe : ses options (essai.ts), ce qu'on avait avant de l'allumer (rendu
 * quand on le quitte), et ce qui est `offert` : les points gagnés autrement qu'en poussant des cubes, et ce que le mode test a payé.
 */
let triche = false;
let offert = 0;
let debloque = false;
let avantTest: number[] = [];
const optTest: Options = { intuable: false, points: false, barre: false };
let pupitre: Essai | null = null;
/** Ce que vaut un cube dans le trou : à « Spécial château », le double, puisque la moitié des débris disparaît. */
const VALEUR = CHATEAU ? 1 : 2;
const monOr = () => (optTest.points ? Infinity : avales * VALEUR + DEPART + offert - depense());
/** (Hôte, dans l'arène) Des points de plus pour l'équipe. */
function gagner(n: number): void {
  if (!arene()) return;
  if (reseau.estHote) offert += n;
  ui.touche('or');
}
/** Ce que tous doivent savoir du mode test : allumé, les points, les options, les réglages de l'arène. */
type EtatTest = [boolean, number, Options, typeof REGLAGE];
const etatTest = (): EtatTest => [triche, offert, optTest, REGLAGE];
/** (Hôte) Les options et les réglages du pupitre ne comptent que quand le mode test est allumé. */
function reglerTest(): void {
  if (!reseau.estHote) return;
  Object.assign(optTest, triche ? (pupitre?.options ?? { intuable: true, points: true }) : { intuable: false, points: false, barre: false });
  Object.assign(REGLAGE, triche && arene() && pupitre ? pupitre.reglages : NORMAL, { boost: triche && pupitre ? pupitre.reglages.boost : 1 });
}
function direTest(): void {
  reseau.tous({ t: 'triche', p: partie, tr: etatTest() });
}
function tricher(oui: boolean, muet = false): void {
  if (triche === oui) return;
  triche = oui;
  reglerTest();
  if (oui) {
    avantTest = [...achats];
    debloque = true;
  }
  ui.touches = oui;
  if (monEngin >= 0) placesChangees();
  ui.partie(reseau.code, reseau.joueurs, niveau, reseau.estHote, triche);
  if (muet) return;
  sons.click();
  ui.annoncer(oui ? (CHATEAU ? 'Mode test : rien de ce que tu débloques ici n’est gardé' : 'Mode triche : intuable et points illimités') : CHATEAU ? 'Mode test quitté' : 'Mode triche coupé', 2600);
}
/** 9 du pavé numérique : l'hôte l'allume ou le coupe. */
function basculerTriche(): void {
  if (!reseau.estHote) return ui.annoncer('Seul celui qui a créé la partie peut tricher', 2200);
  tricher(!triche);
  direTest();
}
function prendreTriche(tr: EtatTest, muet: boolean): void {
  tricher(tr[0], muet);
  offert = tr[1];
  Object.assign(optTest, tr[2]);
  Object.assign(REGLAGE, tr[3]);
}
/** Au château, 9 ouvre le pupitre du mode test, et l'allume. */
function ouvrirTest(): void {
  if (!siege.actif || fini || salon) return;
  if (!reseau.estHote) return ui.annoncer('Seul celui qui a créé la partie peut ouvrir le mode test', 2200);
  pupitre ??= new Essai({
    fixer: (a) => {
      // (On ne retire pas un bulldozer sous les fesses de quelqu'un)
      for (const [k, i] of ENGINS_ACHETES) if (a[k] < achats[k] && conducteurs[i] >= 0) (a[k] = achats[k]), ui.annoncer('Descends d’abord du bulldozer', 2000);
      const avant = depense();
      prendreCases(a);
      offert += depense() - avant;
      reseau.tous({ t: 'essai', p: partie, a: [...achats], mg: ARBRE.magasin, tr: etatTest() });
      sons.click();
    },
    change: () => {
      reglerTest();
      direTest();
    },
    vague: (n) => siege.lancerVague(n),
    sortir: (e, n) => faireSortir(e, n),
    arreter: () => siege.arreter(false),
    enlever: () => siege.arreter(true),
    relever: () => {
      for (const [t, f] of city.fragiles ?? []) if (f.tour && (abattues.has(t) || f.niveaux.some((v) => v > 0))) relevent.set(t, 0);
      if (!relevent.size) ui.annoncer('Toutes les tours sont déjà neuves', 1800);
    },
    pleine: () => {
      reseau.tous({ t: 'bravo', p: partie });
      pleine();
    },
    quitter: () => {
      pupitre!.montrer(false);
      const [avant, eux] = [depense(), avantTest];
      for (const [k, i] of ENGINS_ACHETES) if (eux[k] < achats[k] && conducteurs[i] >= 0) monter(conducteurs[i], ENGINS);
      prendreCases(eux);
      offert += depense() - avant;
      tricher(false);
      reseau.tous({ t: 'essai', p: partie, a: [...achats], mg: ARBRE.magasin, tr: etatTest() });
    },
  });
  if (!triche) {
    tricher(true);
    direTest();
  }
  if (ui.boutique) ui.ouvrirBoutique(0, false);
  pupitre.montrer(!pupitre.ouvert);
}
/** (Hôte) Des ennemis apparaissent à 45 m devant moi, tournés vers moi. */
function faireSortir(e: SorteEnnemi, n: number): void {
  const m = parc.tous[Math.max(0, monEngin)];
  const libre = [0, 0.7, -0.7, 1.4, -1.4, 2.3, -2.3, 3.1].map((d) => m.heading + d).find((a) => Math.hypot(m.position.x + 60 * Math.cos(a), m.position.y + 60 * Math.sin(a)) < 215) ?? m.heading;
  const fait = siege.apparaitre(e, n, m.position.x + 45 * Math.cos(libre), m.position.y + 45 * Math.sin(libre), libre + Math.PI);
  ui.annoncer(fait < n ? `${fait} seulement : il y en a déjà beaucoup sur le terrain` : `${fait} de plus`, 1800);
}
/** La barre spéciale de chacun est pleine. */
function pleine(): void {
  combo.jauge = 1;
  sons.barrePleine();
}
const ENGINS_ACHETES = [[BULLDOZER, BULL_I], [GROS_BULLDOZER, GROS_BULL_I]] as const;
/** Les bulldozers achetés sont au camp (dans l'arène et en mode test : ailleurs, ils arrivent avec leur scène). */
function livrerEngins(): void {
  const { plan } = NIVEAUX[niveau];
  if (!plan || !(plan.arene || triche)) return;
  for (const [k, i] of ENGINS_ACHETES) {
    if (!(i === BULL_I ? plan.bulldozer : plan.bulldozer2)) continue;
    if (achats[k]) parc.ouvrir(i);
    else if (parc.existe(i)) parc.fermer(i);
  }
  if (monEngin >= 0) placesChangees();
}
/** Chez tous : on a exactement ces cases-là. */
function prendreCases(a: number[]): void {
  fixer(a, parc);
  livrerEngins();
  labo.allumees.value = AMELIORATIONS.booster ? 1 : 0.04;
  if (AMELIORATIONS.booster) for (const c of parc.voitures) c.roquette = Math.max(c.roquette, 1.3);
  ui.aide(monEngin, jeConduis());
  if (ui.boutique) ui.ouvrirBoutique(monOr(), true);
  pupitre?.dessiner();
}
/** (L'arène) Quand chaque tour tombée se relève (s) ; et la matière de chaque cube au départ. */
const relevent = new Map<number, number>();
let neuves: City['material'] | null = null;
/** (Hôte) Les tours tombées reviennent, dès que personne n'est dessus. */
function releverTours(): void {
  for (const [t, quand] of relevent) {
    const f = city.fragiles?.get(t);
    if (!f || parc.temps < quand) continue;
    if (parc.tous.some((m, i) => (i < ENGINS ? parc.existe(i) : conducteurs[i] >= 0) && !parc.etats[i].mort && Math.hypot(m.position.x - f.x, m.position.y - f.y) < f.rayon + 5)) continue;
    reseau.tous({ t: 'debout', p: partie, k: t });
    redresser(t);
    // (Une à la fois : c'est un gros calcul)
    return;
  }
}
/** Chez tous : la tour `t` est de nouveau là, toute neuve, avec ses archers. */
function redresser(t: number): void {
  const f = city.fragiles?.get(t);
  if (!f || !neuves) return;
  relevent.delete(t);
  const cubes = Array.from(city.buildings[t].cells).filter((v) => v >= 0);
  physics.restore(cubes.filter((v) => city.state[v] !== State.Fixed));
  for (const v of cubes) {
    city.material[v] = neuves[v];
    city.color[v] = city.base![v];
    attente.delete(v);
    tries.delete(v);
    repos[v] = 0;
  }
  f.niveaux.fill(0);
  view.repaintEach(cubes.map((v) => physics.body[v]), cubes.map((v) => city.color[v]));
  const s = new Structure(city);
  s.keepDesign(structure);
  structure = s;
  for (let k = cedent.length - 1; k >= 0; k--) if (cedent[k][1] === t) cedent.splice(k, 1);
  for (const k of [...usees.keys()]) if (Math.floor(k / 65536) === t) usees.delete(k);
  degats.clear();
  for (const m of [abattues, blessures, gelees, givres, dernierChoc]) m.delete(t);
  PENCHES[f.rang].set(0, 0, 0, 0);
  LUEURS[f.rang] = 0;
  acheves.delete(t);
  siege.revivre(t);
  derange = true;
  const d = distance(new THREE.Vector3(f.x, f.y, 4));
  for (let k = 0; k < 10; k++) ambiance.fumee.impact([f.x + Math.cos(k * 0.63) * (f.rayon + 1), f.y + Math.sin(k * 0.63) * (f.rayon + 1), 0.6 + (k % 3) * 3], 20, BETON);
  sons.briser(d, true);
  if (d < 160) ui.annoncer('Une tour s’est relevée !', 2200);
}
/** Le siège avance : les tours d'abord, puis le donjon, puis le roi. `muet` : on rattrape une partie en cours. */
function progres(muet = false): void {
  if (!siege.actif || fini) return;
  for (const [t, plein, dur] of pleines) {
    const f = city.fragiles?.get(t);
    if (abattues.has(t) || ((structure.standing(t) - dur) / (plein - dur) > reglageDe(f).reste / 100 && !(f?.tour && souche(f)))) continue;
    abattues.add(t);
    if (CHATEAU && f) {
      // Tout ce qui tenait encore au-dessus du pied noir tombe ; ce qui s'y pose sera compté (trier)
      const l = reseau.estHote && !muet ? restants(f, city) : [];
      if (l.length) valider(paquets(t, l), reseau.id);
      for (const v of physics.rubble) if (Math.hypot(physics.rest[7 * v] - f.x, physics.rest[7 * v + 1] - f.y) < f.rayon + 1) tries.delete(v);
    }
    if (arene()) relevent.set(t, parc.temps + arene()!.relever);
    if (dome.couper(t) && !muet) sons.zap();
    if (muet) continue;
    gagner(GAIN.tour);
    const aMoi = parc.temps - (dernierChoc.get(t) ?? -99) < 12;
    if (aMoi) figure('chute', t === tours[0] ? 'DONJON ABATTU' : 'TOUR ABATTUE', 1500);
    const ph = TOURS_PHASES.findIndex((l) => l.includes(t)) + 1;
    const reste = restent(ph);
    const b = city.buildings[t];
    sons.blast(7, distance(new THREE.Vector3((b.x0 + b.w / 2) / 4, (b.y0 + b.d / 2) / 4, 8)) * 0.4);
    secousse = Math.max(secousse, 0.7);
    if (reseau.seul) ralenti = 0.9;
    ui.touche('ltour');
    if (CHATEAU) {
      // (Celui qui l'abat le lit déjà avec ses points)
      if (!aMoi) ui.gros(t === tours[0] ? 'DONJON ABATTU' : 'TOUR ABATTUE');
      const encore = ciblesDe(ARBRE.phase).filter((x) => !abattues.has(x)).length;
      if (etapeEnCours() === 'chateau' && encore) ui.annoncer(`Encore ${encore} morceau${encore > 1 ? 'x' : ''} du château`, 3200);
      continue;
    }
    ui.gros('TOUR ABATTUE');
    ui.annoncer(reste ? `Encore ${reste} : ${PHASES[ph - 1].toLowerCase()}. Pousse les débris dans le trou !` : `${PHASES[ph - 1]} : toutes tombées !`, 3200);
    if (!reste) sons.fanfare(true);
  }
  if (!donjonTombe && !CHATEAU && debout() < seuil) {
    donjonTombe = true;
    if (!muet) {
      ui.gros('LE DONJON S’ÉCROULE');
    }
  }
  if (!reseau.estHote || muet) return;
  relever();
  if (arene()) return;
  if (!SIMULATEUR && etapeEnCours() === 'chateau' && ciblesDe(ARBRE.phase).every((t) => abattues.has(t))) {
    // (Le temps de voir le dernier morceau s'écrouler)
    if (quandFin < 0) quandFin = parc.temps + 3.5;
    if (parc.temps < quandFin) return;
    const st = stats.bilan(enLigne());
    reseau.tous({ t: 'fin', p: partie, st });
    return finir(st);
  }
  const p = phaseAtteinte();
  if (p > ARBRE.phase) {
    reseau.tous({ t: 'phase', p: partie, n: p });
    passerPhase(p);
  }
  if (donjonTombe && ARBRE.phase === 5 && !roi.actif) roi.ejecter();
}
/** Chaque tour en bois : depuis quand elle est condamnée (s), de combien elle penche. */
const blessures = new Map<number, { fin: number; angle: number; grince: number; tombee: boolean; choc: number; vu: number; vide: boolean; mure: boolean }>();
/** (Hôte) Les tours qu'une voiture vient de finir, et par quel bloc : tout tombe à l'image suivante. */
const acheves = new Map<number, number>();
const mures = new Mures();
view.scene.add(mures.object);
/** Les blocs qui viennent de prendre un coup : blancs un instant, puis leur nouvelle couleur. */
let eclairs: { t: number; l: number[] }[] = [];
/** (Hôte) Les sections au bout de leur vie : [quand, bâtiment, section] ; et quand un choc en a abîmé une pour la dernière fois (65536 × bâtiment + section). */
const cedent: [number, number, number][] = [];
const usees = new Map<number, number>();
/** Le temps (s) qu'une section reste rouge avant de céder ; */
const ROUGE_VU = 0.35;
/** Les tours prises dans une zone de gel, et jusqu'à quand. */
const gelees = new Map<number, number>();
/** Avec l'amélioration : d'où vient le gel de chaque tour (la glace l'abîme de ce côté en éclatant), et les ronds où elle éclate. */
const givres = new Map<number, { x: number; y: number; i: number }>();
/** Les tours prises, que la vague de glace n'a pas encore atteintes : quand elles changent de teinte. */
let blanchissent: { t: number; quand: number }[] = [];
let eclats2: { fin: number; la: { x: number; y: number; r: number }[] }[] = [];
function estGelee(i: number): boolean {
  return (gelees.get(i) ?? -1) > parc.temps;
}
/** Chez tous : la voiture `i` a lâché une zone de gel. */
function geler(i: number, x: number, y: number): void {
  const { rayon, duree, degats } = gelDe(AMELIORATIONS.gel);
  const la = [{ x, y, r: rayon }];
  for (const [t, f] of city.fragiles ?? []) {
    if (!f.tour || gardee(t) || abattues.has(t) || Math.hypot(f.x - x, f.y - y) > rayon + f.rayon) continue;
    const deja = estGelee(t);
    gelees.set(t, parc.temps + duree);
    if (degats) givres.set(t, { x, y, i });
    la.push({ x: f.x, y: f.y, r: f.rayon + 1 });
    // (La tour blanchit quand la vague l'atteint)
    if (!deja) blanchissent.push({ t, quand: parc.temps + quandGele((Math.hypot(f.x - x, f.y - y) - f.rayon) / rayon) });
  }
  const n = siege.geler(la, duree);
  if (degats) eclats2.push({ fin: parc.temps + duree - 0.05, la });
  pouvoirs.geler(i, x, y, parc.temps, rayon, duree, AMELIORATIONS.gel);
  sons.gel(i === monEngin ? 0 : distance(new THREE.Vector3(x, y, 1)), AMELIORATIONS.gel);
  if (i !== monEngin) return;
  secousse = Math.max(secousse, 0.5);
  if (n) figure('gel', n > 1 ? `${n} ennemis gelés` : 'Ennemi gelé', Math.min(800, 100 * n));
  if (la.length > 1) ui.annoncer(reseau.seul ? 'Tour gelée : elle ne se défend plus, frappe !' : 'Tour gelée : frappez-la ensemble, tout compte en combo !', 2200);
}
/** Toute une tour change de teinte : elle gèle, ou elle dégèle. */
function repeindre(t: number): void {
  city.fragiles!.get(t)?.niveaux.forEach((n, s) => n !== CASSE && teindre(t, s, n));
}
function degeler(): void {
  for (const b of blanchissent) if (b.quand <= parc.temps && estGelee(b.t)) repeindre(b.t);
  blanchissent = blanchissent.filter((b) => b.quand > parc.temps);
  for (const e of eclats2) if (e.fin <= parc.temps && reseau.estHote) siege.eclater(e.la);
  eclats2 = eclats2.filter((e) => e.fin > parc.temps);
  for (const [t, fin] of gelees) {
    if (fin > parc.temps) continue;
    gelees.delete(t);
    const f = city.fragiles?.get(t);
    if (!f) continue;
    repeindre(t);
    sons.degel(distance(new THREE.Vector3(f.x, f.y, 5)));
    const g = givres.get(t);
    givres.delete(t);
    if (!g) continue;
    const d = Math.max(1, Math.hypot(g.x - f.x, g.y - f.y));
    const at = [f.x + ((g.x - f.x) / d) * f.rayon, f.y + ((g.y - f.y) / d) * f.rayon, 4];
    ambiance.fumee.impact(at, 18, BLEUTE);
    if (!reseau.estHote || gardee(t)) continue;
    const { nets, voisins } = front(f, at, Math.round(reglageDe(f).blocs * combatDe(f).choc * ECLAT));
    ordonner([...nets.map((s): Coup => [t, s, 0, NET, 0, 0, 6]), ...voisins.map((s): Coup => [t, s, 0, COUP, 0, 0, 6])], -1, reseau.id);
  }
}
/** Ce que chaque tour jette à son pied : sa zone, et sur qui elle vise en ce moment. */
let menaces: ZoneDanger[] = [];
/** Depuis quand (s) chaque voiture traîne dans une zone, et ce qu'elle y a perdu depuis le dernier coup. */
const traine = Array.from({ length: VOITURES }, () => ({ t: 0, du: 0, quand: 0, dit: -99 }));
function menacer(dt: number): void {
  menaces = [];
  if (!city.fragiles || !siege.actif) return;
  const pris = traine.map(() => null as null | { garde: Garde; mal: number });
  for (const [t, f] of city.fragiles) {
    if (!f.tour || !TENDRES.has(f.matieres[0]) || abattues.has(t) || fini) continue;
    const garde: Garde = f.matieres[0] === 'bois' ? 'bois' : f.fort ? 'chateau' : 'pierre';
    const d = DANGER[garde];
    const z: ZoneDanger = { x: f.x, y: f.y, rayon: f.rayon, haut: city.buildings[t].h / 4 * 0.6, bord: f.rayon + d.portee, garde, vive: !gardee(t) && !estGelee(t), vise: null };
    menaces.push(z);
    if (!z.vive) continue;
    parc.voitures.forEach((c, i) => {
      if (conducteurs[i] < 0 || parc.etats[i].mort) return;
      const { x, y, z: h } = c.position;
      const loin = Math.hypot(x - f.x, y - f.y);
      if (i === monEngin && garde !== 'bois' && loin < z.bord + 16 && loin > z.bord) conseil('Huile bouillante au pied des tours en pierre : passe vite, ou avec un bouclier');
      if (loin > z.bord || h > z.haut) return;
      const v = Math.hypot(c.velocity.x, c.velocity.y);
      const mal = souffre(garde, v);
      const fort = Math.min(1, (mal - d.file) / (d.mal - d.file));
      if (!z.vise || fort > z.vise.fort) z.vise = { x, y, fort };
      if (mal > (pris[i]?.mal ?? 0)) pris[i] = { garde, mal };
    });
  }
  pris.forEach((q, i) => {
    const e = traine[i];
    if (!q || !maitre(i)) return void (e.t = Math.max(0, e.t - 2 * dt), e.du = 0);
    e.t += dt;
    if (e.t < DANGER[q.garde].delai) return;
    e.du += q.mal * dt;
    // (Trois coups par seconde : on le sent, on l'entend, et la barre descend par à-coups)
    if (parc.temps < e.quand || e.du < 0.004) return;
    e.quand = parc.temps + 0.33;
    const du = e.du;
    e.du = 0;
    const fort = q.mal > 0.35 * DANGER[q.garde].mal;
    if (i === monEngin && fort && !optTest.intuable) {
      if (q.garde === 'bois') sons.mat(2);
      else sons.pshit(3);
      secousse = Math.max(secousse, q.garde === 'bois' ? 0.3 : 0.25);
      if (parc.temps - e.dit > 3) {
        e.dit = parc.temps;
        ui.annoncer(protege(i) ? 'Ton bouclier prend tout : ne traîne pas !' : q.garde === 'bois' ? 'La tour jette des pierres : reste en mouvement !' : 'L’HUILE TE BRÛLE : fonce !', 1600);
      }
    }
    if (fort) ambiance.fumee.dust([parc.voitures[i].position.x, parc.voitures[i].position.y, 0.8], 0.3, q.garde === 'bois' ? BETON : ANNEAU);
    blesse(i, du, q.garde === 'bois' ? 'pierres' : 'huile');
  });
}
function teindre(i: number, s: number, niveau: number): void {
  const f = city.fragiles!.get(i)!;
  f.niveaux[s] = niveau;
  const l = f.sections[s].filter((v) => city.state[v] === State.Fixed);
  const p = part(f, s);
  const hex = l.map((v) => (estGelee(i) ? givrer(abime(city, v, p)) : abime(city, v, p)));
  l.forEach((v, k) => (city.color[v] = hex[k]));
  view.repaintEach(l.map((v) => physics.body[v]), hex);
  if (niveau === CASSE && f.tour) verser(city, f);
}
/** (Hôte) La règle de casse (casse.ts) : ce que chaque choc abîme, section par section. */
function abimer(coups: Coup[]): Coup[] {
  const { fragiles } = city;
  if (!fragiles) return coups;
  const out: Coup[] = [];
  const faits = new Map<number, Coup>();
  const user = (i: number, s: number, points: number, delai = ROUGE_VU) => {
    const f = fragiles.get(i);
    if (!f || !points || !(s < f.sections.length)) return;
    const plein = SOLIDE[f.matieres[s]];
    if (f.niveaux[s] >= plein) return;
    const deja = faits.get(65536 * i + s);
    const n = Math.min(plein, (deja?.[2] ?? f.niveaux[s]) + points);
    if (n === plein && deja?.[2] !== plein) cedent.push([parc.temps + delai, i, s]);
    if (deja) deja[2] = n;
    else {
      const c: Coup = [i, s, n, 0, 0, 0, 6];
      faits.set(65536 * i + s, c);
      out.push(c);
    }
  };
  for (const c of coups) {
    if (c[6] === 6) {
      // (Une voiture : seulement ce qu'une voiture peut casser)
      const m = fragiles.get(c[0])?.matieres[c[1]];
      if (!c[2] && c[4] === 1 && !gardee(c[0]) && !abattues.has(c[0]) && m) acheves.set(c[0], c[1]);
      if (!c[2] && !gardee(c[0]) && (m === 'bois' || m === 'pierre' || m === 'muret')) user(c[0], c[1], c[3] >= NET ? (fragiles.get(c[0])!.tour && reglageDe(fragiles.get(c[0])).coups > 1 ? Math.ceil(SOLIDE[m] / reglageDe(fragiles.get(c[0])).coups) : NET) : Math.max(0, Math.min(3 * COUP, SOLIDE[m] - 1 - fragiles.get(c[0])!.niveaux[c[1]], Math.round(c[3]))), c[3] >= NET ? 0.07 : ROUGE_VU);
      continue;
    }
    out.push(c);
    const genre = c[6];
    if (genre < 1 || (genre > 3 && genre !== 7) || c[3] < 0.85) continue;
    for (const [i, f] of fragiles) {
      if (gardee(i)) continue;
      if (Math.hypot(f.x - c[0], f.y - c[1]) > f.rayon + 1 + c[3] * 1.5) continue;
      if (genre === 3 || genre === 7) {
        // Le bélier et la voiture piégée abîment tout ce qui est dans leur souffle
        const la = new Set(within(city, c, c[3], true).filter((v) => city.building[v] === i).map((v) => f.de.get(v) ?? -1));
        la.delete(-1);
        for (const s of la) user(i, s, forceDe(genre, f.matieres[s], AMELIORATIONS.belier));
        continue;
      }
      // Une voiture qui explose : tous les blocs à portée ; des débris : le plus proche
      const la = new Map<number, number>();
      for (const [v, k] of f.de) {
        const d = (city.position[3 * v] - c[0]) ** 2 + (city.position[3 * v + 1] - c[1]) ** 2 + (city.position[3 * v + 2] - c[2]) ** 2;
        if (d < c[3] * c[3] && d < (la.get(k) ?? 1e9) && city.state[v] === State.Fixed) la.set(k, d);
      }
      const l = [...la].sort((p, q) => p[1] - q[1]).slice(0, genre === 1 ? 40 : 1);
      for (const [s] of l) {
        if (parc.temps - (usees.get(65536 * i + s) ?? -9) < 1.6) continue;
        usees.set(65536 * i + s, parc.temps);
        user(i, s, genre === 2 && f.tour && f.matieres[s] !== 'metal' ? reglageDe(f).debris : forceDe(genre, f.matieres[s]));
      }
    }
  }
  return out;
}
/** Des sections s'abîment ou cassent : leur couleur, le bruit, ce qu'on en dit. */
function degatsDe(coups: Coup[]): void {
  const vus = coups
    .map(([i, s, niveau]) => {
      const f = city.fragiles?.get(i);
      if (!f || !(s < f.sections.length)) return null;
      const c = new THREE.Vector3();
      for (const v of f.sections[s]) c.add(new THREE.Vector3().fromArray(city.position, 3 * v));
      c.divideScalar(Math.max(1, f.sections[s].length));
      teindre(i, s, niveau);
      if (niveau !== CASSE) {
        // Un éclair blanc sur les blocs touchés, et tout le bâtiment tremble
        const l = f.sections[s].filter((v) => city.state[v] === State.Fixed);
        view.repaintEach(l.map((v) => physics.body[v]), l.map(() => 0xfff6dc));
        eclairs.push({ t: parc.temps + 0.09, l });
        const b = blessures.get(i);
        if (b) b.choc = 1;
      }
      return { i, s, f, c, niveau, d: distance(c) };
    })
    .filter((x) => x !== null)
    .sort((a, b) => a.d - b.d);
  // (Une explosion en touche des dizaines : on n'en joue que les plus proches)
  for (const { f, s, c, d } of vus.slice(0, 3)) {
    const p = part(f, s);
    const bois = f.matieres[s] === 'bois' || f.matieres[s] === 'porte';
    if (bois) sons.grincer(d, 0.35 + 0.6 * p);
    else sons.sledge(d, 8 + 40 * p);
    ambiance.fumee.impact([c.x, c.y, c.z], 8 + 10 * p, bois ? BOIS : BETON);
    if (p === 1) impacts.hit([c.x, c.y, c.z], [0, 0, 1], 4, 0.5, new THREE.Color(2.2, 0.5, 0.2), 0.8);
  }
  const dit = vus.find((x) => x.f.matieres[x.s] === 'porte') ?? vus[0];
  if (!dit || dit.d > 110) return;
  const { f, s, niveau } = dit;
  if (f.matieres[s] === 'porte') {
    const reste = Math.max(0, Math.ceil((SOLIDE.porte - niveau) / COUP));
    return ui.annoncer(niveau === CASSE ? 'La porte cède !' : reste ? `Encore ${reste} coup${reste > 1 ? 's' : ''} de bélier` : 'La porte craque !', 2400);
  }
  if (!f.tour || !vus.some((x) => x.niveau === CASSE) || blessures.get(dit.i)?.tombee) return;
  const p = sape(f, city, enLigne().length);
  ui.annoncer(p >= 1 ? 'Le haut va tomber, écarte-toi !' : `Tour creusée à ${Math.floor(100 * p)} % à cette hauteur`, 2400);
}
/** Des blocs qui tombent, 96 par message : [bâtiment, premier bloc, trois fois 32 oui ou non]. */
const CHOIT = 9;
function paquets(i: number, l: number[]): Coup[] {
  const out = new Map<number, Coup>();
  for (const s of l) {
    const k = Math.floor(s / 96);
    let c = out.get(k);
    if (!c) out.set(k, (c = [i, 96 * k, 0, 0, 0, 0, CHOIT]));
    const b = s - 96 * k;
    c[2 + (b >> 5)] = (c[2 + (b >> 5)] | (1 << (b & 31))) >>> 0;
  }
  return [...out.values()];
}
/** Chez tous : ces blocs n'ont plus rien dessous. */
function choir(coups: Coup[]): void {
  const f = city.fragiles?.get(coups[0][0]);
  if (!f) return;
  const l: number[] = [];
  for (const c of coups) for (let b = 0; b < 96; b++) if ((c[2 + (b >> 5)] >>> (b & 31)) & 1 && c[1] + b < f.sections.length) l.push(c[1] + b);
  const drop = l.flatMap((s) => f.sections[s].filter((v) => city.state[v] === State.Fixed));
  for (const s of l) f.niveaux[s] = CASSE;
  if (!drop.length) return;
  // (Finie par une voiture : elle éclate autour d'elle)
  const s0 = coups[0][5] - 1;
  const at = s0 >= 0 ? Array.from(f.milieux.subarray(3 * s0, 3 * s0 + 3)) : [0, 1, 2].map((a) => drop.reduce((n, v) => n + city.position[3 * v + a], 0) / drop.length);
  const r = blasts(city, structure, physics, [s0 >= 0 ? { at, radius: 4.5, push: 7, core: 0, drop } : { at, radius: 1, push: 0, core: 0, drop }]);
  derange = true;
  const d = distance(new THREE.Vector3(...at));
  const un = [...r.falling, ...r.loose].filter((_, k) => k % 6 === 0);
  const p = new Float32Array(un.length * 3);
  un.forEach((v, k) => p.set(city.position.subarray(3 * v, 3 * v + 3), 3 * k));
  if (un.length) ambiance.fumee.dust(p, 0.4, teinte(un[0]));
  sons.collapse(drop.length, d);
  secousse = Math.max(secousse, Math.min(0.9, drop.length / 6000 / (1 + d / 60)));
}
function fragilites(dt: number): void {
  if (!city.fragiles) return;
  if (gelees.size || eclats2.length) degeler();
  const t = parc.temps;
  for (const e of eclairs) if (e.t <= t) {
    const l = e.l.filter((v) => city.state[v] === State.Fixed);
    view.repaintEach(l.map((v) => physics.body[v]), l.map((v) => city.color[v]));
  }
  eclairs = eclairs.filter((e) => e.t > t);
  if (reseau.estHote)
{
    // (Tout ce qui cède en même temps part en une fois)
    const l: Coup[] = [];
    cedent.sort((a, b) => a[0] - b[0]);
    while (cedent.length && cedent[0][0] < t) {
      const [, i, s] = cedent.shift()!;
      l.push([i, s, CASSE, 0, 0, 0, 6]);
    }
    if (l.length) valider(l, reseau.id);
  }
  if (reseau.estHote) for (const [i, s] of acheves) {
    acheves.delete(i);
    const f = city.fragiles.get(i);
    const l = f ? restants(f, city) : [];
    if (!l.length) continue;
    const c = paquets(i, l);
    c[0][5] = s + 1;
    valider(c, reseau.id);
  }
  for (const [i, f] of city.fragiles) {
    if (!f.tour) continue;
    let b = blessures.get(i);
    if (!b) blessures.set(i, (b = { fin: -1, angle: 0, grince: 0, tombee: false, choc: 0, vu: -1, vide: false, mure: false }));
    b.tombee ||= abattues.has(i);
    // (Un coup de plus, ou un morceau tombé : on regarde ce qui ne tient plus)
    if (b.vu !== coupsVus && b.fin < 0) {
      b.vu = coupsVus;
      const touchee = f.niveaux.some((n) => n === CASSE);
      b.vide = touchee && tombent(f, city, enLigne().length).length > 0;
      const avant = b.mure;
      b.mure = touchee && !b.tombee && !gardee(i) && TENDRES.has(f.matieres[0]) && sape(f, city, enLigne().length) >= MURE;
      if (b.mure && !avant && distance(new THREE.Vector3(f.x, f.y, 6)) < 130) {
        ui.annoncer('Cette tour ne tient plus : fonce dedans, tu passes au travers !', 3000);
        sons.grincer(distance(new THREE.Vector3(f.x, f.y, 6)), 1);
      }
    }
    b.mure &&= !b.tombee;
    LUEURS[f.rang] += ((b.mure ? 0.72 + 0.28 * Math.sin(t * 7) : 0) - LUEURS[f.rang]) * (1 - Math.exp(-dt * (b.mure ? 12 : 2.5)));
    if (b.mure) {
      // Elle tremble, elle fume, des étincelles tombent
      b.choc = Math.max(b.choc, 0.55 + 0.35 * Math.sin(t * 2.3));
      if ((b.grince -= dt) < 0) {
        b.grince = 0.22 + 0.2 * Math.random();
        const a = Math.random() * 2 * Math.PI;
        const ou = [f.x + Math.cos(a) * f.rayon, f.y + Math.sin(a) * f.rayon, 3 + 8 * Math.random()];
        ambiance.fumee.dust(ou, 0.9, teinte(f.sections[0]?.[0]));
        if (Math.random() < 0.5) ambiance.fumee.sparks(ou, 5, 3);
        if (Math.random() < 0.12) sons.grincer(distance(new THREE.Vector3(f.x, f.y, 7)), 0.7);
      }
    }
    const casse = b.vide;
    if (!casse && !b.angle && !b.choc) continue;
    b.choc = b.choc < 1e-3 ? 0 : b.choc * Math.exp(-dt * 7);
    if (!b.tombee || casse) {
      if (casse && b.fin < 0) b.fin = t;
      const attend = b.fin < 0 ? 0 : t - b.fin;
      if (b.fin >= 0 && (b.grince -= dt) < 0) {
        b.grince = 0.45 + Math.random() * 0.35;
        sons.grincer(distance(new THREE.Vector3(f.x, f.y, 7)), 0.8);
        ambiance.fumee.dust([f.x + 5 * Math.random() - 2.5, f.y + 5 * Math.random() - 2.5, 3 + 7 * Math.random()], 0.8, BOIS);
      }
      // (L'hôte fait tomber chez tout le monde ce que plus rien ne porte)
      if (attend > reglageDe(f).attente) {
        [b.fin, b.vide] = [-1, false];
        const l = reseau.estHote ? tombent(f, city, enLigne().length) : [];
        if (l.length) valider(paquets(i, l), reseau.id);
      }
    } else b.angle = b.angle < 1e-4 ? 0 : b.angle * Math.exp(-dt * 3);
    // (Un choc la fait trembler)
    const tremble = b.angle + 0.014 * b.choc * Math.sin(t * 55);
    PENCHES[f.rang].set(f.dir[0] * tremble, f.dir[1] * tremble, f.x, f.y);
  }
}
/** La lumière choisie, sur les néons du labo ou dans le ciel. */
function eclairerDehors(): void {
  if (!ambiance.dehors) return labo.tamiser(ambiance.eclairage);
  campagne.soleil.value.copy(view.sunDirection);
  campagne.horizon.value.copy(ambiance.lumiere.brume);
  campagne.lueur.value.copy(ambiance.lumiere.couleur);
  nature.soleil.value.copy(view.sunDirection);
  nature.lueur.value.copy(ambiance.lumiere.couleur);
}
/** (Hôte) Tout le monde passe au niveau `v`. */
function allerAuNiveau(v: number): void {
  const [p, o, ac] = [partie + 1, objectifPour(enLigne().length), acquisPour(v)];
  reseau.tous({ t: 'niveau', v, p, o, ac });
  construire(v, p, ac);
  objectif = o;
  revoirPlaces();
  afficherSalon();
  if (!salon) presenter();
}
const presenter = () => {
  ui.gros(arene() ? 'L’ARÈNE' : NIVEAUX[niveau].plan?.essai ? 'Essai' : `Niveau ${niveau + 1}`);
  ui.annoncer(NIVEAUX[niveau].but, 6000);
};
function afficherSalon(): void {
  montrerSalon(salon ? { code: reseau.code, joueurs: reseau.joueurs, hote: reseau.hote, moi: reseau.id, niveau: `${aPart(NIVEAUX[niveau].plan) ? '' : `Niveau ${niveau + 1} : `}${NIVEAUX[niveau].nom}`, go: () => partir(true) } : null);
}
/** L'hôte a dit go : la partie commence chez tout le monde. */
function partir(ordre = false): void {
  if (!salon) return;
  if (ordre) {
    if (!reseau.estHote) return;
    objectif = objectifPour(enLigne().length);
    reseau.tous({ t: 'go', p: partie, o: objectif });
  }
  salon = false;
  debutPartie = performance.now();
  if (quandFilm >= 0) quandFilm = parc.temps + 0.6;
  afficherSalon();
  sons.fanfare(true);
  presenter();
}
const objectifPour = (n: number) => 1000 + 500 * n;
const debout = () => tours.reduce((a, t) => a + structure.standing(t), 0) / volume;

// ------------------------------------------------------------------ les places
/** Conducteur de chaque engin (-1 : personne), et l'engin de chaque joueur. */
let conducteurs = GENRES.map(() => -1);
let places = new Map<number, number>();
let monEngin = -1;
const enLigne = () => reseau.joueurs.filter((j) => j.online);
const maitre = (i: number): boolean => (conducteurs[i] >= 0 && !estRobot(conducteurs[i]) ? conducteurs[i] === reseau.id : reseau.estHote);
const jeConduis = () => monEngin >= 0 && conducteurs[monEngin] === reseau.id;

/** Dans quel ordre on remplit les engins : deux voitures, la grue, un bulldozer, puis le reste. */
const ORDRE = CHATEAU ? [0, 1, 2, 3, 4, 5, BULL_I, GROS_BULL_I] : [0, 1, 4, 5, 2, 6, 3];
/** Les engins du bandeau, dans l'ordre des touches 1 à 9 : au « Jeu du château », seulement ceux qui sont là. */
const rangsDesEngins = (): number[] => Array.from({ length: ENGINS + 1 }, (_, i) => i).filter((i) => !CHATEAU || parc.existe(i));
/** L'indice du joueur à pied. */
const aPied = (id: number) => ENGINS + Math.max(0, reseau.joueurs.find((j) => j.id === id)?.slot ?? 0);
/** (Hôte) Le joueur monte dans l'engin `v` : il conduit s'il est libre, sinon il est passager. 5 : il descend. */
function monter(id: number, v: number): void {
  if (v < ENGINS && !parc.existe(v)) {
    if (id === reseau.id && siege.actif) ui.annoncer(CHATEAU ? 'Cet engin n’est pas là' : v === GRUE_I ? 'La grue arrive à la phase 2' : 'Le bélier arrive à la phase 4', 1800);
    return;
  }
  places.set(id, v < ENGINS ? v : aPied(id));
  revoirPlaces();
}
function revoirPlaces(): void {
  if (!reseau.estHote) return;
  compterVoitures();
  const la = new Set(enLigne().map((j) => j.id));
  for (const id of [...places.keys()]) if (!la.has(id) && !estRobot(id)) places.delete(id);
  const vider = () => {
    for (let i = 0; i < GENRES.length; i++) if (conducteurs[i] >= 0 && places.get(conducteurs[i]) !== i) conducteurs[i] = -1;
  };
  vider();
  for (const id of la)
    if (!places.has(id)) {
      // Le sixième commence à pied
      const libre = ORDRE.find((i) => parc.existe(i) && (conducteurs[i] < 0 || estRobot(conducteurs[i])) && ![...places].some(([q, v]) => v === i && !estRobot(q)));
      places.set(id, libre ?? aPied(id));
    }
  poserRobots();
  vider();
  for (const [id, v] of places) if (conducteurs[v] < 0) conducteurs[v] = id;
  reseau.tous({ t: 'sieges', c: conducteurs, s: [...places] });
  placesChangees();
}
function placesChangees(): void {
  compterVoitures();
  const v = places.get(reseau.id) ?? -1;
  if (v !== monEngin && v >= 0) {
    // Descendu d'un engin : à côté de lui
    const p = parc.tous[v];
    const de = parc.tous[monEngin];
    if (p instanceof Pieton && de && !parc.etats[monEngin].mort) {
      const cote = { voiture: 2.6, grue: 3.6, bull: 4.2, belier: 3.4, pied: 2.6 }[GENRES[monEngin]];
      p.place(de.position.x - Math.sin(de.heading) * cote, de.position.y + Math.cos(de.heading) * cote, de.heading);
      p.position.z = de.position.z;
      p.begin();
      parc.etats[v].mort = 0;
    } else if (p instanceof Pieton && monEngin < 0) parc.auDepart(v);
    camera.cap = p.heading;
    camera.haut = 0;
  }
  monEngin = v;
  parc.pietons.forEach((p, k) => p.nommer(CHATEAU ? '' : (reseau.joueurs.find((j) => conducteurs[ENGINS + k] === j.id && j.id !== reseau.id)?.name ?? '')));
  ui.engins(monEngin, [...NOMS, ''].map((_, i) => reseau.joueurs.filter((j) => (i < ENGINS ? places.get(j.id) === i : (places.get(j.id) ?? 0) >= ENGINS)).map((j) => j.name).concat(estRobot(conducteurs[i] ?? -1) ? ['conduite par le jeu'] : [])), (i) => parc.existe(i), (i) => rangsDesEngins().indexOf(i) + 1);
  ui.aide(monEngin, jeConduis());
}

// ------------------------------------------------------------------ les coups
const TEINTES: Record<number, THREE.Color> = {
  [Mat.Brick]: new THREE.Color(0.5, 0.42, 0.36),
  [Mat.Glass]: new THREE.Color(0.7, 0.72, 0.72),
  [Mat.Plaster]: new THREE.Color(0.66, 0.6, 0.5),
};
const BETON = new THREE.Color(0.62, 0.6, 0.56);
const teinte = (v: number | undefined) => (v === undefined ? BETON : (TEINTES[city.material[v]] ?? BETON));
const MILIEU = new THREE.Vector3(TROU.x, TROU.y, 0);
const [BLEUTE, BOIS] = [new THREE.Color(0.7, 0.9, 1.6), new THREE.Color(0.42, 0.27, 0.15)];
const ANNEAU = new THREE.Color(1.1, 1, 0.9);
const oeil = new THREE.Vector3(60, -60, 25);
const distance = (p: THREE.Vector3) => oeil.distanceTo(p);
let secousse = 0;
let poussiere = 0;
/** À revoir : quelque chose a bougé sous les gravats. */
let derange = false;

/** Un engin conduit ici casse : tout de suite chez nous, et chez les autres dans l'ordre de l'hôte. */
function frapper(coups: Coup[], i: number): void {
  // (Un choc qui ne touche que la pierre noire, ou des blocs déjà partis, n'abîme rien)
  if (!coups.length) return;
  if (SIMULATEUR && coups[0]?.[6] === 6) chocs[coups[0][0]]++;
  if (fini && !coups.some((c) => c[6] === 1)) return;
  if (CHATEAU && i === monEngin && i < VOITURES && coups[0]?.[6] === 6) {
    const { giga, perce } = parc.voitures[i];
    const avant = parc.temps - (dernierChoc.get(coups[0][0]) ?? -99);
    dernierChoc.set(coups[0][0], parc.temps);
    // (Un tunnel, c'est plusieurs coups : une seule figure)
    const finie = coups[0][4] === 1;
    const perceuse = giga > 0 && gigaDe(AMELIORATIONS.giga).perceBois && traversable(city.fragiles!.get(coups[0][0])!);
    if (!perce && !(giga && avant < 1.5)) figure('tour', perceuse || finie ? 'Tour traversée' : 'Tour percutée', perceuse || finie ? 700 : 400);
  }
  if (reseau.estHote) return ordonner(coups, i, reseau.id);
  appliquer(coups, false);
  enVol++;
  reseau.aHote({ t: 'h', p: partie, c: coups, i });
}
/** Plusieurs voitures ont touché ensemble. */
function montrerCombo(qui: number[]): void {
  sons.combo(qui.length);
  ui.annoncer(`COMBO ! Dégâts x${qui.length}`, 2200);
  if (qui.includes(monEngin)) secousse = Math.max(secousse, 1.1);
  for (const i of qui) effets.flammes.ajouter(parc.tous[i].position.clone(), 2.4, i, false, [1.2, 1.8, 3]);
}
/** Quand chaque voiture a frappé la tour pour la dernière fois (choc groupé). */
const frappes = Array<number>(VOITURES).fill(-9);
/** (Hôte) Le coup reçoit son numéro. */
function ordonner(coups: Coup[], i: number, de: number): void {
  if (i >= 0 && i < VOITURES && coups[0][6] === 0 && coups[0][3] > 1.1) {
    const t = parc.temps;
    if (frappes.some((q, k) => k !== i && t - q < 1.5)) {
      coups = coups.map((c) => [c[0], c[1], c[2], Math.round(c[3] * 135) / 100, c[4], c[5], c[6]]);
      if (t - frappes[i] > 1.5) {
        reseau.tous({ t: 'dire', x: 'Choc groupé ! Dégâts augmentés' });
        ui.annoncer('Choc groupé ! Dégâts augmentés');
      }
    }
    frappes[i] = t;
  }
  if (CHATEAU && i >= 0 && i < VOITURES && coups[0]?.[6] === 6) {
    const f = city.fragiles?.get(coups[0][0]);
    const qui = f ? combos.frapper(f, coups, i, parc.temps, auPlus(AMELIORATIONS.synergie), estGelee(coups[0][0])) : [];
    if (qui.length) {
      for (const k of qui) stats.ajouter(conducteurDe(k), 'combos');
      reseau.tous({ t: 'combo', q: qui });
      montrerCombo(qui);
    }
  }
  coups = abimer(coups);
  if (i >= 0) {
    // (Après abimer(), un bloc cassé est un bloc usé jusqu'au bout)
    const cubes = coups.reduce((n, c) => {
      const f = c[6] === 6 ? city.fragiles?.get(c[0]) : undefined;
      return f && c[2] >= SOLIDE[f.matieres[c[1]]] ? n + (f.sections[c[1]]?.length ?? 0) : n;
    }, 0);
    if (cubes) stats.ajouter(reseau.joueurs.find((j) => j.id === de), 'degats', cubes);
  }
  valider(coups.length ? coups : [[0, 0, -400, 0.1, 0, 0, 0]], de);
}
/** (Hôte) Ce qui s'est vraiment passé : pour tout le monde, dans le même ordre. */
function valider(coups: Coup[], de: number): void {
  coupsVus++;
  reseau.tous({ t: 'h', p: partie, n: coupsVus, de, c: coups });
  appliquer(coups, false);
}
function appliquer(tous: Coup[], echo: boolean): void {
  // (Niveau 0 : c'est une demande à l'hôte, il ne s'est encore rien passé)
  const crans = tous.filter((c) => c[6] === 6 && c[2]);
  if (tous[0]?.[6] === CHOIT) return choir(tous);
  const coups = tous.filter((c) => c[6] !== 6);
  if (crans.length) {
    degatsDe(crans);
    const milieu = (c: Coup) => city.position.subarray(3 * city.fragiles!.get(c[0])!.sections[c[1]][0]).slice(0, 3);
    const r = blasts(city, structure, physics, crans.map((c) => ({ at: Array.from(milieu(c)), radius: 2, push: 5, core: 0.25, wear: [c[0], c[1], c[2]] })));
    derange = true;
    if (r.falling.length > 50) sons.collapse(r.falling.length, distance(new THREE.Vector3(...milieu(crans[0]))));
  }
  if (!coups.length) return;
  const hits: Hit[] = coups.map((c) => ({ at: [c[0], c[1], c[2]], radius: c[3], push: echo ? 0 : c[4], core: c[5], ram: c[6] === 3, fell: c[6] === 5 ? c[4] : undefined, topple: c[6] === 5 ? [...city.fragiles!.get(c[4])!.dir, 0] : undefined }));
  if (coups[0][6] === 5) hits[0].push = 0;
  const r = blasts(city, structure, physics, hits);
  derange = true;
  eclatsDe(r, hits);
  if (echo) return;
  const lieux = hits.map((h) => versMonde(h.at));
  const at = new THREE.Vector3(...lieux[0]);
  const d = distance(at);
  r.hits.forEach((h, k) => {
    const v = hits[k].push * 1.4 + 2;
    eclats.burst(h.gone, lieux[k], 1.5, v);
    eclats.burst(h.loose, lieux[k], 0.5, v * 0.8);
  });
  const casses = [...r.gone, ...r.loose];
  const points = (l: number[]) => {
    const p = new Float32Array(l.length * 3);
    l.forEach((v, k) => p.set(versMonde(city.position.subarray(3 * v, 3 * v + 3)), 3 * k));
    return p;
  };
  if (casses.length) ambiance.fumee.dust(points(casses), 0.35, teinte(casses[0]));
  if (r.falling.length > 50) {
    const un = r.falling.filter((_, k) => k % 5 === 0);
    ambiance.fumee.dust(points(un), 0.5, teinte(un[0]));
    sons.collapse(r.falling.length, d);
    secousse = Math.max(secousse, Math.min(1.2, r.falling.length / 5000 / (1 + d / 60)));
    poussiere = Math.min(1.2, poussiere + r.falling.length / 40000);
  }
  if (coups[0][6] === 7) {
    ambiance.explosion(at.toArray(), 9);
    impacts.hit(at.toArray(), [0, 0, 1], 16, 0.8, new THREE.Color(3, 1.4, 0.3), 1);
    sons.blast(10, d * 0.6);
    secousse = Math.max(secousse, Math.min(1.7, 34 / (d + 12)));
    view.glow = 1.8;
    if (reseau.seul) ralenti = 0.7;
  }
  if (coups[0][6] === 1) {
    ambiance.explosion(at.toArray(), 3.6);
    sons.blast(5, d);
    secousse = Math.max(secousse, Math.min(1.5, 15 / (d + 6)));
    view.glow = 1.2;
  }
}
/** Les vitres qui éclatent. */
function eclatsDe(r: BlastResult, hits: Hit[]): void {
  if (!r.panes.length) return;
  const total = r.panes.reduce((n, p) => n + p.voxels.length, 0);
  let proche = Infinity;
  for (const { pane, voxels, by } of r.panes) {
    const { centre, normal } = city.panes[pane];
    const de = versMonde(by >= 0 ? hits[by].at : centre.map((c, a) => c - normal[a] * 2));
    verre.burst(voxels, de, Math.min(1.2, 2500 / total), by >= 0 ? 9 : 3, 0xd4e4ea);
    proche = Math.min(proche, distance(new THREE.Vector3(...centre)));
  }
  sons.glass(r.panes.length, proche, 1);
}
/** Les conseils, une fois de temps en temps. */
const conseils = new Map<string, number>();
function conseil(t: string): void {
  if (parc.temps - (conseils.get(t) ?? -99) < 25) return;
  conseils.set(t, parc.temps);
  ui.annoncer(t, 2800);
}
function heurt(i: number, at: THREE.Vector3, v: number, passe: boolean, quoi: Matiere = 'gris'): void {
  const d = distance(at);
  if (quoi === 'obsidienne' && v > 4) {
    // Rien ne casse : des étincelles, un bruit de métal, on rebondit
    ambiance.fumee.sparks(at.toArray(), 46, 9 + v * 0.3);
    sons.obsidienne(d, v);
    impacts.hit(at.toArray(), [0, 0, 1], 2.4, 0.3, BLEUTE, 0.9);
    if (i === monEngin) {
      if (v > 9) rater();
      secousse = Math.max(secousse, Math.min(1.2, v / 24));
      const bois = [...(city.fragiles?.values() ?? [])].some((f) => Math.hypot(f.x - at.x, f.y - at.y) < 7);
      conseil(bois ? 'La pierre noire ne casse jamais : tape plus haut, dans le bois' : CHATEAU ? 'Cette muraille ne casse jamais : saute par-dessus, avec la rampe à quatre voitures du mur' : 'L’obsidienne ne casse jamais : tape plus haut, avec une rampe');
    }
    return;
  }
  if (quoi === 'porte') {
    ambiance.fumee.impact(at.toArray(), i === BELIER_I ? 16 : 6, BOIS);
    if (i === BELIER_I) {
      sons.porte(d);
      impacts.hit(at.toArray(), [0, 0, 1], 5, 0.5, ANNEAU, 0.8);
      ambiance.fumee.sparks(at.toArray(), 24, 8);
      secousse = Math.max(secousse, Math.min(1.1, 22 / (d + 14)));
    } else {
      sons.hammer(d);
      if (i === monEngin) conseil('Seule la voiture-bélier peut enfoncer cette porte');
    }
    return;
  }
  if (i === BELIER_I) sons.porte(d);
  if (quoi === 'rouge' && !passe && i === monEngin) conseil('Le métal est très solide : vise les blocs jaunes');
  ambiance.fumee.sparks(at.toArray(), passe ? 14 : 7, 4 + v * 0.2);
  if (v > 6) {
    ambiance.fumee.impact(at.toArray(), Math.min(20, v), BETON);
    sons.wreck(d, Math.min(45, v));
    impacts.hit(at.toArray(), [0, 0, 1], Math.min(5, v * 0.12), 0.45, ANNEAU, 0.6);
  } else sons.hammer(d);
  if (i === monEngin) secousse = Math.max(secousse, Math.min(1.1, v / 38));
}

// ------------------------------------------------------------------ les gravats
let repos = new Float32Array(0);
let poussiereVue = new Float32Array(0);
const degats = new Map<number, number>();
const chutes: Coup[] = [];
let lecture = false;
let derniereLecture = 0;
let surveiller = 0;
let dernierTassement = 0;
/** Les cubes déjà entrés dans le trou (leur « ting » a sonné). */
const entres = new Set<number>();
/** Relit les cubes libres : ceux qui se posent, ceux que le trou avale, ceux qui cassent ce qu'ils percutent. */
async function lire(): Promise<void> {
  if (lecture || (physics.loose === 0 && physics.rubble.size === 0 && !attente.size)) return;
  lecture = true;
  const ph = physics;
  try {
    ph.solver.adapt(await ph.solver.readCounters());
    if (ph !== physics) return;
    const { voxels, data, sections, sectionData } = await ph.readLoose();
    if (ph !== physics) return;
    const hote = reseau.estHote;
    const t = parc.temps;
    const depuis = Math.min(0.5, t - derniereLecture);
    derniereLecture = t;
    parc.peser(data);
    const poses: number[] = [];
    const posent: number[] = [];
    const calmes: number[] = [];
    const tombes: number[] = [];
    const coules: number[] = [];
    let bouffees = 0;
    let nouveaux = 0;
    for (const [k, v] of voxels.entries()) {
      if (city.state[v] !== State.Loose) continue;
      const o = 12 * k;
      const [x, y, z] = [data[o], data[o + 1], data[o + 2]];
      if (z < PARKED_BELOW) continue;
      if (z < 0 && !entres.has(v) && dansLeTrou(x, y, 1)) {
        entres.add(v);
        nouveaux++;
      }
      // (Ce qui tombe à l'eau coule, et ne rapporte rien)
      if (hote && RIVIERE.actif && z < 0.5 && dansLaRiviere(x, y, -0.3)) {
        coules.push(v);
        continue;
      }
      if (z < FOND) {
        tombes.push(v);
        entres.delete(v);
        continue;
      }
      const vite = Math.hypot(data[o + 4], data[o + 5], data[o + 6]);
      if (vite < 1 && repos[v] > 1) calmes.push(x, y, z);
      repos[v] = vite < 0.25 ? repos[v] + depuis : 0;
      if (repos[v] > 1.2 && !dansLeTrou(x, y, ASPIRE - TROU.demi)) {
        posent.push(v);
        poses.push(x, y, z, data[o + 8], data[o + 9], data[o + 10], data[o + 11]);
      }
      // (Hôte) Ce qui percute la tour assez fort la casse
      if (hote && vite > 7 && chutes.length < 24) {
        const h = raycast(city, [x, y, z], [data[o + 4] / vite, data[o + 5] / vite, data[o + 6] / vite], vite * 0.12 + 0.6);
        if (h && h.voxel >= 0) {
          const c = structure.chunk[h.voxel];
          const total = (degats.get(c) ?? 0) + vite * vite;
          degats.set(c, total);
          if (total > 2500) {
            degats.delete(c);
            const p = city.position.subarray(3 * h.voxel, 3 * h.voxel + 3);
            chutes.push([p[0], p[1], p[2], Math.round((0.35 + Math.min(0.6, vite / 40)) * 100) / 100, Math.round(vite * 20) / 100, 0.25, 2]);
          }
        }
      }
      if (vite > 8 && z < 2.5 && z > 0 && bouffees < 30 && t - poussiereVue[v] > 3) {
        poussiereVue[v] = t;
        bouffees++;
        ambiance.fumee.impact([x, y, Math.max(0.2, z - 0.4)], vite, teinte(v));
      }
    }
    for (const [c, n] of degats) (n < 50 ? degats.delete(c) : degats.set(c, n * 0.5));
    if (nouveaux) {
      sons.avaler(nouveaux, distance(MILIEU));
      fosse.avaler(nouveaux);
      if (siege.actif) {
        const p = MILIEU.clone().project(view.camera);
        const la = p.z < 1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1;
        ui.pieces(Math.ceil(nouveaux / 3), la ? p.x / 2 + 0.5 : 0.5, la ? 0.5 - p.y / 2 : 0.9);
      }
    }
    if (coules.length) {
      ph.remove(coules);
      derange = true;
    }
    if (tombes.length) {
      ph.remove(tombes);
      if (hote) {
        avales += tombes.length;
        stats.ajouter(pousseur(), 'trou', tombes.length);
      }
      derange = true;
    }
    if (posent.length) {
      ph.freeze(posent, Float32Array.from(poses));
      derange = true;
    }
    // Trop de cubes libres : les plus lents se posent, les plus loin du trou partent
    const trop = ph.loose - ambiance.plafond;
    if (trop > 0) {
      const l = voxels
        .map((v, k) => ({ v, o: 12 * k, d: Math.hypot(data[12 * k] - TROU.x, data[12 * k + 1] - TROU.y) }))
        .filter(({ v, o }) => city.state[v] === State.Loose && data[o + 2] > 0)
        .sort((a, b) => b.d - a.d);
      const lents = l.filter(({ o, d }) => d > 14 && data[o + 2] < 2.5 && Math.hypot(data[o + 4], data[o + 5], data[o + 6]) < 1.5).slice(0, trop);
      ph.freeze(
        lents.map(({ v }) => v),
        Float32Array.from(lents.flatMap(({ o }) => [data[o], data[o + 1], data[o + 2], data[o + 8], data[o + 9], data[o + 10], data[o + 11]])),
      );
      const loin = l.filter(({ v }) => city.state[v] === State.Loose).slice(0, Math.max(0, ph.loose - ambiance.plafond));
      ph.remove(loin.map(({ v }) => v));
      derange = true;
    }
    pans(sections, sectionData, hote, t);
    if (hote) {
      const l = chutes.splice(0).filter((c) => voxelAt(city, ...versMonde(c)) >= 0);
      if (l.length) ordonner(l, -1, reseau.id);
      trier();
      alleger();
    } else rattraper(t);
    if (derange) surveiller = t + 2.5;
    derange = false;
    if ((t < surveiller && t - dernierTassement > 0.3) || t - dernierTassement > 3) {
      dernierTassement = t;
      ph.settle(calmes);
    }
  } catch (e) {
    // Un nouveau chantier a remplacé celui qu'on lisait
    if (ph === physics) throw e;
  } finally {
    lecture = false;
  }
}
/** Les pans de tour qui tombent d'un bloc : ils éclatent en touchant le sol ou un plancher, ou une fois arrêtés. */
function pans(slots: number[], data: Float32Array, hote: boolean, t: number): void {
  const ecrase: Coup[] = [];
  const maintenant = performance.now() / 1000;
  for (const [k, slot] of slots.entries()) {
    const s = physics.sections.get(slot);
    if (!s) continue;
    const o = 12 * k;
    const vel: [number, number, number] = [data[o + 4], data[o + 5], data[o + 6]];
    const secoue = Math.hypot(vel[0] - s.velocity[0], vel[1] - s.velocity[1], vel[2] - s.velocity[2]);
    const age = maintenant - s.born;
    s.velocity = vel;
    const pose = (s.pose = [data[o], data[o + 1], data[o + 2], data[o + 8], data[o + 9], data[o + 10], data[o + 11]]);
    const arrete = age > 1 && Math.hypot(...vel) < 0.5;
    const bas = physics.underside(slot, pose, 16);
    let touche = false;
    if (age > 0.2 && secoue > 2.5) for (let i = 0; !touche && i < bas.length; i += 3) touche = bas[i + 2] < 1.2 || voxelAt(city, bas[i], bas[i + 1], bas[i + 2] - 0.3) >= 0;
    if (!touche && !arrete && age < 12 && pose[2] > -2) continue;
    if (arrete && !touche && age < 8) {
      let surUnPan = false;
      for (let i = 0; !surUnPan && i < bas.length; i += 3) surUnPan = physics.inSection(bas[i], bas[i + 1], bas[i + 2] - 0.3, slot);
      if (surUnPan) continue;
    }
    const la = physics.shatter(slot, pose, vel, touche ? Math.min(0.12, 0.03 + secoue / 100) : 0.15);
    derange = true;
    const d = distance(new THREE.Vector3(pose[0], pose[1], pose[2]));
    if (la.length) ambiance.fumee.dust(la, 2.5, BETON);
    if (touche && s.voxels.length > 200) {
      sons.collapse(s.voxels.length, d);
      secousse = Math.max(secousse, Math.min(0.8, s.voxels.length / 6000 / (1 + d / 30)));
    }
    if (hote && touche && secoue > 7)
      for (let i = 0; i < la.length; i += 9) {
        const cm = (a: number) => Math.round(a * 100) / 100;
        const [bx, by] = versBatiment([la[i], la[i + 1], la[i + 2]]);
        ecrase.push([cm(bx), cm(by), cm(la[i + 2] - 0.3), cm(0.6 + Math.min(0.9, secoue / 20)), cm(secoue * 0.12), 0.35, 2]);
      }
  }
  void t;
  const l = ecrase.filter((c) => c[2] > 0.1);
  if (l.length) ordonner(l.slice(0, 40), -1, reseau.id);
}
/** Les gravats déjà triés. */
const tries = new Set<number>();
/** Au-delà (m) de toutes les tours, un débris qui se pose disparaît. */
const TROP_LOIN = CHATEAU ? 20 : 26;
/** (Hôte, aux châteaux) Un débris sur deux part en poussière en se posant, et tous ceux tombés trop loin des tours. */
function trier(): void {
  if (!city.fragiles) return;
  const partent: number[] = [];
  const la = [...city.fragiles.values()].filter((f) => f.tour);
  const pieds = [...city.fragiles].filter(([t, f]) => f.tour && abattues.has(t)).map(([, f]) => f);
  for (const v of physics.rubble) {
    if (tries.has(v)) continue;
    tries.add(v);
    const [x, y] = [physics.rest[7 * v], physics.rest[7 * v + 1]];
    // (Sur le pied noir d'une tour tombée, aucun bulldozer ne monte : ces débris-là comptent comme poussés)
    if (CHATEAU && physics.rest[7 * v + 2] > 0.9 && pieds.some((f) => Math.hypot(f.x - x, f.y - y) < f.rayon + 0.8)) {
      partent.push(v);
      if (!arene()) avales++;
      continue;
    }
    if ((Math.imul(v + 11, 2654435761) >>> 0) / 2 ** 32 < (CHATEAU ? 0.4 : 0.5) || !la.some((f) => Math.hypot(f.x - x, f.y - y) < TROP_LOIN)) partent.push(v);
  }
  if (!partent.length) return;
  const poudre = new Float32Array(Math.min(120, partent.length) * 3);
  for (let k = 0; k < poudre.length / 3; k++) poudre.set(physics.rest.subarray(7 * partent[k], 7 * partent[k] + 3), 3 * k);
  if (partent.length > 40) ambiance.fumee.dust(poudre, 0.7, BETON);
  physics.remove(partent);
  derange = true;
}
/** (Hôte) Trop de gravats posés : une partie, prise au hasard, part en poussière. */
function alleger(): void {
  const trop = physics.rubble.size - GRAVATS;
  if (trop <= 0) return;
  const l = [...physics.rubble];
  const part = trop / l.length;
  const partent = l.filter(() => Math.random() < part);
  const poudre = new Float32Array(Math.min(400, partent.length) * 3);
  for (let k = 0; k < poudre.length / 3; k++) poudre.set(physics.rest.subarray(7 * partent[k], 7 * partent[k] + 3), 3 * k);
  if (partent.length > 60) ambiance.fumee.dust(poudre, 0.5, BETON);
  physics.remove(partent);
  derange = true;
}
/** (Invité) Range les gravats comme chez l'hôte, une fois qu'ils ne volent plus ici. */
function rattraper(t: number): void {
  const cubes: number[] = [];
  const poses: number[] = [];
  const partis: number[] = [];
  const moi = jeConduis() && monEngin >= VOITURES ? parc.tous[monEngin] : null;
  for (const [v, { pose, t: quand }] of attente) {
    const etat = city.state[v];
    const vieux = t - quand;
    if (etat === State.Fixed) {
      if (vieux > 4) attente.delete(v);
      continue;
    }
    if (etat === State.Carried && vieux < 8) continue;
    if (etat === State.Loose && repos[v] < 0.3 && vieux < 3) continue;
    // Pas sous ma lame : le tas sauterait sous mes yeux
    if (moi && pose && vieux < 6 && Math.hypot(pose[0] - moi.position.x, pose[1] - moi.position.y) < 9) continue;
    attente.delete(v);
    if (etat === State.Carried) continue;
    if (pose) {
      cubes.push(v);
      poses.push(...pose);
    } else partis.push(v);
  }
  if (cubes.length) physics.layDown(cubes, Float32Array.from(poses));
  if (partis.length) physics.remove(partis);
}
/** (Hôte) Ce qui a changé dans les gravats depuis la dernière fois. */
function envoyerGravats(): void {
  const partis: number[] = [];
  for (let v = 0; v < city.count; v++) {
    if (city.state[v] !== State.Gone || annonces[v]) continue;
    annonces[v] = 1;
    partis.push(v);
  }
  const cubes = [...physics.moved].slice(0, 2000);
  for (const v of cubes) physics.moved.delete(v);
  if (reseau.seul) return;
  const m: Message = { t: 'g', p: partie, a: avales, o: objectif };
  if (cubes.length) m.c = coderPoses(cubes, Float32Array.from(cubes.flatMap((v) => Array.from(physics.rest.subarray(7 * v, 7 * v + 7)))));
  if (partis.length) m.x = coderListe(partis, city.count);
  reseau.tous(m);
}

/** Les gravats posés près du trou ou au-dessus se réveillent : il les aspire. */
function reveillerAuBord(): void {
  const l: number[] = [];
  for (const v of physics.rubble) if (dansLeTrou(physics.rest[7 * v], physics.rest[7 * v + 1], ASPIRE - TROU.demi - 0.6)) l.push(v);
  if (l.length) physics.wakeVoxels(l.slice(0, 1500));
}

// ------------------------------------------------------------------ les messages
/** (Hôte) L'état complet, pour quelqu'un qui arrive ou qui s'est décalé. */
function etatComplet(): Message {
  const cubes = [...physics.rubble];
  return {
    t: 'etat',
    p: partie,
    v: niveau,
    n: coupsVus,
    a: avales,
    o: objectif,
    age: performance.now() - debutPartie,
    sl: salon,
    vo: [...votes.choix],
    fini,
    h: horloge.t,
    d: coderDebout(city),
    c: coderPoses(cubes, Float32Array.from(cubes.flatMap((v) => Array.from(physics.rest.subarray(7 * v, 7 * v + 7))))),
    e: parc.tous.map((_, i) => parc.pose(i)),
    r: parc.rampes.map((r) => [r.position.x, r.position.y, r.position.z, r.heading]),
    s: [...places],
    k: conducteurs,
    g: siege.etat(),
    gb: [siege.banniere, siege.vague],
    ach: siege.actif ? achats : [],
    roi: roi.etat(),
    rq: achats[REMORQUES] ? etatRemorques() : undefined,
    ph: ARBRE.phase,
    ch: parc.chaines,
    tr: etatTest(),
    mg: ARBRE.magasin,
    // (Seulement ce qui est abîmé : le bâtiment, puis section et niveau)
    bois: [...(city.fragiles ?? [])].map(([i, f]) => [i, ...[...f.niveaux].flatMap((n, s) => (n ? [s, n] : []))]).filter((l) => l.length > 1),
  };
}
function prendreEtat(m: Message): void {
  const neuf = m.p !== partie;
  if (neuf) construire(m.v, m.p, m.ach);
  [coupsVus, avales, objectif, enVol] = [m.n, m.a, m.o, 0];
  debutPartie = performance.now() - m.age;
  horloge.t = m.h;
  const tient = lireDebout(m.d);
  const { cubes, poses } = lirePoses(m.c);
  const manquent: number[] = [];
  const enTrop: number[] = [];
  for (let v = 0; v < city.count; v++) {
    const fixe = city.state[v] === State.Fixed;
    if (tient(v) && !fixe) manquent.push(v);
    else if (!tient(v) && fixe) enTrop.push(v);
  }
  physics.restore(manquent);
  physics.remove(enTrop);
  if (manquent.length || enTrop.length) {
    const s = new Structure(city);
    s.keepDesign(structure);
    structure = s;
  }
  const abimes = new Map(((m.bois ?? []) as number[][]).map(([i, ...l]) => [i, l]));
  for (const [i, f] of city.fragiles ?? []) {
    const l = abimes.get(i) ?? [];
    const vrai = new Map(l.flatMap((s, k) => (k % 2 ? [] : [[s, l[k + 1]] as const])));
    f.niveaux.forEach((n, s) => n !== (vrai.get(s) ?? 0) && teindre(i, s, vrai.get(s) ?? 0));
  }
  const la = new Set(cubes);
  physics.remove([...physics.rubble].filter((v) => !la.has(v)));
  physics.layDown(cubes, poses);
  attente.clear();
  conducteurs = m.k;
  places = new Map(m.s);
  passerPhase(m.ph, true);
  if (m.mg) ARBRE.magasin = true;
  for (const [k, [x, y, z, cap]] of (m.r as number[][]).entries()) parc.rampes[k].place(x, y, cap, z);
  for (const e of m.e as Pose[]) if (neuf || !maitre(e.i)) parc.recevoir(e, neuf);
  placesChangees();
  derange = true;
  salon = !!m.sl;
  afficherSalon();
  if (neuf && !salon) presenter();
  prendreVotes(m.vo ?? [], -1);
  siege.prendre(m.g, m.gb[0], m.gb[1]);
  if (siege.actif) remettre(true, parc, m.ach);
  livrerEngins();
  prendreRemorques(m.rq);
  parc.chaines = m.ch ?? [];
  prendreTriche(m.tr, true);
  progres(true);
  roi.prendre(m.roi);
  if (m.fini) finir();
}
let demande = 0;
reseau.recu = (m) => {
  if (m.t === 'need-sync') {
    if (reseau.estHote) {
      objectif = Math.max(objectif, objectifPour(enLigne().length));
      reseau.a(m.id, etatComplet());
      revoirPlaces();
    }
    return;
  }
  if (m.t === 'etat') return void prendreEtat(m);
  if (m.t === 'dire') return ui.annoncer(m.x);
  if (m.t === 'compte') return compter();
  if (m.t === 'niveau') {
    construire(m.v, m.p, m.ac);
    objectif = m.o;
    placesChangees();
    afficherSalon();
    return salon ? undefined : presenter();
  }
  if (m.t === 'sieges') {
    conducteurs = m.c;
    places = new Map(m.s);
    return placesChangees();
  }
  if (m.t === 'act') {
    if (!reseau.estHote) return;
    if (m.a === 'monter' && m.v >= 0 && m.v <= ENGINS) monter(m.from!, m.v);
    if (m.a === 'achat' && m.p === partie) voter(m.k, m.from!);
    if (m.a === 'rappel' && m.p === partie) rappeler(m.k, true);
    if (m.a === 'chainer' && m.p === partie) enchainer(m.i);
    if (m.a === 'attel' && m.p === partie) ordonnerAttelage({ k: m.k, i: m.i, q: m.q, v: m.v });
    if (m.a === 'boum' && m.p === partie) amorcer(m.i);
    if (m.a === 'bulle' && m.p === partie) {
      reseau.tous({ t: 'bulle', p: partie, l: m.l });
      buller(m.l);
    }
    if (m.a === 'gel' && m.p === partie) {
      reseau.tous({ t: 'gel', p: partie, i: m.i, x: m.x, y: m.y });
      geler(m.i, m.x, m.y);
    }
    if (m.a === 'repare' && m.p === partie) siege.reparer(m.k, 4);
    if (m.a === 'etat') reseau.a(m.from!, etatComplet());
    if (m.a === 'h' && m.p === partie) ordonner(m.c, m.i, m.from!);
    return;
  }
  if (m.p !== undefined && m.p !== partie) return;
  if (m.t === 'h') {
    coupsVus = m.n;
    const mien = m.de === reseau.id && !(m.c[0][6] === 2);
    if (mien) enVol = Math.max(0, enVol - 1);
    appliquer(m.c, mien);
  } else if (m.t === 'v') {
    for (const e of m.e as Pose[]) parc.recevoir(e);
    if (m.r && !maitre(GRUE_I)) for (const [k, [x, y, z, cap]] of (m.r as number[][]).entries()) parc.rampes[k].place(x, y, cap, z);
  } else if (m.t === 'choc') {
    if (maitre(m.i)) parc.bousculer(m.i, m.d[0], m.d[1], m.d[2], m.d[3]);
  } else if (m.t === 'g') {
    [avales, objectif] = [m.a, m.o];
    const t = parc.temps;
    if (m.c) {
      const { cubes, poses } = lirePoses(m.c);
      cubes.forEach((v, k) => attente.set(v, { pose: poses.slice(7 * k, 7 * k + 7), t }));
    }
    if (m.x) for (const v of lireListe(m.x)) attente.set(v, { pose: null, t });
  } else if (m.t === 'chaine') changerChaines(m.l, m.k);
  else if (m.t === 'rappel') rappeler(m.k);
  else if (m.t === 'attel') changerAttelage(m.k, m.i, m.q, m.v);
  else if (m.t === 'chk') {
    prendreRemorques(m.rq);
    passerPhase(m.ph);
    prendreTriche(m.tr, false);
    // Le bouclier et les obstacles bougent en même temps chez tous
    horloge.t += Math.abs(m.h - horloge.t) > 0.5 ? m.h - horloge.t : (m.h - horloge.t) * 0.4;
    // Même numéro de coup, tour différente : on demande l'état à l'hôte
    if (enVol === 0 && m.n === coupsVus && empreinte(city) !== m.e && performance.now() - demande > 3000) {
      demande = performance.now();
      decalages++;
      reseau.aHote({ t: 'etat' });
    }
  } else if (m.t === 'achat') achete(m.k, m.x);
  else if (m.t === 'combo') montrerCombo(m.q);
  else if (m.t === 'bulle') buller(m.l);
  else if (m.t === 'gel') geler(m.i, m.x, m.y);
  else if (m.t === 'debout') redresser(m.k);
  else if (m.t === 'go') {
    objectif = m.o;
    partir();
  } else if (m.t === 'votes') prendreVotes(m.v, m.g);
  else if (m.t === 'triche') prendreTriche(m.tr, false);
  else if (m.t === 'essai') {
    if (m.mg) ARBRE.magasin = true;
    prendreCases(m.a);
    prendreTriche(m.tr, true);
  } else if (m.t === 'bravo') pleine();
  else if (m.t === 'phase') passerPhase(m.n);
  else if (m.t === 'boulet') boulets.lancer(m.k, m.at);
  else if (m.t === 'boum') exploser(m.i);
  else if (m.t === 'defaite') perdre();
  else if (m.t === 'roi') roi.prendre(m.r);
  else if (m.t === 'pelle') pelleter(m.at, m.i);
  else if (m.t === 'ping') balise(m.at, m.s, m.x);
  else if (m.t === 'fin') finir(m.st);
  else if (m.t === 'blesse') {
    if (maitre(m.i)) blesse(m.i, m.d, m.par);
  } else if (m.t === 'releve') relevePrete();
  else siege.recevoir(m);
};
/** (Hôte) Le joueur `id` vote pour l'article `k` ; seul, il l'achète. */
function voter(k: number, id: number): void {
  if (salon || fini || prix(k) === null || bloque(k)) return;
  if (!CHATEAU || enLigne().length < 2) return vendre(k, id);
  if (votes.choix.get(id) !== k && prix(k)! > monOr()) return;
  votes.voter(id, k);
  depouiller(true);
}
/** (Hôte) Compte les voix ; la majorité tient depuis assez longtemps : on achète. */
function depouiller(change = false): void {
  if (!reseau.estHote || (!votes.choix.size && !change)) return;
  const possible = (k: number) => prix(k) !== null && !bloque(k) && prix(k)! <= monOr();
  if (votes.compter(enLigne().map((j) => j.id), possible, performance.now() / 1000) || change) {
    reseau.tous({ t: 'votes', p: partie, v: [...votes.choix], g: votes.gagnant });
    prendreVotes([...votes.choix], votes.gagnant);
  }
  if (votes.gagnant < 0 || performance.now() / 1000 < votes.quand) return;
  const k = votes.gagnant;
  votes.vider();
  reseau.tous({ t: 'votes', p: partie, v: [], g: -1 });
  prendreVotes([], -1);
  vendre(k, -1);
}
/** Chez tous : les votes ont changé. Au premier vote, le magasin s'ouvre chez tout le monde. */
function prendreVotes(v: [number, number][], g: number): void {
  const premier = !votes.choix.size && v.length > 0;
  if (!reseau.estHote) {
    votes.choix.clear();
    for (const [id, k] of v) votes.choix.set(id, k);
    votes.gagnant = g;
  }
  if ((premier || (v.length === 1 && !ui.boutique)) && !ui.boutique && ARBRE.magasin && !fini) {
    ui.ouvrirBoutique(monOr(), true);
    ui.annoncer(`${reseau.joueurs.find((j) => j.id === v[0][0])?.name ?? 'Un ami'} propose un achat : votez !`, 2600);
  }
  if (v.length) sons.click();
  dessinerVotes();
}
function dessinerVotes(): void {
  const l = [...votes.choix].flatMap(([id, k]) => {
    const j = reseau.joueurs.find((x) => x.id === id);
    return j ? [{ nom: j.name, slot: j.slot, k }] : [];
  });
  montrerVotes(l, votes.gagnant, CHATEAU && ARBRE.magasin && !reseau.seul ? enLigne().length : 0);
}
/** (Hôte) Le joueur `id` achète l'article `k` (-1 : toute l'équipe). */
function vendre(k: number, id: number): void {
  const p = prix(k);
  if (!siege.actif || fini || p === null || bloque(k) || p > monOr()) return;
  const x = id < 0 ? 'Choisi par l’équipe' : (reseau.joueurs.find((j) => j.id === id)?.name ?? '');
  reseau.tous({ t: 'achat', p: partie, k, x });
  achete(k, x);
}
function achete(k: number, par: string): void {
  if (optTest.points) offert += prix(k) ?? 0;
  acheter(k, parc);
  if (arene()) livrerEngins();
  pupitre?.dessiner();
  sons.caisse();
  labo.allumees.value = AMELIORATIONS.booster ? 1 : 0.04;
  ui.touche('or');
  if (monEngin >= 0) placesChangees();
  if (ui.boutique) ui.ouvrirBoutique(monOr(), true);
  if (CHATEAU) montrerAchat(k, reseau.seul ? '' : par);
  else ui.annoncer(`${ARTICLES[k].signe} ${ARTICLES[k].nom}${reseau.seul ? '' : ` (${par})`} : ${ARTICLES[k].dit}`, 3800);
  ui.aide(monEngin, jeConduis());
  // Celui qui l'achète l'essaie tout de suite
  const q = { lame: LAME, bombe: BOMBE, leurre: LEURRE }[ARTICLES[k].cle as string];
  if (q && jeLeVeux === k && jeConduis() && monEngin < VOITURES) equiper(q);
  if (jeLeVeux === k) jeLeVeux = -1;
}
let jeLeVeux = -1;
/** X, au volant : ce que porte ma voiture. */
function equiper(q: number): void {
  parc.equipe[monEngin] = q;
  sons.atteler(0, q > 0);
  ui.annoncer(NOMS_EQUIPEMENT[q], 2600);
}
function changerEquipement(): void {
  const l = [0, ...(AMELIORATIONS.lame ? [LAME] : []), ...(AMELIORATIONS.leurre ? [LEURRE] : []), ...(AMELIORATIONS.bombe ? [BOMBE] : [])];
  if (l.length < 2) return ui.annoncer('Débloque d’abord un équipement : touche B', 1800);
  equiper(l[(l.indexOf(parc.equipe[monEngin]) + 1) % l.length]);
}
/** Le gros bouton : au passager de la voiture piégée ; en solo, au conducteur. null : il n'y a pas de bombe ici. */
function bouton(): 'moi' | 'passager' | 'personne' | null {
  if (!siege.actif || fini || monEngin < 0 || monEngin >= VOITURES || parc.equipe[monEngin] !== BOMBE || parc.etats[monEngin].mort > 0) return null;
  if (!jeConduis() || enLigne().length < 2) return 'moi';
  return [...places].some(([id, v]) => v === monEngin && id !== reseau.id) ? 'passager' : 'personne';
}
function appuyer(): void {
  if (bouton() !== 'moi') return;
  sons.click();
  if (maitre(monEngin)) exploser(monEngin);
  else reseau.aHote({ t: 'boum', p: partie, i: monEngin });
}
/** (Hôte) Le passager a appuyé : c'est l'ordinateur du conducteur qui fait sauter la voiture, là où elle est vraiment. */
function amorcer(i: number): void {
  if (maitre(i)) exploser(i);
  else if (conducteurs[i] >= 0) reseau.a(conducteurs[i], { t: 'boum', p: partie, i });
}
function exploser(i: number): void {
  if (!maitre(i) || parc.equipe[i] !== BOMBE || parc.etats[i].mort > 0) return;
  const c = parc.voitures[i];
  const cm = (v: number) => Math.round(v * 100) / 100;
  frapper([[cm(c.position.x + c.forward.x * 2), cm(c.position.y + c.forward.y * 2), cm(c.position.z + CHARGE.haut), CHARGE.rayon + 0.8 * AMELIORATIONS.charge, 17, 0.35, 7]], i);
  parc.hors(i, 3);
}
/** La charge : son souffle (m), et à quelle hauteur il part. */
const CHARGE = { rayon: 5.7, haut: 3 } as const;
ui.appuyer = appuyer;
ui.acheter = (k) => {
  const p = prix(k);
  const non = bloque(k);
  if (non === 'phase' || non === 'avant') {
    sons.non();
    return ui.annoncer(CHATEAU ? (non === 'avant' ? (avantDe(k) === BULLDOZER ? 'Prends d’abord le bulldozer : il est gratuit' : `Débloque d’abord : ${ARTICLES[avantDe(k)!].nom.toLowerCase()}`) : 'Le magasin est encore fermé') : non === 'phase' ? `S’ouvre à la phase ${ARTICLES[k].palier} : ${PHASES[ARTICLES[k].palier - 1].toLowerCase()}` : `Débloque d’abord : ${ARTICLES[ARTICLES[k].apres!].nom}`, 2200);
  }
  if (p === null || p > monOr()) {
    sons.non();
    ui.annoncer(p === null ? 'Déjà au maximum' : `Il manque ${p - monOr()} points : ${arene() ? 'écrase des ennemis, abats des tours' : 'pousse des cubes dans le trou'}`, 1800);
    return;
  }
  jeLeVeux = k;
  if (reseau.estHote) voter(k, reseau.id);
  else reseau.aHote({ t: 'achat', p: partie, k });
};
/** Le grand coup de pelle d'un joueur à pied : les blocs devant lui partent. */
function pelleter(at: number[], i: number): void {
  physics.blast(at, 3.2, 10, 2.2, 5);
  const p = parc.tous[i];
  if (p instanceof Pieton) p.coup = Math.max(p.coup, 0.6);
  siege.pelle(at, p.heading);
  derange = true;
  sons.sledge(distance(p.position), 3);
  ambiance.fumee.impact([at[0] + Math.cos(p.heading) * 1.4, at[1] + Math.sin(p.heading) * 1.4, at[2] + 0.4], 6, BETON);
}
function donnerUnCoup(): void {
  const at = parc.coupDePelle(monEngin)?.map((v) => Math.round(v * 100) / 100);
  if (!at) return;
  pelleter(at, monEngin);
  // Près d'une rampe cassée, le coup remet des blocs
  const k = siege.aReparer(at[0], at[1]);
  if (k >= 0) reseau.aHote({ t: 'repare', p: partie, k });
  reseau.tous({ t: 'pelle', p: partie, at, i: monEngin });
}
/** C ou clic molette : montrer l'endroit visé (sous la souris, ou au milieu de l'écran). */
const souris = new THREE.Vector2(0, 0);
let dernierPing = -9;
function montrer(): void {
  if (parc.temps - dernierPing < 0.6) return;
  dernierPing = parc.temps;
  const vise = new THREE.Raycaster();
  vise.setFromCamera(document.pointerLockElement ? new THREE.Vector2(0, 0) : souris, view.camera);
  const { origin: o, direction: d } = vise.ray;
  const h = raycast(city, o.toArray(), d.toArray(), 400);
  const at = o.clone().addScaledVector(d, h ? h.t : 120).toArray().map((v) => Math.round(v * 10) / 10);
  const moi = reseau.joueurs.find((j) => j.id === reseau.id);
  const x = (moi?.name ?? 'Moi').slice(0, 16);
  balise(at, moi?.slot ?? 0, x);
  reseau.tous({ t: 'ping', p: partie, at, s: moi?.slot ?? 0, x });
}
function balise(at: number[], place: number, nom: string): void {
  pings.montrer(at, place, nom);
  sons.ping();
}
/** E : descendre, ou monter dans l'engin le plus proche. */
function descendreOuMonter(): void {
  let v = ENGINS;
  if (monEngin >= ENGINS) {
    const { x, y } = parc.tous[monEngin].position;
    const l = ORDRE.concat(BELIER_I).filter((i) => parc.existe(i)).map((i) => ({ i, d: Math.hypot(parc.tous[i].position.x - x, parc.tous[i].position.y - y) - (i < VOITURES ? 0 : 2) })).filter(({ i }) => !parc.etats[i].mort);
    l.sort((a, b) => a.d - b.d);
    if (!l.length || l[0].d > 5) return ui.annoncer('Approche-toi d’un engin pour y monter', 1800);
    v = l[0].i;
  }
  demanderPlace(v);
}
/** F, au volant : accrocher la remorque la plus proche, ou lâcher celle qu'on tire. L'hôte tranche. */
function atteler(): void {
  const tiree = parc.remorques.findIndex((r) => r.par === monEngin);
  const k = tiree >= 0 ? tiree : parc.remorqueProche(monEngin);
  if (k < 0) {
    sons.non();
    return ui.annoncer('Recule vers une remorque pour l’accrocher', 1800);
  }
  const { x, y } = parc.remorques[k].position;
  const m = { p: partie, k, i: tiree >= 0 ? -1 : monEngin, q: [x, y, parc.remorques[k].heading].map((v) => Math.round(v * 1000) / 1000), v: monEngin };
  if (reseau.estHote) ordonnerAttelage(m);
  else reseau.aHote({ t: 'attel', ...m });
}
/** (Hôte) Une remorque n'a qu'une voiture, et une voiture qu'une remorque. */
function ordonnerAttelage({ k, i, q, v }: { k: number; i: number; q: number[]; v: number }): void {
  const r = parc.remorques[k];
  if (!r || !r.blocs || k >= achats[REMORQUES] || (i >= 0 ? r.par >= 0 || parc.remorques.some((o) => o.par === i) : r.par !== v)) return;
  reseau.tous({ t: 'attel', p: partie, k, i, q, v });
  changerAttelage(k, i, q, v);
}
function changerAttelage(k: number, i: number, q: number[], v: number): void {
  parc.atteler(k, i, q);
  const r = parc.remorques[k];
  r.tremble = 0.5;
  sons.atteler(distance(r.position), i >= 0);
  const at = r.anneau();
  impacts.hit([at.x, at.y, 0.5], [0, 0, 1], 1.5, 0.4, new THREE.Color(2, 1.3, 0.4), 0.5);
  if (v === monEngin) ui.annoncer(i >= 0 ? 'Remorque accrochée ! Un ami peut sauter dessus par derrière. F pour la lâcher' : 'Remorque posée : prends de l’élan et saute !', 2800);
}
/** P : la petite rampe laissée au loin revient à sa place au camp. L'hôte tranche. */
function demanderRappel(): void {
  const k = parc.remorques.findIndex((_, n) => n < achats[REMORQUES] && parc.rappelable(n));
  if (k < 0) {
    sons.non();
    return ui.annoncer(parc.remorques[0]?.blocs ? 'La petite rampe est déjà au camp, ou sa place est prise' : 'La petite rampe est détruite : elle revient toute seule', 2200);
  }
  if (reseau.estHote) rappeler(k, true);
  else reseau.aHote({ t: 'rappel', p: partie, k });
}
function rappeler(k: number, ordre = false): void {
  if (ordre) {
    if (!parc.rappelable(k)) return;
    reseau.tous({ t: 'rappel', k });
  }
  const r = parc.remorques[k];
  const nuage = (n: number) => {
    for (let j = 0; j < n; j++) ambiance.fumee.tyreSmoke([r.position.x + (Math.random() - 0.5) * 5, r.position.y + (Math.random() - 0.5) * 3, 0.4 + Math.random()], 1);
  };
  nuage(14);
  sons.envole(distance(r.position));
  parc.rappeler(k);
  nuage(14);
  r.tremble = 0.6;
  sons.atteler(distance(r.position), true);
  ui.annoncer('La petite rampe est revenue au camp', 2200);
}
const etatRemorques = () => parc.remorques.map((r) => [r.par, ...[r.position.x, r.position.y, r.heading, r.retour].map((v) => Math.round(v * 1000) / 1000)]);
/** Ce que l'hôte dit des remorques : on corrige ce qui diffère. */
function prendreRemorques(l: number[][] | undefined): void {
  l?.forEach(([par, x, y, cap, retour], k) => {
    const r = parc.remorques[k];
    if (retour >= 0 && !r.blocs) r.retour = retour;
    if (r.par !== par) parc.atteler(k, par, [x, y, cap]);
    else if (par < 0 && Math.hypot(r.position.x - x, r.position.y - y) > 0.05) r.place(x, y, cap);
  });
}
function demanderPlace(v: number): void {
  if (reseau.estHote) monter(reseau.id, v);
  else reseau.aHote({ t: 'monter', v });
}
let decalages = 0;
let etaitHote = true;
reseau.change = () => {
  enVol = 0;
  if (reseau.estHote) {
    if (!etaitHote && !reseau.seul) {
      // L'hôte est parti : je reprends, avec ce que je vois
      for (const v of physics.rubble) physics.moved.add(v);
      ui.annoncer('Tu es maintenant l’hôte de la partie');
    }
    revoirPlaces();
  }
  etaitHote = reseau.estHote;
  ui.partie(reseau.code, reseau.joueurs, niveau, reseau.estHote, triche);
  placesChangees();
  if (enJeu) afficherSalon();
};
reseau.etat = (e) => ui.annoncer(e === 'coupé' ? 'Connexion coupée, on se reconnecte…' : e === 'revenu' ? 'Reconnecté !' : 'Connexion perdue : recharge la page', e === 'perdu' ? 60000 : 3000);

let [quandPoses, quandGravats, quandChk, quandTrou, quandRoi] = [0, 0, 0, 0, 0];
function envoyer(t: number): void {
  if (t - quandTrou > 0.25) {
    quandTrou = t;
    reveillerAuBord();
  }
  if (t - quandPoses > 1 / 15) {
    quandPoses = t;
    if (!reseau.seul && enLigne().length > 1) {
      const e = parc.tous.map((_, i) => i).filter((i) => maitre(i) && (i < ENGINS || conducteurs[i] >= 0));
      const m: Message = { t: 'v', p: partie, e: e.map((i) => parc.pose(i)) };
      if (maitre(GRUE_I)) m.r = parc.rampes.map((r) => [r.position.x, r.position.y, r.position.z, r.heading].map((v) => Math.round(v * 1000) / 1000));
      if (e.length) reseau.tous(m);
    }
  }
  if (!reseau.estHote) return;
  if (roi.actif && !reseau.seul && t - quandRoi > 0.08) {
    quandRoi = t;
    reseau.tous({ t: 'roi', p: partie, r: roi.etat() });
  }
  if (t - quandGravats > 0.4) {
    quandGravats = t;
    envoyerGravats();
    // Plus assez de gravats sur le chantier pour finir ? L'objectif baisse
    if (debout() < seuil && !physics.sections.size) objectif = Math.min(objectif, Math.max(500, Math.floor((avales + physics.rubble.size + physics.loose) * 0.8)));
    if (!fini && !siege.actif && avales >= objectif && debout() < seuil) {
      const st = stats.bilan(enLigne());
      reseau.tous({ t: 'fin', p: partie, st });
      finir(st);
    }
  }
  if (t - quandChk > 2) {
    quandChk = t;
    if (!reseau.seul) reseau.tous({ t: 'chk', p: partie, n: coupsVus, h: horloge.t, e: empreinte(city), rq: achats[REMORQUES] ? etatRemorques() : undefined, ph: ARBRE.phase, tr: etatTest() });
  }
}
/** (Hôte) Le joueur qui conduit l'engin `i`. */
const conducteurDe = (i: number) => reseau.joueurs.find((j) => i >= 0 && conducteurs[i] === j.id);
/** (Hôte) Qui pousse ces cubes dans le trou : l'engin conduit le plus proche, à moins de 16 m. */
function pousseur(): ReturnType<typeof conducteurDe> {
  const l = parc.tous.map((m, i) => ({ i, d: conducteurs[i] < 0 || parc.etats[i].mort ? 99 : Math.hypot(m.position.x - TROU.x, m.position.y - TROU.y) - (GENRES[i] === 'bull' ? 8 : 0) })).sort((a, b) => a.d - b.d);
  return l[0].d < 16 ? conducteurDe(l[0].i) : undefined;
}
/** (Hôte) Une voiture vient d'être détruite. */
const mortes = new Set<number>();
function compterPertes(): void {
  for (let i = 0; i < ENGINS; i++) {
    if (!parc.etats[i].mort || parc.etats[i].mort > 1e8) mortes.delete(i);
    else if (!mortes.has(i)) {
      mortes.add(i);
      const j = conducteurDe(i);
      if (j && siege.actif) stats.ajouter(j, 'pertes');
    }
  }
}
function finir(st?: ReturnType<Stats['bilan']>): void {
  if (fini) return;
  fini = true;
  document.exitPointerLock?.();
  const s = Math.round((performance.now() - debutPartie) / 1000);
  const record = ui.reussi(niveau, s);
  if (CHATEAU && reseau.estHote && !triche && !debloque && !aPart(NIVEAUX[niveau].plan)) garderAcquis();
  ui.ouvrirBoutique(0, false);
  const dernierNiveau = CHATEAU && (niveau === NIVEAUX.length - 1 || aPart(NIVEAUX[niveau + 1].plan));
  film.vider();
  ui.cine(false);
  ui.fin(`${NIVEAUX[niveau].nom} : ${CHATEAU ? 'réussi' : siege.actif ? 'conquis' : 'démoli'} en ${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}${CHATEAU && !TROU.ouvert ? '' : `<br>${avales.toLocaleString('fr')} cubes jetés dans le trou`}${record ? '<br>Ton meilleur temps !' : ''}${dernierNiveau && !NIVEAUX[niveau].plan?.essai ? '<br>La suite est en cours de construction.' : ''}${tableau(st)}`, reseau.estHote, () => allerAuNiveau(dernierNiveau ? 0 : (niveau + 1) % NIVEAUX.length), false, dernierNiveau);
}
let compteEnCours = false;
function compter(): void {
  if (compteEnCours) return;
  compteEnCours = true;
  ['3', '2', '1', 'FONCEZ !'].forEach((x, k) =>
    setTimeout(() => {
      ui.gros(x);
      sons.click();
      if (k === 3) compteEnCours = false;
    }, k * 1000),
  );
}

// ------------------------------------------------------------------ le clavier et la souris
let enJeu = false;
let silence = false;
try {
  silence = localStorage.getItem('demolition-musique') === 'non';
} catch {
  // pas de stockage
}
const touches = new Set<string>();
/** Combien de fois on a demandé à sauter (W), au volant d'une voiture du château. */
let sauts = 0;
let specials = 0;
let specialTenu = false;
/** Le pouvoir de la barre (A, ou clic gauche) : il faut qu'elle soit pleine ; pendant la visée, la même touche fait partir. */
const demanderSpecial = () => {
  const c = parc.tous[monEngin];
  if (!CHATEAU || !enJeu || !(c instanceof Voiture) || !jeConduis() || salon || film.quoi) return;
  specialTenu = true;
  if (combo.pleine && !pouvoir() && !c.auSol && !gigaDe(AMELIORATIONS.giga).enLair) {
    ui.annoncer('Le giga boost part du sol : en l’air, il faut l’amélioration (touche B)', 2400);
    return sons.non();
  }
  if (combo.pleine || c.vise) specials++;
  else sons.non();
};
const demanderSaut = () => {
  if (CHATEAU && enJeu && monEngin >= 0 && monEngin < VOITURES && jeConduis()) sauts++;
};
addEventListener('keydown', (e) => {
  if (!enJeu || (e.target as HTMLElement).tagName === 'INPUT') return;
  if (/^(Space|Arrow|Tab)/.test(e.code)) e.preventDefault();
  if (e.repeat) return;
  touches.add(e.code);
  if (/^(Key[ZQSDWAR]|Arrow)/.test(e.code)) tirFini();
  if (e.code === 'Numpad9') {
    return CHATEAU && !SIMULATEUR ? ouvrirTest() : basculerTriche();
  }
  if (e.code === 'Digit9' && CHATEAU && !SIMULATEUR) return ouvrirTest();
  const chiffre = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
  if (e.code === 'KeyV' && monEngin >= 0) {
    // Le bulldozer a aussi ses vues de côté
    const vues = GENRES[monEngin] === 'bull' ? (['derriere', 'gauche', 'droite', 'dedans'] as const) : (['derriere', 'dedans'] as const);
    camera.vue = vues[(vues.indexOf(camera.vue as 'dedans') + 1) % vues.length];
    ui.annoncer({ derriere: 'Vue de derrière', gauche: 'Vue du côté gauche', droite: 'Vue du côté droit', dedans: 'Vue à la première personne' }[camera.vue], 1000);
  }
  if (e.code === 'KeyC') montrer();
  if (e.code === 'KeyK' && enJeu && !e.repeat) ouvrirVolume();
  if (e.code === 'KeyL' && !silence) musique?.suivante();
  // (Sur un clavier français, la touche M n'est pas à la place du M américain)
  if (e.key.toLowerCase() === 'm' || e.code === 'KeyM') {
    taire(!silence);
    ui.annoncer(silence ? 'Musique coupée' : 'Musique', 1000);
  }
  if (chiffre && ui.boutique) {
    const k = ouvertes()[+chiffre[1] - 1];
    return void (k !== undefined && ui.acheter(k));
  }
  if ((e.code === 'Space' || e.code === 'Enter') && bouton() === 'moi' && (e.code === 'Enter' || !jeConduis())) return appuyer();
  // (Changer d'engin d'une touche, c'est pour les essais, avec le mode triche ; sinon on descend et on court)
  if (chiffre && CHATEAU && !triche && !SIMULATEUR) return ui.annoncer('Pour changer d’engin : descends avec E, cours jusqu’à l’autre, et remonte avec E', 2800);
  if (chiffre && rangsDesEngins()[+chiffre[1] - 1] !== undefined) demanderPlace(rangsDesEngins()[+chiffre[1] - 1]);
  if (e.code === 'KeyB' && siege.actif && !fini && !salon) {
    // (Au château, on y choisit aussi son pouvoir : il s'ouvre même avant le magasin)
    if (ARBRE.magasin || CHATEAU) {
      pupitre?.montrer(false);
      ui.ouvrirBoutique(monOr());
      dessinerVotes();
    }
    else ui.annoncer(NIVEAUX[niveau].plan?.trou ? 'Le magasin est encore fermé : casse d’abord la première tour' : 'Pas de magasin dans ce niveau : la rampe suffit !', 2600);
  }
  if (e.code === 'KeyE') descendreOuMonter();
  if (e.code === 'KeyT') {
    ui.annoncer(ambiance.suivant(), 1200);
    eclairerDehors();
  }
  if (e.code === 'KeyO') {
    ambiance.choisir((ambiance.rang + 1) % QUALITES.length);
    ui.annoncer(`Image : ${QUALITES[ambiance.rang].nom} (${QUALITES[ambiance.rang].dit})`, 2600);
  }
  if (e.code === 'KeyN') {
    if (reseau.estHote) ui.choisir(niveau, allerAuNiveau);
    else ui.annoncer('C’est l’hôte qui change de niveau', 1600);
  }
  if (e.code === 'KeyG') {
    reseau.tous({ t: 'compte' });
    compter();
  }
  if (!jeConduis()) return;
  if (e.code === 'KeyZ') demanderSaut();
  if (e.code === 'KeyQ') demanderSpecial();
  if (e.code === 'KeyR' && monEngin !== GRUE_I) parc.auDepart(monEngin);
  if (e.code === 'KeyX' && siege.actif && monEngin >= 0 && monEngin < VOITURES && !salon) MECA.chaine ? jeConduis() && demanderChaine() : changerEquipement();
  if (e.code === 'KeyP' && CHATEAU && achats[REMORQUES] && !fini && !salon) demanderRappel();
  if (e.code === 'KeyF' && monEngin >= ENGINS) donnerUnCoup();
  if (e.code === 'KeyF' && monEngin < VOITURES && achats[REMORQUES]) atteler();
  if (/^Shift/.test(e.code) && !CHATEAU && monEngin < VOITURES && !parc.voitures[monEngin].roquette) ui.annoncer(!siege.actif ? 'Pas de roquette : ramasses-en une sur la piste' : AMELIORATIONS.booster ? 'Le booster se recharge' : 'Le booster se débloque à la phase 2 : touche B', 1600);
  if (e.code === 'Space' && GENRES[monEngin] === 'grue') {
    const r = parc.crocheter();
    ui.annoncer({ prise: 'Rampe accrochée : amène-la devant la tour', posée: 'Rampe installée !', rien: 'Approche le crochet d’une rampe', non: 'Impossible de poser la rampe ici' }[r], 2000);
    sons.sledge(8, 2);
  }
});
addEventListener('keyup', (e) => {
  touches.delete(e.code);
  if (e.code === 'KeyQ') specialTenu = false;
});
addEventListener('blur', () => {
  touches.clear();
  specialTenu = false;
});
view.renderer.domElement.addEventListener('click', () => {
  if (enJeu && !fini && document.pointerLockElement && monEngin >= ENGINS && jeConduis()) donnerUnCoup();
  if (enJeu && !fini && !document.pointerLockElement && monEngin >= ENGINS) void (view.renderer.domElement.requestPointerLock() as Promise<void> | undefined)?.catch(() => {});
});
view.renderer.domElement.addEventListener('contextmenu', (e) => enJeu && e.preventDefault());
view.renderer.domElement.addEventListener('mousedown', (e) => e.button === 0 && demanderSpecial());
addEventListener('mouseup', (e) => e.button === 0 && (specialTenu = false));
addEventListener('mousedown', (e) => {
  if (!enJeu || e.button !== 1) return;
  e.preventDefault();
  montrer();
});
addEventListener('mousemove', (e) => {
  souris.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
  // À pied, la souris tourne la tête ; dans un engin, la caméra reste derrière (ou à la place du conducteur)
  if (!enJeu || monEngin < ENGINS || (!document.pointerLockElement && !e.buttons)) return;
  if (Math.abs(e.movementX) > 400) return;
  camera.cap -= e.movementX * 0.0022;
  camera.haut = Math.max(-1.1, Math.min(1, camera.haut + e.movementY * 0.0022));
});
/** Pour les essais : des commandes imposées à un engin. */
const force = new Map<number, Commandes>();
/** Le terrain d'essai du plan : ses mécaniques, ses panneaux, et les engins que le jeu conduit. */
function installerEssai(plan?: Plan): void {
  reglerMecaniques(plan?.essai?.mecaniques);
  parc.chaines = [];
  rangs.clear();
  affiches.removeFromParent();
  affiches = plan?.arene ? panneaux(plan.arene.panneaux, 9, 4.2) : panneaux(plan?.essai?.panneaux ?? []);
  view.scene.add(affiches);
  for (const id of [...places.keys()]) if (estRobot(id)) places.delete(id);
  conducteurs = conducteurs.map((c) => (estRobot(c) ? -1 : c));
  if (!reseau.estHote) return;
  poserRobots();
  for (const [id, v] of places) if (conducteurs[v] < 0) conducteurs[v] = id;
  compterVoitures(false);
}
/** (Hôte) Un engin conduit par le jeu laisse sa place dès qu'un joueur la prend, et la reprend quand il s'en va. */
function poserRobots(): void {
  for (const q of NIVEAUX[niveau].plan?.essai?.robots ?? []) {
    if ([...places].some(([id, v]) => v === q.i && !estRobot(id))) places.delete(ROBOT + q.i);
    else places.set(ROBOT + q.i, q.i);
  }
}
/** Où en est chaque robot de son circuit. */
const rangs = new Map<object, number>();
/** (Hôte) Ce que fait un engin conduit par le jeu, selon son rôle ; sans rôle, il roule à côté de la première voiture d'un joueur. */
function robot(i: number): Commandes {
  const q = NIVEAUX[niveau].plan?.essai?.robots.find((o) => o.i === i);
  const m = parc.tous[i];
  const joueurs = parc.tous.filter((_, k) => k !== i && conducteurs[k] >= 0 && !estRobot(conducteurs[k]) && !parc.etats[k].mort);
  const pres = joueurs.sort((a, b) => a.position.distanceTo(m.position) - b.position.distanceTo(m.position))[0];
  if (q?.role === 'mener') return circuit(m, q.ou, rangs, pres && pres.position.distanceTo(m.position) < 30 ? 24 : 17);
  if (q?.role === 'lame') {
    // Il avance, lame levée, tant qu'un joueur le suit de près ; sinon il rentre
    const suivi = pres && pres.position.distanceTo(m.position) < 26 && pres.position.x > m.position.x - 4;
    const [chez, front] = q.ou;
    const loin = Math.hypot(chez[0] - m.position.x, chez[1] - m.position.y);
    if (!suivi && loin < 5) return { ...garer(m, chez, 0), b: 1, tourne: Math.max(-1, Math.min(1, Math.atan2(Math.sin(Math.PI - m.heading), Math.cos(Math.PI - m.heading)) * 2)) };
    // (À reculons, pour garder la lame face aux archers)
    if (!suivi) return { ...REPOS, gaz: m.position.x < chez[0] ? -1 : 0, tourne: 0, b: 1 };
    return m.position.x > front[0] ? { ...garer(m, front, 7), b: 1 } : { ...REPOS, frein: true, b: 1 };
  }
  const chef = parc.voitures.find((c, k) => k !== i && conducteurs[k] >= 0 && !estRobot(conducteurs[k]) && !parc.etats[k].mort && c);
  const c = parc.voitures[i];
  if (!chef || !c) return { ...REPOS, frein: true };
  const lie = parc.chaines.some((l) => l.includes(i));
  if (q && !lie) return garer(c, q.ou[0], 16);
  if (!lie) return aCote(c, chef, 1, 4);
  // Enchaîné : il passe de l'autre côté de la tour la plus proche devant
  const [cs, sn] = [Math.cos(chef.heading), Math.sin(chef.heading)];
  let [cote, ecart, mieux] = [cotes.get(i) ?? 1, 9, 60];
  for (const b of TOURS_BOIS) {
    if (abattues.has(b.i)) continue;
    const [dx, dy] = [b.x - chef.position.x, b.y - chef.position.y];
    const [u, v] = [dx * cs + dy * sn, -dx * sn + dy * cs];
    if (u < -8 || u > mieux || Math.abs(v) > 13) continue;
    mieux = u;
    cote = Math.sign(v) || 1;
    ecart = Math.max(9, Math.min(14, Math.abs(v) + 6));
  }
  cotes.set(i, cote);
  return aCote(c, chef, cote, ecart);
}
const cotes = new Map<number, number>();
/** X, au volant : s'enchaîner à la voiture la plus proche, ou se décrocher. L'hôte tranche. */
function demanderChaine(): void {
  if (reseau.estHote) enchainer(monEngin);
  else reseau.aHote({ t: 'chainer', p: partie, i: monEngin });
}
function enchainer(i: number): void {
  if (parc.chaines.some((l) => l.includes(i))) return changerChaines(parc.chaines.filter((l) => !l.includes(i)));
  const c = parc.voitures[i];
  const l = parc.voitures.map((o, k) => ({ k, d: k === i || conducteurs[k] < 0 || parc.etats[k].mort || parc.chaines.some((q) => q.includes(k)) || k === 2 && estRobot(conducteurs[k]) ? 99 : o.position.distanceTo(c.position) })).sort((a, b) => a.d - b.d);
  if (!(l[0]?.d < CHAINE.prise)) {
    if (i === monEngin) ui.annoncer('Approche-toi d’une autre voiture pour accrocher la chaîne', 2000);
    return;
  }
  changerChaines([...parc.chaines, [i, l[0].k]]);
}
function changerChaines(l: [number, number][], casse = false): void {
  if (reseau.estHote) reseau.tous({ t: 'chaine', p: partie, l, k: casse });
  const mien = (q: [number, number][]) => q.some((x) => x.includes(monEngin));
  const [avant, apres] = [mien(parc.chaines), mien(l)];
  parc.chaines = l;
  sons.chaine(0, casse);
  if (avant !== apres) ui.annoncer(apres ? 'Enchaînés ! Passez chacun d’un côté de la tour. X pour décrocher' : casse ? 'La chaîne a cassé !' : 'Chaîne décrochée', 2800);
}
/** (Hôte) La chaîne casse si elle s'étire trop, et scie les tours qu'elle traverse. */
let prochaineDent = 0;
function tendreChaines(): void {
  if (!parc.chaines.length) return;
  const reste = parc.chaines.filter(([a, b]) => !parc.etats[a].mort && !parc.etats[b].mort && parc.voitures[a].position.distanceTo(parc.voitures[b].position) < CHAINE.casse);
  if (reste.length !== parc.chaines.length) changerChaines(reste, true);
  if (parc.temps < prochaineDent) return;
  prochaineDent = parc.temps + CHAINE.rythme;
  for (const [a, b] of parc.chaines) {
    const [p, q] = [parc.voitures[a], parc.voitures[b]];
    if (Math.max(p.velocity.length(), q.velocity.length()) < CHAINE.allure) continue;
    for (const [t, f] of city.fragiles ?? []) {
      if (!f.tour || gardee(t) || abattues.has(t) || Math.hypot(f.x - p.position.x, f.y - p.position.y) > 34) continue;
      const l = scier(f, p.position, q.position);
      if (l.length) frapper(l.map((s): Coup => [t, s, 0, NET, 0, 0, 6]), a);
    }
  }
}
/** Chez tous : la chaîne, ses étincelles, le vent de l'aspiration, les boucliers. */
let [bruitScie, plein] = [0, false];
function effetsADeux(dt: number, t: number): void {
  chaines.image(parc.chaines.map(([a, b]) => {
    const [p, q] = [parc.voitures[a].point(-2.1, 0, -0.1), parc.voitures[b].point(-2.1, 0, -0.1)];
    let scie: { x: number; y: number } | null = null;
    for (const [k, f] of city.fragiles ?? []) if (f.tour && !abattues.has(k) && !gardee(k) && Math.hypot(f.x - p.x, f.y - p.y) < 34 && scier(f, p, q).length) scie = f;
    if (scie && t > bruitScie && Math.max(parc.voitures[a].velocity.length(), parc.voitures[b].velocity.length()) > CHAINE.allure) {
      bruitScie = t + 0.07;
      sons.scie(distance(new THREE.Vector3(scie.x, scie.y, 2.7)));
      impacts.hit([scie.x + (Math.random() - 0.5) * 5, scie.y + (Math.random() - 0.5) * 5, 2.8], [0, 0, 1], 1.4, 0.4, new THREE.Color(2.4, 1.4, 0.4), 0.5);
      if (a === monEngin || b === monEngin) secousse = Math.max(secousse, 0.4);
    }
    return { a: p, b: q, scie };
  }), t);
  const c = parc.voitures[monEngin];
  vent.image(dt, MECA.aspiration && c && jeConduis() ? c.object : null, c?.aspire ?? 0);
  if (MECA.aspiration && c) {
    const la = c.roquette >= ASPIRATION.duree * 0.98;
    if (la && !plein) {
      sons.charge(3);
      ui.annoncer('Nitro pleine ! Maj pour doubler', 2000);
    }
    plein = la;
  }
  [BULL_I, GROS_BULL_I].forEach((b, k) => boucliers[k].image(dt, MECA.lame && parc.existe(b) && !parc.etats[b].mort ? (parc.tous[b] as unknown as { object: THREE.Object3D; leve: number }) : null));
}
/** (Hôte) Le jeu prend le volant de la voiture `i`. */
function engager(i: number): void {
  places.set(ROBOT + i, i);
  conducteurs[i] = ROBOT + i;
  revoirPlaces();
  parc.auDepart(i);
}
function commandes(i: number): Commandes {
  const f = force.get(i);
  if (f) return f;
  if (estRobot(conducteurs[i])) return film.quoi || salon ? { ...REPOS, frein: true } : robot(i);
  // (Pendant une scène ou dans la salle d'attente, on freine)
  if ((film.quoi || salon) && i < VOITURES) return { ...REPOS, frein: true };
  if (film.quoi || salon || i !== monEngin || !jeConduis() || !enJeu) {
    const v = parc.tous[i].speed;
    return i < VOITURES && Math.abs(v) > 0.4 ? { ...REPOS, frein: true } : REPOS;
  }
  const k = (...c: string[]) => (c.some((x) => touches.has(x)) ? 1 : 0);
  const grue = GENRES[i] === 'grue';
  if (grue && parc.grue.tient >= 0) parc.rampes[parc.grue.tient].heading += (k('KeyQ') - k('KeyR')) * 0.02;
  const lame = GENRES[i] === 'bull';
  return {
    gaz: grue || lame ? k('KeyW') - k('KeyS') : k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'),
    tourne: grue || i >= ENGINS ? k('KeyA') - k('KeyD') : k('KeyA', 'ArrowLeft') - k('KeyD', 'ArrowRight'),
    frein: k('Space') === 1,
    boost: k('ShiftLeft', 'ShiftRight') === 1,
    saut: sauts,
    special: specials,
    tenue: specialTenu,
    pouvoir: pouvoir(),
    a: grue ? k('ArrowLeft') - k('ArrowRight') : 0,
    b: grue || lame ? k('ArrowUp') - k('ArrowDown') : 0,
    cap: camera.cap,
  };
}

// ------------------------------------------------------------------ la caméra
const camera = {
  cap: Math.PI,
  haut: 0,
  fixe: false,
  vue: 'derriere' as 'derriere' | 'gauche' | 'droite' | 'dedans',
  /** À la place du conducteur, ou derrière l'engin : au choix (V). */
  get dedans(): boolean {
    return this.vue === 'dedans';
  },
};
const regard = new THREE.Vector3();
const RECUL = { voiture: [6.8, 0.2, 1.3], grue: [21, 0.5, 5], bull: CHATEAU ? [11.5, 0.4, 1.9] : [16, 0.42, 2.4], belier: [14, 0.36, 3], pied: [6.8, 0.5, 1.6] } as const;
/** L'élan d'une plaque de boost, pour l'image (1, puis il s'éteint). */
let elan = 0;
/** Les yeux du conducteur, dans l'engin (devant, à gauche, en haut : m). */
const YEUX = { grue: [1.5, 1.35, 3.3], bull: CHATEAU ? [0.25, 0, 2.85] : [0.35, 0, 3.75], belier: [-0.05, 0.63, 2.42] } as const;
function premierePersonne(m: (typeof parc.tous)[number], genre: (typeof GENRES)[number]): void {
  if (m instanceof Voiture) {
    // Avec la caisse : elle penche et tangue comme la voiture
    oeil.copy(m.point(-0.02, 0.42, 0.88));
    regard.copy(m.point(20, 0.42, -0.4));
    view.camera.up.copy(m.point(0, 0, 1)).sub(m.object.position);
    return;
  }
  const p = m.object.position;
  if (genre === 'pied') {
    const h = -camera.haut;
    oeil.set(p.x, p.y, p.z + 1.66);
    regard.set(p.x + Math.cos(camera.cap) * Math.cos(h) * 10, p.y + Math.sin(camera.cap) * Math.cos(h) * 10, p.z + 1.66 + Math.sin(h) * 10);
    return;
  }
  const cap = m.heading + (genre === 'grue' ? parc.grue.fleche : 0);
  const [u, v, z] = YEUX[genre === 'grue' || genre === 'belier' ? genre : 'bull'];
  const [c, s] = [Math.cos(cap), Math.sin(cap)];
  oeil.set(p.x + u * c - v * s, p.y + u * s + v * c, p.z + z);
  regard.set(oeil.x + c * 14, oeil.y + s * 14, oeil.z - (genre === 'bull' ? 4 : 0.5));
}
function placerCamera(dt: number, maintenant: number): void {
  const cam = view.camera;
  cam.up.set(0, 0, 1);
  parc.voitures.forEach((c, i) => (c.interieur = camera.dedans && i === monEngin));
  parc.pietons.forEach((q, i) => (q.interieur = camera.dedans && ENGINS + i === monEngin));
  let fov = 72;
  if (camera.fixe) return;
  if (!enJeu || monEngin < 0) {
    const a = maintenant / 14000;
    const r = CHATEAU ? 74 : siege.actif ? 150 : 78;
    oeil.set(Math.cos(a) * r + (CHATEAU ? 22 : 0), Math.sin(a) * r, CHATEAU ? 25 : siege.actif ? 40 : 26);
    regard.set(CHATEAU ? 18 : 0, CHATEAU ? 8 : 0, CHATEAU ? 6 : 22);
  } else if (tirVu()) fov = 60;
  else if (film.vue(oeil, regard)) fov = 62;
  else {
    const m = parc.tous[monEngin];
    const genre = GENRES[monEngin];
    const p = (parc.etats[monEngin].mort > 0 ? m.position : m.object.position).clone();
    const [recul, plongee, vise] = RECUL[genre];
    // (En dérapage, la caméra suit la route plus que le nez : on voit la voiture de travers)
    const patine = CHATEAU && m instanceof Voiture && (m.patin === 1 || m.patin === 2) && m.velocity.length() > 4;
    const travers = patine ? Math.atan2(m.velocity.y, m.velocity.x) - m.heading : 0;
    const cap = m.heading + 0.6 * Math.atan2(Math.sin(travers), Math.cos(travers)) + (genre === 'grue' ? parc.grue.fleche * 0.8 : 0);
    if (genre === 'pied') camera.cap += ((touches.has('ArrowLeft') ? 1 : 0) - (touches.has('ArrowRight') ? 1 : 0)) * dt * 2.4;
    else camera.cap += Math.atan2(Math.sin(cap - camera.cap), Math.cos(cap - camera.cap)) * Math.min(1, dt * (genre === 'voiture' ? 4.5 : 2.5));
    const vite = genre === 'voiture' ? Math.abs(m.speed) : 0;
    const l = recul + Math.min(4, vite * 0.045);
    // De côté, on voit la lame, son chargement et le bord du trou
    const cote = genre === 'bull' ? { gauche: 1, droite: -1, derriere: 0, dedans: 0 }[camera.vue] : 0;
    const lacet = camera.cap - cote * 1.35;
    const tangage = Math.max(0.05, Math.min(1.35, plongee + camera.haut - (cote ? 0.1 : 0)));
    oeil.set(p.x - Math.cos(lacet) * l * Math.cos(tangage), p.y - Math.sin(lacet) * l * Math.cos(tangage), Math.max(0.5, p.z + vise + l * Math.sin(tangage)));
    // Un mur entre la caméra et l'engin : on passe devant
    const de = new THREE.Vector3(p.x, p.y, p.z + vise + 0.3);
    const vers = oeil.clone().sub(de);
    const loin = vers.length();
    vers.divideScalar(loin);
    const mur = de.z > 0 ? raycast(city, de.toArray(), vers.toArray(), loin) : null;
    if (mur && mur.voxel >= 0) oeil.copy(de).addScaledVector(vers, Math.max(2, mur.t - 0.4));
    const devant = genre === 'voiture' ? 40 : 9;
    const avance = cote ? 5 : 0;
    regard.set(p.x + Math.cos(lacet) * devant + Math.cos(cap) * avance, p.y + Math.sin(lacet) * devant + Math.sin(cap) * avance, p.z + vise + (genre === 'grue' ? 1.5 : 0.4));
    if (camera.dedans && parc.etats[monEngin].mort <= 0) premierePersonne(m, genre);
    elan = Math.max(0, elan - dt * 1.2);
    fov += Math.min(16, vite * 0.2) + elan * 9 + (parc.voitures[monEngin]?.allumee ? 6 : 0);
  }
  if (Math.abs(cam.fov - fov) > 0.05) {
    cam.fov += (fov - cam.fov) * Math.min(1, dt * 7);
    cam.updateProjectionMatrix();
  }
  secousse = Math.min(1.6, secousse) * Math.exp(-dt * 3.2);
  const s = secousse * secousse;
  const t = maintenant / 1000;
  const w = (k: number) => Math.sin(t * 37 + k * 1.7) * 0.5 + Math.sin(t * 23.3 + k * 4.1) * 0.35 + Math.sin(t * 61 + k) * 0.15;
  cam.position.copy(oeil).add(new THREE.Vector3(w(1), w(2), w(3)).multiplyScalar(s * 0.12));
  cam.lookAt(regard);
  cam.rotateZ(w(6) * s * 0.035);
}

/** Pour le grutier : où sautera une voiture lancée sur chaque rampe. */
const POINTS = 26;
const arc = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.1, 0.3) }), POINTS * parc.rampes.length);
arc.frustumCulled = false;
arc.visible = false;
view.scene.add(arc);
function dessinerArcs(): void {
  arc.visible = enJeu && monEngin === GRUE_I;
  if (!arc.visible) return;
  const m = new THREE.Matrix4();
  const v = 34;
  parc.rampes.forEach((r, k) => {
    for (let n = 0; n < POINTS; n++) {
      const t = n * 0.075;
      const u = RAMPE.long / 2 + v * t;
      const z = RAMPE.haut + v * PENTE * t - 4.905 * t * t;
      arc.setMatrixAt(k * POINTS + n, m.makeTranslation(r.position.x + Math.cos(r.heading) * u, r.position.y + Math.sin(r.heading) * u, Math.max(-9, z + 0.6)));
    }
  });
  arc.instanceMatrix.needsUpdate = true;
}

// ------------------------------------------------------------------ la boucle
let dernier = performance.now();
let derniereImage = 0;
let reste = 0;
let images = 0;
/** Un niveau vient d'être construit : dans tant d'images, on prépare tout ce qu'il cache (echauffer.ts). */
let aChauffer = 3;
let ips = 60;
const moteurs: ReturnType<Sounds['moteur']>[] = [];
/** Le régime du diesel (tr/min) ; celui des voitures à l'image d'avant. */
let regime = 750;
const revsAvant = Array<number>(VOITURES).fill(0);
const fumees = Array<number>(VOITURES).fill(0);
const montees = Array<number>(VOITURES).fill(0);
let quandReveil = 0;

/** Avance le monde de `dt` s (aussi quand l'onglet est caché : l'hôte doit continuer à servir les autres). */
function avancer(dt: number, max: number): void {
  reste += dt;
  let pas = 0;
  while (reste >= 1 / 60 && pas < max) {
    parc.pas(1 / 60, commandes);
    if (!salon) siege.pas(1 / 60);
    if (reseau.estHote) tendreChaines();
    boulets.pas(1 / 60, siege.actif && !siege.paix && !fini && !CHATEAU && ARBRE.phase >= 2 && ARBRE.phase < 5);
    if (reseau.estHote) roi.pas(1 / 60, parc, (i) => conducteurs[i] >= 0);
    if (parc.temps - quandReveil > 0.08) {
      quandReveil = parc.temps;
      const l = physics.loose < ambiance.plafond ? parc.gravatsDevant(physics) : [];
      if (l.length) {
        for (const v of l) repos[v] = 0;
        physics.wakeVoxels(l.slice(0, 900));
        derange = true;
      }
    }
    physics.step();
    reste -= 1 / 60;
    pas++;
  }
  if (pas === max) reste = 0;
  if (pas) fragilites(pas / 60);
  if (pas && CHATEAU) menacer(pas / 60);
  if (++images % 6 === 0) void lire();
  envoyer(parc.temps);
}

function image(maintenant: number): void {
  const debut = (derniereImage = performance.now());
  const dt = Math.max(0, Math.min((maintenant - dernier) / 1000, 0.1));
  dernier = maintenant;
  ips += (1 / Math.max(dt, 1e-3) - ips) * 0.05;
  ralenti = Math.max(0, ralenti - dt);
  avancer(dt * (ralenti > 0 ? 0.35 : 1), 2);
  parc.dessiner(Math.min(1, reste * 60));
  placerCamera(dt, maintenant);
  dessinerArcs();
  effetsVoitures(dt);
  if (CHATEAU) menerCombo(dt);
  if (CHATEAU) effetsAEnsemble(dt, maintenant / 1000);
  effetsADeux(dt, maintenant / 1000);
  if (achats[REMORQUES] && enJeu && jeConduis() && monEngin < VOITURES && images % 30 === 0 && parc.voitures[monEngin].velocity.length() < 8 && !parc.remorques.some((r) => r.par === monEngin) && parc.remorqueProche(monEngin, 4) >= 0) conseil('F : accrocher la remorque');
  poussiere *= Math.exp(-dt / 25);
  view.dust = poussiere;
  const lueur = (view as unknown as { bloomPass: { strength: { value: number } } }).bloomPass.strength.value;
  view.glow = Math.max(0.35, lueur - dt * 1.5);
  view.setFocus(500, 90, 0);
  impacts.update(dt);
  mouiller();
  eau.image(dt);
  if (quandFilm >= 0 && parc.temps >= quandFilm && !fini && !salon) {
    const e = etapeEnCours();
    const { trou, bulldozer, bulldozer2, cle, riviere, cavaliers } = NIVEAUX[niveau].plan!;
    quandFilm = -1;
    ui.ouvrirBoutique(0, false);
    ui.cine(true);
    if (e === 'trou') film.jouer('trou', trou![0], trou![1]);
    else if (e === 'colis') film.jouer('colis', bulldozer![0] - 1.2, bulldozer![1]);
    else if (e === 'riviere') {
      survols.add(niveau);
      film.survol = riviere!.survol;
      film.jouer('riviere', 0, 0);
    } else if (e === 'cavaliers') film.jouer('cavaliers', cavaliers![0], cavaliers![1]);
    else if (e === 'charrettes') film.jouer('charrette', cavaliers![0], cavaliers![1]);
    else if (e === 'tour' && cle === GROS_BULLDOZER) film.jouer('gros', bulldozer2![0] - 1.2, bulldozer2![1]);
    else if (e === 'tour') film.jouer('rampe', REMISE[0][0], REMISE[0][1]);
  }
  film.image(dt);
  eclats.update(dt);
  verre.update(dt);
  bouclier.image(dt);
  dome.image(dt);
  parc.obstacles.image();
  if (monEngin >= ENGINS) (parc.tous[monEngin] as Pieton).vise.splice(0, 2, camera.cap, 0.15 - camera.haut);
  panne.image(parc, monEngin, (i) => conducteurs[i] >= 0);
  siege.oeil.copy(view.camera.position);
  siege.image(effets.flammes);
  if (CHATEAU) pouvoirs.image(parc.temps, dt, parc.voitures.map((c, i) => ({ p: c.object.position, bulle: parc.etats[i].mort ? 0 : c.bulle, dedans: i === monEngin && camera.dedans })), siege.geles(), AMELIORATIONS.bouclier);
  if (CHATEAU) dangers.image(parc.temps, dt, menaces);
  if (CHATEAU) mures.image(parc.temps, [...blessures].filter(([, b]) => b.mure).map(([t]) => ({ x: city.fragiles!.get(t)!.x, y: city.fragiles!.get(t)!.y, z: city.buildings[t].h / 4 })), view.camera.position);
  if (siege.actif) boulets.image(dt, maintenant / 1000, effets.flammes);
  effets.object.visible = siege.actif || AMELIORATIONS.air > 0;
  if (siege.actif) {
    banniere.image(dt, maintenant / 1000, siege.banniere, effets.flammes);
    roi.image(dt, maintenant / 1000, view.camera.position, reseau.estHote);
    if (roi.phase === 1 || roi.phase === 3 || roi.phase === 6) sons.panique(distance(roi.position));
    if (images % 12 === 0) progres();
    if (images % 12 === 6 && reseau.estHote && relevent.size) releverTours();
    if (siege.actif) {
      nature.regler(ambiance.qualite);
      if (images % 10 === 0) couvrir(view.camera.position, [...parc.rampes, ...parc.remorques]);
      nature.image(dt, maintenant / 1000, rouler());
    }
  }
  effets.image(dt, maintenant / 1000, view.camera, camera.dedans && !camera.fixe && enJeu ? monEngin : -1, SONORE, ambiance.fumee, siege.actif);
  const etat = parc.etats[monEngin];
  const dansVoiture = siege.actif && enJeu && !!etat && (monEngin < VOITURES || monEngin === BELIER_I) && !etat.mort;
  ui.sens(dansVoiture ? etat.gel : 0, dansVoiture ? etat.feu : 0, maintenant / 1000);
  if (dansVoiture && (etat.feu > 0 || etat.gel > 0)) sons.braises(etat.feu, etat.gel);
  if (siege.actif) {
    carnage.image(dt);
    assoupir(siege.object, carnage.object);
  }
  campagne.suivre(view.camera.position);
  parc.voitures.forEach((_, i) => {
    if (siege.actif && parc.etats[i].mort > 0) carnage.laver(i);
  });
  parc.ramasser();
  fosse.image(dt);
  disque.image();
  pings.image(dt, view.camera.position);
  if (enJeu) {
    if (!musique && (musique = sons.musique(siege.actif ? 3 : 1))) {
      musique.onTitre = (t) => ui.annoncer(`♪ ${t}`, 2200);
      musique.couper(silence);
      musique.fort(volumes.musique);
    }
    const moi = parc.tous[monEngin];
    musique?.avancer(Math.min(1, (moi ? Math.abs(moi.speed) / 30 : 0) + Math.min(0.7, physics.loose / 5000)), dt);
  }
  labo.image(dt, maintenant / 1000, parc.voitures.map((v) => v.position), parc.roquettes, parc.temps);
  ambiance.image(dt, dt);
  const p = monEngin >= 0 && enJeu ? parc.tous[monEngin].position : regard;
  // La lumière suit l'engin, sans laisser la tour hors de l'ombre
  const suit = siege.actif ? 0.8 : 0.45;
  ambiance.eclairer(new THREE.Vector3(p.x * suit, p.y * suit, 0));
  if (CHATEAU && aChauffer > 0 && --aChauffer === 0) echauffer([view.scene, view.smokeScene], () => view.render());
  view.render();
  if (CHATEAU && images % 2 === 0) dessinerReperes(maintenant / 1000);
  if (images % 15 === 0 && enJeu) {
    if (reseau.estHote) compterPertes();
    depouiller();
  }
  ambiance.chronometrer(device, debut);
  if (images % 8 === 0) affichage();
}
/** Les pseudos, les barres de vie, les flèches vers les ennemis et la minicarte. */
function dessinerReperes(t: number): void {
  if (!enJeu || film.quoi || fini || !siege.actif || SIMULATEUR) return reperes.vider();
  const noms: Etiquette[] = [];
  for (let i = 0; i < GENRES.length; i++) {
    const m = parc.tous[i];
    const pied = i >= ENGINS;
    if (parc.etats[i].mort > 0 || (pied ? conducteurs[i] < 0 : !parc.existe(i))) continue;
    const dessus = reseau.joueurs.filter((j) => j.online && places.get(j.id) === i);
    const { vie } = parc.etats[i];
    const moi = i === monEngin;
    // (À la place du conducteur, sa propre barre est en bas de l'écran)
    if (moi && (camera.dedans || pied)) continue;
    const amis = dessus.filter((j) => j.id !== reseau.id);
    if (!pied || amis.length)
      noms.push({
        x: m.position.x, y: m.position.y, z: m.position.z + { voiture: 2.5, grue: 6, bull: 4.4, belier: 4, pied: 2.35 }[GENRES[i]],
        nom: amis.map((j) => j.name).join(' + '), couleur: amis[0] && couleurDe(amis[0].slot), moi,
        vie: pied || (!dessus.length && vie > 0.99) ? null : vie,
      });
  }
  const ennemis: Ennemi[] = siege.ennemis();
  const m = parc.tous[monEngin];
  const { plan } = NIVEAUX[niveau];
  const cibles = plan ? ciblesDe(ARBRE.phase) : [];
  const carte: Plan2D | null = m && plan ? {
    moi: { x: m.position.x, y: m.position.y, cap: monEngin >= ENGINS ? camera.cap : m.heading },
    joueurs: reseau.joueurs.flatMap((j) => {
      const v = places.get(j.id) ?? -1;
      if (!j.online || j.id === reseau.id || v < 0 || v === monEngin) return [];
      const q = parc.tous[v];
      return [{ x: q.position.x, y: q.position.y, cap: q.heading, couleur: couleurDe(j.slot) }];
    }),
    engins: parc.tous.flatMap((q, i) => (i < ENGINS && conducteurs[i] < 0 && parc.existe(i) && !parc.etats[i].mort ? [q.position] : [])),
    tours: [...TOURS_BOIS.map((b) => ({ x: b.x, y: b.y, r: 3.5, i: b.i })), ...PETIT].map((b) => ({ x: b.x, y: b.y, r: b.i < TOURS_BOIS.length ? 3.5 : 2.6, tombee: abattues.has(b.i), ici: cibles.includes(b.i) })),
    chateau: { x: FORT.x, y: FORT.y, r: FORT.demi },
    camp: { x: plan.camp[0], y: plan.camp[1] },
    trou: TROU.ouvert ? { x: TROU.x, y: TROU.y, r: TROU.demi } : null,
    garage: GARAGE.actif ? GARAGE : null,
    rampes: [...parc.rampes, ...parc.remorques].filter((q) => q.blocs && q.position.x < 400).map((q) => ({ x: q.position.x, y: q.position.y, cap: q.heading, long: q.taille.long, large: q.taille.large })),
    riviere: RIVIERE.actif ? RIVIERE.points : [],
    limite: plan.limite,
  } : null;
  reperes.dessiner(view.camera, noms, ennemis, carte, t);
}
/** Un engin entre dans l'eau, le nôtre ou celui d'un ami : une gerbe, des ronds, un gros plouf. */
const mouilles = new Set<number>();
function mouiller(): void {
  if (!RIVIERE.actif) return;
  parc.tous.forEach((m, i) => {
    const { x, y, z } = m.position;
    const dedans = z < -0.3 && !parc.etats[i].mort && dansLaRiviere(x, y, -0.4);
    if (!dedans) return void (z > -0.1 && mouilles.delete(i));
    if (mouilles.has(i)) return;
    mouilles.add(i);
    eau.plouf(x, y);
    sons.plouf(i === monEngin ? 0 : distance(m.position));
    const p = new Float32Array(150);
    for (let k = 0; k < 50; k++) p.set([x + 4 * (Math.random() - 0.5), y + 4 * (Math.random() - 0.5), Math.random() * 1.6 - 0.4], 3 * k);
    ambiance.fumee.dust(p, 0.5, ECUME);
    for (let k = 0; k < 3; k++) ambiance.fumee.impact([x, y, 0.2 + 0.5 * k], 26, ECUME);
  });
}
const SONORE = { jet: () => {}, degel: (d: number) => sons.degel(d), toux: (d: number) => sons.toux(d) };
function affichage(): void {
  const { plan } = NIVEAUX[niveau];
  const cache = monEngin >= 0 && monEngin < ENGINS && siege.couvert(monEngin);
  if (cache !== aCouvert) {
    aCouvert = cache;
    if (cache && parc.temps > ditCouvert) {
      ditCouvert = parc.temps + 20;
      ui.annoncer('À couvert : les archers ne te voient plus', 2200);
    }
  }
  if (plan?.arene) {
    const { en, total, reste, suite } = siege.manche;
    const dans = Math.max(0, Math.ceil(suite - siege.heure));
    ui.siege({ phase: 1, etapes: [], mission: 'Repousse les vagues. Ennemis écrasés et tours abattues rapportent des points : B pour le magasin', nom: siege.vague ? `Vague ${siege.vague}` : 'Vague 1', part: en ? reste / Math.max(1, total) : 1, dit: en || (reste && dans > 0) ? `${reste} ennemi${reste > 1 ? 's' : ''}` : REGLAGE.auto ? `dans ${dans} s` : 'à la demande', camp: null, or: monOr(), bouton: null, boulet: null });
  } else if (plan) {
    const e = etapeEnCours()!;
    const l = plan.essai && e === 'tour' ? TOURS_BOIS.map((t) => t.i) : ciblesDe(ARBRE.phase);
    const reste = l.filter((t) => !abattues.has(t)).length;
    const debris = e === 'debris';
    ui.siege({
      phase: ARBRE.phase,
      etapes: plan.etapes,
      mission: plan.libre && (e === 'tour' || e === 'debris') ? (e === 'debris' ? `Pousse les débris dans le trou, puis achète : ${ARTICLES[plan.cle!].nom.toLowerCase()} (B)` : 'Casse les cinq tours, dans l’ordre que tu veux. Sous les arbres, les archers ne te voient pas') : plan.essai && e === 'tour' ? 'Casse les trois tours à deux. Lis les panneaux' : plan.riviere && (e === 'tour' || e === 'debris') ? (e === 'debris' ? 'Pousse les débris dans le trou, puis achète le gros bulldozer (B)' : TOURS_BOIS.some((t) => !abattues.has(t.i) && rive(t.x, t.y) === 0) ? 'Casse les quatre tours, dans l’ordre que tu veux. La petite rampe mobile t’aide (F)' : 'Les tours qui restent sont de l’autre côté de la rivière') : e === 'tour' && toursVues(ARBRE.phase) > 1 ? 'Casse l’autre tour avec la petite rampe mobile (B)' : MISSIONS[e],
      nom: e === 'riviere' ? 'Rivière' : e === 'cavaliers' ? 'Cavaliers' : e === 'charrettes' ? 'Charrette' : libre(plan) && e === 'tour' ? 'Tours' : e === 'magasin' || e === 'colis' ? 'Magasin' : e === 'trou' ? 'Tour' : debris ? 'Débris' : e === 'chateau' ? 'Château' : 'Tour',
      part: debris ? Math.min(1, versLeBut() / butDebris()) : l.length ? reste / l.length : 1,
      dit: e === 'riviere' ? 'à sauter' : e === 'cavaliers' ? 'ils arrivent' : e === 'charrettes' ? 'elle arrive' : debris ? (versLeBut() < butDebris() ? `${versLeBut()} sur ${butDebris()}` : 'touche B') : l.length ? (e === 'chateau' || libre(plan) ? `${reste} sur ${l.length}` : 'debout') : e === 'trou' ? 'tombée' : 'ouvert',
      camp: null,
      or: TROU.ouvert ? monOr() : null,
      bouton: null,
      boulet: null,
    });
  } else if (siege.actif) {
    const p = ARBRE.phase;
    const [n, reste] = [TOURS_PHASES[Math.min(3, p) - 1].length, restent(Math.min(3, p))];
    const b = parc.belier.position;
    const loin = Math.max(0, Math.round(Math.hypot(b.x - LA_PORTE[0], b.y - LA_PORTE[1]) - 5));
    const chateau = Math.max(0, (debout() - seuil) / (1 - seuil));
    ui.siege({
      phase: p,
      mission: roi.actif ? 'Attrape le roi !' : ['Abats les tourelles en bois', 'Abats les tours en pierre autour', 'Fais sauter les tours du château', loin > 3 ? 'Escorte le bélier jusqu’à la porte' : 'Enfonce la porte avec le bélier', 'Casse le donjon : le roi s’y cache'][p - 1],
      nom: roi.actif ? 'Le roi' : p < 4 ? 'Tours' : p === 4 ? (loin > 3 ? 'Bélier' : 'Porte') : 'Donjon',
      part: roi.actif ? 1 : p < 4 ? reste / n : p === 4 ? (loin > 3 ? parc.etats[BELIER_I].vie : vieDePorte()) : chateau,
      dit: roi.actif ? 'en fuite !' : p < 4 ? `${reste} sur ${n}` : p === 4 ? (loin > 3 ? `à ${loin} m` : `${Math.ceil(vieDePorte() * 100)} %`) : `${Math.ceil(chateau * 100)} %`,
      camp: siege.banniere,
      or: monOr(),
      bouton: bouton(),
      boulet: boulets.reste,
    });
  } else {
    ui.siege(null);
    ui.but(debout(), seuil, avales, objectif);
  }
  const s = Math.max(0, Math.floor((performance.now() - debutPartie) / 1000));
  labo.afficher(fini ? 'ESSAI TERMINÉ' : 'ESSAI EN COURS', `${Math.ceil(debout() * 100)} %`, `Tour debout · ${avales.toLocaleString('fr')} / ${objectif.toLocaleString('fr')} cubes dans le trou`, `Chrono ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
  ui.images(`${ips.toFixed(0)} images/s<br>${physics.loose.toLocaleString('fr')} cubes en mouvement<br>Image : ${QUALITES[ambiance.rang].nom} (O)`);
  if (monEngin < 0) return ui.compteur('');
  const m = parc.tous[monEngin];
  const vite = `<b>${Math.round(Math.abs(m.speed) * 3.6)}</b> km/h`;
  const barre = (c: string, v: number) => `<div class="barre ${c}"><div style="width:${Math.round(v * 100)}%"></div></div>`;
  const e = parc.etats[monEngin];
  const vie = siege.actif ? `<small>état</small>${barre('sante', e.vie)}` : '';
  if (m instanceof Pieton) return ui.compteur(vie);
  const jets = AMELIORATIONS.air && m instanceof Voiture ? `<small>air</small>${barre('air', e.jets / 10)}` : '';
  ui.compteur(vie + jets + (m instanceof Voiture ? `${vite}<br>${siege.actif && !AMELIORATIONS.booster && !MECA.aspiration ? '' : `<small>${CHATEAU ? 'nitro (Maj)' : m.roquette > 0 ? 'roquette' : 'pas de roquette'}</small>${barre('', m.roquette / (MECA.aspiration ? ASPIRATION.duree : CHATEAU ? [1, 1.3, 2.2][Math.min(2, AMELIORATIONS.booster)] : 3))}`}` : GENRES[monEngin] === 'bull' ? `${vite}<br><small>${e.effort >= 0.99 ? 'bien chargé !' : 'charge'}</small>${barre('', e.effort)}` : vite));
}
/** Ce que chaque engin écrase : son emprise, l'écart et la demi-largeur de ses roues. */
const EMPRISE = { voiture: [4.4, 1.9, 0.8, 0.12], grue: [9, 4.6, 1.86, 0.44], bull: CHATEAU ? [4.6, 3.6, 1.4, 0.42] : [6, 5.6, 2.15, 0.62], belier: [6.6, 2.9, 1.2, 0.18], pied: [0, 0, 0, 0] };
function rouler(): Roulant[] {
  return parc.tous.slice(0, ENGINS).map((m, i) => {
    const [long, large, voie, roue] = EMPRISE[GENRES[i]];
    return { x: m.position.x, y: m.position.y, z: m.position.z, cap: m.heading, vite: m.velocity.length(), long, large, voie, roue, genre: GENRES[i] === 'bull' ? 1 : GENRES[i] === 'grue' ? 2 : 0, sol: parc.existe(i) && !parc.etats[i].mort && (!(m instanceof Voiture) || m.auSol) };
  });
}
/** Le dérapage chez tous : étincelles dès l'appui, flammes aux roues qui grossissent à chaque palier, turbo aux pots ; et la petite nitro. */
const gerbes = new Etincelles();
/** La voiture part de travers d'abord ; les étincelles suivent (s). */
const AVANT_ETINCELLES = 0.2;
view.scene.add(gerbes.object);
/** La flèche au sol de celui qui vise. */
const flecheVisee = (() => {
  const f = new THREE.Shape();
  for (const [k, [x, y]] of ([[0, -0.5], [9, -0.5], [9, -1.5], [13, 0], [9, 1.5], [9, 0.5], [0, 0.5]] as const).entries()) k ? f.lineTo(x, y) : f.moveTo(x, y);
  const m = new THREE.Mesh(new THREE.ShapeGeometry(f), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.7, 3), transparent: true, opacity: 0.85, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
  m.visible = false;
  m.renderOrder = 5;
  view.scene.add(m);
  return m;
})();
/** Le saut et les pouvoirs, vus et entendus : les siens comme ceux des autres. */
function effetsSalto(i: number, c: Voiture, dt: number): void {
  const vu = sautsVus[i];
  const moi = i === monEngin;
  const loin = moi ? 0 : distance(c.position);
  const pres = loin < 90;
  const n = AMELIORATIONS.giga;
  const feu = teinteDe('giga', n);
  if (c.salto !== vu.salto) {
    const [q, avant] = [c.salto, vu.salto];
    if (q === 8 && avant !== 5 && pres) pouvoirs.detoner(c.object.position, c.arriere.negate(), AMELIORATIONS.giga);
    if (pres) {
      if (q === 5) sons.sauter(loin);
      else if (q === 7) sons.viser(loin);
      else if (q === 8 && avant !== 5) sons.giga(loin, AMELIORATIONS.giga);
    }
    if (moi && q && q !== 5 && q !== 7) {
      secousse = Math.max(secousse, 0.8 + 0.15 * AMELIORATIONS.giga);
      elan = Math.max(elan, 1.6);
    }
    vu.salto = q;
  }
  c.bulle = Math.max(0, c.bulle - dt);
  if (c.bulle > vu.bulle && pres) sons.bulle(loin, AMELIORATIONS.bouclier);
  if (!c.bulle && vu.reste > 0.5 && pres) sons.bulleCassee(loin);
  vu.reste = c.bulle;
  vu.bulle = c.bulle > 0 ? 99 : 0;
  if (moi) {
    flecheVisee.visible = c.salto === 7;
    if (flecheVisee.visible) {
      const p = c.object.position;
      const bat = 1 + 0.06 * Math.sin(parc.temps * 14);
      flecheVisee.position.set(p.x + 3 * Math.cos(c.heading), p.y + 3 * Math.sin(c.heading), Math.max(0.35, c.position.z + 0.25));
      flecheVisee.rotation.z = c.heading;
      flecheVisee.scale.set(bat, bat, 1);
    }
  }
  const dedans = moi && camera.dedans;
  if (pres && !dedans && c.salto === 7) c.pneus().forEach((p, k) => gerbes.lancer(p, new THREE.Vector3(0, 0, 3.5), new THREE.Vector3(), 2, 3, 2, 0.9 + 0.2 * k));
  if (pres && c.salto === 8 && c.giga > 0) pouvoirs.sillage(i, dt, c.object.position, c.arriere.negate(), n);
  // (Des flammes plus longues et plus grosses à chaque amélioration ; au bout, des étincelles)
  const j1 = 5 + 2 * n;
  if (pres && !dedans && c.salto === 8) c.pots().forEach((p, k) => {
    for (let j = 0; j < j1; j++) effets.flammes.ajouter(p.clone().addScaledVector(c.arriere, 0.2 + j * 0.6), (1.1 + 0.16 * n) * (1 - j / (j1 + 1.5)), i * 3 + k + j, false, feu);
    if (n >= 2) gerbes.lancer(p, c.arriere.multiplyScalar(6 + 2 * n), new THREE.Vector3(), 2, 3, n, 0.8 + 0.1 * n);
  });
}
/** Mon combo : les figures au volant, la série qui s'encaisse ou se perd, et la barre du pouvoir. */
const combo = new Combo();
const panneau = CHATEAU ? new PanneauCombo((part, pleine) => {
  sons.remplir(part, combo.jauge);
  if (!pleine) return;
  sons.barrePleine();
  ui.annoncer(`${POUVOIRS[pouvoir()].signe} ${POUVOIRS[pouvoir()].nom} prêt : touche A ou clic gauche`, 2600);
}) : null;
const vol = { dure: 0, haut: 0 };
const dernierChoc = new Map<number, number>();
function figure(cle: string, nom: string, points: number): void {
  if (!CHATEAU || fini || salon || film.quoi || !(parc.tous[monEngin] instanceof Voiture)) return;
  panneau?.figure(cle, nom, combo.ajouter(cle, nom, points));
  sons.figure(combo.multi);
}
function rater(): void {
  if (!combo.multi || !combo.perdre()) return;
  panneau?.finir(0);
  sons.serieRatee();
}
function menerCombo(dt: number): void {
  const c = parc.tous[monEngin];
  const auVolant = c instanceof Voiture && enJeu && !fini && jeConduis();
  if (optTest.barre) combo.jauge = 1;
  if (auVolant) {
    if (parc.etats[monEngin].mort) rater();
    if (!c.auSol && !c.vise) {
      vol.dure += dt;
      vol.haut = Math.max(vol.haut, c.position.z);
    } else if (c.auSol) {
      if (vol.dure > 0.9 && vol.haut > 2.5 && !c.renversee) figure('saut', 'Grand saut', 100 + 100 * Math.min(4, vol.dure));
      vol.dure = vol.haut = 0;
    }
    const total = combo.avancer(dt, c.patin === 1 || c.patin === 2 || !c.auSol || c.salto === 7 || c.salto === 8 || !!film.quoi);
    if (total) {
      panneau?.finir(total);
      sons.encaisser(total / COMBO.pleine);
    }
  } else combo.perdre();
  panneau?.dessiner(combo, dt, auVolant && !film.quoi);
}
const sautsVus = Array.from({ length: VOITURES }, () => ({ salto: 0, bulle: 0, reste: 0 }));
const vus = Array.from({ length: VOITURES }, () => ({ patin: 0, glisse: false, tenu: 0, etincelle: 0, turbo: 0, eclat: 0, reste: 0, force: 0, son: null as ReturnType<typeof sons.derapage> }));
const halo = document.createElement('div');
halo.style.cssText = 'position:fixed;inset:0;pointer-events:none;opacity:0;transition:opacity .12s;z-index:1';
document.body.append(halo);
let haloVu = -1;
function etincelles(i: number, c: Voiture, dt: number): void {
  const moi = i === monEngin;
  const vu = vus[i];
  const n = c.etincelle;
  const loin = moi ? 0 : distance(c.position);
  const pres = moi || loin < 90;
  if (c.patin && !vu.patin) {
    c.bond = 1;
    if (moi) sons.mordre();
  }
  if (n > vu.etincelle) {
    vu.eclat = 1;
    if (pres) sons.palier(n, loin);
    if (moi) {
      secousse = Math.max(secousse, 0.2 + 0.08 * n);
    }
  }
  if (c.niveauTurbo && !vu.turbo) {
    sons.turbo(c.niveauTurbo, loin);
    if (moi) {
      figure('derapage', `Dérapage ${['', 'bleu', 'orange', 'violet'][c.niveauTurbo]}`, [0, 100, 250, 500][c.niveauTurbo]);
      secousse = Math.max(secousse, 0.35 + 0.15 * c.niveauTurbo);
      elan = Math.max(elan, 0.5 + 0.25 * c.niveauTurbo);
    }
  }
  const avant = vu.tenu;
  vu.tenu = c.patin ? avant + dt : 0;
  // (Tout droit, juste le petit bond)
  const delai = c.patin === 3 ? 0.35 : AVANT_ETINCELLES;
  const jaillit = vu.tenu >= delai || n > 0;
  const glisse = c.patin === 1 || c.patin === 2;
  if (vu.glisse && !glisse && avant >= AVANT_ETINCELLES && !c.niveauTurbo && pres) sons.rate(loin);
  vu.glisse = glisse;
  const [debut, palier] = [jaillit && avant < delai, n > vu.etincelle];
  [vu.patin, vu.etincelle, vu.turbo] = [c.patin, n, c.niveauTurbo];
  vu.eclat = Math.max(0, vu.eclat - dt * 3.5);
  c.bond = Math.max(0, c.bond - dt * 4.5);
  const veut = c.patin === 1 ? 0.1 : c.patin === 2 ? -0.1 : 0;
  c.couche += (veut - c.couche) * (1 - Math.exp(-dt * 9));
  if (Math.abs(c.couche) < 0.001) c.couche = 0;
  const arriere = c.arriere;
  const dedans = moi && camera.dedans;
  if (c.patin && jaillit && pres) {
    const roues = dedans ? [c.point(2.1, 0.88, 0.22), c.point(2.1, -0.88, 0.22)] : c.pneus();
    // (De sa place, le conducteur voit celles qui montent de chaque côté du capot)
    const elanVoiture = new THREE.Vector3(c.velocity.x, c.velocity.y, 0);
    vu.reste += dt * (75 + 25 * n);
    const tout = Math.min(6, Math.floor(vu.reste)) + (debut ? 12 : 0) + (palier ? 22 : 0);
    const combien = dedans ? Math.ceil(tout / 3) : tout;
    vu.reste %= 1;
    const emporte = elanVoiture.clone().multiplyScalar(dedans ? 1 : 0.8);
    roues.forEach((p, k) => {
      const dehors = c.point(0, k % 2 ? -1 : 1, 0).sub(c.point(0, 0, 0));
      const v = arriere.clone().multiplyScalar(dedans ? 0.5 : 4).addScaledVector(dehors, dedans ? 1.6 : 2.4);
      v.z = dedans ? 3.6 : 3.2;
      gerbes.lancer(p, v, emporte, combien, n, dedans ? 1.1 : 1.8 + 0.5 * n + (palier ? 2 : 0), dedans ? 0.5 : 1.1 + 0.3 * n);
      if (!n) return;
      const taille = [0, 0.85, 1.1, 1.35][n] * (1 + 0.8 * vu.eclat) * (dedans ? 0.32 : 1);
      for (let j = 0; j < (dedans ? 1 : 3); j++) effets.flammes.ajouter(p.clone().addScaledVector(elanVoiture, 1 / 60).addScaledVector(arriere, dedans ? 0 : 0.45 + j * 0.5 * taille).add(new THREE.Vector3(0, 0, dedans ? 0 : 0.4)), taille * (1 - 0.26 * j), i * 5 + k + j, false, TEINTES_KART[n]);
    });
  }
  // Le crépitement monte sans marche d'escalier : chez les autres, la charge entre deux paliers est devinée
  if (glisse && jaillit && pres) {
    const vise = moi ? c.jauge : Math.min(3, n + 0.7);
    vu.force = moi ? vise : Math.max(n, vu.force + (vise - vu.force) * (1 - Math.exp(-dt * 1.6)));
    (vu.son ??= sons.derapage())?.tenir(vu.force, loin);
  } else if (vu.force >= 0) {
    vu.son?.finir();
    vu.force = -1;
  }
  if (moi) {
    const h = dedans && c.patin && jaillit ? n : -1;
    if (h !== haloVu) {
      haloVu = h;
      halo.style.opacity = h < 0 ? '0' : String([0.35, 0.55, 0.75, 0.95][h]);
      if (h >= 0) {
        const t = ['255,200,90', '60,160,255', '255,130,30', '200,80,255'][h];
        halo.style.background = `radial-gradient(ellipse 34% 60% at 0% 100%, rgba(${t},.75), transparent), radial-gradient(ellipse 34% 60% at 100% 100%, rgba(${t},.75), transparent)`;
      }
    }
  }
  const nitro = c.allumee && c.roquette > 0;
  if (!c.niveauTurbo && !nitro) return;
  c.pots().forEach((p, k) => {
    for (let j = 0; j < 4; j++) effets.flammes.ajouter(p.clone().addScaledVector(arriere, 0.15 + j * 0.45), (c.niveauTurbo ? 0.5 + 0.16 * c.niveauTurbo : 0.4) * (1 - j * 0.2), i * 3 + k + j, false, c.niveauTurbo ? TEINTES_KART[c.niveauTurbo] : [0.4, 1.3, 3]);
  });
  if (moi && nitro) secousse = Math.max(secousse, 0.14);
}
/** L'arc entre les voitures côte à côte, et les croix vertes du garage. */
const liesAvant = new Set<string>();
let [prochainArc, prochainSoin, soigneAvant] = [0, 0, -1];
function effetsAEnsemble(dt: number, t: number): void {
  const l = parc.liens.map(([a, b]) => ({ a: parc.voitures[a].object.position.clone(), b: parc.voitures[b].object.position.clone(), n: parc.groupes.get(a) ?? 2, cle: `${a}-${b}` }));
  for (const q of l) if (!liesAvant.has(q.cle)) sons.lier(distance(q.a), q.n);
  liesAvant.clear();
  for (const q of l) liesAvant.add(q.cle);
  if (l.length && t > prochainArc) {
    prochainArc = t + 0.18 + Math.random() * 0.22;
    sons.arc(Math.min(...l.map((q) => distance(q.a))), l[0].n);
  }
  arcs.image(t, l);
  const la = parc.soignes;
  garage.image(dt, t, view.camera, la.map((i) => parc.tous[i].position));
  if (la.length && t > prochainSoin) {
    prochainSoin = t + 0.17;
    sons.soin(parc.etats[la[0]].vie, la.includes(monEngin) ? 0 : distance(parc.tous[la[0]].position));
  }
  // (Réparé d'un bout à l'autre : l'accord final)
  if (soigneAvant >= 0 && !la.includes(soigneAvant) && parc.etats[soigneAvant].vie >= 1) sons.soin(1, soigneAvant === monEngin ? 0 : distance(parc.tous[soigneAvant].position));
  soigneAvant = la[0] ?? -1;
}
function effetsVoitures(dt: number): void {
  gerbes.image(dt);
  if (haloVu >= 0 && !(monEngin >= 0 && monEngin < VOITURES && !parc.etats[monEngin].mort)) {
    haloVu = -1;
    halo.style.opacity = '0';
  }
  parc.voitures.forEach((c, i) => {
    const e = parc.etats[i];
    const [at, back] = [c.pots(), c.arriere];
    if (c.gear !== montees[i]) {
      const plus = c.gear > montees[i] && c.gear > 1;
      montees[i] = c.gear;
      if (!plus) return;
      parc.flammes[i].fire();
    }
    parc.flammes[i].update(dt, e.mort > 0 ? at.map(() => new THREE.Vector3(0, 0, -50)) : at, back);
    // La roquette allumée : sa flamme, sa fumée, son souffle
    if (CHATEAU && !e.mort) {
      etincelles(i, c, dt);
      effetsSalto(i, c, dt);
    }
    if (c.allumee && c.roquette > 0 && !e.mort && !CHATEAU) {
      parc.feux[i].fire();
      ambiance.fumee.tyreSmoke(c.tuyere()[0].toArray(), 0.5);
      if (i === monEngin) secousse = Math.max(secousse, 0.28);
    }
    parc.feux[i].update(dt, c.tuyere(), back);
    if (!e.vol && e.mort === 0) parc.traces[i].update(c.pneus(), siege.actif ? 0 : c.skid, parc.temps);
    if (e.mort > 0) return void moteurs[i]?.taire();
    if (i === monEngin && c.skid > 0.05) sons.skid(c.skid, siege.actif);
    fumees[i] -= dt;
    if (fumees[i] <= 0) {
      fumees[i] = 0.06;
      if (c.skid > 0.1) for (const p of c.pneus()) ambiance.fumee.tyreSmoke(p.toArray(), c.skid);
    }
    moteurs[i] ??= sons.moteur('v8');
    // Une voiture vide a le moteur coupé
    if (conducteurs[i] < 0) return void moteurs[i]?.taire();
    const moi = i === monEngin;
    const vite = Math.hypot(c.velocity.length(), c.vz);
    const gaz = maitre(i) ? Math.abs(commandes(i).gaz) : vite > 2 && c.revs > revsAvant[i] - 0.002 ? 0.8 : 0;
    revsAvant[i] = c.revs;
    moteurs[i]?.update({ tours: c.revs * 7000, gaz, vitesse: vite, rapport: c.gear, roquette: c.allumee && c.roquette > 0, distance: moi ? 0 : distance(c.position), dedans: moi && camera.dedans }, dt);
  });
  // Le moteur de l'engin de chantier où je suis
  if (monEngin >= VOITURES && monEngin < ENGINS) {
    moteurs[VOITURES] ??= sons.moteur('diesel');
    const v = Math.abs(parc.tous[monEngin].speed);
    const force = Math.max(Math.abs(commandes(monEngin).gaz) * 0.7, parc.etats[monEngin].effort);
    regime += (750 + Math.min(1, v / 9) * 850 + force * 450 - regime) * Math.min(1, dt * 3);
    moteurs[VOITURES]?.update({ tours: regime, gaz: force, vitesse: 0, rapport: 1, roquette: false, distance: 3, dedans: camera.dedans }, dt);
  } else moteurs[VOITURES]?.taire();
}

const metronome = () => {
  // L'onglet caché ne reçoit plus d'images : un minuteur à part fait tourner la partie, sans dessiner
  const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)'], { type: 'text/javascript' })));
  w.onmessage = () => {
    const n = performance.now();
    // Caché, ou plus une image depuis un moment (fenêtre recouverte)
    if (!document.hidden && n - derniereImage < 300) return;
    const dt = Math.max(0, Math.min(0.1, (n - dernier) / 1000));
    dernier = n;
    avancer(dt, 6);
  };
};

// ------------------------------------------------------------------ le démarrage
const chargement = new Loader([
  { name: 'Carte graphique et matériaux', weight: 4 },
  { name: 'Construction de la tour', weight: 2 },
  { name: 'Lumières du labo', weight: 1 },
  { name: 'Préparation des images', weight: 3 },
  { name: 'Réglage pour ton PC', weight: 3 },
]);
async function demarrer(): Promise<void> {
  await chargement.stage(0);
  device = await view.init((p) => chargement.progress(p));
  await chargement.stage(1);
  ambiance = new Ambiance(view);
  construire(0, 1);
  (view.scene.fog as THREE.FogExp2).density = 0.0005;
  if (!CHATEAU) view.setFloor(solDuLabo(), 0.5);
  await chargement.stage(2);
  ambiance.demarrer();
  await chargement.stage(3);
  view.camera.position.set(78, 0, 26);
  view.camera.lookAt(0, 0, 20);
  await view.renderer.compileAsync(view.scene, view.camera);
  chargement.progress(0.6);
  await view.renderer.compileAsync(view.smokeScene, view.camera);
  view.warm();
  ambiance.reglerQualite('high');
  ambiance.explosion([0, 0, -400], 0.3);
  ambiance.fumee.dust(new Float32Array([0, 0, -400]), 0.2, BETON);
  for (let k = 0; k < 3; k++) image(dernier + 16);
  ambiance.fumee.clear();
  await chargement.stage(4);
  const cle = deviceKey(view.adapterInfo, 'tour');
  let profil = savedProfile(cle);
  if (!profil) saveProfile((profil = await regler(cle)));
  ambiance.appliquer(profil);
  physics.solver.params.iterations = profil.iterations;
  await chargement.finish();
  dernier = performance.now();
  const boucle = (t: number) => {
    image(t);
    requestAnimationFrame(boucle);
  };
  requestAnimationFrame(boucle);
  metronome();
  if (essai || SIMULATEUR) {
    ui.jeu();
    commencer();
    if (SIMULATEUR) simuler();
  } else {
    ui.image(ambiance);
    reglerVolume((touche) => {
      // (Monter la musique la remet, si la touche M l'avait coupée)
      if (touche === 'musique' && volumes.musique > 0 && silence) taire(false);
      sons.setVolume(0.7 * volumes.sons);
      musique?.fort(volumes.musique);
    });
    ui.menu(jouer, () => sons.tester());
  }
}
/** Coupe ou remet la musique, et s'en souvient. */
function taire(oui: boolean): void {
  silence = oui;
  musique?.couper(oui);
  try {
    localStorage.setItem('demolition-musique', oui ? 'non' : 'oui');
  } catch {
    // pas de stockage
  }
}
/** Mesure ce que cette carte graphique supporte, une fois. */
async function regler(cle: string): Promise<DeviceProfile> {
  const temps = await measurePhysics(device, (p) => chargement.progress(p * 0.35));
  ambiance.explosion([30, 0, 5], 4.5);
  const nuage = new Float32Array(1200);
  for (let k = 0; k < 400; k++) nuage.set([20 + Math.random() * 16, Math.random() * 16 - 8, Math.random() * 6], 3 * k);
  ambiance.fumee.dust(nuage, 0.6, BETON);
  const pas = () => image(dernier + 1000 / 60);
  for (let k = 0; k < 30; k++) pas();
  const p = await chooseProfile(
    cle,
    temps,
    (q, r) => {
      ambiance.reglerQualite(q, r);
      return measureFrames(device, pas);
    },
    (p) => chargement.progress(0.35 + p * 0.65),
  );
  ambiance.fumee.clear();
  return p;
}
// ------------------------------------------------------------------ le simulateur de tours
/** Les chocs reçus par chaque tour ; le tir qu'on regarde, et ceux qui attendent. */
const chocs = [0, 0];
let tir: { t: Tir; choc: number; fin: number } | null = null;
let file: Tir[] = [];
/** On reprend le volant : la caméra revient derrière la voiture. */
function tirFini(): void {
  if (tir) force.delete(monEngin);
  tir = null;
  file = [];
}
function lancerVoiture(t: Tir): void {
  if (monEngin < 0 || monEngin >= VOITURES) demanderPlace(0);
  const c = parc.voitures[Math.max(0, Math.min(VOITURES - 1, monEngin))];
  const i = parc.voitures.indexOf(c);
  const [x, y] = ESSAI[t.tour];
  const a = (t.angle * Math.PI) / 180;
  const [loin, v] = [19, t.vitesse / 3.6];
  const vol = (loin - 4.6) / v;
  // (Comme en vrai, on ne tape jamais deux fois exactement au même endroit)
  const [cote, haut] = [(Math.random() - 0.5) * 1.2, t.haut + (Math.random() - 0.5) * 0.6];
  parc.etats[i].mort = 0;
  parc.etats[i].toc = -9;
  c.place(x + Math.cos(a) * loin - Math.sin(a) * cote, y + Math.sin(a) * loin + Math.cos(a) * cote, a + Math.PI, Math.max(0.2, haut - 0.7 + 4.91 * vol * vol));
  c.begin();
  c.lancer(-Math.cos(a) * v, -Math.sin(a) * v);
  if (t.roquette) c.roquette = Math.max(c.roquette, 3);
  force.set(i, { ...REPOS, gaz: 1, boost: t.roquette });
  tir = { t, choc: parc.temps + vol + 0.15, fin: parc.temps + vol + (file.length ? 1.9 : 6) };
}
/** La caméra de côté pendant un tir ; et le tir d'après quand il est fini. */
function tirVu(): boolean {
  if (!tir) return false;
  if (parc.temps > tir.choc) force.delete(monEngin);
  if (parc.temps > tir.fin) {
    const suite = file.shift();
    if (suite) lancerVoiture(suite);
    else return tirFini(), false;
  }
  const { t } = tir!;
  const [x, y] = ESSAI[t.tour];
  const a = (t.angle * Math.PI) / 180;
  // (Du côté où l'autre tour ne gêne pas)
  const s = (t.tour === 'bois' ? -1 : 1) * (Math.cos(a) >= 0 ? 1 : -1);
  oeil.set(x + Math.cos(a) * 15 - Math.sin(a) * 25 * s, y + Math.sin(a) * 15 + Math.cos(a) * 25 * s, 10);
  regard.set(x + Math.cos(a) * 3.5, y + Math.sin(a) * 3.5, 7.5);
  return true;
}
function simuler(): void {
  addEventListener('pointerdown', () => sons.resume(), { once: true });
  addEventListener('keydown', () => sons.resume(), { once: true });
  const panneau = new Simulateur({
    lancer: (t, n) => {
      file = Array.from({ length: n - 1 }, () => ({ ...t }));
      lancerVoiture(t);
    },
    neuf: () => {
      tirFini();
      chocs.fill(0);
      construire(niveau, partie + 1);
      placesChangees();
    },
    // (Un réglage change : on regarde tout de suite ce qui ne tient plus)
    change: () => blessures.forEach((b) => (b.vu = -1)),
  });
  setInterval(() => pleines.forEach(([t, plein, dur]) => panneau.suivre(t ? 'pierre' : 'bois', chocs[t], Math.max(0, (structure.standing(t) - dur) / (plein - dur)), abattues.has(t))), 300);
}

/** Tant que le son dort (bloqué par le navigateur, casque débranché…), chaque geste et chaque seconde le redemandent, et on le dit. */
let sourd = 0;
function veillerAuSon(): boolean {
  if (!enJeu) return true;
  return [sons.relancer(), musique?.relancer() ?? true].every(Boolean);
}
for (const e of ['pointerdown', 'pointerup', 'keydown', 'touchend'] as const) addEventListener(e, veillerAuSon, { capture: true });
setInterval(() => {
  sourd = veillerAuSon() ? 0 : sourd + 1;
  if (sourd > 2 && sourd % 8 === 3) ui.annoncer('Le son est bloqué par ton navigateur : clique dans le jeu pour l’activer', 4000);
}, 1000);
async function jouer(quoi: 'create' | 'join' | 'solo', name: string, code: string): Promise<void> {
  sons.resume();
  etaitHote = quoi !== 'join';
  if (quoi !== 'solo') await reseau.connecter({ t: quoi, name, code });
  commencer();
}
function commencer(): void {
  if (reseau.estHote) {
    construire(ui.niveau, partie + 1 + Math.floor(Math.random() * 1e6), acquisPour(ui.niveau));
    objectif = objectifPour(enLigne().length);
    revoirPlaces();
  }
  enJeu = true;
  // (À plusieurs, la partie attend le « GO » de l'hôte ; qui rejoint l'apprend avec l'état de la partie)
  if (reseau.estHote) salon = CHATEAU && !reseau.seul;
  afficherSalon();
  ui.partie(reseau.code, reseau.joueurs, niveau, reseau.estHote, triche);
  placesChangees();
  // (Qui rejoint l'apprend de l'hôte, avec l'état de la partie)
  if (reseau.estHote && !salon) presenter();
}

addEventListener('resize', () => view.resize(innerWidth, innerHeight));
addEventListener('pagehide', () => device?.destroy());
addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
view.resize(innerWidth, innerHeight);

// La poignée des essais (?test) : voir et piloter le jeu depuis un script
if (essai || import.meta.env.DEV)
  Object.assign(window, {
    jeu: {
      engager, combos, stats, gagner: () => { const st = stats.bilan(enLigne()); reseau.tous({ t: 'fin', p: partie, st }); finir(st); },
      figure, rater, combo, pouvoirs, AMELIORATIONS, parc, view, reseau, siege, boulets, ARBRE, passerPhase, appuyer, carnage, roi, effets, banniere, nature, ui, film, ouvrirTrou, debut: (t: number) => structure.standing(t), progres, abattues: () => [...abattues], or: monOr, crediter: (n: number) => (avales += n), acheter: (k: number) => ui.acheter(k), PLATEAU, montrer, musiqueDe: () => musique, labo, horloge, aller: allerAuNiveau, panne, sons, moteurs, bouclier, ZONE, pelle: donnerUnCoup, place: demanderPlace, touches, camera, force, oeil, regard, ambianceDe: () => ambiance, frapper, jouer: (q: 'create' | 'join' | 'solo', n: string, c = '') => jouer(q, n, c).then(() => ui.jeu()),
      image: (dt: number) => image(dernier + dt * 1000),
      creuse: (i: number) => sape(city.fragiles!.get(i)!, city, enLigne().length),
      mesures: () => ({ debout: +debout().toFixed(3), avales, objectif, libres: physics.loose, gravats: physics.rubble.size, pans: physics.sections.size, coupsVus, empreinte: empreinte(city), decalages, attente: attente.size, enVol, ips: Math.round(ips), imageMs: +ambiance.imageMs.toFixed(1), hote: reseau.estHote, monEngin, conducteurs, profil: ambiance.profil, octets: reseau.octets, fini, t: parc.temps }),
      marge: (x: number) => (structure.margin = x), refaire: () => { construire(niveau, partie + 1); revoirPlaces(); },
      get physics() { return physics; },
      get city() { return city; },
      placer: (i: number, x: number, y: number, cap: number, v = 0) => {
        const m = parc.tous[i];
        m.place(x, y, cap);
        if (m instanceof Voiture) m.lancer(Math.cos(cap) * v, Math.sin(cap) * v);
        else m.velocity.set(Math.cos(cap) * v, Math.sin(cap) * v);
      },
    },
  });
demarrer().catch((e: unknown) => {
  console.error(e);
  chargement.fail(e);
});
