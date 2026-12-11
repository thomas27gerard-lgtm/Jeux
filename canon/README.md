# Le Canon (v3)

Jeu coopératif (1 à 4 joueurs) dans le navigateur, en Three.js. La nuit, sous un ciel étoilé, une bête
monte des profondeurs de la forêt brumeuse et marche vers le village. Les éclaireurs la trouvent, le QG
calcule le tir, le canon tire. Trois manches, de plus en plus dures, avec un score à la fin.

## Jouer

- **Sur ton PC** : double-clic sur `Jouer-en-local-canon.bat` (ouvre http://localhost:8787).
- **En ligne** : `Mettre-en-ligne-canon.bat` met le jeu sur Fly.io. Un joueur clique « Créer une partie »,
  envoie le lien (ou le code à 4 lettres) aux autres, qui cliquent « Rejoindre ».
- En développement : `npm run serveur` dans un terminal, `npm run dev` dans un autre.

## Le déroulé

1. **Dans la forêt** (quad, pilote + passager ; pas de rôle, tout le monde peut tout faire) : écouteur (L) pour entendre le grondement, carte papier (M),
   boussole (B). Pas de GPS ! Clic = marquer la cible au laser : les coordonnées partent à toute l'équipe.
2. **QG / bunker** (à gauche du canon) : la **table de tir** donne l'azimut, la distance et, selon l'obus
   et la charge de poudre, la hausse. « Noter dans le carnet » pour l'avoir au pupitre.
3. **Canon** : régler AZ (degrés), HS (hausse), CH (charge 1 à 3) et l'obus, manivelle (Entrée), levier (F).
4. **Corrections** : l'éclaireur dit « trop court », « à gauche »… (radio, touche T) et le tireur ajuste.

## Ennemis et munitions (affiché dans le bunker)

| Ennemi | Munition |
|---|---|
| La Bête (carapace) | Perforant d'abord (casse la carapace), puis 2 coups. L'explosif ricoche sur la carapace. Elle s'arrête parfois : c'est le moment. |
| Volants rouges (au-dessus des arbres) | Shrapnel (éclate en l'air) ou fusil de précision. Attirés par la lumière. |
| Rampants (meutes) | Explosif. Attention au tir ami à moins de 15 m ! |
| — | Fumigène : colonne orange pour voir où tombe l'obus. Mortier (au QG) : fusées éclairantes. |

Les obus se prennent dans les caisses devant le bunker et se rangent dans le râtelier du canon.

## Touches

`ZQSD` bouger · `E` interagir (maintenir pour remettre le quad debout) · clic laser / tir · clic droit viser ·
`Maj` courir / retenir son souffle au fusil · `R` recharger · `L` écouteur · `B` boussole · `M` carte ·
`T` radio · `V` talkie-walkie (voix) · `H` phares · `C` suivre l'obus · `Échap` réglages · `Tab` (solo) changer de personnage.

## Fichiers

- `server/server.js` : serveur de parties (codes, 4 joueurs, reconnexion, l'hôte change si quelqu'un part).
- `src/net.js`, `src/voice.js` : réseau et chat vocal (WebRTC, son 3D, filtre radio).
- `src/bunker.js`, `src/ballistics.js` : QG, table de tir et balistique commune.
- `src/enemies.js`, `src/monster.js` : volants, rampants, la Bête.
- `public/textures/` : textures Poly Haven (CC0, libres).
- `public/assets-licence/` : modèles 3D sous licence, **jamais envoyés sur GitHub** (copiés depuis ton PC).
