// La progression de « Gloire à Lindomitus » : améliorations, taille des rochers, quête des 5 tablettes sacrées, ères, sauvegarde.
// Rien ne dépend de three.js ici : que des nombres, pour régler l'équilibre du jeu à un seul endroit.
//
// La boucle longue : on remplit la tâche d'une tablette -> elle s'éveille -> elle est dans le prochain rocher de SA taille ->
// on la déterre et on la pose devant la statue -> un rocher plus gros se débloque -> tablette suivante.
// Les 5 posées : tout le monde prie ensemble, une nouvelle ère commence (rochers plus durs, gains doublés, on garde tout).

// k : l'identifiant ; gr : le prix est multiplié par gr à chaque niveau ; ere : niveaux en plus à chaque nouvelle ère ; tab : tablettes à poser avant
export const UPG = [
  { k: 'force', name: 'Marteau lourd', desc: '+25 % de force', base: 200, gr: 1.65, max: 10, ere: 3 },
  { k: 'taille', name: 'Grosse tête', desc: 'impacts +15 %', base: 250, gr: 1.8, max: 6 },
  { k: 'velours', name: 'Gants de velours', desc: 'trésors −20 % abîmés', base: 150, gr: 2, max: 4 },
  { k: 'scanner', name: 'Scanner', desc: 'outil 5, puis portée +1,3 m', base: 400, gr: 2.5, max: 4 },
  { k: 'cadence', name: 'Huile sainte', desc: 'frappe +12 % plus vite', base: 300, gr: 1.9, max: 5 },
  { k: 'jet', name: 'Haute pression', desc: 'jet d\'eau +25 % large', base: 150, gr: 2, max: 5 },
  { k: 'pelle', name: 'Grande pelle', desc: 'ramasse bien plus', base: 200, gr: 2.2, max: 4 },
  { k: 'chariot', name: 'Grand chariot', desc: 'plus gros, mieux payé', base: 350, gr: 2.4, max: 4 },
  { k: 'goulotte', name: 'Goulotte', desc: 'débris droit au chariot', base: 900, gr: 2.3, max: 4, tab: 2 },
  { k: 'offrande', name: 'Encens', desc: 'offrandes +20 %', base: 500, gr: 2.2, max: 5, ere: 2, tab: 1 },
  { k: 'chance', name: 'Œil de Lindomitus', desc: '+1 trésor par rocher', base: 1500, gr: 3, max: 3, tab: 3 },
  { k: 'grue', name: 'Moteur de pince', desc: 'grue +35 % rapide', base: 400, gr: 2.2, max: 3 },
  { k: 'masse', name: 'Grosse masse', desc: 'outil 2 : gros impacts', base: 250, gr: 1, max: 1, rocher: 1 }, // après le premier rocher
]; // (toujours ajouter à la fin : les sauvegardes gardent les niveaux dans cet ordre)
const IX = Object.fromEntries(UPG.map((u, i) => [u.k, i]));
export const lvl = (fo, k) => fo?.up?.[IX[k]] || 0;
export const upPrice = (i, lv) => Math.round(UPG[i].base * UPG[i].gr ** lv / 10) * 10;
export const upMax = (fo, i) => UPG[i].max + (UPG[i].ere || 0) * (ere(fo) - 1);
const premierFini = (fo) => (fo?.n || 1) > 1 || ['ouvre', 'chute', 'monte', 'vide'].includes(fo?.s);
export const upOuvert = (fo, i) => ere(fo) > 1 || (UPG[i].rocher ? premierFini(fo) : (fo?.q?.k || 0) >= (UPG[i].tab || 0));
// ce qu'il faut faire pour ouvrir une amélioration scellée (rom : version courte pour le panneau)
export const upCondition = (i, court) => (UPG[i].rocher ? (court ? '🔒 rocher 1' : 'termine d\'abord le premier rocher') : court ? `🔒 ${ROMAIN[UPG[i].tab - 1]}` : `pose d'abord la tablette ${ROMAIN[UPG[i].tab - 1]} sur l'autel`);
// les niveaux d'une partie sauvegardée ; avant le 22/12 au soir tout le monde avait la masse : une partie déjà avancée la garde
export const upSauves = (s) => UPG.map((u, i) => s.up[i] ?? (u.k === 'masse' && (s.n > 1 || s.era > 1 || s.q?.k > 0) ? 1 : 0));
// les 4 socles de la boutique : chacun sa famille d'améliorations
export const FAM = [
  { name: 'MARTEAUX', c: '#b46cff', u: ['masse', 'force', 'taille', 'cadence', 'velours'].map((k) => IX[k]) },
  { name: 'EAU & SCANNER', c: '#4fe3ff', u: ['jet', 'scanner'].map((k) => IX[k]) },
  { name: 'PELLE & CHARIOT', c: '#7dff6a', u: ['pelle', 'chariot', 'goulotte'].map((k) => IX[k]) },
  { name: 'FAVEURS', c: '#ffb02a', u: ['offrande', 'chance', 'grue'].map((k) => IX[k]) },
];

// ce que valent les niveaux
export const pelleCap = (fo) => [40, 60, 90, 130, 180][lvl(fo, 'pelle')];
export const cartCap = (fo) => [150, 250, 400, 650, 1000][lvl(fo, 'chariot')];
export const cartGain = (fo) => Math.round((fo?.cart || 0) * [1, 1.6, 2.5, 4, 6][lvl(fo, 'chariot')] * gainEre(ere(fo)));
export const scanR = (fo) => 3.2 + 1.3 * Math.max(0, lvl(fo, 'scanner') - 1);
export const grueV = (fo) => 1 + 0.35 * lvl(fo, 'grue');

