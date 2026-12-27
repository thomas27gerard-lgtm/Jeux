# Totally Accurate Stunt Simulator (prototype)

Jeu coopératif en 3D dans le navigateur (Three.js + cannon-es), **de 1 à 4 joueurs**.
Vous êtes une équipe de cascadeurs de cinéma, sur un vieil aérodrome. À chaque niveau, vous préparez une cascade
en voiture, vous la tournez en une seule prise, et le caméraman prend **la photo** qui compte les points.
Plus il y a de crashs, plus ça rapporte. La réalisatrice commente (voix du navigateur + sous-titres).

Fait à partir du code de Crash-Trou (dossier `crash/`) : voitures, chariot élévateur, grue, multijoueur.

## Jouer

- **Seul** : « Jouer seul » (ou « Choisir le niveau »).
- **Sur ton PC + tes potes** : double-clic sur `Jouer-cascade.bat` (lien ngrok pour les potes, code à 4 lettres).
- En développement : `npm run serveur` dans un terminal, `npm run dev` dans un autre.

## Déroulement d'un niveau

1. **Préparation** (pas de chrono, jusqu'à « Action ! ») : à pied, on installe le décor avec les accessoires rangés devant les hangars.
   - Petits accessoires (huile, glace, nitro, cartons, barils, caméra sur pied) : **F** porter / poser, **R** tourner.
   - Structures (tremplins, dos d'âne) : **soudées au sol**, masse infinie. Seule la **grue** les déplace
     (Espace pour accrocher, **R** pour tourner la charge par pas de 15°, Espace pour lâcher : elle se soude sur une grille de 50 cm).
   - Les voitures de cascade sont bloquées jusqu'au « Action ! ».
2. **Action !** : l'hôte appuie sur **Entrée**. Les gros accessoires deviennent fixes, les engins sont garés.
3. **La prise** (pas de chrono : compte à rebours 3, 2, 1, puis la prise s'arrête quand toutes les voitures sont arrêtées, ou quand l'hôte appuie sur **Entrée** « Coupez ! ») : les cascadeurs conduisent (**ZQSD**, **Espace** frein à main, **Maj** fusée quand il y en a une).
   Une voiture de cascade sans conducteur est conduite par un **robot cascadeur** qui fonce tout droit.
   Le **caméraman** (un joueur différent à chaque niveau, 🎥 à côté de son nom) filme à pied :
   **clic droit** zoom, **clic gauche** = LA photo (une seule). La prise s'arrête 2,5 s après la photo.
   En solo, c'est la **caméra sur pied** : porte-la près de la cascade, puis **F** en voiture pour déclencher.
   Si personne ne déclenche, elle garde toute seule sa meilleure image.
4. **Coupez !** : points des crashs × multiplicateur de la photo. Défi réussi + objectif atteint = niveau suivant
   et un nouvel accessoire au hangar. Sinon, on remet le décor et on refait la prise.

## Points

Crash (selon la violence du choc), carambolage, cible touchée, saut (durée + distance), par-dessus le trou,
tonneau, salto, toupie, sur le toit, cascadeur éjecté (choc violent), baril qui explose, carton qui vole,
plaque nitro, voiture dans le trou, dos d'âne pris à grande vitesse.

La photo : voitures dans le cadre, gros plan, voiture en l'air, sur le toit, épave, cascadeur qui vole,
explosion, cartons qui volent. Rien dans le cadre = × 0,5.

## Les 12 niveaux

1. **Dos d'âne à 130** (idée de Thomas) : passer sur le dos d'âne à 130 km/h ou plus.
2. **Le grand saut** : tremplin, sauter par-dessus le trou (90 km/h mini).
3. **Toupie** : huile et glace, faire une toupie complète.
4. **Carambolage** : percuter 3 des 4 voitures garées.
5. **Le mur de cartons** : construire un mur, faire voler 12 cartons.
6. **Le tonneau** : tremplin vrille, faire un tonneau en l'air (80 km/h mini).
7. **Barils explosifs** : faire exploser 4 barils.
8. **Fusée sur le toit** : atteindre 200 km/h.
9. **Saut de voitures** : méga-tremplin, saut de 30 m par-dessus 3 voitures (110 km/h mini).
10. **Face à face** : deux voitures de cascade qui se percutent.
11. **Cascade de nuit** : lampes à porter, éjecter un cascadeur.
12. **Le grand final** : 3 voitures, 4 cibles, tout le hangar, faire exploser 2 barils, 5000 points.

Le compteur de vitesse est en bas à gauche ; les tremplins ont un panneau « MIN xx km/h ».

## Fichiers

- `src/levels.js` : l'aérodrome et les 12 niveaux (voitures, accessoires, défi, objectif, accessoire débloqué).
- `src/props.js` : les accessoires (forme, poids, effet) et leurs modèles 3D.
- `src/physics.js` : la physique (chez l'hôte), les points, les défis, les accessoires portés / soulevés.
- `src/game.js` : déroulement (préparation, action, prise, résultat), la photo, le réseau.
- `src/arena.js` : le décor (piste, hangars, tour de contrôle, clôture, arbres, écrans).
- `src/voice.js` : les répliques de la réalisatrice.

## Engins 3D

`scripts/copier-assets.mjs` reprend le chariot élévateur et la mini-grue **déjà copiés pour Crash-Trou**
(`crash/public/assets`, ou `C:\JEUX\Jeux-crash\crash\public\assets`). Rien n'est envoyé sur GitHub.
Sans eux, le jeu dessine des engins simples à la place.

## Mettre en ligne

Double-clic sur `Mettre-en-ligne-cascade.bat` : le jeu remplace Crash-Trou sur https://chantier-foret.fly.dev.
Sur le site, « Créer une partie » donne un code de 4 lettres ; les amis tapent ce code puis « Rejoindre ».

## Sur téléphone

Le jeu reconnaît tout seul un téléphone ou une tablette (écran tactile) et affiche :
- un joystick à gauche (marcher, conduire),
- la moitié droite de l'écran pour regarder autour (glisser le doigt),
- des boutons ronds qui changent selon la situation (à pied, en voiture, chariot, grue, caméraman ; gros bouton rouge pour la photo).

Le jeu se joue à l'horizontale et passe en plein écran. Pour forcer un mode : ajouter `?mobile` ou `?pc` à l'adresse.

## La carte : un circuit

Un circuit fermé autour d'un dépôt :
- au sud, la grande ligne droite (départ à l'est, le trou à l'ouest) : c'est là que se font les cascades ;
- au nord, une partie en zigzags (des murets qui dépassent d'un bord puis de l'autre) ;
- dans les coins, des pans coupés ; quelques piles de pneus sur la ligne droite ;
- au centre, le dépôt : hangars, grue, chariot élévateur, zone des accessoires, bouton rouge. Des passages dans les murets mènent du dépôt au circuit.

Les engins vont jusqu'à ~40 km/h et on court plus vite à pied (la carte est grande).

## Modes de jeu (choix sur l'écran titre)
- **Cascades** : les 12 niveaux de tournage. En multijoueur, un joueur porte l'appareil photo en main (clic gauche = la photo, clic droit = zoom). En solo, caméra sur pied.
- **Course au trou** (décor labo É.V.A.) : 50 voitures (orange / bleu, alternance au hasard), en panne ou non (pneu crevé, moteur HS, roue en moins, double volant, remorque, direction inversée). La première équipe qui met toutes ses voitures dans le trou gagne. En solo : 25 voitures orange contre la montre (record gardé).
- **Course de chars** (anneau rectangulaire) : une voiture par équipe, 2 tours, premier à 5 points. Entre les manches, chaque équipe reçoit un accessoire à son dépôt et le pose sur la piste. En solo, l'équipe bleue est un pilote automatique.

## Gloire à Lindomitus : la progression

Tout se règle dans `src/quete.js` (prix, niveaux, gains, tâches des tablettes).

- **Quête des 5 tablettes** : remplir la tâche affichée en haut à gauche, commander un rocher de la bonne taille, déterrer la tablette et la poser sur l'autel devant la statue. Chaque tablette débloque un rocher plus gros.
- **La grande prière** : les 5 tablettes posées, tout le monde prie (G) devant l'autel. Une nouvelle ère commence : gains doublés, pierre plus dure, rien n'est perdu.
- **Boutique** : 4 socles, 13 améliorations. On regarde une ligne du panneau, E achète.
- **Pépites d'or** : elles tombent de la pierre, se ramassent une à une (E, bourse), se versent dans le chariot et se vendent à la manivelle. Les déchets ne se vendent pas : la pelle les emporte dans la fosse, sinon les tas ralentissent.
- **Une seule chose en main** : les outils sont sur la table (`src/objets.js`), F pour poser. La masse s'achète après le premier rocher.
- **Moines** : on peut se taper ; à 0 de vie on ne fait plus de dégâts, prier (G) soigne. La gelée verte contamine de près : un autre moine asperge au jet d'eau (bassin quand on est seul), puis prière.
- **Rocher creusé** (`src/creux.js`) : on passe dessous une fois le bas miné, les morceaux détachés tombent.
- **Dans tous les modes** : clic molette = ping (`src/repere.js`), M = volume du son. Tab = scores (Lindomitus).
- **Sauvegarde** : dans le navigateur de celui qui crée la partie. L'écran titre permet de repartir de zéro.
