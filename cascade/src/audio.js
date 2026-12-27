// Sons fabriqués à la volée (WebAudio) : moteurs, klaxons, chocs, crissements, sonneries du labo.
let ctx = null, master = null, sfx = null, noiseBuf = null, volBruits = null;
const engines = new Map();

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  // « balanced » : une réserve de son un peu plus grande, pour que la musique ne décroche pas quand l'ordinateur est chargé
  ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'balanced' });
  // les bruitages ne dépassent jamais PLAFOND, quel que soit leur nombre : avec la musique (0.32 au plus) la somme reste sous 1, donc rien ne sature
  const plafond = ctx.createWaveShaper(); plafond.curve = courbePlafond(); volBruits = ctx.createGain(); volBruits.gain.value = getSfxVolume(); plafond.connect(volBruits); volBruits.connect(ctx.destination);
  const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -10; lim.knee.value = 4; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
  const rattrape = ctx.createGain(); rattrape.gain.value = 0.52; lim.connect(rattrape); rattrape.connect(plafond); // annule le gain que le navigateur ajoute tout seul au limiteur
  master = ctx.createGain(); master.gain.value = 0.85; master.connect(lim);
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

const PLAFOND = 0.66;
// droite jusqu'à 70 % du plafond, puis arrondie : jamais de coupure nette
function courbePlafond() {
  const n = 2049, c = new Float32Array(n), d = PLAFOND * 0.7, r = PLAFOND - d;
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x); c[i] = Math.sign(x) * (a < d ? a : d + r * Math.tanh((a - d) / r)); }
  return c;
}
// le nombre de sons joués en même temps est limité : à plusieurs, chaque roche cassée en lançait une trentaine et le son décrochait.
// Au-delà de VOIX on saute les petits sons (gravillons), au-delà de VOIX_MAX on saute tout.
const VOIX = 40, VOIX_MAX = 80;
let voix = [];
function place(fin, gain, dur) {
  const t = ctx.currentTime;
  if (voix.length >= VOIX) voix = voix.filter((v) => v > t);
  if (voix.length >= VOIX_MAX || (voix.length >= VOIX && gain < 0.15 && dur < 1)) return false;
  voix.push(fin); return true;
}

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
  const t = ctx.currentTime + at; if (!place(t + dur, gain, dur)) return;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
function tone(freq, dur, { type = 'sine', gain = 0.3, to = null, at = 0, attack = 0.005, dest = sfx } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + at; if (!place(t + dur, gain, dur)) return;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
}

