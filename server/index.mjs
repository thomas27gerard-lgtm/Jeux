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
  let url = decodeURIComponent((req.url || '/').split('?')[0]);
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
const wss = new WebSocketServer({ server, path: '/ws' });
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
  if (!fs.existsSync(path.join(ROOT, 'index.html'))) console.log('Attention : le jeu n’est pas construit. Lance d’abord « npm run build ».');
});
