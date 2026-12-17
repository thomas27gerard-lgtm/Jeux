# Barbouille ! (prototype)

Jeu de peinture en 3D dans le navigateur (Three.js), **à 2** (1 contre 1) ou jusqu'à 4 (2 contre 2).
Une manche dure **2 minutes** sur une petite place : l'équipe qui a recouvert le plus de sol de sa couleur gagne.

## Jouer

- **Sur ton PC + ton pote sur Internet** : double-clic sur `Jouer-barbouille.bat`.
  Il récupère la dernière version, lance le jeu sur http://localhost:8788 et ouvre le lien ngrok
  (https://scarcity-oversized-primarily.ngrok-free.dev) pour ton pote. Toi : « Créer une partie »,
  tu lui donnes le code à 4 lettres (ou le lien), il clique « Rejoindre ».
- **Seul** : « S'entraîner contre un robot ».
- En développement : `npm run serveur` dans un terminal, `npm run dev` dans un autre.
- En ligne (Fly.io) : `Mettre-en-ligne-barbouille.bat` crée le site https://barbouille-jeu.fly.dev (une fois) et y envoie la dernière version.
- Aperçu solo (contre le robot) : https://claude.ai/artifact/RPUgRTkYA5HmxzwrXGcy3k

## Les règles

- **Clic gauche** : peindre (pistolet) ou rouler (rouleau, touche 2). Avec le rouleau, un clic fait un coup
  de rouleau en éventail, et garder appuyé peint une bande au sol (et écrase l'adversaire !).
- **Maj (maintenir)** : plonger dans l'encre. Dans **ta** couleur tu nages très vite, tu es presque invisible,
  tu recharges ton encre et ta vie, et tu **grimpes aux murs** que tu as peints (la tour et les murs ne se
  montent que comme ça). Dans la couleur adverse, tu es ralenti et tu perds de la vie.
- **Clic droit ou E** : bombe d'encre (coûte la moitié du réservoir, rebondit puis explose).
- Le réservoir dans ton dos et l'anneau autour du viseur montrent ton encre.
- 3 à 4 gouttes pour « barbouiller » l'adversaire : il explose dans ta couleur et revient 3 s plus tard
  en super saut sur sa base.
- Seul le sol compte (pas les murs). La barre en haut montre qui mène, les pourcentages sont révélés à la fin.

## Fichiers

- `src/paint.js` : la peinture. Chaque face de la carte a son rectangle dans une grande texture ;
  la carte graphique y dessine les éclaboussures (formes organiques + gouttelettes). Une grille de 4 cases
  par mètre sert au score et à savoir sur quelle couleur on marche.
- `src/level.js` : la carte (blocs, rampes, collisions).
- `src/character.js`, `src/avatar.js` : déplacement, nage, escalade, armes ; le personnage « goutte ».
- `src/game.js` : projectiles, dégâts, manche de 2 min, réseau. `src/bot.js` : le robot d'entraînement.
- `src/audio.js` : tous les sons et la musique sont fabriqués à la volée (pas de fichiers).
- `server/server.js` : serveur de parties (codes à 4 lettres, reconnexion).
