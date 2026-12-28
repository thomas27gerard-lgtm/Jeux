// Le simulateur de tours (/chateau/?simulateur) : une tour en bois et une tour en pierre, leurs réglages à changer en
// direct, et des voitures à lancer dessus. La casse est celle du jeu (casse.ts) : ce qu'on trouve ici vaut pour les niveaux.
import { REGLAGES, type Reglage } from './casse.ts';

type Tour = 'bois' | 'pierre';
/** Un tir : la tour visée, à quelle hauteur (m), à quelle vitesse (km/h), d'où (degrés), avec la roquette ou pas. */
export interface Tir {
  tour: Tour;
  haut: number;
  vitesse: number;
  angle: number;
  roquette: boolean;
}
/** [réglage, nom court pour la copie, titre, ce que ça fait, de, à, pas, unité] */
const CURSEURS: [keyof Reglage, string, string, string, number, number, number, string][] = [
  ['blocs', 'blocs', 'Blocs cassés par choc', 'Plus il y en a, plus le trou est gros', 2, 60, 1, ''],
  ['largeur', 'largeur', 'Largeur du trou', 'Jusqu’où la voiture casse autour d’elle', 1, 6, 0.2, ' m'],
  ['vitesse', 'vitesse', 'Bonus de vitesse', 'Blocs en plus par tranche de 10 km/h au-dessus de 70', 0, 8, 0.5, ''],
  ['roquette', 'roquette', 'Bonus de la roquette', 'Blocs en plus quand elle est allumée', 0, 40, 1, ''],
  ['coups', 'coups', 'Coups pour casser un bloc', '1 : il casse tout de suite. Plus : il change de couleur avant', 1, 5, 1, ''],
  ['autour', 'autour', 'Dégâts autour du trou', 'De combien de couleurs les blocs voisins s’abîment', 0, 2, 1, ''],
  ['debris', 'debris', 'Force des débris', 'Ce qu’abîment les morceaux qui tombent (9 : ils cassent un bloc)', 0, 9, 1, ''],
  ['vide', 'vide', 'Tient au-dessus du vide', 'Petit : les bords tombent vite. Grand : ils restent en l’air', 0.2, 5, 0.1, ' m'],
  ['trou', 'trou', 'Trou pour que le haut tombe', 'La part du tour à casser, à une hauteur', 15, 85, 1, ' %'],
  ['attente', 'attente', 'Attente avant la chute', 'Le temps qu’elle craque avant de tomber', 0, 4, 0.1, ' s'],
  ['reste', 'reste', 'Abattue quand il en reste', 'Ce qui peut rester debout quand la tour est gagnée', 5, 70, 1, ' %'],
];
const NOMS: Record<Tour, string> = { bois: 'Tour en bois', pierre: 'Tour en pierre' };
const GARDES = 'simulateur-tours';
const DEPART: Record<Tour, Reglage> = structuredClone(REGLAGES);
const beau = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

/** Le texte à coller dans la conversation. */
export function enTexte(): string {
  const ligne = (t: Tour) => `${t === 'bois' ? 'BOIS' : 'PIERRE'} : ${CURSEURS.map(([k, nom]) => `${nom} ${Math.round(REGLAGES[t][k] * 100) / 100}`).join(' | ')}`;
  return `Mes réglages des tours\n${ligne('bois')}\n${ligne('pierre')}`;
}

export class Simulateur {
  private tir: Tir = { tour: 'bois', haut: 8, vitesse: 80, angle: 0, roquette: false };
  private readonly racine = document.createElement('div');
  private readonly suivi: Record<Tour, HTMLElement>;

