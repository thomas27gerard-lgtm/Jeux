// Serveur de Totally Accurate Stunt Simulator : sert le jeu (dossier dist/) et relaie les messages entre
// les joueurs d'une même partie (code à 4 lettres, 4 joueurs max ; 6 pour « Démolition à 6 », servi sous /demolition/,
// et pour « Le jeu du château », le même dossier servi sous /chateau/).
// Le navigateur de l'« hôte » gère la manche (chrono, score) ;
// si l'hôte part, un autre joueur prend le relais automatiquement.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(__dirname, '..', 'dist');
const TOUR = path.join(__dirname, '..', 'public', 'tour'); // « Démolition à 6 » (/demolition/) et « Le jeu du château » (/chateau/), construits par ../tour (npm run build)
const PORT = process.env.PORT || 8789;
const MAX_PLAYERS = 4;
const MAX_PAR_JEU = { tour: 6, chateau: 6 }; // jeux à part, avec leur propre page
const NOM_DU_JEU = { tour: 'Démolition à 6', chateau: 'Le jeu du château' };
const RECONNECT_MS = 60000;

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.fbx': 'application/octet-stream', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.svg': 'image/svg+xml', '.hdr': 'application/octet-stream' };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/sante') { res.end('ok'); return; }
  if (url.pathname === '/planche') { res.writeHead(302, { Location: '/planche/' + url.search }); res.end(); return; }
  // L'ancienne adresse de « Démolition à 6 » ; et celle, plus vieille encore, du château
  const vieux = url.pathname.match(/^\/tour(\/.*)?$/);
  if (vieux) {
    const chateau = url.searchParams.get('niveau') === 'chateau';
    res.writeHead(302, { Location: chateau ? '/chateau/' : '/demolition' + (vieux[1] ?? '/') + url.search }); res.end(); return;
  }
  let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
  let file = path.join(DIST, p), accueil = path.join(DIST, url.pathname.startsWith('/planche/') ? 'planche' : '', 'index.html');
  if (!file.startsWith(DIST)) { res.writeHead(403); res.end(); return; }
  const page = url.pathname.match(/^\/(demolition|chateau)(\/.*)?$/);
  if (page && !page[2]) { res.writeHead(302, { Location: url.pathname + '/' + url.search }); res.end(); return; }
  if (page) {
    file = path.join(TOUR, path.normalize(decodeURIComponent(page[2])));
    accueil = path.join(TOUR, 'index.html');
    if (!file.startsWith(TOUR)) { res.writeHead(403); res.end(); return; }
  }
  fs.stat(file, (err, st) => {
    if (err || st.isDirectory()) file = accueil;
    fs.readFile(file, (e, data) => {
      if (e) { res.writeHead(404); res.end('Introuvable'); return; }
      const entetes = { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': file.endsWith('index.html') ? 'no-cache' : 'public, max-age=3600' };
      // Les musiques : certains navigateurs (Safari) ne les jouent que si on peut en demander un morceau
      const audio = /^audio\//.test(entetes['Content-Type']);
      if (audio) entetes['Accept-Ranges'] = 'bytes';
      const m = audio && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
      if (m && (m[1] || m[2])) {
        const debut = m[1] ? Number(m[1]) : Math.max(0, data.length - Number(m[2]));
        const fin = m[1] && m[2] ? Math.min(Number(m[2]), data.length - 1) : data.length - 1;
        if (debut > fin) { res.writeHead(416, { 'Content-Range': `bytes */${data.length}` }); res.end(); return; }
        res.writeHead(206, { ...entetes, 'Content-Range': `bytes ${debut}-${fin}/${data.length}`, 'Content-Length': fin - debut + 1 });
        res.end(data.subarray(debut, fin + 1));
        return;
      }
      res.writeHead(200, entetes);
      res.end(data);
    });
  });
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4 * 1024 * 1024 });
const rooms = new Map(); // code -> { players: Map(id -> player), hostId }
let nextId = 1;

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
function newCode() {
  for (;;) {
    let c = ''; for (let i = 0; i < 4; i++) c += LETTERS[Math.floor(Math.random() * LETTERS.length)];
    if (!rooms.has(c)) return c;
  }
}
const send = (ws, msg) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };

function roster(room) {
  return [...room.players.values()].map((p) => ({ id: p.id, name: p.name, slot: p.slot, online: !!p.ws }));
}
function broadcast(room, msg, exceptId = null) {
  const s = JSON.stringify(msg);
  for (const p of room.players.values()) if (p.id !== exceptId && p.ws && p.ws.readyState === 1) p.ws.send(s);
}
function pickHost(room) {
  const online = [...room.players.values()].filter((p) => p.ws);
  if (!online.length) return;
  if (!room.players.get(room.hostId)?.ws) {
    room.hostId = online[0].id;
    broadcast(room, { t: 'host', id: room.hostId });
  }
}
function freeSlot(room, wanted) {
  const used = new Set([...room.players.values()].map((p) => p.slot));
  if (wanted != null && !used.has(wanted)) return wanted;
  for (let i = 0; i < room.max; i++) if (!used.has(i)) return i;
  return -1;
}

