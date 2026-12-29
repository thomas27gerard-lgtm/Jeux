// Le combo à l'écran : chaque figure s'affiche au milieu, puis file en éclats vers la barre, sous l'objectif.
// La part claire de la barre, c'est la série en cours (à gagner) ; la part pleine, ce qui est encaissé.
import { COMBO, type Combo, POUVOIRS, pouvoir } from './combo.ts';

/** `lit` : le temps de lire une figure avant qu'elle parte (s) ; `groupe` : la même figure s'y ajoute, au plus tant de temps ; `total` : pareil pour la série encaissée ; `vol` : jusqu'à la barre. */
const ECRAN = { lit: 0.8, groupe: 1.6, total: 0.9, vol: 0.5, pile: 3, eclats: 70 } as const;
/** Le multiplicateur change de couleur : à partir de tant, celle-ci. */
const COULEURS = [[10, '#d07bff'], [7, '#ff4f7b'], [4, '#ff8a3c'], [2, '#ffd45a'], [0, '#ffffff']] as const;
export const couleur = (multi: number): string => COULEURS.find(([n]) => multi >= n)![1];

interface Mot {
  cle: string;
  nom: string;
  points: number;
  n: number;
  age: number;
  part: number;
  total: boolean;
  e: HTMLElement;
}
const STYLE = `#barre { position: absolute; left: 0; right: 0; top: calc(100% + 8px); pointer-events: none; color: #fff; text-align: left; text-shadow: 0 2px 5px rgba(0,0,0,.8); }
#barre .haut { display: flex; justify-content: space-between; align-items: baseline; padding: 0 4px 3px; font-size: 15px; font-weight: 800; }
#barre .serie { font-size: 19px; font-variant-numeric: tabular-nums; }
#barre .haut small { font-size: 12px; opacity: .85; }
#barre kbd { font: inherit; background: rgba(255,255,255,.25); border-radius: 5px; padding: 0 7px; }
#barre .tube { position: relative; height: 20px; border-radius: 11px; background: rgba(8,9,14,.72); border: 2px solid rgba(255,255,255,.75); box-sizing: border-box; overflow: hidden; }
#barre .tube b { position: absolute; inset: 0; transform-origin: left; transform: scaleX(0); transition: transform .28s cubic-bezier(.2,1.5,.5,1); }
#barre .gagner { background: repeating-linear-gradient(115deg, #fff4c8 0 9px, #ffe08a 9px 18px); opacity: .62; }
#barre .acquis { background: linear-gradient(#ffe27a, #ff9a2e); }
#barre .temps { height: 4px; margin: 3px 10px 0; border-radius: 3px; overflow: hidden; opacity: 0; background: rgba(0,0,0,.45); }
#barre .temps b { display: block; height: 100%; background: #fff; transform-origin: left; }
#barre .multi { position: absolute; left: calc(100% + 10px); bottom: -4px; font-size: 34px; line-height: 1; font-weight: 900; font-style: italic; transform-origin: left bottom; -webkit-text-stroke: 1px rgba(0,0,0,.35); }
#barre.pleine .acquis { background: linear-gradient(90deg, #b04bff, #48c8ff); }
#barre.pleine .tube { border-color: #fff; animation: barre-bat .6s infinite alternate ease-in-out; }
#barre.pleine .nom { font-size: 18px; color: #f0dcff; }
@keyframes barre-bat { from { box-shadow: 0 0 5px #b04bff; transform: scale(1); } to { box-shadow: 0 0 26px #b98bff; transform: scale(1.03, 1.18); } }
#mots { position: fixed; z-index: 3; left: 0; right: 0; bottom: 51%; display: flex; flex-direction: column; align-items: center; gap: 2px; pointer-events: none; }
#mots div { font-weight: 900; font-size: clamp(20px, 2.3vw, 34px); line-height: 1.1; color: #fff; white-space: nowrap; text-shadow: 0 0 3px #000, 0 3px 8px rgba(0,0,0,.75); }
#mots div em { font-style: normal; color: #ffd45a; margin-left: .3em; }
#mots div.gros { font-size: clamp(27px, 3.3vw, 50px); }
#mots div.total { font-size: clamp(34px, 4.2vw, 64px); } #mots div.total em { color: #7dff8a; margin: 0; }
#mots div.perdu { color: #ff5a4a; }
.eclat { position: fixed; z-index: 3; left: -8px; top: -8px; width: 16px; height: 16px; border-radius: 50%; pointer-events: none; will-change: transform; }
.chateau #annonce { top: 27%; }
.chateau #gros { top: 49%; font-size: clamp(56px, 6vw, 96px); }
#barre.pleine .aide { font-size: 16px; opacity: 1; }
.attente #barre, .attente #mots { visibility: hidden; }`;

