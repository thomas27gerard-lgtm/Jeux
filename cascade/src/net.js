// Réseau : connexion au serveur de parties (code à 4 lettres).
// En solo, le même objet sert de « boucle locale » : on est l'hôte et les actions
// sont exécutées tout de suite. Le jeu n'a donc qu'une seule façon de faire.

const TOKEN_KEY = 'crashtrou-token';

export class Net {
  constructor() {
    this.ws = null; this.online = false; this.solo = true;
    this.id = 0; this.slot = 2; this.hostId = 0; this.code = null; this.roster = [];
    this.handlers = {}; this.queue = [];
    this.retry = 0; this.closedByUs = false;
    this.ping = 0;
  }
  get isHost() { return this.solo || this.hostId === this.id; }
  on(t, f) { (this.handlers[t] ||= []).push(f); }
  emit(t, m) { (this.handlers[t] || []).forEach((f) => f(m)); }

  url() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    return `${proto}://${location.host}/ws`;
  }
  static available() { return /^https?:$/.test(location.protocol) && !location.host.includes('claudeusercontent') && !location.host.includes('claude.ai'); }

  // what : { t: 'create' | 'join', code, name, slot }
  connect(what) {
    return new Promise((resolve, reject) => {
      let ws;
      try { ws = new WebSocket(this.url()); } catch (e) { reject(new Error('Connexion impossible')); return; }
      this.ws = ws; this.closedByUs = false;
      const timer = setTimeout(() => { reject(new Error('Le serveur ne répond pas')); try { ws.close(); } catch {} }, 6000);
      ws.onopen = () => ws.send(JSON.stringify(what));
      ws.onerror = () => { clearTimeout(timer); reject(new Error('Serveur injoignable (le multijoueur marche sur le site en ligne)')); };
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.t === 'error') { clearTimeout(timer); reject(Object.assign(new Error(m.msg), { jeu: m.jeu })); return; }
        if (m.t === 'welcome') {
          clearTimeout(timer);
          this.solo = false; this.online = true; this.retry = 0;
          this.id = m.id; this.slot = m.slot; this.hostId = m.hostId; this.code = m.code; this.roster = m.roster;
          sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ code: m.code, token: m.token, t: Date.now(), name: what.name, slot: m.slot }));
          this.emit('roster', this.roster); this.emit('host', this.hostId);
          resolve(m);
          ws.onmessage = (e2) => this.receive(JSON.parse(e2.data));
          ws.onclose = () => this.lost();
          return;
        }
      };
    });
  }

  receive(m) {
    if (m.t === 'roster' || m.t === 'left') { this.roster = m.roster; this.emit('roster', this.roster); if (m.t === 'left') this.emit('left', m.id); return; }
    if (m.t === 'host') { this.hostId = m.id; this.emit('host', m.id); return; }
    if (m.t === 'pong') { this.ping = performance.now() - m.at; return; }
    this.emit(m.t, m);
  }

  // connexion perdue : on réessaie avec le jeton de reconnexion
  lost() {
    this.online = false;
    if (this.closedByUs) return;
    this.emit('status', 'reconnexion');
    const saved = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null');
    if (!saved || this.retry > 12) { this.emit('status', 'perdu'); return; }
    const wait = Math.min(5000, 400 * 2 ** this.retry++);
    setTimeout(() => {
      this.connect({ t: 'rejoin', code: saved.code, token: saved.token, name: saved.name })
        .then(() => this.emit('status', 'ok'))
        .catch(() => this.lost());
    }, wait);
  }

  static savedSession() {
    const s = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null');
    return s && Date.now() - s.t < 55000 ? s : null;
  }
  touchSaved() {
    const s = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null');
    if (s) { s.t = Date.now(); s.slot = this.slot; sessionStorage.setItem(TOKEN_KEY, JSON.stringify(s)); }
  }

  // envoi brut (rien en solo)
  send(m) { if (this.online && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }

  // événement pour tout le monde (moi compris, immédiatement)
  broadcast(t, data = {}) {
    const m = { ...data, t, from: this.id };
    this.send(m);
    this.emit(t, m);
  }
  // action à valider par l'hôte
  act(a, data = {}) {
    const m = { ...data, t: 'act', a, from: this.id, slot: this.slot };
    if (this.isHost) this.emit('act', m);
    else this.send(m);
  }
  to(id, t, data = {}) { this.send({ ...data, t, to: id }); }
  leave() { this.closedByUs = true; sessionStorage.removeItem(TOKEN_KEY); try { this.ws?.close(); } catch {} }
}
