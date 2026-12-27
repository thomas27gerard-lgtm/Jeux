// Le son des moteurs. Le V8 : de vrais enregistrements libres de droits (public/sons/CREDITS.md), une boucle par régime.
// Le diesel des engins est calculé, sans oscillateur qui bourdonne : chaque explosion de cylindre est calculée une par une et passe
// dans un pot d'échappement (ses résonances), pour plusieurs régimes ; on glisse ensuite d'un régime à l'autre comme
// sur un enregistrement. Par-dessus : l'admission et le turbo qui
// montent avec l'accélérateur, les claquements au lever de pied, le vent, et la roquette.
export type Genre = 'v8' | 'diesel';
export interface EtatMoteur {
  /** Régime (tr/min), accélérateur (0 à 1), vitesse (m/s), glisse (0 à 1), roquette allumée, distance (m), dans la voiture. */
  tours: number;
  gaz: number;
  vitesse: number;
  rapport: number;
  roquette: boolean;
  distance: number;
  dedans: boolean;
}

const REGIMES: Record<Genre, number[]> = { v8: [850, 1590, 1850, 2700, 3100, 3840], diesel: [650, 1100, 1700, 2300] };
/** L'instant de chaque explosion sur deux tours (0 à 1), sa force, et son côté d'échappement (le V8 « glougloute » car les côtés alternent mal). */
const ALLUMAGE: Record<Genre, [number, number, number][]> = {
  v8: [0, 1, 1, 0, 1, 0, 0, 1].map((cote, k) => [k / 8 + (cote ? 0.006 : 0), [1, 0.86, 0.97, 0.9, 1, 0.84, 0.95, 0.88][k], cote]),
  diesel: [0, 1, 2, 3, 4, 5].map((k) => [k / 6, [1, 0.92, 0.97, 0.9, 1, 0.94][k], 0]),
};

