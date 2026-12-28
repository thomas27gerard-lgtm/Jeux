# La planche des niveaux du « Jeu du château »

Adresse fixe : https://chantier-foret.fly.dev/planche/ (page `public/planche/index.html`, serveur `server/planche.js`).

- Chaque changement est enregistré sur le site. « Publier » fige une version numérotée et donne le texte des changements à coller à Claude.
- Lire est ouvert à tous. Écrire demande la clé, rangée dans le secret Fly `PLANCHE_CLE` (jamais sur GitHub). Le lien `/planche/#cle=…` la range dans le navigateur.
- Les données sont dans l’espace de stockage Fly (Tigris) de l’application, créé avec `fly storage create`, qui pose les secrets `BUCKET_NAME` et `AWS_…` (voir `server/rangement.js`). Elles survivent aux mises en ligne ; `server/planche-depart.json` ne sert qu’au tout premier démarrage. Ne jamais supprimer cet espace.
- Une copie de secours est gardée au plus toutes les 10 minutes (`planche/copies/`, 60 places qui tournent).
- Sur un PC : `npm run build` puis `npm start` ou `node server/server.js`, sans clé ; les données vont dans `.planche/`.
