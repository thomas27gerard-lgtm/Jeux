// La musique : six airs médiévaux libres de droits (CC0, voir public/sons/CREDITS.md), joués l'un après l'autre. Ils
// montent un peu quand ça va vite ou que la tour s'écroule.
const MORCEAUX = [
  ['bataille', 'Battle, de RandomMind'],
  ['menestrels', 'Minstrel Dance, de RandomMind'],
  ['festin', 'King’s Feast, de RandomMind'],
  ['marche', 'Market Day, de RandomMind'],
  ['auberge', 'The Old Tower Inn, de RandomMind'],
  ['barde', 'The Bard’s Tale, de RandomMind'],
] as const;

export class Musique {
  private readonly lecteur = new Audio();
  private readonly sortie: GainNode;
  private readonly ctx: AudioContext;
  private volume: number;
  private readonly plein: number;
  private energie = 0;
  private coupee = false;
  /** Le morceau en cours. */
  numero = 0;
  /** Un morceau commence (son titre). */
  onTitre: (titre: string) => void = () => {};

  /** Le réglage du joueur, de 0 à 1. */
  fort(v: number): void {
    this.volume = this.plein * v;
    this.air.volume = Math.min(1, this.volume * 1.25);
    if (!this.enScene) this.sortie.gain.setTargetAtTime(this.volume * 0.85, this.ctx.currentTime, 0.05);
  }

  constructor(ctx: AudioContext, vers: AudioNode, premier = 1, volume = 0.42) {
    this.ctx = ctx;
    this.volume = this.plein = volume;
    this.sortie = ctx.createGain();
    this.sortie.gain.value = volume * 0.75;
    ctx.createMediaElementSource(this.lecteur).connect(this.sortie).connect(vers);
    this.lecteur.preload = 'auto';
    this.lecteur.addEventListener('ended', () => this.suivante());
    this.mettre(premier);
  }
  /** Le morceau `k` (0 : la bataille). */
  mettre(k: number): void {
    this.numero = k % MORCEAUX.length;
    this.lecteur.src = `./sons/${MORCEAUX[this.numero][0]}.mp3`;
    if (!this.coupee) this.lancer();
  }
  private lancer(): void {
    this.lecteur.play().then(() => this.onTitre(MORCEAUX[this.numero][1])).catch(() => {});
  }
  /** Le navigateur a refusé de la jouer, ou l'a arrêtée : on redemande. Rend si elle joue (ou se tait exprès). */
  relancer(): boolean {
    if (this.coupee || this.enScene || !this.lecteur.paused) return true;
    this.lancer();
    return false;
  }
  suivante(): void {
    this.mettre(this.numero + 1);
  }
  couper(coupe: boolean): void {
    if (coupe === this.coupee) return;
    this.coupee = coupe;
    if (coupe) this.air.pause();
    if (coupe) this.lecteur.pause();
    else this.lancer();
  }
  private readonly air = new Audio('./sons/livraison.wav');
  private airDit = 0;
  /** Une livraison par avion : la musique se tait, un air à elle joue pendant `duree` secondes (0 : on l'arrête). */
  scene(duree: number): void {
    clearTimeout(this.airDit);
    if (!duree) this.air.pause();
    this.enScene = duree > 0;
    if (!duree || this.coupee) return;
    this.sortie.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
    this.air.volume = Math.min(1, this.volume * 1.25);
    this.air.currentTime = 0;
    this.air.play().catch(() => {});
    this.airDit = window.setTimeout(() => (this.enScene = false), duree * 1000);
  }
  private enScene = false;
  /** `veut` : l'énergie du moment, 0 à 1. */
  avancer(veut: number, dt: number): void {
    this.energie += (veut - this.energie) * Math.min(1, dt * (veut > this.energie ? 1.2 : 0.25));
    if (!this.enScene) this.sortie.gain.setTargetAtTime(this.volume * (0.72 + 0.28 * this.energie), this.ctx.currentTime, 0.2);
  }
}
