// Ce qui s'affiche par-dessus le jeu : menu, objectifs, engins, aide, annonces.
import { eclaboussure } from './carnage.ts';
import { NIVEAUX } from './carte.ts';
import { GENRES, NOMS } from './parc.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const AIDES = {
  voiture: '<kbd>ZQSD</kbd> conduire &nbsp;<kbd>Espace</kbd> frein à main &nbsp;<kbd>Maj</kbd> roquette &nbsp;<kbd>R</kbd> retour au départ',
  grue: '<kbd>ZQSD</kbd> rouler &nbsp;<kbd>←→</kbd> tourner la flèche &nbsp;<kbd>↑↓</kbd> allonger &nbsp;<kbd>Espace</kbd> prendre ou poser une rampe &nbsp;<kbd>A</kbd><kbd>R</kbd> tourner la rampe',
  bull: '<kbd>ZQSD</kbd> pousser les blocs dans le trou &nbsp;<kbd>↑↓</kbd> lame &nbsp;<kbd>Maj</kbd> plus vite &nbsp;<kbd>R</kbd> retour au départ',
  pied: '<kbd>ZQSD</kbd> marcher et pousser &nbsp;<kbd>Clic</kbd> ou <kbd>F</kbd> coup de pelle (répare aussi une rampe cassée) &nbsp;<kbd>Maj</kbd> courir &nbsp;<kbd>Espace</kbd> sauter',
};
const texte = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export class Interface {
  private minuteur = 0;
  private dernier = new Map<string, string>();
  /** Le niveau choisi au menu. */
  niveau = 0;
  constructor() {
    const nom = $<HTMLInputElement>('nom');
    try {
      nom.value = localStorage.getItem('demolition-nom') ?? '';
    } catch {
      // pas de stockage
    }
    const code = new URLSearchParams(location.search).get('code');
    if (code) $<HTMLInputElement>('code').value = code.toUpperCase();
    this.niveau = Math.min(NIVEAUX.length - 1, Math.max(0, this.faits().findIndex((s) => !s)));
    this.liste('niveaux', this.niveau, (n) => (this.niveau = n));
    $('fermer').onclick = () => $('choix').classList.add('cache');
    $('autres').onclick = () => (location.href = '../');
  }
  /** Le menu : `jouer` rend une promesse, son échec s'affiche. */
  menu(jouer: (quoi: 'create' | 'join' | 'solo', nom: string, code: string) => Promise<void>): void {
    $('menu').classList.remove('cache');
    const lancer = (quoi: 'create' | 'join' | 'solo') => async () => {
      const nom = $<HTMLInputElement>('nom').value.trim() || 'Joueur';
      const code = $<HTMLInputElement>('code').value.trim().toUpperCase();
      if (quoi === 'join' && code.length !== 4) return void ($('erreur').textContent = 'Le code fait 4 lettres.');
      try {
        localStorage.setItem('demolition-nom', nom);
      } catch {
        // pas de stockage
      }
      const boutons = document.querySelectorAll<HTMLButtonElement>('#menu button');
      boutons.forEach((b) => (b.disabled = true));
      $('erreur').textContent = quoi === 'solo' ? '' : 'Connexion…';
      try {
        await jouer(quoi, nom, code);
        this.jeu();
      } catch (e) {
        $('erreur').textContent = (e as Error).message;
      }
      boutons.forEach((b) => (b.disabled = false));
    };
    $('creer').onclick = lancer('create');
    $('rejoindre').onclick = lancer('join');
    $('solo').onclick = lancer('solo');
    $('code').onkeydown = (e) => {
      if (e.key === 'Enter') void lancer('join')();
    };
  }
  /** Le meilleur temps (s) de chaque niveau réussi sur cet ordinateur. */
  private faits(): (number | null)[] {
    try {
      const t = JSON.parse(localStorage.getItem('demolition-niveaux') ?? '{}');
      return NIVEAUX.map((n) => t[n.nom] ?? null);
    } catch {
      return NIVEAUX.map(() => null);
    }
  }
  /** Niveau réussi : rend vrai si c'est un record. */
  reussi(n: number, s: number): boolean {
    const avant = this.faits()[n];
    if (avant !== null && avant <= s) return false;
    try {
      const t = Object.fromEntries(NIVEAUX.map((x, k) => [x.nom, k === n ? s : this.faits()[k]]).filter(([, v]) => v !== null));
      localStorage.setItem('demolition-niveaux', JSON.stringify(t));
    } catch {
      // pas de stockage
    }
    return true;
  }
  private liste(ou: string, choisi: number, prendre: (n: number) => void): void {
    const faits = this.faits();
    $(ou).innerHTML = NIVEAUX.map((n, k) => `<button type="button" class="niveau${k === choisi ? ' pris' : ''}"><b>${k + 1}. ${n.nom}</b><small>${'★'.repeat(n.dur)}${'☆'.repeat(5 - n.dur)}${faits[k] === null ? '' : ` &nbsp;✓ ${Math.floor(faits[k]! / 60)}:${String(faits[k]! % 60).padStart(2, '0')}`}</small></button>`).join('') + `<p>${NIVEAUX[choisi].but}</p>`;
    [...$(ou).querySelectorAll<HTMLElement>('.niveau')].forEach((b, k) => {
      b.onclick = () => {
        prendre(k);
        this.liste(ou, k, prendre);
      };
    });
  }
  /** (Hôte) Changer de niveau en pleine partie. */
  choisir(actuel: number, prendre: (n: number) => void): void {
    const ouvert = !$('choix').classList.toggle('cache');
    if (!ouvert) return;
    document.exitPointerLock?.();
    this.liste('niveaux2', actuel, (n) => {
      $('choix').classList.add('cache');
      (document.activeElement as HTMLElement | null)?.blur();
      prendre(n);
    });
  }
  jeu(): void {
    $('menu').classList.add('cache');
    $('hud').classList.remove('cache');
    (document.activeElement as HTMLElement | null)?.blur();
  }
  private mettre(id: string, html: string): void {
    if (this.dernier.get(id) === html) return;
    this.dernier.set(id, html);
    $(id).innerHTML = html;
  }
  but(debout: number, seuil: number, avales: number, objectif: number): void {
    $('jtour').style.width = `${debout * 100}%`;
    this.mettre('ttour', debout <= seuil ? 'démolie !' : `${Math.ceil(debout * 100)} %`);
    $('jtrou').style.width = `${Math.min(100, (100 * avales) / objectif)}%`;
    this.mettre('ttrou', `${avales.toLocaleString('fr')} / ${objectif.toLocaleString('fr')}`);
  }
  /** Le siège : combien d'archers restent (null : pas de siège). */
  siege(archers: number | null, total: number): void {
    $('jsiege').classList.toggle('cache', archers === null);
    if (archers === null) return;
    $('jarchers').style.width = `${(100 * archers) / total}%`;
    this.mettre('tarchers', archers ? `${archers} / ${total}` : 'tous tombés !');
  }
  partie(code: string, joueurs: { name: string; online: boolean }[], niveau: number, hote: boolean): void {
    const n = `<br><small>Niveau ${niveau + 1} : ${NIVEAUX[niveau].nom}${hote ? '<br><kbd>N</kbd> changer de niveau' : ''}</small>`;
    const noms = joueurs.map((j) => texte(j.name) + (j.online ? '' : ' (déconnecté)')).join('<br>');
    this.mettre('partie', (code ? `Code <b>${texte(code)}</b><br>${noms}` : 'Partie solo') + n);
  }
  engins(moi: number, qui: string[][]): void {
    this.mettre('engins', [...NOMS, 'À pied'].map((n, i) => `<div class="${i === Math.min(moi, 5) ? 'moi' : ''}"><kbd>${i + 1}</kbd>${n}<small>${qui[i].map(texte).join(', ') || (i < 5 ? 'libre' : '')}</small></div>`).join(''));
  }
  aide(i: number, conduit: boolean): void {
    const commun = ' &nbsp;<kbd>E</kbd> ' + (i < 5 ? 'descendre' : 'monter') + (i < 2 ? '' : ' &nbsp;<kbd>V</kbd> changer de vue') + ' &nbsp;<kbd>C</kbd> montrer un endroit &nbsp;<kbd>M</kbd> couper la musique &nbsp;<kbd>L</kbd> morceau suivant &nbsp;<kbd>G</kbd> 3, 2, 1 &nbsp;<kbd>T</kbd> lumière';
    this.mettre('aide', i < 0 ? 'Choisis un engin : <kbd>1</kbd> à <kbd>6</kbd>' : (conduit ? AIDES[GENRES[i]] : 'Tu es passager. <kbd>1</kbd> à <kbd>6</kbd> pour changer d’engin') + commun);
  }
  compteur(html: string): void {
    this.mettre('compteur', html);
    $('compteur').classList.toggle('cache', !html);
  }
  images(t: string): void {
    this.mettre('images', t);
  }
  annoncer(t: string, ms = 2600): void {
    const a = $('annonce');
    a.textContent = t;
    a.style.opacity = '1';
    clearTimeout(this.minuteur);
    this.minuteur = window.setTimeout(() => (a.style.opacity = '0'), ms);
  }
  private gouttes: HTMLCanvasElement[] = [];
  /** Du sang sur le pare-brise (jamais en plein milieu : on doit voir la route) ; il coule et s'efface. */
  sang(force: number): void {
    const la = $('sang');
    if (!this.gouttes.length)
      this.gouttes = Array.from({ length: 5 }, () => {
        const c = eclaboussure(3);
        const x = c.getContext('2d')!;
        x.globalCompositeOperation = 'source-in';
        const g = x.createRadialGradient(128, 128, 10, 128, 128, 120);
        g.addColorStop(0, 'rgba(96,3,3,.9)');
        g.addColorStop(1, 'rgba(122,5,5,.78)');
        x.fillStyle = g;
        x.fillRect(0, 0, 256, 256);
        return c;
      });
    for (let k = 0; k < 3 + Math.round(6 * force) && la.childElementCount < 26; k++) {
      const m = this.gouttes[Math.floor(Math.random() * this.gouttes.length)];
      const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
      c.getContext('2d')!.drawImage(m, 0, 0);
      const a = Math.random() * Math.PI * 2;
      const r = 27 + Math.random() * 24;
      const t = 3 + Math.random() ** 2.5 * 17 * (0.5 + force);
      c.style.cssText = `width:${t}vmin;height:${t}vmin;left:calc(${50 + Math.cos(a) * r}% - ${t / 2}vmin);top:calc(${46 + Math.sin(a) * r}% - ${t / 2}vmin);rotate:${Math.random() * 360}deg;filter:blur(${t > 9 ? 1.5 : 0.6}px)`;
      la.append(c);
      c.animate([{ opacity: 0, translate: '0 0', scale: '.5' }, { opacity: 1, translate: '0 0', scale: '1', offset: 0.02 }, { opacity: 0.85, translate: '0 1.5vh', offset: 0.45 }, { opacity: 0, translate: '0 5vh' }], { duration: 2600 + Math.random() * 1800 }).onfinish = () => c.remove();
    }
  }
  gros(t: string): void {
    const g = $('gros');
    g.style.fontSize = t.length > 6 ? 'min(84px, 9vw)' : '';
    g.textContent = t;
    g.getAnimations().forEach((a) => a.cancel());
    g.animate([{ opacity: 1, transform: 'scale(1.4)' }, { opacity: 1, transform: 'scale(1)', offset: 0.3 }, { opacity: 0, transform: 'scale(.9)' }], { duration: 950 });
  }
  fin(bilan: string | null, hote: boolean, suivant?: () => void): void {
    $('fin').classList.toggle('cache', bilan === null);
    if (bilan === null) return;
    $('bilan').innerHTML = bilan + (hote ? '' : '<br>L’hôte lance le niveau suivant.');
    $('suivant').classList.toggle('cache', !hote);
    $('suivant').onclick = () => suivant?.();
  }
}
