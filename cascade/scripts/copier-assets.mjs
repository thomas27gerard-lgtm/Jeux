// Copie le chariot élévateur, la mini-grue et 2 sons déjà préparés pour Crash-Trou (dossier ../crash/public/assets)
// vers public/assets/. Ces fichiers ne vont jamais sur GitHub (public/assets est dans .gitignore).
// On ne lit que la copie de Crash-Trou. S'ils n'y sont pas, le jeu utilise ses engins dessinés à la main.
import { existsSync, mkdirSync, copyFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
// la copie de Crash-Trou : dans ce même dossier, ou dans le dossier de Crash-Trou sur le PC de Thomas
const SRCS = [process.env.CASCADE_ASSETS, join(HERE, '..', '..', 'crash', 'public', 'assets'), 'C:\\JEUX\\Jeux-crash\\crash\\public\\assets'].filter(Boolean);
const SRC = SRCS.find((d) => existsSync(join(d, 'models'))) || SRCS[1];
const DST = join(HERE, '..', 'public', 'assets');
const FILES = ['models/chariot.glb', 'models/minigrue.glb', 'sounds/bouton.wav', 'sounds/recul.wav'];

let n = 0;
for (const f of FILES) {
  const a = join(SRC, ...f.split('/')), b = join(DST, ...f.split('/'));
  if (!existsSync(a)) continue;
  if (existsSync(b) && statSync(b).size === statSync(a).size) { n++; continue; }
  mkdirSync(dirname(b), { recursive: true });
  copyFileSync(a, b); n++;
}
console.log(n ? `Engins 3D : ${n} fichier(s) prêts.` : 'Engins 3D : pas trouvés (lance Crash-Trou une fois), le jeu utilise ses engins dessinés à la main.');
