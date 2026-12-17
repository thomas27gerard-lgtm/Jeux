// Sons fabriqués à la volée (WebAudio), aucun fichier : tirs, éclaboussures, plongeon, nage, musique.
let ctx = null, master = null, sfx = null, musicBus = null, noiseBuf = null;
let swim = null;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = 0.8; master.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  comp.connect(master);
  sfx = ctx.createGain(); sfx.gain.value = 0.9; sfx.connect(comp);
  musicBus = ctx.createGain(); musicBus.gain.value = 0.22; musicBus.connect(comp);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // boucle de nage
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 1.2;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 7; const lg = ctx.createGain(); lg.gain.value = 260;
  lfo.connect(lg); lg.connect(f.frequency); lfo.start();
  const g = ctx.createGain(); g.gain.value = 0;
  src.connect(f); f.connect(g); g.connect(sfx); src.start();
  swim = { g, f };
}
export const audioReady = () => !!ctx;

function noise(dur, { type = 'bandpass', freq = 1000, q = 1, gain = 0.5, attack = 0.002, sweep = null, at = 0, dest = sfx } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  s.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(dest);
  s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}
function tone(freq, dur, { type = 'sine', gain = 0.3, to = null, at = 0, attack = 0.005, dest = sfx } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest);
  o.start(t); o.stop(t + dur + 0.05);
}

const vol = (dist) => Math.max(0, 1 - dist / 40);

export const sfxShoot = () => {
  // départ de roquette : boum sourd + souffle
  tone(150 + Math.random() * 20, 0.18, { gain: 0.35, to: 55 });
  noise(0.28, { type: 'bandpass', freq: 2400, q: 0.8, gain: 0.22, sweep: 500 });
  noise(0.08, { type: 'lowpass', freq: 900, gain: 0.25 });
};
export const sfxRocketHit = (dist = 0) => {
  const v = Math.max(0.12, vol(dist));
  noise(0.35, { type: 'lowpass', freq: 2200, gain: 0.4 * v, sweep: 120, attack: 0.003 });
  tone(120, 0.25, { gain: 0.3 * v, to: 45 });
};
export const sfxSplat = (dist = 0, big = 1) => {
  const v = vol(dist); if (v <= 0.02) return;
  noise(0.12 + 0.1 * big, { type: 'lowpass', freq: 1500 + Math.random() * 900, gain: 0.25 * v * big, sweep: 250 });
  tone(190 + Math.random() * 90, 0.09, { gain: 0.1 * v, to: 70 });
};
export const sfxDiveIn = () => {
  tone(520, 0.16, { gain: 0.22, to: 130 });
  noise(0.2, { type: 'lowpass', freq: 1200, gain: 0.2, sweep: 200 });
};
export const sfxDiveOut = () => {
  tone(160, 0.14, { gain: 0.2, to: 560 });
  noise(0.12, { freq: 900, q: 1.5, gain: 0.12 });
};
export const sfxJump = () => tone(300, 0.12, { type: 'triangle', gain: 0.1, to: 520 });
export const sfxLand = (k = 1) => noise(0.1, { type: 'lowpass', freq: 700, gain: 0.14 * k, sweep: 120 });
export const sfxHitMarker = () => { tone(1500, 0.05, { type: 'square', gain: 0.07 }); tone(2100, 0.05, { type: 'square', gain: 0.05, at: 0.03 }); };
export const sfxHurt = () => { noise(0.18, { type: 'lowpass', freq: 900, gain: 0.3, sweep: 150 }); tone(220, 0.15, { type: 'sawtooth', gain: 0.06, to: 110 }); };
export const sfxSplatted = (dist = 0) => {
  const v = Math.max(0.25, vol(dist));
  noise(0.6, { type: 'lowpass', freq: 2500, gain: 0.5 * v, sweep: 80 });
  tone(140, 0.5, { gain: 0.35 * v, to: 40 });
  for (let i = 0; i < 5; i++) noise(0.08, { freq: 1200 + i * 300, q: 3, gain: 0.12 * v, at: 0.05 + i * 0.05 });
};
export const sfxBombThrow = () => tone(380, 0.18, { type: 'triangle', gain: 0.12, to: 760 });
export const sfxBomb = (dist = 0) => {
  const v = Math.max(0.2, vol(dist));
  noise(0.7, { type: 'lowpass', freq: 3000, gain: 0.55 * v, sweep: 60, attack: 0.004 });
  tone(90, 0.5, { gain: 0.4 * v, to: 35 });
};
export const sfxEmpty = () => tone(180, 0.06, { type: 'square', gain: 0.06 });
export const sfxRoll = () => noise(0.09, { type: 'lowpass', freq: 600, gain: 0.08, sweep: 300 });
export const sfxBeep = (hi = false) => tone(hi ? 1320 : 660, hi ? 0.5 : 0.18, { type: 'square', gain: 0.1 });
export const sfxWhistle = () => { tone(1800, 0.6, { type: 'sine', gain: 0.18 }); tone(2400, 0.6, { type: 'sine', gain: 0.06 }); };
export const sfxSpawn = () => { tone(300, 0.3, { gain: 0.15, to: 900 }); noise(0.3, { freq: 2000, q: 1, gain: 0.08, sweep: 400 }); };
export const sfxWin = () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, { type: 'triangle', gain: 0.16, at: i * 0.12 }));
export const sfxLose = () => [392, 330, 262].forEach((f, i) => tone(f, 0.4, { type: 'triangle', gain: 0.14, at: i * 0.16 }));
export const sfxTick = (k) => noise(0.03, { freq: 3000 + k * 500, q: 4, gain: 0.08 });

