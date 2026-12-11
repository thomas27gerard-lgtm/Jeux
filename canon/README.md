# Le Canon (prototype)

Deuxième jeu du dépôt : une colline surplombe une forêt dense et brumeuse. Quelque chose
gronde sous les arbres. En haut, **LE canon**. Le tireur ne voit rien sous la canopée :
l'éclaireur descend en quad, trouve la bête, la marque au télémètre laser et transmet les
coordonnées. Le tireur les encode… BOUM. Bête abattue = village sauvé.

## Lancer en local (Windows)

```
cd C:\JEUX\Jeux\canon
npm install
npm run dev
```
Puis ouvrir l'adresse affichée (http://localhost:5173).

## Déroulement

1. Un **nid** s'est ouvert quelque part dans la forêt : la bête remonte des profondeurs (compte à rebours).
   Un obus dans le nid avant qu'elle sorte = victoire immédiate.
2. Si elle sort, elle fonce **en ligne droite** vers le village : il faut la toucher 3 fois.
3. Des **volants rouges** sortent du nid et attaquent les joueurs dans la forêt : le tireur peut les abattre
   au fusil de précision depuis la colline.
4. Le canon n'a que les obus de son râtelier : il faut aller les chercher **à la caisse** (à côté du canon).

## Commandes (solo : Tab pour passer de l'éclaireur au tireur)

| Touche | Effet |
|---|---|
| Tab | changer de personnage |
| E | interagir : monter/descendre du quad, s'asseoir au poste de tir, prendre un obus, le ranger dans le râtelier, prendre le fusil |
| ZQSD / WASD | marcher ou conduire (Maj = courir / turbo, Espace = sauter) |
| Souris | regarder (cliquer d'abord dans le jeu) |
| Clic gauche | marquer au laser (à pied ou en quad) · tirer (fusil) |
| Clic droit | lunette du fusil / zoom de l'écouteur |
| L | écouteur : tourne-toi vers la forêt, le grondement est plus fort dans la bonne direction (la direction s'affiche sur la carte) |
| H / R | phares / replacer le quad |
| C / M | suivre l'obus / agrandir la carte |

**Au poste de tir** : taper les chiffres sur le pupitre (ou cliquer en haut/bas d'un tambour), ←→ pour choisir
le tambour, ↑↓ pour le tourner, Espace ou − pour le signe, Entrée ou clic sur la manivelle pour pointer,
F ou clic sur le levier pour tirer. Clic droit + souris pour regarder autour.

Coordonnées : **X vers l'est, Y vers le nord**, en mètres (grille de 100 m sur la carte).

## Organisation du code (`src/`)

- `world.js` : relief, routes, zones (carte générée avec une graine fixe : identique chez tous les joueurs).
- `environment.js` : sol, forêt (milliers d'arbres en instancing), village, lanternes, feu de camp.
- `fog.js` : brouillard en hauteur (épais au ras du sol, mer de brume vue de la colline).
- `sky.js` : ciel étoilé, voie lactée, lune, planète à anneaux et nuages volumétriques (raymarching).
- `lights.js` : faisceaux lumineux, halos, champignons phosphorescents, lucioles, projecteur.
- `cannon.js` : le canon, pièce par pièce, et sa séquence de tir (culasse, chargement, recul, douille).
- `dial.js` : le pupitre vintage (tambours à chiffres, cadran, manivelle, levier).
- `player.js` : les personnages à pied. `enemies.js` : les volants rouges. `landmarks.js` : lacs, cabanes, grand arbre, tour, moulin, pierres levées.
- `quad.js`, `monster.js` : le véhicule de l'éclaireur et la bête.
- `game.js` : état de la partie. Toutes les actions (marquer, tirer, impact) passent par ici :
  c'est le point d'entrée prévu pour le multijoueur.
- `audio.js` : tous les sons sont synthétisés (aucun fichier).

Aucun asset sous licence n'est inclus : tout est modélisé en code.
