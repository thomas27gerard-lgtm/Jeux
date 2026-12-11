import { WORLD, ROADS, LANDMARKS, heightAt, isForest, toGrid } from './world.js';

// Carte vue de dessus avec la grille des coordonnées. La bête n'y apparaît jamais !
export class Minimap {
  constructor(canvas) {
    this.c = canvas; this.ctx = canvas.getContext('2d');
    this.big = false; this.marks = []; this.impacts = []; this.bearings = [];
    this.bg = document.createElement('canvas');
    this.bg.width = this.bg.height = 440;
    this.renderBackground();
  }
  toggleSize() {
    this.big = !this.big;
    const s = this.big ? 440 : 220;
    this.c.width = this.c.height = s; this.c.style.width = this.c.style.height = s + 'px';
  }
  clear() { this.marks = []; this.impacts = []; this.bearings = []; }
  // direction entendue à l'écouteur (ligne qui s'efface)
  addBearing(from, dir, color) {
    const l = Math.hypot(dir.x, dir.z) || 1;
    this.bearings.push({ x: from.x, z: from.z, dx: dir.x / l, dz: dir.z / l, color, t: 25 });
    if (this.bearings.length > 12) this.bearings.shift();
  }
  setMarks(m) { this.marks = m.slice(); }
  addImpact(p) { this.impacts.push({ x: p.x, z: p.z }); if (this.impacts.length > 10) this.impacts.shift(); }

  renderBackground() {
    const S = this.bg.width, ctx = this.bg.getContext('2d');
    const img = ctx.createImageData(S, S);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const x = (i / S - 0.5) * WORLD.size, z = (j / S - 0.5) * WORLD.size;
      const h = heightAt(x, z);
      let r = 30, g = 48, b = 44;
      if (isForest(x, z)) { r = 18; g = 40; b = 34; }
      const k = Math.max(0, Math.min(1, h / 90));
      r += k * 70; g += k * 60; b += k * 40;
      const o = (j * S + i) * 4;
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const w = (x) => (x / WORLD.size + 0.5) * S;
    ctx.strokeStyle = '#a87a4c'; ctx.lineWidth = 2;
    for (const r of ROADS) { ctx.beginPath(); r.forEach(([x, z], i) => (i ? ctx.lineTo(w(x), w(z)) : ctx.moveTo(w(x), w(z)))); ctx.stroke(); }
    // grille tous les 100 m
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1; ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.font = '10px monospace';
    for (let v = -400; v <= 400; v += 100) {
      ctx.beginPath(); ctx.moveTo(w(v), 0); ctx.lineTo(w(v), S); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, w(v)); ctx.lineTo(S, w(v)); ctx.stroke();
      if (v % 200 === 0) { ctx.fillText(String(v), w(v) + 2, S - 4); ctx.fillText(String(-v), 2, w(v) - 2); }
    }
    // repères
    ctx.font = 'bold 11px sans-serif';
    for (const l of LANDMARKS) {
      const x = w(l.x), z = w(l.z);
      if (l.type === 'lake') { ctx.fillStyle = '#2a5a8a'; ctx.beginPath(); ctx.arc(x, z, (l.r / WORLD.size) * S, 0, Math.PI * 2); ctx.fill(); }
      else { ctx.fillStyle = '#e8d2a0'; ctx.beginPath(); ctx.arc(x, z, 3, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = 'rgba(240,225,190,.9)'; ctx.fillText(l.name, x + 5, z - 4);
    }
    // village
    ctx.fillStyle = '#ffb35c'; ctx.beginPath(); ctx.arc(w(WORLD.village.x), w(WORLD.village.z), 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1a1208'; ctx.font = 'bold 10px sans-serif'; ctx.fillText('V', w(WORLD.village.x) - 3, w(WORLD.village.z) + 4);
  }

  draw(chars, quad, cannon, ctrl, dt = 0) {
    const ctx = this.ctx, S = this.c.width;
    ctx.drawImage(this.bg, 0, 0, S, S);
    const w = (x) => (x / WORLD.size + 0.5) * S;
    // lignes d'écoute
    for (const b of this.bearings) {
      b.t -= dt;
      ctx.strokeStyle = b.color; ctx.globalAlpha = Math.max(0, Math.min(1, b.t / 10)) * 0.8; ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(w(b.x), w(b.z)); ctx.lineTo(w(b.x + b.dx * 900), w(b.z + b.dz * 900)); ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    this.bearings = this.bearings.filter((b) => b.t > 0);
    // canon + direction
    const cx = w(cannon.root.position.x), cz = w(cannon.root.position.z);
    ctx.strokeStyle = '#ffd38a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx, cz); ctx.lineTo(cx - Math.sin(cannon.yaw) * 18, cz - Math.cos(cannon.yaw) * 18); ctx.stroke();
    ctx.fillStyle = '#ffd38a'; ctx.fillRect(cx - 4, cz - 4, 8, 8);
    // impacts
    ctx.strokeStyle = '#ff8a3a';
    for (const p of this.impacts) { ctx.beginPath(); ctx.arc(w(p.x), w(p.z), 16 / WORLD.size * S, 0, Math.PI * 2); ctx.stroke(); }
    // marques
    ctx.strokeStyle = '#ff3b3b'; ctx.lineWidth = 2;
    for (const m of this.marks) {
      const x = w(m.X), z = w(-m.Y);
      ctx.beginPath(); ctx.moveTo(x - 4, z - 4); ctx.lineTo(x + 4, z + 4); ctx.moveTo(x + 4, z - 4); ctx.lineTo(x - 4, z + 4); ctx.stroke();
    }
    // quad
    const qx = w(quad.pos.x), qz = w(quad.pos.z), h = quad.heading;
    ctx.fillStyle = '#6fd1ff';
    ctx.beginPath();
    ctx.moveTo(qx - Math.sin(h) * 7, qz - Math.cos(h) * 7);
    ctx.lineTo(qx - Math.sin(h + 2.5) * 5, qz - Math.cos(h + 2.5) * 5);
    ctx.lineTo(qx - Math.sin(h - 2.5) * 5, qz - Math.cos(h - 2.5) * 5);
    ctx.fill();
    // personnages
    chars.forEach((c, i) => {
      if (c.mode !== 'foot') return;
      ctx.fillStyle = i === ctrl ? '#ffffff' : (i === 0 ? '#6fa8ff' : '#ff9a6a');
      ctx.beginPath(); ctx.arc(w(c.pos.x), w(c.pos.z), i === ctrl ? 4 : 3, 0, Math.PI * 2); ctx.fill();
    });
    // repère N
    ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.fillText('N ↑', S - 30, 14);
    const me = chars[ctrl];
    const p = me.mode === 'quad' ? quad.pos : me.pos;
    const g = toGrid(p.x, p.z);
    ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, 0, 120, 16);
    ctx.fillStyle = '#8ff0ff'; ctx.font = '11px monospace'; ctx.fillText(`moi X${g.X} Y${g.Y}`, 3, 12);
  }
}
