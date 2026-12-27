// @ts-nocheck
// Textures dessinées à la volée : repris de Crash-Trou (crash/src).
// Textures dessinées à la volée (canvas) : aucune image externe.
import * as THREE from 'three/webgpu';

function canvasTex(w, h, draw, { repeat = null, srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

// cible de crash test : cercle à quartiers noir / jaune
export const targetTex = () => canvasTex(128, 128, (g, w) => {
  const r = w / 2;
  g.clearRect(0, 0, w, w);
  for (let i = 0; i < 4; i++) {
    g.fillStyle = i % 2 ? '#111' : '#ffd21a';
    g.beginPath(); g.moveTo(r, r); g.arc(r, r, r - 2, (i * Math.PI) / 2, ((i + 1) * Math.PI) / 2); g.fill();
  }
  g.strokeStyle = '#111'; g.lineWidth = 4; g.beginPath(); g.arc(r, r, r - 3, 0, Math.PI * 2); g.stroke();
});

// bandes de danger jaune / noir
export const hazardTex = (rx = 1, ry = 1) => canvasTex(128, 128, (g, w) => {
  g.fillStyle = '#ffc61a'; g.fillRect(0, 0, w, w);
  g.fillStyle = '#151515';
  for (let i = -2; i < 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64 + 32, 0); g.lineTo(i * 64 + 32 + 128, 128); g.lineTo(i * 64 + 128, 128); g.fill(); }
}, { repeat: [rx, ry] });

// sol du labo : résine grise, grille de mesure, marquages
export function floorTex(arenaHx, arenaHz, hole) {
  const S = 24; // pixels par mètre
  const W = arenaHx * 2 * S, H = arenaHz * 2 * S;
  const t = canvasTex(W, H, (g) => {
    g.fillStyle = '#b9bcc0'; g.fillRect(0, 0, W, H);
    // taches légères
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * 0.035})`; const r = 2 + Math.random() * 30; g.fillRect(Math.random() * W, Math.random() * H, r, r); }
    const X = (x) => (x + arenaHx) * S, Z = (z) => (z + arenaHz) * S;
    // grille d'un mètre
    g.strokeStyle = 'rgba(40,50,70,0.18)'; g.lineWidth = 1;
    for (let x = -arenaHx; x <= arenaHx; x++) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), H); g.stroke(); }
    for (let z = -arenaHz; z <= arenaHz; z++) { g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(W, Z(z)); g.stroke(); }
    g.strokeStyle = 'rgba(30,60,140,0.45)'; g.lineWidth = 3;
    for (let x = -arenaHx; x <= arenaHx; x += 5) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), H); g.stroke(); }
    for (let z = -arenaHz; z <= arenaHz; z += 5) { g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(W, Z(z)); g.stroke(); }
    // piste d'élan (bandes blanches) vers le trou
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (let x = hole.x + hole.hx + 2; x < arenaHx - 2; x += 3) { g.fillRect(X(x), Z(-0.12), 1.6 * S, 0.24 * S); }
    g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 0.18 * S;
    g.strokeRect(X(hole.x + hole.hx + 1), Z(-3), (arenaHx - 3 - hole.x - hole.hx) * S, 6 * S);
    // cercle d'impact autour du trou
    g.strokeStyle = 'rgba(230,40,40,0.75)'; g.lineWidth = 0.3 * S;
    g.beginPath(); g.arc(X(hole.x), Z(hole.z), 9 * S, 0, Math.PI * 2); g.stroke();
    g.setLineDash([0.8 * S, 0.6 * S]); g.lineWidth = 0.12 * S;
    g.beginPath(); g.arc(X(hole.x), Z(hole.z), 11 * S, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
    // zone de départ
    g.strokeStyle = 'rgba(255,200,20,0.95)'; g.lineWidth = 0.25 * S;
    g.strokeRect(X(18), Z(-16), 14 * S, 32 * S);
    // textes peints au sol
    g.save(); g.fillStyle = 'rgba(255,255,255,0.8)'; g.font = `900 ${2.2 * S}px Arial, sans-serif`; g.textAlign = 'center';
    g.translate(X(hole.x + hole.hx + 4), Z(0)); g.rotate(-Math.PI / 2); g.fillText('ZONE D\'IMPACT', 0, -1.2 * S); g.restore();
    g.save(); g.fillStyle = 'rgba(255,200,20,0.9)'; g.font = `900 ${1.6 * S}px Arial, sans-serif`; g.textAlign = 'center';
    g.translate(X(25), Z(15)); g.fillText('DÉPART VÉHICULES', 0, 0); g.restore();
    g.save(); g.fillStyle = 'rgba(40,50,70,0.35)'; g.font = `700 ${0.7 * S}px monospace`;
    for (let x = -30; x <= 30; x += 10) g.fillText(`${x >= 0 ? '+' : ''}${x} m`, X(x) + 4, Z(arenaHz - 0.6));
    g.restore();
  });
  t.anisotropy = 8;
  return t;
}

// panneaux muraux blancs avec bande bleue
export const wallTex = (rx, ry) => canvasTex(256, 256, (g, w) => {
  g.fillStyle = '#e9ecef'; g.fillRect(0, 0, w, w);
  g.strokeStyle = '#c3c8cf'; g.lineWidth = 3; g.strokeRect(1, 1, w - 2, w - 2);
  for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.02})`; g.fillRect(Math.random() * w, Math.random() * w, 6, 6); }
}, { repeat: [rx, ry] });

// béton
export const concreteTex = (rx = 1, ry = 1) => canvasTex(128, 128, (g, w) => {
  g.fillStyle = '#9a9a96'; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * 0.08})`; g.fillRect(Math.random() * w, Math.random() * w, 2 + Math.random() * 4, 2 + Math.random() * 4); }
}, { repeat: [rx, ry] });

// mousse bleue au fond du trou
export const foamTex = () => canvasTex(128, 128, (g, w) => {
  g.fillStyle = '#2a4fb0'; g.fillRect(0, 0, w, w);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const gr = g.createRadialGradient(x * 32 + 16, y * 32 + 16, 2, x * 32 + 16, y * 32 + 16, 20);
    gr.addColorStop(0, '#4f77d8'); gr.addColorStop(1, '#1d3a88'); g.fillStyle = gr; g.fillRect(x * 32 + 1, y * 32 + 1, 30, 30);
  }
}, { repeat: [4, 4] });

// texte sur un panneau (pannes, numéros d'essai...)
export function textTex(lines, { w = 512, h = 128, bg = '#111', fg = '#ffd21a', font = 900, border = null } = {}) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    if (border) { g.strokeStyle = border; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10); }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    const arr = Array.isArray(lines) ? lines : [lines];
    const size = Math.min(h / arr.length * 0.72, w / Math.max(...arr.map((l) => l.length)) * 1.6);
    g.font = `${font} ${size}px Arial, sans-serif`;
    arr.forEach((l, i) => g.fillText(l, w / 2, (h / arr.length) * (i + 0.5)));
  });
}

export { canvasTex };
