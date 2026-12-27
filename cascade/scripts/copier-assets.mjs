// Copie le chariot élévateur, la mini-grue et 2 sons déjà préparés pour Crash-Trou (dossier ../crash/public/assets)
// vers public/assets/. Ces fichiers ne vont jamais sur GitHub (public/assets est dans .gitignore).
// On ne lit que la copie de Crash-Trou. S'ils n'y sont pas, le jeu utilise ses engins dessinés à la main.
import { existsSync, mkdirSync, copyFileSync, renameSync, statSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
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

// Le bulldozer 3D de Démolition à 6 : sorti du pack d'engins du PC de Thomas (jamais sur GitHub non plus).
const PACK = 'C:\\JEUX\\JEUX canon\\texture\\Heavy_Machinery_glb.zip', BULL = join(DST, 'models', 'bulldozer.glb');
if (!existsSync(BULL) && existsSync(PACK)) {
  const sortie = join(DST, 'models', 'bulldozer_001.glb');
  mkdirSync(dirname(BULL), { recursive: true });
  try {
    // (le tar de Windows sait lire les .zip, et range tout à plat avec --strip-components)
    const tar = 'C:\\Windows\\System32\\tar.exe';
    const nom = execFileSync(tar, ['-tf', PACK], { encoding: 'utf8' }).split(/\r?\n/).find((l) => /bulldozer_001\.glb$/i.test(l));
    if (nom) execFileSync(tar, ['-xf', PACK, '-C', dirname(BULL), `--strip-components=${nom.split('/').length - 1}`, nom]);
    if (existsSync(sortie)) renameSync(sortie, BULL);
  } catch (e) { console.log('Bulldozer 3D : ' + e.message); }
}
console.log(existsSync(BULL) ? 'Bulldozer 3D : prêt.' : 'Bulldozer 3D : pas trouvé, Démolition à 6 garde le sien en cubes.');

// La bande son provisoire de « Gloire à Lindomitus » : le premier .mp3 du dossier JEUX INDOMITUS du PC de Thomas.
const MUS = [process.env.LINDOMITUS_MUSIQUE, 'C:\\JEUX\\JEUX INDOMITUS'].filter(Boolean).find((d) => existsSync(d));
if (MUS) {
  const mp3 = statSync(MUS).isDirectory() ? readdirSync(MUS).find((f) => /\.mp3$/i.test(f)) : null;
  const a = mp3 ? join(MUS, mp3) : MUS, b = join(DST, 'music', 'lindomitus.mp3');
  if (/\.mp3$/i.test(a) && existsSync(a)) {
    if (!(existsSync(b) && statSync(b).size === statSync(a).size)) { mkdirSync(dirname(b), { recursive: true }); copyFileSync(a, b); }
    console.log('Musique de Lindomitus : prête.');
  }
} else console.log('Musique de Lindomitus : pas trouvée (dossier C:\\JEUX\\JEUX INDOMITUS).');

// La statue de Lindomitus (modèle 3D de Thomas, préparé pour le jeu) : JEUX INDOMITUS\asset\idole.glb
if (MUS) {
  const a = join(statSync(MUS).isDirectory() ? MUS : dirname(MUS), 'asset', 'idole.glb'), b = join(DST, 'models', 'idole.glb');
  if (existsSync(a)) {
    if (!(existsSync(b) && statSync(b).size === statSync(a).size)) { mkdirSync(dirname(b), { recursive: true }); copyFileSync(a, b); }
    console.log('Statue de Lindomitus : prête.');
  } else console.log('Statue de Lindomitus : pas trouvée (asset\\idole.glb), le jeu garde l\'idole dessinée à la main.');
}
