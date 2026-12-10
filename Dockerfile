# Image pour l'hébergement en ligne (Fly.io).
# Le jeu est construit sur le PC (npm run build) AVANT : client/dist contient déjà
# les modèles 3D et les sons sous licence. Ils ne vont jamais sur GitHub,
# seulement directement du PC vers l'hébergeur.
FROM node:22-alpine
WORKDIR /app
COPY server/package.json server/
RUN cd server && npm install --omit=dev --no-audit --no-fund
COPY server/index.mjs server/
COPY client/dist client/dist
ENV MODE=en-ligne PORT=8080 NODE_ENV=production
EXPOSE 8080
CMD ["node", "server/index.mjs"]
