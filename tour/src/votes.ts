// Les achats se décident à plusieurs : chacun vote pour un article, et l'hôte achète celui que plus de la moitié des
// joueurs présents veulent, après un court délai pour changer d'avis. Seul, on achète tout de suite.

/** Le temps pour changer d'avis une fois la majorité atteinte (s). */
export const REFLEXION = 3;

export class Votes {
  /** Ce que veut chaque joueur (par son numéro). */
  readonly choix = new Map<number, number>();
  /** L'article qui a la majorité (-1 : aucun), et quand il sera acheté (s). */
  gagnant = -1;
  quand = -1;

  /** Voter ; revoter pour le même article retire son vote. */
  voter(id: number, k: number): void {
    if (this.choix.get(id) === k) this.choix.delete(id);
    else this.choix.set(id, k);
  }
  vider(): void {
    this.choix.clear();
    this.gagnant = this.quand = -1;
  }
  /** (Hôte) Qui vote encore, et quel article l'emporte. Rend vrai si quelque chose a changé. */
  compter(la: number[], possible: (k: number) => boolean, t: number): boolean {
    let change = false;
    for (const [id, k] of [...this.choix]) if (!la.includes(id) || !possible(k)) change = this.choix.delete(id) || change;
    const voix = new Map<number, number>();
    for (const k of this.choix.values()) voix.set(k, (voix.get(k) ?? 0) + 1);
    const g = [...voix].find(([, n]) => 2 * n > la.length)?.[0] ?? -1;
    if (g !== this.gagnant) {
      this.gagnant = g;
      this.quand = g < 0 ? -1 : t + REFLEXION;
      change = true;
    }
    return change;
  }
}
