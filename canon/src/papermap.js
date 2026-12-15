import { WORLD, ROADS, RIVER, BRIDGES, LANDMARKS, heightAt, isForest, riverInfo, RIVER_W } from './world.js';

// Carte papier (touche M) et carte de la table de tir.
// Pas de GPS : la carte ne montre JAMAIS où sont les joueurs ni la bête.
const S = 640;

export class PaperMap {
  constructor() {
    this.bg = document.createElement('canvas'); this.bg.width = this.bg.height = S;
    this.marks = []; this.impacts = []; this.bearings = []; this.tracks = [];
    this.render();
  }
  clear() { this.marks = []; this.impacts = []; this.bearings = []; this.tracks = []; }
  addBearing(from, dir, color) {
    const l = Math.hypot(dir.x, dir.z) || 1;
    this.bearings.push({ x: from.x, z: from.z, dx: dir.x / l, dz: dir.z / l, color, t: 40 });
    if (this.bearings.length > 16) this.bearings.shift();
  }
  addImpact(p, type) { this.impacts.push({ x: p.x, z: p.z, type }); if (this.impacts.length > 12) this.impacts.shift(); }
  setMarks(m) { this.marks = m.slice(); }
  update(dt) { this.bearings.forEach((b) => (b.t -= dt)); this.bearings = this.bearings.filter((b) => b.t > 0); }

