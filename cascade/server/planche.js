// La planche des niveaux du « Jeu du château » (page /planche/) : garde le planning de Thomas sur le site.
//   GET  /api/planche             le planning en cours et la liste des publications
//   PUT  /api/planche             { v, planning } : enregistre (409 si une autre page a enregistré entre-temps)
//   POST /api/planche/publier     { v } : fige le planning en cours sous un nouveau numéro
//   GET  /api/planche/publiee/N   le planning figé numéro N (0 = le point de départ)
// Tout le monde peut lire ; écrire demande la clé (en-tête x-cle), rangée dans le secret Fly PLANCHE_CLE.
// Les fichiers vont dans PLANCHE_DOSSIER : en ligne, c'est le disque /data, qui survit aux mises en ligne.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const DOSSIER = process.env.PLANCHE_DOSSIER || path.join(ICI, '..', '.planche');
const CLE = process.env.PLANCHE_CLE || '';
const EN_LIGNE = !!process.env.FLY_APP_NAME;
const TAILLE_MAX = 3 * 1024 * 1024;
const COPIE_TOUTES_LES = 10 * 60 * 1000, COPIES_MAX = 60;

const fichier = (...p) => path.join(DOSSIER, ...p);
const lire = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
function ecrire(f, contenu) { // jamais de fichier à moitié écrit, même si le serveur s'arrête
  fs.writeFileSync(f + '.tmp', JSON.stringify(contenu));
  fs.renameSync(f + '.tmp', f);
}

let etat = null; // { v, date, planning, publications: [{ n, date }] }
function charger() {
  if (etat) return etat;
  fs.mkdirSync(fichier('copies'), { recursive: true });
  fs.mkdirSync(fichier('publiees'), { recursive: true });
  if (!fs.existsSync(fichier('etat.json'))) {
    const depart = lire(path.join(ICI, 'planche-depart.json'));
    const date = new Date().toISOString();
    ecrire(fichier('publiees', '0.json'), depart.publiee);
    ecrire(fichier('etat.json'), { v: 1, date, planning: depart.planning, publications: [{ n: 0, date: depart.date }] });
  }
  return (etat = lire(fichier('etat.json')));
}
function garder(nouveau) { ecrire(fichier('etat.json'), nouveau); etat = nouveau; }

let derniereCopie = 0;
function copieDeSecours() {
  if (Date.now() - derniereCopie < COPIE_TOUTES_LES) return;
  derniereCopie = Date.now();
  fs.copyFileSync(fichier('etat.json'), fichier('copies', `${derniereCopie}.json`));
  const copies = fs.readdirSync(fichier('copies')).filter((f) => /^\d+\.json$/.test(f)).sort();
  for (const f of copies.slice(0, -COPIES_MAX)) fs.unlinkSync(fichier('copies', f));
}

const empreinte = (s) => crypto.createHash('sha256').update(s).digest();
function peutEcrire(req) {
  if (!CLE) return !EN_LIGNE; // sur un PC, pas besoin de clé ; en ligne, sans clé réglée, personne n'écrit
  return crypto.timingSafeEqual(empreinte(String(req.headers['x-cle'] || '')), empreinte(CLE));
}

function corps(req) {
  return new Promise((ok, non) => {
    const morceaux = []; let taille = 0;
    req.on('data', (d) => { taille += d.length; if (taille > TAILLE_MAX) { non(Object.assign(new Error('Planning trop gros.'), { code: 413 })); req.destroy(); } else morceaux.push(d); });
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(morceaux).toString('utf8'))); } catch { non(Object.assign(new Error('Demande illisible.'), { code: 400 })); } });
    req.on('error', non);
  });
}

const estUnPlanning = (p) => p?.format === 'planche-chateau' && Array.isArray(p.niveaux) && !!p.cartes && typeof p.cartes === 'object';

/** Répond aux adresses /api/planche… Renvoie false si l'adresse n'est pas pour la planche. */
export function planche(req, res, url) {
  if (!/^\/api\/planche(\/|$)/.test(url.pathname)) return false;
  repondre(req, res, url).catch((e) => {
    if (!e.code || typeof e.code !== 'number') console.error('Planche :', e);
    if (!res.headersSent) envoyer(res, typeof e.code === 'number' ? e.code : 500, { erreur: typeof e.code === 'number' ? e.message : 'Le site n’a pas réussi à enregistrer.' });
  });
  return true;
}
function envoyer(res, code, contenu) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(contenu));
}

async function repondre(req, res, url) {
  const e = charger(), chemin = url.pathname.slice('/api/planche'.length).replace(/\/$/, '');
  if (req.method === 'GET' && chemin === '') {
    const connue = url.searchParams.get('v') === String(e.v); // la page a déjà cette version : pas besoin de tout renvoyer
    return envoyer(res, 200, { v: e.v, date: e.date, publications: e.publications, ecriture: peutEcrire(req), ...(!connue && { planning: e.planning }) });
  }
  const publiee = chemin.match(/^\/publiee\/(\d{1,6})$/);
  if (req.method === 'GET' && publiee) {
    const f = fichier('publiees', `${+publiee[1]}.json`);
    return fs.existsSync(f) ? envoyer(res, 200, lire(f)) : envoyer(res, 404, { erreur: 'Cette publication n’existe pas.' });
  }
  const enregistrer = req.method === 'PUT' && chemin === '', publier = req.method === 'POST' && chemin === '/publier';
  if (!enregistrer && !publier) return envoyer(res, 404, { erreur: 'Adresse inconnue.' });
  if (!peutEcrire(req)) return envoyer(res, 403, { erreur: 'Il faut la clé de la planche pour enregistrer.' });

  const m = await corps(req), actuel = charger(); // (relu après l'attente : une autre page a pu enregistrer)
  if (m?.v !== actuel.v) return envoyer(res, 409, { erreur: 'La planche a changé ailleurs.', v: actuel.v, date: actuel.date });
  const date = new Date().toISOString();
  if (enregistrer) {
    if (!estUnPlanning(m.planning)) return envoyer(res, 400, { erreur: 'Ce n’est pas un planning.' });
    copieDeSecours();
    garder({ ...actuel, v: actuel.v + 1, date, planning: m.planning });
    return envoyer(res, 200, { v: etat.v, date });
  }
  const n = actuel.publications.at(-1).n + 1;
  ecrire(fichier('publiees', `${n}.json`), actuel.planning);
  garder({ ...actuel, publications: [...actuel.publications, { n, date }] });
  return envoyer(res, 200, { publications: etat.publications });
}
