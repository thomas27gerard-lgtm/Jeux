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

## Jouer à 2

1. Double-clique sur `scripts/jouer-a-2.bat` (la première fois, il installe l'outil de partage « cloudflared »).
2. Une adresse qui finit par `.trycloudflare.com` s'affiche : envoie-la à ton ami, il l'ouvre dans son navigateur.
3. Pour arrêter : ferme les deux fenêtres noires. L'adresse ne marche plus (elle change à chaque fois).

### Le site en ligne (même quand le PC est éteint)

Le jeu est hébergé sur Fly.io : https://chantier-foret.fly.dev. On clique sur « Créer une partie », un code de 4 lettres s'affiche en haut à droite, l'ami va sur la même adresse et tape ce code.

Pour envoyer une nouvelle version : double-clique sur `scripts/mettre-en-ligne.bat`. Le jeu est construit sur le PC (avec les modèles 3D et les sons, qui ne vont jamais sur GitHub), puis envoyé directement à Fly.io. Le serveur tourne en `MODE=en-ligne` (plusieurs parties, chacune avec son code). Réglages : `fly.toml`, `Dockerfile`.

Ce qui est partagé : les joueurs, les engins (un seul conducteur par engin), les blocs, les tourelles, les ennemis, les tirs et les vagues. Les lampes et les morceaux de rocher ne le sont pas encore.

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

## Le chantier dans la forêt

- **Pelle à grappin** (près du brise-roche) : R / F lève et baisse le bras, Espace ferme la pince sur un morceau de rocher puis la rouvre. Lâche le rocher au-dessus de la benne du camion, ou dans le cercle orange de la fabrique.

- Pas de clôture : c'est au joueur de construire ses murs avec les blocs de la fabrique, posés avec la grue.
- Phase de préparation **de jour**, vague **de nuit**. La vague ne commence que quand on appuie sur le bouton rouge au centre (E).
- Le moteur d'un engin se coupe quand on en descend. L : phares.
- Chariot télescopique (il remplace le bulldozer) : fourches baissées, Espace attrape un bloc ; R / F lève / baisse ; Espace le repose. Fourches baissées et vides, il pousse les morceaux de rocher jusqu’à la fabrique.
- Grue : T tourne le bloc accroché d’un quart de tour.
- Deux tourelles automatiques tirent sur les ennemis. La grue peut les attraper et les poser en haut des blocs.
- Derrière le chantier, une montagne : les ennemis n’arrivent que par les 3 autres côtés.
- Grue : Espace pour accrocher / lâcher un bloc. Elle gagne un étage par vague repoussée.
- Porte-conteneurs (bleu) : R/F flèche, T/G télescope, Espace prendre/poser un conteneur.
- Brise-roche : Espace (maintenu) sur les rochers violets → pierres. Camion : les ramasse, Espace pour vider dans le cercle orange (3 pierres = 1 bloc).
- Les ennemis escaladent un bloc seul mais contournent un mur de 2 de haut.
- Les blocs sont gros (4,8 m × 2,4 m × 2,4 m). Avec la grue, il faut les descendre presque jusqu’en bas avant de les lâcher : lâchés de trop haut, ils se cassent.
- Les lampes de chantier se déplacent avec l’outil de construction : clic droit dessus pour la ranger, puis clic gauche pour la reposer (elle éclaire dans le sens où tu regardes).
- Dans les bois : cristaux violets, minerai orange et souches qui brillent (ressources pour plus tard).
