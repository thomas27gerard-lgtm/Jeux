import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build` range tout (code + textures) dans un seul fichier dist/index.html,
// qu'on peut ouvrir d'un double-clic, sans serveur.
export default defineConfig({ base: './', plugins: [viteSingleFile()] });
