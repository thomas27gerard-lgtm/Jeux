// Les repères dessinés par-dessus le jeu, sur une seule toile : les pseudos et les barres de vie au-dessus des têtes et
// des engins, les flèches rouges vers les ennemis, et la minicarte. Rien ici ne change la partie : on lit, on dessine.
import * as THREE from 'three/webgpu';

/** Un joueur ou un engin : où (juste au-dessus de lui), son nom, sa vie (0 à 1, null : pas de barre). */
export interface Etiquette {
  x: number;
  y: number;
  z: number;
  nom?: string;
  couleur?: string;
  vie: number | null;
  /** C'est le mien : pas de nom, la barre un peu plus grande. */
  moi?: boolean;
}
export interface Point {
  x: number;
  y: number;
}
export interface Ennemi extends Point {
  z: number;
  gros?: boolean;
}
/** Ce que montre la minicarte. */
export interface Plan2D {
  moi: Point & { cap: number };
  joueurs: (Point & { couleur: string; cap: number })[];
  engins: Point[];
  tours: (Point & { r: number; tombee: boolean; ici: boolean })[];
  chateau: Point & { r: number };
  camp: Point;
  trou: (Point & { r: number }) | null;
  garage: Point | null;
  rampes: (Point & { cap: number; long: number; large: number })[];
  riviere: [number, number][];
  limite: number;
}
const [VERT, ORANGE, ROUGE] = ['#58d468', '#ffb02e', '#ff3d30'];
const teinteVie = (v: number) => (v > 0.6 ? VERT : v > 0.3 ? ORANGE : ROUGE);
/** Jusqu'où une flèche montre un ennemi (m) ; le rayon de la minicarte (m, puis pixels). */
const VUE = 130;
const [PORTEE, RAYON] = [95, 88];

export class Reperes {
  private readonly toile: HTMLCanvasElement;
  private readonly c: CanvasRenderingContext2D;
  private readonly p = new THREE.Vector3();
  private readonly o = new THREE.Vector3();
  constructor(toile: HTMLCanvasElement) {
    this.toile = toile;
    this.c = toile.getContext('2d')!;
  }
  vider(): void {
    this.c.clearRect(0, 0, this.toile.width, this.toile.height);
  }
  /** Où un point tombe à l'écran ; `devant` : la caméra le regarde. */
  private vers(cam: THREE.Camera, x: number, y: number, z: number): { x: number; y: number; devant: boolean; d: number } {
    const d = this.p.set(x, y, z).distanceTo(cam.position);
    this.o.copy(this.p).applyMatrix4(cam.matrixWorldInverse);
    const devant = this.o.z < -0.3;
    this.p.project(cam);
    return { x: (this.p.x / 2 + 0.5) * innerWidth, y: (0.5 - this.p.y / 2) * innerHeight, devant, d };
  }
  dessiner(cam: THREE.Camera, noms: Etiquette[], ennemis: Ennemi[], plan: Plan2D | null, t: number): void {
    const k = Math.min(2, devicePixelRatio);
    const [w, h] = [Math.round(innerWidth * k), Math.round(innerHeight * k)];
    if (this.toile.width !== w || this.toile.height !== h) [this.toile.width, this.toile.height] = [w, h];
    const { c } = this;
    c.setTransform(k, 0, 0, k, 0, 0);
    c.clearRect(0, 0, innerWidth, innerHeight);
    c.lineJoin = 'round';
    this.fleches(cam, ennemis, t);
    for (const e of noms) this.etiquette(cam, e);
    if (plan) this.carte(plan, ennemis, t);
  }

  private etiquette(cam: THREE.Camera, e: Etiquette): void {
    const q = this.vers(cam, e.x, e.y, e.z);
    if (!q.devant || q.d > 220 || q.x < -80 || q.x > innerWidth + 80 || q.y < -40 || q.y > innerHeight + 40) return;
    const { c } = this;
    const s = Math.max(0.62, Math.min(1.15, 24 / q.d)) * (e.moi ? 1.1 : 1);
    c.globalAlpha = q.d > 160 ? (220 - q.d) / 60 : 1;
    if (e.vie !== null) {
      const [l, g] = [84 * s, 9 * s];
      const [x, y] = [q.x - l / 2, q.y - g];
      c.fillStyle = 'rgba(8,9,12,.8)';
      c.fillRect(x - 2, y - 2, l + 4, g + 4);
      c.fillStyle = teinteVie(e.vie);
      c.fillRect(x, y, l * Math.max(0, Math.min(1, e.vie)), g);
      // Des crans, pour lire d'un coup d'œil
      c.fillStyle = 'rgba(8,9,12,.55)';
      for (let n = 1; n < 5; n++) c.fillRect(x + (l * n) / 5 - 0.75, y, 1.5, g);
    }
    if (e.nom) {
      c.font = `800 ${Math.round(17 * s)}px system-ui, sans-serif`;
      c.textAlign = 'center';
      c.lineWidth = 4;
      c.strokeStyle = 'rgba(0,0,0,.8)';
      const y = q.y - (e.vie === null ? 2 : 16 * s);
      c.strokeText(e.nom, q.x, y);
      c.fillStyle = e.couleur ?? '#fff';
      c.fillText(e.nom, q.x, y);
    }
    c.globalAlpha = 1;
  }

