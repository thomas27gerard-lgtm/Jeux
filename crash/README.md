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

- À pied : **ZQSD** marcher, **Maj** courir, **Espace** sauter, **E** monter / descendre.
  Marcher contre une voiture la **pousse** (plus on est nombreux, plus ça avance).
- En voiture (conducteur) : **ZQSD** conduire, **Espace** frein à main, **H** ou **clic** klaxon,
  **R** remettre sur roues (+5 s de pénalité), **C** caméra extérieure.
- Le premier qui monte conduit, les suivants sont passagers.
- L'hôte lance les essais avec **Entrée**.

## Les essais

1. **Calibrage** : une voiture, un trou.
2. **Duo** : deux voitures, il faut deux conducteurs.
3. **Cul-de-sac** : voiture garée au fond d'une impasse, **sans marche arrière** : il faut la sortir en poussant.
4. **Sans freins, sans moteur** : une voiture sans freins, une autre sans moteur (à pousser ou à percuter).
5. **Tremplin** : le trou est entouré d'un muret, il faut sauter depuis le tremplin… avec la **direction inversée**.

Les pannes sont bien signalées : panneau rouge au-dessus de la voiture, feux de détresse, fumée.

## Fichiers

- `src/levels.js` : le labo et les 5 essais (tout est décrit avec des boîtes : facile à modifier).
- `src/physics.js` : la physique (chez l'hôte) : voitures à suspension, poussées, pannes.
- `src/carmesh.js` : la voiture affichée (roues qui braquent et tournent, suspension, volant, feux, cibles).
- `src/player.js`, `src/dummy.js` : le mannequin (vue à la 1re personne, et ce que voient les autres).
- `src/arena.js` : décor (caméras sur trépied qui suivent les voitures, projecteurs, écran géant, É.V.A.).
- `src/voice.js` : les répliques d'É.V.A. `src/audio.js` : tous les sons (fabriqués à la volée).
- `src/game.js` : déroulement des essais, chrono, réseau. `server/server.js` : serveur de parties (codes).
