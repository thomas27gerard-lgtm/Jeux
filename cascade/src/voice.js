// La réalisatrice : la voix du plateau qui commente vos cascades.
// Voix de synthèse du navigateur (français) + sous-titres.
import * as A from './audio.js';
import { COOP_LEVELS } from './modes.js';

export const LINES = {
  bienvenue: ['Bienvenue sur le plateau, les cascadeurs. Ici on ne fait pas du cinéma, on fait des dégâts. Plus ça casse, plus ça paie.'],
  l0: ['Niveau un. Un dos d\'âne, cent trente kilomètres heure. Pour la science.'],
  l1: ['Niveau deux. Photo de groupe. Tout le monde dans le cadre, et on sourit à travers le pare-brise.'],
  l2: ['Niveau trois. Le grand saut. Le trou ne se sautera pas tout seul.'],
  l3: ['Niveau quatre. Les zigzags. De l\'huile, de la glace. Je veux voir la voiture tourner comme une toupie.'],
  l4: ['Niveau cinq. Carambolage dans les zigzags. Les voitures garées ne sont pas assurées. Parfait.'],
  l5: ['Niveau six. Saut en formation. Tout le monde décolle en même temps. Comme à la patrouille de France, en moins propre.'],
  l6: ['Niveau sept. Un mur de cartons. Construisez-le bien, détruisez-le mieux.'],
  l7: ['Niveau huit. Auto-tamponneuses. Rentrez-vous dedans. Entre collègues.'],
  l8: ['Niveau neuf. Le tremplin vrille. La voiture va tourner en l\'air. Vous aussi.'],
  l9: ['Niveau dix. Des barils explosifs. Le service juridique a dit non. Moi j\'ai dit oui.'],
  l10: ['Niveau onze. Une fusée sur le toit. Je n\'ai aucune question.'],
  l11: ['Niveau douze. Sauter par-dessus trois voitures. La quatrième, c\'est vous.'],
  l12: ['Niveau treize. Face à face. Deux voitures, un seul choc.'],
  l13: ['Niveau quatorze. Tournage de nuit. Que quelqu\'un tienne les projecteurs, je ne vois rien.'],
  l14: ['Niveau quinze. Le grand final. Tout le hangar. Faites-moi pleurer de joie.'],
  prep: ['Installez le décor. Quand c\'est prêt, appuyez sur Entrée, et on tourne.'],
  action: ['Moteur. Ça tourne. Action !'],
  coupez: ['Coupez ! On regarde la photo.', 'Coupez ! C\'est dans la boîte.', 'Coupez ! Quelqu\'un a vu où est allée la voiture ?'],
  pyro: ['Feu d\'artifice ! Ça, c\'est du cinéma.', 'Les artificiers sont de sortie. Reculez.'],
  photo: ['Photo !', 'Clic. Magnifique.', 'Celle-là, elle ira sur l\'affiche.'],
  rate: ['La photo est floue. Ou vide. Ou les deux.'],
  reussi: ['C\'est validé ! Le public va adorer.', 'Excellente prise. On garde !', 'Validé. Mon cœur a failli lâcher. C\'est bon signe.'],
  rejete: ['Pas assez spectaculaire. On la refait.', 'Les spectateurs se sont endormis. On recommence.', 'Non. Je veux plus de crash. On refait la prise.'],
  boum: ['Ça, c\'était une explosion.', 'Boum. Je l\'ai sentie d\'ici.', 'Les assureurs vont pleurer.'],
  ejecte: ['Cascadeur éjecté. Il va bien. Probablement.', 'Il a quitté la voiture. Il ne l\'a pas choisi.'],
  trou: ['Dans le trou ! Superbe.', 'Voiture dans la fosse. Magnifique plongeon.'],
  tonneau: ['Un tonneau ! Encore !', 'Ça tourne ! Ça tourne !'],
  ecrase: ['Le caméraman s\'est fait renverser. On le remplace.', 'Ne vous mettez pas devant la voiture. Ou alors filmez en même temps.'],
  tombe: ['Pas vous dans le trou. La voiture.'],
  klaxon: ['Le klaxon ne rend pas la cascade plus jolie.'],
  reset: ['On remet tout en place. Comme si rien ne s\'était passé.'],
  retourne: ['Voiture remise sur ses roues.'],
  pousse: ['Les structures sont soudées au sol. Prenez la grue.'],
  lourd: ["Trop lourd pour vos petits bras. C'est soudé au sol. La grue, s'il vous plaît."],
  tank_intro: ["Ici le Q.G. Vous avez volé un char d'assaut, et toute la police du département est en route. Pilote, canonnier, mitrailleur, mécano : à vos postes."],
  tank_go: ['Les sirènes approchent. Tout le monde dans le char !'],
  tk_wave: ['Vague {n}. Encore plus de voitures. Ils ne comprennent pas.', 'Vague {n}. Les renforts arrivent par tous les chemins.', 'Vague {n}. Ils ont appelé les collègues des départements voisins.'],
  tk_vague: ['Vague repoussée. Mécano, on resserre les boulons.', "Plus une voiture debout. Ça ne va pas durer.", 'Silence radio. Profitez-en, ils reviennent.'],
  tk_feu: ['Le char est en feu ! Mécano, l\'extincteur !', 'Ça sent le brûlé. Le char brûle !'],
  tk_chenille: ['Chenille cassée ! On ne bouge plus. Mécano !'],
  tk_tourelle: ['La tourelle est bloquée ! Mécano, vite !'],
  tk_chaud: ['La mitrailleuse chauffe trop. Laissez-la refroidir.'],
  tk_multi: ['Strike ! Toute une rangée de voitures.', 'Un obus, cinq voitures. Excellent rendement.'],
  tk_ecrase: ['Écrasée. Le char a la priorité.', 'On ne se met pas devant un char.'],
  tk_megaphone: ['Ici la police. Sortez du char, les mains sur la tête !', 'Police ! Arrêtez le véhicule ! Le gros véhicule vert !', 'Ici la police. Rendez le char, il est à l\'armée !'],
  tk_fin: ["Le char est détruit. Fin de la balade. Belle course-poursuite quand même."],
  tk_win: ["Ici le Q.G. La police abandonne ! Il n'y a plus une seule voiture dans le département."],
  fossile_intro: ["Bienvenue, frères. Lindomitus nous envoie un rocher. Lavez la gelée, frappez la pierre, rapportez ses trésors au reliquaire. Et ne passez pas sous la pince."],
  fo_rocher: ['Rocher numéro {n}. Lindomitus l\'envoie du fond du tunnel. Personne ne sait d\'où.', 'Rocher numéro {n}. Plus lourd, plus dur, plus sacré. Au travail.', 'Rocher numéro {n}. La pince repart dans le noir. Ne la suivez pas.'],
  fo_trouve: ['Un trésor est tombé. Ramassez-le avant de marcher dessus.', 'Une relique de l\'Ordre ancien. Portez-la à Lindomitus.', 'En voilà un. Offrez-le à la statue.'],
  fo_casse: ['Vous avez cassé un trésor. Il avait traversé l\'espace. Pas vos coups de marteau.', 'Trésor détruit. Lindomitus a vu.', 'Il est en miettes. Le petit marteau, il est sur la table. Je dis ça, je ne dis rien.'],
  fo_abime: ['Attention, vous tapez sur le trésor. Prenez le petit marteau, sur la table.', 'Doucement près des trésors. Le marteau, c\'est pour la pierre.'],
  fo_vendu: ['Vendu. L\'argent va dans la caisse commune.', 'Expertise terminée. Une pièce de plus pour le reliquaire.', 'Gloire à Lindomitus. Et à la caisse.'],
  fo_jackpot: ['Pièce exceptionnelle ! Les moines pleurent de joie. C\'est gênant.', 'Énorme vente. Achetez-vous un meilleur marteau.'],
  fo_achat: ['Amélioration achetée. Votre marteau vous dit merci.', 'Bon investissement. Le rocher a peur, maintenant.'],
  fo_appel: ['Rocher {n} commandé. La pince part le chercher au fond du tunnel.', 'Un rocher {n} arrive du noir. Préparez les marteaux.'],
  fo_eveil: ['Une tablette sacrée s\'éveille quelque part dans la roche. Commandez le bon rocher.', 'Quelque chose appelle depuis le tunnel. C\'est une tablette. Ou un problème.'],
  fo_tablette: ['La tablette est à sa place. Un rocher plus gros vous attend. Félicitations, je crois.', 'Une tablette de plus sur l\'autel. La statue a souri. Elle n\'a pas de bouche.'],
  fo_cinq: ['Les cinq tablettes sont réunies. À genoux, tout le monde, devant l\'autel.'],
  fo_ere: ['Une nouvelle ère commence. Tout vaut le double. Tout est plus dur. C\'est la vie.'],
  fo_fosse: ['La trappe s\'ouvre. Lindomitus reprend ce rocher.', 'Au néant ! Les trésors restés dedans sont perdus.'],
  fo_fin: ['Le rocher est vidé. Je lâche le reste. Reculez.', 'Plus rien dedans. Attention à la chute.'],
  fo_attend: ['Le rocher attend à l\'entrée du tunnel. Un grutier au pupitre, sur le balcon.', 'Rocher arrivé. Quelqu\'un monte au pupitre, ou la pince se débrouille seule.'],
  coop_intro: ["Bonjour, mannequins. Ici É.V.A. Le protocole Crash-Trou reprend. Vingt essais. Toutes les voitures dans le trou. Ensemble. Je sais, c'est beaucoup demander."],
  coop_ok: ['Essai réussi. Notez que je ne suis pas surprise. Enfin, un peu.', "Toutes dans le trou. On passe à plus difficile. Parce que je le peux.", 'Validé. Votre prime de risque arrive. Elle est symbolique.'],
  coop_fin: ["Tous les essais réussis. Je n'en ai pas prévu d'autre. Je vais en inventer un."],
  crush: ['Crêpe de voiture. Spécialité du labo.', 'Elle est plus plate que mon électrocardiogramme. Je n\'en ai pas.'],
  zone: ['Zone interdite. Le laser vous a grillé. Ça sent le plastique.', 'Je vous avais dit : pas de mannequins dans la zone rouge.'],
  trou_intro: ["Bonjour, sujets de test. Ici É.V.A. Vous êtes de retour au laboratoire. Cinquante voitures, deux équipes, un trou. Je vous laisse faire le calcul.", "Bienvenue au laboratoire. Aujourd'hui, nous testons votre capacité à jeter des voitures dans un trou. Les résultats seront publiés. Probablement."],
  chars_intro: ["Bienvenue sur l'anneau de test. Une voiture par équipe, deux tours. Les perdants nettoieront la piste. À la main.", "Course de chars, version laboratoire. Pas de chevaux. Juste des voitures, et beaucoup de regrets."],
  action_eva: ['Trois. Deux. Un. Le test commence.', 'Départ. Essayez de ne pas décevoir la science.'],
  trou_eva: ['Une voiture de plus dans le trou. La science vous remercie.', 'Plongeon réussi. Note : sept sur dix.', 'Dans le trou. Excellent. Continuez à détruire le matériel.', "Encore une. Ce trou n'a pas de fond. Enfin, je crois."],
  gagne_0: ["L'équipe orange gagne. L'équipe bleue recevra un gâteau. Il n'y a pas de gâteau.", "Victoire de l'équipe orange. Les bleus, vos résultats ont été ajoutés à votre dossier."],
  gagne_1: ["L'équipe bleue gagne. L'équipe orange recevra un gâteau. Il n'y a pas de gâteau.", "Victoire de l'équipe bleue. Les orange, vos résultats ont été ajoutés à votre dossier."],
  fin_solo: ['Toutes les voitures sont dans le trou. Vous avez battu, au moins, votre propre médiocrité.', "Test terminé. Le trou est plein. Vous, vous êtes vidé."],
  manche_0: ["Manche pour l'équipe orange.", "Les orange passent la ligne en premier. Les bleus, c'était une stratégie ?"],
  manche_1: ["Manche pour l'équipe bleue.", "Les bleus passent la ligne en premier. Les orange, vous faisiez du tourisme ?"],
  pose: ["Pause. Chaque équipe reçoit un accessoire. Placez-le là où il fera le plus mal.", "Nouvel accessoire livré au dépôt. Rendez la piste plus dangereuse. C'est pour la science."],
  fin: ['Tous les niveaux sont tournés. Vous êtes les meilleurs cascadeurs du pays. On recommence ?'],
};

