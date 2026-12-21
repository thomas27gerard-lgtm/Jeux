// Textures dessinées à la volée (canvas) : aucune image externe.
import * as THREE from 'three';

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

// ---------- Aérodrome et accessoires de cascade ----------
// sol de l'aérodrome : herbe, grande piste en asphalte (le long de x), marquages, traces de pneus
export function aeroFloorTex(arenaHx, arenaHz, hole) {
  const S = 8; // pixels par mètre
  const W = arenaHx * 2 * S, H = arenaHz * 2 * S;
  const X = (x) => (x + arenaHx) * S, Z = (z) => (z + arenaHz) * S;
  const t = canvasTex(W, H, (g) => {
    // herbe
    g.fillStyle = '#5f8a3a'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '20,40,10' : '170,200,90'},${Math.random() * 0.12})`; const r = 1 + Math.random() * 10; g.fillRect(Math.random() * W, Math.random() * H, r, r); }
    // piste
    const rw = 14;
    g.fillStyle = '#3d3f43'; g.fillRect(0, Z(-rw), W, rw * 2 * S);
    for (let i = 0; i < 14000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * 0.06})`; const r = 1 + Math.random() * 4; g.fillRect(Math.random() * W, Z(-rw) + Math.random() * rw * 2 * S, r, r); }
    // fissures et rapiéçages
    for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(20,20,22,0.35)'; g.fillRect(Math.random() * W, Z(-rw) + Math.random() * rw * 2 * S, 20 + Math.random() * 80, 10 + Math.random() * 40); }
    // bords blancs
    g.fillStyle = '#e8e8e2'; g.fillRect(0, Z(-rw + 0.6), W, 0.4 * S); g.fillRect(0, Z(rw - 1.0), W, 0.4 * S);
    // ligne centrale en pointillés
    for (let x = -arenaHx + 6; x < arenaHx - 6; x += 12) g.fillRect(X(x), Z(-0.2), 6 * S, 0.4 * S);
    // « piano » de seuil aux deux bouts
    for (const x0 of [arenaHx - 12, -arenaHx + 4]) for (let z = -rw + 2; z < rw - 2; z += 2.2) g.fillRect(X(x0), Z(z), 7 * S, 1.2 * S);
    // grand numéro de piste
    g.save(); g.translate(X(arenaHx - 22), Z(0)); g.rotate(-Math.PI / 2); g.font = `900 ${10 * S}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('27', 0, 0); g.restore();
    // ligne de départ (damier)
    for (let z = -rw; z < rw; z += 1) for (let k = 0; k < 2; k++) { g.fillStyle = (Math.floor(z) + k) % 2 ? '#111' : '#eee'; g.fillRect(X(108 + k), Z(z), S, S); }
    // traces de pneus (anciennes cascades)
    g.strokeStyle = 'rgba(10,10,10,0.35)'; g.lineWidth = 0.25 * S;
    for (let i = 0; i < 26; i++) {
      let x = (Math.random() - 0.5) * arenaHx * 1.8, z = (Math.random() - 0.5) * rw * 1.6, a = Math.random() * Math.PI * 2;
      for (const off of [-0.8, 0.8]) {
        g.beginPath(); let px = x, pz = z, pa = a; g.moveTo(X(px + Math.sin(pa) * off), Z(pz + Math.cos(pa) * off));
        for (let k = 0; k < 20; k++) { pa += (Math.sin(i * 7 + k) * 0.12); px += Math.cos(pa) * 1.2; pz += Math.sin(pa) * 1.2; g.lineTo(X(px + Math.sin(pa) * off), Z(pz + Math.cos(pa) * off)); }
        g.stroke();
      }
    }
    // zone de stockage des accessoires (peinte au sol, devant les hangars)
    g.strokeStyle = '#ffc61a'; g.lineWidth = 0.3 * S; g.setLineDash([2 * S, 1 * S]); g.strokeRect(X(80), Z(-13), 30 * S, 26 * S); g.setLineDash([]);
    g.fillStyle = '#ffc61a'; g.font = `900 ${2 * S}px Arial`; g.textAlign = 'center';
    g.save(); g.translate(X(108.5), Z(-12)); g.rotate(-Math.PI / 2); g.fillText('ACCESSOIRES', 0, 0); g.restore();
    // autour du trou : bande jaune et noire
    g.fillStyle = '#ffc61a'; g.fillRect(X(hole.x - hole.hx - 1), Z(hole.z - hole.hz - 1), (hole.hx * 2 + 2) * S, (hole.hz * 2 + 2) * S);
  });
  return t;
}

// planches de bois (dessus des tremplins)
export const planksTex = () => canvasTex(256, 256, (g, w) => {
  for (let i = 0; i < 8; i++) {
    g.fillStyle = ['#b9874a', '#a8773e', '#c49255', '#9c6d38'][i % 4]; g.fillRect(0, i * 32, w, 31);
    for (let k = 0; k < 30; k++) { g.fillStyle = `rgba(60,30,10,${Math.random() * 0.15})`; g.fillRect(Math.random() * w, i * 32 + Math.random() * 30, 20 + Math.random() * 60, 1); }
    g.fillStyle = '#3a2410'; g.fillRect(0, i * 32 + 31, w, 1);
    g.fillStyle = '#555'; for (const x of [12, w - 14]) { g.beginPath(); g.arc(x, i * 32 + 16, 2.5, 0, 7); g.fill(); }
  }
}, { repeat: [1, 1] });

// carton : brun, scotch, flèches « haut »
export const cartonTex = () => canvasTex(128, 128, (g, w) => {
  g.fillStyle = '#b88a52'; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(80,50,20,${Math.random() * 0.1})`; g.fillRect(Math.random() * w, Math.random() * w, 3, 1); }
  g.fillStyle = '#d9c08a'; g.fillRect(w / 2 - 10, 0, 20, w);
  g.strokeStyle = '#3a2410'; g.lineWidth = 3; g.strokeRect(2, 2, w - 4, w - 4);
  g.fillStyle = '#2a1a0a'; g.font = '900 22px Arial'; g.textAlign = 'center'; g.fillText('FRAGILE', w / 2, w - 16);
});

