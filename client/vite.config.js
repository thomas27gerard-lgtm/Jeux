import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5173,
    // la partie à 2 : les messages passent par le serveur de partie (npm run serveur)
    proxy: { '/ws': { target: 'ws://localhost:8080', ws: true }, '/code': 'http://localhost:8080' },
  },
  build: { chunkSizeWarningLimit: 1000 },
});