/** Une boucle d'environ 1,5 s à ce régime : un nombre entier de cycles, chacun un peu différent, qui se referme sans clic. */
export function boucle(genre: Genre, tours: number, sr: number): Float32Array {
  const cycle = (120 / tours) * sr;
  const cycles = Math.max(4, Math.round((1.5 * sr) / cycle));
  const n = Math.round(cycles * cycle);
  const excite = [new Float32Array(n), new Float32Array(n)];
  let graine = 7 + tours;
  const hasard = () => ((graine = (graine * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const diesel = genre === 'diesel';
  const aigu = Math.min(1, tours / 6000);
  for (let c = 0; c < cycles; c++)
    for (const [quand, force, cote] of ALLUMAGE[genre]) {
      const de = Math.round((c + quand) * cycle + hasard() * cycle * 0.0025);
      const f = force * (1 + hasard() * 0.09);
      // La bouffée : une montée brève, une détente, et du souffle dedans
      const long = Math.round(sr * (diesel ? 0.006 : 0.0045 - 0.002 * aigu));
      for (let k = 0; k < long * 3; k++) {
        const x = k / long;
        const bouffee = Math.min(1, k / (sr * 0.0005)) * Math.exp(-x * 2.6) * Math.cos(x * 2.2);
        const souffle = hasard() * Math.exp(-x * 3.2) * (diesel ? 0.3 : 0.2 + 0.12 * aigu);
        excite[cote][(((de + k) % n) + n) % n] += f * (bouffee + souffle);
      }
      // Le cognement du diesel
      if (diesel) for (let k = 0; k < sr * 0.004; k++) excite[0][(((de + k) % n) + n) % n] += f * 0.5 * hasard() * Math.exp(-k / (sr * 0.0009));
    }
  // L'échappement : quelques résonances par côté. Deux passages, pour que la fin de la boucle rejoigne son début
  const modes: [number, number, number][][] = diesel
    ? [[[62, 0.985, 1], [118, 0.985, 0.8], [240, 0.975, 0.75], [610, 0.95, 0.42], [1450, 0.9, 0.24]], []]
    : [[[74, 0.99, 1], [152, 0.987, 0.95], [310, 0.98, 0.9], [640, 0.965, 0.66], [1280, 0.94, 0.46], [2500, 0.9, 0.26]], [[82, 0.99, 1], [168, 0.987, 0.9], [345, 0.98, 0.86], [710, 0.965, 0.62], [1420, 0.94, 0.44], [2750, 0.9, 0.24]]];
  const out = new Float32Array(n);
  modes.forEach((liste, cote) => {
    for (const [hz, r44, g] of liste) {
      // (l'amortissement est donné pour 11 kHz)
      const r = r44 ** (11025 / sr);
      const [a1, a2] = [2 * r * Math.cos((2 * Math.PI * hz) / sr), -r * r];
      // (à la résonance, chaque mode sort à la force voulue)
      const b = (1 - r) * 2 * Math.sin((2 * Math.PI * hz) / sr);
      let [y1, y2] = [0, 0];
      for (let p = 0; p < 2; p++)
        for (let k = 0; k < n; k++) {
          const y = b * excite[cote][k] + a1 * y1 + a2 * y2;
          y2 = y1;
          y1 = y;
          if (p) out[k] += g * y;
        }
    }
    for (let k = 0; k < n; k++) out[k] += excite[cote][k] * 0.16;
  });
  // Sans composante continue, saturé en douceur, toujours aussi fort
  let moy = 0;
  for (const v of out) moy += v / n;
  let e = 0;
  for (let k = 0; k < n; k++) e += (out[k] - moy) ** 2 / n;
  const g = 0.42 / Math.sqrt(e || 1);
  for (let k = 0; k < n; k++) out[k] = Math.tanh((out[k] - moy) * g * 1.5) * 0.75;
  return out;
}

const cache = new Map<string, AudioBuffer>();
const enregistre = new Map<number, Promise<AudioBuffer>>();
/** La boucle enregistrée du V8 à ce régime. */
function boucleV8(ctx: AudioContext, regime: number): Promise<AudioBuffer> {
  let p = enregistre.get(regime);
  if (!p) enregistre.set(regime, (p = fetch(`./sons/v8-${regime}.wav`).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b))));
  return p;
}
/** À charger dès le menu. */
export const preparerV8 = (ctx: AudioContext): void => REGIMES.v8.forEach((r) => void boucleV8(ctx, r).catch(() => {}));
const lisse = (x: number, a: number, b: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));

export class MoteurSon {
  private readonly ctx: AudioContext;
  private readonly genre: Genre;
  private readonly out: GainNode;
  private readonly couches: { src: AudioBufferSourceNode; g: GainNode; regime: number }[];
  private readonly voile: BiquadFilterNode;
  private readonly corps: BiquadFilterNode;
  private readonly pousse: GainNode;
  private readonly admission: { f: BiquadFilterNode; g: GainNode };
  private readonly turbo: { o: OscillatorNode; g: GainNode };
  private readonly vent: { f: BiquadFilterNode; g: GainNode };
  private readonly fusee: { f: BiquadFilterNode; g: GainNode; grave: GainNode };
  private readonly bruit: AudioBuffer;
  private pression = 0;
  private gaz = 0;
  private rapport = 1;
  private coupe = 0;
  private claque = 0;
  private allumee = false;