  constructor(faire: { lancer: (t: Tir, combien: number) => void; neuf: () => void; change: () => void }) {
    try {
      const l = JSON.parse(localStorage.getItem(GARDES) ?? '{}');
      for (const t of ['bois', 'pierre'] as const) for (const [k, , , , de, a] of CURSEURS) if (Number.isFinite(l[t]?.[k])) REGLAGES[t][k] = Math.min(a, Math.max(de, l[t][k]));
    } catch {
      // pas de stockage : on part des réglages du jeu
    }
    const r = this.racine;
    r.id = 'simu';
    r.innerHTML = `<header><b>Simulateur de tours</b><button data-f="plier" title="Replier">–</button></header>
<div class="corps">
<div class="onglets"><button data-t="bois">Tour en bois</button><button data-t="pierre">Tour en pierre</button></div>
<section><h3>Lancer une voiture</h3>
${this.ligne('haut', 'Hauteur du choc', '', 2.6, 13, 0.2)}${this.ligne('vitesse', 'Vitesse', '', 40, 160, 5)}${this.ligne('angle', 'Côté', 'Tourne autour de la tour', -180, 180, 15)}
<label class="case"><input type="checkbox" data-c="roquette"> Roquette allumée</label>
<div class="rang"><button class="fort" data-f="un">Lancer</button><button data-f="cinq">Lancer 5 fois</button></div>
<div class="rang"><button data-f="neuf">Remettre les tours à neuf</button></div>
<p class="suivi" data-s="bois"></p><p class="suivi" data-s="pierre"></p></section>
<section><h3 data-nom></h3>${CURSEURS.map(([k, , titre, aide, de, a, pas]) => this.ligne(k, titre, aide, de, a, pas)).join('')}
<div class="rang"><button data-f="depart">Réglages de départ</button></div></section>
<section><div class="rang"><button class="fort" data-f="copier">Copier mes réglages</button></div>
<textarea readonly rows="5" aria-label="Mes réglages"></textarea><small>Colle ce texte dans notre conversation, et je le mets dans les niveaux.</small></section>
</div>`;
    document.body.append(r);
    document.body.classList.add('simulateur');
    this.suivi = { bois: r.querySelector('[data-s=bois]')!, pierre: r.querySelector('[data-s=pierre]')! };
    // (Les flèches et les lettres restent à la voiture ; la molette, au panneau)
    r.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    r.addEventListener('input', (e) => {
      const c = e.target as HTMLInputElement;
      const k = c.dataset.c;
      if (!k) return;
      if (k === 'roquette' && c.type === 'checkbox') this.tir.roquette = c.checked;
      else if (k === 'haut' || k === 'angle' || c.dataset.v) this.tir[k as 'haut' | 'angle' | 'vitesse'] = +c.value;
      else {
        REGLAGES[this.tir.tour][k as keyof Reglage] = +c.value;
        this.garder();
        faire.change();
      }
      this.montrer();
    });
    r.addEventListener('change', (e) => (e.target as HTMLElement).tagName === 'INPUT' && (e.target as HTMLElement).blur());
    r.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      b.blur();
      if (b.dataset.t) this.tir.tour = b.dataset.t as Tour;
      const f = b.dataset.f;
      if (f === 'plier') b.textContent = r.classList.toggle('plie') ? '+' : '–';
      if (f === 'un') faire.lancer({ ...this.tir }, 1);
      if (f === 'cinq') faire.lancer({ ...this.tir }, 5);
      if (f === 'neuf') faire.neuf();
      if (f === 'depart') {
        Object.assign(REGLAGES[this.tir.tour], DEPART[this.tir.tour]);
        this.garder();
        faire.change();
      }
      if (f === 'copier') void this.copier(b);
      this.montrer();
    });
    this.montrer();
  }
  private ligne(k: string, titre: string, aide: string, de: number, a: number, pas: number): string {
    // (« vitesse » est à la fois celle du tir et un réglage : le tir se reconnaît à data-v)
    const tir = titre === 'Vitesse' ? ' data-v="1"' : '';
    return `<label class="curseur"><span>${titre}</span><output></output><input type="range" data-c="${k}"${tir} min="${de}" max="${a}" step="${pas}">${aide ? `<small>${aide}</small>` : ''}</label>`;
  }
  private garder(): void {
    try {
      localStorage.setItem(GARDES, JSON.stringify(REGLAGES));
    } catch {
      // pas de stockage
    }
  }
  private async copier(b: HTMLElement): Promise<void> {
    const zone = this.racine.querySelector('textarea')!;
    let fait = true;
    try {
      await navigator.clipboard.writeText(enTexte());
    } catch {
      zone.select();
      fait = document.execCommand('copy');
    }
    b.textContent = fait ? 'Copié !' : 'Fais Ctrl + C';
    setTimeout(() => (b.textContent = 'Copier mes réglages'), 1800);
  }
  /** Ce qu'on voit suit les réglages. */
  private montrer(): void {
    const { tour } = this.tir;
    this.racine.querySelectorAll<HTMLElement>('[data-t]').forEach((b) => b.classList.toggle('pris', b.dataset.t === tour));
    this.racine.querySelector('[data-nom]')!.textContent = `Réglages : ${NOMS[tour].toLowerCase()}`;
    this.racine.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((c) => {
      const k = c.dataset.c!;
      const tir = k === 'haut' || k === 'angle' || !!c.dataset.v;
      const v = tir ? this.tir[k as 'haut' | 'angle' | 'vitesse'] : REGLAGES[tour][k as keyof Reglage];
      c.value = String(v);
      const u = tir ? { haut: ' m', angle: '°', vitesse: ' km/h' }[k as 'haut'] : CURSEURS.find((q) => q[0] === k)![7];
      c.parentElement!.querySelector('output')!.textContent = beau(v) + u;
    });
    this.racine.querySelector('textarea')!.value = enTexte();
  }
  /** Où en est chaque tour : ses chocs, et ce qu'il en reste (0 à 1). */
  suivre(tour: Tour, chocs: number, reste: number, abattue: boolean): void {
    const dit = `${NOMS[tour]} : ${chocs} choc${chocs > 1 ? 's' : ''}, il en reste ${Math.round(100 * reste)} %${abattue ? ', abattue !' : ''}`;
    if (this.suivi[tour].textContent !== dit) this.suivi[tour].textContent = dit;
  }
}
