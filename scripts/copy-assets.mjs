// Copie les fichiers des packs d'assets achetés (sous licence) vers client/public/assets.
// Ce dossier est ignoré par git : les assets sous licence ne doivent PAS aller sur GitHub
// (le dépôt est public). Le script est lancé automatiquement avant "npm run dev".
//
// Par défaut, les packs sont cherchés dans le dossier parent du dépôt (C:\JEUX),
// avec les dossiers "Asset 3D" et "Sound". On peut changer ça avec la variable
// d'environnement JEUX_ASSETS_DIR.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = process.env.JEUX_ASSETS_DIR || path.resolve(repo, '..');
const dest = path.join(repo, 'client', 'public', 'assets');

const HEAVY = 'Asset 3D/Heavy_Machinery_glb/Separate_assets_glb';
const SFX = 'Sound/Industrial_Sound_FX/Industrial_Sound_FX';

// [fichier source (relatif à src), fichier destination (relatif à dest)]
const FILES = [
  ['Asset 3D/Construction_glb/One_file_assets.glb', 'models/construction.glb'],
  [`${HEAVY}/bulldozer_001.glb`, 'models/bulldozer.glb'],
  [`${HEAVY}/loader_001.glb`, 'models/loader.glb'],
  [`${HEAVY}/woodwork_excavator_001.glb`, 'models/grapple.glb'],
  [`${HEAVY}/crane_001.glb`, 'models/crane.glb'],
  [`${HEAVY}/road_roller_001.glb`, 'models/road_roller.glb'],
  [`${HEAVY}/reach_stacker_001.glb`, 'models/reach_stacker.glb'],
  [`${HEAVY}/wheel_excavator_001.glb`, 'models/breaker.glb'],
  [`${HEAVY}/dump_truck_001.glb`, 'models/dump_truck.glb'],
  [`${SFX}/Mechanisms&Machinery/Generator_Idle_Loop_v1.wav`, 'sounds/engine_idle.wav'],
  [`${SFX}/Mechanisms&Machinery/Generator_Idle_Loop_v2.wav`, 'sounds/engine_idle_2.wav'],
  [`${SFX}/Mechanisms&Machinery/Generator_Start_v1.wav`, 'sounds/engine_start.wav'],
  [`${SFX}/Mechanisms&Machinery/Generator_Shutdown_v1.wav`, 'sounds/engine_stop.wav'],
  [`${SFX}/Mechanisms&Machinery/Hydraulic_Lift_Move_Loop_v1.wav`, 'sounds/hydraulic_loop.wav'],
  [`${SFX}/Mechanisms&Machinery/Hydraulic_Hiss_v1.wav`, 'sounds/hydraulic_hiss.wav'],
  [`${SFX}/Mechanisms&Machinery/Winch_Hoist_Loop_v1.wav`, 'sounds/winch_loop.wav'],
  [`${SFX}/Mechanisms&Machinery/Gear_Spin_Loop_v1.wav`, 'sounds/slew_loop.wav'],
  [`${SFX}/Mechanisms&Machinery/Electric_Motor_Run_Loop_v1.wav`, 'sounds/trolley_loop.wav'],
  [`${SFX}/Mechanisms&Machinery/Forklift_Reverse_Beep_Loop_v1.wav`, 'sounds/reverse_beep.wav'],
  [`${SFX}/Mechanisms&Machinery/Conveyor_Belt_Run_Loop_v1.wav`, 'sounds/tracks_loop.wav'],
  [`${SFX}/Props/Chain_Drop_Rattle_v1.wav`, 'sounds/chain.wav'],
  [`${SFX}/Props/Steel_Beam_Heavy_Drop_v1.wav`, 'sounds/beam_drop.wav'],
  [`${SFX}/Doors/Metal_Hatch_v1.wav`, 'sounds/door.wav'],
  [`${SFX}/Ambience/Construction_Site_Loop_v1.wav`, 'sounds/ambience_site.wav'],
  [`${SFX}/Tools&Crafting/Jackhammer_Concrete_Loop_v1.wav`, 'sounds/jackhammer_loop.wav'],
  [`${SFX}/Industrial_System/Concrete_Debris_Crumble.wav`, 'sounds/debris.wav'],
  [`${SFX}/Mechanisms&Machinery/Industrial_Press_Stamp_v1.wav`, 'sounds/press.wav'],
  [`${SFX}/Props/Metal_Barrel_Roll_v1.wav`, 'sounds/rocks_dump.wav'],
  [`${SFX}/UI/UI_Success_v1.wav`, 'sounds/success.wav'],
  [`${SFX}/Music/Midnight_Shift.wav`, 'sounds/music_work.wav'],
  [`${SFX}/Music/Steel_Factory_Rush.wav`, 'sounds/music_wave.wav'],
  [`${SFX}/Props/Big_Red_Button_Press_v1.wav`, 'sounds/button.wav'],
  [`${SFX}/Tools&Crafting/Sledgehammer_Heavy_Hit_v1.wav`, 'sounds/block_land.wav'],
  [`${SFX}/Tools&Crafting/Sledgehammer_Heavy_Hit_v2.wav`, 'sounds/impact.wav'],
  [`${SFX}/Industrial_System/Steam_Burst_Release_v1.wav`, 'sounds/steam.wav'],
  [`${SFX}/Mechanisms&Machinery/Spring_Release_Snap_v1.wav`, 'sounds/spring.wav'],
  [`${SFX}/Props/Light_Switch_v1.wav`, 'sounds/light_switch.wav'],
  [`${SFX}/Props/Metal_Crate_Drop_v1.wav`, 'sounds/metal_drop.wav'],
  [`${SFX}/Mechanisms&Machinery/Gear_Click_Heavy_v1.wav`, 'sounds/click_heavy.wav'],
];

let copied = 0;
let missing = 0;
for (const [from, to] of FILES) {
  const a = path.join(src, from);
  const b = path.join(dest, to);
  if (!fs.existsSync(a)) {
    console.warn(`[assets] introuvable : ${a}`);
    missing++;
    continue;
  }
  if (fs.existsSync(b) && fs.statSync(b).size === fs.statSync(a).size) continue;
  fs.mkdirSync(path.dirname(b), { recursive: true });
  fs.copyFileSync(a, b);
  copied++;
}
console.log(`[assets] ${copied} fichier(s) copié(s), ${FILES.length - copied - missing} déjà à jour, ${missing} manquant(s).`);
if (missing) console.warn(`[assets] Vérifie que les packs sont bien dans : ${src}`);
