// Serveur de partie : il sert le jeu (dossier client/dist) et fait passer les messages
// entre les joueurs (WebSocket sur /ws). Lancement : npm run serveur  (port 8080)
//
// Deux façons de l'utiliser :
//  - sur ton PC (Jouer-a-2.bat) : une seule partie, son code s'affiche dans ton jeu ;
//  - en ligne (MODE=en-ligne, sur l'hébergeur) : chacun peut « Créer une partie »,
//    qui reçoit son propre code ; l'ami tape ce code pour rejoindre.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT) || 8080;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../client/dist');
const ONLINE = process.env.MODE === 'en-ligne';
const MAX_PLAYERS = 2;
const MAX_ROOMS = 200;
const EMPTY_ROOM_MS = 30 * 60 * 1000; // une partie vide est fermée au bout de 30 minutes

// Codes de partie : 4 lettres faciles à lire (sans O/0, I/1…)
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');

// Les parties : code → { clients (id → socket), emptySince }
const rooms = new Map();
function createRoom() {
  let code;
  do code = newCode();
  while (rooms.has(code));
  rooms.set(code, { clients: new Map(), emptySince: Date.now() });
  return code;
}
// Sur le PC : une seule partie, qui change à chaque lancement
const LOCAL_CODE = ONLINE ? null : createRoom();

setInterval(() => {
  const now = Date.now();
  for (const [code, r] of rooms) if (code !== LOCAL_CODE && r.clients.size === 0 && now - r.emptySince > EMPTY_ROOM_MS) rooms.delete(code);
}, 60000).unref();

// Sur le PC, celui qui joue devant l'écran n'a pas besoin du code. Les visiteurs venus par le tunnel, si.
function isLocal(req) {
  if (ONLINE) return false;
  const a = req.socket.remoteAddress || '';
  const loop = a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
  const viaTunnel = req.headers['x-forwarded-for'] || req.headers['cf-connecting-ip'] || req.headers['ngrok-trace-id'];
  return loop && !viaTunnel;
}
// La partie du joueur (d'après son cookie), ou null
function roomCode(req) {
  if (isLocal(req)) return LOCAL_CODE;
  for (const c of (req.headers.cookie || '').split(';')) {
    const [k, v] = c.trim().split('=');
    if (k === 'partie' && rooms.has(v)) return v;
  }
  return null;
}
const joinCookie = (code) => `partie=${code}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${ONLINE ? '; Secure' : ''}`;

// Trop d'essais ratés depuis la même adresse : on fait patienter une minute
const tries = new Map();
function clientIp(req) {
  return String(req.headers['fly-client-ip'] || req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim();
}
function tooManyTries(req) {
  const ip = clientIp(req);
  const now = Date.now();
  const t = tries.get(ip) || { n: 0, since: now };
  if (now - t.since > 60000) Object.assign(t, { n: 0, since: now });
  t.n++;
  tries.set(ip, t);
  return t.n > 8;
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, t] of tries) if (now - t.since > 60000) tries.delete(ip);
}, 60000).unref();

