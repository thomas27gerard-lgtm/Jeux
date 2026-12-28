// Les chiffres de la partie, joueur par joueur. L'hôte compte pour tout le monde et les envoie à la fin du niveau.

/** Ce qu'on compte, et comment on le dit. */
export const COMPTES = [
  ['degats', '🧱', 'Cubes cassés'],
  ['ennemis', '⚔️', 'Ennemis écrasés'],
  ['trou', '🕳️', 'Cubes au trou'],
  ['combos', '⚡', 'Coups à plusieurs'],
  ['pertes', '🔥', 'Voitures perdues'],
] as const;
export type Compte = (typeof COMPTES)[number][0];
export interface Ligne {
  slot: number;
  nom: string;
  n: Partial<Record<Compte, number>>;
}

export class Stats {
  private readonly lignes = new Map<number, Ligne>();
  /** Fait par toute l'équipe, sans qu'on sache qui. */
  private readonly equipe: Partial<Record<Compte, number>> = {};
  vider(): void {
    this.lignes.clear();
    for (const [c] of COMPTES) delete this.equipe[c];
  }
  /** `joueur` : qui l'a fait ; sans lui, c'est l'équipe. */
  ajouter(joueur: { slot: number; name: string } | undefined, quoi: Compte, combien = 1): void {
    if (!joueur) return void (this.equipe[quoi] = (this.equipe[quoi] ?? 0) + combien);
    const l = this.lignes.get(joueur.slot) ?? { slot: joueur.slot, nom: joueur.name, n: {} };
    l.nom = joueur.name;
    l.n[quoi] = (l.n[quoi] ?? 0) + combien;
    this.lignes.set(joueur.slot, l);
  }
  /** Une ligne par joueur (même ceux qui n'ont rien fait), puis le total de l'équipe. */
  bilan(joueurs: { slot: number; name: string }[]): { lignes: Ligne[]; total: Partial<Record<Compte, number>> } {
    for (const j of joueurs) if (!this.lignes.has(j.slot)) this.lignes.set(j.slot, { slot: j.slot, nom: j.name, n: {} });
    const lignes = [...this.lignes.values()].sort((a, b) => a.slot - b.slot);
    const total: Partial<Record<Compte, number>> = {};
    for (const [c] of COMPTES) total[c] = lignes.reduce((a, l) => a + (l.n[c] ?? 0), this.equipe[c] ?? 0);
    return { lignes, total };
  }
}