wss.on('connection', (ws) => {
  let me = null, room = null, code = null;
  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));

  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!me) {
      // première étape : créer, rejoindre ou se reconnecter
      if (m.t === 'create') {
        const jeu = Object.hasOwn(MAX_PAR_JEU, m.jeu) ? m.jeu : null;
        code = newCode(); room = { players: new Map(), hostId: null, created: Date.now(), jeu, max: MAX_PAR_JEU[jeu] || MAX_PLAYERS }; rooms.set(code, room);
      } else if (m.t === 'join' || m.t === 'rejoin') {
        code = String(m.code || '').toUpperCase().slice(0, 4);
        room = rooms.get(code);
        if (!room) { send(ws, { t: 'error', msg: 'Partie introuvable. Vérifie le code.' }); return; }
        if ((m.jeu || null) !== room.jeu) { send(ws, { t: 'error', jeu: room.jeu, msg: room.jeu ? `Ce code est celui de « ${NOM_DU_JEU[room.jeu]} » : ouvre ce jeu-là pour le rejoindre.` : 'Ce code est celui d\'un autre jeu du site.' }); room = null; return; }
        if (m.t === 'rejoin' && m.token) {
          const old = [...room.players.values()].find((p) => p.token === m.token);
          if (old) {
            if (old.ws && old.ws !== ws) try { old.ws.close(); } catch {}
            clearTimeout(old.dropTimer); old.ws = ws; me = old;
            send(ws, { t: 'welcome', code, id: me.id, token: me.token, slot: me.slot, hostId: room.hostId, roster: roster(room) });
            broadcast(room, { t: 'roster', roster: roster(room) });
            pickHost(room);
            if (room.hostId !== me.id) send(room.players.get(room.hostId)?.ws, { t: 'need-sync', id: me.id });
            return;
          }
        }
        if ([...room.players.values()].length >= room.max) { send(ws, { t: 'error', msg: `La partie est pleine (${room.max} joueurs).` }); return; }
      } else return;
      const slot = freeSlot(room, m.slot);
      me = { id: nextId++, token: Math.random().toString(36).slice(2) + Date.now().toString(36), name: String(m.name || 'Joueur').slice(0, 16), slot, ws };
      room.players.set(me.id, me);
      if (!room.hostId) room.hostId = me.id;
      send(ws, { t: 'welcome', code, id: me.id, token: me.token, slot: me.slot, hostId: room.hostId, roster: roster(room) });
      broadcast(room, { t: 'roster', roster: roster(room) }, me.id);
      if (room.hostId !== me.id) send(room.players.get(room.hostId)?.ws, { t: 'need-sync', id: me.id });
      return;
    }
    // ensuite : relais
    if (m.t === 'ping') { send(ws, { t: 'pong', at: m.at }); return; }
    m.from = me.id;
    if (m.t === 'slot') { // changer de personnage
      const s = freeSlot(room, m.slot);
      if (s === m.slot) { me.slot = s; broadcast(room, { t: 'roster', roster: roster(room) }); }
      return;
    }
    if (m.to != null) { send(room.players.get(m.to)?.ws, m); return; } // message privé (voix, hôte → joueur)
    if (m.t === 'act' || m.t === 'p') { // vers l'hôte (et les autres pour 'p')
      if (m.t === 'act') { send(room.players.get(room.hostId)?.ws, m); return; }
    }
    broadcast(room, m, me.id);
  });

  ws.on('close', () => {
    if (!me || !room) return;
    if (me.ws !== ws) return;
    me.ws = null;
    broadcast(room, { t: 'roster', roster: roster(room) });
    pickHost(room);
    me.dropTimer = setTimeout(() => {
      room.players.delete(me.id);
      broadcast(room, { t: 'left', id: me.id, roster: roster(room) });
      if (room.players.size === 0) rooms.delete(code);
    }, RECONNECT_MS);
  });
});

// détecte les connexions mortes
setInterval(() => {
  for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; ws.ping(); }
  for (const [c, r] of rooms) if (r.players.size === 0 && Date.now() - r.created > 3600e3) rooms.delete(c);
}, 15000);

server.listen(PORT, () => console.log(`Crash-Trou : serveur prêt sur http://localhost:${PORT}`));
