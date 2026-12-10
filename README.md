# Jeux

Jeu de tir à la première personne (FPS) dans le navigateur, fait avec [Three.js](https://threejs.org/).
Objectif final : survivre à des vagues d'ennemis, à plusieurs, en pilotant des engins de chantier.

## Avancement

1. ✅ Prototype FPS : se déplacer sur un terrain avec des obstacles
2. ⬜ Monter dans un véhicule et le conduire
3. ⬜ Vagues d'ennemis
4. ⬜ Multijoueur
5. ⬜ Finitions et mise en ligne

## Lancer le jeu sur son PC

1. Installer **Node.js** (version LTS) : https://nodejs.org
2. Récupérer le projet (`git clone` ou bouton vert **Code → Download ZIP** sur GitHub, puis dézipper)
3. Ouvrir un terminal dans le dossier du projet et taper :
   ```
   npm install
   npm run dev
   ```
4. Le jeu s'ouvre dans le navigateur sur http://localhost:5173
   (pour arrêter : `Ctrl + C` dans le terminal)

## Commandes

| Touche | Action |
| --- | --- |
| Z Q S D (ou W A S D, ou flèches) | se déplacer |
| Souris | regarder |
| Espace | sauter |
| Maj | courir |
| Échap | pause |

## Organisation des dossiers

- `client/` : le jeu dans le navigateur (Vite + Three.js)
  - `src/main.js` : démarrage, rendu, boucle de jeu
  - `src/world.js` : terrain, lumière, obstacles
  - `src/player.js` : déplacements du joueur et collisions (réglages en haut du fichier)
- `server/` : futur serveur multijoueur (étape 4)
