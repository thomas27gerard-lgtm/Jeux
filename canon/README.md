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

## Commandes (solo : on alterne les deux rôles)

| Touche | Tireur (canon) | Éclaireur (quad) |
|---|---|---|
| Tab | passer au quad | passer au canon |
| ZQSD / WASD / flèches | – | conduire (Maj = turbo) |
| Souris | glisser = tourner la vue, molette = zoom | clic puis souris = regarder |
| Entrée | viser les coordonnées X / Y tapées | – |
| F | feu | – |
| E | – | marquer au laser ce qui est au centre de l'écran |
| H | – | phares |
| R | – | replacer le quad sur la colline |
| C | suivre l'obus | suivre l'obus |
| M | agrandir la carte | agrandir la carte |

Coordonnées : **X vers l'est, Y vers le nord**, en mètres (grille de 100 m sur la carte).

## Organisation du code (`src/`)

- `world.js` : relief, routes, zones (carte générée avec une graine fixe : identique chez tous les joueurs).
- `environment.js` : sol, forêt (milliers d'arbres en instancing), village, lanternes, feu de camp.
- `fog.js` : brouillard en hauteur (épais au ras du sol, mer de brume vue de la colline).
- `sky.js` : ciel étoilé, voie lactée, lune, planète à anneaux et nuages volumétriques (raymarching).
- `lights.js` : faisceaux lumineux, halos, champignons phosphorescents, lucioles, projecteur.
- `cannon.js` : le canon, pièce par pièce, et sa séquence de tir (culasse, chargement, recul, douille).
- `quad.js`, `monster.js` : le véhicule de l'éclaireur et la bête.
- `game.js` : état de la partie. Toutes les actions (marquer, tirer, impact) passent par ici :
  c'est le point d'entrée prévu pour le multijoueur.
- `audio.js` : tous les sons sont synthétisés (aucun fichier).

Aucun asset sous licence n'est inclus : tout est modélisé en code.
