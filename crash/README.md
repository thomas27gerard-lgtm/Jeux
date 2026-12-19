# Crash-Trou (prototype)

Jeu coopératif en 3D dans le navigateur (Three.js + cannon-es), **de 1 à 4 joueurs**.
Vous êtes des **mannequins de crash test** dans un labo d'essais. À chaque essai, il faut mettre
la ou les voitures dans **le grand trou** (à gauche) avant la fin du chrono.
É.V.A., l'IA du labo, commente vos exploits (voix de synthèse du navigateur + sous-titres).

## Jouer

- **En ligne** : https://chantier-foret.fly.dev → « Créer une partie », envoie le code à 4 lettres (ou le lien).
- **Seul** : « Jouer seul ».
- **Sur ton PC + tes potes** : double-clic sur `Jouer-crash.bat` (lien ngrok pour les potes).
- Mettre à jour le site : double-clic sur `Mettre-en-ligne-crash.bat` (remplace Barbouille sur chantier-foret).
- En développement : `npm run serveur` dans un terminal, `npm run dev` dans un autre.

## Commandes

Les commandes utiles s'affichent en bas à droite de l'écran, avec des icônes.

- À pied : **ZQSD** marcher, **Maj** courir, **Espace** sauter, **E** monter / descendre, **F** prendre / poser une lampe.
  Marcher contre une voiture la **pousse**, mais il faut être **au moins 2** pour qu'elle bouge.
  À **3** ou **4**, elle part beaucoup plus vite.
- **Bouton rouge** dans la salle (près de la salle de contrôle) : **E** pour recommencer l'essai si vous êtes coincés.
- En voiture (conducteur) : **Z** accélérer, **S** freiner puis reculer, **Q D** tourner, **Espace** frein à main, **H** ou **clic** klaxon,
  **R** remettre sur roues (+5 s de pénalité), **C** caméra extérieure.
  Boîte automatique 4 vitesses (rapport et compte-tours en bas à gauche).
  Les chocs abîment la voiture : capot, vitres, phares, et le moteur perd de la puissance.
- Chariot élévateur : **clic gauche / droit** monter / descendre les fourches, **X** basculer.
- Mini-grue : **X** sortir les pieds. Ensuite **Q D** tourner, **Z S** lever la flèche,
  **clic gauche / droit** remonter / descendre le crochet, **Espace** accrocher / lâcher.
