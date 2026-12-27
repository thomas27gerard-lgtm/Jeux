// Fracture de Voronoï : le rocher est UNE forme lisse, mais il est découpé à l'intérieur en centaines
// de morceaux irréguliers. Chaque morceau est fabriqué avec les « marching cubes » sur le même champ
// de densité que le rocher, coupé par les plans qui le séparent de ses voisins : collés ensemble, ils
// redonnent exactement la surface lisse du rocher (on ne voit pas les morceaux) ; quand un morceau part,
// on voit ses vraies faces cassées.
import * as THREE from 'three';
import { DETAIL_GLSL, packPret } from './matieres.js';
import { edgeTable, triTable } from 'three/examples/jsm/objects/MarchingCubes.js';

// coins du cube et arêtes (même ordre que three.js)
const CORNER = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
const BIT = [1, 2, 8, 4, 16, 32, 128, 64];
const EDGE = [[0, 1], [1, 3], [2, 3], [0, 2], [4, 5], [5, 7], [6, 7], [4, 6], [0, 4], [1, 5], [3, 7], [2, 6]];

// R : le rocher (genRock). zones : les couches « en oignon » (boue, croûte, cœur), chacune avec
// dens(x,y,z) (>0 dedans), color(x,y,z, inner) : couleur linéaire [r,g,b], mat(x,y,z) : matière, n : nombre de morceaux.
// Chaque couche est découpée en morceaux à part : la boue part en plaques, puis la croûte, puis le cœur.
export function buildFracture(R, zones, rnd) {
  const M = R.M, P = M + 1, NP = P * P * P;
  const pos = [], nor = [], col = [], frag = [], fcen = [], edg = [], frags = [];
  const owner = new Int16Array(NP).fill(-1), dens = new Float32Array(NP).fill(-1);
  let off = 0; const zinfo = [];
  zones.forEach((zn, zi) => {
    const Z = buildZone(R, zn.dens, zn.color, zn.mat, rnd, zn.n, zn.grid, zn.fine || 3.2);
    const base = pos.length / 3;
    for (let i = 0; i < Z.pos.length; i++) { pos.push(Z.pos[i]); nor.push(Z.nor[i]); col.push(Z.col[i]); fcen.push(Z.fcen[i]); }
    for (let i = 0; i < Z.frag.length; i++) { frag.push(Z.frag[i] + off); edg.push(Z.edg[i]); }
    for (const fr of Z.frags) frags.push({ ...fr, id: fr.id + off, start: fr.start + base, zone: zi });
    zinfo.push({ densI: Z.densI, colorAt: Z.colorAt, matAt: Z.matAt, h: 2 / M });
    for (let i = 0; i < NP; i++) if (Z.dens[i] > 0) { dens[i] = Z.dens[i]; owner[i] = Z.owner[i] + off; } else if (dens[i] <= 0) dens[i] = Math.max(dens[i], Z.dens[i]);
    off += Z.NS;
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('frag', new THREE.Float32BufferAttribute(frag, 1));
  geo.setAttribute('fc', new THREE.Float32BufferAttribute(fcen, 3));
  geo.setAttribute('edge', new THREE.Float32BufferAttribute(edg, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.8);
  return { geo, frags, NS: off, owner, dens, M, P, zones: zinfo };
}

function buildZone(R, densAt, colorAt, matAt, rnd, nFrag, gridAt, fine) {
  const M = R.M, P = M + 1, h = 2 / M;
  const NP = P * P * P;
  const pid = (x, y, z) => x + y * P + z * P * P;
  // 1) densité sur la grille
  const dens = new Float32Array(NP);
  for (let z = 0; z < P; z++) for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
    const v = (x === 0 || y === 0 || z === 0 || x === M || y === M || z === M) ? -1 : gridAt ? gridAt(x, y, z) : densAt(-1 + x * h, -1 + y * h, -1 + z * h);
    dens[pid(x, y, z)] = v;
  }
  // 2) graines des morceaux, dans le rocher
  const seeds = [];
  for (let tries = 0; tries < nFrag * 60 && seeds.length < nFrag; tries++) {
    const x = (rnd() * 2 - 1) * R.ax, y = (rnd() * 2 - 1) * R.ay, z = (rnd() * 2 - 1) * R.az;
    if (densAt(x, y, z) > 0.003) seeds.push([x, y, z]);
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
  // 3) les vraies cellules de Voronoï (polyèdres convexes) : les morceaux voisins partagent EXACTEMENT
  // la même face, sans aucun écart : c'est une pierre pleine, juste fêlée de partout
  const cells = seeds.map((sf, f) => {
    let faces = [[[-1, -1, -1], [-1, 1, -1], [1, 1, -1], [1, -1, -1]], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]],
      [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]],
      [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]], [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]]].map((pts) => ({ pts, pl: -1 }));
    const planes = [];
    const order = seeds.map((S, i) => [i, (S[0] - sf[0]) ** 2 + (S[1] - sf[1]) ** 2 + (S[2] - sf[2]) ** 2]).filter((x) => x[0] !== f).sort((a, b) => a[1] - b[1]);
    let maxR = 12;
    for (const [s, d2] of order) {
      if (d2 / 4 > maxR) break;
      const S = seeds[s], L = Math.sqrt(d2), n = [(S[0] - sf[0]) / L, (S[1] - sf[1]) / L, (S[2] - sf[2]) / L];
      const d = n[0] * (S[0] + sf[0]) / 2 + n[1] * (S[1] + sf[1]) / 2 + n[2] * (S[2] + sf[2]) / 2;
      const side = (p) => p[0] * n[0] + p[1] * n[1] + p[2] * n[2] - d;
      if (!faces.some((fc) => fc.pts.some((p) => side(p) > 1e-9))) continue; // ce plan ne coupe rien
      const nf = [], cap = [];
      for (const fc of faces) {
        const out = [], P = fc.pts;
        for (let i = 0; i < P.length; i++) {
          const A = P[i], B = P[(i + 1) % P.length], sa = side(A), sb = side(B);
          if (sa <= 0) out.push(A);
          if ((sa <= 0) !== (sb <= 0)) { const t = sa / (sa - sb), X = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]; out.push(X); cap.push(X); }
        }
        if (out.length >= 3) nf.push({ pts: out, pl: fc.pl });
      }
      if (cap.length >= 3) {
        const c = cap.reduce((a, p) => [a[0] + p[0] / cap.length, a[1] + p[1] / cap.length, a[2] + p[2] / cap.length], [0, 0, 0]);
        const u0 = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
        const u = [n[1] * u0[2] - n[2] * u0[1], n[2] * u0[0] - n[0] * u0[2], n[0] * u0[1] - n[1] * u0[0]], ul = Math.hypot(...u); u[0] /= ul; u[1] /= ul; u[2] /= ul;
        const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
        const ang = (p) => Math.atan2((p[0] - c[0]) * v[0] + (p[1] - c[1]) * v[1] + (p[2] - c[2]) * v[2], (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1] + (p[2] - c[2]) * u[2]);
        const pts = []; for (const p of cap.sort((a, b) => ang(a) - ang(b))) if (!pts.length || Math.hypot(p[0] - pts[pts.length - 1][0], p[1] - pts[pts.length - 1][1], p[2] - pts[pts.length - 1][2]) > 1e-7) pts.push(p);
        if (pts.length >= 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1], pts[0][2] - pts[pts.length - 1][2]) < 1e-7) pts.pop();
        if (pts.length >= 3) nf.push({ pts, pl: s });
      }
      faces = nf;
      planes.push({ n, d, s });
      maxR = 0; for (const fc of faces) for (const p of fc.pts) maxR = Math.max(maxR, (p[0] - sf[0]) ** 2 + (p[1] - sf[1]) ** 2 + (p[2] - sf[2]) ** 2);
    }
    const used = new Set(faces.map((fc) => fc.pl));
    return { faces, planes: planes.filter((pl) => used.has(pl.s)) };
  });
  // densité lissée entre les points de la grille
  const densI = (x, y, z) => {
    const gx = Math.max(0, Math.min(M - 1e-6, (x + 1) / h)), gy = Math.max(0, Math.min(M - 1e-6, (y + 1) / h)), gz = Math.max(0, Math.min(M - 1e-6, (z + 1) / h));
    const ix = Math.floor(gx), iy = Math.floor(gy), iz = Math.floor(gz), fx = gx - ix, fy = gy - iy, fz = gz - iz;
    const d = (a, b, c) => dens[pid(ix + a, iy + b, iz + c)];
    const l = (a, b, t) => a + (b - a) * t;
    return l(l(l(d(0, 0, 0), d(1, 0, 0), fx), l(d(0, 1, 0), d(1, 1, 0), fx), fy), l(l(d(0, 0, 1), d(1, 0, 1), fx), l(d(0, 1, 1), d(1, 1, 1), fx), fy), fz);
  };
  const tris = seeds.map(() => []); // par morceau : [x,y,z,nx,ny,nz,inner] x3
  const skinT = seeds.map(() => []); // la peau de chaque morceau (pour le redécouper plus tard)
  // 3a) les faces intérieures (cassures) : chaque face de cellule, découpée par la forme du rocher
  const lerpV = (A, B, t) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t];
  // un triangle de cassure : entier s'il est bien dans la pierre, rien s'il est dehors, sinon on le coupe en 4
  // (on ne raffine que là où il touche le bord du rocher)
  const emit = (T, f, n) => {
    const ins = T.filter((v) => v[1] > 0).length; if (!ins) return;
    let poly;
    if (ins === 3) poly = T.map((v) => v[0]);
    else { poly = []; for (let j = 0; j < 3; j++) { const a = T[j], b = T[(j + 1) % 3]; if (a[1] > 0) poly.push(a[0]); if ((a[1] > 0) !== (b[1] > 0)) poly.push(lerpV(a[0], b[0], a[1] / (a[1] - b[1]))); } }
    for (let j = 1; j < poly.length - 1; j++) for (const p of [poly[0], poly[j], poly[j + 1]]) tris[f].push(p[0], p[1], p[2], n[0], n[1], n[2], 1);
  };
  const mid = (a, b) => { const p = lerpV(a[0], b[0], 0.5); return [p, densI(p[0], p[1], p[2])]; };
  const sub = (A, B, C, f, n, depth) => {
    const me = Math.max(Math.hypot(A[0][0] - B[0][0], A[0][1] - B[0][1], A[0][2] - B[0][2]), Math.hypot(B[0][0] - C[0][0], B[0][1] - C[0][1], B[0][2] - C[0][2]), Math.hypot(A[0][0] - C[0][0], A[0][1] - C[0][1], A[0][2] - C[0][2]));
    if (me <= h * fine || depth > 8) return emit([A, B, C], f, n);
    const ab = mid(A, B), bc = mid(B, C), ca = mid(C, A);
    const vals = [A[1], B[1], C[1], ab[1], bc[1], ca[1]], m = me * 0.62;
    if (vals.every((v) => v > m)) return emit([A, B, C], f, n);
    if (vals.every((v) => v < -m)) return;
    sub(A, ab, ca, f, n, depth + 1); sub(ab, B, bc, f, n, depth + 1); sub(ca, bc, C, f, n, depth + 1); sub(ab, bc, ca, f, n, depth + 1);
  };
  cells.forEach((cell, f) => {
    for (const fc of cell.faces) {
      if (fc.pl < 0) continue;
      const pl = cell.planes.find((q) => q.s === fc.pl); const n = pl.n;
      const P = fc.pts;
      for (let i = 1; i < P.length - 1; i++) {
        const A = P[0], B = P[i], C = P[i + 1];
        sub([A, densI(A[0], A[1], A[2])], [B, densI(B[0], B[1], B[2])], [C, densI(C[0], C[1], C[2])], f, n, 0);
      }
    }
  });
  // 3b) la peau : UNE surface lisse (marching cubes sur tout le rocher), coupée exactement par les cellules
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
        const nx = -(ga[0] + (gb[0] - ga[0]) * mu), ny = -(ga[1] + (gb[1] - ga[1]) * mu), nz = -(ga[2] + (gb[2] - ga[2]) * mu), L = Math.hypot(nx, ny, nz) || 1;
        nl[e * 3] = nx / L; nl[e * 3 + 1] = ny / L; nl[e * 3 + 2] = nz / L;
      }
      const o = ci * 16;
      for (let t = 0; triTable[o + t] !== -1; t += 3) {
        const T = [triTable[o + t], triTable[o + t + 1], triTable[o + t + 2]].map((e) => [vl[e * 3], vl[e * 3 + 1], vl[e * 3 + 2], nl[e * 3], nl[e * 3 + 1], nl[e * 3 + 2]]);
        const cand = new Set(T.map((v) => nearest(v[0], v[1], v[2])));
        cand.add(nearest((T[0][0] + T[1][0] + T[2][0]) / 3, (T[0][1] + T[1][1] + T[2][1]) / 3, (T[0][2] + T[1][2] + T[2][2]) / 3));
        for (const f of cand) {
          if (f < 0) continue;
          let poly = T;
          for (const pl of cells[f].planes) {
            const sd = (v) => v[0] * pl.n[0] + v[1] * pl.n[1] + v[2] * pl.n[2] - pl.d;
            const out = [];
            for (let i = 0; i < poly.length; i++) {
              const A = poly[i], B = poly[(i + 1) % poly.length], sa = sd(A), sb = sd(B);
              if (sa <= 0) out.push(A);
              if ((sa <= 0) !== (sb <= 0)) { const tt = sa / (sa - sb); out.push(A.map((q, j) => q + (B[j] - q) * tt)); }
            }
            poly = out; if (poly.length < 3) break;
          }
          if (poly.length < 3) continue;
          for (let j = 1; j < poly.length - 1; j++) for (const v of [poly[0], poly[j], poly[j + 1]]) skinT[f].push(v[0], v[1], v[2], v[3], v[4], v[5]), tris[f].push(v[0], v[1], v[2], v[3], v[4], v[5], 0);
        }
      }
    }
  }
  // 3c) on range tout, morceau par morceau
  const pos = [], nor = [], col = [], frag = [], fcen = [], edg = [], frags = [];
  const ccache = new Map();
  for (let f = 0; f < NS; f++) {
    const T = tris[f], nv = T.length / 7; if (nv < 3) continue;
    let cx = 0, cy = 0, cz = 0; for (let k = 0; k < nv; k++) { cx += T[k * 7] / nv; cy += T[k * 7 + 1] / nv; cz += T[k * 7 + 2] / nv; }
    const c = [cx, cy, cz], start = pos.length / 3;
    let rad = 0;
    for (let k = 0; k < nv; k++) {
      const x = T[k * 7], y = T[k * 7 + 1], z = T[k * 7 + 2], inner = T[k * 7 + 6] === 1;
      pos.push(x, y, z); nor.push(T[k * 7 + 3], T[k * 7 + 4], T[k * 7 + 5]);
      const key = (Math.round((x + 1) * 4000) * 8001 + Math.round((y + 1) * 4000)) * 8001 + Math.round((z + 1) * 4000) + (inner ? 0.5 : 0);
      let cl = ccache.get(key); if (!cl) { cl = colorAt(x, y, z, inner); ccache.set(key, cl); }
      col.push(cl[0], cl[1], cl[2]);
      frag.push(f); fcen.push(cx, cy, cz); edg.push(inner ? 1 : Math.max(0, bisDist(f, x, y, z)));
      rad = Math.max(rad, Math.hypot(x - cx, y - cy, z - cz));
    }
    frags.push({ id: f, start, count: nv, c, rad, mat: matAt(seeds[f][0], seeds[f][1], seeds[f][2]), color: colorAt(cx, cy, cz, true), cell: cells[f], skin: new Float32Array(skinT[f]), seed: seeds[f] });
  }
  return { pos, nor, col, frag, fcen, edg, frags, NS, owner, dens, densI, colorAt, matAt };
}