  constructor(ctx: AudioContext, vers: AudioNode, bruit: AudioBuffer, genre: Genre) {
    this.ctx = ctx;
    this.genre = genre;
    this.bruit = bruit;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(vers);
    // Les boucles → la saturation (plus de gaz : plus de mordant) → le filtre → la sortie
    this.pousse = ctx.createGain();
    const sature = ctx.createWaveShaper();
    sature.curve = Float32Array.from({ length: 2048 }, (_, i) => Math.tanh(((i / 1023.5) - 1) * 1.8) / Math.tanh(1.8));
    sature.oversample = '2x';
    this.voile = this.filtre('lowpass', 900, 0.8);
    this.corps = this.filtre('lowshelf', 160, 1);
    this.corps.gain.value = genre === 'v8' ? 3 : 5;
    this.pousse.connect(sature).connect(this.voile).connect(this.corps).connect(this.out);
    this.couches = REGIMES[genre].map((regime) => {
      if (genre === 'v8') {
        const src = ctx.createBufferSource();
        const g = ctx.createGain();
        g.gain.value = 0;
        src.loop = true;
        src.connect(g).connect(this.pousse);
        boucleV8(ctx, regime).then((b) => {
          src.buffer = b;
          src.start(0, Math.random() * b.duration);
        }).catch(() => {});
        return { src, g, regime };
      }
      const cle = `${genre}${regime}`;
      let buffer = cache.get(cle);
      if (!buffer) {
        const d = boucle(genre, regime, ctx.sampleRate);
        buffer = ctx.createBuffer(1, d.length, ctx.sampleRate);
        buffer.getChannelData(0).set(d);
        cache.set(cle, buffer);
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(g).connect(this.pousse);
      src.start(0, Math.random() * buffer.duration);
      return { src, g, regime };
    });
    this.admission = this.souffle('bandpass', 700, 0.9);
    this.vent = this.souffle('bandpass', 500, 0.5);
    this.fusee = { ...this.souffle('lowpass', 900, 0.6), grave: ctx.createGain() };
    this.fusee.grave.gain.value = 0;
    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.value = 43;
    o1.connect(this.filtre('lowpass', 130, 1)).connect(this.fusee.grave);
    this.fusee.grave.connect(this.out);
    o1.start();
    const o = ctx.createOscillator();
    o.type = 'sine';
    const g = ctx.createGain();
    g.gain.value = 0;
    o.connect(g).connect(this.out);
    o.start();
    this.turbo = { o, g };
  }
  private filtre(type: BiquadFilterType, hz: number, q: number): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    return f;
  }
  private souffle(type: BiquadFilterType, hz: number, q: number): { f: BiquadFilterNode; g: GainNode } {
    const src = this.ctx.createBufferSource();
    src.buffer = this.bruit;
    src.loop = true;
    const f = this.filtre(type, hz, q);
    const g = this.ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(this.out);
    src.start(0, Math.random() * 2);
    return { f, g };
  }
  /** Un petit coup de bruit filtré : claquement d'échappement, soupape du turbo. */
  private coup(fort: number, type: BiquadFilterType, de: number, a: number, duree: number, retard = 0): void {
    const { ctx } = this;
    const t = ctx.currentTime + retard;
    const src = ctx.createBufferSource();
    src.buffer = this.bruit;
    const f = this.filtre(type, de, type === 'bandpass' ? 1.6 : 1);
    f.frequency.setValueAtTime(de, t);
    f.frequency.exponentialRampToValueAtTime(a, t + duree);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(fort, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duree);
    src.connect(f).connect(g).connect(this.out);
    src.start(t, Math.random() * 2, duree + 0.05);
  }

