// L'état de la tour et des gravats, en peu d'octets : un bit par cube encore debout, 14 octets par gravat posé.
import { type City, State } from './moteur/world.ts';

const versB64 = (o: Uint8Array): string => {
  let s = '';
  for (let k = 0; k < o.length; k += 0x8000) s += String.fromCharCode(...o.subarray(k, k + 0x8000));
  return btoa(s);
};
const deB64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Ce qui tient encore debout : un bit par cube. */
export function coderDebout(city: City): string {
  const o = new Uint8Array(Math.ceil(city.count / 8));
  for (let v = 0; v < city.count; v++) if (city.state[v] === State.Fixed) o[v >> 3] |= 1 << (v & 7);
  return versB64(o);
}
export function lireDebout(s: string): (v: number) => boolean {
  const o = deB64(s);
  return (v) => ((o[v >> 3] >> (v & 7)) & 1) === 1;
}

/** Une empreinte de ce qui tient debout : deux joueurs qui ont la même voient la même tour. */
export function empreinte(city: City): number {
  let h = 2166136261;
  for (let v = 0; v < city.count; v++) if (city.state[v] === State.Fixed) h = Math.imul(h ^ v, 16777619);
  return h >>> 0;
}

/** Des gravats posés : numéro, position (à 1 cm près, jusqu'à 327 m : les tours du campement sont loin), rotation. */
const PAS = 0.01;
const TAILLE = 14;
export function coderPoses(cubes: ArrayLike<number>, poses: ArrayLike<number>): string {
  const o = new DataView(new ArrayBuffer(cubes.length * TAILLE));
  for (let k = 0; k < cubes.length; k++) {
    const b = k * TAILLE;
    o.setUint32(b, cubes[k]);
    for (let a = 0; a < 3; a++) o.setInt16(b + 4 + 2 * a, Math.max(-32767, Math.min(32767, Math.round(poses[7 * k + a] / PAS))));
    for (let a = 0; a < 4; a++) o.setInt8(b + 10 + a, Math.round(poses[7 * k + 3 + a] * 127));
  }
  return versB64(new Uint8Array(o.buffer));
}
export function lirePoses(s: string): { cubes: number[]; poses: Float32Array } {
  const octets = deB64(s);
  const o = new DataView(octets.buffer);
  const n = Math.floor(octets.length / TAILLE);
  const cubes: number[] = [];
  const poses = new Float32Array(n * 7);
  for (let k = 0; k < n; k++) {
    const b = k * TAILLE;
    cubes.push(o.getUint32(b));
    for (let a = 0; a < 3; a++) poses[7 * k + a] = o.getInt16(b + 4 + 2 * a) * PAS;
    const q = [0, 1, 2, 3].map((a) => o.getInt8(b + 10 + a) / 127);
    const l = Math.hypot(...q) || 1;
    for (let a = 0; a < 4; a++) poses[7 * k + 3 + a] = q[a] / l;
  }
  return { cubes, poses };
}

/** Une liste de cubes : leurs numéros, ou un bit par cube du chantier quand elle est longue. */
export function coderListe(cubes: number[], total: number): { l?: string; b?: string } {
  if (cubes.length * 4 < total / 8) return { l: versB64(new Uint8Array(Uint32Array.from(cubes).buffer)) };
  const o = new Uint8Array(Math.ceil(total / 8));
  for (const v of cubes) o[v >> 3] |= 1 << (v & 7);
  return { b: versB64(o) };
}
export function lireListe({ l, b }: { l?: string; b?: string }): number[] {
  if (l) return Array.from(new Uint32Array(deB64(l).buffer));
  const out: number[] = [];
  if (b) {
    const o = deB64(b);
    for (let v = 0; v < o.length * 8; v++) if ((o[v >> 3] >> (v & 7)) & 1) out.push(v);
  }
  return out;
}
