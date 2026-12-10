// Tous les sons sont synthétisés (aucun fichier) avec la Web Audio API.
// Les sons du monde (grondement, explosions) sont placés en 3D.

let ctx = null, master = null, noiseBuf = null;

export function initAudio() {
  if (ctx) return;
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = 0.8; master.connect(ctx.destination);
  const len = ctx.sampleRate * 2;
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  let b = 0;
  for (let i = 0; i < len; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = b * 6 + (Math.random() * 2 - 1) * 0.15; }
  startAmbience();
}

export const audioReady = () => !!ctx;

function noise(loop = false) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = loop; return s;
}

function panner(pos) {
  const p = ctx.createPanner();
  p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 12; p.rolloffFactor = 1.1; p.maxDistance = 2000;
  setPos(p, pos);
  return p;
}
function setPos(p, pos) {
  if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; }
  else p.setPosition(pos.x, pos.y, pos.z);
}

export function updateListener(camera) {
  if (!ctx) return;
  const l = ctx.listener;
  const p = camera.position;
  const f = camera.getWorldDirection(camera.userData._dir || (camera.userData._dir = camera.position.clone()));
  if (l.positionX) {
    l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z;
    l.forwardX.value = f.x; l.forwardY.value = f.y; l.forwardZ.value = f.z;
    l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
  } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
}

// Ambiance : vent dans les arbres + grillons
function startAmbience() {
  const n = noise(true);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
  const g = ctx.createGain(); g.gain.value = 0.05;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.08;
  const lg = ctx.createGain(); lg.gain.value = 0.03; lfo.connect(lg).connect(g.gain); lfo.start();
  n.connect(f).connect(g).connect(master); n.start();
  const chirp = () => {
    if (!ctx) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator(); o.frequency.value = 4200 + Math.random() * 600;
      const gg = ctx.createGain(); gg.gain.value = 0;
      gg.gain.setValueAtTime(0, t + i * 0.07); gg.gain.linearRampToValueAtTime(0.012, t + i * 0.07 + 0.01);
      gg.gain.linearRampToValueAtTime(0, t + i * 0.07 + 0.05);
      o.connect(gg).connect(master); o.start(t + i * 0.07); o.stop(t + i * 0.07 + 0.06);
    }
    setTimeout(chirp, 900 + Math.random() * 2500);
  };
  chirp();
}

// Explosion ou tir : le son arrive avec le retard de la vitesse du son (340 m/s)
export function boom(pos, listenerPos, { big = 1, delayed = true } = {}) {
  if (!ctx) return;
  const dist = pos.distanceTo(listenerPos);
  const t = ctx.currentTime + (delayed ? dist / 340 : 0);
  const p = panner(pos); p.refDistance = 40 * big; p.connect(master);
  const n = noise();
  const f = ctx.createBiquadFilter(); f.type = 'lowpass';
  f.frequency.setValueAtTime(2200, t); f.frequency.exponentialRampToValueAtTime(120, t + 1.8);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1.6 * big, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
  n.connect(f).connect(g).connect(p); n.start(t); n.stop(t + 3.3);
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(28, t + 0.8);
  const og = ctx.createGain(); og.gain.setValueAtTime(1.4 * big, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
  o.connect(og).connect(p); o.start(t); o.stop(t + 1.3);
}

export function clank(pos, pitch = 1) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const p = panner(pos); p.connect(master);
  const n = noise();
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800 * pitch; f.Q.value = 3;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
  n.connect(f).connect(g).connect(p); n.start(t); n.stop(t + 0.2);
  for (const fr of [620, 1490]) {
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = fr * pitch;
    const og = ctx.createGain(); og.gain.setValueAtTime(0.18, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.connect(og).connect(p); o.start(t); o.stop(t + 0.55);
  }
}

export function beep(freq = 880, dur = 0.12, vol = 0.15) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = freq;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
}

// Son en boucle dont on règle volume / hauteur à chaque image (moteur, engrenages…)
export class Loop {
  constructor(kind, pos = null) {
    this.kind = kind;
    if (!ctx) return;
    this.g = ctx.createGain(); this.g.gain.value = 0;
    let out = this.g;
    if (pos) { this.p = panner(pos); this.g.connect(this.p); this.p.connect(master); } else this.g.connect(master);
    this.f = ctx.createBiquadFilter(); this.f.type = 'lowpass'; this.f.connect(this.g);
    if (kind === 'engine') {
      this.o = ctx.createOscillator(); this.o.type = 'sawtooth'; this.o.frequency.value = 40;
      this.o2 = ctx.createOscillator(); this.o2.type = 'square'; this.o2.frequency.value = 20;
      const g2 = ctx.createGain(); g2.gain.value = 0.4; this.o2.connect(g2).connect(this.f);
      this.o.connect(this.f); this.o.start(); this.o2.start(); this.f.frequency.value = 600;
    } else if (kind === 'gears') {
      this.o = ctx.createOscillator(); this.o.type = 'sawtooth'; this.o.frequency.value = 90;
      const n = noise(true); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 2;
      const ng = ctx.createGain(); ng.gain.value = 0.25; n.connect(bp).connect(ng).connect(this.f); n.start();
      this.o.connect(this.f); this.o.start(); this.f.frequency.value = 1400;
    } else if (kind === 'growl') {
      // grondement : basse fréquence modulée + souffle
      this.o = ctx.createOscillator(); this.o.type = 'sawtooth'; this.o.frequency.value = 38;
      this.lfo = ctx.createOscillator(); this.lfo.frequency.value = 0.35;
      const lg = ctx.createGain(); lg.gain.value = 9; this.lfo.connect(lg).connect(this.o.frequency); this.lfo.start();
      const n = noise(true); const bp = ctx.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 220;
      const ng = ctx.createGain(); ng.gain.value = 0.9; n.connect(bp).connect(ng).connect(this.f); n.start();
      this.o.connect(this.f); this.o.start(); this.f.frequency.value = 260;
      if (this.p) { this.p.refDistance = 18; this.p.rolloffFactor = 1.4; }
    }
  }
  set(vol, freq = null, filter = null) {
    if (!this.g) return;
    const t = ctx.currentTime;
    this.g.gain.setTargetAtTime(vol, t, 0.08);
    if (freq != null && this.o) this.o.frequency.setTargetAtTime(freq, t, 0.08);
    if (freq != null && this.o2) this.o2.frequency.setTargetAtTime(freq / 2, t, 0.08);
    if (filter != null) this.f.frequency.setTargetAtTime(filter, t, 0.1);
  }
  move(pos) { if (this.p) setPos(this.p, pos); }
}

export function roar(pos) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const p = panner(pos); p.refDistance = 40; p.connect(master);
  const o = ctx.createOscillator(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(90, t); o.frequency.linearRampToValueAtTime(140, t + 0.4); o.frequency.exponentialRampToValueAtTime(45, t + 2.2);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(1.0, t + 0.15); g.gain.exponentialRampToValueAtTime(0.001, t + 2.4);
  o.connect(f).connect(g).connect(p); o.start(t); o.stop(t + 2.5);
  const n = noise(); const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 500; nf.Q.value = 0.8;
  const ng = ctx.createGain(); ng.gain.setValueAtTime(0.001, t); ng.gain.exponentialRampToValueAtTime(0.8, t + 0.2); ng.gain.exponentialRampToValueAtTime(0.001, t + 2.2);
  n.connect(nf).connect(ng).connect(p); n.start(t); n.stop(t + 2.3);
}