- **F5** en jeu (solo, ou l'hôte en multi) : menu pour sauter à n'importe quel essai.
- **Mode boucle** (écran titre, ou F5 pour l'hôte) : manches d'1 minute. Chaque manche ajoute une voiture (couleur et « Manche N » au-dessus),
  et toutes les voitures d'avant rejouent leur trajet exact (position et vitesse) tant que rien ne les touche ; un choc les libère. Elles gardent leurs dégâts.
  L'état de chaque voiture est écrit au-dessus d'elle. Les mannequins fantômes rejouent aussi, et on peut les écraser.
  Obstacles simples posés au début, événements obligatoires de temps en temps (glace, nuit, laser, sans freins…), carte « manche suivante » (Entrée) dès la manche 3.
  Usure : moteur HS (pousser à 2), puis roue arrachée (seule la grue la porte). Objectif : 15 voitures dans le trou à la fin d'une même manche, 20 manches max. Record gardé dans le navigateur.
  Entre les manches, on vote pour une carte : grue, +30 s, lance-roquettes (clic gauche à pied), mines (G), gros bras, blindage, moteur gonflé, garage, glace ou nuit (avec récompense).
- **Mode test** (écran titre) : en solo, choisis n'importe quel essai, sans chrono. En jeu, **N** / **P** passent à l'essai suivant / précédent.
- Le premier qui monte conduit, les suivants sont passagers. L'hôte lance les essais avec **Entrée**.

## Les essais

1. **Calibrage** : une voiture, un trou.
2. **Duo** : deux voitures, il faut deux conducteurs.
3. **Auto-école** : voiture à double commande, le conducteur a les pédales et le passager avant a le volant.
4. **Cul-de-sac** : pas de marche arrière, il faut sortir la voiture en poussant à deux.
5. **Sans freins, sans moteur** : une voiture sans freins, une autre sans moteur.
6. **Zone interdite** : les mannequins ne peuvent pas entrer dans la zone rouge (ils sont éjectés).
   Il faut lancer la voiture pour qu'elle finisse dans le trou sur son élan, comme au golf.
7. **Roues bloquées** : la voiture ne roule plus, on la porte avec le chariot élévateur.
8. **Panne de courant** : tout est éteint, les phares éclairent mal, il faut porter les lampes pour trouver le trou.
9. **La mini-grue** : le trou est entouré d'un mur, on passe la voiture par-dessus avec la mini-grue.
10. **Tremplin** : direction inversée, zone interdite et tremplin.
11. **Poussée générale** : deux voitures sans moteur, tout le monde pousse.
12. **Patinoire** : sol en glace, la voiture patine.
13. **Grue à l'aveugle** : le grutier a un écran noir (juste quelques instruments), les autres le guident à la voix.
14. **La remorque** : la voiture tire une remorque, les deux doivent finir dans le trou.
15. **Golf de nuit** : noir + zone interdite.
16. **Auto-école sur glace**.
17. **Grue aveugle, zone interdite** : la grue ne doit pas entrer dans la zone rouge.
18. **Poussée dans le noir** : deux voitures sans moteur, sans lumière.
19. **Grue aveugle dans le noir**.
20. **Le trou dans le mur** : le trou est une fenêtre en hauteur dans un mur, il faut sauter depuis le tremplin à pleine vitesse.

Les pannes sont bien signalées : panneau rouge au-dessus de la voiture, feux de détresse, fumée.

## Engins 3D

Le chariot et la mini-grue viennent des packs achetés (dossier `C:\JEUX\JEUX tower defense`).
`scripts/copier-assets.mjs` copie **seulement** ces 2 modèles et 2 sons dans `public/assets/`
(jamais envoyé sur GitHub). Sans eux, le jeu dessine des engins simples à la place.

## Fichiers

- `src/levels.js` : le labo et les 20 essais (tout est décrit avec des boîtes : facile à modifier).
- `src/physics.js` : la physique (chez l'hôte) : voitures à suspension, poussées, pannes.
- `src/enginmesh.js`, `src/assets.js` : chariot élévateur et mini-grue (modèles 3D ou dessinés).
- `src/carmesh.js` : la voiture affichée (roues qui braquent et tournent, suspension, volant, feux, cibles).
- `src/player.js`, `src/dummy.js` : le mannequin (vue à la 1re personne, et ce que voient les autres).
- `src/arena.js` : décor (caméras sur trépied qui suivent les voitures, projecteurs, écran géant, É.V.A.).
- `src/voice.js` : les répliques d'É.V.A. `src/audio.js` : tous les sons (fabriqués à la volée).
- `src/game.js` : déroulement des essais, chrono, réseau. `server/server.js` : serveur de parties (codes).

## Crash-Duel (Orange contre Bleu)

Bouton « Crash-Duel » sur l'écran titre (solo contre un robot) ou F5 → Crash-Duel (en ligne : les joueurs 1 et 3 sont Orange, 2 et 4 sont Bleu).

- Long parcours (184 m) : départ côte à côte à un bout, le trou tout au bout. Muret avec tremplin, bloc de béton traversé par deux tunnels dans le noir complet, zone laser (interdite à pied, les voitures passent), barrières avant le trou.
- Manche 1 : une voiture par équipe. Dès la manche 2 : deux. Pas de chrono : la première équipe qui a mis toutes ses voitures dans le trou gagne la manche. Premier à 3 manches.
- On ne peut pas monter dans la voiture adverse ni la pousser, mais on peut la percuter. Voitures neuves à chaque manche. Pas de touche R pour remettre la voiture sur ses roues.
- Dégâts en 4 paliers au-dessus de chaque voiture : NEUVE, ABÎMÉE, MOTEUR HS (il faut pousser), ÉPAVE (grue ou chariot élévateur, toujours disponibles au milieu ; eux ne se cassent jamais).
- Caisses « ? » (4, elles reviennent après 25 s) : un objet par joueur, touche **G**. Roquette, mine, rayon de glace, klaxon IEM, nitro, laser orbital, sniper (clic droit pour la lunette, crève un pneu : la voiture tire d'un côté et perd de la puissance). L'équipe qui est menée reçoit de meilleurs objets.
- Maj : sprinter.
