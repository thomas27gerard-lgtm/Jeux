// Où ranger les fichiers de la planche : { lire(nom) → contenu ou null, ecrire(nom, contenu) }.
// En ligne : l'espace de stockage de Fly (Tigris, compatible S3), réglé par les secrets que « fly storage create » pose.
// Sur un PC : un simple dossier.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export function rangement(env, dossier) {
  return env.BUCKET_NAME && env.AWS_ACCESS_KEY_ID ? enLigne(env) : surDisque(dossier);
}

function surDisque(dossier) {
  return {
    async lire(nom) {
      try { return JSON.parse(await fs.readFile(path.join(dossier, nom), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
    },
    async ecrire(nom, contenu) { // jamais de fichier à moitié écrit, même si le serveur s'arrête
      const f = path.join(dossier, nom);
      await fs.mkdir(path.dirname(f), { recursive: true });
      await fs.writeFile(f + '.tmp', JSON.stringify(contenu));
      await fs.rename(f + '.tmp', f);
    },
  };
}

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const hmac = (cle, s) => crypto.createHmac('sha256', cle).update(s).digest();

function enLigne(env) {
  const base = new URL(env.AWS_ENDPOINT_URL_S3 || 'https://fly.storage.tigris.dev'), region = env.AWS_REGION || 'auto';
  // Demande signée (AWS Signature v4). Les noms de fichiers n'ont que des lettres, des chiffres, « / », « . » et « - ».
  async function demander(method, nom, corps = '') {
    const chemin = `/${env.BUCKET_NAME}/planche/${nom}`, date = new Date().toISOString().replace(/[-:]|\.\d+/g, ''), jour = date.slice(0, 8);
    const entetes = { host: base.host, 'x-amz-content-sha256': sha(corps), 'x-amz-date': date }, signes = Object.keys(entetes).join(';');
    const canonique = [method, chemin, '', ...Object.entries(entetes).map(([k, v]) => `${k}:${v}`), '', signes, entetes['x-amz-content-sha256']].join('\n');
    const portee = `${jour}/${region}/s3/aws4_request`, aSigner = ['AWS4-HMAC-SHA256', date, portee, sha(canonique)].join('\n');
    const cle = [jour, region, 's3', 'aws4_request'].reduce(hmac, 'AWS4' + env.AWS_SECRET_ACCESS_KEY);
    const { host, ...aEnvoyer } = entetes;
    return fetch(new URL(chemin, base), {
      method, signal: AbortSignal.timeout(10000), ...(method === 'PUT' && { body: corps }),
      headers: { ...aEnvoyer, Authorization: `AWS4-HMAC-SHA256 Credential=${env.AWS_ACCESS_KEY_ID}/${portee}, SignedHeaders=${signes}, Signature=${hmac(cle, aSigner).toString('hex')}` },
    });
  }
  return {
    async lire(nom) {
      const r = await demander('GET', nom);
      if (r.status === 404) { // un fichier absent, oui ; un espace de stockage absent, c'est une panne
        if (/NoSuchBucket/.test(await r.text())) throw new Error('Espace de stockage introuvable');
        return null;
      }
      if (!r.ok) throw new Error(`Stockage, lecture de ${nom} : ${r.status}`);
      return r.json();
    },
    async ecrire(nom, contenu) {
      const r = await demander('PUT', nom, JSON.stringify(contenu));
      if (!r.ok) throw new Error(`Stockage, écriture de ${nom} : ${r.status}`);
    },
  };
}
