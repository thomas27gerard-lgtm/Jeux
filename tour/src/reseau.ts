// Réseau : une partie à code de 4 lettres sur le serveur du site (cascade/server/server.js), qui relaie les messages.
// L'hôte (le premier arrivé, puis un autre s'il part) décide de l'ordre des dégâts. Seul, on est son propre hôte.
import { CHATEAU } from './jeu.ts';
export interface Joueur {
  id: number;
  name: string;
  slot: number;
  online: boolean;
}
export type Message = { t: string; from?: number; [k: string]: any };
const CLE = CHATEAU ? 'chateau-jeton' : 'demolition-jeton';

export class Reseau {
  private ws: WebSocket | null = null;
  seul = true;
  id = 0;
  hote = 0;
  code = '';
  joueurs: Joueur[] = [{ id: 0, name: 'Moi', slot: 0, online: true }];
  recu: (m: Message) => void = () => {};
  /** Les joueurs ou l'hôte ont changé. */
  change: () => void = () => {};
  etat: (e: 'coupé' | 'revenu' | 'perdu') => void = () => {};
  private essais = 0;
  /** Octets envoyés et reçus (mesure). */
  octets = { envoyes: 0, recus: 0 };

  get estHote(): boolean {
    return this.seul || this.hote === this.id;
  }

  connecter(quoi: { t: 'create' | 'join' | 'rejoin'; name: string; code?: string; token?: string }): Promise<void> {
    return new Promise((ok, non) => {
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      const rate = (texte: string) => {
        clearTimeout(minuteur);
        ws.onclose = null;
        ws.close();
        non(new Error(texte));
      };
      const minuteur = setTimeout(() => rate('Le serveur ne répond pas.'), 7000);
      ws.onopen = () => ws.send(JSON.stringify({ ...quoi, jeu: CHATEAU ? 'chateau' : 'tour' }));
      ws.onerror = () => rate('Serveur injoignable.');
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data) as Message;
        if (m.t === 'error') return rate(m.msg);
        if (m.t !== 'welcome') return;
        clearTimeout(minuteur);
        this.ws = ws;
        this.seul = false;
        this.essais = 0;
        [this.id, this.hote, this.code, this.joueurs] = [m.id, m.hostId, m.code, m.roster];
        sessionStorage.setItem(CLE, JSON.stringify({ code: m.code, token: m.token, name: quoi.name }));
        ws.onmessage = (ev) => {
          this.octets.recus += ev.data.length;
          this.recevoir(JSON.parse(ev.data));
        };
        ws.onclose = () => this.coupe();
        ws.onerror = null;
        this.change();
        ok();
      };
    });
  }

  private recevoir(m: Message): void {
    if (m.t === 'roster' || m.t === 'left') {
      this.joueurs = m.roster;
      this.change();
    } else if (m.t === 'host') {
      this.hote = m.id;
      this.change();
    } else this.recu(m);
  }

  /** Connexion coupée : on revient avec son jeton (le serveur garde la place une minute). */
  private coupe(): void {
    this.ws = null;
    if (this.essais === 0) this.etat('coupé');
    if (this.essais++ > 10) return this.etat('perdu');
    setTimeout(() => {
      const s = JSON.parse(sessionStorage.getItem(CLE) ?? '{}');
      this.connecter({ t: 'rejoin', name: s.name, code: s.code, token: s.token })
        .then(() => this.etat('revenu'))
        .catch(() => this.coupe());
    }, Math.min(5000, 400 * 2 ** this.essais));
  }

  private brut(m: Message): void {
    if (this.ws?.readyState !== 1) return;
    const s = JSON.stringify(m);
    this.octets.envoyes += s.length;
    this.ws.send(s);
  }
  /** À tous les autres. */
  tous(m: Message): void {
    this.brut(m);
  }
  /** À l'hôte (à soi-même si on l'est). */
  aHote(m: Message): void {
    if (this.estHote) this.recu({ ...m, t: 'act', a: m.t, from: this.id });
    else this.brut({ ...m, t: 'act', a: m.t });
  }
  /** À un seul joueur. */
  a(id: number, m: Message): void {
    this.brut({ ...m, to: id });
  }
}
