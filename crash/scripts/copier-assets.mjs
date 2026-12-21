// Copie SEULEMENT le chariot élévateur, la mini-grue et 2 sons depuis les packs achetés par Thomas
// (dossier C:\JEUX\JEUX tower defense) vers public/assets/. Ces fichiers ne vont jamais sur GitHub
// (public/assets est dans .gitignore), mais ils partent bien avec « flyctl deploy ».
// Rien d'autre n'est lu dans ce dossier. S'il n'existe pas, le jeu utilise ses engins dessinés à la main.
import { existsSync, mkdirSync, copyFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = process.env.CRASH_PACKS || 'C:\\JEUX\\JEUX tower defense';
const DST = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'assets');
const FILES = [
  ['Asset 3D/Heavy_Machinery_glb/Separate_assets_glb/forklift_001.glb', 'models/chariot.glb'],
  ['Asset 3D/Heavy_Machinery_glb/Separate_assets_glb/shortbase_crane_001.glb', 'models/minigrue.glb'],
  ['Sound/Industrial_Sound_FX/Industrial_Sound_FX/Props/Big_Red_Button_Press_v1.wav', 'sounds/bouton.wav'],
  ['Sound/Industrial_Sound_FX/Industrial_Sound_FX/Mechanisms&Machinery/Forklift_Reverse_Beep_Loop_v1.wav', 'sounds/recul.wav'],
];

let n = 0;
for (const [from, to] of FILES) {
  const a = join(SRC, ...from.split('/')), b = join(DST, ...to.split('/'));
  if (!existsSync(a)) continue;
  if (existsSync(b) && statSync(b).size === statSync(a).size) { n++; continue; }
  mkdirSync(dirname(b), { recursive: true });
  copyFileSync(a, b); n++;
}
console.log(n ? `Engins 3D : ${n} fichier(s) prêts.` : 'Engins 3D : packs introuvables, le jeu utilise ses engins dessinés à la main.');
