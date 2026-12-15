import * as THREE from 'three';
import { WORLD, heightAt, toGrid, fromGrid } from './world.js';
import { SHELLS, SHELL_IDS, CHARGES, azimuthTo, elevationFor } from './ballistics.js';
import { typedShell } from './cannon.js';

// QG / bunker du canon : béton à demi enterré, sacs de sable, une fente vers la
// forêt, la TABLE DE TIR (carte + règle + abaque) et l'affiche des consignes.

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export const RULES = [
  ['BÊTE (énorme, carapace)', 'AP', '1er obus PERFORANT : brise la carapace. Puis 2 coups (PERF ou EXPL). L’explosif ricoche tant que la carapace tient. Elle s’arrête parfois pour fouiller le sol : c’est le moment !'],
  ['VOLANTS (rouges, au-dessus des arbres)', 'SH', 'SHRAPNEL (éclate en l’air) ou fusil de précision. Ils sont attirés par la lumière : phares, laser, fusées.'],
  ['RAMPANTS (meute au sol)', 'HE', 'EXPLOSIF (rayon 18 m). Attention : un obus à moins de 15 m d’un équipier le blesse !'],
  ['FUMIGÈNE', 'FU', 'Colonne de fumée orange : l’éclaireur voit où tombe l’obus et corrige (« trop court », « à gauche »…).'],
];

