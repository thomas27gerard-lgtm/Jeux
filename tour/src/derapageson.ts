// Le son du dérapage qui charge, fabriqué par le jeu (rien d'enregistré) : un crépitement électrique et un bourdonnement
// qui montent ensemble, en volume, en hauteur et en vitesse, tant qu'on tient. À chaque départ, il est un peu différent.

/** Le bruit de base de tous : de petites décharges au hasard, une fois pour toutes. */
let decharges: AudioBuffer | null = null;
function crepitement(ctx: BaseAudioContext): AudioBuffer {
  if (decharges) return decharges;
  const n = ctx.sampleRate * 4;
  decharges = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = decharges.getChannelData(0);
  let [fort, chute] = [0, 0.99];
  for (let i = 0; i < n; i++) {
    // (Environ 45 décharges par seconde, chacune de sa force et de sa longueur)
    if (Math.random() < 45 / ctx.sampleRate) {
      fort = 0.25 + 0.75 * Math.random() ** 2;
      chute = Math.exp(-1 / (ctx.sampleRate * (0.002 + 0.009 * Math.random())));
    }
    fort *= chute;
    d[i] = (Math.random() * 2 - 1) * fort;
  }
  return decharges;
}

export class SonDerapage {
  private n: { src: AudioBufferSourceNode; bande: BiquadFilterNode; crepite: GainNode; notes: OscillatorNode[]; vibre: OscillatorNode; bourdon: GainNode; out: GainNode; ton: number; vu: number } | null = null;
  private readonly ctx: AudioContext;
  private readonly sortie: AudioNode;
  constructor(ctx: AudioContext, sortie: AudioNode) {
    this.ctx = ctx;
    this.sortie = sortie;
  }
  private lancer(): NonNullable<SonDerapage['n']> {
    const { ctx } = this;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = crepitement(ctx);
    src.loop = true;
    const bande = ctx.createBiquadFilter();
    bande.type = 'bandpass';
    bande.Q.value = 0.8;
    const [crepite, bourdon, bat, creux, out] = [ctx.createGain(), ctx.createGain(), ctx.createGain(), ctx.createGain(), ctx.createGain()];
    out.gain.value = 0;
    const doux = ctx.createBiquadFilter();
    doux.type = 'lowpass';
    doux.frequency.value = 1500;
    const ton = 0.92 + 0.16 * Math.random();
    // Deux notes presque pareilles, qui battent, et un tremblement qui accélère
    const notes = [1, 1.007 + 0.006 * Math.random()].map((k) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.detune.value = 1200 * Math.log2(k);
      o.connect(doux);
      return o;
    });
    const vibre = ctx.createOscillator();
    bat.gain.value = 0.65;
    creux.gain.value = 0.35;
    vibre.connect(creux).connect(bat.gain);
    doux.connect(bat).connect(bourdon).connect(out);
    src.connect(bande).connect(crepite).connect(out);
    out.connect(this.sortie);
    src.start(t, Math.random() * 4);
    for (const o of [...notes, vibre]) o.start(t);
    return { src, bande, crepite, notes, vibre, bourdon, out, ton, vu: t };
  }
  /** À chaque image où il charge : `force`, de 0 (premières étincelles) à 3 (violet). Sans nouvel appel, il se tait. */
  tenir(force: number, distance: number): void {
    const { ctx } = this;
    const t = ctx.currentTime;
    if (this.n && t - this.n.vu > 0.12) this.finir();
    const neuf = !this.n;
    const n = (this.n ??= this.lancer());
    n.vu = t;
    const f = Math.max(0, Math.min(1, force / 3));
    const vite = neuf ? 0.001 : 0.06;
    n.src.playbackRate.setTargetAtTime(n.ton * (0.75 + 0.75 * f), t, vite);
    n.bande.frequency.setTargetAtTime(n.ton * (1300 + 1900 * f), t, vite);
    n.crepite.gain.setTargetAtTime(0.5 + 0.75 * f, t, vite);
    for (const o of n.notes) o.frequency.setTargetAtTime(n.ton * 95 * 2 ** (1.9 * f), t, vite);
    n.vibre.frequency.setTargetAtTime(13 + 19 * f, t, vite);
    n.bourdon.gain.setTargetAtTime(0.03 + 0.1 * f, t, vite);
    n.out.gain.cancelScheduledValues(t);
    n.out.gain.setTargetAtTime(2 / (1 + distance / 14), t, 0.03);
    n.out.gain.setTargetAtTime(0, t + 0.1, 0.04);
  }
  finir(): void {
    const { n } = this;
    if (!n) return;
    this.n = null;
    const t = this.ctx.currentTime;
    n.out.gain.cancelScheduledValues(t);
    n.out.gain.setTargetAtTime(0, t, 0.025);
    for (const s of [n.src, ...n.notes, n.vibre]) s.stop(t + 0.25);
    n.src.onended = () => n.out.disconnect();
  }
}