export class PanneauCombo {
  private readonly barre = document.createElement('div');
  private readonly pile = document.createElement('div');
  private readonly b: Record<'nom' | 'serie' | 'aide' | 'tube' | 'gagner' | 'acquis' | 'temps' | 'reste' | 'multi', HTMLElement>;
  private mots: Mot[] = [];
  private vols: { reste: number; part: number; total: boolean }[] = [];
  private readonly vu = new Map<string, string>();
  private acquis = 0;
  private gagner = 0;
  private multi = 0;
  private readonly arrive: (part: number, pleine: boolean) => void;
  /** Des éclats touchent la barre : `part`, de 0 à 1, ce qu'ils valent ; `pleine` : ils viennent de la remplir. */
  constructor(arrive: (part: number, pleine: boolean) => void) {
    this.arrive = arrive;
    this.barre.id = 'barre';
    this.barre.innerHTML = '<div class="haut"><span class="nom"></span><span class="serie"></span><small class="aide"></small></div><div class="tube"><b class="gagner"></b><b class="acquis"></b></div><div class="temps"><b class="reste"></b></div><span class="multi"></span>';
    this.pile.id = 'mots';
    const q = (s: string) => this.barre.querySelector<HTMLElement>(`.${s}`)!;
    this.b = { nom: q('nom'), serie: q('serie'), aide: q('aide'), tube: q('tube'), gagner: q('gagner'), acquis: q('acquis'), temps: q('temps'), reste: q('reste'), multi: q('multi') };
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.append(style);
    document.getElementById('but')!.append(this.barre);
    document.body.append(this.pile);
  }
  /** Une figure de plus : son mot et ses points, au milieu. */
  figure(cle: string, nom: string, points: number): void {
    const deja = this.mots.find((m) => m.cle === cle && m.part < ECRAN.groupe);
    if (deja) {
      deja.n++;
      deja.points += points;
      deja.nom = nom;
      deja.age = 0;
      return this.ecrire(deja);
    }
    while (this.mots.length >= ECRAN.pile) this.partir(this.mots[0]);
    this.poser(cle, nom, points, false);
  }
  /** La série s'arrête : encaissée (son total part dans la barre) ou perdue (elle casse). */
  finir(total: number): void {
    for (const m of [...this.mots]) this.oter(m);
    if (total) return this.poser('', '', total, true);
    const e = document.createElement('div');
    e.className = 'gros perdu';
    e.textContent = 'Série perdue !';
    this.pile.append(e);
    e.animate([{ transform: 'translateX(-14px)' }, { transform: 'translateX(12px)' }, { transform: 'translateX(-8px)' }, { transform: 'none', opacity: 1, offset: 0.4 }, { transform: 'translateY(50px) rotate(5deg)', opacity: 0 }], { duration: 950, easing: 'ease-in' }).onfinish = () => e.remove();
    // Ce qui était à gagner tombe de la barre en morceaux
    const r = this.b.tube.getBoundingClientRect();
    for (let k = 0; k < 12; k++) {
      const x = r.left + r.width * (this.acquis + (this.gagner - this.acquis) * Math.random());
      this.eclat('#ff5a4a', [[x, r.bottom], [x + (Math.random() - 0.5) * 60, r.bottom + 20], [x + (Math.random() - 0.5) * 110, r.bottom + 90 + 60 * Math.random()]], 600);
    }
    this.vols = this.vols.filter((v) => v.total);
    this.gagner = this.acquis;
    this.b.tube.animate([{ transform: 'translateX(-9px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(-5px)' }, { transform: 'none' }], { duration: 260 });
  }
  private poser(cle: string, nom: string, points: number, total: boolean): void {
    const m: Mot = { cle, nom, points, n: 1, age: 0, part: 0, total, e: document.createElement('div') };
    this.mots.push(m);
    this.pile.append(m.e);
    this.ecrire(m);
  }
  private ecrire(m: Mot): void {
    m.e.className = m.total ? 'total' : m.points >= 700 ? 'gros' : '';
    m.e.textContent = m.nom + (m.n > 1 ? ` ×${m.n}` : '');
    const em = document.createElement('em');
    em.textContent = `+${m.points.toLocaleString('fr')}`;
    m.e.append(em);
    m.e.animate([{ transform: 'scale(1.55)', opacity: 0.3 }, { transform: 'scale(.94)', opacity: 1, offset: 0.6 }, { transform: 'none' }], { duration: 230, easing: 'ease-out' });
  }
  private oter(m: Mot): void {
    this.mots.splice(this.mots.indexOf(m), 1);
    m.e.remove();
  }
  /** Le mot éclate, et ses éclats volent jusqu'au bout de la barre. */
  private partir(m: Mot): void {
    const [a, r] = [m.e.getBoundingClientRect(), this.b.tube.getBoundingClientRect()];
    this.oter(m);
    const part = Math.min(1, m.points / COMBO.pleine);
    const but = r.left + r.width * Math.max(0.03, Math.min(0.98, m.total ? this.acquis : this.gagner));
    const teinte = m.total ? '#7dff8a' : couleur(this.multi);
    const n = Math.round(6 + 14 * Math.sqrt(part));
    for (let k = 0; k < n; k++) {
      const x = a.left + a.width * Math.random();
      const y = a.top + a.height * Math.random();
      this.eclat(teinte, [[x, y], [x + (x - a.left - a.width / 2) * 0.5, y + 26 * Math.random()], [but, r.top + r.height / 2]], 1000 * ECRAN.vol * (0.8 + (0.5 * k) / n));
    }
    this.vols.push({ reste: ECRAN.vol, part, total: m.total });
  }
  private eclat(teinte: string, [a, b, c]: number[][], duree: number): void {
    if (document.querySelectorAll('.eclat').length >= ECRAN.eclats) return;
    const e = document.createElement('div');
    e.className = 'eclat';
    e.style.background = '#fff';
    e.style.boxShadow = `0 0 14px 6px ${teinte}`;
    document.body.append(e);
    const la = ([x, y]: number[], s: number) => `translate(${x}px,${y}px) scale(${s})`;
    e.animate([{ transform: la(a, 0.5) }, { transform: la(b, 1.1), offset: 0.35, easing: 'ease-in' }, { transform: la(c, 0.6) }], { duration: duree }).onfinish = () => e.remove();
  }
  private mettre(ou: 'nom' | 'serie' | 'aide' | 'multi', html: string): boolean {
    if (this.vu.get(ou) === html) return false;
    this.vu.set(ou, html);
    this.b[ou].innerHTML = html;
    return true;
  }
  /** `vu` : au volant d'une voiture. */
  dessiner(c: Combo, dt: number, vu: boolean): void {
    this.barre.style.display = vu ? '' : 'none';
    this.pile.style.display = vu ? '' : 'none';
    if (!vu) {
      for (const m of [...this.mots]) this.oter(m);
      this.vols = [];
    }
    for (const m of [...this.mots]) {
      m.age += dt;
      m.part += dt;
      if (m.age > (m.total ? ECRAN.total : ECRAN.lit) || m.part > ECRAN.groupe + ECRAN.lit) this.partir(m);
    }
    // La barre ne monte que quand les éclats arrivent ; elle descend tout de suite
    const pleine = this.acquis >= 1;
    let part = 0;
    for (const v of this.vols) if ((v.reste -= dt) <= 0) part = Math.max(part, v.part);
    this.vols = this.vols.filter((v) => v.reste > 0);
    const totalEnRoute = this.vols.some((v) => v.total) || this.mots.some((m) => m.total);
    if (!totalEnRoute || c.jauge < this.acquis) this.acquis = c.jauge;
    const vise = Math.min(1, c.jauge + (c.points * c.multi) / COMBO.pleine);
    if (part || (!this.mots.length && !this.vols.length)) this.gagner = vise;
    this.gagner = Math.max(this.acquis, Math.min(this.gagner, vise));
    if (part) {
      this.b.tube.animate([{ transform: `scale(${1.02 + 0.05 * part}, ${1.35 + 0.6 * part})`, filter: 'brightness(1.9)' }, { transform: 'none', filter: 'none' }], { duration: 330, easing: 'ease-out' });
      this.arrive(part, this.acquis >= 1 && !pleine);
    }
    if (!vu) return;
    const plein = this.acquis >= 1;
    this.barre.classList.toggle('pleine', plein);
    this.b.acquis.style.transform = `scaleX(${this.acquis.toFixed(3)})`;
    this.b.gagner.style.transform = `scaleX(${this.gagner.toFixed(3)})`;
    const p = POUVOIRS[pouvoir()];
    this.mettre('nom', `${p.signe} ${p.nom}`);
    this.mettre('aide', plein ? '<kbd>A</kbd> ou <kbd>clic gauche</kbd>' : '<kbd>B</kbd> changer');
    this.mettre('serie', c.multi ? c.points.toLocaleString('fr') : '');
    if (this.mettre('multi', c.multi ? `×${c.multi}` : '') && c.multi > this.multi) {
      const s = 1 + 0.07 * c.multi;
      Object.assign(this.b.multi.style, { color: couleur(c.multi), transform: `scale(${s})` });
      this.b.multi.animate([{ transform: `scale(${s * 1.7}) rotate(-9deg)` }, { transform: `scale(${s})` }], { duration: 260, easing: 'ease-out' });
    }
    this.multi = c.multi;
    this.b.serie.style.color = couleur(c.multi);
    this.b.temps.style.opacity = c.multi ? '1' : '0';
    this.b.reste.style.transform = `scaleX(${c.multi ? Math.max(0, c.reste / c.delai).toFixed(3) : 0})`;
  }
}