export function setSwim(speed01) {
  if (!swim) return;
  const t = ctx.currentTime;
  swim.g.gain.setTargetAtTime(speed01 * 0.16, t, 0.05);
  swim.f.frequency.setTargetAtTime(350 + speed01 * 500, t, 0.1);
}

// --- Petite musique entraînante (boucle) ---
let musicTimer = null, step = 0, nextT = 0, tempo = 128;
const BASS = [0, 0, 7, 0, 5, 0, 7, 10, 0, 0, 7, 0, 3, 3, 5, 7];
const CHORD = [[0, 4, 7], [5, 9, 12], [7, 11, 14], [3, 7, 10]];
const midi = (n) => 440 * 2 ** ((n - 69) / 12);
export function startMusic(fast = false) {
  if (!ctx) return;
  tempo = fast ? 150 : 128;
  if (musicTimer) return;
  nextT = ctx.currentTime + 0.1; step = 0;
  musicTimer = setInterval(() => {
    while (nextT < ctx.currentTime + 0.25) { playStep(step, nextT); nextT += 60 / tempo / 4; step++; }
  }, 60);
}
export function setMusicFast(fast) { tempo = fast ? 150 : 128; }
export function stopMusic() { clearInterval(musicTimer); musicTimer = null; }
function playStep(s, t) {
  const at = t - ctx.currentTime;
  const i = s % 16, bar = Math.floor(s / 16) % 4;
  // grosse caisse / caisse claire / charleston
  if (i % 4 === 0) tone(110, 0.16, { gain: 0.5, to: 40, at, dest: musicBus });
  if (i === 4 || i === 12) noise(0.12, { freq: 1800, q: 0.7, gain: 0.25, at, dest: musicBus });
  if (i % 2 === 1) noise(0.03, { type: 'highpass', freq: 7000, gain: 0.08, at, dest: musicBus });
  // basse
  const root = 45 + [0, 5, 7, 3][bar];
  if (i % 2 === 0) tone(midi(root + BASS[i]), 0.12, { type: 'sawtooth', gain: 0.1, at, dest: musicBus });
  // accords en contretemps
  if (i % 4 === 2) for (const n of CHORD[bar]) tone(midi(root + 24 + n), 0.09, { type: 'square', gain: 0.025, at, dest: musicBus });
}