// répliques importantes : elles passent toujours (elles coupent les autres)
const IMPORTANT = new Set(['bienvenue', ...Array.from({ length: 15 }, (_, i) => 'l' + i), 'action', 'coupez', 'reussi', 'rejete', 'fin', 'reset', 'trou_intro', 'chars_intro', 'action_eva', 'gagne_0', 'gagne_1', 'fin_solo', 'manche_0', 'manche_1', 'pose', 'coop_intro', 'coop_ok', 'coop_fin', 'tank_intro', 'tank_go', 'fossile_intro', 'fo_rocher', 'tk_wave', 'tk_fin', 'tk_win', ...Array.from({ length: 30 }, (_, i) => 'c' + i)]);

let voice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  const vs = speechSynthesis.getVoices().filter((v) => v.lang?.toLowerCase().startsWith('fr'));
  // on préfère une voix féminine si le système en a une
  voice = vs.find((v) => /julie|hortense|denise|amelie|amélie|marie|audrey|female|femme|google/i.test(v.name)) || vs[0] || null;
}
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

// les consignes des essais coop : É.V.A. lit le titre et la consigne
COOP_LEVELS.forEach((D, i) => { LINES['c' + i] = [`Essai numéro ${i + 1}. ${D.name}. ${D.brief}`]; });

