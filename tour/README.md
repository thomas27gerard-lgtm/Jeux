# Démolition à 6

Jeu coop (6 joueurs max) : une grande tour aux arches faite de 117 000 cubes, 2 voitures, 1 grue, 2 rampes,
2 bulldozers et un trou noir. Tout se fait en même temps. Il faut un navigateur avec WebGPU (Chrome ou Edge sur PC).

- `npm install`, `npm test`, `npm run build` : le jeu construit va dans `../cascade/public/tour` (à commiter : c'est
  lui que le serveur de `cascade` sert sous `/tour/`, et que la mise en ligne emporte).
- Double-clic sur `Jouer-demolition.bat` : jouer sur le PC.
- `?test` dans l'adresse : entre directement en jeu, avec `window.jeu` pour piloter depuis la console (`tests/essais.js`).

## Crédits

- Moteur (`src/moteur`) : [three-voxel-destruction](https://github.com/sbobyn/three-voxel-destruction), licence MIT
  (`src/moteur/LICENSE`), adapté ; physique [three-avbd](https://www.npmjs.com/package/three-avbd).
- Textures et ciels : CC0 (voir le projet d'origine).
