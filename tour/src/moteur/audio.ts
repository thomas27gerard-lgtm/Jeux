import { Musique } from '../musique.ts';
import { SonDerapage } from '../derapageson.ts';
import { type Genre, MoteurSon, preparerV8 } from '../moteurson.ts';

// Sounds, synthesised (no samples to load): a blast is a burst of noise through a closing
// low-pass with a sub-bass thump; the hammer a short knock; the blaster a falling chirp; a
// collapse a long low rumble. Quieter and duller with distance.


export class Sounds {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  /** After the master: a low-pass that muffles everything (in space), and a low shelf that keeps its weight. */
  private muffle: BiquadFilterNode | null = null;
  private body: BiquadFilterNode | null = null;
  /** Your own suit's sounds, beside the master (its own volume), muffled less: heard through the suit, not the hull. */
  private suit: GainNode | null = null;
  private suitFilter: BiquadFilterNode | null = null;
  /** The recorded slide playing now (one of three, never the same twice running), and when it was last asked for. */
  private glisse: {
    k: number;
    out: GainNode;
    lp: BiquadFilterNode;
    src: AudioBufferSourceNode;
    ton: number;
    vu: number;
  } | null = null;
  /** The jets' rush: one looping noise, its level and band set each frame they fire. */
  private jets: { band: BiquadFilterNode; gain: GainNode } | null = null;
  private noise: AudioBuffer | null = null;
  volume = 0.7;
  /**
   * Heard in space: no air to carry it, so what reaches you comes through the station's hull and your suit, dull
   * and low (everything low-passed, the lows kept up).
   */
  muffled = false;