  render() {
    const ctx = this.bg.getContext('2d');
    const img = ctx.createImageData(S, S);
    const band = (h) => Math.floor(h / 8);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const x = (i / S - 0.5) * WORLD.size, z = (j / S - 0.5) * WORLD.size;
      const h = heightAt(x, z);
      // papier jauni + vert délavé pour la forêt
      let r = 226, g = 212, b = 178;
      if (isForest(x, z)) { r = 178; g = 186; b = 140; }
      const n = (Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1;
      r += n * 8; g += n * 8; b += n * 6;
      const k = Math.max(0, Math.min(1, h / 90));
      r -= k * 30; g -= k * 34; b -= k * 30;
      // courbes de niveau
      const h2 = heightAt(x + WORLD.size / S, z), h3 = heightAt(x, z + WORLD.size / S);
      if (band(h) !== band(h2) || band(h) !== band(h3)) { r -= 60; g -= 55; b -= 50; }
      if (riverInfo(x, z).dist < RIVER_W * 0.6) { r = 120; g = 158; b = 186; }
      const o = (j * S + i) * 4;
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const w = (v) => (v / WORLD.size + 0.5) * S;
    // rivière
    ctx.strokeStyle = '#4f7fa3'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); RIVER.forEach(([x, z], i) => (i ? ctx.lineTo(w(x), w(z)) : ctx.moveTo(w(x), w(z)))); ctx.stroke();
    // routes (pointillés au crayon)
    ctx.strokeStyle = '#7a4e2a'; ctx.lineWidth = 2.2; ctx.setLineDash([6, 4]);
    for (const r of ROADS) { ctx.beginPath(); r.forEach(([x, z], i) => (i ? ctx.lineTo(w(x), w(z)) : ctx.moveTo(w(x), w(z)))); ctx.stroke(); }
    ctx.setLineDash([]);
    // ponts
    ctx.fillStyle = '#5a3a1e';
    for (const b of BRIDGES) { ctx.save(); ctx.translate(w(b.x), w(b.z)); ctx.rotate(Math.atan2(Math.cos(b.dir), Math.sin(b.dir))); ctx.fillRect(-7, -3, 14, 6); ctx.restore(); }
    // grille tous les 100 m avec coordonnées
    ctx.strokeStyle = 'rgba(60,40,20,0.28)'; ctx.lineWidth = 1; ctx.fillStyle = 'rgba(60,40,20,0.85)'; ctx.font = '11px Georgia';
    for (let v = -400; v <= 400; v += 100) {
      ctx.beginPath(); ctx.moveTo(w(v), 0); ctx.lineTo(w(v), S); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, w(v)); ctx.lineTo(S, w(v)); ctx.stroke();
      ctx.fillText(String(v), w(v) + 2, S - 5);
      ctx.fillText(String(-v), 3, w(v) - 3);
    }
    // repères
    ctx.font = 'italic bold 12px Georgia';
    for (const l of LANDMARKS) {
      const x = w(l.x), z = w(l.z);
      if (l.type === 'lake') { ctx.fillStyle = '#7fa6bf'; ctx.beginPath(); ctx.arc(x, z, (l.r / WORLD.size) * S, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#4f7fa3'; ctx.stroke(); }
      else { ctx.fillStyle = '#3a2210'; ctx.beginPath(); ctx.arc(x, z, 3, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = '#3a2210'; ctx.fillText(l.name, x + 6, z - 5);
    }
    // village, colline, canon, bunker
    ctx.fillStyle = '#8a3a1a'; ctx.font = 'bold 13px Georgia';
    for (let i = 0; i < 7; i++) { const a = i * 0.9; ctx.fillRect(w(WORLD.village.x + Math.cos(a) * 25) - 3, w(WORLD.village.z + Math.sin(a) * 25) - 3, 6, 6); }
    ctx.fillText('VILLAGE', w(WORLD.village.x) - 28, w(WORLD.village.z) + 30);
    ctx.fillStyle = '#1a1a1a'; ctx.beginPath(); ctx.arc(w(WORLD.cannon.x), w(WORLD.cannon.z), 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillText('CANON', w(WORLD.cannon.x) + 8, w(WORLD.cannon.z) + 4);
    // rose des vents
    ctx.save(); ctx.translate(S - 46, 52); ctx.fillStyle = '#3a2210'; ctx.strokeStyle = '#3a2210';
    ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(7, 0); ctx.lineTo(0, 30); ctx.lineTo(-7, 0); ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(7, 0); ctx.lineTo(-7, 0); ctx.fill();
    ctx.font = 'bold 13px Georgia'; ctx.fillText('N', -5, -34); ctx.restore();
    // bordure
    ctx.strokeStyle = '#5a3a1e'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, S - 6, S - 6);
  }

  // dessine la carte dans un canvas (taille quelconque). opts.pin : {x,z} épingle de la table
  draw(canvas, opts = {}) {
    const ctx = canvas.getContext('2d'), W = canvas.width;
    ctx.drawImage(this.bg, 0, 0, W, W);
    const w = (v) => (v / WORLD.size + 0.5) * W;
    ctx.lineWidth = 1.5;
    for (const b of this.bearings) {
      ctx.strokeStyle = b.color; ctx.globalAlpha = Math.min(1, b.t / 8) * 0.8;
      ctx.beginPath(); ctx.moveTo(w(b.x), w(b.z)); ctx.lineTo(w(b.x + b.dx * 700), w(b.z + b.dz * 700)); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#4a2c14';
    for (const t of this.tracks) { ctx.beginPath(); ctx.arc(w(t.x), w(t.z), 1.6, 0, Math.PI * 2); ctx.fill(); }
    for (const im of this.impacts) {
      ctx.strokeStyle = '#2a1a0a'; ctx.lineWidth = 1.5; const x = w(im.x), z = w(im.z);
      ctx.beginPath(); ctx.arc(x, z, 4, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - 6, z); ctx.lineTo(x + 6, z); ctx.moveTo(x, z - 6); ctx.lineTo(x, z + 6); ctx.stroke();
    }
    ctx.font = 'bold 12px Georgia';
    this.marks.forEach((m, i) => {
      const x = w(m.X), z = w(-m.Y);
      ctx.strokeStyle = '#c0281c'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(x - 6, z - 6); ctx.lineTo(x + 6, z + 6); ctx.moveTo(x + 6, z - 6); ctx.lineTo(x - 6, z + 6); ctx.stroke();
      ctx.fillStyle = '#c0281c'; ctx.fillText(String(i + 1), x + 7, z - 7);
    });
    if (opts.pin) {
      const cx = w(WORLD.cannon.x), cz = w(WORLD.cannon.z), px = w(opts.pin.x), pz = w(opts.pin.z);
      ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 2; ctx.setLineDash([8, 5]);
      ctx.beginPath(); ctx.moveTo(cx, cz); ctx.lineTo(px, pz); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#d4202a'; ctx.beginPath(); ctx.arc(px, pz, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(px - 2, pz - 2, 2, 0, Math.PI * 2); ctx.fill();
    }
  }
  // clic sur la carte → coordonnées du monde
  pick(canvas, ev) {
    const r = canvas.getBoundingClientRect();
    const u = (ev.clientX - r.left) / r.width, v = (ev.clientY - r.top) / r.height;
    return { x: (u - 0.5) * WORLD.size, z: (v - 0.5) * WORLD.size };
  }
}