export function createBunker(scene, halos, textures) {
  const C = WORLD.cannon;
  const P = new THREE.Vector3(C.x - 18, heightAt(C.x - 18, C.z + 4), C.z + 4);
  const g = new THREE.Group(); g.position.copy(P); scene.add(g);
  const concrete = new THREE.MeshStandardMaterial({ color: '#8a867e', roughness: 0.95 });
  if (textures?.beton) { concrete.map = textures.beton.map; concrete.normalMap = textures.beton.normal; concrete.color.set('#b0aca4'); }
  const sand = new THREE.MeshLambertMaterial({ color: '#8f7d5a', flatShading: true });
  const wood = new THREE.MeshStandardMaterial({ color: '#6b4a30', roughness: 0.8 });
  const W = 9, D = 7, H = 3, T = 0.5; // largeur (x), profondeur (z), hauteur, épaisseur des murs
  const colliders = []; // boîtes alignées (monde) : [minX, minZ, maxX, maxZ]
  const wall = (w, h, d, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), concrete); m.position.set(x, y, z); m.receiveShadow = true; g.add(m);
    colliders.push([P.x + x - w / 2, P.z + z - d / 2, P.x + x + w / 2, P.z + z + d / 2]);
    return m;
  };
  // murs : porte à l'est (x+), fente d'observation au nord (z−)
  wall(T, H, D, -W / 2, H / 2, 0);                       // ouest
  wall(W, H, T, 0, H / 2, D / 2);                        // sud
  wall(W, 1.2, T, 0, 0.6, -D / 2);                       // nord (bas)
  const top = new THREE.Mesh(new THREE.BoxGeometry(W, 1.1, T), concrete); top.position.set(0, H - 0.55, -D / 2); g.add(top); // nord (haut) → fente
  wall(T, H, 2.4, W / 2, H / 2, -D / 2 + 1.2);           // est, partie nord
  wall(T, H, 2.4, W / 2, H / 2, D / 2 - 1.2);            // est, partie sud (porte entre les deux)
  const roof = new THREE.Mesh(new THREE.BoxGeometry(W + 1.2, 0.6, D + 1.2), concrete); roof.position.y = H + 0.3; g.add(roof);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(W, 0.1, D), new THREE.MeshStandardMaterial({ color: '#4a4540', roughness: 1 })); floor.position.y = 0.05; g.add(floor);
  // sacs de sable sur le toit et devant la fente
  for (let i = 0; i < 26; i++) {
    const s = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.6, 3, 6), sand); s.rotation.z = Math.PI / 2;
    const row = Math.floor(i / 13), k = i % 13;
    s.position.set(-W / 2 + 0.6 + k * 0.68, H + 0.85 + row * 0.4, -D / 2 + 0.6 + row * 0.5); s.rotation.y = (Math.random() - 0.5) * 0.3; g.add(s);
  }
  // lampe intérieure (chaude) + lampe extérieure au-dessus de la porte
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffd27a' })); bulb.position.set(0, H - 0.3, 0); g.add(bulb);
  const lamp = new THREE.PointLight('#ffc070', 4, 10, 1.8); lamp.position.set(0, H - 0.5, 0); g.add(lamp);
  halos.add(P.clone().add(new THREE.Vector3(W / 2 + 0.4, H - 0.2, 0)), '#ffc070', 6, 0.12);

  // la table de tir avec sa carte
  const table = new THREE.Group(); table.position.set(-0.8, 0, 0); g.add(table);
  const top2 = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.1, 2.0), wood); top2.position.y = 0.95; table.add(top2);
  for (const [x, z] of [[-1.5, -0.9], [1.5, -0.9], [-1.5, 0.9], [1.5, 0.9]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.95, 0.1), wood); l.position.set(x, 0.47, z); table.add(l); }
  const mapTex = canvasTex(512, 512, () => {});
  const mapMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9), new THREE.MeshBasicMaterial({ map: mapTex })); mapMesh.rotation.x = -Math.PI / 2; mapMesh.position.set(-0.5, 1.01, 0); table.add(mapMesh);
  // règle en laiton + abaque (règle à calcul)
  const brass = new THREE.MeshStandardMaterial({ color: '#c9a043', metalness: 0.8, roughness: 0.35 });
  const ruler = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.02, 0.08), brass); ruler.position.set(-0.5, 1.03, 0.1); ruler.rotation.y = 0.6; table.add(ruler);
  const slide = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.05, 1.6), new THREE.MeshStandardMaterial({ color: '#e8dcc0', roughness: 0.6 })); slide.position.set(1.1, 1.03, 0); table.add(slide);
  const tableWorld = P.clone().add(new THREE.Vector3(-0.8, 0, 0));
  // affiche des consignes (mur sud, à l'intérieur)
  const poster = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.7), new THREE.MeshBasicMaterial({ map: canvasTex(780, 510, drawRules) }));
  poster.position.set(-0.6, 1.8, D / 2 - T / 2 - 0.02); poster.rotation.y = Math.PI; g.add(poster);
  // caisses d'obus typées à l'entrée (une par type)
  SHELL_IDS.forEach((id, i) => {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.6), wood); crate.position.set(W / 2 + 1.2 + i * 1.0, 0.25, D / 2 + 1.4); g.add(crate);
    for (let k = 0; k < 3; k++) { const s = typedShell(id, 0.8); s.rotation.z = Math.PI / 2; s.position.set(W / 2 + 1.2 + i * 1.0, 0.55, D / 2 + 1.25 + k * 0.15); g.add(s); }
    const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.25), new THREE.MeshBasicMaterial({ map: canvasTex(200, 64, (ctx) => { ctx.fillStyle = SHELLS[id].band; ctx.fillRect(0, 0, 200, 64); ctx.fillStyle = '#111'; ctx.font = 'bold 34px Georgia'; ctx.textAlign = 'center'; ctx.fillText(SHELLS[id].short, 100, 44); }) }));
    lab.position.set(W / 2 + 1.2 + i * 1.0, 0.3, D / 2 + 1.71); g.add(lab);
  });
  const cratePos = SHELL_IDS.map((id, i) => ({ id, pos: P.clone().add(new THREE.Vector3(W / 2 + 1.2 + i * 1.0, 0, D / 2 + 1.4)) }));
  colliders.push([P.x + W / 2 + 0.7, P.z + D / 2 + 1.05, P.x + W / 2 + 4.7, P.z + D / 2 + 1.75]);

  // petit mortier à fusées éclairantes, au nord du bunker
  const mortar = new THREE.Group(); mortar.position.set(P.x + 2, heightAt(P.x + 2, P.z - 8), P.z - 8); scene.add(mortar);
  const steel = new THREE.MeshStandardMaterial({ color: '#3d4540', metalness: 0.6, roughness: 0.5 });
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 0.12, 10), steel); plate.position.y = 0.06; mortar.add(plate);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.3, 10), steel); tube.position.set(0, 0.6, -0.2); tube.rotation.x = -0.35; mortar.add(tube);
  const bip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 5), steel); bip.position.set(0, 0.45, -0.6); bip.rotation.x = 0.4; mortar.add(bip);
  for (let i = 0; i < 4; i++) { const f = typedShell('FU', 0.5); f.position.set(0.8, 0.2, -0.3 + i * 0.15); f.rotation.z = Math.PI / 2; mortar.add(f); }

  return { group: g, pos: P, colliders, tableWorld, mapTex, cratePos, mortarPos: mortar.position.clone(), mortar, lamp };
}

