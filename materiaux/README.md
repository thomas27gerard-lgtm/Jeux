# Essai des matériaux de la cathédrale

Petite scène Three.js pour régler les matières et la lumière de « Gloire à Lindomitus ».

- **Regarder** : double-clic sur `dist/index.html` (tout est dedans, pas besoin d'Internet).
- **Modifier** : `npm install` une fois, puis `npm run dev`. La page se recharge à chaque changement.
- **Refabriquer le fichier unique** : `npm run build`.

La statue (`src/modeles/idole.glb`) n'est pas sur GitHub. Sans elle, la scène s'affiche sans le buste.

## Où changer quoi

| Fichier | Contenu |
|---|---|
| `src/materiaux.js` | Pierre, dalles, rouille, cuir : une ligne par matière (`taille`, `color`, `roughness`, `humide`, `suie`, `ecaille`) |
| `src/bougies.js` | Cire, flammes et vacillement (`vacillement()` tout en bas) |
| `src/or.js` | Or ancien |
| `src/slime.js` | Gelée radioactive et bulles |
| `src/lumieres.js` | Toutes les lampes, le brouillard, la poussière |
| `src/postprod.js` | Bloom, ACES, contraste |
| `src/decor.js` | Les objets et leur position |
| `src/textures.js` | Chargement des images |

## Textures

Dossier `src/textures/`, toutes sous licence libre CC0 : six packs [Poly Haven](https://polyhaven.com)
et `rock059` d'[ambientCG](https://ambientcg.com). Trois images par matière : `diff` (couleur, sRGB),
`nor_gl` (relief) et `arm` (rouge = AO, vert = rugosité, bleu = métal).
Pour en ajouter une : copier les trois images dans le dossier, puis une ligne dans `materiaux.js`.