  /** Au-dessus de ceux qu'on voit, un chevron ; vers les autres, une flèche au bord, une par direction, avec leur nombre. */
  private fleches(cam: THREE.Camera, ennemis: Ennemi[], t: number): void {
    const { c } = this;
    const bords = new Map<number, { n: number; d: number; a: number }>();
    const [cx, cy] = [innerWidth / 2, innerHeight / 2];
    const vus: { x: number; y: number; d: number; gros?: boolean }[] = [];
    for (const e of ennemis) {
      const q = this.vers(cam, e.x, e.y, e.z + (e.gros ? 3.4 : 2.5));
      if (q.d > VUE) continue;
      if (q.devant && q.x > 24 && q.x < innerWidth - 24 && q.y > 24 && q.y < innerHeight - 24) {
        vus.push({ ...q, gros: e.gros });
        continue;
      }
      // (Derrière la caméra, la projection est à l'envers)
      const a = q.devant ? Math.atan2(q.y - cy, q.x - cx) : Math.atan2(Math.abs(cy - q.y) + 60, cx - q.x);
      const cle = Math.round(a / 0.42);
      const b = bords.get(cle);
      if (!b) bords.set(cle, { n: 1, d: q.d, a });
      else {
        b.n++;
        if (q.d < b.d) [b.d, b.a] = [q.d, a];
      }
    }
    vus.sort((a, b) => a.d - b.d);
    const saut = Math.sin(t * 5) * 2;
    c.strokeStyle = 'rgba(40,0,0,.85)';
    c.fillStyle = ROUGE;
    c.lineWidth = 2;
    for (const v of vus.slice(0, 30)) {
      const s = Math.max(4, Math.min(10, 190 / v.d)) * (v.gros ? 1.2 : 1);
      c.beginPath();
      c.moveTo(v.x - s, v.y - s * 1.3 + saut);
      c.lineTo(v.x + s, v.y - s * 1.3 + saut);
      c.lineTo(v.x, v.y + saut);
      c.closePath();
      c.stroke();
      c.fill();
    }
    const [rx, ry] = [cx - 54, cy - 74];
    for (const b of bords.values()) {
      const [ux, uy] = [Math.cos(b.a), Math.sin(b.a)];
      const r = 1 / Math.hypot(ux / rx, uy / ry);
      const s = b.d < 40 ? 17 + Math.sin(t * 9) * 2 : 13;
      c.save();
      c.globalAlpha = Math.max(0.45, 1 - b.d / 170);
      c.translate(cx + ux * r, cy + uy * r);
      c.rotate(b.a);
      c.beginPath();
      c.moveTo(s, 0);
      c.lineTo(-s * 0.7, -s * 0.75);
      c.lineTo(-s * 0.3, 0);
      c.lineTo(-s * 0.7, s * 0.75);
      c.closePath();
      c.stroke();
      c.fill();
      c.restore();
      if (b.n > 1) {
        c.font = '800 13px system-ui, sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = '#fff';
        const [x, y] = [cx + ux * (r - 26), cy + uy * (r - 26)];
        c.lineWidth = 3;
        c.strokeText(String(b.n), x, y);
        c.fillText(String(b.n), x, y);
        c.lineWidth = 2;
        c.fillStyle = ROUGE;
        c.textBaseline = 'alphabetic';
      }
    }
    c.globalAlpha = 1;
  }

