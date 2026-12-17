// La carte : une petite place symétrique faite de blocs et de rampes.
// Chaque face peignable est un rectangle (origine O, axes U/V, normale N) :
// la peinture est stockée face par face (voir paint.js).
import * as THREE from 'three';

export const K = 1.33; // agrandissement de la carte (positions et tailles au sol, pas les hauteurs)
export const HALF_X = 28; // intérieur : x ∈ [-28, 28]
export const HALF_Z = 38.5; //          z ∈ [-38.5, 38.5]
export const STEP = 0.45; // marche franchissable sans sauter

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

// --- Description de la carte (côté équipe 0, z > 0 ; l'autre côté est le miroir) ---
const SHARED_BOXES = [
  // x, z, sx, sz, h, teinte
  [0, 0, 9, 9, 2, 'top'], // plateforme centrale
];
const SIDE_BOXES = [
  [0, 26.5, 14, 5, 1.5, 'base'], // base de départ
  [-7.5, 16, 3, 3, 1.4], // caisses
  [8, 18, 4, 2, 1.2],
  [0, 11.5, 8, 1, 1.3], // muret
  [14, 8, 5, 5, 3.2, 'tower'], // tour (on y monte en nageant sur ses murs)
  [-15, 9, 1, 8, 2.4], // mur de couloir
  [17, 20.5, 4, 4, 1],
  [-16, 21, 3, 5, 1.8],
  [-10, 3.5, 2, 2, 2.6], // pilier
  [18, 1.5, 2.3, 4.5, 1.6], // abris sur les côtés
  [-4.5, 21, 1.9, 1.9, 2.2],
  [6.8, 6.8, 1.5, 1.5, 2.6],
];
const SIDE_RAMPS = [
  // x0, x1, z0, z1, axe, haut côté max ?, hauteur
  [-2.5, 2.5, 20, 24, 'z', true, 1.5], // rampe de la base
  [-5, -1, 4.5, 8.5, 'z', false, 2], // rampe vers le centre
  [4.5, 8.5, 0.5, 4.5, 'x', false, 2], // rampe latérale du centre
];

const BASE_COLORS = {
  floor: 0xdedbd3,
  wall: 0xcfccc6,
  top: 0xe8e5de,
  base: 0xe2dccf,
  tower: 0xd6d2ca,
  perim: 0xc4c1bb,
  ramp: 0xd8d4cb,
};

export class Level {
  constructor() {
    this.boxes = [];
    this.ramps = [];
    this.faces = [];
    this.spawns = [
      [v3(-3 * K, 1.5, 26.5 * K), v3(3 * K, 1.5, 26.5 * K)],
      [v3(3 * K, 1.5, -26.5 * K), v3(-3 * K, 1.5, -26.5 * K)],
    ];

    // sol
    this.floor = this.addBox(v3(-HALF_X, -1, -HALF_Z), v3(HALF_X, 0, HALF_Z), { kind: 'floor', onlyTop: true });
    // enceinte (seule la face intérieure et le dessus sont construits)
    const H = 3.2;
    this.addBox(v3(-HALF_X - 1, 0, HALF_Z), v3(HALF_X + 1, H, HALF_Z + 1), { kind: 'perim', inward: v3(0, 0, -1) });
    this.addBox(v3(-HALF_X - 1, 0, -HALF_Z - 1), v3(HALF_X + 1, H, -HALF_Z), { kind: 'perim', inward: v3(0, 0, 1) });
    this.addBox(v3(HALF_X, 0, -HALF_Z), v3(HALF_X + 1, H, HALF_Z), { kind: 'perim', inward: v3(-1, 0, 0) });
    this.addBox(v3(-HALF_X - 1, 0, -HALF_Z), v3(-HALF_X, H, HALF_Z), { kind: 'perim', inward: v3(1, 0, 0) });

    const box = ([x0, z0, sx0, sz0, h, tint]) => { const x = x0 * K, z = z0 * K, sx = sx0 * K, sz = sz0 * K; return this.addBox(v3(x - sx / 2, 0, z - sz / 2), v3(x + sx / 2, h, z + sz / 2), { kind: tint || 'top' }); };
    SHARED_BOXES.forEach(box);
    for (const b of SIDE_BOXES) { box(b); box([-b[0], -b[1], b[2], b[3], b[4], b[5]]); }
    for (const r0 of SIDE_RAMPS) {
      const r = [r0[0] * K, r0[1] * K, r0[2] * K, r0[3] * K, r0[4], r0[5], r0[6]];
      this.addRamp(...r);
      const [x0, x1, z0, z1, axis, hiMax, h] = r;
      this.addRamp(-x1, -x0, -z1, -z0, axis, !hiMax, h);
    }
    this.buildFaces();
  }