function drawRules(ctx, w, h) {
  ctx.fillStyle = '#efe2c0'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#5a3a1e'; ctx.lineWidth = 8; ctx.strokeRect(6, 6, w - 12, h - 12);
  ctx.fillStyle = '#2a1a0a'; ctx.font = 'bold 34px Georgia'; ctx.textAlign = 'center';
  ctx.fillText('CONSIGNES — MUNITIONS', w / 2, 52);
  ctx.textAlign = 'left';
  let y = 100;
  for (const [who, id, txt] of RULES) {
    ctx.fillStyle = SHELLS[id].band; ctx.fillRect(28, y - 22, 26, 26); ctx.strokeStyle = '#2a1a0a'; ctx.lineWidth = 2; ctx.strokeRect(28, y - 22, 26, 26);
    ctx.fillStyle = '#2a1a0a'; ctx.font = 'bold 22px Georgia'; ctx.fillText(`${who} → ${SHELLS[id].name.toUpperCase()}`, 66, y);
    ctx.font = '17px Georgia';
    wrap(ctx, txt, 66, y + 24, w - 96, 21);
    y += 104;
  }
}
function wrap(ctx, txt, x, y, maxW, lh) {
  let line = '';
  for (const word of txt.split(' ')) {
    const t = line ? line + ' ' + word : word;
    if (ctx.measureText(t).width > maxW) { ctx.fillText(line, x, y); y += lh; line = word; } else line = t;
  }
  if (line) ctx.fillText(line, x, y);
}

