// É.V.A. (Évaluatrice de Véhicules Automatisée) : la voix du labo qui commente vos essais.
// Voix de synthèse du navigateur (français) + sous-titres.
import * as A from './audio.js';

export const LINES = {
  bienvenue: ['Bienvenue au Centre d\'Essais. Vous êtes des mannequins de crash test. Votre mission : mettre la voiture dans le trou. Votre survie n\'est pas un critère d\'évaluation.'],
  attente: ['Quand vous serez prêts, l\'hôte lance les essais. Je ne suis pas pressée. Je suis éternelle.'],
  l0: ['Essai numéro un. Une voiture. Un trou. Même un mannequin peut y arriver. Statistiquement.'],
  l1: ['Essai numéro deux. Deux voitures. Le trou, lui, n\'a pas grandi. Coopérez. C\'est le mot que les humains utilisent.'],
  l2: ['Essai numéro trois. Ce véhicule s\'est garé au fond d\'une impasse. Sa marche arrière est en panne. Comme sa dignité. Poussez.'],
  l3: ['Essai numéro quatre. Une voiture sans freins et une voiture sans moteur. Ensemble, elles forment presque une voiture.'],
  l4: ['Essai numéro cinq. Direction inversée. Gauche, c\'est droite. Droite, c\'est gauche. Bon courage. C\'est surtout pour moi que je le dis.'],
  voiture: ['Véhicule détruit. Excellent. Le contribuable vous remercie.', 'Impact enregistré. Les capteurs indiquent : beaucoup.', 'Dans le trou. Je le note dans votre dossier, à la rubrique : rares réussites.', 'Magnifique chute. Les caméras ont tout filmé. Je la regarderai souvent.'],
  reussi: ['Essai réussi. Préparation du véhicule suivant. Ne touchez à rien. Surtout vous.', 'Essai validé. Vous progressez. C\'est inquiétant.'],
  tombe: ['Un mannequin est tombé dans le trou. Il ne compte pas comme une voiture.', 'Ce n\'est pas vous qu\'on voulait dans le trou.', 'Chute de mannequin enregistrée. Remplacement en cours. Vous êtes remplaçable.'],
  ecrase: ['Collision mannequin contre véhicule. Données précieuses. Merci de votre sacrifice.', 'Mannequin percuté. Vous êtes faits pour ça, au fond.', 'Il a été renversé. Les autres, notez bien la trajectoire.'],
  klaxon: ['Le klaxon n\'accélère pas le processus.', 'Oui. Nous avons entendu. Tout le monde a entendu.'],
  trente: ['Trente secondes. Je dis ça pour l\'ambiance.'],
  dix: ['Dix secondes.'],
  temps: ['Temps écoulé. Je note : décevant. On recommence.', 'Fin du temps imparti. Le trou est toujours vide. Comme vos têtes. On recommence.'],
  retourne: ['Véhicule remis sur ses roues. Pénalité de cinq secondes. Je l\'ajoute avec plaisir.'],
  pousse: ['Ce véhicule ne démarrera pas. Poussez-le. Avec vos petits bras.'],
  fin: ['Protocole terminé. Tous les véhicules sont détruits. Vous avez été des mannequins exemplaires. Retournez dans le placard. Le protocole recommence.'],
};

let voice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  const vs = speechSynthesis.getVoices().filter((v) => v.lang?.toLowerCase().startsWith('fr'));
  // on préfère une voix féminine si le système en a une
  voice = vs.find((v) => /julie|hortense|denise|amelie|amélie|marie|audrey|female|femme|google/i.test(v.name)) || vs[0] || null;
}
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

export class Voice {
  constructor(hud) { this.hud = hud; this.speaking = false; this.queue = []; this.cool = {}; this.enabled = true; }

  // k : clé de LINES, i : numéro de la réplique (choisi par celui qui déclenche, pour que tout le monde entende la même)
  say(k, i = 0, name = '') {
    const arr = LINES[k]; if (!arr) return;
    let txt = arr[i % arr.length];
    if (name && (k === 'tombe' || k === 'ecrase')) txt = `${name}. ${txt}`;
    if (this.queue.length > 1) this.queue.shift(); // on ne garde que les plus récentes
    this.queue.push(txt);
    if (!this.speaking) this.next();
  }

  next() {
    const txt = this.queue.shift();
    if (!txt) { this.speaking = false; this.hud.subtitle(''); return; }
    this.speaking = true;
    A.evaBip();
    this.hud.subtitle(txt);
    let fired = false;
    const done = () => { if (fired) return; fired = true; clearTimeout(this.timer); setTimeout(() => this.next(), 350); };
    // durée de secours si la synthèse vocale ne marche pas
    this.timer = setTimeout(done, 1500 + txt.length * 80);
    if (this.enabled && 'speechSynthesis' in window) {
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(txt);
        u.lang = 'fr-FR'; if (voice) u.voice = voice;
        u.rate = 1.04; u.pitch = 0.82; u.volume = 1;
        u.onend = done;
        setTimeout(() => speechSynthesis.speak(u), 160);
      } catch {}
    }
  }
}

export const randLine = (k) => Math.floor(Math.random() * (LINES[k]?.length || 1));
