// Serveur de partie : il sert le jeu (dossier client/dist) et fait passer les messages
// entre les joueurs (WebSocket sur /ws). Lancement : npm run serveur  (port 8080)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT) || 8080;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../client/dist');
const MAX_PLAYERS = 2;

// Code de la partie : 4 lettres faciles à lire (sans O/0, I/1…). Il change à chaque lancement.
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');

// Celui qui joue sur ce PC n'a pas besoin du code. Les visiteurs venus par le tunnel, si.
function isLocal(req) {
  const a = req.socket.remoteAddress || '';
  const loop = a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
  const viaTunnel = req.headers['x-forwarded-for'] || req.headers['cf-connecting-ip'] || req.headers['ngrok-trace-id'];
  return loop && !viaTunnel;
}
function hasCode(req) {
  return (req.headers.cookie || '').split(';').some((c) => c.trim() === `partie=${CODE}`);
}
const allowed = (req) => isLocal(req) || hasCode(req);

// Trop d'essais ratés depuis la même adresse : on fait patienter une minute
const tries = new Map();
function tooManyTries(req) {
  const ip = String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim();
  const now = Date.now();
  const t = tries.get(ip) || { n: 0, since: now };
  if (now - t.since > 60000) Object.assign(t, { n: 0, since: now });
  t.n++;
  tries.set(ip, t);
  return t.n > 8;
}

function joinPage(error = '') {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Rejoindre la partie</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0d0f14;color:#eee;font-family:system-ui,sans-serif}
form{background:#1a1d25;padding:32px 36px;border-radius:14px;border:2px solid #f2a516;text-align:center;max-width:340px}
h1{margin:0 0 6px;color:#f2a516;font-size:24px}p{color:#aab;margin:0 0 20px}
input{font-size:34px;letter-spacing:10px;text-align:center;text-transform:uppercase;width:200px;padding:10px;border-radius:8px;border:2px solid #444;background:#0d0f14;color:#fff}
button{display:block;margin:18px auto 0;font-size:18px;padding:12px 28px;border:0;border-radius:8px;background:#f2a516;color:#111;font-weight:bold;cursor:pointer}
.err{color:#ff6b5b;margin:14px 0 0}</style></head><body>
<form method="post" action="/rejoindre"><h1>Chantier dans la forêt</h1><p>Entre le code affiché sur l'écran de ton ami</p>
<input name="code" maxlength="4" autocomplete="off" autofocus required><button>Rejoindre la partie</button>
${error ? `<p class="err">${error}</p>` : ''}</form></body></html>`;
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.glb': 'model/gltf-binary',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

// --- Les fichiers du jeu
const server = http.createServer((req, res) => {
  let url;
  try {
    url = decodeURIComponent((req.url || '/').split('?')[0]);
  } catch {
    res.writeHead(400).end();
    return;
  }
  // l'hôte demande le code pour l'afficher dans son jeu
  if (url === '/code') {
    res.writeHead(isLocal(req) ? 200 : 403, { 'Content-Type': 'application/json' }).end(isLocal(req) ? JSON.stringify({ code: CODE }) : '{}');
    return;
  }
  // l'ami envoie le code
  if (url === '/rejoindre' && req.method === 'POST') {
    let body = '';
    req.on('data', (d) => {
      body += d;
      if (body.length > 200) req.destroy();
    });
    req.on('end', () => {
      if (tooManyTries(req)) {
        res.writeHead(429, { 'Content-Type': 'text/html; charset=utf-8' }).end(joinPage('Trop d’essais : attends une minute.'));
        return;
      }
      const code = (new URLSearchParams(body).get('code') || '').trim().toUpperCase();
      if (code !== CODE) {
        res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8' }).end(joinPage('Ce n’est pas le bon code. Regarde bien l’écran de ton ami.'));
        return;
      }
      res.writeHead(303, { 'Set-Cookie': `partie=${CODE}; Path=/; HttpOnly; SameSite=Lax`, Location: '/' }).end();
    });
    return;
  }
  // sans le code : seulement l'écran "entre le code" (les fichiers du jeu restent protégés)
  if (!allowed(req)) {
    if (url === '/' || url === '/index.html') res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(joinPage());
    else res.writeHead(403).end('Code de la partie nécessaire');
    return;
  }
  if (url === '/') url = '/index.html';
  const file = path.join(ROOT, url);
  // on ne sert que ce qui est dans client/dist
  if (!file.startsWith(ROOT + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404).end('Introuvable');
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Content-Length': st.size });
    fs.createReadStream(file).pipe(res);
  });
});

// --- Les messages entre joueurs
const wss = new WebSocketServer({ server, path: '/ws', verifyClient: ({ req }) => allowed(req) });
const clients = new Map(); // id → socket
let nextId = 1;
const hostId = () => clients.keys().next().value ?? null; // le premier arrivé est l'hôte

function sendTo(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}

wss.on('connection', (ws) => {
  if (clients.size >= MAX_PLAYERS) {
    ws.close(1013, 'Partie pleine');
    return;
  }
  const id = nextId++;
  clients.set(id, ws);
  sendTo(ws, { t: 'hello', id, host: hostId() });
  for (const [cid, c] of clients) if (cid !== id) sendTo(c, { t: 'join', id, host: hostId() });
  console.log(`Joueur ${id} connecté (${clients.size} joueur${clients.size > 1 ? 's' : ''})`);

  ws.on('message', (data) => {
    let msg;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    msg.from = id;
    const text = JSON.stringify(msg);
    if (msg.to) {
      const c = clients.get(msg.to);
      if (c?.readyState === 1) c.send(text);
      return;
    }
    for (const [cid, c] of clients) if (cid !== id && c.readyState === 1) c.send(text);
  });

  ws.on('close', () => {
    clients.delete(id);
    for (const c of clients.values()) sendTo(c, { t: 'leave', id, host: hostId() });
    console.log(`Joueur ${id} parti (${clients.size} joueur${clients.size > 1 ? 's' : ''})`);
  });
});

server.listen(PORT, () => {
  console.log(`\nLe jeu tourne : http://localhost:${PORT}`);
  console.log(`Code de la partie : ${CODE}  (ton ami le tape pour te rejoindre)`);
  if (!fs.existsSync(path.join(ROOT, 'index.html'))) console.log('Attention : le jeu n’est pas construit. Lance d’abord « npm run build ».');
});