function joinPage(error = '') {
  const create = ONLINE
    ? `<form method="post" action="/creer"><button class="big">Créer une partie</button><p class="small">Tu auras un code à donner à ton ami.</p></form><div class="or">ou</div>`
    : '';
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Chantier dans la forêt</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0d0f14;color:#eee;font-family:system-ui,sans-serif}
.box{background:#1a1d25;padding:32px 36px;border-radius:14px;border:2px solid #f2a516;text-align:center;max-width:340px}
h1{margin:0 0 18px;color:#f2a516;font-size:24px}p{color:#aab;margin:0 0 20px}.small{font-size:13px;margin:10px 0 0}
.or{color:#667;margin:22px 0;font-size:14px}
input{font-size:34px;letter-spacing:10px;text-align:center;text-transform:uppercase;width:200px;padding:10px;border-radius:8px;border:2px solid #444;background:#0d0f14;color:#fff}
button{display:block;margin:18px auto 0;font-size:18px;padding:12px 28px;border:0;border-radius:8px;background:#f2a516;color:#111;font-weight:bold;cursor:pointer}
button.big{margin:0 auto;font-size:20px;padding:14px 32px}
.err{color:#ff6b5b;margin:14px 0 0}</style></head><body><div class="box">
<h1>Chantier dans la forêt</h1>${create}
<form method="post" action="/rejoindre"><p>Entre le code affiché sur l'écran de ton ami</p>
<input name="code" maxlength="4" autocomplete="off" ${ONLINE ? '' : 'autofocus'} required><button>Rejoindre la partie</button>
${error ? `<p class="err">${error}</p>` : ''}</form></div></body></html>`;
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

function readBody(req, cb) {
  let body = '';
  req.on('data', (d) => {
    body += d;
    if (body.length > 200) req.destroy();
  });
  req.on('end', () => cb(new URLSearchParams(body)));
}

// --- Les fichiers du jeu
const server = http.createServer((req, res) => {
  let url;
  try {
    url = decodeURIComponent((req.url || '/').split('?')[0]);
  } catch {
    res.writeHead(400).end();
    return;
  }
  // l'hébergeur vérifie que le serveur répond
  if (url === '/sante') {
    res.writeHead(200).end('ok');
    return;
  }
  // le jeu demande le code de la partie pour l'afficher en haut à droite
  if (url === '/code') {
    const code = ONLINE ? roomCode(req) : isLocal(req) ? LOCAL_CODE : null;
    res.writeHead(code ? 200 : 403, { 'Content-Type': 'application/json' }).end(JSON.stringify(code ? { code } : {}));
    return;
  }
  // en ligne : nouvelle partie
  if (ONLINE && url === '/creer' && req.method === 'POST') {
    if (rooms.size >= MAX_ROOMS) {
      res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8' }).end(joinPage('Trop de parties en cours : réessaie dans un moment.'));
      return;
    }
    res.writeHead(303, { 'Set-Cookie': joinCookie(createRoom()), Location: '/' }).end();
    return;
  }
  // l'ami envoie le code
  if (url === '/rejoindre' && req.method === 'POST') {
    readBody(req, (params) => {
      if (tooManyTries(req)) {
        res.writeHead(429, { 'Content-Type': 'text/html; charset=utf-8' }).end(joinPage('Trop d’essais : attends une minute.'));
        return;
      }
      const code = (params.get('code') || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8' }).end(joinPage('Ce n’est pas le bon code. Regarde bien l’écran de ton ami.'));
        return;
      }
      if (room.clients.size >= MAX_PLAYERS) {
        res.writeHead(409, { 'Content-Type': 'text/html; charset=utf-8' }).end(joinPage('Cette partie est déjà pleine.'));
        return;
      }
      res.writeHead(303, { 'Set-Cookie': joinCookie(code), Location: '/' }).end();
    });
    return;
  }
  // en ligne : quitter la partie (revient à l'écran d'accueil)
  if (url === '/quitter') {
    res.writeHead(303, { 'Set-Cookie': 'partie=; Path=/; Max-Age=0', Location: '/' }).end();
    return;
  }
  // sans code : seulement l'écran d'accueil (les fichiers du jeu restent protégés)
  if (!roomCode(req)) {
    if (url === '/' || url === '/index.html') res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(joinPage());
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
    const headers = { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Content-Length': st.size };
    // les fichiers du jeu (modèles 3D, sons) gardés par le navigateur : plus rapide la 2e fois
    headers['Cache-Control'] = url === '/index.html' ? 'no-store' : 'private, max-age=86400';
    res.writeHead(200, headers);
    fs.createReadStream(file).pipe(res);
  });
});

// --- Les messages entre joueurs
const wss = new WebSocketServer({ server, path: '/ws', verifyClient: ({ req }) => !!roomCode(req) });
let nextId = 1;
const hostOf = (room) => room.clients.keys().next().value ?? null; // le premier arrivé est l'hôte

function sendTo(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}

wss.on('connection', (ws, req) => {
  const code = roomCode(req);
  const room = code && rooms.get(code);
  if (!room) {
    ws.close(1008, 'Partie introuvable');
    return;
  }
  const { clients } = room;
  if (clients.size >= MAX_PLAYERS) {
    ws.close(1013, 'Partie pleine');
    return;
  }
  const id = nextId++;
  clients.set(id, ws);
  sendTo(ws, { t: 'hello', id, host: hostOf(room) });
  for (const [cid, c] of clients) if (cid !== id) sendTo(c, { t: 'join', id, host: hostOf(room) });
  console.log(`[${code}] joueur ${id} connecté (${clients.size} joueur${clients.size > 1 ? 's' : ''}, ${rooms.size} partie${rooms.size > 1 ? 's' : ''})`);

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
    if (clients.size === 0) room.emptySince = Date.now();
    for (const c of clients.values()) sendTo(c, { t: 'leave', id, host: hostOf(room) });
    console.log(`[${code}] joueur ${id} parti (${clients.size} joueur${clients.size > 1 ? 's' : ''})`);
  });
});

server.listen(PORT, () => {
  if (ONLINE) {
    console.log(`\nServeur en ligne prêt (port ${PORT}).`);
  } else {
    console.log(`\nLe jeu tourne : http://localhost:${PORT}`);
    console.log(`Code de la partie : ${LOCAL_CODE}  (ton ami le tape pour te rejoindre)`);
  }
  if (!fs.existsSync(path.join(ROOT, 'index.html'))) console.log('Attention : le jeu n’est pas construit. Lance d’abord « npm run build ».');
});