  /** Ce qui est devant moi est en haut. */
  private carte(q: Plan2D, ennemis: Ennemi[], t: number): void {
    const { c } = this;
    const z = innerWidth >= 2000 ? 1.3 : 1;
    const R = RAYON * z;
    const e = R / PORTEE;
    const [X, Y] = [innerWidth - R - 18, innerHeight - R - 128 * z];
    const [cs, sn] = [Math.cos(Math.PI / 2 - q.moi.cap), Math.sin(Math.PI / 2 - q.moi.cap)];
    const sur = (x: number, y: number): [number, number] => {
      const [dx, dy] = [(x - q.moi.x) * e, (y - q.moi.y) * e];
      return [dx * cs - dy * sn, -(dx * sn + dy * cs)];
    };
    c.save();
    c.translate(X, Y);
    c.beginPath();
    c.arc(0, 0, R, 0, 7);
    c.fillStyle = 'rgba(28,40,24,.78)';
    c.fill();
    c.save();
    c.clip();
    const rond = (p: Point, r: number, couleur: string, bord?: string) => {
      const [x, y] = sur(p.x, p.y);
      c.beginPath();
      c.arc(x, y, r, 0, 7);
      c.fillStyle = couleur;
      c.fill();
      if (bord) (c.strokeStyle = bord), (c.lineWidth = 1.5), c.stroke();
    };
    if (q.riviere.length) {
      c.beginPath();
      q.riviere.forEach(([x, y], n) => c[n ? 'lineTo' : 'moveTo'](...sur(x, y)));
      c.strokeStyle = '#3f8fd8';
      c.lineWidth = 16 * e;
      c.stroke();
    }
    // Le bord du terrain
    const [ox, oy] = sur(0, 0);
    c.beginPath();
    c.arc(ox, oy, q.limite * e, 0, 7);
    c.strokeStyle = '#c9bfa8';
    c.lineWidth = 3;
    c.stroke();
    rond(q.chateau, q.chateau.r * e, 'rgba(170,168,160,.28)', '#b9b6ad');
    if (q.trou) rond(q.trou, Math.max(5, q.trou.r * e), '#050506', '#8a8f98');
    for (const r of q.rampes) {
      const [x, y] = sur(r.x, r.y);
      c.save();
      c.translate(x, y);
      c.rotate(Math.PI / 2 - (r.cap - q.moi.cap) - Math.PI / 2 - Math.PI / 2);
      c.fillStyle = '#e6c04a';
      c.fillRect((-r.long / 2) * e, (-r.large / 2) * e, r.long * e, Math.max(3, r.large * e));
      c.restore();
    }
    for (const o of q.tours) rond(o, Math.max(4, o.r * e), o.tombee ? 'rgba(120,110,100,.45)' : o.ici ? '#ffb02e' : '#c08b52', o.tombee ? undefined : '#2a1a0a');
    const signe = (p: Point, s: string) => {
      // (Au bord de la carte quand c'est plus loin)
      let [x, y] = sur(p.x, p.y);
      const d = Math.hypot(x, y);
      if (d > R - 9) [x, y] = [(x * (R - 9)) / d, (y * (R - 9)) / d];
      c.font = `${Math.round(14 * z)}px system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(s, x, y);
    };
    c.fillStyle = '#fff';
    signe(q.camp, '⛺');
    if (q.garage) signe(q.garage, '🔧');
    for (const m of q.engins) rond(m, 3, '#d9dde2');
    const pouls = 2.6 + Math.sin(t * 6) * 0.5;
    for (const m of ennemis) rond(m, m.gros ? pouls + 1 : pouls, ROUGE);
    const fleche = (x: number, y: number, a: number, s: number, couleur: string) => {
      c.save();
      c.translate(x, y);
      c.rotate(a);
      c.beginPath();
      c.moveTo(0, -s);
      c.lineTo(s * 0.75, s * 0.8);
      c.lineTo(0, s * 0.4);
      c.lineTo(-s * 0.75, s * 0.8);
      c.closePath();
      c.fillStyle = couleur;
      c.strokeStyle = '#000';
      c.lineWidth = 1.5;
      c.stroke();
      c.fill();
      c.restore();
    };
    for (const j of q.joueurs) {
      let [x, y] = sur(j.x, j.y);
      const d = Math.hypot(x, y);
      if (d > R - 7) [x, y] = [(x * (R - 7)) / d, (y * (R - 7)) / d];
      fleche(x, y, q.moi.cap - j.cap, 6, j.couleur);
    }
    fleche(0, 0, 0, 8, '#fff');
    c.restore();
    c.beginPath();
    c.arc(0, 0, R, 0, 7);
    c.strokeStyle = 'rgba(255,255,255,.5)';
    c.lineWidth = 2;
    c.stroke();
    c.restore();
    c.textBaseline = 'alphabetic';
  }
}