// les ères : chaque ère double les gains, et rend la pierre 1,5 fois plus dure
export const ere = (fo) => fo?.era || 1;
export const gainEre = (e) => 2 ** (e - 1);
export const dureEre = (e) => 1.5 ** (e - 1);
// les rochers, par taille (petit, moyen, géant, spécial, sacré)
const PRIX = [0, 300, 1200, 4000, 12000], GAIN = [1, 1.5, 2.2, 3.5, 6], DUR = [1, 1.15, 1.35, 1.6, 2];
export const rockPrice = (fo, k) => Math.round(PRIX[k] * gainEre(ere(fo)));
export const rockOuvert = (fo, k) => ere(fo) > 1 || (fo?.q?.k || 0) >= k; // chaque tablette posée débloque la taille suivante
export const durete = (n, size, e) => (1 + 0.04 * Math.min(40, n - 1)) * DUR[size] * dureEre(e);
export const gainRock = (fo) => (1 + 0.05 * Math.min(40, fo.n - 1)) * GAIN[fo.size ?? 0] * gainEre(fo.re || 1);
export const gemGain = (fo, v) => Math.round(v * GAIN[fo.size ?? 0] * gainEre(fo.re || 1));

// les 5 tablettes : size = la taille du rocher où elle se cache ; q = l'événement à compter ; don = l'argent offert quand on la pose
export const ROMAIN = ['I', 'II', 'III', 'IV', 'V'];
export const TABS = [
  { name: 'Tablette de la Pierre', c: 0x52ff6a, size: 0, q: 'offre', need: 2, t: 'Offrir des trésors à la statue', don: 300, ouvre: 'rocher MOYEN et Encens', verset: '« Au commencement était la Pierre, et nul ne savait d\'où elle tombait. »' },
  { name: 'Tablette de l\'Eau', c: 0x40d8ff, size: 1, q: 'gelee', need: 3, t: 'Laver entièrement des rochers', don: 800, ouvre: 'rocher GÉANT et Goulotte', verset: '« Lave ce qui est venu du noir, car la gelée se souvient. »' },
  { name: 'Tablette du Fer', c: 0xff7a2a, size: 2, q: 'chariot', need: 4, t: 'Envoyer des chariots de débris', don: 2500, ouvre: 'rocher SPÉCIAL et Œil de Lindomitus', verset: '« Rien ne se perd. Même la poussière Lui est due. »' },
  { name: 'Tablette de la Prière', c: 0xc060ff, size: 3, q: 'priere', need: 90, unit: 's', t: 'Prier devant la statue (G)', don: 7000, ouvre: 'rocher SACRÉ', verset: '« À genoux, l\'homme est plus près de ce qui dort dessous. »' },
  { name: 'Tablette du Nom', c: 0xffd040, size: 4, q: 'relique', need: 4, t: 'Offrir des reliques d\'or (crâne ou reliquaire)', don: 20000, ouvre: 'la grande prière', verset: '« Son nom fut gravé avant la première étoile. Gloire à Lindomitus. »' },
];
export const besoin = (fo) => { const T = TABS[fo.q.k]; return T ? Math.ceil(T.need * (1 + 0.5 * (ere(fo) - 1))) : 0; };
export const CEREMONIE = 8; // secondes de prière tous ensemble, une fois les 5 tablettes posées
// la tablette éveillée est-elle dans un rocher de cette taille ? (son numéro, ou -1)
export const tabletteDans = (fo, size) => (fo.q?.r && TABS[fo.q.k]?.size === size ? fo.q.k : -1);

// ---------- les coups entre moines ----------
// 100 de vie ; à 0 on est ÉPUISÉ : on ne fait plus aucun dégât (rocher et moines) tant que la prière n'a pas rendu REVIENT de vie
// la vie ne remonte jamais toute seule : il faut prier (G), n'importe où
export const VIE = 100, COGNE = { p: 8, h: 20 }, SOIN = 12, REVIENT = 50;
export const vie = (fo, id) => fo?.vie?.[id] ?? VIE;
export const epuise = (fo, id) => !!fo?.ko?.[id];

// ---------- la sauvegarde (dans le navigateur de celui qui crée la partie) ----------
const CLE = 'lindomitus-partie';
export function lireSauvegarde() {
  try { const s = JSON.parse(localStorage.getItem(CLE) || 'null'); return s?.v === 1 && Array.isArray(s.up) && s.q ? s : null; } catch { return null; }
}
export function sauver(fo) {
  // un rocher acheté mais pas encore entamé (aucun trésor offert, cassé ou perdu) sera rendu au retour, pour ne pas perdre l'argent
  const entame = (fo.f || []).some((e) => e[0] >= 3), size = fo.next ?? (entame || fo.s === 'vide' || fo.s === 'monte' ? 0 : fo.size);
  const s = { v: 1, money: Math.round(fo.money), up: fo.up, n: fo.n, col: fo.col, cart: Math.round(fo.cart || 0), q: fo.q, era: ere(fo), earned: fo.earned || 0, size, at: Date.now() };
  try { localStorage.setItem(CLE, JSON.stringify(s)); } catch { /* navigation privée : tant pis */ }
}
export function effacerSauvegarde() { try { localStorage.removeItem(CLE); } catch { /* rien */ } }
