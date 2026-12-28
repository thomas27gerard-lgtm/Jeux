import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build:single` produit un seul fichier HTML (pratique pour un aperçu partagé).
export default defineConfig(({ mode }) => ({
  base: './',
  server: { proxy: { '/ws': { target: 'ws://localhost:8789', ws: true }, '/api': 'http://localhost:8789' } },
  plugins: mode === 'single' ? [viteSingleFile()] : [],
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist' },
}));