  update(s: EtatMoteur, dt: number): void {
    const { ctx } = this;
    const t = ctx.currentTime;
    const v8 = this.genre === 'v8';
    // Le passage d'un rapport : les gaz se coupent un instant, l'échappement claque, le turbo se vide
    if (s.rapport > this.rapport && this.rapport > 0 && s.gaz > 0.2 && v8) {
      this.coupe = 0.11;
      this.coup(0.5, 'lowpass', 2600, 160, 0.13, 0.03);
      if (this.pression > 0.35) this.coup(0.22 * this.pression, 'bandpass', 3800, 1500, 0.24, 0.02);
    } else if (this.gaz > 0.6 && s.gaz < 0.2 && v8) {
      if (this.pression > 0.35) this.coup(0.26 * this.pression, 'bandpass', 4200, 1300, 0.34);
      if (s.tours > 3200) this.claque = 0.9;
    }
    this.rapport = s.rapport;
    this.gaz = s.gaz;
    this.coupe = Math.max(0, this.coupe - dt);
    this.claque = Math.max(0, this.claque - dt);
    if (this.claque > 0 && s.gaz < 0.2 && Math.random() < dt * 13) this.coup(0.2 + Math.random() * 0.4, 'lowpass', 1500 + Math.random() * 2200, 130, 0.05 + Math.random() * 0.07);
    const gaz = this.coupe > 0 ? 0.05 : s.gaz;
    this.pression += ((v8 ? gaz * lisse(s.tours, 1600, 4200) : gaz * 0.7) - this.pression) * Math.min(1, dt * (gaz > 0.3 ? 2.2 : 7));
    // Les deux boucles les plus proches du régime
    // (Le vrai V8 a été enregistré jusqu'à 3 900 tr/min : la zone rouge du jeu tombe vers 5 600, grave et plein)
    const tours = Math.max(this.couches[0].regime * 0.85, v8 ? 850 + (s.tours - 900) * 0.78 : s.tours);
    this.couches.forEach(({ src, g, regime }, k) => {
      const [bas, haut] = [this.couches[k - 1]?.regime, this.couches[k + 1]?.regime];
      let p = 0;
      if (tours <= regime) p = bas === undefined ? 1 : lisse(tours, bas, regime);
      else p = haut === undefined ? 1 : 1 - lisse(tours, regime, haut);
      g.gain.setTargetAtTime(Math.sin((p * Math.PI) / 2), t, 0.025);
      src.playbackRate.setTargetAtTime(tours / regime, t, 0.022);
    });
    const haut = lisse(tours, v8 ? 900 : 650, v8 ? 5600 : 2300);
    const loin = 1 / (1 + s.distance / 14);
    const sourd = 1 / (1 + s.distance / 60);
    this.pousse.gain.setTargetAtTime(v8 ? 0.75 + gaz * 0.95 : 0.4 + gaz * 0.75, t, 0.035);
    this.voile.frequency.setTargetAtTime((v8 ? 1500 + 2200 * haut + gaz * (3200 + 6000 * haut) : 380 + 900 * gaz + 500 * haut) * sourd * (s.dedans ? (v8 ? 0.8 : 0.55) : 1), t, 0.045);
    this.admission.f.frequency.setTargetAtTime(420 + 1500 * haut, t, 0.05);
    this.admission.g.gain.setTargetAtTime(gaz * (0.05 + 0.17 * haut) * (v8 ? 0.45 : 1), t, 0.05);
    this.turbo.o.frequency.setTargetAtTime(v8 ? 2600 + 5200 * this.pression : 1700 + 1400 * this.pression, t, 0.08);
    this.turbo.g.gain.setTargetAtTime((v8 ? 0.006 : 0.018) * this.pression ** 2, t, 0.06);
    const vent = lisse(s.vitesse, 8, 55);
    this.vent.f.frequency.setTargetAtTime(300 + 900 * vent, t, 0.1);
    this.vent.g.gain.setTargetAtTime(0.3 * vent ** 1.6 * (s.dedans ? 0.7 : 1), t, 0.1);
    // La roquette : un allumage sec, puis un grondement
    if (s.roquette && !this.allumee) {
      this.coup(1, 'lowpass', 5000, 90, 0.5);
      this.coup(0.5, 'bandpass', 900, 3200, 0.35);
    }
    this.allumee = s.roquette;
    this.fusee.f.frequency.setTargetAtTime(s.roquette ? 1900 : 300, t, 0.12);
    this.fusee.g.gain.setTargetAtTime(s.roquette ? 0.75 : 0, t, s.roquette ? 0.05 : 0.22);
    this.fusee.grave.gain.setTargetAtTime(s.roquette ? 0.5 : 0, t, 0.08);
    this.out.gain.setTargetAtTime((v8 ? 0.13 + 0.15 * gaz + 0.05 * haut : 0.15 + 0.1 * gaz) * loin, t, 0.05);
  }
  taire(): void {
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
    this.gaz = this.claque = 0;
  }
}
