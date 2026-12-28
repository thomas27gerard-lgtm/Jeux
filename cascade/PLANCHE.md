# La planche des niveaux du « Jeu du château »

Adresse fixe : https://chantier-foret.fly.dev/planche/ (une seule page, `public/planche/index.html`).

- Chaque changement est enregistré dans le navigateur de Thomas (localStorage), sur son appareil. Le serveur ne garde rien : pas de disque, pas de clé.
- « Publier » garde une version numérotée dans le navigateur et donne un texte à coller à Claude : les changements, puis les niveaux changés en entier.
- « Copie sur mon PC » et « Ouvrir un fichier » servent de sauvegarde, ou à passer d'un appareil à un autre.
- `public/planche/depart.json` : le planning affiché à la toute première visite (28/12/2026 à 17h08), et la version d'avant, qui sert de comparaison à la première publication.