// baril rouge avec le symbole « explosif »
export const barrelTex = () => canvasTex(256, 128, (g, w, h) => {
  g.fillStyle = '#c4161c'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 200; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 4, 2); }
  for (const cx of [64, 192]) {
    g.fillStyle = '#ff8a00'; g.fillRect(cx - 26, 38, 52, 52);
    g.fillStyle = '#111'; g.font = '900 40px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('💥', cx, 66);
  }
});

// plaque nitro : flèches bleues
export const nitroTex = () => canvasTex(128, 128, (g, w) => {
  g.fillStyle = '#0b1a33'; g.fillRect(0, 0, w, w);
  g.fillStyle = '#3ab4ff';
  for (let k = 0; k < 3; k++) { const y = 100 - k * 34; g.beginPath(); g.moveTo(20, y); g.lineTo(64, y - 26); g.lineTo(108, y); g.lineTo(108, y + 12); g.lineTo(64, y - 14); g.lineTo(20, y + 12); g.fill(); }
});

// muret de circuit : béton gris, bande rouge et blanche en haut (se répète tous les 2 m)
export const barrierTex = () => canvasTex(128, 64, (g, w, h) => {
  g.fillStyle = '#b9b9b4'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 200; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  g.fillStyle = '#d8262a'; g.fillRect(0, 4, w / 2, 22);
  g.fillStyle = '#f2f2f2'; g.fillRect(w / 2, 4, w / 2, 22);
}, { repeat: [1, 1] });