// le matériau du rocher : chaque morceau peut bouger, disparaître, et montrer des fissures quand il est abîmé
export const TEXW = 1024;
export function fractureMaterial(tex) {
  const inject = (sh, frag) => {
    sh.uniforms.fragTex = { value: tex };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float frag; attribute vec3 fc; attribute float edge;
uniform highp sampler2D fragTex; varying float vDmg; varying float vEdge; varying vec3 vLp; varying float vFi;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
int fi = int(frag + 0.5) * 2;
vec4 T = texelFetch(fragTex, ivec2(fi % ${TEXW}, fi / ${TEXW}), 0);
vec4 Dm = texelFetch(fragTex, ivec2((fi + 1) % ${TEXW}, (fi + 1) / ${TEXW}), 0);
vLp = position; vFi = frag;
transformed = (transformed - fc) * T.w + fc + T.xyz;
vDmg = Dm.x; vEdge = edge;`);
    if (frag) {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying float vDmg; varying float vEdge; varying vec3 vLp; varying float vFi;
vec3 hh3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
// lignes de fissure (cellules de Worley : distance au 2e point - distance au 1er)
float crk(vec3 p) {
  vec3 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z)), r = g + hh3(i + g) - f; float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return sqrt(d2) - sqrt(d1);
}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
if (vDmg > 0.001) {
  // fissures en 4 étapes : le contour du morceau, puis des lignes qui traversent, de plus en plus larges
  float st = ceil(vDmg * 3.999);
  float w = 0.004 + 0.007 * st;
  float ck = 1.0 - smoothstep(w * 0.4, w, vEdge);
  vec3 q = vLp * 5.0 + vec3(vFi * 1.37, vFi * 0.71, vFi * 2.13);
  if (st >= 2.0) ck = max(ck, 1.0 - smoothstep(0.012 * (st - 1.0), 0.03 * (st - 1.0), crk(q)));
  if (st >= 3.0) ck = max(ck, (1.0 - smoothstep(0.01, 0.025, crk(q * 2.1 + 5.0))) * 0.75);
  diffuseColor.rgb *= (1.0 - st * 0.05) * mix(1.0, 0.1, ck);
}`);
    }
  };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, emissive: 0xffffff, emissiveIntensity: 0 });
  mat.onBeforeCompile = (sh) => { inject(sh, true); glowInject(sh); pierreInject(sh); };
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (sh) => inject(sh, false);
  return { mat, depth };
}

