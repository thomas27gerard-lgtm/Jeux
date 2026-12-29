// Le combo : ce que fait un joueur au volant (déraper, écraser, casser, voler) s'enchaîne, et la série encaissée remplit
// la barre du pouvoir spécial. Chacun compte le sien, sur son ordinateur.

/** `pleine` : les points pour remplir la barre ; `delai` : pour enchaîner (s), un peu moins à chaque figure ; `usure` : la même figure, répétée dans une série, vaut de moins en moins. */
export const COMBO = { pleine: 6000, delai: 3.4, presse: 0.14, delaiMin: 1.8, usure: 0.7, multi: 12 } as const;
/** (Dans l'ordre que lit conduite.ts `special`.) */
export const POUVOIRS = [
  { nom: 'Giga boost', signe: '🚀', dit: 'à fond, tout droit : un gros choc sur les tours. Amélioré, il traverse le bois' },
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
  /** Rend les points de cette figure. */
  ajouter(cle: string, nom: string, points: number): number {
    const deja = this.figures.find((f) => f.cle === cle);
    const gagnes = Math.round((points * COMBO.usure ** (deja?.n ?? 0)) / 10) * 10;
    this.points += gagnes;
    if (deja) {
      deja.n++;
      deja.nom = nom;
      this.figures.push(...this.figures.splice(this.figures.indexOf(deja), 1));
    } else this.figures.push({ cle, nom, n: 1 });
    this.multi = Math.min(COMBO.multi, this.multi + 1);
    this.delai = this.reste = Math.max(COMBO.delaiMin, COMBO.delai - COMBO.presse * (this.multi - 1));
    return gagnes;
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

/** Les pouvoirs qu'on a (le giga boost, toujours ; les autres s'achètent : boutique.ts). */
export const DEBLOQUES = [true, false, false];
const RANGE = 'chateau-pouvoir-2';
let choisi = 0;
try {
  choisi = Math.max(0, Math.min(POUVOIRS.length - 1, +(localStorage.getItem(RANGE) ?? 0) || 0));
} catch {
  // pas de stockage
}
export const pouvoir = () => (DEBLOQUES[choisi] ? choisi : 0);
export function choisirPouvoir(k: number): void {
  choisi = Math.max(0, Math.min(POUVOIRS.length - 1, k));
  try {
    localStorage.setItem(RANGE, String(choisi));
  } catch {
    // pas de stockage
  }
}