// --- moteurs (un par véhicule, spatialisé) ---
// Le son suit le vrai régime du moteur simulé (tr/min), le rapport engagé et la charge (accélérateur) :
// une onde riche en harmoniques à la fréquence d'allumage, un grondement à mi-fréquence, le souffle de
// l'échappement (bruit filtré), une pulsation des cylindres, des « pops » au lever de pied et un trou au
// passage de rapport. Engins : chariot électrique (sifflement) et grue diesel (gros grondement lent).
let engineWave = null;
function waveFor() {
  if (engineWave) return engineWave;
  const n = 24, re = new Float32Array(n), im = new Float32Array(n);
  const amp = [0, 1, 0.7, 0.55, 0.62, 0.3, 0.38, 0.18, 0.26, 0.12, 0.15, 0.08, 0.1, 0.05, 0.06, 0.04, 0.04, 0.03, 0.03, 0.02, 0.02, 0.015, 0.01, 0.01];
  for (let i = 1; i < n; i++) { const ph = (i * 2.399) % (Math.PI * 2); re[i] = amp[i] * Math.cos(ph); im[i] = amp[i] * Math.sin(ph); }
  return (engineWave = ctx.createPeriodicWave(re, im));
}
function distCurve(k) {
  const c = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const x = (i / 255) * 2 - 1; c[i] = ((1 + k) * x) / (1 + k * Math.abs(x)); }
  return c;
}
function makeEngine(kind) {
  const p = panner();
  const out = ctx.createGain(); out.gain.value = 0; out.connect(p);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 800; lp.Q.value = 1.4; lp.connect(out);
  // pulsation des cylindres (modulation d'amplitude)
  const pulse = ctx.createGain(); pulse.gain.value = 1; pulse.connect(lp);
  const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 15;
  const lfoDepth = ctx.createGain(); lfoDepth.gain.value = 0.25; lfo.connect(lfoDepth); lfoDepth.connect(pulse.gain); lfo.start();
  // onde du moteur, propre + saturée (la saturation monte avec la charge)
  const osc = ctx.createOscillator(); osc.setPeriodicWave(waveFor());
  const clean = ctx.createGain(); clean.gain.value = 0.5;
  const shaper = ctx.createWaveShaper(); shaper.curve = distCurve(kind === 'grue' ? 6 : 3.5); shaper.oversample = '2x';
  const dirty = ctx.createGain(); dirty.gain.value = 0;
  osc.connect(clean); clean.connect(pulse); osc.connect(shaper); shaper.connect(dirty); dirty.connect(pulse); osc.start();
  // grondement du vilebrequin (demi-fréquence)
  const sub = ctx.createOscillator(); sub.type = 'triangle';
  const subG = ctx.createGain(); subG.gain.value = 0.45; sub.connect(subG); subG.connect(pulse); sub.start();
  // échappement : souffle filtré qui suit le régime
  const ex = ctx.createBufferSource(); ex.buffer = noiseBuf; ex.loop = true;
  const exF = ctx.createBiquadFilter(); exF.type = 'bandpass'; exF.frequency.value = 200; exF.Q.value = 1.3;
  const exG = ctx.createGain(); exG.gain.value = 0;
  ex.connect(exF); exF.connect(exG); exG.connect(out); ex.start(0, Math.random());
  // sifflement (moteur électrique du chariot, turbo léger sur les voitures)
  const whine = ctx.createOscillator(); whine.type = 'sine';
  const whineG = ctx.createGain(); whineG.gain.value = 0; whine.connect(whineG); whineG.connect(p); whine.start();
  // klaxon (deux notes)
  const h1 = ctx.createOscillator(); h1.type = 'square'; h1.frequency.value = kind === 'car' ? 392 : 233;
  const h2 = ctx.createOscillator(); h2.type = 'square'; h2.frequency.value = kind === 'car' ? 494 : 294;
  const hf = ctx.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = 900; hf.Q.value = 0.8;
  const hg = ctx.createGain(); hg.gain.value = 0;
  h1.connect(hf); h2.connect(hf); hf.connect(hg); hg.connect(p); h1.start(); h2.start();
  // crissement des pneus
  const sk = ctx.createBufferSource(); sk.buffer = noiseBuf; sk.loop = true;
  const skf = ctx.createBiquadFilter(); skf.type = 'bandpass'; skf.frequency.value = 1900; skf.Q.value = 5;
  const skf2 = ctx.createBiquadFilter(); skf2.type = 'peaking'; skf2.frequency.value = 3100; skf2.gain.value = 9; skf2.Q.value = 6;
  const skg = ctx.createGain(); skg.gain.value = 0;
  sk.connect(skf); skf.connect(skf2); skf2.connect(skg); skg.connect(p); sk.start();
  return { srcs: [lfo, osc, sub, ex, whine, h1, h2, sk], kind, p, out, lp, lfo, lfoDepth, osc, clean, dirty, sub, subG, exF, exG, whine, whineG, hg, skg, skf, crankT: 0, gear: 1, popT: 0, prevThr: 0, offT: 0, limT: 0 };
}

