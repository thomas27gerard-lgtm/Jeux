import * as THREE from 'three';

// Pupitre de tir vintage monté sur le canon, devant le siège du pointeur :
// tambours à chiffres mécaniques (comme un vieux compteur), manivelle de pointage,
// cadran à aiguille de distance, voyants et levier de tir.

const brass = new THREE.MeshStandardMaterial({ color: '#b8893b', metalness: 0.9, roughness: 0.35 });
const darkBrass = new THREE.MeshStandardMaterial({ color: '#6b4f25', metalness: 0.8, roughness: 0.5 });
const bakelite = new THREE.MeshStandardMaterial({ color: '#2a1d16', roughness: 0.6 });
const steel = new THREE.MeshStandardMaterial({ color: '#555b5a', metalness: 0.7, roughness: 0.4 });
const redKnob = new THREE.MeshStandardMaterial({ color: '#b3261e', roughness: 0.4 });

function digitTexture(txt, { bg = '#efe6cf', fg = '#1a120a' } = {}) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, 0, 64, 6); g.fillRect(0, 58, 64, 6);
  g.fillStyle = fg; g.font = 'bold 50px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(txt, 32, 36);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function labelTexture(txt, w = 256, h = 64, size = 36) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#1b130d'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#b8893b'; g.lineWidth = 4; g.strokeRect(3, 3, w - 6, h - 6);
  g.fillStyle = '#e8d2a0'; g.font = `bold ${size}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(txt, w / 2, h / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const MAT_CACHE = {};
function faceMat(txt, red = false) {
  const k = txt + red;
  if (!MAT_CACHE[k]) MAT_CACHE[k] = new THREE.MeshBasicMaterial({ map: digitTexture(txt, red ? { bg: '#d9c9a3', fg: '#7a1a10' } : txt.length > 1 ? { bg: '#efe6cf', fg: '#1a3a5a' } : undefined) });
  return MAT_CACHE[k];
}
const KINDS = {
  digit: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'],
  sign: ['+', '−'],
  charge: ['1', '2', '3'],
  shell: ['AP', 'HE', 'SH', 'FU'],
};

// Tambour mécanique : les valeurs sont répétées pour faire au moins 8 faces
class Drum {
  constructor(kind, R = 0.07, width = 0.075) {
    this.kind = kind; this.values = KINDS[kind]; this.value = 0; this.angle = 0;
    this.group = new THREE.Group();
    this.roll = new THREE.Group(); this.group.add(this.roll);
    const len = this.values.length;
    const n = len * Math.ceil(8 / len); this.n = n;
    const fh = 2 * R * Math.tan(Math.PI / n) * 1.02;
    const geo = new THREE.PlaneGeometry(width, fh);
    this.faces = [];
    for (let i = 0; i < n; i++) {
      const th = (i / n) * Math.PI * 2;
      const f = new THREE.Mesh(geo, faceMat(this.values[i % len], kind === 'sign'));
      f.position.set(0, R * Math.sin(th), R * Math.cos(th));
      f.rotation.x = -th;
      f.userData.drum = this;
      this.roll.add(f); this.faces.push(f);
    }
    for (const sx of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.08, R * 1.08, 0.006, 20), darkBrass);
      side.rotation.z = Math.PI / 2; side.position.x = sx * (width / 2 + 0.003); this.roll.add(side);
    }
  }
  set(v) { const n = this.values.length; this.value = ((v % n) + n) % n; }
  step(d) { this.set(this.value + d); }
  get label() { return this.values[this.value]; }
  update(dt) {
    const target = (this.value / this.n) * Math.PI * 2;
    let diff = target - this.angle;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.angle += diff * Math.min(1, dt * 12);
    this.roll.rotation.x = this.angle;
  }
}

export class DialConsole {
  constructor(parent) {
    // parent = tourelle du canon. Position devant le siège (gauche du canon).
    const g = new THREE.Group();
    g.position.set(-2.1, 2.12, 1.25);
    g.rotation.x = -0.75;
    parent.add(g);
    this.group = g;

    // boîtier
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.56, 0.16), bakelite); body.position.z = -0.08; g.add(body);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.06), brass); rim.position.z = -0.12; g.add(rim);
    for (const [x, y] of [[-0.4, 0.26], [0.4, 0.26], [-0.4, -0.26], [0.4, -0.26]]) {
      const v = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 6), brass); v.rotation.x = Math.PI / 2; v.position.set(x, y, 0.005); g.add(v);
    }
    // plaque de titre
    const title = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.07), new THREE.MeshBasicMaterial({ map: labelTexture('POINTAGE', 256, 40, 28) }));
    title.position.set(-0.1, 0.235, 0.002); g.add(title);
    // support
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.8, 8), steel); post.position.set(0, -0.9, -0.55); post.rotation.x = 0.75; g.add(post);

    // rangées : AZIMUT (ddd.d), HAUSSE (±dd.d), CHARGE et OBUS
    this.rows = [];
    this.drums = [];
    const ROWS = [
      { name: 'AZ', y: 0.15, kinds: ['digit', 'digit', 'digit', 'digit'], dot: 3 },
      { name: 'HS', y: 0.02, kinds: ['sign', 'digit', 'digit', 'digit'], dot: 3 },
      { name: 'CH', y: -0.11, kinds: ['charge', 'shell'], wide: [0, 1] },
    ];
    ROWS.forEach((row, r) => {
      const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.06), new THREE.MeshBasicMaterial({ map: labelTexture(row.name, 96, 64, 40) }));
      lab.position.set(-0.36, row.y, 0.002); g.add(lab);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.09, 0.02), darkBrass); frame.position.set(-0.06, row.y, -0.02); g.add(frame);
      const drums = [];
      let x = -0.21;
      row.kinds.forEach((k, i) => {
        const wide = k === 'shell';
        const d = new Drum(k, 0.07, wide ? 0.12 : 0.075);
        if (i === row.dot) x += 0.022; // virgule
        d.group.position.set(x + (wide ? 0.08 : 0), row.y, -0.06);
        x += wide ? 0.2 : 0.085;
        d.row = r; d.idx = i;
        g.add(d.group); this.drums.push(d); drums.push(d);
      });
      if (row.dot) {
        const dot = new THREE.Mesh(new THREE.CircleGeometry(0.008, 8), new THREE.MeshBasicMaterial({ color: '#e8d2a0' }));
        dot.position.set(-0.21 + 0.085 * 3 - 0.003, row.y - 0.03, 0.004); g.add(dot);
      }
      this.rows.push(drums);
    });
    this.rows[2][0].set(1); // charge 2 par défaut
    this.rows[2][1].set(1); // obus explosif
    this.cursor = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.025, 3), new THREE.MeshBasicMaterial({ color: '#ffcf6b' }));
    this.cursor.rotation.z = Math.PI; g.add(this.cursor);
    this.sel = { row: 0, idx: 0 };

    // cadran de distance (aiguille)
    const gauge = new THREE.Group(); gauge.position.set(0.27, 0.02, 0.0); g.add(gauge);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.11, 32), new THREE.MeshBasicMaterial({ map: this.gaugeTexture() })); face.position.z = 0.003; gauge.add(face);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.012, 6, 32), brass); gauge.add(ring);
    this.needle = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.09, 0.004), new THREE.MeshBasicMaterial({ color: '#a01c10' }));
    this.needle.geometry.translate(0, 0.04, 0); this.needle.position.z = 0.008; gauge.add(this.needle);
    this.needleAngle = -2.2; this.needleTarget = -2.2;

    // voyants : PRÊT (vert) et munitions (6 petites ampoules)
    this.readyLamp = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), new THREE.MeshBasicMaterial({ color: '#203020' }));
    this.readyLamp.position.set(0.27, -0.17, 0.01); g.add(this.readyLamp);
    this.ammoLamps = [];
    for (let i = 0; i < 6; i++) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshBasicMaterial({ color: '#2a2010' }));
      l.position.set(-0.2 + i * 0.05, -0.22, 0.01); g.add(l); this.ammoLamps.push(l);
    }

    // manivelle de pointage (à droite du pupitre)
    this.crank = new THREE.Group(); this.crank.position.set(0.52, -0.05, -0.05); g.add(this.crank);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.012, 6, 20), brass); wheel.rotation.y = Math.PI / 2; this.crank.add(wheel);
    for (let i = 0; i < 3; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.18, 0.008), brass); sp.rotation.x = (i / 3) * Math.PI; this.crank.add(sp); }
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.08, 8), bakelite); handle.rotation.z = Math.PI / 2; handle.position.set(0.04, 0.09, 0); this.crank.add(handle);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.06, 8), steel); hub.rotation.z = Math.PI / 2; this.crank.add(hub);
    this.crankHit = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ visible: false })); this.crank.add(this.crankHit);
    this.crankHit.userData.action = 'aim';

    // levier de tir (à droite du siège, attaché à la tourelle)
    this.lever = new THREE.Group(); this.lever.position.set(-1.5, 1.85, 2.05); parent.add(this.lever);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.3), steel); base.position.y = -0.04; this.lever.add(base);
    // secteur cranté du levier
    const sector = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 16, 1, false, -0.8, 1.6), darkBrass);
    sector.rotation.z = Math.PI / 2; sector.position.x = 0.06; this.lever.add(sector);
    this.leverArm = new THREE.Group(); this.lever.add(this.leverArm);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.55, 8), steel); arm.position.y = 0.27; this.leverArm.add(arm);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), redKnob); knob.position.y = 0.56; this.leverArm.add(knob);
    this.leverArm.rotation.x = -0.45;
    this.leverHit = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.75, 0.3), new THREE.MeshBasicMaterial({ visible: false }));
    this.leverHit.position.y = 0.3; this.leverArm.add(this.leverHit);
    this.leverHit.userData.action = 'fire';
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.05), new THREE.MeshBasicMaterial({ map: labelTexture('FEU', 128, 40, 30) }));
    plate.position.set(-0.09, 0.0, 0.0); plate.rotation.y = -Math.PI / 2; this.lever.add(plate);
    this.leverPull = 0;
    this.crankSpin = 0;

    this.clickables = [...this.drums.flatMap((d) => d.faces), this.crankHit, this.leverHit];
  }

  gaugeTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#efe4c8'; g.beginPath(); g.arc(128, 128, 126, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#2a1a10'; g.fillStyle = '#2a1a10'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i <= 10; i++) {
      const a = -2.2 + (i / 10) * 4.4; // radians, 0 en haut
      const x = 128 + Math.sin(a) * 100, y = 128 - Math.cos(a) * 100;
      g.lineWidth = i % 2 ? 2 : 4;
      g.beginPath(); g.moveTo(x, y); g.lineTo(128 + Math.sin(a) * (i % 2 ? 88 : 82), 128 - Math.cos(a) * (i % 2 ? 88 : 82)); g.stroke();
      if (i % 2 === 0) { g.font = 'bold 20px Georgia'; g.fillText(String(i), 128 + Math.sin(a) * 66, 128 - Math.cos(a) * 66); }
    }
    g.font = 'italic 18px Georgia'; g.fillText('× 100 m', 128, 178);
    g.fillStyle = '#9b1c10'; g.fillRect(128 + Math.sin(1.6) * 80, 128 - Math.cos(1.6) * 80, 6, 6);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  // lecture des valeurs encodées
  get az() { const d = this.rows[0]; return d[0].value * 100 + d[1].value * 10 + d[2].value + d[3].value / 10; }
  get el() { const d = this.rows[1]; const n = d[1].value * 10 + d[2].value + d[3].value / 10; return d[0].value === 1 ? -n : n; }
  get charge() { return this.rows[2][0].value + 1; }
  get shell() { return this.rows[2][1].label; }
  setAz(v) { const a = Math.round(((v % 360) + 360) % 360 * 10); const d = this.rows[0]; d[0].set(Math.floor(a / 1000)); d[1].set(Math.floor(a / 100) % 10); d[2].set(Math.floor(a / 10) % 10); d[3].set(a % 10); }
  setEl(v) { const a = Math.min(999, Math.round(Math.abs(v) * 10)); const d = this.rows[1]; d[0].set(v < 0 ? 1 : 0); d[1].set(Math.floor(a / 100)); d[2].set(Math.floor(a / 10) % 10); d[3].set(a % 10); }
  setShell(id) { const i = KINDS.shell.indexOf(id); if (i >= 0) this.rows[2][1].set(i); }

  select(row, idx) { this.sel.row = (row + this.rows.length) % this.rows.length; this.sel.idx = Math.max(0, Math.min(this.rows[this.sel.row].length - 1, idx)); }
  moveSel(d) {
    let r = this.sel.row, i = this.sel.idx + d;
    if (i >= this.rows[r].length) { r = (r + 1) % this.rows.length; i = 0; }
    if (i < 0) { r = (r - 1 + this.rows.length) % this.rows.length; i = this.rows[r].length - 1; }
    this.select(r, i);
  }
  stepSel(d) { this.rows[this.sel.row][this.sel.idx].step(d); }
  typeDigit(n) {
    let drum = this.rows[this.sel.row][this.sel.idx];
    if (drum.kind === 'sign') { this.moveSel(1); drum = this.rows[this.sel.row][this.sel.idx]; }
    if (drum.kind === 'digit') drum.set(n);
    else if (drum.kind === 'charge') { if (n >= 1 && n <= 3) drum.set(n - 1); }
    else if (drum.kind === 'shell') { if (n >= 1 && n <= 4) drum.set(n - 1); }
    this.moveSel(1);
  }
  toggleSign() { this.rows[1][0].step(1); }

  // clic souris sur un tambour : moitié haute = +1, moitié basse = -1
  click(hit) {
    const o = hit.object;
    if (o.userData.action) return o.userData.action;
    const drum = o.userData.drum;
    if (!drum) return null;
    const local = drum.group.worldToLocal(hit.point.clone());
    drum.step(local.y > 0 ? 1 : -1);
    this.select(drum.row, drum.idx);
    return 'drum';
  }

  pullLever() { this.leverPull = 1; }

  update(dt, { aiming, ready, ammo, dist }) {
    void 0;
    this.drums.forEach((d) => d.update(dt));
    const sd = this.rows[this.sel.row][this.sel.idx];
    this.cursor.position.set(sd.group.position.x, sd.group.position.y - 0.065, 0.01);
    // aiguille : distance en centaines de mètres (0 à 1000 m)
    if (dist != null) this.needleTarget = -2.2 + Math.min(1, dist / 1000) * 4.4;
    this.needleAngle += (this.needleTarget - this.needleAngle) * Math.min(1, dt * 3) + (aiming ? Math.sin(performance.now() * 0.05) * 0.01 : 0);
    this.needle.rotation.z = -this.needleAngle;
    this.readyLamp.material.color.set(ready ? '#5dff6a' : (aiming ? (Math.sin(performance.now() * 0.02) > 0 ? '#ffb02e' : '#3a2a10') : '#3a1410'));
    this.ammoLamps.forEach((l, i) => l.material.color.set(i < ammo ? '#ffc35c' : '#2a2010'));
    // manivelle tourne pendant le pointage
    if (aiming) this.crankSpin += dt * 9;
    this.crank.rotation.x = -this.crankSpin;
    // levier : tiré puis revient
    if (this.leverPull > 0) this.leverPull = Math.max(0, this.leverPull - dt * 1.2);
    this.leverArm.rotation.x = -0.45 + Math.sin(Math.min(1, this.leverPull) * Math.PI) * 1.1;
  }
}
