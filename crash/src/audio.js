// Sons fabriqués à la volée (WebAudio) : moteurs, klaxons, chocs, crissements, sonneries du labo.
let ctx = null, master = null, sfx = null, noiseBuf = null;
const engines = new Map();

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = 0.85; master.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; comp.connect(master);
  sfx = ctx.createGain(); sfx.connect(comp);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // bourdonnement du hangar (néons + ventilation)
  const hum = ctx.createOscillator(); hum.frequency.value = 100; const hg = ctx.createGain(); hg.gain.value = 0.012;
  hum.connect(hg); hg.connect(sfx); hum.start();
  const vent = ctx.createBufferSource(); vent.buffer = noiseBuf; vent.loop = true;
  const vf = ctx.createBiquadFilter(); vf.type = 'lowpass'; vf.frequency.value = 300; const vg = ctx.createGain(); vg.gain.value = 0.05;
  vent.connect(vf); vf.connect(vg); vg.connect(sfx); vent.start();
}
export const ready = () => !!ctx;

export function setListener(pos, fwd) {
  if (!ctx) return;
  const L = ctx.listener;
  if (L.positionX) {
    L.positionX.value = pos.x; L.positionY.value = pos.y; L.positionZ.value = pos.z;
    L.forwardX.value = fwd.x; L.forwardY.value = fwd.y; L.forwardZ.value = fwd.z;
    L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
  } else { L.setPosition(pos.x, pos.y, pos.z); L.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0); }
}

function panner(pos) {
  const p = ctx.createPanner();
  p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 4; p.rolloffFactor = 1.1;
  if (pos) setPos(p, pos);
  p.connect(sfx);
  return p;
}
function setPos(p, pos) { if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z); }