  addBox(min, max, opt = {}) {
    const b = { type: 'box', min, max, kind: opt.kind, onlyTop: opt.onlyTop, inward: opt.inward, faces: {} };
    this.boxes.push(b);
    return b;
  }
  addRamp(x0, x1, z0, z1, axis, hiMax, h) {
    this.ramps.push({ type: 'ramp', x0, x1, z0, z1, axis, hiMax, h, kind: 'ramp' });
  }

  rampHeight(r, x, z) {
    const t = r.axis === 'z' ? (z - r.z0) / (r.z1 - r.z0) : (x - r.x0) / (r.x1 - r.x0);
    const c = Math.min(1, Math.max(0, t));
    return r.h * (r.hiMax ? c : 1 - c);
  }

  // --- Faces peignables ---
  makeFace(C, V, N, w, h, opt) {
    const U = new THREE.Vector3().crossVectors(V, N).normalize();
    const O = C.clone().addScaledVector(U, -w / 2).addScaledVector(V, -h / 2);
    const f = { id: this.faces.length, O, U, V: V.clone(), N: N.clone(), C: C.clone(), w, h, ...opt };
    this.faces.push(f);
    return f;
  }
  insideAnyBox(p, except) {
    for (const b of this.boxes) {
      if (b === except || b === this.floor) continue;
      if (p.x > b.min.x && p.x < b.max.x && p.y > b.min.y && p.y < b.max.y && p.z > b.min.z && p.z < b.max.z) return true;
    }
    return false;
  }
  buildFaces() {
    const up = v3(0, 1, 0);
    for (const b of this.boxes) {
      const { min, max } = b;
      const sx = max.x - min.x, sy = max.y - min.y, sz = max.z - min.z;
      const cx = (min.x + max.x) / 2, cz = (min.z + max.z) / 2, cy = (min.y + max.y) / 2;
      const isFloor = b.kind === 'floor';
      const topKind = isFloor ? 'floor' : b.kind;
      b.faces.py = this.makeFace(v3(cx, max.y, cz), v3(0, 0, -1), up, sx, sz, {
        kind: topKind, scoring: b.kind !== 'perim', color: BASE_COLORS[topKind] || BASE_COLORS.top, box: b, top: true,
      });
      if (b.onlyTop) continue;
      const sides = [
        ['px', v3(max.x, cy, cz), v3(1, 0, 0), sz],
        ['nx', v3(min.x, cy, cz), v3(-1, 0, 0), sz],
        ['pz', v3(cx, cy, max.z), v3(0, 0, 1), sx],
        ['nz', v3(cx, cy, min.z), v3(0, 0, -1), sx],
      ];
      for (const [key, C, N, w] of sides) {
        if (b.inward && N.dot(b.inward) < 0.5) continue;
        // face collée à un autre bloc : inutile
        const probe = C.clone().addScaledVector(N, 0.05);
        if (this.insideAnyBox(probe, b)) continue;
        b.faces[key] = this.makeFace(C, up, N, w, sy, {
          kind: 'wall', scoring: false, color: b.kind === 'perim' ? BASE_COLORS.perim : BASE_COLORS.wall, box: b, wall: true,
        });
      }
    }
    for (const r of this.ramps) {
      const L = r.axis === 'z' ? r.z1 - r.z0 : r.x1 - r.x0;
      const W = r.axis === 'z' ? r.x1 - r.x0 : r.z1 - r.z0;
      // direction de montée (horizontale)
      const D = r.axis === 'z' ? v3(0, 0, r.hiMax ? 1 : -1) : v3(r.hiMax ? 1 : -1, 0, 0);
      const V = D.clone().multiplyScalar(L).add(v3(0, r.h, 0)).normalize();
      const N = D.clone().multiplyScalar(-r.h).add(v3(0, L, 0)).normalize();
      const C = v3((r.x0 + r.x1) / 2, r.h / 2, (r.z0 + r.z1) / 2);
      r.face = this.makeFace(C, V, N, W, Math.hypot(L, r.h), { kind: 'ramp', scoring: true, color: BASE_COLORS.ramp, ramp: r, top: true });
    }
  }

