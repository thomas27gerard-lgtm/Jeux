// Connexion au serveur de partie (pour jouer à 2).
// Si le serveur n'est pas lancé, le jeu marche tout seul, comme avant.
export class Net {
  constructor() {
    this.ws = null;
    this.id = null;
    this.hostId = null;
    this.handlers = new Map();
  }

  get online() {
    return !!this.ws && this.ws.readyState === 1;
  }
  // L'hôte fait vivre les ennemis et les vagues ; l'invité les affiche.
  get isHost() {
    return !this.online || this.id === this.hostId;
  }
  get isGuest() {
    return this.online && this.id !== this.hostId;
  }

  connect(timeout = 2000) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (ok) => {
        if (!done) {
          done = true;
          resolve(ok);
        }
      };
      let ws;
      try {
        ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      } catch {
        return finish(false);
      }
      this.ws = ws;
      ws.onmessage = (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (msg.t === 'hello') {
          this.id = msg.id;
          this.hostId = msg.host;
          finish(true);
        }
        if (msg.host !== undefined) this.hostId = msg.host;
        for (const fn of this.handlers.get(msg.t) || []) fn(msg);
      };
      ws.onerror = () => finish(false);
      ws.onclose = () => {
        finish(false);
        for (const fn of this.handlers.get('disconnect') || []) fn({});
      };
      setTimeout(() => finish(false), timeout);
    });
  }

  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, []);
    this.handlers.get(type).push(fn);
  }

  send(msg) {
    if (this.online) this.ws.send(JSON.stringify(msg));
  }
}
