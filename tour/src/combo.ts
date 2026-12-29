// Le combo : ce que fait un joueur au volant (déraper, écraser, casser, voler) s'enchaîne, et la série encaissée remplit
// la barre du pouvoir spécial. Chacun compte le sien, sur son ordinateur.

/** `pleine` : les points pour remplir la barre ; `delai` : pour enchaîner (s), un peu moins à chaque figure ; `usure` : la même figure, répétée dans une série, vaut de moins en moins. */
export const COMBO = { pleine: 6000, delai: 3.4, presse: 0.14, delaiMin: 1.8, usure: 0.7, multi: 12 } as const;
/** (Dans l'ordre que lit conduite.ts `special`.) */
export const POUVOIRS = [
  { nom: 'Giga boost', signe: '🚀', dit: 'à fond, tout droit : tu traverses la tour en creusant un tunnel' },
  { nom: 'Bouclier', signe: '🛡️', dit: 'une bulle prend les coups à ta place, jusqu’à ce qu’elle casse' },
  { nom: 'Zone de gel', signe: '❄️', dit: 'autour de toi, les ennemis sont figés et les tours gelées cassent bien plus' },
] as const;

export class Combo {
  /** La série en cours : ce qui a été fait, les points, le multiplicateur, et le temps qui reste (s) sur `delai`. */
  figures: { cle: string; nom: string; n: number }[] = [];
  points = 0;
  multi = 0;
  reste = 0;
  delai: number = COMBO.delai;
  /** La barre, de 0 à 1. */
  jauge = 0;
  get pleine(): boolean {
    return this.jauge >= 1;
  }
  ajouter(cle: string, nom: string, points: number): void {
    const deja = this.figures.find((f) => f.cle === cle);
    this.points += Math.round((points * COMBO.usure ** (deja?.n ?? 0)) / 10) * 10;
    if (deja) {
      deja.n++;
      deja.nom = nom;
      this.figures.push(...this.figures.splice(this.figures.indexOf(deja), 1));
    } else this.figures.push({ cle, nom, n: 1 });
    this.multi = Math.min(COMBO.multi, this.multi + 1);
    this.delai = this.reste = Math.max(COMBO.delaiMin, COMBO.delai - COMBO.presse * (this.multi - 1));
  }
  /** `tient` : en plein dérapage, en l'air… le temps ne passe pas. Rend ce qui vient d'être encaissé (0 : rien). */
  avancer(dt: number, tient: boolean): number {
    if (!this.multi || tient) return 0;
    this.reste -= dt;
    if (this.reste > 0) return 0;
    const total = this.points * this.multi;
    this.jauge = Math.min(1, this.jauge + total / COMBO.pleine);
    this.vider();
    return total;
  }
  /** Tapé un mur, ou détruit : la série est perdue (pas la barre). Rend vrai s'il y avait quelque chose à perdre. */
  perdre(): boolean {
    const avait = this.multi > 0;
    this.vider();
    return avait;
  }
  private vider(): void {
    this.figures = [];
    this.points = this.multi = this.reste = 0;
  }
}

const RANGE = 'chateau-pouvoir-2';
let choisi = 0;
try {
  choisi = Math.max(0, Math.min(POUVOIRS.length - 1, +(localStorage.getItem(RANGE) ?? 0) || 0));
} catch {
  // pas de stockage
}
export const pouvoir = () => choisi;
export function choisirPouvoir(k: number): void {
  choisi = Math.max(0, Math.min(POUVOIRS.length - 1, k));
  try {
    localStorage.setItem(RANGE, String(choisi));
  } catch {
    // pas de stockage
  }
}

