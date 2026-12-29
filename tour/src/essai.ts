// Le mode test (touche 9, pour l'hôte) : un panneau pour débloquer ou bloquer chaque pouvoir et chaque amélioration, et,
// dans l'arène, le mode expert : la difficulté des ennemis en direct, et les vagues à la demande.
import { achats, ARBRE, ARTICLES, BULLDOZER, ditDe, MIEUX, REMORQUES } from './boutique.ts';
import { type Ennemi, NORMAL, type Reglages, vague } from './vagues.ts';

export interface Options {
  intuable: boolean;
  points: boolean;
  barre: boolean;
}
const OPTIONS: [keyof Options, string][] = [['intuable', 'Intuable'], ['points', 'Points illimités'], ['barre', 'Barre spéciale toujours pleine']];
/** [réglage, titre, aide, de, à, pas, unité] */
const CURSEURS: [Exclude<keyof Reglages, 'auto'>, string, string, number, number, number, string][] = [
  ['nombre', 'Nombre d’ennemis', 'À partir de la prochaine vague', 0.25, 4, 0.25, ' ×'],
  ['vie', 'Vie des ennemis', 'Les prochains à sortir encaissent plus de chocs', 0.5, 5, 0.5, ' ×'],
  ['degats', 'Dégâts des ennemis', 'Ce qu’ils enlèvent à ta voiture', 0, 5, 0.25, ' ×'],
  ['vitesse', 'Vitesse des ennemis', '', 0.25, 2.5, 0.25, ' ×'],
  ['boost', 'Force du giga boost sur les tours', 'Plus bas : il faut plus de passages', 0.25, 3, 0.25, ' ×'],
  ['pause', 'Pause entre deux vagues', '', 0, 30, 1, ' s'],
];
const ENNEMIS: [Ennemi, string][] = [['archer', 'Archers'], ['porteur', 'Boucliers'], ['cavalier', 'Cavaliers'], ['char', 'Charrettes'], ['costaud', 'Costauds']];
const GARDE = 'chateau-mode-test';
const beau = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

export interface Faire {
  fixer(etat: number[]): void;
  /** Une option ou un réglage a changé. */
  change(): void;
  vague(n: number): void;
  sortir(e: Ennemi, n: number): void;
  arreter(): void;
  enlever(): void;
  relever(): void;
  pleine(): void;
  quitter(): void;
}
const curseur = ([k, t, aide, de, a, pas]: (typeof CURSEURS)[number]): string => `<label class="curseur"><span>${t}</span><output></output><input type="range" data-r="${k}" min="${de}" max="${a}" step="${pas}">${aide ? `<small>${aide}</small>` : ''}</label>`;
/** Le texte à coller dans la conversation. */
export const enTexte = (r: Reglages): string => `Mes réglages de l’arène\n${CURSEURS.map(([k, , , , , , u]) => `${k} ${beau(r[k])}${u.trim() === 's' ? ' s' : ''}`).join(' | ')} | vagues ${r.auto ? 'automatiques' : 'à la main'}`;

export class Essai {
  readonly options: Options = { intuable: false, points: false, barre: false };
  readonly reglages: Reglages = { ...NORMAL };
  private readonly racine = document.createElement('div');
  private onglet: 'cases' | 'arene' = 'cases';
  private combien = 5;
  private numero = 1;
  private readonly faire: Faire;