// ---------------------------------------------------------------------------
// Écran de la table de tir (s'ouvre avec E devant la table)
export class FiringTable {
  constructor(paperMap, cannon, onNote) {
    this.map = paperMap; this.cannon = cannon; this.onNote = onNote;
    this.pin = null; this.open = false;
    const el = document.createElement('div'); el.id = 'table-ui'; el.className = 'hidden';
    el.innerHTML = `
      <div class="tb-paper">
        <div class="tb-left"><canvas id="tb-map" width="560" height="560"></canvas><div class="tb-hint">Clique sur la carte ou tape les coordonnées de l’éclaireur.</div></div>
        <div class="tb-right">
          <h2>TABLE DE TIR</h2>
          <div class="tb-in">X <input id="tb-x" type="number" step="1"> Y <input id="tb-y" type="number" step="1"> <button id="tb-go">Placer</button></div>
          <div class="tb-marks" id="tb-marks"></div>
          <div class="tb-read" id="tb-read">—</div>
          <table class="tb-abaque" id="tb-abaque"></table>
          <div class="tb-foot">La règle donne l’<b>azimut</b> et la <b>distance</b>. L’abaque donne la <b>hausse</b> selon l’obus et la charge. Recopie les nombres sur le pupitre du canon.</div>
          <button id="tb-note">Noter dans le carnet</button> <button id="tb-close">Fermer (E)</button>
        </div>
      </div>`;
    document.body.appendChild(el); this.el = el;
    this.canvas = el.querySelector('#tb-map');
    this.canvas.addEventListener('click', (e) => { const p = this.map.pick(this.canvas, e); this.setPin(p.x, p.z); });
    el.querySelector('#tb-go').addEventListener('click', () => { const X = +el.querySelector('#tb-x').value, Y = +el.querySelector('#tb-y').value; const p = fromGrid(X, Y); this.setPin(p.x, p.z); });
    el.querySelector('#tb-close').addEventListener('click', () => this.toggle(false));
    el.querySelector('#tb-note').addEventListener('click', () => this.note());
    el.addEventListener('keydown', (e) => { if (e.code === 'Enter') el.querySelector('#tb-go').click(); e.stopPropagation(); });
  }
  toggle(on = !this.open) {
    this.open = on; this.el.classList.toggle('hidden', !on);
    if (on) { this.renderMarks(); this.redraw(); setTimeout(() => this.el.querySelector('#tb-x').focus(), 30); }
    else document.activeElement?.blur?.();
  }
  renderMarks() {
    const box = this.el.querySelector('#tb-marks');
    box.innerHTML = this.map.marks.length ? 'Marques : ' + this.map.marks.map((m, i) => `<button data-i="${i}">${i + 1} · X ${m.X} Y ${m.Y}</button>`).join(' ') : '<i>Aucune marque de l’éclaireur pour l’instant.</i>';
    box.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { const m = this.map.marks[+b.dataset.i]; const p = fromGrid(m.X, m.Y); this.el.querySelector('#tb-x').value = m.X; this.el.querySelector('#tb-y').value = m.Y; this.setPin(p.x, p.z); }));
  }
  setPin(x, z) {
    this.pin = { x, z };
    const g = toGrid(x, z);
    this.el.querySelector('#tb-x').value = g.X; this.el.querySelector('#tb-y').value = g.Y;
    this.compute(); this.redraw();
  }
  compute() {
    if (!this.pin) return;
    const piv = this.cannon.pivotWorld();
    const { az, dist } = azimuthTo(piv, this.pin.x, this.pin.z);
    const alt = heightAt(this.pin.x, this.pin.z);
    const dh = alt + 0.5 - piv.y;
    this.sol = { az, dist, alt, dh, X: toGrid(this.pin.x, this.pin.z).X, Y: toGrid(this.pin.x, this.pin.z).Y, rows: {} };
    this.el.querySelector('#tb-read').innerHTML = `AZIMUT <b>${az.toFixed(1)}°</b> · DISTANCE <b>${Math.round(dist)} m</b> · ALTITUDE <b>${Math.round(alt)} m</b> (Δh ${Math.round(dh)} m)`;
    let html = '<tr><th>Hausse</th>' + [1, 2, 3].map((c) => `<th>Charge ${c}<br><small>${CHARGES[c]} m/s</small></th>`).join('') + '</tr>';
    for (const id of SHELL_IDS) {
      html += `<tr><td><span class="sw" style="background:${SHELLS[id].band}"></span>${SHELLS[id].name}</td>`;
      for (const c of [1, 2, 3]) {
        const r = dist < 40 ? null : elevationFor(dist, dh, c, id);
        this.sol.rows[id + c] = r;
        html += `<td>${r ? `<b>${r.el.toFixed(1)}°</b><br><small>${r.time.toFixed(1)} s</small>` : '<small>hors portée</small>'}</td>`;
      }
      html += '</tr>';
    }
    this.el.querySelector('#tb-abaque').innerHTML = html;
  }
  note() {
    if (!this.sol) return;
    this.onNote?.(this.sol);
  }
  redraw() { this.map.draw(this.canvas, { pin: this.pin }); }
  // carte miniature sur la table 3D
  paintTableTexture(tex) { this.map.draw(tex.image, { pin: this.pin }); tex.needsUpdate = true; }
}
