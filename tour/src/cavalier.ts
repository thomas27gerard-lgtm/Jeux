// Le chevalier et son cheval (modèles de Polyfork, préparés par scripts/cavalier.mjs) : une forme par pose du galop
// pour la charge, et une forme par membre pour les pantins (voir carnage.ts). x devant, z en haut.
import * as THREE from 'three/webgpu';

/** Ils sont dessinés un peu plus grands que nature : on les voit venir de loin. */
export const TAILLE = 1.15;
interface EnTete {
  images: number;
  os: number;
  sommets: number;
  /** Le bâton du pantin que suit chaque os : 0 à 11 le cheval, 12 à 22 le chevalier (22 : sa lance). */
  porte: number[];
  repos: number[];
  cheval: number[][];
  chevalier: number[][];
  galop: number[][];
}
export interface Cavaliers {
  galop: THREE.BufferGeometry[];
  cheval: number[][];
  chevalier: number[][];
  /** La forme (en place, au repos) de ce que porte chaque bâton : 12 du cheval, puis 11 du chevalier. */
  membres: THREE.BufferGeometry[];
}

export async function chargerCavaliers(): Promise<Cavaliers> {
  const r = await fetch('modeles/cavalier.bin');
  if (!r.ok) throw new Error(`Cavaliers introuvables (${r.status})`);
  const b = await r.arrayBuffer();
  const long = new DataView(b).getUint32(0, true);
  const t = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, long))) as EnTete;
  const n = t.sommets;
  let d = 4 + long;
  const pos = new Int16Array(b, d, 3 * n);
  const nor = new Int8Array(b, (d += 6 * n), 3 * n);
  const cou = new Uint8Array(b, (d += 3 * n), 3 * n);
  const ind = new Uint8Array(b, (d += 3 * n), 4 * n);
  const poi = new Uint8Array(b, (d += 4 * n), 4 * n);

  const couleurs = new Float32Array(3 * n);
  const c = new THREE.Color();
  for (let k = 0; k < n; k++) c.setRGB(cou[3 * k] / 255, cou[3 * k + 1] / 255, cou[3 * k + 2] / 255, THREE.SRGBColorSpace).toArray(couleurs, 3 * k);
  const couleur = new THREE.BufferAttribute(couleurs, 3);
  /** Les sommets dans une pose (12 nombres par os : trois lignes de matrice). */
  const poser = (m: number[]) => {
    const [p, q] = [new Float32Array(3 * n), new Float32Array(3 * n)];
    for (let k = 0; k < n; k++) {
      const [x, y, z] = [pos[3 * k] / 1e4, pos[3 * k + 1] / 1e4, pos[3 * k + 2] / 1e4];
      const [a, e, i] = [nor[3 * k] / 127, nor[3 * k + 1] / 127, nor[3 * k + 2] / 127];
      let total = 0;
      for (let j = 0; j < 4; j++) {
        const w = poi[4 * k + j];
        if (!w) continue;
        total += w;
        const o = 12 * ind[4 * k + j];
        for (let l = 0; l < 3; l++) {
          const s = o + 4 * l;
          p[3 * k + l] += w * (m[s] * x + m[s + 1] * y + m[s + 2] * z + m[s + 3]);
          q[3 * k + l] += w * (m[s] * a + m[s + 1] * e + m[s + 2] * i);
        }
      }
      const f = TAILLE / (total || 1);
      const g = 1 / (Math.hypot(q[3 * k], q[3 * k + 1], q[3 * k + 2]) || 1);
      for (let l = 0; l < 3; l++) (p[3 * k + l] *= f), (q[3 * k + l] *= g);
    }
    return [p, q];
  };
  const galop = t.galop.map((m) => {
    const [p, q] = poser(m);
    return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3)).setAttribute('normal', new THREE.BufferAttribute(q, 3)).setAttribute('color', couleur);
  });

  // Chaque triangle va au membre dont l'os le tient le plus
  const [p, q] = poser(t.repos);
  const a = Array.from({ length: 23 }, () => [[], [], []] as number[][]);
  for (let k = 0; k < n; k += 3) {
    const voix = new Map<number, number>();
    for (let s = 4 * k; s < 4 * k + 12; s++) voix.set(t.porte[ind[s]], (voix.get(t.porte[ind[s]]) ?? 0) + poi[s]);
    const [m] = [...voix].reduce((x, y) => (y[1] > x[1] ? y : x));
    for (let s = 3 * k; s < 3 * k + 9; s++) a[m][0].push(p[s]), a[m][1].push(q[s]), a[m][2].push(couleurs[s]);
  }
  const membres = a.map((l) => {
    const g = new THREE.BufferGeometry();
    ['position', 'normal', 'color'].forEach((nom, k) => g.setAttribute(nom, new THREE.Float32BufferAttribute(l[k], 3)));
    return g;
  });
  return { galop, cheval: t.cheval, chevalier: t.chevalier, membres };
}