  constructor(faire: Faire) {
    this.faire = faire;
    try {
      const l = JSON.parse(localStorage.getItem(GARDE) ?? '{}');
      for (const [k] of OPTIONS) this.options[k] = l.options?.[k] === true;
      for (const [k, , , de, a] of CURSEURS) if (Number.isFinite(l.reglages?.[k])) this.reglages[k] = Math.min(a, Math.max(de, l.reglages[k]));
    } catch {
      // pas de stockage
    }
    const r = this.racine;
    r.id = 'essai';
    r.className = 'cache';
    r.innerHTML = `<header><b>★ Mode test</b><button data-f="cacher" title="Cacher (touche 9)">✕</button></header><div class="corps">
<div class="onglets"><button data-o="cases">Débloquer</button><button data-o="arene">Arène expert</button></div>
<div data-page="cases"><section>${OPTIONS.map(([k, t]) => `<label class="case"><input type="checkbox" data-c="${k}"> ${t}</label>`).join('')}<div class="rang"><button data-f="pleine">Remplir ma barre</button></div>${CURSEURS.filter(([k]) => k === 'boost').map(curseur).join('')}</section>
<section><div class="rang"><button class="fort" data-f="tout">Tout débloquer</button><button data-f="rien">Tout bloquer</button></div><div class="liste"></div></section>
<section><div class="rang"><button data-f="quitter">Quitter le mode test</button></div><small>Tu retrouves ce que tu avais acheté avant.</small></section></div>
<div data-page="arene"><section><h3>Lancer une vague</h3><label class="case">Vague n° <input type="number" data-n="numero" min="1" max="99" value="1"></label><p class="suivi" data-dit></p>
<div class="rang"><button class="fort" data-f="vague">Lancer cette vague</button></div><label class="case"><input type="checkbox" data-c="auto"> Les vagues s’enchaînent toutes seules</label></section>
<section><h3>Faire apparaître devant toi</h3><label class="case">Combien <input type="number" data-n="combien" min="1" max="40" value="5"></label><div class="rang plusieurs">${ENNEMIS.map(([e, t]) => `<button data-e="${e}">${t}</button>`).join('')}</div></section>
<section><div class="rang plusieurs"><button data-f="arreter">Arrêter les vagues</button><button data-f="enlever">Enlever les ennemis</button><button data-f="relever">Relever les tours</button></div></section>
<section><h3>Difficulté</h3>${CURSEURS.map(curseur).join('')}<div class="rang"><button data-f="normal">Difficulté normale</button></div></section>
<section><div class="rang"><button class="fort" data-f="copier">Copier mes réglages</button></div><textarea readonly rows="4" aria-label="Mes réglages"></textarea><small>Colle ce texte dans notre conversation, et je le mets dans le jeu.</small></section></div></div>`;
    document.body.append(r);
    for (const e of ['wheel', 'mousedown', 'pointerdown', 'mouseup', 'pointerup']) r.addEventListener(e, (x) => x.stopPropagation(), { passive: true });
    r.addEventListener('input', (e) => {
      const c = e.target as HTMLInputElement;
      if (c.dataset.r) this.reglages[c.dataset.r as 'vie'] = +c.value;
      else if (c.dataset.c === 'auto') this.reglages.auto = c.checked;
      else if (c.dataset.c) this.options[c.dataset.c as keyof Options] = c.checked;
      else if (c.dataset.n) return void ((this[c.dataset.n as 'numero'] = Math.max(1, Math.min(+c.max, Math.round(+c.value) || 1))), this.dire());
      else return;
      this.garder();
    });
    // (Les touches restent à la voiture)
    r.addEventListener('change', (e) => (e.target as HTMLElement).blur());
    r.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      b.blur();
      this.clic(b);
    });
  }
  private clic(b: HTMLElement): void {
    const { o, e, k, f } = b.dataset;
    if (o) this.onglet = o as 'cases';
    if (e) this.faire.sortir(e as Ennemi, this.combien);
    // (Une case déjà prise : on revient juste avant elle)
    if (k) this.faire.fixer(achats.map((n, j) => (j !== +k ? n : +b.dataset.v! === n ? n - 1 : +b.dataset.v!)));
    if (f === 'cacher') this.montrer(false);
    if (f === 'tout') this.faire.fixer(achats.map((n, j) => (cases().includes(j) ? ARTICLES[j].prix.length : n)));
    if (f === 'rien') this.faire.fixer(achats.map((n, j) => (cases().includes(j) ? 0 : n)));
    if (f === 'normal') Object.assign(this.reglages, NORMAL), this.garder();
    if (f === 'copier') void this.copier(b);
    if (f === 'vague') this.faire.vague(this.numero);
    if (f === 'pleine' || f === 'arreter' || f === 'enlever' || f === 'relever' || f === 'quitter') this.faire[f]();
    if (f === 'arreter') (this.reglages.auto = false), this.garder();
    this.dessiner();
  }
  get ouvert(): boolean {
    return !this.racine.classList.contains('cache');
  }
  montrer(oui: boolean): void {
    this.racine.classList.toggle('cache', !oui);
    if (!oui) return;
    document.exitPointerLock?.();
    this.onglet = ARBRE.arene ? this.onglet : 'cases';
    this.dessiner();
  }
  /** Ce qu'on voit suit le jeu. */
  dessiner(): void {
    if (!this.ouvert) return;
    const r = this.racine;
    r.querySelector<HTMLElement>('.onglets')!.classList.toggle('cache', !ARBRE.arene);
    r.querySelectorAll<HTMLElement>('[data-o]').forEach((b) => b.classList.toggle('pris', b.dataset.o === this.onglet));
    r.querySelectorAll<HTMLElement>('[data-page]').forEach((p) => p.classList.toggle('cache', p.dataset.page !== this.onglet));
    r.querySelectorAll<HTMLInputElement>('[data-c]').forEach((c) => (c.checked = c.dataset.c === 'auto' ? this.reglages.auto : this.options[c.dataset.c as keyof Options]));
    r.querySelectorAll<HTMLInputElement>('[data-r]').forEach((c) => {
      const k = c.dataset.r as 'vie';
      c.value = String(this.reglages[k]);
      c.parentElement!.querySelector('output')!.textContent = beau(this.reglages[k]) + CURSEURS.find((q) => q[0] === k)![6];
    });
    r.querySelector('.liste')!.innerHTML = cases().map((k) => {
      const a = ARTICLES[k];
      const n = achats[k];
      const boutons = a.prix.map((_, j) => `<button data-k="${k}" data-v="${j + 1}" class="${j < n ? 'pris' : ''}" title="${ditDe(k, j)}">${a.prix.length > 1 ? j + 1 : n ? 'Débloqué' : 'Bloqué'}</button>`).join('');
      return `<div class="ligne ${n ? '' : 'non'}"><b>${a.signe} ${a.nom}</b><span>${boutons}</span><small>${n ? ditDe(k, n - 1) : a.dit}</small></div>`;
    }).join('');
    r.querySelector('textarea')!.value = enTexte(this.reglages);
    this.dire();
  }
  /** Ce que contient la vague choisie. */
  private dire(): void {
    const v = vague(this.numero);
    this.racine.querySelector('[data-dit]')!.textContent = `${v.nom} : ${ENNEMIS.filter(([e]) => v.qui[e]).map(([e, t]) => `${v.qui[e]} ${t.toLowerCase()}`).join(', ')}`;
  }
  private garder(): void {
    try {
      localStorage.setItem(GARDE, JSON.stringify({ options: this.options, reglages: this.reglages }));
    } catch {
      // pas de stockage
    }
    this.faire.change();
    this.dessiner();
  }
  private async copier(b: HTMLElement): Promise<void> {
    let fait = true;
    try {
      await navigator.clipboard.writeText(enTexte(this.reglages));
    } catch {
      this.racine.querySelector('textarea')!.select();
      fait = document.execCommand('copy');
    }
    b.textContent = fait ? 'Copié !' : 'Fais Ctrl + C';
    setTimeout(() => (b.textContent = 'Copier mes réglages'), 1800);
  }
}
/** Tout ce qui se débloque dans ce niveau : les pouvoirs d'abord. */
const cases = (): number[] => [...new Set([...MIEUX, ...(ARBRE.engins ? [BULLDOZER] : []), REMORQUES, ...ARBRE.etal])].filter((k) => (k !== REMORQUES || ARBRE.etal.includes(k)) && !ARTICLES[k].sansFin);
