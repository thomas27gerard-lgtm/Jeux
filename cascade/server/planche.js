// La planche des niveaux du « Jeu du château » (page /planche/) : garde le planning de Thomas sur le site.
//   GET  /api/planche             le planning en cours et la liste des publications
//   PUT  /api/planche             { v, planning } : enregistre (409 si une autre page a enregistré entre-temps)
//   POST /api/planche/publier     { v } : fige le planning en cours sous un nouveau numéro
//   GET  /api/planche/publiee/N   le planning figé numéro N (0 = le point de départ)
// Tout le monde peut lire ; écrire demande la clé (en-tête x-cle), rangée dans le secret Fly PLANCHE_CLE.
// Les fichiers sont gardés hors du serveur (voir rangement.js) : ils survivent aux mises en ligne.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rangement } from './rangement.js';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const CLE = process.env.PLANCHE_CLE || '';
const EN_LIGNE = !!process.env.FLY_APP_NAME;
const TAILLE_MAX = 3 * 1024 * 1024;
const COPIE_TOUTES_LES = 10 * 60 * 1000, COPIES_MAX = 60;

if (EN_LIGNE && !process.env.BUCKET_NAME && !process.env.PLANCHE_DOSSIER) console.error('Planche : pas d’espace de stockage réglé, le planning sera perdu à la prochaine mise en ligne (voir PLANCHE.md).');
const depot = rangement(process.env, process.env.PLANCHE_DOSSIER || path.join(ICI, '..', '.planche'));

// etat.json : { v, date, planning, publications: [{ n, date }] }
async function charger() {
  const etat = await depot.lire('etat.json');
  if (etat) return etat;
  const depart = JSON.parse(fs.readFileSync(path.join(ICI, 'planche-depart.json'), 'utf8'));
  const premier = { v: 1, date: new Date().toISOString(), planning: depart.planning, publications: [{ n: 0, date: depart.date }] };
  await depot.ecrire('publiees/0.json', depart.publiee);
  await depot.ecrire('etat.json', premier);
  return premier;
}

let copieFaite = 0; // une copie de secours au plus toutes les 10 minutes, sur 60 places qui tournent
async function copieDeSecours(etat) {
  const tour = Math.floor(Date.now() / COPIE_TOUTES_LES);
  if (tour === copieFaite) return;
  await depot.ecrire(`copies/${tour % COPIES_MAX}.json`, etat);
  copieFaite = tour;
}

let file = Promise.resolve(); // les demandes passent une par une : deux enregistrements ne peuvent pas se croiser
const chacunSonTour = (f) => { const r = file.then(f); file = r.catch(() => {}); return r; };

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
  const chemin = url.pathname.slice('/api/planche'.length).replace(/\/$/, '');
  if (req.method === 'GET' && chemin === '') {
    const etat = await chacunSonTour(charger);
    const connue = url.searchParams.get('v') === String(etat.v); // la page a déjà cette version : pas besoin de tout renvoyer
    return envoyer(res, 200, { v: etat.v, date: etat.date, publications: etat.publications, ecriture: peutEcrire(req), ...(!connue && { planning: etat.planning }) });
  }
  const publiee = chemin.match(/^\/publiee\/(\d{1,6})$/);
  if (req.method === 'GET' && publiee) {
    const planning = await depot.lire(`publiees/${+publiee[1]}.json`);
    return planning ? envoyer(res, 200, planning) : envoyer(res, 404, { erreur: 'Cette publication n’existe pas.' });
  }
  const enregistrer = req.method === 'PUT' && chemin === '', publier = req.method === 'POST' && chemin === '/publier';
  if (!enregistrer && !publier) return envoyer(res, 404, { erreur: 'Adresse inconnue.' });
  if (!peutEcrire(req)) return envoyer(res, 403, { erreur: 'Il faut la clé de la planche pour enregistrer.' });

  const m = await corps(req);
  if (enregistrer && !estUnPlanning(m?.planning)) return envoyer(res, 400, { erreur: 'Ce n’est pas un planning.' });
  await chacunSonTour(async () => {
    const etat = await charger();
    if (m?.v !== etat.v) return envoyer(res, 409, { erreur: 'La planche a changé ailleurs.', v: etat.v, date: etat.date });
    const date = new Date().toISOString();
    if (enregistrer) {
      await copieDeSecours(etat);
      await depot.ecrire('etat.json', { ...etat, v: etat.v + 1, date, planning: m.planning });
      return envoyer(res, 200, { v: etat.v + 1, date });
    }
    const n = etat.publications.at(-1).n + 1, publications = [...etat.publications, { n, date }];
    await depot.ecrire(`publiees/${n}.json`, etat.planning);
    await depot.ecrire('etat.json', { ...etat, publications });
    return envoyer(res, 200, { publications });
  });
}
