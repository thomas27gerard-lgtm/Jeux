# Serveur de partie (jeu à 2)

Il sert le jeu construit (`client/dist`) et fait passer les messages entre les 2 joueurs (WebSocket sur `/ws`, port 8080).

- `npm run serveur` (à la racine) : construit le jeu puis lance le serveur sur http://localhost:8080
- `scripts/jouer-a-2.bat` : fait tout, et ouvre en plus un tunnel Cloudflare gratuit qui donne une adresse en `https://….trycloudflare.com` à envoyer à un ami.

Le premier joueur connecté est l'hôte : c'est chez lui que vivent les ennemis, les vagues et la fabrique. Si l'hôte part, l'autre joueur devient l'hôte.
Tant que le tunnel tourne, n'importe qui avec l'adresse peut ouvrir le jeu (modèles et sons compris) : on le ferme après la partie.