export class Voice {
  constructor(hud) { this.hud = hud; this.speaking = false; this.next = null; this.enabled = true; this.quietUntil = 0; this.token = 0; }

  // k : clé de LINES, i : numéro de la réplique (choisi par celui qui déclenche, pour que tout le monde entende la même)
  // Une seule réplique à la fois ; les petites remarques sont ignorées si É.V.A. parle déjà
  // ou si elle vient de parler (pour qu'elle ne soit pas trop bavarde).
  say(k, i = 0, name = '') {
    const arr = LINES[k]; if (!arr) return;
    let txt = arr[i % arr.length];
    if (txt.includes('{n}')) txt = txt.replace('{n}', name);
    else if (name && (k === 'tombe' || k === 'ecrase' || k === 'zone')) txt = `${name}. ${txt}`;
    const now = performance.now();
    if (IMPORTANT.has(k)) { this.play(txt); return; }
    if (this.speaking || now < this.quietUntil) return;
    this.play(txt);
  }

  play(txt) {
    const tok = ++this.token;
    this.speaking = true;
    A.evaBip();
    this.hud.subtitle(txt);
    let fired = false;
    const done = () => {
      if (fired || tok !== this.token) return; fired = true;
      clearTimeout(this.timer);
      this.speaking = false;
      this.quietUntil = performance.now() + 9000;
      setTimeout(() => { if (tok === this.token) this.hud.subtitle(''); }, 600);
    };
    clearTimeout(this.timer);
    // durée de secours si la synthèse vocale ne marche pas
    this.timer = setTimeout(done, 1500 + txt.length * 80);
    if (this.enabled && 'speechSynthesis' in window) {
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(txt);
        u.lang = 'fr-FR'; if (voice) u.voice = voice;
        u.rate = 1.08; u.pitch = 0.82; u.volume = A.getSfxVolume();
        u.onend = done;
        setTimeout(() => { if (tok === this.token) speechSynthesis.speak(u); }, 160);
      } catch {}
    }
  }
}

export const randLine = (k) => Math.floor(Math.random() * (LINES[k]?.length || 1));
