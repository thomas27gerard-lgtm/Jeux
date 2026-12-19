// É.V.A. (Évaluatrice de Véhicules Automatisée) : la voix du labo qui commente vos essais.
// Voix de synthèse du navigateur (français) + sous-titres.
import * as A from './audio.js';

export const LINES = {
  bienvenue: ['Bienvenue au Centre d\'Essais. Vous êtes des mannequins. Mettez les voitures dans le trou. Votre survie n\'est pas un critère.'],
  l0: ['Essai un. Une voiture, un trou. Même un mannequin peut y arriver.'],
  l1: ['Essai deux. Deux voitures. Le trou n\'a pas grandi.'],
  l2: ['Essai trois. Auto-école. Un mannequin aux pédales, un mannequin au volant. Comme un vieux couple.'],
  l3: ['Essai quatre. Pas de marche arrière. Poussez. À deux, de préférence.'],
  l4: ['Essai cinq. Une sans freins, une sans moteur. Ensemble, presque une voiture.'],
  l5: ['Essai six. Zone interdite aux mannequins. La voiture finira le trajet seule.'],
  l6: ['Essai sept. Roues bloquées. Le chariot élévateur est à votre disposition.'],
  l7: ['Essai huit. Coupure de courant. Ce n\'est pas une panne. C\'est une expérience.'],
  l8: ['Essai neuf. Un mur autour du trou. Il y a une grue. Je ne dis rien de plus.'],
  l9: ['Essai dix. Direction inversée et tremplin. Bonne chance. Surtout à la voiture.'],
  l10: ['Essai onze. Pas de moteur. Vous êtes le moteur.'],
  l11: ['Essai douze. Sol en glace. Les freins sont décoratifs.'],
  l12: ['Essai treize. Le grutier ne voit rien. Les autres, décrivez. Avec précision, si possible.'],
  l13: ['Essai quatorze. Une remorque. Elle suit. En théorie.'],
  l14: ['Essai quinze. Golf, de nuit. Le laser, lui, voit très bien.'],
  l15: ['Essai seize. Auto-école sur glace. J\'ai prévenu votre assurance.'],
  l16: ['Essai dix-sept. Grutier aveugle, zone interdite. Je prépare le laser.'],
  l17: ['Essai dix-huit. Pas de moteur, pas de lumière. Pas de chance.'],
  l18: ['Essai dix-neuf. Noir complet, grutier aveugle. Ma préférée.'],
  l19: ['Essai vingt. Le trou est dans le mur. Ne me demandez pas qui l\'a construit.'],
  voiture: ['Impact enregistré. Les capteurs indiquent : beaucoup.', 'Véhicule détruit. Excellent.', 'Magnifique chute. Je la regarderai souvent.'],
  reussi: ['Essai validé. Vous progressez. C\'est inquiétant.', 'Essai réussi. Ne touchez à rien.', 'Validé. Je suis presque fière.'],
  tombe: ['Ce n\'est pas vous qu\'on voulait dans le trou.', 'Un mannequin dans le trou. Il ne compte pas.'],
  ecrase: ['Mannequin percuté. Données précieuses.', 'Collision enregistrée. Merci de votre sacrifice.'],
  zone: ['Zone interdite. Le laser a fait son travail.', 'Les mannequins n\'entrent pas ici. La voiture, oui.', 'Mannequin carbonisé. On en a d\'autres.'],
  klaxon: ['Le klaxon n\'accélère pas le processus.'],
  trente: ['Trente secondes.'],
  temps: ['Temps écoulé. Décevant. On recommence.', 'Fin du temps. Le trou est toujours vide. On recommence.'],
  reset: ['Réinitialisation de l\'essai. J\'ai tout noté.', 'On efface tout. Sauf vos erreurs, qui restent dans mon dossier.'],
  retourne: ['Véhicule remis sur ses roues. Cinq secondes de pénalité.'],
  pousse: ['Seul, on ne pousse rien. Appelez un collègue.'],
  duel: ['Crash-Duel. Équipe orange contre équipe bleue. Mettez vos voitures dans le trou avant l\'autre équipe. Les caisses contiennent des objets. Pas toujours légaux.'],
  duelmanche: ['Manche suivante. Voitures neuves. Rancunes intactes.', 'Nouvelle manche. Le terrain a changé. Pas vous.', 'Manche suivante. Deux voitures par équipe. Deux fois plus de dégâts.'],
  duelpremier: ['Manche gagnée. L\'autre équipe regarde.', 'Toutes les voitures sont dans le trou. Manche terminée.', 'Manche gagnée. Les perdants recevront de meilleurs objets. Par pitié.'],
  duelfin: ['Fin du duel. Les perdants nettoieront le trou.', 'Duel terminé. Je transmets les résultats à vos familles.'],
  pneu: ['Pneu crevé. Excellent tir. Je n\'ai rien vu.', 'Un pneu en moins. La voiture va tirer d\'un côté. Comme vous.'],
  objet: ['{n}.', 'Objet utilisé : {n}.', '{n}. Le labo décline toute responsabilité.'],
  boucle: ['Mode boucle. Chaque manche sera rejouée. Vos erreurs aussi. Objectif : quinze voitures dans le trou.'],
  manche: ['Nouvelle manche. Les voitures précédentes refont exactement ce que vous avez fait. Désolée.', 'Manche suivante. Vos anciennes voitures reviennent. Elles n\'ont rien appris.', 'Nouvelle voiture. Les autres rejouent leur trajet. Évitez-les. Ou pas.'],
  pause: ['Il reste du temps. Cette pause sera déduite de votre salaire.', 'Voiture dans le trou. Vous devez attendre la minute entière. Cette pause sera déduite de votre salaire.'],
  bilan: ['Ahaha. Vous êtes nuls. Vous n\'avez mis que {n} sur quinze.', 'Fin de la manche. {n} sur quinze. Mes capteurs rient.', '{n} dans le trou, sur quinze. Je note : décevant.'],
  ev: ['Événement obligatoire : {n}. Vous n\'avez pas le choix.', 'Nouvelle contrainte : {n}. C\'est pour la science.'],
  fantome: ['Vous avez écrasé votre ancien vous. C\'est très sain.', 'Mannequin fantôme percuté. Il ne portera pas plainte.'],
  choix: ['Choisissez une carte. Je déconseille toutes les options.', 'Votez pour la suite. La démocratie, ça aussi c\'est un test.'],
  bouclewin: ['Quinze voitures dans le trou. Objectif atteint. Je suis presque émue.'],
  bouclefin: ['Vingt manches. Fin de la boucle. Le trou n\'est pas assez plein.'],
  moteurmort: ['Moteur hors service. Poussez. À deux.', 'Ce moteur vient de nous quitter. Poussez-le.'],
  epave: ['Roue arrachée. Cette voiture est une épave. Il faut la grue.', 'Épave enregistrée. Seule la grue peut encore la bouger.'],
  fin: ['Protocole terminé. Vous avez été des mannequins exemplaires. On recommence depuis le début.'],
};

// répliques importantes : elles passent toujours (elles coupent les autres)
const IMPORTANT = new Set(['duel', 'duelfin', 'boucle', 'manche', 'bilan', 'bouclewin', 'bouclefin', 'pause', 'epave', 'ev', 'bienvenue', ...Array.from({ length: 20 }, (_, i) => 'l' + i), 'reussi', 'temps', 'fin', 'reset']);

let voice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  const vs = speechSynthesis.getVoices().filter((v) => v.lang?.toLowerCase().startsWith('fr'));
  // on préfère une voix féminine si le système en a une
  voice = vs.find((v) => /julie|hortense|denise|amelie|amélie|marie|audrey|female|femme|google/i.test(v.name)) || vs[0] || null;
}
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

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
        u.rate = 1.08; u.pitch = 0.82; u.volume = 1;
        u.onend = done;
        setTimeout(() => { if (tok === this.token) speechSynthesis.speak(u); }, 160);
      } catch {}
    }
  }
}

export const randLine = (k) => Math.floor(Math.random() * (LINES[k]?.length || 1));
