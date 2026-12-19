// La réalisatrice : la voix du plateau qui commente vos cascades.
// Voix de synthèse du navigateur (français) + sous-titres.
import * as A from './audio.js';

export const LINES = {
  bienvenue: ['Bienvenue sur le plateau, les cascadeurs. Ici on ne fait pas du cinéma, on fait des dégâts. Plus ça casse, plus ça paie.'],
  l0: ['Niveau un. Un dos d\'âne, cent trente kilomètres heure. Pour la science.'],
  l1: ['Niveau deux. Le grand saut. Le trou ne se sautera pas tout seul.'],
  l2: ['Niveau trois. De l\'huile, de la glace. Je veux voir la voiture tourner comme une toupie.'],
  l3: ['Niveau quatre. Carambolage. Les voitures garées ne sont pas assurées. Parfait.'],
  l4: ['Niveau cinq. Un mur de cartons. Construisez-le bien, détruisez-le mieux.'],
  l5: ['Niveau six. Le tremplin vrille. La voiture va tourner en l\'air. Vous aussi.'],
  l6: ['Niveau sept. Des barils explosifs. Le service juridique a dit non. Moi j\'ai dit oui.'],
  l7: ['Niveau huit. Une fusée sur le toit. Je n\'ai aucune question.'],
  l8: ['Niveau neuf. Sauter par-dessus trois voitures. La quatrième, c\'est vous.'],
  l9: ['Niveau dix. Double cascade. Deux voitures, un seul trou.'],
  l10: ['Niveau onze. Tournage de nuit. Le cascadeur doit sortir de la voiture. Pas par la portière.'],
  l11: ['Niveau douze. Le grand final. Tout le hangar. Faites-moi pleurer de joie.'],
  prep: ['Installez le décor. Quand c\'est prêt, appuyez sur Entrée, et on tourne.'],
  action: ['Moteur. Ça tourne. Action !'],
  coupez: ['Coupez ! On regarde la photo.', 'Coupez ! C\'est dans la boîte.', 'Coupez ! Quelqu\'un a vu où est allée la voiture ?'],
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
  pousse: ['Seul, on ne pousse rien. Appelez un collègue. Ou prenez le chariot élévateur.'],
  lourd: ['Trop lourd pour vos petits bras. Le chariot élévateur, la grue, ou poussez à deux.'],
  fin: ['Tous les niveaux sont tournés. Vous êtes les meilleurs cascadeurs du pays. On recommence ?'],
};

// répliques importantes : elles passent toujours (elles coupent les autres)
const IMPORTANT = new Set(['bienvenue', ...Array.from({ length: 12 }, (_, i) => 'l' + i), 'action', 'coupez', 'reussi', 'rejete', 'fin', 'reset']);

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
