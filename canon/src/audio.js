// Tous les sons sont synthétisés (aucun fichier) avec la Web Audio API.
// Les sons du monde (grondement, explosions) sont placés en 3D.

let ctx = null, master = null, noiseBuf = null, musicBus = null, voiceBus = null;
const VOL = { master: 0.8, music: 0.6, voice: 1 };

export function initAudio() {
  if (ctx) return;
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = VOL.master; master.connect(ctx.destination);
  musicBus = ctx.createGain(); musicBus.gain.value = VOL.music; musicBus.connect(master);
  voiceBus = ctx.createGain(); voiceBus.gain.value = VOL.voice; voiceBus.connect(ctx.destination);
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
    this.kind = kind; this.pos0 = pos;
    if (!ctx) return;
    this.build(pos);
  }
  build(pos) {
    const kind = this.kind;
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
    } else if (kind === 'water') {
      const n = noise(true); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.6;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.4; const lg = ctx.createGain(); lg.gain.value = 300; lfo.connect(lg).connect(bp.frequency); lfo.start();
      n.connect(bp).connect(this.f); n.start(); this.f.frequency.value = 3000;
      if (this.p) { this.p.refDistance = 8; this.p.rolloffFactor = 1.6; }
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
    if (!this.g) { if (!ctx || vol <= 0) return; this.build(this.pos0); }
    const t = ctx.currentTime;
    this.g.gain.setTargetAtTime(vol, t, 0.08);
    if (freq != null && this.o) this.o.frequency.setTargetAtTime(freq, t, 0.08);
    if (freq != null && this.o2) this.o2.frequency.setTargetAtTime(freq / 2, t, 0.08);
    if (filter != null) this.f.frequency.setTargetAtTime(filter, t, 0.1);
  }
  move(pos) { this.pos0 = pos ? pos.clone() : null; if (this.p) setPos(this.p, pos); }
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

export const audioCtx = () => ctx;
export function setVolumes(v) {
  Object.assign(VOL, v);
  if (!ctx) return;
  master.gain.value = VOL.master; musicBus.gain.value = VOL.music; voiceBus.gain.value = VOL.voice * Math.max(0.3, VOL.master);
}

// grésillement de radio (talkie-walkie) : souffle filtré + petit bip de fin
export function radioCrackle(dur = 0.35, vol = 0.12) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const n = noise(); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 1.2;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.02);
  for (let k = 0.05; k < dur; k += 0.05) g.gain.setValueAtTime(vol * (0.4 + Math.random() * 0.6), t + k);
  g.gain.linearRampToValueAtTime(0, t + dur);
  n.connect(bp).connect(g).connect(master); n.start(t, Math.random()); n.stop(t + dur + 0.05);
  const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 1250;
  const og = ctx.createGain(); og.gain.setValueAtTime(0, t + dur); og.gain.linearRampToValueAtTime(0.05, t + dur + 0.01); og.gain.linearRampToValueAtTime(0, t + dur + 0.09);
  o.connect(og).connect(master); o.start(t + dur); o.stop(t + dur + 0.1);
}

// Corde pincée (Karplus-Strong) : guitare / banjo du feu de camp
function pluckBuffer(freq, bright = 0.5, len = 2.2) {
  const sr = ctx.sampleRate, N = Math.round(sr / freq), total = Math.round(sr * len);
  const buf = ctx.createBuffer(1, total, sr); const d = buf.getChannelData(0);
  const ring = new Float32Array(N); for (let i = 0; i < N; i++) ring[i] = Math.random() * 2 - 1;
  let idx = 0; const damp = 0.4985 + bright * 0.0013;
  for (let i = 0; i < total; i++) {
    const a = ring[idx], b = ring[(idx + 1) % N];
    const v = (a + b) * damp; ring[idx] = v; d[i] = a; idx = (idx + 1) % N;
  }
  return buf;
}
const pluckCache = new Map();
function pluck(freq, when, vol, out, bright) {
  const k = Math.round(freq) + ':' + bright;
  if (!pluckCache.has(k)) pluckCache.set(k, pluckBuffer(freq, bright));
  const s = ctx.createBufferSource(); s.buffer = pluckCache.get(k);
  const g = ctx.createGain(); g.gain.value = vol;
  s.connect(g).connect(out); s.start(when);
}

// Musique douce façon feu de camp : arpèges de guitare + roulements de banjo.
// Elle vient du feu de camp (on l'entend en s'approchant) + un fond très léger partout.
const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
const CHORDS = [[52, 59, 64, 67, 71], [48, 55, 60, 64, 67], [43, 50, 55, 59, 62], [50, 57, 62, 66, 69]]; // Mi m, Do, Sol, Ré
export class Music {
  constructor(pos) {
    this.on = false; this.bar = 0; this.next = 0; this.global = 0.12;
    if (!ctx) return;
    this.local = ctx.createGain(); this.local.gain.value = 1;
    if (pos) { this.p = panner(pos); this.p.refDistance = 14; this.p.rolloffFactor = 1.3; this.local.connect(this.p).connect(musicBus); }
    this.everywhere = ctx.createGain(); this.everywhere.gain.value = this.global; this.everywhere.connect(musicBus);
    this.bus = ctx.createGain(); this.bus.connect(this.local); this.bus.connect(this.everywhere);
    this.on = true; this.next = ctx.currentTime + 0.5;
  }
  setGlobal(v) { if (this.everywhere) this.everywhere.gain.setTargetAtTime(v, ctx.currentTime, 1.5); }
  update() {
    if (!this.on) return;
    const now = ctx.currentTime;
    while (this.next < now + 1.0) {
      const ch = CHORDS[this.bar % 4], t0 = this.next, beat = 0.42;
      // guitare : basse + arpège
      const pattern = [0, 2, 3, 4, 3, 2, 1, 2];
      pattern.forEach((k, i) => pluck(NOTE(ch[k]), t0 + i * beat + (Math.random() - 0.5) * 0.02, i === 0 ? 0.5 : 0.28, this.bus, 0.3));
      // banjo : roulement aigu une mesure sur deux
      if (this.bar % 2 === 1) [4, 3, 2, 4, 3, 2, 4, 3].forEach((k, i) => pluck(NOTE(ch[k] + 12), t0 + i * beat / 2 + beat * 4, 0.12, this.bus, 0.9));
      this.bar++; this.next += beat * 8;
    }
  }
}

// Voix d'un joueur (WebRTC) : proche = spatialisée, talkie (V) = filtre radio partout
export function voiceChain(stream) {
  if (!ctx) return null;
  const src = ctx.createMediaStreamSource(stream);
  const near = ctx.createGain(); const p = ctx.createPanner();
  p.panningModel = 'HRTF'; p.distanceModel = 'linear'; p.refDistance = 2; p.maxDistance = 45; p.rolloffFactor = 1;
  src.connect(near).connect(p).connect(voiceBus);
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 500;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2800;
  const shaper = ctx.createWaveShaper(); const curve = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 3); } shaper.curve = curve;
  const radio = ctx.createGain(); radio.gain.value = 0;
  src.connect(hp).connect(lp).connect(shaper).connect(radio).connect(voiceBus);
  return {
    setPos(v) { setPos(p, v); },
    setRadio(on) { const t = ctx.currentTime; radio.gain.setTargetAtTime(on ? 0.9 : 0, t, 0.03); near.gain.setTargetAtTime(on ? 0.3 : 1, t, 0.03); },
    close() { try { src.disconnect(); } catch {} },
  };
}