  /** Start the audio (browsers only allow it after a click). */
  resume(): void {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.muffle = this.ctx.createBiquadFilter();
      this.body = this.ctx.createBiquadFilter();
      this.body.type = 'lowshelf';
      this.body.frequency.value = 150;
      // Several blows at once don't crackle: the loudest moments are held back
      const garde = this.ctx.createDynamicsCompressor();
      garde.threshold.value = -9;
      garde.ratio.value = 12;
      garde.attack.value = 0.002;
      garde.release.value = 0.16;
      this.master.connect(this.muffle).connect(this.body).connect(garde).connect(this.ctx.destination);
      this.suit = this.ctx.createGain();
      this.suitFilter = this.ctx.createBiquadFilter();
      this.suit.connect(this.suitFilter).connect(this.body);
      const n = this.ctx.sampleRate * 3;
      this.noise = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      preparerV8(this.ctx);
      this.charger();
    }
    void this.ctx.resume();
    this.master!.gain.value = this.suit!.gain.value = this.volume;
    this.suitFilter!.frequency.value = this.muffled ? 500 : this.ctx.sampleRate / 2;
    this.muffle!.frequency.value = this.muffled ? 380 : this.ctx.sampleRate / 2;
    this.body!.gain.value = this.muffled ? 4 : 0;
  }

  /**
   * (Démolition à 6) Ask again if the browser kept (or put) the sound to sleep: blocked before a click, headphones
   * unplugged, a machine frozen while loading... Returns whether it is running; before the first click, true.
   */
  relancer(): boolean {
    if (!this.ctx || this.ctx.state === 'running') return true;
    this.ctx.resume().catch(() => {});
    return false;
  }

  /** (Démolition à 6) Ring a few bells and say, in plain words, whether the page really sends sound out. */
  async tester(): Promise<string> {
    this.resume();
    const { ctx, master } = this;
    if (!ctx || !master) return 'Le son ne démarre pas dans ce navigateur.';
    const oreille = ctx.createAnalyser();
    oreille.fftSize = 2048;
    master.connect(oreille);
    const d = new Float32Array(oreille.fftSize);
    let fort = 0;
    await new Promise((r) => setTimeout(r, 250));
    [0, 4, 7, 12].forEach((n, k) => this.cloche(523.25 * 2 ** (n / 12), 0.3, ctx.currentTime + 0.05 + k * 0.18, 1.2));
    for (let k = 0; k < 20; k++) {
      await new Promise((r) => setTimeout(r, 60));
      oreille.getFloatTimeDomainData(d);
      for (const v of d) fort = Math.max(fort, Math.abs(v));
    }
    master.disconnect(oreille);
    if (ctx.state !== 'running') return `Ton navigateur bloque le son (${ctx.state}). Clique sur le cadenas à gauche de l’adresse, autorise « Son », puis recharge.`;
    if (!(fort > 0.001)) return 'Le jeu ne fabrique aucun son : préviens celui qui t’a invité.';
    return 'Quatre notes viennent de jouer. Rien entendu ? Le jeu envoie bien le son : clic droit sur l’onglet (« Réactiver le son du site »), puis le mélangeur de volume de Windows et la sortie choisie.';
  }

  /** (Démolition à 6) A vehicle's engine: V8 or diesel (moteurson.ts). */
  moteur(genre: Genre): MoteurSon | null {
    return this.ctx && this.master && this.noise ? new MoteurSon(this.ctx, this.master, this.noise, genre) : null;
  }

  /** (Démolition à 6) The game's music (musique.ts), beside the master so the sounds stay in front. */
  musique(premier = 1): Musique | null {
    return this.ctx ? new Musique(this.ctx, this.ctx.destination, premier) : null;
  }

  private serie = 0;
  private dernierCube = 0;
  private quandTing = 0;
  /**
   * (Démolition à 6) `n` cubes enter the pit: one "ting" each, a little glass bell, one after the other, climbing a
   * bright scale as the run goes on (it starts again low after two seconds with nothing); a chord at round numbers.
   */
  avaler(n: number, distance: number): void {
    const { ctx } = this;
    if (!ctx || !this.master || !n) return;
    const t = ctx.currentTime;
    if (t - this.dernierCube > 2) this.serie = 0;
    this.dernierCube = t;
    const avant = this.serie;
    const near = 1 / (1 + distance / 60);
    const gamme = [0, 2, 4, 7, 9];
    this.quandTing = Math.max(this.quandTing, t);
    // In a rush they come closer together, never further behind than half a second
    const place = Math.max(0.05, t + 0.5 - this.quandTing);
    const pas = Math.min(0.055, place / n);
    for (let k = 0; k < n; k++) {
      this.serie++;
      this.quandTing += pas;
      // (Under 11 ms apart the ear hears one: those share a bell)
      if (pas < 0.011 && k % Math.ceil(0.011 / pas)) continue;
      const s = Math.min(14, Math.floor(this.serie / 7)) + [0, 2, 1, 3][this.serie % 4];
      this.cloche(1046.5 * 2 ** (Math.floor(s / 5) * 0.5 + gamme[s % 5] / 12) * (0.997 + Math.random() * 0.006), 0.085 * near * (0.7 + Math.random() * 0.5) * (pas < 0.03 ? 0.7 : 1), this.quandTing);
    }
    this.rumble(0.05 * near * Math.min(3, Math.sqrt(n)), 700, 1900, 0.13);
    if ([50, 100, 250, 500, 1000, 2000].some((p) => avant < p && this.serie >= p)) [0, 4, 7, 12, 16].forEach((d, k) => this.cloche(1046.5 * 2 ** (d / 12), 0.11 * near, t + 0.15 + k * 0.07, 1.6));
  }
  /** A small bell: a bright strike and its uneven overtones, dying away. */
  private cloche(f: number, fort: number, quand: number, long = 0.55): void {
    const { ctx } = this;
    if (!ctx || !this.master) return;
    for (const [r, g, d] of [[1, 1, 1], [2.76, 0.45, 0.5], [5.4, 0.22, 0.22]]) {
      const o = ctx.createOscillator();
      o.frequency.value = f * r;
      const e = ctx.createGain();
      e.gain.setValueAtTime(0.0001, quand);
      e.gain.exponentialRampToValueAtTime(fort * g, quand + 0.002);
      e.gain.exponentialRampToValueAtTime(0.0001, quand + long * d);
      o.connect(e).connect(this.master);
      o.start(quand);
      o.stop(quand + long * d + 0.02);
    }
  }

  /** (Démolition à 6) The castle: an arrow loosed, one striking (metal or wood), the war horn, hooves, someone sent flying. */
  fleche(distance: number): void {
    const near = 1 / (1 + distance / 35);
    this.tone(0.1 * near, 180 + Math.random() * 70, 90, 0.07 + Math.random() * 0.05, 'triangle');
    this.hiss(0.12 * near, 3200, 0.22, 0.02);
  }
  pique(distance: number, metal: boolean): void {
    const near = 1 / (1 + distance / 18);
    if (metal) this.tone(0.12 * near, 1700, 1650, 0.16, 'triangle');
    this.rumble(0.35 * near, 2600, 300, 0.09);
    this.tone(0.2 * near, 240, 110, 0.07, 'triangle');
  }
  /** The foghorn before each wave: the bigger the wave, the longer and deeper. */
  corne(n: number): void {
    const fort = Math.min(1, n / 24);
    const long = 1.6 + 2.6 * fort;
    const d = this.jouerUn('cor', 0.8 + 0.4 * fort, 1 - 0.15 * fort);
    for (const [f, g] of [[58, 0.3], [87, 0.16], [116.5, 0.1], [174, 0.05]]) this.souffle(f * (1 - 0.1 * fort), g * (d ? 0.45 : 1), long);
  }
  /** A held brass note: it swells, holds, and sags at the end. */
  private souffle(f: number, gain: number, long: number): void {
    const { ctx } = this;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(180, t);
    lp.frequency.linearRampToValueAtTime(900, t + 0.5);
    lp.frequency.linearRampToValueAtTime(260, t + long);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.35);
    g.gain.setValueAtTime(gain, t + long * 0.75);
    g.gain.linearRampToValueAtTime(0.0001, t + long);
    for (const k of [0.997, 1.004]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * k * 0.94, t);
      o.frequency.linearRampToValueAtTime(f * k, t + 0.3);
      o.frequency.setValueAtTime(f * k, t + long * 0.8);
      o.frequency.linearRampToValueAtTime(f * k * 0.93, t + long);
      o.connect(lp);
      o.start(t);
      o.stop(t + long + 0.1);
    }
    lp.connect(g).connect(this.master);
  }
  private dernierSon = new Map<string, number>();
  /** Not the same sound more than once every `s` seconds: forty archers, not forty copies. */
  private libre(nom: string, s: number): boolean {
    const t = this.ctx?.currentTime ?? 0;
    if (t - (this.dernierSon.get(nom) ?? -9) < s) return false;
    this.dernierSon.set(nom, t);
    return true;
  }
  corde(distance: number, trait: string): void {
    const near = 1 / (1 + distance / 30);
    if (near < 0.2 || !this.libre('corde', 0.07)) return;
    if (!this.jouerUn('corde', 0.75 * near)) this.tone(0.05 * near, 120, 260, 0.4, 'triangle');
    if (trait === 'feu') this.rumble(0.16 * near, 500, 1800, 0.45);
    if (trait === 'glace') this.cloche(2093 + Math.random() * 500, 0.05 * near, (this.ctx?.currentTime ?? 0) + 0.1, 0.4);
  }
  trait(distance: number, trait: string): void {
    const near = 1 / (1 + distance / 35);
    if (!this.libre('trait', 0.035)) return;
    this.tone(0.1 * near, 180 + Math.random() * 70, 90, 0.07 + Math.random() * 0.05, 'triangle');
    if (!this.jouerUn('siffle', 0.6 * near)) this.hiss(0.12 * near, 3200, 0.22, 0.02);
    if (trait === 'feu') this.rumble(0.3 * near, 1600, 200, 0.5);
  }
  /** An arrow strikes: a dry knock and cracking glass, a burst of flame, or a chime and frost creaking. */
  impact(distance: number, metal: boolean, trait: string): void {
    const near = 1 / (1 + distance / 18);
    if (near < 0.12) return;
    this.pique(distance, metal);
    this.jouerUn('toc', 0.9 * near);
    if (metal) this.jouerUn('verre', 0.8 * near, 1.05, 0.02) || this.hiss(0.2 * near, 5200, 0.14, 0.02);
    if (trait === 'feu') {
      this.rumble(0.55 * near, 2600, 140, 0.6);
      if (metal) this.jouerUn('embrase', 0.7 * near);
    }
    if (trait === 'glace') {
      if (metal) this.jouerUn('glace', 0.9 * near);
      for (let k = 0; k < 4; k++) this.cloche(1760 * (1 + Math.random() * 1.6), 0.05 * near, (this.ctx?.currentTime ?? 0) + k * 0.045, 0.5);
    }
  }
  /** While my car burns or freezes: the fire crackles, the frost creaks louder and louder. */
  braises(feu: number, gel: number): void {
    if (feu > 0 && Math.random() < 0.35) this.hiss(0.05 + Math.random() * 0.13, 1800 + Math.random() * 2500, 0.03);
    if (feu > 0 && this.libre('braise', 0.5)) this.rumble(0.12, 420, 260, 0.8);
    if (gel > 0.1 && Math.random() < 0.05 + 0.22 * gel) {
      this.hiss(0.05 + 0.16 * gel, 3000 + Math.random() * 3500, 0.05 + Math.random() * 0.06);
      this.tone(0.05 * gel, 900 + Math.random() * 900, 300, 0.05, 'triangle');
    }
  }
  degel(distance: number): void {
    const near = 1 / (1 + distance / 20);
    this.jouerUn('degel', 1 * near) || this.hiss(0.4 * near, 2600, 0.3);
    for (let k = 0; k < 8; k++) this.cloche(1500 + Math.random() * 2600, 0.05 * near, (this.ctx?.currentTime ?? 0) + Math.random() * 0.35, 0.35);
  }
  /** A cold-gas thruster: pshit. */
  pshit(distance: number): void {
    const near = 1 / (1 + distance / 25);
    this.hiss(0.5 * near, 1500, 0.2);
    this.hiss(0.3 * near, 4200, 0.3, 0.02);
    this.rumble(0.25 * near, 900, 260, 0.14);
  }
  toux(distance: number): void {
    const near = 1 / (1 + distance / 20);
    for (const d of [0, 0.09, 0.22]) this.rumble(0.5 * near, 700, 90, 0.07, d);
  }
  /** Black glassy stone that nothing breaks: a clang and a ring. */
  obsidienne(distance: number, v: number): void {
    const near = (1 / (1 + distance / 30)) * Math.min(1, 0.4 + v / 30);
    for (const [f, g, d] of [[212, 0.4, 0.9], [563, 0.25, 0.7], [1187, 0.16, 0.5], [2310, 0.08, 0.3]]) this.tone(g * near, f, f * 0.985, d, 'triangle');
    this.tone(0.6 * near, 90, 40, 0.2);
    this.hiss(0.3 * near, 4000, 0.12);
  }
  /** Too slow against stone: a dull knock, never quite the same. */
  mat(distance: number): void {
    const near = 1 / (1 + distance / 20);
    const k = 0.9 + 0.25 * Math.random();
    this.tone(0.5 * near, 190 * k, 95 * k, 0.09, 'triangle');
    this.rumble(0.3 * near, 900 * k, 200, 0.07);
    this.tone(0.2 * near, 130 * k, 80 * k, 0.08, 'triangle', 0.1);
  }
  /** The great door: a boom, and wood splitting. */
  porte(distance: number): void {
    const near = 1 / (1 + distance / 60);
    this.tone(1 * near, 74, 27, 0.9);
    this.rumble(0.9 * near, 1500, 60, 0.5);
    this.jouerUn('bois', 1.1 * near, 0.75, 0.02);
    for (const d of [0.05, 0.12, 0.2]) this.rumble(0.35 * near, 3800, 600, 0.05, d);
  }
  /** The camp's alarm bell. */
  alarme(coups = 5): void {
    if (!this.libre('alarme', 2.5)) return;
    const t = this.ctx?.currentTime ?? 0;
    for (let k = 0; k < coups; k++) {
      this.jouerUn('cloche', 0.8, 1, k * 0.55);
      this.cloche(523, 0.3, t + k * 0.55, 1.7);
      this.cloche(622, 0.12, t + k * 0.55, 1.4);
    }
  }
  /** A blow on the banner. */
  dechire(distance: number): void {
    const near = 1 / (1 + distance / 90);
    if (!this.libre('dechire', 0.12)) return;
    this.jouerUn('toc', 0.7 * near, 0.7);
    this.hiss(0.22 * near, 1400, 0.16);
  }
  fanfare(grande = false): void {
    const t = [[0, 392], [0.14, 392], [0.28, 392], [0.42, 523.3], [0.7, 659.3], ...(grande ? [[0.98, 784], [1.26, 659.3], [1.4, 784], [1.54, 1046.5]] : [])];
    for (const [d, f] of t) for (const [k, g] of [[1, 0.11], [2, 0.05], [0.5, 0.06]]) this.tone(g, f * k, f * k, d === t[t.length - 1][0] ? 1.4 : 0.22, 'sawtooth', d);
  }
  defaite(): void {
    for (const [d, f] of [[0, 293.7], [0.45, 277.2], [0.9, 261.6], [1.35, 196]]) for (const [k, g] of [[1, 0.13], [0.5, 0.1]]) this.tone(g, f * k, f * k * 0.97, d > 1 ? 2 : 0.5, 'sawtooth', d);
  }
  /** The till, when something is bought. */
  caisse(): void {
    this.jouerUn('piece', 0.9);
    const t = this.ctx?.currentTime ?? 0;
    for (const [k, f] of [1318.5, 1760, 2637].entries()) this.cloche(f, 0.16, t + 0.05 + k * 0.08, 0.9);
    this.rumble(0.3, 1800, 300, 0.1);
  }
  non(): void {
    this.tone(0.14, 220, 200, 0.12, 'square');
    this.tone(0.14, 165, 150, 0.2, 'square', 0.13);
  }
  /** The king: high little yelps. */
  panique(distance: number): void {
    const near = 1 / (1 + distance / 45);
    if (!this.libre('roi', 0.55)) return;
    this.jouerUn('cri', 0.6 * near, 1.55 + Math.random() * 0.3);
    if (Math.random() < 0.5) this.tone(0.1 * near, 700 + Math.random() * 300, 1300, 0.12, 'triangle', 0.15);
  }
  /** La chaîne mord le bois. */
  scie(distance: number): void {
    const near = 1 / (1 + distance / 18);
    this.rumble(0.35 * near, 2600 + Math.random() * 900, 500, 0.1);
    this.tone(0.07 * near, 210 + Math.random() * 90, 160, 0.1, 'sawtooth');
    this.hiss(0.16 * near, 3000, 0.07);
  }
  /** Elle s'accroche, ou elle casse. */
  chaine(distance: number, casse: boolean): void {
    const near = 1 / (1 + distance / 18);
    for (let k = 0; k < 6; k++) this.tone(0.1 * near, 1500 + Math.random() * 1700, 900, 0.05 + Math.random() * 0.05, 'triangle', k * (casse ? 0.03 : 0.055));
    if (casse) this.rumble(0.5 * near, 3000, 300, 0.2);
  }
  /** L'arc de la synergie : un petit crépitement, jamais deux fois le même. */
  arc(distance: number, n: number): void {
    const near = 1 / (1 + distance / 12);
    for (let k = 0; k < 2 + Math.random() * 3; k++) this.hiss(0.1 * near * Math.random(), 2500 + Math.random() * 3500, 0.03 + Math.random() * 0.04, k * 0.04 * (0.5 + Math.random()));
    this.tone(0.035 * near, 90 + 25 * n + Math.random() * 40, 100 + 30 * n, 0.16, 'sawtooth');
  }
  /** Deux voitures se relient. */
  lier(distance: number, n: number): void {
    const near = 1 / (1 + distance / 14);
    this.tone(0.12 * near, 300 + Math.random() * 60, 900 + 250 * n, 0.22, 'triangle');
    this.hiss(0.2 * near, 3500, 0.12);
  }
  /** Un combo : un grand coup, puis des notes qui montent, une par voiture de plus. */
  combo(n: number): void {
    this.rumble(0.8, 900, 60, 0.5);
    const base = [262, 294, 330, 349][Math.floor(Math.random() * 4)];
    for (let k = 0; k <= n + 1; k++) this.tone(0.16, base * [1, 1.25, 1.5, 2, 2.5, 3][k], base * [1, 1.25, 1.5, 2, 2.5, 3][k] * 1.01, 0.22, 'square', 0.05 + k * 0.07);
  }
  /** Le dérapage charge : une étincelle de plus en plus haute ; puis le turbo part. */
  charge(niveau: number): void {
    this.tone(0.09, 500 * niveau + 200 + Math.random() * 60, 700 * niveau + 300, 0.12, 'triangle');
    this.hiss(0.1, 4000, 0.08);
  }
  /** Espace vient d'être pressé : les pneus mordent. */
  mordre(): void {
    this.rumble(0.22, 1500, 300, 0.12);
    this.tone(0.07, 520, 260, 0.1, 'triangle');
    this.hiss(0.12, 3200, 0.1);
  }
  /** Le crépitement d'une voiture qui dérape, qui monte avec la charge. */
  derapage(): SonDerapage | null {
    return this.ctx && this.master ? new SonDerapage(this.ctx, this.master) : null;
  }
  /** Tire une variante parmi `n`, jamais la même deux fois de suite. */
  private readonly variantes = new Map<string, number>();
  private varier(nom: string, n: number): number {
    const avant = this.variantes.get(nom) ?? -1;
    let k = Math.floor(Math.random() * (avant < 0 ? n : n - 1));
    if (avant >= 0 && k >= avant) k++;
    this.variantes.set(nom, k);
    return k;
  }
  /** La flamme change de couleur : un « ting » net, plus haut et plus riche à chaque palier (1 à 3). */
  palier(niveau: number, distance: number): void {
    const { ctx } = this;
    if (!ctx) return;
    const near = 1.7 / (1 + distance / 14);
    const t = ctx.currentTime;
    const f = [0, 659, 880, 1175][niveau] * [0.985, 1, 1.015, 1.03][this.varier('palier', 4)] * (0.997 + 0.006 * Math.random());
    // (Une petite note juste avant, qui change : elle fait monter la grande)
    const appel = [0.749, 0.794, 0.667][this.varier('appel', 3)];
    this.cloche(f * appel, 0.07 * near, t, 0.16);
    this.cloche(f, (0.15 + 0.03 * niveau) * near, t + 0.055, 0.35 + 0.15 * niveau);
    if (niveau > 1) this.cloche(f * 1.26, 0.09 * near, t + 0.11, 0.5);
    if (niveau > 2) this.cloche(f * 1.5, 0.1 * near, t + 0.165, 0.75);
    this.hiss((0.05 + 0.025 * niveau) * near, 3000, 0.07 + 0.03 * niveau);
  }
  /** Elle saute : un « hop » de ressorts. */
  sauter(distance: number): void {
    const near = 1.3 / (1 + distance / 14);
    const h = [0.9, 1, 1.1][this.varier('sauter', 3)];
    this.tone(0.16 * near, 130 * h, 330 * h, 0.13, 'triangle');
    this.rumble(0.25 * near, 700 * h, 220, 0.14);
  }
  /** Chaque amélioration d'un pouvoir (`n`) ajoute une note à son accord. */
  private accord(f: number, n: number, fort: number, retard: number): void {
    for (let k = 0; k < n; k++) this.cloche(f * [1, 1.25, 1.5, 2, 2.5][k], fort, this.ctx!.currentTime + retard + 0.06 * k, 0.5 + 0.12 * k);
  }
  /** Le bouclier s'allume : une note pleine qui monte, et un voile d'air. */
  bulle(distance: number, n = 0): void {
    if (!this.ctx) return;
    const near = 1.4 / (1 + distance / 16);
    const h = [0.94, 1, 1.06][this.varier('bulle', 3)];
    this.swoosh((0.22 + 0.04 * n) * near, 300 * h, 1800 * h, 0.4 + 0.05 * n);
    this.accord(784 * h, n, 0.08 * near, 0.22);
    if (n > 1) this.tone(0.2 * near, 98 * h, 60, 0.5, 'sine');
    this.tone(0.12 * near, 196 * h, 392 * h, 0.7, 'sine');
    [392, 587, 784].forEach((f, k) => this.cloche(f * h, 0.12 * near, this.ctx!.currentTime + 0.07 * k, 0.8));
  }
  /** Il casse : du verre, et la note qui retombe. */
  bulleCassee(distance: number): void {
    if (!this.ctx) return;
    const near = 1.3 / (1 + distance / 16);
    const h = [0.94, 1, 1.06][this.varier('bulleCassee', 3)];
    this.tone(0.14 * near, 420 * h, 120 * h, 0.4, 'triangle');
    this.hiss(0.35 * near, 4200 * h, 0.3);
    [1568, 1175, 880].forEach((f, k) => this.cloche(f * h, 0.1 * near, this.ctx!.currentTime + 0.05 * k, 0.4));
  }
  /** Il arrête un coup : un tintement rond. */
  parer(distance: number): void {
    if (!this.ctx) return;
    const near = 1 / (1 + distance / 18);
    const h = [0.92, 1, 1.08, 1.16][this.varier('parer', 4)];
    this.tone(0.1 * near, 620 * h, 380 * h, 0.12, 'sine');
    this.cloche(1240 * h, 0.09 * near, this.ctx.currentTime, 0.35);
  }
  /** La zone de gel : un souffle froid qui s'étale, la glace qui craque, des notes de verre. */
  gel(distance: number, n = 0): void {
    if (!this.ctx) return;
    const near = 1.4 / (1 + distance / 20);
    const h = [0.93, 1, 1.07][this.varier('gel', 3)];
    this.swoosh(0.45 * near, 3800 * h, 500 * h, 0.7);
    this.rumble((0.45 + 0.12 * n) * near, 1800 * h, 120, 0.6 + 0.15 * n);
    if (n) this.tone((0.12 + 0.1 * n) * near, 150 * h, 40, 0.5 + 0.1 * n, 'sine');
    for (let k = 0; k < 9 + 3 * n; k++) this.cloche((1100 + 260 * k) * h, 0.07 * near, this.ctx.currentTime + 0.03 * k + Math.random() * 0.03, 0.5);
  }
  /** Le giga boost entre dans une tour : un gros coup grave, le bois et la pierre qui éclatent, et deux notes qui brillent. */
  traverser(distance: number): void {
    if (!this.ctx) return;
    const near = 1.3 / (1 + distance / 22);
    const h = [0.94, 1, 1.06][this.varier('traverser', 3)];
    this.tone(0.6 * near, 120 * h, 34, 0.6, 'sine');
    this.rumble(0.9 * near, 2600 * h, 90, 0.9);
    this.cloche(784 * h, 0.16 * near, this.ctx.currentTime + 0.05, 0.5);
    this.cloche(1175 * h, 0.16 * near, this.ctx.currentTime + 0.13, 0.7);
  }
  /** Elle s'arrête net et vise : tout se tend, un souffle aspiré et une note qui monte. */
  viser(distance: number): void {
    const near = 1.3 / (1 + distance / 14);
    const h = [0.92, 1, 1.09][this.varier('viser', 3)];
    this.rumble(0.35 * near, 900 * h, 120, 0.25);
    this.swoosh(0.2 * near, 1400 * h, 300 * h, 0.4);
    this.tone(0.07 * near, 110 * h, 440 * h, 2.6, 'triangle', 0.1);
  }
  /** Le giga boost : une détonation, puis un long souffle. */
  giga(distance: number, n = 0): void {
    const near = 1.5 / (1 + distance / 20);
    const h = [0.9, 1, 1.1][this.varier('giga', 3)];
    this.tone((0.5 + 0.09 * n) * near, 130 * h, 32 - 2 * n, 0.5 + 0.12 * n, 'sine');
    this.rumble((0.75 + 0.08 * n) * near, 3600 * h, 140, 2.2);
    if (this.ctx) this.accord(330 * h, n, 0.07 * near, 0.1);
    this.swoosh(0.5 * near, 380 * h, 2300 * h, 0.8);
    this.tone(0.08 * near, 120 * h, 620 * h, 1.1, 'sawtooth');
  }
  /** Une figure de plus dans la série : la note monte avec le multiplicateur. */
  figure(multi: number): void {
    if (!this.ctx) return;
    const gamme = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26];
    const f = 440 * 2 ** (gamme[Math.min(12, multi) - 1] / 12) * [0.994, 1, 1.006][this.varier('figure', 3)];
    this.cloche(f, 0.13, this.ctx.currentTime, 0.3);
    this.tone(0.06, f / 2, f / 2, 0.09, 'triangle');
  }
  /** La série est gagnée : un accord, plus riche quand elle vaut cher (1 : toute la barre). */
  encaisser(part: number): void {
    if (!this.ctx) return;
    const f = [523, 587, 494][this.varier('encaisser', 3)];
    [1, 1.26, 1.5, 2].slice(0, part > 0.4 ? 4 : part > 0.12 ? 3 : 2).forEach((r, k) => this.cloche(f * r, 0.12, this.ctx!.currentTime + 0.06 * k, 0.6));
  }
  /** Des éclats remplissent la barre (`part` : ce qu'ils valent, `haut` : où elle en est, de 0 à 1) : des notes qui montent, plus haut quand elle est presque pleine. */
  remplir(part: number, haut: number): void {
    if (!this.ctx) return;
    const f = 620 * 2 ** (haut * 0.8) * [0.944, 1, 1.06, 1.122][this.varier('remplir', 4)];
    const n = 3 + Math.round(3 * Math.min(1, part * 2));
    for (let k = 0; k < n; k++) this.cloche(f * 2 ** ([0, 2, 4, 7, 9, 12][k] / 12), 0.055 + 0.03 * part, this.ctx.currentTime + 0.045 * k, 0.2);
  }
  serieRatee(): void {
    const h = [0.93, 1, 1.07][this.varier('serieRatee', 3)];
    this.tone(0.12, 330 * h, 160 * h, 0.28, 'triangle');
    this.tone(0.1, 247 * h, 98 * h, 0.4, 'triangle', 0.16);
  }
  barrePleine(): void {
    if (!this.ctx) return;
    const h = [0.944, 1, 1.06][this.varier('barrePleine', 3)];
    [523, 659, 784, 1047].forEach((f, k) => this.cloche(f * h, 0.16, this.ctx!.currentTime + 0.35 + 0.08 * k, 0.8));
    this.swoosh(0.2, 300, 1800, 0.6);
  }
  /** Lâché trop tôt, ou perdu contre un mur : ça retombe en « pfft ». */
  rate(distance: number): void {
    const near = 2.2 / (1 + distance / 14);
    const k = this.varier('rate', 3);
    this.tone(0.1 * near, [230, 260, 205][k], [95, 120, 80][k], 0.16 + 0.03 * k, 'triangle');
    this.rumble(0.3 * near, [900, 1200, 750][k], 180, 0.17);
  }
  /** Le turbo part : un coup, puis un souffle de gaz, plus fort et plus long à chaque palier. */
  turbo(niveau: number, distance: number): void {
    const near = 1.5 / (1 + distance / 16);
    const long = [0, 0.9, 1.5, 2.3][niveau] * (0.95 + 0.1 * Math.random());
    const k = this.varier('turbo', 3);
    const h = [0.9, 1, 1.12][k];
    this.tone((0.2 + 0.07 * niveau) * near, 150 * h, 45, 0.14 + 0.05 * niveau, 'sine');
    this.rumble((0.3 + 0.13 * niveau) * near, (1500 + 700 * niveau) * h, 160, long);
    this.swoosh((0.22 + 0.1 * niveau) * near, 420 * h, (1100 + 450 * niveau) * h, long * 0.4);
    this.hiss((0.05 + 0.03 * niveau) * near, 2600 * h, long * 0.7, 0.02);
    this.tone((0.035 + 0.015 * niveau) * near, 130 * h, (300 + 110 * niveau) * h, long * 0.5, 'sawtooth');
  }
  /** Le garage répare : des notes douces qui montent avec la vie (0 à 1). */
  soin(vie: number, distance: number): void {
    const near = 1 / (1 + distance / 14);
    const gamme = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568];
    const f = gamme[Math.min(8, Math.floor(vie * 8.9))] * (0.995 + Math.random() * 0.01);
    this.tone(0.14 * near, f, f, 0.32, 'sine');
    this.tone(0.05 * near, f * 2, f * 2, 0.24, 'triangle', 0.03);
    if (vie >= 1) for (const [k, q] of [1, 1.25, 1.5, 2].entries()) this.tone(0.12 * near, 784 * q, 784 * q, 0.5, 'sine', 0.1 + k * 0.07);
  }
  sabots(distance: number, n: number): void {
    const near = 1 / (1 + distance / 22);
    const g = 0.22 * near * Math.min(1.6, 0.6 + n / 12);
    this.rumble(g, 700 + Math.random() * 500, 120, 0.07);
    this.tone(g * 0.7, 130 + Math.random() * 60, 60, 0.06);
  }
  /** (Le jeu du château) Un gros avion à hélices passe au-dessus : il arrive, puis s'éloigne. */
  avion(): void {
    for (const [f, g] of [[98, 0.05], [101.5, 0.05], [147, 0.03]]) {
      this.tone(g * 0.6, f * 1.06, f * 1.05, 3.4, 'sawtooth');
      this.tone(g, f * 1.05, f * 0.86, 4.6, 'sawtooth', 2.4);
    }
    this.rumble(0.22, 420, 160, 7);
  }
  envole(distance: number): void {
    const near = 1 / (1 + distance / 30);
    this.rumble(0.5 * near, 1800, 150, 0.18);
    this.tone(0.16 * near, 620, 1250, 0.35, 'triangle', 0.04);
  }

  /** (Démolition à 6) A car falls into the river: a slap, the spray, then it gurgles down. */
  plouf(distance: number): void {
    const near = 1 / (1 + distance / 30);
    this.rumble(0.9 * near, 700 + 300 * Math.random(), 70, 0.5);
    this.hiss(0.6 * near, 1500, 0.35);
    this.hiss(0.35 * near, 4200, 0.9, 0.08);
    for (let k = 0; k < 9; k++) this.tone(0.09 * near * (1 - k / 12), 170 + 260 * Math.random(), 420 + 300 * Math.random(), 0.07 + 0.06 * Math.random(), 'sine', 0.45 + k * 0.13 + 0.08 * Math.random());
  }

  /** (Démolition à 6) Recorded blows, bones, screams and horses (public/sons/CREDITS.md), by family. */
  private readonly banque = new Map<string, AudioBuffer[]>();
  private cris = 0;
  private charger(): void {
    const { ctx } = this;
    if (!ctx) return;
    for (const [nom, n] of [['choc', 2], ['os', 2], ['chair', 4], ['cri', 7], ['cheval', 4], ['corde', 3], ['siffle', 5], ['toc', 4], ['verre', 3], ['embrase', 3], ['glace', 4], ['degel', 2], ['cor', 3], ['cloche', 1], ['piece', 3], ['bois', 3], ['glisse', 3]] as const) {
      const l: AudioBuffer[] = [];
      this.banque.set(nom, l);
      for (let k = 1; k <= n; k++) fetch(`./sons/${nom}${k}.wav`).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).then((b) => l.push(b)).catch(() => {});
    }
  }
  /** One of a family, at random, its pitch a little off each time. */
  private readonly dernierTirage = new Map<string, { k: number; h: number }>();
  /** Une tour en bois blessée : ses poutres grincent, puis craquent. */
  grincer(distance: number, fort: number): void {
    const near = 1 / (1 + distance / 55);
    this.jouerUn('bois', (0.6 + 0.6 * fort) * near, 0.62 + 0.12 * Math.random());
    this.tone(0.22 * near * fort, 150 + 60 * Math.random(), 70 + 30 * Math.random(), 0.7 + 0.5 * Math.random(), 'sawtooth');
    this.rumble(0.35 * near * fort, 900, 90, 0.5, 0.05);
  }
  /** Une remorque s'accroche (un clac et la chaîne) ou se lâche. */
  atteler(distance: number, prise: boolean): void {
    const near = 1 / (1 + distance / 40);
    this.jouerUn('choc', 0.5 * near, prise ? 1.5 : 1.15);
    for (let k = 0; k < 4; k++) this.tone(0.07 * near, 1500 + 1400 * Math.random(), 900 + 500 * Math.random(), 0.05 + 0.05 * Math.random(), 'triangle', 0.05 + k * (0.05 + 0.03 * Math.random()));
  }
  /** Une charrette encaisse, ou vole en éclats. */
  briser(distance: number, fin: boolean): void {
    const near = 1 / (1 + distance / 40);
    this.jouerUn('bois', (fin ? 1 : 0.6) * near, 0.8 + 0.3 * Math.random());
    if (!fin) return;
    this.jouerUn('choc', 0.9 * near, 0.7 + 0.2 * Math.random());
    this.jouerUn('cheval', 0.8 * near);
  }
  /** Le boulet de feu : le coup sourd au loin, puis un sifflement qui descend et un grondement qui monte. */
  boulet(vol: number, distance: number): void {
    this.rumble(0.8, 700, 45, 2.4);
    this.tone(0.6, 70, 26, 1.4);
    const near = 0.5 + 0.5 / (1 + distance / 60);
    this.tone(0.07 * near, 900 + 200 * Math.random(), 170, vol, 'sawtooth', 0.4);
    for (let k = 0; k < 6; k++) this.rumble((0.08 + 0.1 * k) * near, 300 + 260 * k, 90, 2.2, 0.6 + (k * (vol - 1.6)) / 6);
  }
  /** Une voiture décolle de la mini-rampe : la tôle qui claque, puis l'air. */
  tremplin(distance: number): void {
    const near = 1 / (1 + distance / 45);
    this.jouerUn('choc', 0.7 * near, 0.8);
    this.tone(0.25 * near, 120 + 40 * Math.random(), 45 + 15 * Math.random(), 0.25 + 0.1 * Math.random());
    this.hiss(0.16 * near, 700 + 700 * Math.random(), 0.5 + 0.3 * Math.random(), 0.05);
  }
  private coupeA = 0;
  private boueA = 0;
  /** L'herbe fauchée : des froissements serrés, chacun à sa hauteur et de sa longueur, un « fouich » de temps en temps. */
  faucher(near: number, force: number): void {
    const t = this.ctx?.currentTime ?? 0;
    if (t < this.coupeA || near < 0.08) return;
    this.coupeA = t + 0.045 + Math.random() * 0.075;
    const grand = Math.random() < 0.16;
    this.hiss((grand ? 0.17 : 0.1) * near * (0.45 + 0.55 * force), grand ? 1100 + 900 * Math.random() : 2600 + 3600 * Math.random(), grand ? 0.22 + 0.16 * Math.random() : 0.05 + 0.09 * Math.random(), grand ? 0.05 : 0.008);
  }
  /** La boue : des « splotch » graves et mouillés, jamais les mêmes. */
  patauger(near: number, force: number): void {
    const t = this.ctx?.currentTime ?? 0;
    if (t < this.boueA || near < 0.08) return;
    this.boueA = t + 0.07 + Math.random() * 0.13;
    this.hiss(0.13 * near * (0.4 + 0.6 * force), 380 + 700 * Math.random(), 0.08 + 0.12 * Math.random(), 0.015);
    if (Math.random() < 0.45) this.tone(0.1 * near * (0.4 + force), 210 + 190 * Math.random(), 70 + 50 * Math.random(), 0.07 + 0.07 * Math.random(), 'sine');
  }
  /** Une voiture dans un arbre : le bois, et les feuilles qui tombent. */
  arbre(near: number, force: number): void {
    if (near < 0.03) return;
    this.jouerUn('bois', (0.5 + 0.7 * force) * near, 0.9);
    this.hiss(0.16 * near * (0.4 + force), 2100 + 900 * Math.random(), 0.45 + 0.3 * Math.random(), 0.04);
  }
  private jouerUn(nom: string, gain: number, pitch = 1, delay = 0): number {
    const { ctx } = this;
    const l = this.banque.get(nom);
    if (!ctx || !this.master || !l?.length || gain < 0.004) return 0;
    const src = ctx.createBufferSource();
    // Jamais le même enregistrement deux fois de suite, ni la même hauteur, ni tout à fait le même timbre
    const avant = this.dernierTirage.get(nom);
    let k = Math.floor(Math.random() * l.length);
    if (l.length > 1 && k === avant?.k) k = (k + 1 + Math.floor(Math.random() * (l.length - 1))) % l.length;
    let h = 0.86 + Math.random() * 0.28;
    if (avant && Math.abs(h - avant.h) < 0.06) h = h > 1 ? h - 0.11 : h + 0.11;
    this.dernierTirage.set(nom, { k, h });
    src.buffer = l[k];
    src.playbackRate.value = pitch * h;
    const timbre = ctx.createBiquadFilter();
    timbre.type = 'highshelf';
    timbre.frequency.value = 2200;
    timbre.gain.value = -7 + Math.random() * 9;
    const g = ctx.createGain();
    g.gain.value = gain * (0.82 + Math.random() * 0.32);
    src.connect(timbre).connect(g).connect(this.master);
    src.start(ctx.currentTime + delay);
    return src.buffer.duration;
  }
  /** (Démolition à 6) A machine hits a rider (or an archer): the thump, the bones, the flesh, the scream. `force` 0..1 */
  carnage(distance: number, force: number, cheval: boolean): void {
    const near = 1 / (1 + distance / 26);
    this.tone(0.95 * near * (0.45 + 0.55 * force), 105, 30, 0.34);
    this.rumble(0.55 * near * (0.4 + force), 2200, 90, 0.22);
    this.jouerUn('choc', 1.1 * near * (0.5 + 0.5 * force), cheval ? 0.72 : 0.95);
    this.jouerUn('os', 1 * near * (0.4 + 0.6 * force), 0.85, 0.012);
    this.jouerUn('chair', 0.95 * near * (0.35 + 0.65 * force), 0.9, 0.03);
    // (No more than four voices at once: a crowd, not a mush)
    if (this.cris < 4 && Math.random() < 0.85) {
      const d = this.jouerUn('cri', 0.62 * near, 1, 0.05);
      if (d) {
        this.cris++;
        setTimeout(() => this.cris--, d * 1000);
      }
    }
    if (cheval && Math.random() < 0.6) this.jouerUn('cheval', 0.5 * near, 1, 0.08);
  }
  /** (Démolition à 6) A car drives over a body. */
  craquer(distance: number): void {
    const near = 1 / (1 + distance / 20);
    this.tone(0.4 * near, 80, 35, 0.14);
    this.jouerUn('os', 0.6 * near, 1.05);
    this.jouerUn('chair', 0.45 * near, 1.15);
  }

  /** (Démolition à 6) A player shows a place: two clear notes. */
  ping(): void {
    this.tone(0.2, 988, 988, 0.16, 'triangle');
    this.tone(0.2, 1319, 1319, 0.4, 'triangle', 0.11);
  }

  /** Everything played, as a stream too (for recording the game with its sound). */
  tap(): MediaStream | null {
    if (!this.ctx || !this.master) return null;
    const out = this.ctx.createMediaStreamDestination();
    this.body!.connect(out);
    return out.stream;
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
    if (this.suit) this.suit.gain.value = v;
  }

  /**
   * Tyres sliding (`amount` 0..1; call each frame they do): a recording of a car sliding on dirt, soft and low, a
   * different one each time; duller on grass (`herbe`). Unless called again it dies away by itself.
   */
  skid(amount: number, herbe = false): void {
    const { ctx } = this;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    const boucles = this.banque.get('glisse') ?? [];
    if (!this.glisse || t - this.glisse.vu > 0.5) {
      if (!boucles.length) return;
      this.glisse?.src.stop(t + 0.1);
      let k = Math.floor(Math.random() * boucles.length);
      if (k === this.glisse?.k) k = (k + 1) % boucles.length;
      const src = ctx.createBufferSource();
      src.buffer = boucles[k];
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 0.4;
      const out = ctx.createGain();
      out.gain.value = 0;
      src.connect(lp).connect(out).connect(this.master);
      src.start(t, Math.random() * boucles[k].duration);
      this.glisse = { k, out, lp, src, ton: 0.86 + 0.2 * Math.random(), vu: t };
    }
    const g = this.glisse;
    g.vu = t;
    g.src.playbackRate.setTargetAtTime(g.ton * (herbe ? 0.72 : 0.88) * (0.92 + 0.14 * amount), t, 0.12);
    g.lp.frequency.setTargetAtTime((herbe ? 700 : 1100) + (herbe ? 700 : 1100) * amount, t, 0.1);
    g.out.gain.cancelScheduledValues(t);
    g.out.gain.setTargetAtTime(0.15 + 0.5 * amount, t, 0.07);
    g.out.gain.setTargetAtTime(0, t + 0.08, 0.14);
  }

  /**
   * The suit's jets (`strength` 0..1; call each frame they fire): a soft, low rush of gas while they do, swelling
   * a little with the push. Unless called again it dies away by itself (so it stops with the frames).
   */
  jet(strength: number): void {
    const { ctx } = this;
    if (!ctx || !this.suit || !this.noise) return;
    if (!this.jets) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      src.playbackRate.value = 0.7;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.Q.value = 0.7;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(band).connect(gain).connect(this.suit);
      src.start();
      this.jets = { band, gain };
    }
    const t = ctx.currentTime;
    const { band, gain } = this.jets;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setTargetAtTime(0.03 + 0.04 * strength, t, 0.05);
    gain.gain.setTargetAtTime(0, t + 0.03, 0.04);
    band.frequency.setTargetAtTime(220 + 100 * strength, t, 0.1);
  }

  /** Noise through a low-pass falling from `from` to `to` Hz over `seconds`, at `gain`. */
  private rumble(gain: number, from: number, to: number, seconds: number, delay = 0): void {
    const { ctx } = this;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + delay;
    from *= 0.86 + Math.random() * 0.3;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.6 + Math.random() * 0.2;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(from, t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(to, 20), t + seconds);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    src.connect(lp).connect(g).connect(this.master);
    src.start(t, Math.random() * 1.5, seconds + 0.1);
  }

  private tone(gain: number, from: number, to: number, seconds: number, type: OscillatorType = 'sine', delay = 0): void {
    const { ctx } = this;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + seconds);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + seconds + 0.05);
  }

  /** A blast of `radius` m heard from `distance` m. */
  blast(radius: number, distance: number): void {
    const near = 1 / (1 + distance / 40);
    const size = Math.min(1, radius / 7);
    this.rumble(0.9 * near * (0.4 + size), 4000 * near + 300, 60, 1.2 + 2 * size);
    this.tone(0.8 * near * (0.3 + size), 90, 28, 0.6 + size);
    this.rumble(0.35 * near * size, 900, 40, 3 + 2 * size, 0.15);
  }

  hammer(distance: number): void {
    const near = 1 / (1 + distance / 10);
    this.rumble(0.6 * near, 2200, 200, 0.18);
    this.tone(0.4 * near, 160, 60, 0.12, 'triangle');
  }

  /** Switching tools: a soft mechanical click. */
  click(): void {
    this.tone(0.07, 900, 600, 0.05, 'triangle');
    this.rumble(0.05, 5000, 1500, 0.03);
  }

  zap(): void {
    this.tone(0.12, 1800, 220, 0.12, 'sawtooth');
    this.rumble(0.12, 6000, 800, 0.08);
  }

  /** Noise through a high-pass (from `cut` Hz), sharp attack, gone over `seconds`. */
  private hiss(gain: number, cut: number, seconds: number, delay = 0): void {
    const { ctx } = this;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + delay;
    cut *= 0.86 + Math.random() * 0.3;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.9 + Math.random() * 0.3;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = cut;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    src.connect(hp).connect(g).connect(this.master);
    src.start(t, Math.random() * 2, seconds + 0.1);
  }

  /**
   * Windows shattering (`panes` of them) heard from `distance` m: the crack of the break, the
   * crash of the glass giving way, then shards raining down and tinkling on the pavement, the
   * further off the later (they fall farther) and duller.
   */
  glass(panes: number, distance: number, fall = 1): void {
    const near = 1 / (1 + distance / 30);
    const size = Math.min(1, panes / 12);
    const dull = 1 / (1 + distance / 80);
    this.hiss(0.5 * near * (0.5 + size), 2500, 0.09);
    this.rumble(0.35 * near * (0.4 + size), 7000 * dull + 1500, 900, 0.5 + 0.6 * size);
    this.hiss(0.18 * near * (0.3 + size), 4500, 0.9 + size, 0.25 + 0.3 * fall);
    const tinkles = Math.round(6 + 28 * size);
    for (let k = 0; k < tinkles; k++) {
      const at = 0.3 + Math.random() ** 0.7 * (0.9 + 0.8 * fall);
      const f = (2600 + Math.random() * 6500) * (0.6 + 0.4 * dull);
      this.tone((0.02 + Math.random() * 0.05) * near, f, f * (0.97 + Math.random() * 0.02), 0.04 + Math.random() * 0.12, Math.random() < 0.5 ? 'sine' : 'triangle', at);
    }
  }

  /** Noise through a band-pass sweeping `from` to `to` Hz: a whoosh. */
  private swoosh(gain: number, from: number, to: number, seconds: number, delay = 0): void {
    const { ctx } = this;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(from, t);
    bp.frequency.exponentialRampToValueAtTime(to, t + seconds);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + seconds * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    src.connect(bp).connect(g).connect(this.master);
    src.start(t, Math.random() * 2, seconds + 0.1);
  }

  /** A heavy tool swung through the air. */
  swing(): void {
    this.swoosh(0.22, 350, 1400, 0.22);
  }

  /**
   * A sledgehammer landing, `distance` m off: the thud of the blow, the crack of what it
   * breaks, a ring of the steel head, and the rubble trickling after.
   */
  sledge(distance: number, broke: number): void {
    const near = 1 / (1 + distance / 12);
    const size = Math.min(1, broke / 60);
    this.tone(0.9 * near, 120, 42, 0.28);
    this.tone(0.35 * near, 240, 70, 0.12, 'triangle');
    this.hiss(0.4 * near, 1800, 0.06);
    this.rumble(0.7 * near * (0.5 + size), 5000, 250, 0.35);
    this.tone(0.06 * near, 2150, 2100, 0.35, 'triangle');
    this.tone(0.035 * near, 3420, 3380, 0.25, 'sine');
    this.rumble(0.25 * near * size, 1800, 150, 0.7, 0.09);
  }

  /**
   * The wrecking ball hitting at `speed` m/s, `distance` m off: a deep boom through the
   * structure, the crunch of the wall, a clang of the steel ball, the wall coming down after.
   */
  wreck(distance: number, speed: number): void {
    const near = 1 / (1 + distance / 30);
    const force = Math.min(1, speed / 30);
    this.tone(1.0 * near * (0.5 + force), 75, 28, 0.7);
    this.rumble(0.9 * near * (0.5 + force), 3000, 90, 0.9);
    this.hiss(0.35 * near * force, 1500, 0.08);
    this.tone(0.1 * near, 380, 372, 0.9, 'triangle');
    this.tone(0.05 * near, 1130, 1120, 0.6, 'triangle');
    this.rumble(0.45 * near * force, 1200, 60, 1.8, 0.15);
  }

  /** The laser: a hum while it fires (start with true, stop with false), crackling where it burns. */
  /**
   * The race car's engine, running while it's there: `update` it each frame with the revs
   * (0 idle to 1 the limiter: car.ts climbs them through its gears), the throttle (0..1), how
   * fast it's sliding sideways (m/s) and how far off the listener is (m). Two detuned saws and
   * one an octave down, through a low-pass that opens with the throttle. The tyres screech
   * (band-passed noise) as it slides.
   */
  engine(): { update(revs: number, throttle: number, slide: number, distance: number): void; stop(): void } | null {
    const { ctx } = this;
    if (!ctx || !this.master) return null;
    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(this.master);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 3;
    lp.connect(out);
    const voices = [1, 1.007, 0.5].map((k, i) => {
      const o = ctx.createOscillator();
      o.type = i === 2 ? 'square' : 'sawtooth';
      const g = ctx.createGain();
      g.gain.value = i === 2 ? 0.5 : 0.35;
      o.connect(g).connect(lp);
      o.start(t);
      return { o, k };
    });
    const hiss = ctx.createBufferSource();
    hiss.buffer = this.noise;
    hiss.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1900;
    band.Q.value = 4;
    const screech = ctx.createGain();
    screech.gain.value = 0;
    hiss.connect(band).connect(screech).connect(this.master);
    hiss.start(t);
    return {
      update: (revs, throttle, slide, distance) => {
        const now = ctx.currentTime;
        const f = 38 + revs * 170;
        for (const { o, k } of voices) o.frequency.setTargetAtTime(f * k, now, 0.03);
        lp.frequency.setTargetAtTime(350 + throttle * 2600 + revs * 600, now, 0.05);
        const near = 1 / (1 + distance / 15);
        out.gain.setTargetAtTime((0.05 + throttle * 0.08 + revs * 0.03) * near, now, 0.05);
        screech.gain.setTargetAtTime(Math.min(0.12, Math.max(0, slide - 2.5) * 0.015) * near, now, 0.05);
      },
      stop: () => {
        out.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
        screech.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
        for (const { o } of voices) o.stop(ctx.currentTime + 0.5);
        hiss.stop(ctx.currentTime + 0.5);
      },
    };
  }

  /** A machine gun's shot heard from `distance` m: a short hard crack. */
  gun(distance: number): void {
    const near = 1 / (1 + distance / 20);
    this.rumble(0.22 * near, 4200, 500, 0.07);
    this.tone(0.06 * near, 900, 180, 0.04, 'square');
  }

  /** An exhaust's afterfire pop at a gear change, from `distance` m. */
  pop(distance: number): void {
    const near = 1 / (1 + distance / 12);
    this.rumble(0.2 * near, 1600, 120, 0.14);
    this.tone(0.07 * near, 260, 50, 0.09, 'square');
    this.rumble(0.12 * near, 1300, 100, 0.1, 0.07);
  }

  laser(on: boolean): void {
    const { ctx } = this;
    if (!ctx || !this.master) return;
    if (on && !this.beam) {
      const t = ctx.currentTime;
      const out = ctx.createGain();
      out.gain.setValueAtTime(0.0001, t);
      out.gain.exponentialRampToValueAtTime(0.16, t + 0.05);
      out.connect(this.master);
      const hum = ctx.createOscillator();
      hum.type = 'sawtooth';
      hum.frequency.value = 96;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      hum.connect(lp).connect(out);
      const whine = ctx.createOscillator();
      whine.type = 'sine';
      whine.frequency.value = 1720;
      const wg = ctx.createGain();
      wg.gain.value = 0.18;
      whine.connect(wg).connect(out);
      // Wobble: a slow vibrato on the whine
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 7;
      const depth = ctx.createGain();
      depth.gain.value = 25;
      lfo.connect(depth).connect(whine.frequency);
      const sizzle = ctx.createBufferSource();
      sizzle.buffer = this.noise;
      sizzle.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3000;
      const burn = ctx.createGain();
      burn.gain.value = 0;
      sizzle.connect(hp).connect(burn).connect(out);
      for (const n of [hum, whine, lfo, sizzle]) n.start(t);
      this.tone(0.12, 2600, 900, 0.12, 'square');
      this.beam = { out, nodes: [hum, whine, lfo, sizzle], burn };
    } else if (!on && this.beam) {
      const t = ctx.currentTime;
      const { out, nodes } = this.beam;
      out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(out.gain.value, t);
      out.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      for (const n of nodes) n.stop(t + 0.1);
      this.tone(0.06, 700, 180, 0.15, 'sawtooth');
      this.beam = null;
    }
  }
  private beam: { out: GainNode; nodes: AudioScheduledSourceNode[]; burn: GainNode } | null = null;

  /** How much the laser is burning something (0..1): the crackle of the beam's sizzle. */
  laserBurn(amount: number): void {
    if (!this.ctx || !this.beam) return;
    this.beam.burn.gain.setTargetAtTime(amount * (0.35 + Math.random() * 0.25), this.ctx.currentTime, 0.02);
  }

  /**
   * A car alarm: the horn honking over and over (two brassy tones a third apart, the car's own
   * horn, a little overdriven), in bursts of honks with a breath between. Returns its volume
   * control (0..1, set from the listener's distance) and a stop.
   */
  alarm(): { level: (v: number) => void; stop: () => void } | null {
    const { ctx } = this;
    if (!ctx || !this.master) return null;
    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(this.master);
    const tones = [392, 494].map((f) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f * (0.995 + Math.random() * 0.01);
      return o;
    });
    const drive = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * 2 - 1;
      curve[i] = Math.tanh(x * 2.5);
    }
    drive.curve = curve;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 2400;
    const body = ctx.createBiquadFilter();
    body.type = 'peaking';
    body.frequency.value = 900;
    body.gain.value = 6;
    // The honks: scheduled on/off, three honks then a pause, round and round
    const gate = ctx.createGain();
    gate.gain.value = 0;
    for (const o of tones) o.connect(drive);
    drive.connect(tone).connect(body).connect(gate).connect(out);
    for (const o of tones) o.start(t);
    const HONK = 0.34;
    const GAP = 0.2;
    let at = t + 0.02;
    let running = true;
    const schedule = () => {
      if (!running) return;
      // Queue a few seconds ahead
      while (at < ctx.currentTime + 3) {
        for (let k = 0; k < 3; k++) {
          gate.gain.setTargetAtTime(1, at, 0.008);
          gate.gain.setTargetAtTime(0, at + HONK, 0.012);
          at += HONK + GAP;
        }
        at += 0.35;
      }
    };
    schedule();
    const timer = setInterval(schedule, 1000);
    let stopped = false;
    return {
      level: (v) => {
        if (!stopped) out.gain.setTargetAtTime(0.16 * v, ctx.currentTime, 0.05);
      },
      stop: () => {
        if (stopped) return;
        stopped = true;
        running = false;
        clearInterval(timer);
        const now = ctx.currentTime;
        out.gain.cancelScheduledValues(now);
        out.gain.setValueAtTime(out.gain.value, now);
        out.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
        for (const o of tones) o.stop(now + 0.2);
      },
    };
  }

  /** Something big came down (voxel count). */
  collapse(voxels: number, distance: number): void {
    const near = 1 / (1 + distance / 60);
    const size = Math.min(1, voxels / 3000);
    this.rumble(0.6 * near * (0.3 + size), 500, 40, 2 + 4 * size, 0.3);
  }

  /** A footstep on concrete (a little different each time). */
  step(run: boolean): void {
    this.rumble(run ? 0.12 : 0.08, 1400 + Math.random() * 600, 180, 0.07);
  }

  /** Landing from a fall at `speed` m/s. */
  land(speed: number): void {
    this.rumble(Math.min(0.5, speed * 0.04), 900, 60, 0.2);
  }
}
