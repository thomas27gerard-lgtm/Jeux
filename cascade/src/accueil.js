// L'accueil du site : la liste des jeux, avec l'image de leur carte (public/accueil/) et leurs textes.
// « page » : un jeu qui a sa propre page (il n'utilise pas la salle d'attente d'ici).
export const JEUX = [
  { id: 'jeu-chateau', nom: 'Le jeu du château', img: './accueil/jeu-chateau.webp', page: './chateau/', nouveau: true, joueurs: '1 à 6 joueurs, sur PC',
    court: 'Des petits niveaux : cassez les tours, puis le château. Les deux premiers sont ouverts.' },
  { id: 'tour', nom: 'Démolition à 6', img: './accueil/tour.webp', page: './tour/', nouveau: true, joueurs: '1 à 6 joueurs, sur PC',
    court: 'Foncez en voiture dans une tour géante, puis poussez tous les gravats dans le trou.' },
  { id: 'chateau', nom: 'Spécial château', img: './accueil/chateau.webp', page: './tour/?niveau=chateau', or: true, joueurs: '1 à 6 joueurs, sur PC',
    court: 'Rasez les tours, défoncez la porte et renversez le roi.' },
  { id: 'fossile', nom: 'Gloire à Lindomitus', img: './accueil/fossile.webp', joueurs: '1 à 4 joueurs, en équipe',
    court: 'Cassez le rocher suspendu dans la cathédrale et sortez ses trésors.',
    texte: 'Des moines, une cathédrale et un énorme rocher pendu à une pince. Cassez-le, sortez les trésors, vendez vos trouvailles pour de meilleurs outils et réunissez les cinq tablettes.',
    touches: [['ZQSD', 'marcher'], ['Clic gauche', 'utiliser l\'outil'], ['1 à 5', 'changer d\'outil'], ['E', 'acheter, ramasser'], ['G', 'prier']] },
  { id: 'cascade', nom: 'Cascades', img: './accueil/cascade.webp', joueurs: '1 à 4 joueurs, en équipe',
    court: 'Préparez une cascade, crashez tout et réussissez la photo.',
    texte: 'Une équipe de cascadeurs prépare le plateau, puis lance les voitures. Seul ce qu\'on voit sur la photo rapporte des points. 15 niveaux.',
    touches: [['ZQSD', 'marcher, conduire'], ['F', 'porter un accessoire'], ['E', 'monter, descendre'], ['Clic gauche', 'photo, ou clap pour lancer la prise']] },
  { id: 'coop', nom: 'Crash-Trou coop', img: './accueil/coop.webp', joueurs: '1 à 4 joueurs, en équipe',
    court: 'Toutes les voitures dans le trou, même celles en panne.',
    texte: 'Des mannequins de crash-test doivent amener toutes les voitures dans la fosse : moteur en panne, roue en moins, direction inversée, sol gelé… 21 essais de plus en plus durs.',
    touches: [['ZQSD', 'marcher, conduire'], ['E', 'monter, descendre'], ['F', 'porter un objet'], ['R', 'remettre sur ses roues']] },
  { id: 'trou', nom: 'Course au trou', img: './accueil/trou.webp', joueurs: '1 à 4 joueurs, 2 équipes',
    court: '50 voitures mélangées : mettez les vôtres au trou avant les autres.',
    texte: 'Orange contre bleu. 50 voitures sont garées en vrac, et chaque équipe doit mettre les siennes dans la fosse la première. Certaines sont en panne, d\'autres sont très bizarres.',
    touches: [['ZQSD', 'marcher, conduire'], ['E', 'monter, descendre'], ['R', 'remettre sur ses roues']] },
  { id: 'chars', nom: 'Course de chars', img: './accueil/chars.webp', joueurs: '1 à 4 joueurs, 2 équipes',
    court: 'Deux tours de piste, puis chacun pose un piège pour la manche d\'après.',
    texte: 'Une voiture par équipe, des manches de deux tours. Entre les manches, chaque équipe pose un accessoire sur la piste : tremplin, huile, glace, barils… Le type de voiture change à chaque manche.',
    touches: [['ZQSD', 'marcher, conduire'], ['E', 'monter, descendre'], ['F', 'porter un accessoire'], ['R', 'remettre sur ses roues']] },
  { id: 'tank', nom: 'Tank contre la police', img: './accueil/tank.webp', joueurs: '1 à 4 joueurs, même tank',
    court: 'Un seul tank pour toute l\'équipe, et la police qui arrive de partout.',
    texte: 'Pilote, canonnier, mitrailleur et mécano dans le même tank, en pleine nuit dans les champs. Tenez face aux vagues de voitures de police.',
    touches: [['ZQSD', 'rouler'], ['Souris', 'viser'], ['Clic gauche', 'tirer, réparer'], ['Tab', 'changer de poste']] },
];
export const jeu = (id) => JEUX.find((j) => j.id === id);

export const carte = (j) => {
  const dedans = `<img src="${j.img}" alt="" width="1280" height="720"><span class="ac-txt"><b>${j.nom}${j.or ? ' <i>Niveau spécial</i>' : j.nouveau ? ' <i>Nouveau</i>' : ''}</b><span>${j.court}</span><small>${j.joueurs}</small></span>`;
  return j.page ? `<a class="ac-carte${j.or ? ' ac-or' : ''}" id="lien-${j.id}" href="${j.page}">${dedans}</a>` : `<button class="ac-carte" data-gm="${j.id}">${dedans}</button>`;
};
// en salle d'attente, l'hôte peut encore changer de jeu
export const vignette = (j) => `<button data-gm="${j.id}"><img src="${j.img}" alt="">${j.nom}</button>`;