function noise(dur, { type = 'bandpass', freq = 1000, q = 1, gain = 0.5, attack = 0.003, sweep = null, at = 0, dest = sfx } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
function tone(freq, dur, { type = 'sine', gain = 0.3, to = null, at = 0, attack = 0.005, dest = sfx } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
}

// --- moteurs (un par voiture, spatialisé) ---
function makeEngine() {
  const p = panner();
  const o1 = ctx.createOscillator(); o1.type = 'sawtooth';
  const o2 = ctx.createOscillator(); o2.type = 'square';
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600; f.Q.value = 3;
  const g = ctx.createGain(); g.gain.value = 0;
  const g2 = ctx.createGain(); g2.gain.value = 0.35;
  o1.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(p);
  o1.start(); o2.start();
  // klaxon (deux notes)
  const h1 = ctx.createOscillator(); h1.type = 'square'; h1.frequency.value = 392;
  const h2 = ctx.createOscillator(); h2.type = 'square'; h2.frequency.value = 494;
  const hf = ctx.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = 900; hf.Q.value = 0.8;
  const hg = ctx.createGain(); hg.gain.value = 0;
  h1.connect(hf); h2.connect(hf); hf.connect(hg); hg.connect(p); h1.start(); h2.start();
  // crissement des pneus
  const sk = ctx.createBufferSource(); sk.buffer = noiseBuf; sk.loop = true;
  const skf = ctx.createBiquadFilter(); skf.type = 'bandpass'; skf.frequency.value = 2200; skf.Q.value = 6;
  const skg = ctx.createGain(); skg.gain.value = 0;
  sk.connect(skf); skf.connect(skg); skg.connect(p); sk.start();
  return { p, o1, o2, f, g, hg, skg, crankT: 0 };
}

// car : { id, pos, speed, th, horn, slip, dead }
export function engine(car, dt) {
  if (!ctx) return;
  let e = engines.get(car.id);
  if (!e) { e = makeEngine(); engines.set(car.id, e); }
  setPos(e.p, car.pos);
  const t = ctx.currentTime;
  if (car.dead) {
    e.g.gain.setTargetAtTime(0, t, 0.05);
    // démarreur qui tousse quand on appuie sur l'accélérateur
    if (car.th) { e.crankT -= dt; if (e.crankT < 0) { e.crankT = 0.16; tone(55 + Math.random() * 10, 0.12, { type: 'sawtooth', gain: 0.12, dest: e.p }); noise(0.1, { freq: 500, gain: 0.08, dest: e.p }); } }
  } else {
    const v = Math.abs(car.speed);
    // boîte de vitesses imaginaire : le régime monte puis redescend à chaque rapport
    const gears = [0, 4, 8, 12.5, 17, 30];
    let gi = 0; while (gi < gears.length - 2 && v > gears[gi + 1]) gi++;
    const k = (v - gears[gi]) / (gears[gi + 1] - gears[gi]);
    const rpm = 0.18 + Math.min(1, k) * 0.7 + (car.th ? 0.12 : 0);
    const f0 = 32 + rpm * 95;
    e.o1.frequency.setTargetAtTime(f0, t, 0.05); e.o2.frequency.setTargetAtTime(f0 * 0.5, t, 0.05);
    e.f.frequency.setTargetAtTime(350 + rpm * 1400 + (car.th ? 500 : 0), t, 0.05);
    e.g.gain.setTargetAtTime(0.06 + (car.th ? 0.1 : 0.02) + rpm * 0.05, t, 0.06);
  }
  e.hg.gain.setTargetAtTime(car.horn ? 0.16 : 0, t, 0.015);
  e.skg.gain.setTargetAtTime(Math.min(0.25, Math.max(0, car.slip - 2.5) * 0.05), t, 0.05);
}
export function stopEngines() {
  for (const e of engines.values()) { e.g.gain.value = 0; e.hg.gain.value = 0; e.skg.gain.value = 0; try { e.p.disconnect(); } catch {} }
  engines.clear();
}

// --- bruitages ---
export function crash(pos, power) {
  if (!ctx) return;
  const p = panner(pos);
  const k = Math.min(1, power / 12);
  tone(80 + Math.random() * 30, 0.3, { gain: 0.25 + k * 0.4, to: 40, dest: p });
  noise(0.25 + k * 0.4, { type: 'highpass', freq: 1800, gain: 0.12 + k * 0.35, dest: p });
  noise(0.4, { type: 'bandpass', freq: 400 + Math.random() * 300, q: 2, gain: 0.2 + k * 0.3, dest: p });
  // tôle qui vibre
  if (k > 0.4) tone(320 + Math.random() * 200, 0.6, { type: 'triangle', gain: 0.06, to: 260, dest: p });
}
export const thud = (pos) => { if (!ctx) return; const p = panner(pos); tone(110, 0.15, { gain: 0.3, to: 55, dest: p }); noise(0.12, { type: 'lowpass', freq: 600, gain: 0.25, dest: p }); };
export const door = (pos) => { if (!ctx) return; const p = panner(pos); tone(140, 0.08, { gain: 0.3, to: 70, dest: p }); noise(0.07, { type: 'bandpass', freq: 1200, gain: 0.2, dest: p }); };
export const step = () => noise(0.06, { type: 'bandpass', freq: 900 + Math.random() * 300, q: 2, gain: 0.05 });
export const jump = () => noise(0.12, { type: 'bandpass', freq: 600, gain: 0.05 });
export const flashPop = () => { noise(0.08, { type: 'highpass', freq: 3000, gain: 0.25 }); tone(2400, 0.25, { gain: 0.04, to: 5000, at: 0.02 }); };
export const carIn = () => { [0, 4, 7, 12].forEach((n, i) => tone(523 * 2 ** (n / 12), 0.5, { type: 'triangle', gain: 0.18, at: i * 0.09 })); };
export const success = () => { [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => tone(392 * 2 ** (n / 12), 0.6, { type: 'triangle', gain: 0.16, at: i * 0.08 })); };
export const fail = () => { tone(140, 0.9, { type: 'sawtooth', gain: 0.2 }); tone(147, 0.9, { type: 'sawtooth', gain: 0.18 }); };
export const beep = (hi = false) => tone(hi ? 1320 : 880, hi ? 0.5 : 0.15, { type: 'square', gain: 0.1 });
export const evaBip = () => { tone(1500, 0.06, { gain: 0.08 }); tone(1900, 0.08, { gain: 0.08, at: 0.07 }); };
export const alarm = () => { for (let i = 0; i < 3; i++) { tone(700, 0.18, { type: 'square', gain: 0.07, at: i * 0.4 }); tone(500, 0.18, { type: 'square', gain: 0.07, at: i * 0.4 + 0.2 }); } };
export const whoosh = () => noise(0.6, { type: 'bandpass', freq: 400, sweep: 2500, gain: 0.15 });

// laser du plafond (zone interdite)
export const laser = () => { tone(1800, 0.5, { type: 'sawtooth', gain: 0.18, to: 300 }); tone(90, 0.6, { type: 'square', gain: 0.15 }); noise(0.7, { type: 'highpass', freq: 2500, gain: 0.25 }); };
