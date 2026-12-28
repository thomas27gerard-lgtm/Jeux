import { defineConfig } from 'vite';

// Construit dans cascade/public/tour : le serveur du site sert les jeux sous /demolition/ et /chateau/, à côté des autres.
export default defineConfig({
  base: './',
  resolve: { dedupe: ['three', 'cannon-es'] },
  server: { proxy: { '/ws': { target: 'ws://localhost:8789', ws: true } } },
  build: { target: 'es2022', outDir: '../cascade/public/tour', emptyOutDir: true, chunkSizeWarningLimit: 3000 },
});