  // --- Maillages ---
  buildMeshes(material, trimMaterial) {
    const group = new THREE.Group();
    const pos = [], nor = [], col = [], atlas = [], tile = [];
    const c = new THREE.Color();
    const P = new THREE.Vector3();
    for (const f of this.faces) {
      c.set(f.color);
      const corners = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]];
      for (const [a, bb] of corners) {
        P.copy(f.O).addScaledVector(f.U, a * f.w).addScaledVector(f.V, bb * f.h);
        pos.push(P.x, P.y, P.z);
        nor.push(f.N.x, f.N.y, f.N.z);
        // fausse occlusion ambiante : bas des murs plus sombre
        const ao = f.wall && bb === 0 && f.box.min.y >= 0 ? 0.78 : 1;
        col.push(c.r * ao, c.g * ao, c.b * ao);
        const r = f.rect;
        atlas.push((r.x + a * r.w) / r.S, (r.y + bb * r.h) / r.S);
        tile.push(a * f.w + (f.top ? f.O.x : 0), bb * f.h + (f.top ? -f.O.z : 0));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aAtlas', new THREE.Float32BufferAttribute(atlas, 2));
    g.setAttribute('aTile', new THREE.Float32BufferAttribute(tile, 2));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
    this.paintMesh = mesh;

    // côtés des rampes et bordures (non peignables)
    const tp = [], tn = [];
    const tri = (a, b, cc) => {
      const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(cc, a)).normalize();
      for (const p of [a, b, cc]) { tp.push(p.x, p.y, p.z); tn.push(n.x, n.y, n.z); }
    };
    for (const r of this.ramps) {
      if (r.axis === 'z') {
        const zl = r.hiMax ? r.z0 : r.z1, zh = r.hiMax ? r.z1 : r.z0;
        for (const x of [r.x0, r.x1]) {
          const a = v3(x, 0, zl), b = v3(x, 0, zh), cc = v3(x, r.h, zh);
          if ((x === r.x0) === (zh > zl)) tri(a, b, cc); else tri(a, cc, b);
        }
      } else {
        const xl = r.hiMax ? r.x0 : r.x1, xh = r.hiMax ? r.x1 : r.x0;
        for (const z of [r.z0, r.z1]) {
          const a = v3(xl, 0, z), b = v3(xh, 0, z), cc = v3(xh, r.h, z);
          if ((z === r.z1) === (xh > xl)) tri(a, b, cc); else tri(a, cc, b);
        }
      }
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3));
    tg.setAttribute('normal', new THREE.Float32BufferAttribute(tn, 3));
    const trims = new THREE.Mesh(tg, trimMaterial);
    trims.material.side = THREE.DoubleSide;
    trims.castShadow = true; trims.receiveShadow = true;
    group.add(trims);

    // liserés sombres sur les arêtes du haut des blocs (lisibilité des formes)
    const edgeGeo = new THREE.BoxGeometry(1, 1, 1);
    const edges = [];
    for (const b of this.boxes) {
      if (b === this.floor) continue;
      const { min, max } = b, t = 0.12;
      const y = max.y + 0.005;
      const sx = max.x - min.x, sz = max.z - min.z;
      edges.push([min.x + sx / 2, y, min.z, sx + t, t, t], [min.x + sx / 2, y, max.z, sx + t, t, t]);
      edges.push([min.x, y, min.z + sz / 2, t, t, sz + t], [max.x, y, min.z + sz / 2, t, t, sz + t]);
    }
    const em = new THREE.InstancedMesh(edgeGeo, trimMaterial, edges.length);
    const m = new THREE.Matrix4();
    edges.forEach(([x, y, z, a, b2, cc], i) => { m.makeScale(a, b2, cc).setPosition(x, y - b2 / 2 + 0.03, z); em.setMatrixAt(i, m); });
    em.castShadow = false; em.receiveShadow = true;
    group.add(em);
    return group;
  }

  // --- Collisions ---
  // Sol sous les pieds : { y, face }
  groundAt(x, z, feetY, margin = 0.15) {
    let best = -Infinity, face = null;
    for (const b of this.boxes) {
      if (x < b.min.x - margin || x > b.max.x + margin || z < b.min.z - margin || z > b.max.z + margin) continue;
      const top = b.max.y;
      if (top <= feetY + STEP && top > best) { best = top; face = b.faces.py; }
    }
    for (const r of this.ramps) {
      if (x < r.x0 - margin || x > r.x1 + margin || z < r.z0 - margin || z > r.z1 + margin) continue;
      const h = this.rampHeight(r, x, z);
      if (h <= feetY + STEP && h > best) { best = h; face = r.face; }
    }
    return { y: best, face };
  }

  // Repousse un personnage (cylindre) hors des murs. Renvoie le contact mural éventuel.
  pushOut(pos, radius, height) {
    let contact = null;
    const feet = pos.y, head = pos.y + height;
    for (const b of this.boxes) {
      if (b === this.floor) continue;
      if (b.max.y <= feet + STEP || b.min.y >= head) continue;
      const cx = Math.max(b.min.x, Math.min(pos.x, b.max.x));
      const cz = Math.max(b.min.z, Math.min(pos.z, b.max.z));
      let dx = pos.x - cx, dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= radius * radius) continue;
      let nx, nz, push;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2); nx = dx / d; nz = dz / d; push = radius - d;
      } else {
        // centre dans le bloc : sortir par le côté le plus proche
        const opts = [[pos.x - b.min.x, -1, 0], [b.max.x - pos.x, 1, 0], [pos.z - b.min.z, 0, -1], [b.max.z - pos.z, 0, 1]];
        opts.sort((a, c) => a[0] - c[0]);
        [, nx, nz] = opts[0]; push = opts[0][0] + radius;
      }
      pos.x += nx * push; pos.z += nz * push;
      // face touchée (normale dominante)
      let key = Math.abs(nx) > Math.abs(nz) ? (nx > 0 ? 'px' : 'nx') : (nz > 0 ? 'pz' : 'nz');
      const face = b.faces[key];
      if (!contact || b.max.y > contact.top) contact = { nx, nz, face, top: b.max.y, point: new THREE.Vector3(pos.x - nx * radius, 0, pos.z - nz * radius) };
    }
    for (const r of this.ramps) {
      const cx = Math.max(r.x0, Math.min(pos.x, r.x1));
      const cz = Math.max(r.z0, Math.min(pos.z, r.z1));
      const h = this.rampHeight(r, cx, cz);
      if (h <= feet + STEP) continue;
      let dx = pos.x - cx, dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= radius * radius) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2); pos.x += (dx / d) * (radius - d); pos.z += (dz / d) * (radius - d);
      } else {
        // dans la rampe sous la surface : on remonte (glissade)
        const opts = r.axis === 'z' ? [[pos.x - r.x0, -1, 0], [r.x1 - pos.x, 1, 0]] : [[pos.z - r.z0, 0, -1], [r.z1 - pos.z, 0, 1]];
        opts.sort((a, c) => a[0] - c[0]);
        pos.x += opts[0][1] * (opts[0][0] + radius); pos.z += opts[0][2] * (opts[0][0] + radius);
      }
    }
    // enceinte
    pos.x = Math.max(-HALF_X + radius, Math.min(HALF_X - radius, pos.x));
    pos.z = Math.max(-HALF_Z + radius, Math.min(HALF_Z - radius, pos.z));
    return contact;
  }

  // Segment p0 → p1 contre la carte : { t, point, normal, face } ou null
  segmentHit(p0, p1) {
    const d = new THREE.Vector3().subVectors(p1, p0);
    let best = null;
    for (const b of this.boxes) {
      let tmin = 0, tmax = 1, axisHit = -1, sign = 0;
      let ok = true;
      for (let a = 0; a < 3; a++) {
        const o = p0.getComponent(a), dd = d.getComponent(a);
        const mn = b.min.getComponent(a), mx = b.max.getComponent(a);
        if (Math.abs(dd) < 1e-9) { if (o < mn || o > mx) { ok = false; break; } continue; }
        let t1 = (mn - o) / dd, t2 = (mx - o) / dd, s = -1;
        if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
        if (t1 > tmin) { tmin = t1; axisHit = a; sign = s; }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) { ok = false; break; }
      }
      if (!ok || axisHit < 0) continue;
      if (!best || tmin < best.t) {
        const key = ['x', 'y', 'z'][axisHit];
        const fkey = (sign > 0 ? 'p' : 'n') + key;
        const normal = new THREE.Vector3(); normal.setComponent(axisHit, sign);
        best = { t: tmin, normal, face: b.faces[fkey] || null };
      }
    }
    for (const r of this.ramps) {
      // recherche simple le long du segment
      const N = 12;
      let prevAbove = true;
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        if (best && t > best.t) break;
        const x = p0.x + d.x * t, y = p0.y + d.y * t, z = p0.z + d.z * t;
        const inside = x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
        const below = inside && y < this.rampHeight(r, x, z);
        if (below && (i > 0 || !prevAbove)) {
          let lo = (i - 1) / N, hi = t;
          if (i === 0) lo = 0;
          for (let k = 0; k < 8; k++) {
            const m = (lo + hi) / 2;
            const mx = p0.x + d.x * m, my = p0.y + d.y * m, mz = p0.z + d.z * m;
            const ins = mx >= r.x0 && mx <= r.x1 && mz >= r.z0 && mz <= r.z1;
            if (ins && my < this.rampHeight(r, mx, mz)) hi = m; else lo = m;
          }
          if (!best || hi < best.t) best = { t: hi, normal: r.face.N.clone(), face: r.face };
          break;
        }
        prevAbove = !below;
      }
    }
    if (best) best.point = p0.clone().addScaledVector(d, best.t);
    return best;
  }
}
