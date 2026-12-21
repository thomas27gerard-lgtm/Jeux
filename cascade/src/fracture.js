// Fracture de Voronoï : le rocher est UNE forme lisse, mais il est découpé à l'intérieur en centaines
// de morceaux irréguliers. Chaque morceau est fabriqué avec les « marching cubes » sur le même champ
// de densité que le rocher, coupé par les plans qui le séparent de ses voisins : collés ensemble, ils
// redonnent exactement la surface lisse du rocher (on ne voit pas les morceaux) ; quand un morceau part,
// on voit ses vraies faces cassées.
import * as THREE from 'three';
import { edgeTable, triTable } from 'three/examples/jsm/objects/MarchingCubes.js';

// coins du cube et arêtes (même ordre que three.js)
const CORNER = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
const BIT = [1, 2, 8, 4, 16, 32, 128, 64];
const EDGE = [[0, 1], [1, 3], [2, 3], [0, 2], [4, 5], [5, 7], [6, 7], [4, 6], [0, 4], [1, 5], [3, 7], [2, 6]];

// R : le rocher (genRock), densAt(x,y,z) : densité (>0 dedans), colorAt(x,y,z, inner) : couleur linéaire [r,g,b],
// hardAt(x,y,z) : dureté. Renvoie la géométrie fusionnée et les infos de chaque morceau.
export function buildFracture(R, densAt, colorAt, hardAt, rnd) {
  const M = R.M, P = M + 1, h = 2 / M;
  const NP = P * P * P;
  const pid = (x, y, z) => x + y * P + z * P * P;
  // 1) densité sur la grille
  const dens = new Float32Array(NP);
  for (let z = 0; z < P; z++) for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
    const v = (x === 0 || y === 0 || z === 0 || x === M || y === M || z === M) ? -1 : densAt(-1 + x * h, -1 + y * h, -1 + z * h);
    dens[pid(x, y, z)] = v;
  }
  // 2) graines des morceaux, dans le rocher
  const seeds = [];
  for (let tries = 0; tries < R.nFrag * 40 && seeds.length < R.nFrag; tries++) {
    const x = (rnd() * 2 - 1) * R.ax, y = (rnd() * 2 - 1) * R.ay, z = (rnd() * 2 - 1) * R.az;
    if (densAt(x, y, z) > -0.02) seeds.push([x, y, z]);
  }
  const NS = seeds.length;
  // petite grille pour trouver vite la graine la plus proche
  const B = 8, bucket = Array.from({ length: B * B * B }, () => []);
  const bk = (v) => Math.max(0, Math.min(B - 1, Math.floor((v + 1) / 2 * B)));
  seeds.forEach((s, i) => bucket[bk(s[0]) + bk(s[1]) * B + bk(s[2]) * B * B].push(i));
  // distance (signée) de p au bord du morceau f : > 0 dedans
  const bisDist = (f, px, py, pz) => {
    const sf = seeds[f], df = (sf[0] - px) ** 2 + (sf[1] - py) ** 2 + (sf[2] - pz) ** 2;
    let bis = 1; const cx = bk(px), cy = bk(py), cz = bk(pz);
    for (let k = Math.max(0, cz - 1); k <= Math.min(B - 1, cz + 1); k++) for (let j = Math.max(0, cy - 1); j <= Math.min(B - 1, cy + 1); j++) for (let ii = Math.max(0, cx - 1); ii <= Math.min(B - 1, cx + 1); ii++)
      for (const s of bucket[ii + j * B + k * B * B]) {
        if (s === f) continue;
        const S = seeds[s], ds = (S[0] - px) ** 2 + (S[1] - py) ** 2 + (S[2] - pz) ** 2;
        bis = Math.min(bis, (ds - df) / (2 * Math.hypot(S[0] - sf[0], S[1] - sf[1], S[2] - sf[2])));
      }
    return bis;
  };
  const nearest = (px, py, pz) => {
    let best = -1, bd = 1e9; const cx = bk(px), cy = bk(py), cz = bk(pz);
    for (let r = 1; r <= B && best < 0; r++)
      for (let k = Math.max(0, cz - r); k <= Math.min(B - 1, cz + r); k++) for (let j = Math.max(0, cy - r); j <= Math.min(B - 1, cy + r); j++) for (let ii = Math.max(0, cx - r); ii <= Math.min(B - 1, cx + r); ii++)
        for (const s of bucket[ii + j * B + k * B * B]) { const S = seeds[s], d = (S[0] - px) ** 2 + (S[1] - py) ** 2 + (S[2] - pz) ** 2; if (d < bd) { bd = d; best = s; } }
    return best;
  };
  const owner = new Int16Array(NP).fill(-1);
  const bb = seeds.map(() => [1e9, 1e9, 1e9, -1, -1, -1]);
  for (let z = 1; z < M; z++) for (let y = 1; y < M; y++) for (let x = 1; x < M; x++) {
    const i = pid(x, y, z); if (dens[i] < -2.5 * h) continue;
    const px = -1 + x * h, py = -1 + y * h, pz = -1 + z * h;
    let best = -1, bd = 1e9;
    const cx = bk(px), cy = bk(py), cz = bk(pz);
    for (let r = 1; r <= B && best < 0; r++) {
      for (let k = Math.max(0, cz - r); k <= Math.min(B - 1, cz + r); k++) for (let j = Math.max(0, cy - r); j <= Math.min(B - 1, cy + r); j++) for (let ii = Math.max(0, cx - r); ii <= Math.min(B - 1, cx + r); ii++)
        for (const s of bucket[ii + j * B + k * B * B]) { const S = seeds[s], d = (S[0] - px) ** 2 + (S[1] - py) ** 2 + (S[2] - pz) ** 2; if (d < bd) { bd = d; best = s; } }
    }
    owner[i] = best;
    const b = bb[best]; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.min(b[2], z); b[3] = Math.max(b[3], x); b[4] = Math.max(b[4], y); b[5] = Math.max(b[5], z);
  }
  // 3) chaque morceau : marching cubes sur min(densité, distance au plan qui le sépare du voisin)
  const pos = [], nor = [], col = [], frag = [], fcen = [], edg = [];
  const dpos = [], dnor = [], dcol = []; // morceaux entiers (pour ceux qui s'envolent)
  const frags = [], fcOf = [];
  for (let f = 0; f < NS; f++) {
    const b = bb[f]; if (b[3] < 0) continue;
    const sf = seeds[f];
    const x0 = Math.max(0, b[0] - 2), y0 = Math.max(0, b[1] - 2), z0 = Math.max(0, b[2] - 2);
    const x1 = Math.min(M, b[3] + 2), y1 = Math.min(M, b[4] + 2), z1 = Math.min(M, b[5] + 2);
    const W = x1 - x0 + 1, H = y1 - y0 + 1, D = z1 - z0 + 1;
    const V = new Float32Array(W * H * D), E = new Float32Array(W * H * D);
    const lid = (x, y, z) => (x - x0) + (y - y0) * W + (z - z0) * W * H;
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = pid(x, y, z), o = owner[i];
      const px = -1 + x * h, py = -1 + y * h, pz = -1 + z * h;
      let bis;
      if (o === f) {
        // distance au plan le plus proche parmi les voisins (on cherche les graines proches)
        bis = 1e9;
        const df = (sf[0] - px) ** 2 + (sf[1] - py) ** 2 + (sf[2] - pz) ** 2;
        const cx = bk(px), cy = bk(py), cz = bk(pz);
        for (let k = Math.max(0, cz - 1); k <= Math.min(B - 1, cz + 1); k++) for (let j = Math.max(0, cy - 1); j <= Math.min(B - 1, cy + 1); j++) for (let ii = Math.max(0, cx - 1); ii <= Math.min(B - 1, cx + 1); ii++)
          for (const s of bucket[ii + j * B + k * B * B]) {
            if (s === f) continue;
            const S = seeds[s], ds = (S[0] - px) ** 2 + (S[1] - py) ** 2 + (S[2] - pz) ** 2;
            const L = Math.hypot(S[0] - sf[0], S[1] - sf[1], S[2] - sf[2]);
            bis = Math.min(bis, (ds - df) / (2 * L));
          }
        if (bis > 1) bis = 1;
      } else if (o >= 0) {
        const S = seeds[o], ds = (S[0] - px) ** 2 + (S[1] - py) ** 2 + (S[2] - pz) ** 2, df = (sf[0] - px) ** 2 + (sf[1] - py) ** 2 + (sf[2] - pz) ** 2;
        bis = (ds - df) / (2 * Math.hypot(S[0] - sf[0], S[1] - sf[1], S[2] - sf[2]));
      } else bis = -1;
      const d = dens[i];
      V[lid(x, y, z)] = Math.min(d, bis);
      E[lid(x, y, z)] = bis;
    }
    const g = (x, y, z, out) => { // gradient (vers l'intérieur)
      const c = (xx, yy, zz) => V[lid(Math.max(x0, Math.min(x1, xx)), Math.max(y0, Math.min(y1, yy)), Math.max(z0, Math.min(z1, zz)))];
      out[0] = c(x + 1, y, z) - c(x - 1, y, z); out[1] = c(x, y + 1, z) - c(x, y - 1, z); out[2] = c(x, y, z + 1) - c(x, y, z - 1);
    };
    const start = pos.length / 3, dstart = dpos.length / 3;
    let cxs = 0, cys = 0, czs = 0, nv = 0;
    const ga = [0, 0, 0], gb = [0, 0, 0], vl = new Float32Array(36), nl = new Float32Array(36), el = new Float32Array(12);
    for (let z = z0; z < z1; z++) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      let ci = 0; const fv = [];
      for (let k = 0; k < 8; k++) { const c = CORNER[k], v = V[lid(x + c[0], y + c[1], z + c[2])]; fv.push(v); if (v < 0) ci |= BIT[k]; }
      const bits = edgeTable[ci]; if (!bits) continue;
      for (let e = 0; e < 12; e++) {
        if (!(bits & (1 << e))) continue;
        const [a, bq] = EDGE[e], A = CORNER[a], Bc = CORNER[bq];
        const va = fv[a], vb = fv[bq], mu = va === vb ? 0.5 : (0 - va) / (vb - va);
        vl[e * 3] = -1 + (x + A[0] + (Bc[0] - A[0]) * mu) * h; vl[e * 3 + 1] = -1 + (y + A[1] + (Bc[1] - A[1]) * mu) * h; vl[e * 3 + 2] = -1 + (z + A[2] + (Bc[2] - A[2]) * mu) * h;
        g(x + A[0], y + A[1], z + A[2], ga); g(x + Bc[0], y + Bc[1], z + Bc[2], gb);
        nl[e * 3] = -(ga[0] + (gb[0] - ga[0]) * mu); nl[e * 3 + 1] = -(ga[1] + (gb[1] - ga[1]) * mu); nl[e * 3 + 2] = -(ga[2] + (gb[2] - ga[2]) * mu);
        const ea = E[lid(x + A[0], y + A[1], z + A[2])], eb = E[lid(x + Bc[0], y + Bc[1], z + Bc[2])];
        el[e] = ea + (eb - ea) * mu;
      }
      const o = ci * 16;
      for (let t = 0; triTable[o + t] !== -1; t += 3) {
        const tri = [triTable[o + t], triTable[o + t + 1], triTable[o + t + 2]];
        let nIn = 0; const tv = [];
        for (const e of tri) {
          const px = vl[e * 3], py = vl[e * 3 + 1], pz = vl[e * 3 + 2];
          let nx = nl[e * 3], ny = nl[e * 3 + 1], nz = nl[e * 3 + 2]; const L = Math.hypot(nx, ny, nz) || 1;
          const inner = el[e] < densAt(px, py, pz) - 0.002; // face cassée (intérieur) ou peau du rocher
          if (inner) nIn++;
          const c = colorAt(px, py, pz, inner);
          tv.push([px, py, pz, nx / L, ny / L, nz / L, c]);
          dpos.push(px, py, pz); dnor.push(nx / L, ny / L, nz / L); dcol.push(c[0], c[1], c[2]);
          cxs += px; cys += py; czs += pz; nv++;
        }
        // la peau est dessinée d'un seul tenant (plus bas) ; ici, le dessus du morceau passe juste en dessous
        // (caché tant que la peau est là, il bouche les trous quand un voisin part)
        const sk = nIn < 2, ins = sk ? h * 0.45 : 0;
        for (const v of tv) { pos.push(v[0] - v[3] * ins, v[1] - v[4] * ins, v[2] - v[5] * ins); nor.push(v[3], v[4], v[5]); const c = sk ? v[6] : colorAt(v[0], v[1], v[2], true); col.push(c[0], c[1], c[2]); frag.push(f); edg.push(1); fcen.push(0, 0, 0); }
      }
    }
    const dcount = dpos.length / 3 - dstart;
    if (!dcount) continue;
    const c = [cxs / nv, cys / nv, czs / nv];
    for (let k = start; k < pos.length / 3; k++) { fcen[k * 3] = c[0]; fcen[k * 3 + 1] = c[1]; fcen[k * 3 + 2] = c[2]; }
    let rad = 0; for (let k = dstart; k < dstart + dcount; k++) rad = Math.max(rad, Math.hypot(dpos[k * 3] - c[0], dpos[k * 3 + 1] - c[1], dpos[k * 3 + 2] - c[2]));
    frags.push({ id: f, start: dstart, count: dcount, c, rad, hard: hardAt(sf[0], sf[1], sf[2]), color: colorAt(c[0], c[1], c[2], true) });
    fcOf[f] = c;
  }
  // 4) la peau : UNE surface lisse sur tout le rocher ; chaque triangle appartient au morceau qui est dessous
  {
    const gd = (x, y, z, out) => {
      const c = (xx, yy, zz) => dens[pid(Math.max(0, Math.min(M, xx)), Math.max(0, Math.min(M, yy)), Math.max(0, Math.min(M, zz)))];
      out[0] = c(x + 1, y, z) - c(x - 1, y, z); out[1] = c(x, y + 1, z) - c(x, y - 1, z); out[2] = c(x, y, z + 1) - c(x, y, z - 1);
    };
    const ga = [0, 0, 0], gb = [0, 0, 0], vl = new Float32Array(36), nl = new Float32Array(36);
    for (let z = 0; z < M; z++) for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
      let ci = 0; const fv = [];
      for (let k = 0; k < 8; k++) { const c = CORNER[k], v = dens[pid(x + c[0], y + c[1], z + c[2])]; fv.push(v); if (v < 0) ci |= BIT[k]; }
      const bits = edgeTable[ci]; if (!bits) continue;
      for (let e = 0; e < 12; e++) {
        if (!(bits & (1 << e))) continue;
        const [a, bq] = EDGE[e], A = CORNER[a], Bc = CORNER[bq];
        const va = fv[a], vb = fv[bq], mu = va === vb ? 0.5 : (0 - va) / (vb - va);
        vl[e * 3] = -1 + (x + A[0] + (Bc[0] - A[0]) * mu) * h; vl[e * 3 + 1] = -1 + (y + A[1] + (Bc[1] - A[1]) * mu) * h; vl[e * 3 + 2] = -1 + (z + A[2] + (Bc[2] - A[2]) * mu) * h;
        gd(x + A[0], y + A[1], z + A[2], ga); gd(x + Bc[0], y + Bc[1], z + Bc[2], gb);
        nl[e * 3] = -(ga[0] + (gb[0] - ga[0]) * mu); nl[e * 3 + 1] = -(ga[1] + (gb[1] - ga[1]) * mu); nl[e * 3 + 2] = -(ga[2] + (gb[2] - ga[2]) * mu);
      }
      const o = ci * 16;
      for (let t = 0; triTable[o + t] !== -1; t += 3) {
        const tri = [triTable[o + t], triTable[o + t + 1], triTable[o + t + 2]];
        let mx = 0, my = 0, mz = 0; for (const e of tri) { mx += vl[e * 3] / 3; my += vl[e * 3 + 1] / 3; mz += vl[e * 3 + 2] / 3; }
        const f = nearest(mx, my, mz); const fc = fcOf[f]; if (!fc) continue;
        for (const e of tri) {
          const px = vl[e * 3], py = vl[e * 3 + 1], pz = vl[e * 3 + 2];
          const nx = nl[e * 3], ny = nl[e * 3 + 1], nz = nl[e * 3 + 2], L = Math.hypot(nx, ny, nz) || 1;
          pos.push(px, py, pz); nor.push(nx / L, ny / L, nz / L);
          const c = colorAt(px, py, pz, false); col.push(c[0], c[1], c[2]);
          frag.push(f); fcen.push(fc[0], fc[1], fc[2]); edg.push(Math.max(0, bisDist(f, px, py, pz)));
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('frag', new THREE.Float32BufferAttribute(frag, 1));
  geo.setAttribute('fc', new THREE.Float32BufferAttribute(fcen, 3));
  geo.setAttribute('edge', new THREE.Float32BufferAttribute(edg, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.8);
  const dgeo = { pos: new Float32Array(dpos), nor: new Float32Array(dnor), col: new Float32Array(dcol) };
  return { geo, dgeo, frags, NS, seeds, owner, dens, M, P };
}

// le matériau du rocher : chaque morceau peut bouger, disparaître, et montrer des fissures quand il est abîmé
export const TEXW = 1024;
export function fractureMaterial(tex) {
  const inject = (sh, frag) => {
    sh.uniforms.fragTex = { value: tex };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float frag; attribute vec3 fc; attribute float edge;
uniform highp sampler2D fragTex; varying float vDmg; varying float vEdge;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
int fi = int(frag + 0.5) * 2;
vec4 T = texelFetch(fragTex, ivec2(fi % ${TEXW}, fi / ${TEXW}), 0);
vec4 Dm = texelFetch(fragTex, ivec2((fi + 1) % ${TEXW}, (fi + 1) / ${TEXW}), 0);
transformed = (transformed - fc) * T.w + fc + T.xyz;
vDmg = Dm.x; vEdge = edge;`);
    if (frag) {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vDmg; varying float vEdge;')
        .replace('#include <color_fragment>', `#include <color_fragment>
if (vDmg > 0.001) {
  float w = 0.004 + 0.022 * vDmg;
  float ck = 1.0 - smoothstep(w * 0.4, w, vEdge);
  diffuseColor.rgb *= (1.0 - vDmg * 0.18) * mix(1.0, 0.12, ck);
}`);
    }
  };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, emissive: 0xffffff, emissiveIntensity: 0 });
  mat.onBeforeCompile = (sh) => inject(sh, true);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (sh) => inject(sh, false);
  return { mat, depth };
}