const texte = { figures: '', total: '', jauge: '' };
/** Le panneau du combo, à gauche : les figures, les points × le multiplicateur, le temps qui file, et la barre. */
export class PanneauCombo {
  private readonly boite = document.createElement('div');
  private readonly q = (s: string) => this.boite.querySelector<HTMLElement>(s)!;
  constructor() {
    this.boite.id = 'combo';
    this.boite.innerHTML = '<div class="serie"><div class="figures"></div><b class="total"></b><i class="temps"><b></b></i></div><div class="special"><span></span><i><b></b></i></div>';
    const style = document.createElement('style');
    style.textContent = `#combo { position: fixed; z-index: 2; left: 16px; top: 47%; transform: translateY(-50%); width: min(290px, 27vw); pointer-events: none; color: #fff; text-shadow: 0 2px 6px rgba(0,0,0,.75); }
#combo .serie { min-height: 120px; display: flex; flex-direction: column; justify-content: flex-end; opacity: 0; transition: opacity .25s; }
#combo .serie.la { opacity: 1; }
#combo .figures { font-size: 15px; font-weight: 700; line-height: 1.35; }
#combo .total { font-size: 40px; line-height: 1.15; font-weight: 900; color: #ffd45a; font-variant-numeric: tabular-nums; transform-origin: left; }
#combo .total em { color: #ff8a3c; font-style: normal; }
#combo .serie.perdu .total, #combo .serie.perdu .total em { color: #ff5a4a; text-decoration: line-through; }
#combo .serie.gagne .total { color: #7dff8a; }
#combo i { display: block; border-radius: 6px; background: rgba(0,0,0,.45); overflow: hidden; }
#combo i b { display: block; height: 100%; width: 0; }
#combo .temps { height: 5px; margin: 2px 0 10px; } #combo .temps b { background: #fff; }
#combo .special span { display: block; font-size: 13px; font-weight: 700; margin-bottom: 4px; }
#combo .special i { height: 13px; } #combo .special i b { background: linear-gradient(90deg, #ff9a2e, #ffd45a); transition: width .4s; }
#combo .special.pleine i b { background: linear-gradient(90deg, #b04bff, #48c8ff); }
#combo .special.pleine i { animation: combo-bat .7s infinite alternate; }
#combo .special.pleine span { font-size: 17px; color: #d9b3ff; }
#combo kbd { font: inherit; background: rgba(255,255,255,.22); border-radius: 5px; padding: 1px 7px; }
@keyframes combo-bat { from { box-shadow: 0 0 4px #b04bff; } to { box-shadow: 0 0 20px #b04bff; } }
.attente #combo { visibility: hidden; }`;
    document.head.append(style);
    (document.getElementById('compteur')?.parentElement ?? document.body).append(this.boite);
  }
  private fige = 0;
  /** `vu` : au volant d'une voiture. */
  dessiner(c: Combo, dt: number, vu: boolean): void {
    this.boite.style.display = vu ? '' : 'none';
    if (!vu) return;
    const serie = this.q('.serie');
    this.fige = Math.max(0, this.fige - dt);
    if (c.multi) {
      this.fige = 0;
      serie.className = 'serie la';
      const f = c.figures.slice(-4).map((x) => x.nom + (x.n > 1 ? ` ×${x.n}` : '')).join(' + ');
      if (f !== texte.figures) this.q('.figures').textContent = texte.figures = f;
      const t = `${c.points.toLocaleString('fr')} <em>× ${c.multi}</em>`;
      if (t !== texte.total) {
        this.q('.total').innerHTML = texte.total = t;
        this.q('.total').animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 220 });
      }
      this.q('.temps b').style.width = `${Math.max(0, (100 * c.reste) / c.delai)}%`;
    } else if (!this.fige) serie.classList.remove('la');
    const p = POUVOIRS[choisi];
    const j = `${c.pleine}|${p.nom}`;
    if (j !== texte.jauge) {
      texte.jauge = j;
      this.q('.special').classList.toggle('pleine', c.pleine);
      this.q('.special span').innerHTML = `${p.signe} ${p.nom}${c.pleine ? ' : <kbd>A</kbd> ou <kbd>clic gauche</kbd>' : ' &nbsp;<kbd>B</kbd> changer'}`;
    }
    this.q('.special i b').style.width = `${Math.round(c.jauge * 100)}%`;
  }
  /** La série s'arrête : encaissée (son total) ou perdue. */
  finir(total: number): void {
    this.fige = 1.3;
    texte.figures = texte.total = '';
    this.q('.serie').className = `serie la ${total ? 'gagne' : 'perdu'}`;
    if (total) this.q('.total').textContent = `+ ${total.toLocaleString('fr')}`;
    this.q('.temps b').style.width = '0';
  }
}