// le sol du circuit : herbe, boucle d'asphalte (ligne droite au sud, zigzags au nord), dépôt en béton au centre
export function circuitFloorTex(A, I, hole, TZ) {
  const S = 6; // pixels par mètre
  const W = A.hx * 2 * S, H = A.hz * 2 * S;
  const X = (x) => (x + A.hx) * S, Z = (z) => (z + A.hz) * S;
  const rect = (g, x0, z0, x1, z1) => g.fillRect(X(x0), Z(z0), (x1 - x0) * S, (z1 - z0) * S);
  const rrect = (g, x0, z0, x1, z1, r) => { g.beginPath(); g.roundRect(X(x0), Z(z0), (x1 - x0) * S, (z1 - z0) * S, r * S); };
  return canvasTex(W, H, (g) => {
    // herbe
    g.fillStyle = '#5f8a3a'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '20,40,10' : '170,200,90'},${Math.random() * 0.12})`; const r = 1 + Math.random() * 8; g.fillRect(Math.random() * W, Math.random() * H, r, r); }
    // la boucle d'asphalte : tout l'extérieur, puis on remet l'herbe au milieu
    g.fillStyle = '#3d3f43'; rrect(g, -A.hx + 1, -A.hz + 1, A.hx - 1, A.hz - 1, 16); g.fill();
    for (let i = 0; i < 16000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * 0.06})`; const r = 1 + Math.random() * 3; g.fillRect(Math.random() * W, Math.random() * H, r, r); }
    // vibreurs rouge et blanc le long du bord intérieur
    const kerb = (x0, z0, x1, z1) => {
      const horiz = Math.abs(x1 - x0) > Math.abs(z1 - z0);
      const len = horiz ? x1 - x0 : z1 - z0;
      for (let k = 0; k < len; k += 2) { g.fillStyle = (k / 2) % 2 ? '#f2f2f2' : '#d8262a'; horiz ? rect(g, x0 + k, z0, x0 + k + 2, z1) : rect(g, x0, z0 + k, x1, z0 + k + 2); }
    };
    kerb(I.x0 - 1.5, I.z0 - 1.6, I.x1 + 1.5, I.z0 - 0.4); kerb(I.x0 - 1.5, I.z1 + 0.4, I.x1 + 1.5, I.z1 + 1.6);
    kerb(I.x0 - 1.6, I.z0, I.x0 - 0.4, I.z1); kerb(I.x1 + 0.4, I.z0, I.x1 + 1.6, I.z1);
    // le milieu (le dépôt) : herbe, avec une grande dalle de béton
    g.fillStyle = '#5f8a3a'; rect(g, I.x0, I.z0, I.x1, I.z1);
    for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '20,40,10' : '170,200,90'},${Math.random() * 0.12})`; const r = 1 + Math.random() * 8; g.fillRect(X(I.x0) + Math.random() * (I.x1 - I.x0) * S, Z(I.z0) + Math.random() * (I.z1 - I.z0) * S, r, r); }
    g.fillStyle = '#9a9a94'; rect(g, -48, -54, 48, 34);
    g.strokeStyle = 'rgba(60,60,60,0.5)'; g.lineWidth = 1;
    for (let x = -48; x <= 48; x += 6) { g.beginPath(); g.moveTo(X(x), Z(-54)); g.lineTo(X(x), Z(34)); g.stroke(); }
    for (let z = -54; z <= 34; z += 6) { g.beginPath(); g.moveTo(X(-48), Z(z)); g.lineTo(X(48), Z(z)); g.stroke(); }
    // chemins d'accès en béton entre le dépôt et le circuit (les passages dans les murets)
    g.fillStyle = '#8f8f8a'; rect(g, -14, I.z0, 14, -48); rect(g, -10, 30, 10, I.z1);
    // zone de stockage des accessoires
    g.strokeStyle = '#ffc61a'; g.lineWidth = 0.3 * S; g.setLineDash([2 * S, 1 * S]); g.strokeRect(X(-36), Z(-50), 54 * S, 30 * S); g.setLineDash([]);
    g.fillStyle = '#ffc61a'; g.font = `900 ${2.4 * S}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('ACCESSOIRES', X(-9), Z(-21.8));
    // ligne médiane en pointillés sur toute la boucle
    g.fillStyle = '#e8e8e2';
    for (let x = -A.hx + 20; x < A.hx - 20; x += 12) { rect(g, x, TZ - 0.2, x + 6, TZ + 0.2); }
    // bords blancs de la ligne droite
    rect(g, -A.hx + 14, -A.hz + 2, A.hx - 14, -A.hz + 2.4); rect(g, -A.hx + 14, I.z0 - 2.4, A.hx - 14, I.z0 - 2);
    // grille de départ (damier) et numéro
    for (let z = -A.hz + 2; z < I.z0 - 2; z += 1) for (let k = 0; k < 2; k++) { g.fillStyle = (Math.floor(z) + k) % 2 ? '#111' : '#eee'; rect(g, 106 + k, z, 107 + k, z + 1); }
    g.save(); g.translate(X(96), Z(TZ)); g.rotate(-Math.PI / 2); g.fillStyle = 'rgba(232,232,226,0.8)'; g.font = `900 ${8 * S}px Arial`; g.fillText('DÉPART', 0, 0); g.restore();
    // flèches peintes dans les zigzags
    g.fillStyle = 'rgba(255,198,26,0.7)'; g.font = `900 ${6 * S}px Arial`;
    for (const x of [-84, -44, 44, 84]) { g.save(); g.translate(X(x), Z((I.z1 + A.hz) / 2)); g.fillText('⟶', 0, 0); g.restore(); }
    g.fillText('ZIGZAGS', X(0), Z((I.z1 + A.hz) / 2));
    // traces de pneus sur la ligne droite
    g.strokeStyle = 'rgba(10,10,10,0.35)'; g.lineWidth = 0.25 * S;
    for (let i = 0; i < 26; i++) {
      let x = (Math.random() - 0.5) * A.hx * 1.6, z = TZ + (Math.random() - 0.5) * 22, a = Math.random() * Math.PI * 2;
      for (const off of [-0.8, 0.8]) {
        g.beginPath(); let px = x, pz = z, pa = a; g.moveTo(X(px + Math.sin(pa) * off), Z(pz + Math.cos(pa) * off));
        for (let k = 0; k < 20; k++) { pa += (Math.sin(i * 7 + k) * 0.12); px += Math.cos(pa) * 1.2; pz += Math.sin(pa) * 1.2; g.lineTo(X(px + Math.sin(pa) * off), Z(pz + Math.cos(pa) * off)); }
        g.stroke();
      }
    }
    // autour du trou : bande jaune et noire
    g.fillStyle = '#ffc61a'; rect(g, hole.x - hole.hx - 1, hole.z - hole.hz - 1, hole.x + hole.hx + 1, hole.z + hole.hz + 1);
  });
}
