# Démolition à 6

Jeu coop (6 joueurs max) dans un gigantesque labo de crash test : une grande tour aux arches faite de 126 000 cubes,
2 voitures, 1 grue, 2 rampes, 2 bulldozers, des joueurs à pied et un trou rond dans le sol, qui aspire les cubes proches. Tout se fait en même temps.
Il faut un navigateur avec WebGPU (Chrome ou Edge sur PC).

- Un bouclier bleu protège le pied de la tour : ni voiture ni engin n'y entre. La grue pose les rampes, les voitures
  sautent par-dessus (plaques de boost et roquettes pour aller plus vite).
- Les croix blanches marquent le point faible de la tour, qui la porte : c'est là qu'il faut frapper. Les colonnes de métal
  sont très solides (`src/moteur/structure.ts`, `src/moteur/destruction.ts`).
- À pied (le mannequin de crash test), on sort les blocs du bouclier ; les bulldozers les poussent dans le trou.
- La conduite des voitures part de celle des autres jeux (`../cascade/src/vehicle.js`), réglée dans `src/conduite.ts` : propulsion, dérapages et donuts au frein à main. En voiture, vue du conducteur seulement.
- Le bélier (`BELIERS`, `BELIER`) : plus de dégâts, mais plus lourd, et le nez plonge en l'air. C ou clic molette : montrer
  un endroit (`src/ping.ts`). M : couper la musique, L : morceau suivant (`src/musique.ts`). Musiques, V8, chocs et cris : enregistrements CC0, crédits dans `public/sons/CREDITS.md`. Les chevaliers percutés (pantins, sang) : `src/carnage.ts`. Le cheval et le chevalier (`src/cavalier.ts`) viennent de `public/modeles/cavalier.bin`, préparé par `scripts/cavalier.mjs`.
- Les modèles 3D du bulldozer et de la grue ne sont pas sur GitHub (`cascade/scripts/copier-assets.mjs` les prépare) ;
  sans eux, le jeu prend ses engins en cubes.

- `npm install`, `npm test`, `npm run build` : le jeu construit va dans `../cascade/public/tour` (à commiter : c'est
  lui que le serveur de `cascade` sert sous `/demolition/` et `/chateau/`, et que la mise en ligne emporte).
- Double-clic sur `Jouer-demolition.bat` : jouer sur le PC.
- `?test` dans l'adresse : entre directement en jeu, avec `window.jeu` pour piloter depuis la console (`tests/essais.js`).

## Crédits

- Moteur (`src/moteur`) : [three-voxel-destruction](https://github.com/sbobyn/three-voxel-destruction), licence MIT
  (`src/moteur/LICENSE`), adapté ; physique [three-avbd](https://www.npmjs.com/package/three-avbd).
- Textures : CC0 (voir le projet d'origine).
- Chevaliers et chevaux : modèles de Polyfork, CC BY 4.0, crédits dans `public/modeles/CREDITS.md`.

## Les niveaux

`src/carte.ts` (`NIVEAUX`) : bâtiment (`src/batiments.ts`), bouclier (`src/zone.ts` : bas, cage percée, ascenseur), bâtiment qui tourne (`src/plateau.ts` : ses cubes et les coups sont dans son repère à lui), glace, obstacles (`src/obstacles.ts`), panne de courant (`src/panne.ts`), et la part encore debout sous laquelle c'est démoli. L'hôte choisit au menu, ou avec N en jeu. Le temps du niveau (`horloge`), envoyé par l'hôte, fait bouger le bouclier et les obstacles pareil chez tous.


« Spécial château » (`siege: true`) se joue dehors (`src/campagne.ts`, terrain `PLAINE`) : cinq phases, décidées par l'hôte (`phaseAtteinte` et `passerPhase` dans `src/main.ts`, `TOURS_PHASES` dans `src/batiments.ts`). Phase 1 : les dix tourelles en bois ( `tourEnBois` : socle et morceaux de pierre incassables, cinq modèles mélangés selon la partie, un seul point faible, la croix blanche ; chaque tour est découpée en 22 sections, `decouper` dans `src/carte.ts` ; quand la croix casse, la tour penche, `src/penche.ts`, puis l'hôte la fait tomber). Phase 2 : la grue et les grandes rampes arrivent (`parc.verrous`), il faut casser les cinq tours en pierre autour, sur un pied d'obsidienne ; une grande rampe laissée 30 s au même endroit, à portée, reçoit un boulet de feu (`src/boulet.ts`). Phase 3 : les sept tours du château, que seule la voiture piégée abat ; le bouton est au passager, ou au conducteur s'il joue seul. Des charrettes d'archers sortent (`atteler` dans `src/siege.ts`). Phase 4 : escorter la voiture-bélier (`src/belier.ts`) jusqu'à la porte ; elle encaisse selon le nombre de joueurs (`ESCORTE`), et une voiture avec le leurre prend toutes les flèches. Phase 5 : casser le donjon, puis rattraper le roi (`src/roi.ts`). Pavé numérique 9 : le mode triche de l'hôte, pour toute l'équipe (`tricher` dans `src/main.ts`). Archers et cavaliers visent d'abord les remorques mini-rampes, puis les grandes rampes ; une remorque se répare au camp ou à la pelle. `src/equipement.ts` : ce que porte une voiture, un seul à la fois, touche X (lame chasse-neige, leurre, barils). `src/siege.ts` : archers normaux, de feu et de glace, vagues de cavaliers, bannière du camp (`src/banniere.ts`) ; si elle tombe, c'est perdu. `src/effets.ts` : flèches plantées, pare-brise fissuré, givre, flammes, propulseurs. `src/boutique.ts` : l'arbre de compétences ; chaque cube dans le trou est un point, chaque phase ouvre un palier. `src/nature.ts` : l'herbe autour de la caméra (touffes instanciées, vent, carte de ce qui est fauché), les fleurs par taches (coquelicots, marguerites, bleuets, boutons d’or), le sol qui s’use à chaque passage (`usure` : herbe, terre, puis boue qui glisse), les ornières (relief calculé dans le shader, un dessin pour les voitures, un pour les chenilles, un pour la grue), les arbres et buissons qui arrêtent les engins ; rien n'est envoyé, chaque ordinateur le déduit de la position des engins. La règle de casse est dans `src/casse.ts`, la même pour tout le château : la matière dit la solidité (bois 3 coups, pierre grise 6, pierre cerclée de métal seulement la voiture piégée, porte seulement le bélier, obsidienne jamais), la couleur dit les dégâts (jaune, orange, rouge, avec des fissures, puis la section casse) ; un choc vaut 1 coup, 2 avec le booster ou en retombant d'un saut, 0 sous 9 m/s. Une mini-rampe détruite revient au camp après `RETOUR` s (`src/siege.ts`). `src/regrouper.ts` unit les morceaux des engins en une forme par matière : sans lui, l'image coûte deux fois plus. L'hôte décide de tout ; chaque conducteur compte les flèches qui touchent son engin.
