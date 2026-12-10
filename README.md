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

## Assets sous licence (modèles 3D et sons)

Les packs achetés (Construction, Heavy Machinery, Industrial Sound FX) ne sont **pas** dans ce dépôt (il est public).
Ils doivent être rangés à côté du dépôt :

```
C:\JEUX\Asset 3D\Construction_glb\...
C:\JEUX\Asset 3D\Heavy_Machinery_glb\...
C:\JEUX\Sound\Industrial_Sound_FX\...
C:\JEUX\Jeux   ← ce dépôt
```

`npm run dev` lance d'abord `scripts/copy-assets.mjs`, qui copie seulement les fichiers utilisés dans
`client/public/assets` (dossier ignoré par git). Autre emplacement : variable d'environnement `JEUX_ASSETS_DIR`.

## Scène de test : chantier de nuit

- **E** près d'un engin : monter / descendre.
- Bulldozer : Z/S avancer/reculer, Q/D tourner (même sur place), R/F lame.
- Rouleau : Z/S, Q/D (châssis articulé, rouleaux qui tournent).
- Grue : Q/D flèche, Z/S chariot, R/F crochet, Espace accrocher/lâcher un bloc ou une palette. Les blocs s'alignent sur une grille et s'empilent.
- Porte-conteneurs (bleu) : R/F flèche, T/G télescope, Espace prendre/poser un conteneur.
- Brise-roche : R/F bras, Espace (maintenu) taper sur les rochers violets pour récolter des pierres.
- Camion benne : passer près des pierres pour les charger, Espace pour vider dans le cercle orange de la fabrique (3 pierres = 1 bloc).
- X : couper/démarrer le moteur. Souris : caméra, molette : zoom.

### Vagues d'ennemis

- Phase de préparation (2 min, puis 75 s) : on place les blocs pour protéger l'arène. Entrée pour lancer la vague tout de suite.
- Les créatures sortent de la forêt et entrent par les 4 portes. Elles escaladent un bloc seul, mais un mur de 2 blocs les force à faire le tour.
- Clouteuse : clic gauche, 40 clous, R pour recharger. Un clou dans la tête compte triple.
- Chaque vague repoussée fait gagner un étage à la grue.