// le grain de vraie pierre : roche noire sur la croûte, pierre verte dans les cassures (edge = 1).
// Les couleurs des couches restent lisibles (elles disent la matière), et ce qui brille n'est pas touché.
function pierreInject(sh) {
  const C = packPret('dark_rock'), I = packPret('rock059'); if (!C || !I) return;
  sh.uniforms.uCroute = { value: C.map }; sh.uniforms.uCoeur = { value: I.map };
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLn;').replace('#include <begin_vertex>', 'vLn = normal;\n#include <begin_vertex>');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vLn; uniform sampler2D uCroute, uCoeur; float hautP;${DETAIL_GLSL}`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
{
  vec2 ud = uvDirect(vLp, vLn);
  float dedans = step(0.99, vEdge);
  vec3 tc = dedans > 0.5 ? texture2D(uCoeur, ud * 1.5).rgb : texture2D(uCroute, ud * 1.1).rgb;
  float l = dot(tc, vec3(0.3, 0.59, 0.11)), g = clamp(l / mix(0.018, 0.11, dedans), 0.0, 2.6);
  float lb = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
  vec3 net = diffuseColor.rgb * (0.35 + 0.65 * g);
  vec3 vert = mix(net, tc * vec3(0.8, 1.15, 0.85) * (0.35 + lb * 4.0), 0.5 * dedans);
  diffuseColor.rgb = mix(vert, diffuseColor.rgb, gk);
  // la hauteur est lue dans une version plus floue de l'image, sinon le relief scintille en petits points
  vec3 th = dedans > 0.5 ? texture2D(uCoeur, ud * 1.5, 1.6).rgb : texture2D(uCroute, ud * 1.1, 1.6).rgb;
  hautP = clamp(dot(th, vec3(0.3, 0.59, 0.11)) / mix(0.018, 0.11, dedans), 0.0, 2.6) * 0.009;
  roughnessFactor = clamp(1.05 - g * 0.28, 0.42, 1.0); // les arêtes claires sont humides
}`)
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = bosseler(normal, -vViewPosition, hautP);');
}

// les couleurs de sommet au-dessus de 1 (r, g et b) veulent dire « ça brille » : 1 + la couleur de la lueur
export function glowInject(sh) {
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>
float gk = smoothstep(0.9, 1.0, min(vColor.r, min(vColor.g, vColor.b)));
vec3 gc = max(vColor.rgb - 1.0, 0.0);
diffuseColor.rgb = mix(min(diffuseColor.rgb, vec3(1.0)), gc * 0.35, gk);`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += gc * gk * 2.6;`);
}

// ---------- redécoupage : un gros bloc touché se fend en petits morceaux ----------
// (calculé pareil chez tout le monde : ne dépend que du bloc et de la graine)
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
function cutCell(faces, n, d) {
  const side = (p) => p[0] * n[0] + p[1] * n[1] + p[2] * n[2] - d;
  if (!faces.some((fc) => fc.pts.some((p) => side(p) > 1e-9))) return null;
  const nf = [], cap = [];
  for (const fc of faces) {
    const out = [], P = fc.pts;
    for (let i = 0; i < P.length; i++) {
      const A = P[i], B = P[(i + 1) % P.length], sa = side(A), sb = side(B);
      if (sa <= 0) out.push(A);
      if ((sa <= 0) !== (sb <= 0)) { const t = sa / (sa - sb), X = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]; out.push(X); cap.push(X); }
    }
    if (out.length >= 3) nf.push({ pts: out, n: fc.n, ext: fc.ext });
  }
  if (cap.length >= 3) {
    const c = cap.reduce((a, p) => [a[0] + p[0] / cap.length, a[1] + p[1] / cap.length, a[2] + p[2] / cap.length], [0, 0, 0]);
    const u0 = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = [n[1] * u0[2] - n[2] * u0[1], n[2] * u0[0] - n[0] * u0[2], n[0] * u0[1] - n[1] * u0[0]], ul = Math.hypot(...u); u[0] /= ul; u[1] /= ul; u[2] /= ul;
    const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const ang = (p) => Math.atan2((p[0] - c[0]) * v[0] + (p[1] - c[1]) * v[1] + (p[2] - c[2]) * v[2], (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1] + (p[2] - c[2]) * u[2]);
    const pts = []; for (const p of cap.sort((a, b) => ang(a) - ang(b))) if (!pts.length || Math.hypot(...sub3(p, pts[pts.length - 1])) > 1e-7) pts.push(p);
    if (pts.length >= 3 && Math.hypot(...sub3(pts[0], pts[pts.length - 1])) < 1e-7) pts.pop();
    if (pts.length >= 3) nf.push({ pts, n, ext: false });
  }
  return nf;
}
export function refineChunk(F, fr, nSub, rnd) {
  const Z = F.zones[fr.zone], h = Z.h, cell = fr.cell;
  const inCell = (p) => cell.planes.every((q) => q.n[0] * p[0] + q.n[1] * p[1] + q.n[2] * p[2] <= q.d);
  const mn = [9, 9, 9], mx = [-9, -9, -9];
  for (const fc of cell.faces) for (const p of fc.pts) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]); }
  const seeds = [];
  for (let t = 0; t < nSub * 40 && seeds.length < nSub; t++) {
    const p = [mn[0] + rnd() * (mx[0] - mn[0]), mn[1] + rnd() * (mx[1] - mn[1]), mn[2] + rnd() * (mx[2] - mn[2])];
    if (inCell(p) && Z.densI(p[0], p[1], p[2]) > 0.002) seeds.push(p);
  }
  if (seeds.length < 2) return null;
  // les faces du bloc, avec leur normale vers l'extérieur ; les faces de la « boîte » (-1) sont dehors
  const base = cell.faces.map((fc) => {
    const P = fc.pts, a = sub3(P[1], P[0]), b = sub3(P[2], P[0]);
    let n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const L = Math.hypot(...n) || 1; n = n.map((v) => v / L);
    if (n[0] * (P[0][0] - fr.seed[0]) + n[1] * (P[0][1] - fr.seed[1]) + n[2] * (P[0][2] - fr.seed[2]) < 0) n = n.map((v) => -v);
    return { pts: P, n, ext: fc.pl === -1 };
  });
  const lerpV = (A, B, t) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t];
  const out = { pos: [], nor: [], col: [], fc: [], edg: [], loc: [] }, subs = [], ccache = new Map();
  // centres des triangles de peau (pour ne couper que ceux qui sont près de chaque petit morceau)
  const skC = new Float32Array(fr.skin.length / 6); let skR = 0;
  for (let t = 0, ti = 0; t < fr.skin.length; t += 18, ti++) {
    for (let k = 0; k < 3; k++) skC[ti * 3 + k] = (fr.skin[t + k] + fr.skin[t + 6 + k] + fr.skin[t + 12 + k]) / 3;
    for (let v = 0; v < 3; v++) skR = Math.max(skR, Math.hypot(fr.skin[t + v * 6] - skC[ti * 3], fr.skin[t + v * 6 + 1] - skC[ti * 3 + 1], fr.skin[t + v * 6 + 2] - skC[ti * 3 + 2]));
  }
  seeds.forEach((sf, i) => {
    let faces = base;
    const planes = [];
    const order = seeds.map((S, j) => [j, (S[0] - sf[0]) ** 2 + (S[1] - sf[1]) ** 2 + (S[2] - sf[2]) ** 2]).filter((x) => x[0] !== i).sort((a, b) => a[1] - b[1]);
    let maxR = 0; for (const fc of faces) for (const p of fc.pts) maxR = Math.max(maxR, (p[0] - sf[0]) ** 2 + (p[1] - sf[1]) ** 2 + (p[2] - sf[2]) ** 2);
    for (const [j, d2] of order) {
      if (d2 / 4 > maxR) break;
      const S = seeds[j], L = Math.sqrt(d2), n = [(S[0] - sf[0]) / L, (S[1] - sf[1]) / L, (S[2] - sf[2]) / L];
      const d = n[0] * (S[0] + sf[0]) / 2 + n[1] * (S[1] + sf[1]) / 2 + n[2] * (S[2] + sf[2]) / 2;
      const nf = cutCell(faces, n, d); if (!nf) continue;
      faces = nf; planes.push({ n, d });
      maxR = 0; for (const fc of faces) for (const p of fc.pts) maxR = Math.max(maxR, (p[0] - sf[0]) ** 2 + (p[1] - sf[1]) ** 2 + (p[2] - sf[2]) ** 2);
    }
    const T = [];
    // faces cassées (entre petits morceaux, et entre ce bloc et ses voisins), coupées par la forme du rocher
    const emit = (Tr, n) => {
      const ins = Tr.filter((v) => v[1] > 0).length; if (!ins) return;
      let poly;
      if (ins === 3) poly = Tr.map((v) => v[0]);
      else { poly = []; for (let j = 0; j < 3; j++) { const a = Tr[j], b = Tr[(j + 1) % 3]; if (a[1] > 0) poly.push(a[0]); if ((a[1] > 0) !== (b[1] > 0)) poly.push(lerpV(a[0], b[0], a[1] / (a[1] - b[1]))); } }
      for (let j = 1; j < poly.length - 1; j++) for (const p of [poly[0], poly[j], poly[j + 1]]) T.push(p[0], p[1], p[2], n[0], n[1], n[2], 1);
    };
    const mid = (a, b) => { const p = lerpV(a[0], b[0], 0.5); return [p, Z.densI(p[0], p[1], p[2])]; };
    const subd = (A, B, C, n, depth) => {
      const me = Math.max(Math.hypot(...sub3(A[0], B[0])), Math.hypot(...sub3(B[0], C[0])), Math.hypot(...sub3(A[0], C[0])));
      if (me <= h * 1.7 || depth > 7) return emit([A, B, C], n);
      const ab = mid(A, B), bc = mid(B, C), ca = mid(C, A);
      const vals = [A[1], B[1], C[1], ab[1], bc[1], ca[1]], m = me * 0.62;
      if (vals.every((v) => v > m)) return emit([A, B, C], n);
      if (vals.every((v) => v < -m)) return;
      subd(A, ab, ca, n, depth + 1); subd(ab, B, bc, n, depth + 1); subd(ca, bc, C, n, depth + 1); subd(ab, bc, ca, n, depth + 1);
    };
    for (const fc of faces) {
      if (fc.ext) continue;
      const P = fc.pts;
      for (let j = 1; j < P.length - 1; j++) subd([P[0], Z.densI(...P[0])], [P[j], Z.densI(...P[j])], [P[j + 1], Z.densI(...P[j + 1])], fc.n, 0);
    }
    // la peau du bloc, coupée par les plans des petits morceaux
    const sk = fr.skin, lim = Math.sqrt(maxR) + skR;
    for (let t = 0, ti = 0; t < sk.length; t += 18, ti++) {
      if ((skC[ti * 3] - sf[0]) ** 2 + (skC[ti * 3 + 1] - sf[1]) ** 2 + (skC[ti * 3 + 2] - sf[2]) ** 2 > lim * lim) continue; // trop loin
      let poly = [0, 1, 2].map((k) => Array.from(sk.subarray(t + k * 6, t + k * 6 + 6)));
      for (const pl of planes) {
        const sd = (v) => v[0] * pl.n[0] + v[1] * pl.n[1] + v[2] * pl.n[2] - pl.d;
        const o = [];
        for (let k = 0; k < poly.length; k++) { const A = poly[k], B = poly[(k + 1) % poly.length], sa = sd(A), sb = sd(B); if (sa <= 0) o.push(A); if ((sa <= 0) !== (sb <= 0)) { const tt = sa / (sa - sb); o.push(A.map((q, j) => q + (B[j] - q) * tt)); } }
        poly = o; if (poly.length < 3) break;
      }
      if (poly.length < 3) continue;
      for (let j = 1; j < poly.length - 1; j++) for (const v of [poly[0], poly[j], poly[j + 1]]) T.push(v[0], v[1], v[2], v[3], v[4], v[5], 0);
    }
    const nv = T.length / 7; if (nv < 3) { subs.push(null); return; }
    let cx = 0, cy = 0, cz = 0; for (let k = 0; k < nv; k++) { cx += T[k * 7] / nv; cy += T[k * 7 + 1] / nv; cz += T[k * 7 + 2] / nv; }
    const start = out.pos.length / 3, allP = planes.concat(cell.planes);
    let rad = 0;
    for (let k = 0; k < nv; k++) {
      const x = T[k * 7], y = T[k * 7 + 1], z = T[k * 7 + 2], inner = T[k * 7 + 6] === 1;
      out.pos.push(x, y, z); out.nor.push(T[k * 7 + 3], T[k * 7 + 4], T[k * 7 + 5]);
      const key = (Math.round((x + 1) * 4000) * 8001 + Math.round((y + 1) * 4000)) * 8001 + Math.round((z + 1) * 4000) + (inner ? 0.5 : 0);
      let cl = ccache.get(key); if (!cl) { cl = Z.colorAt(x, y, z, inner); ccache.set(key, cl); }
      out.col.push(cl[0], cl[1], cl[2]);
      out.fc.push(cx, cy, cz); out.loc.push(i);
      let e = 1; if (!inner) for (const pl of allP) e = Math.min(e, pl.d - (pl.n[0] * x + pl.n[1] * y + pl.n[2] * z));
      out.edg.push(Math.max(0, e));
      rad = Math.max(rad, Math.hypot(x - cx, y - cy, z - cz));
    }
    subs.push({ c: [cx, cy, cz], rad, start, count: nv, mat: Z.matAt(sf[0], sf[1], sf[2]), color: Z.colorAt(cx, cy, cz, true), seed: sf });
  });
  return { ...out, subs, seeds };
}
