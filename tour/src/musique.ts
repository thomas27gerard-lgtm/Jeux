// La musique : un groove de chantier, écrit ici et joué note par note (aucun fichier). Grosse caisse et enclume, basse
// saturée, guitare étouffée, une mélodie de cuivres. Elle s'étoffe quand ça va vite ou que la tour s'écroule.
const TEMPO = 112;
const PAS = 60 / TEMPO / 4; // une double croche (s)
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
/** Quatre mesures : la note de basse de chacune (mi, sol, la, do puis ré). */
const SUITE = [40, 43, 45, 36];
const BASSE = [0, -1, 0, 12, -1, 0, -1, 10, 0, -1, 0, -1, 12, -1, 10, 7];
const GUITARE = [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1];
/** La mélodie, deux phrases de deux mesures : [pas, note, durée en pas]. */
const CUIVRES: [number, number, number][] = [
  [0, 64, 3], [3, 67, 3], [6, 69, 2], [8, 71, 4], [14, 69, 2], [16, 67, 3], [19, 69, 3], [22, 67, 2], [24, 64, 6],
  [32, 64, 3], [35, 67, 3], [38, 69, 2], [40, 72, 4], [46, 71, 2], [48, 69, 3], [51, 67, 3], [54, 62, 2], [56, 64, 7],
];

export class Musique {
  private readonly ctx: BaseAudioContext;
  private readonly sortie: GainNode;
  private readonly bruit: AudioBuffer;
  private readonly sature: WaveShaperNode;
  private readonly passe: BiquadFilterNode;
  private pas = 0;
  private quand = 0;
  private energie = 0;
  private active = true;
  constructor(ctx: BaseAudioContext, vers: AudioNode, bruit: AudioBuffer, volume = 0.3) {
    this.ctx = ctx;
    this.bruit = bruit;
    this.sortie = ctx.createGain();
    this.sortie.gain.value = volume;
    const colle = ctx.createDynamicsCompressor();
    colle.threshold.value = -16;
    colle.ratio.value = 4;
    this.sortie.connect(colle).connect(vers);
    this.sature = ctx.createWaveShaper();
    this.sature.curve = Float32Array.from({ length: 1024 }, (_, k) => Math.tanh(((k / 511.5) - 1) * 3.2) * 0.8);
    this.passe = ctx.createBiquadFilter();
    this.passe.type = 'lowpass';
    this.passe.frequency.value = 1500;
    this.sature.connect(this.passe).connect(this.sortie);
  }
  /** Joue ce qui vient (à appeler souvent). `veut` : l'énergie du moment, 0 à 1. */
  avancer(veut: number, dt: number): void {
    this.energie += (veut - this.energie) * Math.min(1, dt * (veut > this.energie ? 1.2 : 0.25));
    const t = this.ctx.currentTime;
    if (!this.active) return void (this.quand = 0);
    if (this.quand < t - 0.05) this.quand = t + 0.05;
    while (this.quand < t + 0.18) {
      this.jouer(this.pas, this.quand);
      this.pas = (this.pas + 1) % 256;
      this.quand += PAS;
    }
  }
  couper(coupe: boolean): void {
    this.active = !coupe;
  }
  /** Un pas : ce que chaque instrument joue. */
  jouer(p: number, t: number): void {
    const k = p % 16;
    const mesure = Math.floor(p / 16);
    const racine = SUITE[mesure % 4] + (mesure % 4 === 3 && k >= 8 ? 2 : 0);
    const e = this.energie;
    const plein = e > 0.25;
    if (k % 4 === 0 && (k % 8 === 0 || plein)) this.caisse(t);
    if (k === 10) this.caisse(t, 0.7);
    if (k === 4 || k === 12) this.claque(t);
    if (k % 2 === 0 || e > 0.5) this.souffle(t, k % 4 === 2 ? 0.16 : 0.07, k % 8 === 6 ? 0.16 : 0.035);
    if (plein && (k === 6 || k === 14)) this.enclume(t);
    const b = BASSE[k];
    if (b >= 0) this.corde(t, hz(racine + b - (racine > 42 ? 12 : 0)), PAS * 1.5, 0.42, this.sature);
    if (GUITARE[k] && (plein || mesure % 8 >= 4)) for (const q of [12, 19]) this.corde(t, hz(racine + q), PAS * 0.55, 0.1, this.sature);
    if (e > 0.35 || mesure % 16 >= 8) for (const [quand, note, dure] of CUIVRES) if (quand === p % 64) this.cuivre(t, note, dure * PAS);
  }
  private enveloppe(t: number, fort: number, attaque: number, dure: number): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(fort, t + attaque);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attaque + dure);
    return g;
  }
  private onde(type: OscillatorType, de: number, a: number, t: number, dure: number, vers: AudioNode): void {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(de, t);
    if (a !== de) o.frequency.exponentialRampToValueAtTime(a, t + Math.min(dure, 0.12));
    o.connect(vers);
    o.start(t);
    o.stop(t + dure + 0.05);
  }
  private grain(t: number, dure: number, type: BiquadFilterType, freq: number, vers: AudioNode): void {
    const s = this.ctx.createBufferSource();
    s.buffer = this.bruit;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    s.connect(f).connect(vers);
    s.start(t, ((this.pas * 0.137) % 1.5), dure + 0.05);
  }
  private caisse(t: number, fort = 1): void {
    const g = this.enveloppe(t, 0.95 * fort, 0.003, 0.26);
    g.connect(this.sortie);
    this.onde('sine', 165, 46, t, 0.3, g);
    const c = this.enveloppe(t, 0.25 * fort, 0.001, 0.02);
    c.connect(this.sortie);
    this.grain(t, 0.03, 'highpass', 2500, c);
  }
  private claque(t: number): void {
    const g = this.enveloppe(t, 0.5, 0.002, 0.17);
    g.connect(this.sortie);
    this.grain(t, 0.2, 'bandpass', 1900, g);
    const c = this.enveloppe(t, 0.3, 0.002, 0.09);
    c.connect(this.sortie);
    this.onde('triangle', 230, 170, t, 0.1, c);
  }
  private souffle(t: number, fort: number, dure: number): void {
    const g = this.enveloppe(t, fort, 0.002, dure);
    g.connect(this.sortie);
    this.grain(t, dure, 'highpass', 7800, g);
  }
  /** Un coup de marteau sur l'enclume. */
  private enclume(t: number): void {
    for (const [f, v] of [[1260, 0.07], [2190, 0.05], [3410, 0.03]]) {
      const g = this.enveloppe(t, v, 0.001, 0.22);
      g.connect(this.sortie);
      this.onde('sine', f, f, t, 0.25, g);
    }
  }
  private corde(t: number, f: number, dure: number, fort: number, vers: AudioNode): void {
    const g = this.enveloppe(t, fort, 0.004, dure);
    g.connect(vers);
    this.onde('sawtooth', f, f, t, dure, g);
    this.onde('square', f * 1.004, f * 1.004, t, dure, g);
  }
  private cuivre(t: number, note: number, dure: number): void {
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(500, t);
    f.frequency.linearRampToValueAtTime(2300, t + 0.07);
    f.frequency.linearRampToValueAtTime(900, t + dure);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.13, t + 0.03);
    g.gain.setValueAtTime(0.13, t + dure * 0.7);
    g.gain.linearRampToValueAtTime(0.0001, t + dure);
    f.connect(g).connect(this.sortie);
    for (const [d, q] of [[0, 1], [0, 1.006], [-12, 0.997]]) this.onde('sawtooth', hz(note + d) * q, hz(note + d) * q, t, dure, f);
  }
}