// car : { id, pos, speed, rpm, gear, thr, horn, skid, dead, kind, dmg }
export function engine(car, dt) {
  if (!ctx) return;
  let e = engines.get(car.id);
  if (!e) { e = makeEngine(car.kind || 'car'); engines.set(car.id, e); }
  setPos(e.p, car.pos);
  const t = ctx.currentTime;
  const thr = Math.min(1, Math.abs(car.thr || 0));
  const set = (param, v, tc = 0.03) => param.setTargetAtTime(v, t, tc);
  if (car.dead) {
    set(e.out.gain, 0, 0.05); set(e.whineG.gain, 0, 0.05);
    if (car.th) { e.crankT -= dt; if (e.crankT < 0) { e.crankT = 0.16; tone(55 + Math.random() * 10, 0.12, { type: 'sawtooth', gain: 0.12, dest: e.p }); noise(0.1, { freq: 500, gain: 0.08, dest: e.p }); } }
  } else if (e.kind === 'chariot') {
    // chariot électrique : sifflement qui monte avec la vitesse, petit bourdonnement, pompe hydraulique
    const k = Math.min(1, (car.rpm || 0) / 7000);
    set(e.whine.frequency, 180 + k * 1400); set(e.whineG.gain, 0.012 + k * 0.05 + thr * 0.03);
    set(e.osc.frequency, 50); set(e.sub.frequency, 25); set(e.lp.frequency, 300);
    set(e.out.gain, 0.03 + (car.lifting ? 0.08 : 0), 0.08); set(e.dirty.gain, car.lifting ? 0.4 : 0);
    set(e.exG.gain, car.lifting ? 0.05 : 0); set(e.exF.frequency, 900);
  } else {
    let rpm = car.rpm || 900;
    let fire;
    if (e.kind === 'grue') { rpm = 650 + Math.min(1, rpm / 5000) * 1300 + thr * 350; fire = rpm / 20; } // diesel 6 cylindres
    else fire = rpm / 30; // 4 cylindres 4 temps
    const k = Math.min(1, Math.max(0, (rpm - 800) / 6400));
    // passage de rapport : courte coupure + petit claquement
    if (car.gear !== e.gear) {
      if (car.gear > e.gear && e.kind === 'car') { e.out.gain.cancelScheduledValues(t); e.out.gain.setTargetAtTime(0.03, t, 0.01); noise(0.05, { type: 'lowpass', freq: 700, gain: 0.12, dest: e.p }); }
      e.gear = car.gear;
    }
    set(e.osc.frequency, fire, 0.02); set(e.sub.frequency, fire / 2, 0.02); set(e.lfo.frequency, fire / 2, 0.02);
    set(e.lfoDepth.gain, 0.35 - k * 0.25);
    set(e.lp.frequency, 260 + k * 2200 + thr * 1600 + (e.kind === 'grue' ? -100 : 0), 0.04);
    set(e.clean.gain, 0.55 - thr * 0.2); set(e.dirty.gain, 0.05 + thr * 0.45 * (0.5 + k));
    set(e.exF.frequency, fire * 2.5 + 120); set(e.exG.gain, (0.02 + thr * 0.09) * (0.6 + k));
    set(e.whine.frequency, rpm / 6); set(e.whineG.gain, e.kind === 'car' ? thr * k * 0.012 : 0);
    let vol = (e.kind === 'grue' ? 0.12 : 0.07) + thr * 0.09 + k * 0.05;
    // rupteur : ça bégaie
    if (rpm > 6750 && thr > 0.5) { e.limT -= dt; if (e.limT < 0) { e.limT = 0.06; vol *= 0.3; } }
    if (car.gear === e.gear) set(e.out.gain, vol, 0.04);
    // pétarades au lever de pied à haut régime
    if (e.prevThr > 0.6 && thr < 0.1 && rpm > 3500) e.offT = 0.6;
    e.prevThr = thr; e.offT -= dt;
    if (e.offT > 0 && e.kind === 'car') { e.popT -= dt; if (e.popT < 0) { e.popT = 0.05 + Math.random() * 0.12; if (Math.random() < 0.6) noise(0.04, { type: 'lowpass', freq: 500 + Math.random() * 600, gain: 0.18, dest: e.p }); } }
    // moteur cabossé : il tousse
    if ((car.dmg || 0) > 0.5 && Math.random() < dt * 3 * car.dmg) noise(0.07, { type: 'bandpass', freq: 250, gain: 0.12, dest: e.p });
  }
  e.hg.gain.setTargetAtTime(car.horn ? 0.16 : 0, t, 0.015);
  const sk = Math.max(0, (car.skid || 0) - 1.2);
  e.skg.gain.setTargetAtTime(Math.min(0.22, sk * 0.04), t, 0.05);
  e.skf.frequency.setTargetAtTime(1500 + Math.min(1, sk / 6) * 900, t, 0.05);
}
// libère le son d'un véhicule lointain (beaucoup de voitures dans la salle)
export function releaseEngine(id) {
  const e = engines.get(id); if (!e) return;
  try { e.p.disconnect(); } catch {}
  for (const s of e.srcs) { try { s.stop(); } catch {} }
  engines.delete(id);
}
export function stopEngines() {
  for (const e of engines.values()) { e.out.gain.value = 0; e.whineG.gain.value = 0; e.hg.gain.value = 0; e.skg.gain.value = 0; try { e.p.disconnect(); } catch {} for (const s of e.srcs) { try { s.stop(); } catch {} } }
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
export const sniper = () => { noise(0.25, { type: 'highpass', freq: 1500, gain: 0.5 }); tone(140, 0.3, { type: 'square', gain: 0.2, to: 40 }); };
export const pssh = (pos) => { if (!ctx) return; noise(1.1, { type: 'highpass', freq: 3500, gain: 0.2, dest: panner(pos) }); };
export const iem = () => { for (let i = 0; i < 4; i++) tone(220 + i * 40, 0.12, { type: 'square', gain: 0.12, at: i * 0.07, to: 110 }); noise(0.4, { type: 'bandpass', freq: 3000, gain: 0.15 }); };
export const whoosh = () => noise(0.6, { type: 'bandpass', freq: 400, sweep: 2500, gain: 0.15 });

// laser du plafond (zone interdite)
export const laser = () => { tone(1800, 0.5, { type: 'sawtooth', gain: 0.18, to: 300 }); tone(90, 0.6, { type: 'square', gain: 0.15 }); noise(0.7, { type: 'highpass', freq: 2500, gain: 0.25 }); };

// --- mode Tank ---
// coup de feu d'un policier (plus étouffé de loin)
export function gunshot(pos, dist = 20) {
  if (!ctx) return;
  const p = panner(pos);
  const far = Math.min(1, dist / 80);
  noise(0.09, { type: 'bandpass', freq: 2200 - far * 1400, q: 0.8, gain: 0.5 - far * 0.3, dest: p });
  tone(160, 0.08, { type: 'square', gain: 0.12, to: 60, dest: p });
}
// le canon du char : énorme
export function cannon(pos) {
  if (!ctx) return;
  noise(1.2, { type: 'lowpass', freq: 900, sweep: 120, gain: 0.9, attack: 0.002 });
  tone(70, 0.9, { type: 'sine', gain: 0.6, to: 30 });
  noise(0.15, { type: 'highpass', freq: 2500, gain: 0.4 });
}
// la mitrailleuse (un coup)
export function mgShot() { if (!ctx) return; noise(0.05, { type: 'bandpass', freq: 1500, q: 0.7, gain: 0.32 }); tone(120, 0.04, { type: 'square', gain: 0.1, to: 70 }); }
// balle qui tape sur le blindage
export function ting(pos) { if (!ctx) return; const p = panner(pos); tone(1700 + Math.random() * 900, 0.12, { type: 'triangle', gain: 0.12, dest: p }); noise(0.03, { type: 'highpass', freq: 4000, gain: 0.12, dest: p }); }
// clé à molette du mécano
export function wrench() { if (!ctx) return; tone(900 + Math.random() * 300, 0.05, { type: 'square', gain: 0.05 }); noise(0.04, { type: 'bandpass', freq: 3000, gain: 0.08 }); }
// sirènes de police (« pin-pon ») : volume selon la voiture la plus proche et le nombre de voitures
let sirenN = null;
export function siren(dist, count, dt) {
  if (!ctx) return;
  if (!sirenN) {
    const g = ctx.createGain(); g.gain.value = 0; g.connect(sfx);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2400; f.connect(g);
    const o1 = ctx.createOscillator(); o1.type = 'square'; const g1 = ctx.createGain(); g1.gain.value = 0.5; o1.connect(g1); g1.connect(f); o1.start();
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; const g2 = ctx.createGain(); g2.gain.value = 0.35; o2.connect(g2); g2.connect(f); o2.start();
    sirenN = { g, o1, o2, f };
  }
  const t = performance.now() / 1000;
  const want = count ? Math.min(0.06, 0.012 + count * 0.0006) * Math.max(0.15, 1 - dist / 120) : 0;
  sirenN.g.gain.value += (want - sirenN.g.gain.value) * Math.min(1, dt * 3);
  sirenN.o1.frequency.value = Math.floor(t / 0.55) % 2 ? 435 : 580;
  sirenN.o2.frequency.value = Math.floor(t / 0.55 + 0.4) % 2 ? 440 : 588; // une deuxième sirène un peu décalée
  sirenN.f.frequency.value = 1400 + Math.max(0, 1 - dist / 60) * 1600;
}
export function stopSiren() { if (sirenN) sirenN.g.gain.value = 0; }

// --- Rocher à fossiles : le marteau, les cailloux, les pépites, la caisse ---
// Un coup de marteau = 5 couches : le « clac » sec (attaque), le choc sourd (grave qui descend),
// le corps de la pierre (bruit filtré), un petit « ting » métallique si la roche est dure,
// puis la pluie de petits cailloux qui retombent (des tics aigus, au hasard, pendant ½ seconde).
export function rockHit(pos, pw = 1, hard = 1, combo = 0) {
  if (!ctx) return;
  const p = panner(pos), k = 1 + Math.min(0.4, combo * 0.03), j = (0.92 + Math.random() * 0.16) * k;
  noise(0.035, { type: 'highpass', freq: 2600 * j, gain: 0.55 * (0.5 + pw * 0.5), attack: 0.001, dest: p });
  tone(3400 * j, 0.012, { type: 'square', gain: 0.08, attack: 0.001, dest: p });
  tone((150 + 40 * (1 - pw)) * j, 0.12 + pw * 0.16, { gain: 0.35 + pw * 0.5, to: 42, attack: 0.002, dest: p });
  noise(0.1 + pw * 0.1, { type: 'bandpass', freq: (700 + hard * 250) * j, q: 1.3, gain: 0.32 + pw * 0.35, attack: 0.002, sweep: 300, dest: p });
  if (hard > 1.4) { tone(2100 * j, 0.09, { type: 'triangle', gain: 0.12, dest: p }); tone(3150 * j, 0.06, { type: 'triangle', gain: 0.06, dest: p }); }
  if (pw > 0.85) noise(0.45, { type: 'lowpass', freq: 260, gain: 0.35, attack: 0.004, dest: p }); // le gros coup chargé fait trembler le sol
  const n = 3 + Math.round(pw * 9);
  for (let i = 0; i < n; i++) {
    const at = 0.04 + Math.random() * (0.25 + pw * 0.35);
    noise(0.012 + Math.random() * 0.02, { type: 'bandpass', freq: 2500 + Math.random() * 4500, q: 3, gain: 0.05 + Math.random() * 0.08, at, attack: 0.001, dest: p });
  }
}
// un petit morceau qui rebondit sur le sol (plus il est gros et rapide, plus c'est grave et fort)
export function pebble(pos, size = 0.05, v = 3) {
  if (!ctx) return;
  const p = panner(pos), f = 2600 / (0.4 + size * 12) * (0.85 + Math.random() * 0.3);
  noise(0.018, { type: 'bandpass', freq: f * 1.6, q: 4, gain: Math.min(0.2, 0.025 * v), attack: 0.001, dest: p });
  tone(f, 0.025, { type: 'triangle', gain: Math.min(0.08, 0.012 * v), attack: 0.001, dest: p });
}
// la pioche (côté pointu) : un « tic » précis et clair
export function pick(pos) {
  if (!ctx) return;
  const p = panner(pos), j = 0.9 + Math.random() * 0.2;
  noise(0.025, { type: 'highpass', freq: 4200 * j, gain: 0.3, attack: 0.001, dest: p });
  tone(2600 * j, 0.05, { type: 'triangle', gain: 0.1, attack: 0.001, dest: p });
  tone(240 * j, 0.05, { gain: 0.15, to: 120, dest: p });
}
// coup dans le vide
export const swish = (pw = 1) => noise(0.12 + pw * 0.08, { type: 'bandpass', freq: 350, sweep: 1800 + pw * 1500, q: 1.5, gain: 0.08 + pw * 0.1, attack: 0.02 });
// on charge le coup : un son qui monte (géré en continu)
let chg = null;
export function charge(k) {
  if (!ctx) return;
  if (k <= 0) { if (chg) { const t = ctx.currentTime; chg.g.gain.setTargetAtTime(0, t, 0.02); const c = chg; setTimeout(() => { try { c.o.stop(); c.n.stop(); } catch {} }, 200); chg = null; } return; }
  if (!chg) {
    const o = ctx.createOscillator(); o.type = 'triangle';
    const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 4;
    const g = ctx.createGain(); g.gain.value = 0;
    const og = ctx.createGain(); og.gain.value = 0.25;
    o.connect(og); og.connect(g); n.connect(f); f.connect(g); g.connect(sfx); o.start(); n.start(0, Math.random());
    chg = { o, n, f, g, full: false };
  }
  const t = ctx.currentTime;
  chg.o.frequency.setTargetAtTime(160 + k * 420, t, 0.03);
  chg.f.frequency.setTargetAtTime(500 + k * 2500, t, 0.03);
  chg.g.gain.setTargetAtTime(0.02 + k * 0.07, t, 0.03);
  if (k >= 1 && !chg.full) { chg.full = true; tone(2400, 0.25, { type: 'triangle', gain: 0.12 }); tone(3600, 0.2, { type: 'sine', gain: 0.06, at: 0.03 }); }
}
// une pépite qui saute : « ding » cristallin (plus aigu pour les pierres précieuses)
export function gem(pos, rare = 0) {
  if (!ctx) return;
  const p = pos ? panner(pos) : sfx, b = [1568, 1760, 2093, 2349][rare % 4] * (0.98 + Math.random() * 0.04);
  tone(b, 0.5, { gain: 0.14, attack: 0.002, dest: p }); tone(b * 2.01, 0.3, { gain: 0.05, attack: 0.002, dest: p }); tone(b * 1.5, 0.35, { type: 'triangle', gain: 0.06, at: 0.06, dest: p });
}
// on a tapé sur le fossile : « toc » creux + craquement inquiétant
export function fossilTock(pos) { // os / céramique : creux et résonnant
  if (!ctx) return;
  const p = panner(pos), v = 0.95 + Math.random() * 0.1;
  tone(610 * v, 0.22, { type: 'triangle', gain: 0.28, to: 560 * v, attack: 0.001, dest: p });
  tone(1530 * v, 0.16, { type: 'sine', gain: 0.1, attack: 0.001, dest: p });
  tone(2290 * v, 0.1, { type: 'sine', gain: 0.05, attack: 0.001, dest: p });
  noise(0.03, { type: 'bandpass', freq: 900, q: 4, gain: 0.25, attack: 0.001, dest: p });
}
export function fossilBreak(pos) {
  if (!ctx) return;
  const p = panner(pos);
  for (let i = 0; i < 9; i++) noise(0.05, { type: 'bandpass', freq: 1200 + Math.random() * 3000, q: 2, gain: 0.25, at: i * 0.035, dest: p });
  [0, -3, -7].forEach((n, i) => tone(330 * 2 ** (n / 12), 0.35, { type: 'sawtooth', gain: 0.06, at: 0.2 + i * 0.18 }));
}
// un fossile apparaît / est déterré
export const reveal = () => { [0, 7, 12].forEach((n, i) => tone(880 * 2 ** (n / 12), 0.4, { type: 'sine', gain: 0.08, at: i * 0.07 })); };
export const freed = () => { [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => { tone(659 * 2 ** (n / 12), 0.7, { type: 'triangle', gain: 0.12, at: i * 0.06 }); tone(1318 * 2 ** (n / 12), 0.4, { gain: 0.04, at: i * 0.06 + 0.02 }); }); };
// la caisse : tampon de l'expert puis « ka-tching »
export function cash(big = false) {
  if (!ctx) return;
  tone(90, 0.12, { gain: 0.4, to: 50 }); noise(0.08, { type: 'lowpass', freq: 900, gain: 0.35 });
  noise(0.05, { type: 'highpass', freq: 3500, gain: 0.3, at: 0.32 });
  tone(1975, 0.6, { type: 'triangle', gain: 0.14, at: 0.34 }); tone(2637, 0.7, { type: 'triangle', gain: 0.12, at: 0.4 });
  for (let i = 0; i < (big ? 14 : 7); i++) tone(3000 + Math.random() * 2500, 0.08, { type: 'sine', gain: 0.05, at: 0.45 + Math.random() * 0.5 });
}
export const buy = () => { tone(523, 0.1, { type: 'square', gain: 0.08 }); tone(784, 0.12, { type: 'square', gain: 0.08, at: 0.08 }); tone(1046, 0.3, { type: 'square', gain: 0.08, at: 0.16 }); };
export const nope = () => { tone(180, 0.18, { type: 'square', gain: 0.08 }); tone(150, 0.22, { type: 'square', gain: 0.08, at: 0.14 }); };
// la pince : grincement du câble, chaîne qui tinte quand le rocher bouge
export function chain(pos, pw = 1) {
  if (!ctx) return;
  const p = panner(pos);
  for (let i = 0; i < 3 + pw * 4; i++) { const f = 1800 + Math.random() * 2600; tone(f, 0.05, { type: 'square', gain: 0.015 + pw * 0.02, at: 0.02 + Math.random() * 0.35, attack: 0.001, dest: p }); }
}
export function winch(pos, dur = 3, up = false) {
  if (!ctx) return;
  const p = panner(pos);
  tone(up ? 70 : 110, dur, { type: 'sawtooth', gain: 0.06, to: up ? 110 : 70, attack: 0.2, dest: p });
  noise(dur, { type: 'bandpass', freq: 500, q: 3, gain: 0.05, attack: 0.2, dest: p });
}
export function clawOpen(pos) { if (!ctx) return; const p = panner(pos); tone(220, 0.4, { type: 'sawtooth', gain: 0.08, to: 120, dest: p }); noise(0.25, { type: 'highpass', freq: 2000, gain: 0.12, at: 0.3, dest: p }); }
// le reste du rocher tombe et éclate au sol
export function shatter(pos) {
  if (!ctx) return;
  const p = panner(pos);
  tone(75, 0.9, { gain: 0.8, to: 28, attack: 0.002, dest: p });
  noise(1.3, { type: 'lowpass', freq: 500, gain: 0.6, attack: 0.002, dest: p });
  noise(0.4, { type: 'bandpass', freq: 1500, gain: 0.4, attack: 0.002, dest: p });
  for (let i = 0; i < 40; i++) noise(0.015 + Math.random() * 0.03, { type: 'bandpass', freq: 2000 + Math.random() * 5000, q: 3, gain: 0.04 + Math.random() * 0.1, at: 0.05 + Math.random() * 1.4, attack: 0.001, dest: p });
}

// ---------- un son par matière (rocher à fossiles) ----------
// snd : 0 terre/argile « thud » sourd + crissement de sable, 1 grès « clack » sec, 2 ardoise « tink » cristallin.
// tension (0 à 1) : plus la roche est près de casser, plus ça monte. Chaque coup varie un peu (0.9 à 1.15).
export function matHit(pos, snd = 0, tension = 0, combo = 0) {
  if (!ctx) return;
  const p = panner(pos), v = 0.9 + Math.random() * 0.25, k = v * (1 + tension * 0.35) * (1 + Math.min(0.2, combo * 0.02));
  tone(3200 * k, 0.01, { type: 'square', gain: 0.06, attack: 0.001, dest: p }); // le contact du métal
  if (snd === 0) {
    tone(95 * k, 0.16, { gain: 0.6, to: 45, attack: 0.002, dest: p });
    noise(0.12, { type: 'lowpass', freq: 600 * k, gain: 0.5, attack: 0.002, dest: p });
    noise(0.22, { type: 'highpass', freq: 3500, gain: 0.08, at: 0.03, attack: 0.02, dest: p }); // crissement de sable
  } else if (snd === 1) {
    noise(0.03, { type: 'bandpass', freq: 1700 * k, q: 2.5, gain: 0.7, attack: 0.001, dest: p });
    tone(520 * k, 0.05, { type: 'triangle', gain: 0.25, to: 380 * k, attack: 0.001, dest: p });
    tone(140 * k, 0.09, { gain: 0.35, to: 70, attack: 0.002, dest: p });
  } else {
    noise(0.02, { type: 'highpass', freq: 4500 * k, gain: 0.45, attack: 0.001, dest: p });
    [1, 2.76, 5.4].forEach((m, i) => tone(1250 * k * m, 0.35 - i * 0.08, { type: 'sine', gain: 0.14 / (i + 1), attack: 0.001, dest: p })); // résonance minérale
    tone(180 * k, 0.07, { gain: 0.3, to: 90, attack: 0.002, dest: p });
  }
}
// rupture : « CRACK » sec puis cascade de gravillons
export function crack(pos, snd = 0, n = 1) {
  if (!ctx) return;
  const p = panner(pos), v = 0.9 + Math.random() * 0.25;
  noise(0.05, { type: 'bandpass', freq: (snd === 2 ? 3800 : snd === 1 ? 2600 : 1500) * v, q: 0.8, gain: 0.9, attack: 0.001, dest: p });
  noise(0.025, { type: 'highpass', freq: 5000, gain: 0.35, attack: 0.001, at: 0.008, dest: p });
  tone((snd === 0 ? 70 : 110) * v, 0.2, { gain: 0.45, to: 35, attack: 0.002, dest: p });
  const m = Math.min(26, 6 + n * 4);
  for (let i = 0; i < m; i++) {
    const at = 0.06 + Math.random() * 0.55 + i * 0.01;
    noise(0.01 + Math.random() * 0.025, { type: 'bandpass', freq: (snd === 2 ? 3500 : 2200) + Math.random() * 3500, q: 3, gain: 0.05 + Math.random() * 0.09, at, attack: 0.001, dest: p });
  }
}

// ---------- cathédrale de Lindomitus : musique et ambiance ----------
let music = null, musicWant = false, musicVol = 0.32, musicGain = null;
// le réglage du joueur, de 0 à 1 (70 % au départ : Thomas trouvait la musique trop forte), gardé dans le navigateur
let musicUser = 0.7;
try { const v = parseFloat(localStorage.getItem('tass-musique')); if (v >= 0 && v <= 1) musicUser = v; } catch { /* rien */ }
export const getMusicVolume = () => musicUser;
export function setMusicVolume(v) {
  musicUser = Math.max(0, Math.min(1, v)); try { localStorage.setItem('tass-musique', musicUser); } catch { /* rien */ }
  applyMusicVolume();
}
// une fois la musique branchée sur l'analyseur (musicLevel), on règle APRÈS lui : les lumières de la cathédrale réagissent toujours pareil
function applyMusicVolume() {
  if (musicGain) { musicGain.gain.value = musicUser; if (music) music.volume = musicVol; } else if (music) music.volume = musicVol * musicUser;
}
// la bande son (fichier copié depuis le PC de Thomas, jamais sur GitHub) ; s'il manque, rien ne joue
export function playMusic(url = 'assets/music/lindomitus.mp3', vol = 0.32) {
  musicWant = true;
  if (!music) {
    music = new Audio(url); music.loop = true; music.preload = 'auto';
    music.addEventListener('error', () => { music = null; });
    // si le navigateur refuse de jouer avant un clic, on réessaie au premier clic
    const retry = () => { if (musicWant && music?.paused) music.play().catch(() => {}); };
    addEventListener('pointerdown', retry); addEventListener('keydown', retry);
  }
  musicVol = vol; applyMusicVolume();
  music.play().catch(() => {});
}
export function stopMusic() { musicWant = false; music?.pause(); }
// une goutte qui tombe quelque part dans la nef, avec l'écho de la cathédrale
export function cathDrip() {
  if (!ctx) return;
  const f = 1400 + Math.random() * 900, g = 0.05 + Math.random() * 0.04;
  for (let k = 0; k < 4; k++) tone(f, 0.09, { type: 'sine', gain: g * 0.55 ** k, to: f * 0.6, at: k * 0.23 });
  if (Math.random() < 0.25) noise(2.2, { type: 'bandpass', freq: 180 + Math.random() * 120, q: 3, gain: 0.05, attack: 0.6, sweep: 90, at: 0.3 }); // grincement lointain du métal
}

// la gelée bleue qui gicle sous le marteau (splotch gluant, un peu exagéré)
export function squelch(pos, k = 1) {
  if (!ctx) return;
  const p = panner(pos), j = 0.85 + Math.random() * 0.3;
  noise(0.22 * k + 0.08, { type: 'lowpass', freq: 1400 * j, sweep: 220, gain: 0.35 * k, attack: 0.004, dest: p });
  tone(320 * j, 0.14, { type: 'sine', gain: 0.22 * k, to: 90, attack: 0.003, dest: p });
  tone(180 * j, 0.1, { type: 'triangle', gain: 0.12 * k, to: 420, at: 0.06, dest: p }); // le « bloup » qui remonte
}

// le jet d'eau sous pression (un souffle sifflant, joué par petites rafales)
export function spray(pos) {
  if (!ctx) return;
  const p = panner(pos);
  noise(0.13, { type: 'highpass', freq: 2600 + Math.random() * 600, gain: 0.07, attack: 0.01, dest: p });
  noise(0.13, { type: 'bandpass', freq: 900, q: 0.7, gain: 0.04, attack: 0.01, dest: p });
}
// changer d'outil : un petit cliquetis
export function toolSwitch() { if (!ctx) return; tone(700, 0.04, { type: 'square', gain: 0.04 }); noise(0.03, { type: 'highpass', freq: 3000, gain: 0.06, at: 0.03 }); }
// la prière : un accord de chœur grave qui monte doucement et résonne
export function chant() {
  if (!ctx) return;
  for (const [f, g] of [[110, 0.07], [164.8, 0.05], [220, 0.045], [277.2, 0.03], [329.6, 0.025]]) for (const d of [-0.6, 0.6]) tone(f + d, 3.2, { type: 'sine', gain: g, attack: 0.9 });
  tone(55, 3.4, { type: 'triangle', gain: 0.05, attack: 1.2 });
}
// une offrande acceptée : une cloche grave puis un chœur lumineux qui monte
export function idolSing() {
  if (!ctx) return;
  tone(98, 2.6, { type: 'sine', gain: 0.35, to: 96 }); tone(196.5, 2.0, { type: 'sine', gain: 0.12 }); tone(294, 1.6, { type: 'triangle', gain: 0.06 });
  for (const [f, g, at] of [[261.6, 0.06, 0.15], [329.6, 0.05, 0.3], [392, 0.05, 0.45], [523.3, 0.04, 0.6], [659.3, 0.03, 0.75]]) for (const d of [-0.8, 0.8]) tone(f + d, 2.6, { type: 'sine', gain: g, attack: 0.5, at });
}
// la manivelle du chariot : des cliquets
export function crank(pos) {
  if (!ctx) return; const p = panner(pos);
  for (let k = 0; k < 14; k++) { noise(0.02, { type: 'bandpass', freq: 2400, q: 3, gain: 0.25, attack: 0.001, at: k * 0.11, dest: p }); tone(180, 0.05, { type: 'square', gain: 0.05, at: k * 0.11, dest: p }); }
  tone(60, 2.4, { type: 'sawtooth', gain: 0.05, to: 45, attack: 0.3, at: 0.4, dest: p }); noise(2.2, { type: 'lowpass', freq: 300, gain: 0.25, attack: 0.3, at: 0.4, dest: p });
}
// le scanner : un « ping » de sonar court, puis l'écho de chaque artefact trouvé
export function sonar() {
  if (!ctx) return;
  tone(1850, 0.09, { type: 'sine', gain: 0.22, attack: 0.002 }); tone(1850, 0.5, { type: 'sine', gain: 0.05, at: 0.1, attack: 0.01 });
  noise(0.05, { type: 'bandpass', freq: 1800, q: 8, gain: 0.08, at: 0.02 });
}
export function sonarEcho(at, pitch = 1) {
  if (!ctx) return;
  tone(1300 * pitch, 0.07, { type: 'sine', gain: 0.14, at, attack: 0.002 }); tone(2600 * pitch, 0.05, { type: 'sine', gain: 0.04, at, attack: 0.002 });
}

// le grand grondement (vente, nouveau rocher) : basse profonde + roulement de pierre
export function rumble() {
  if (!ctx) return;
  tone(38, 3.2, { type: 'sine', gain: 0.7, to: 26, attack: 0.05 }); tone(55, 2.4, { type: 'triangle', gain: 0.25, to: 34, attack: 0.05 });
  noise(3.0, { type: 'lowpass', freq: 260, gain: 0.8, attack: 0.08, sweep: 90 }); noise(1.2, { type: 'bandpass', freq: 900, q: 0.7, gain: 0.15, attack: 0.02, at: 0.2 });
}
// le niveau des basses de la musique (0..1), pour faire respirer les lumières
let musicAn = null, musicBuf = null;
export function musicLevel() {
  if (!ctx || !music || music.paused) return 0;
  if (!musicAn) {
    try { const src = ctx.createMediaElementSource(music); musicAn = ctx.createAnalyser(); musicAn.fftSize = 512; musicAn.smoothingTimeConstant = 0.85; src.connect(musicAn); musicGain = ctx.createGain(); musicAn.connect(musicGain); musicGain.connect(ctx.destination); applyMusicVolume(); musicBuf = new Uint8Array(musicAn.frequencyBinCount); }
    catch { musicAn = false; }
  }
  if (!musicAn) return 0;
  musicAn.getByteFrequencyData(musicBuf);
  let s = 0; for (let i = 1; i < 24; i++) s += musicBuf[i]; return s / (23 * 255);
}

// un joueur montre quelque chose : deux notes claires (trois pour un objet)
export function repere(objet) { if (!ctx) return; [880, 1320, ...(objet ? [1760] : [])].forEach((f, i) => tone(f, 0.22, { type: 'triangle', gain: 0.2, at: i * 0.09 })); }
// le réglage des bruitages, de 0 à 1 (gardé dans le navigateur)
let sfxUser = 1;
try { const v = parseFloat(localStorage.getItem('tass-bruits')); if (v >= 0 && v <= 1) sfxUser = v; } catch { /* rien */ }
export const getSfxVolume = () => sfxUser;
export function setSfxVolume(v) { sfxUser = Math.max(0, Math.min(1, v)); try { localStorage.setItem('tass-bruits', sfxUser); } catch { /* rien */ } if (volBruits) volBruits.gain.value = sfxUser; }

// clap de cinéma : un claquement sec de bois
export function clap(pos) { if (!ctx) return; const p = panner(pos); noise(0.05, { type: 'bandpass', freq: 2200, gain: 0.9, dest: p }); tone(320, 0.05, { type: 'square', gain: 0.15, dest: p }); }
