// La peinture : un grand « atlas » (texture 2048×2048) où chaque face de la carte a son rectangle.
// Les éclaboussures sont dessinées par la carte graphique dans cet atlas (formes organiques,
// gouttelettes, bords nets). En parallèle, une grille grossière (4 cases par mètre) garde
// qui possède quoi : elle sert au score, à savoir si on nage dans sa couleur, etc.
// Canaux de l'atlas : R = équipe 0, G = équipe 1, B = « fraîcheur » (encre qui vient de tomber).
import * as THREE from 'three';

export const TEAM_COLORS = [new THREE.Color('#ff6a13'), new THREE.Color('#2f5bff')];
export const TEAM_CSS = ['#ff6a13', '#3a66ff'];
export const TEAM_NAMES = ['Orange', 'Bleu'];

const S = 3072;
const PAD = 3;
const CPU_DENS = 4; // cases par mètre
const MAX_SPLATS = 2048;

export class Paint {
  constructor(renderer, faces) {
    this.renderer = renderer;
    this.faces = faces;
    this.pack();

    this.rt = new THREE.WebGLRenderTarget(S, S, {
      type: THREE.UnsignedByteType, depthBuffer: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
    });

    // grilles CPU
    this.counts = [0, 0, 0];
    this.scoreTotal = 0;
    for (const f of faces) {
      f.cw = Math.max(1, Math.ceil(f.w * CPU_DENS));
      f.ch = Math.max(1, Math.ceil(f.h * CPU_DENS));
      f.cells = new Uint8Array(f.cw * f.ch);
      if (f.scoring) this.scoreTotal += f.cw * f.ch;
    }

    this.buildSplatPass();
    this.queue = [];
    this.lastSplat = -10;
    this.log = [];
    this.clear();
  }

  // Range les faces dans l'atlas (étagères), densité la plus haute possible
  pack() {
    const faces = [...this.faces].sort((a, b) => b.h - a.h);
    for (let dens = 40; dens >= 6; dens -= 1) {
      let x = 0, y = 0, rowH = 0, ok = true;
      const rects = new Map();
      for (const f of faces) {
        const w = Math.ceil(f.w * dens) + PAD * 2, h = Math.ceil(f.h * dens) + PAD * 2;
        if (x + w > S) { x = 0; y += rowH; rowH = 0; }
        if (w > S || y + h > S) { ok = false; break; }
        rects.set(f, { x: x + PAD, y: y + PAD, w: w - PAD * 2, h: h - PAD * 2, S, dens });
        x += w; rowH = Math.max(rowH, h);
      }
      if (ok) { for (const [f, r] of rects) f.rect = r; this.dens = dens; return; }
    }
    throw new Error('Atlas trop petit');
  }

  buildSplatPass() {
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(0, S, S, 0, -1, 1);

    // passe 1 : la fraîcheur s'estompe (multiplie le canal B)
    this.fadeMat = new THREE.ShaderMaterial({
      uniforms: { uFade: { value: 0.95 } },
      vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform float uFade; void main(){ gl_FragColor = vec4(1.0, 1.0, uFade, 1.0); }',
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      depthTest: false, depthWrite: false, transparent: true,
    });
    const fade = new THREE.Mesh(new THREE.PlaneGeometry(S, S), this.fadeMat);
    fade.position.set(S / 2, S / 2, 0);
    fade.renderOrder = 0; fade.frustumCulled = false;
    this.fadeMesh = fade;
    this.scene.add(fade);

    // passe 2 : les éclaboussures (instances)
    const base = new THREE.PlaneGeometry(2, 2);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    this.aCenter = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPLATS * 2), 2);
    this.aRect = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPLATS * 4), 4);
    this.aInfo = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPLATS * 4), 4); // rayon, équipe, graine, forme
    for (const a of [this.aCenter, this.aRect, this.aInfo]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iCenter', this.aCenter);
    g.setAttribute('iRect', this.aRect);
    g.setAttribute('iInfo', this.aInfo);
    g.instanceCount = 0;
    this.splatGeo = g;
    const mat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */`
        attribute vec2 iCenter; attribute vec4 iRect; attribute vec4 iInfo;
        varying vec2 vP; varying vec4 vRect; varying vec4 vInfo;
        void main(){
          vP = position.xy * 1.9;
          vRect = iRect; vInfo = iInfo;
          vec2 p = iCenter + vP * iInfo.x;
          gl_Position = projectionMatrix * vec4(p, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */`
        varying vec2 vP; varying vec4 vRect; varying vec4 vInfo;
        float h1(float n){ return fract(sin(n) * 43758.5453); }
        float vnoise(float a, float s){
          float i = floor(a), f = fract(a); f = f*f*(3.0-2.0*f);
          return mix(h1(i + s), h1(mod(i + 1.0, 12.0) + s), f);
        }
        void main(){
          vec2 fc = gl_FragCoord.xy;
          if (fc.x < vRect.x || fc.y < vRect.y || fc.x > vRect.z || fc.y > vRect.w) discard;
          float seed = vInfo.z * 17.0;
          float shape = vInfo.w; // 0 = goutte ronde, 1 = éclaboussure, 2 = trace de rouleau
          float ang = atan(vP.y, vP.x) / 6.2831853 * 12.0;
          if (ang < 0.0) ang += 12.0;
          float r = length(vP);
          float wob = shape > 1.5 ? 0.06 : (shape > 0.5 ? 0.28 : 0.16);
          float edge = 1.0 + (vnoise(ang, seed) - 0.5) * wob * 2.0 + (vnoise(ang * 2.0, seed + 3.0) - 0.5) * wob;
          float m = 1.0 - smoothstep(edge - 0.16, edge + 0.04, r);
          // gouttelettes autour
          if (shape > 0.5 && shape < 1.5) {
            for (int i = 0; i < 7; i++) {
              float fi = float(i);
              float a = h1(seed + fi * 3.1) * 6.2831853;
              float dist = 1.05 + h1(seed + fi * 5.7) * 0.75;
              float rr = 0.06 + h1(seed + fi * 9.3) * 0.13;
              vec2 c = vec2(cos(a), sin(a)) * dist;
              m = max(m, 1.0 - smoothstep(rr - 0.06, rr + 0.03, length(vP - c)));
              // petite traînée vers le centre
              vec2 c2 = c * 0.86;
              m = max(m, 1.0 - smoothstep(rr * 0.6 - 0.05, rr * 0.6 + 0.03, length(vP - c2)));
            }
          }
          if (m <= 0.002) discard;
          float team = vInfo.y;
          gl_FragColor = vec4(team < 0.5 ? 1.0 : 0.0, team < 0.5 ? 0.0 : 1.0, 1.0, m);
        }`,
      transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false; mesh.renderOrder = 1;
    this.scene.add(mesh);
  }

  clear() {
    const r = this.renderer;
    const prev = r.getRenderTarget();
    const cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha();
    r.setRenderTarget(this.rt);
    r.setClearColor(0x000000, 0);
    r.clear(true, false, false);
    r.setRenderTarget(prev);
    r.setClearColor(cc, ca);
    for (const f of this.faces) f.cells.fill(0);
    this.counts = [this.scoreTotal, 0, 0];
    this.queue.length = 0;
    this.pending = [];
    this.log = [];
  }

  // Éclaboussure : point du monde P, rayon R (m), équipe, graine.
  // opts.shape : 0 goutte, 1 éclaboussure (défaut), 2 rouleau. opts.grow : petite animation d'apparition.
  splat(P, R, team, seed = Math.random(), opts = {}) {
    const shape = opts.shape ?? 1;
    if (opts.log !== false) this.log.push([+P.x.toFixed(2), +P.y.toFixed(2), +P.z.toFixed(2), +R.toFixed(2), team, +seed.toFixed(3), shape]);
    const grow = opts.grow !== false;
    const D = new THREE.Vector3();
    let changed = 0;
    for (const f of this.faces) {
      D.subVectors(P, f.C);
      const d = D.dot(f.N);
      if (d < -0.06 || d >= R) continue;
      const rr = Math.sqrt(R * R - Math.max(0, d) * Math.max(0, d));
      D.subVectors(P, f.O);
      const u = D.dot(f.U), v = D.dot(f.V);
      if (u < -rr * 1.9 || v < -rr * 1.9 || u > f.w + rr * 1.9 || v > f.h + rr * 1.9) continue;
      const r = f.rect;
      const item = [r.x + u * r.dens, r.y + v * r.dens, rr * r.dens, r.x - PAD, r.y - PAD, r.x + r.w + PAD, r.y + r.h + PAD, team, seed, shape];
      if (grow) {
        this.queue.push(scaled(item, 0.55));
        this.pending.push({ at: performance.now() + 35, item: scaled(item, 0.82) });
        this.pending.push({ at: performance.now() + 75, item });
      } else this.queue.push(item);
      changed += this.paintCells(f, u, v, rr * (shape === 1 ? 0.95 : 0.9), team + 1);
    }
    this.lastSplat = performance.now();
    return changed;
  }

  paintCells(f, u, v, rr, val) {
    const k = CPU_DENS;
    const i0 = Math.max(0, Math.floor((u - rr) * k)), i1 = Math.min(f.cw - 1, Math.floor((u + rr) * k));
    const j0 = Math.max(0, Math.floor((v - rr) * k)), j1 = Math.min(f.ch - 1, Math.floor((v + rr) * k));
    const r2 = rr * rr;
    let changed = 0;
    for (let j = j0; j <= j1; j++) {
      const cv = (j + 0.5) / k - v;
      for (let i = i0; i <= i1; i++) {
        const cu = (i + 0.5) / k - u;
        if (cu * cu + cv * cv > r2) continue;
        const idx = j * f.cw + i, old = f.cells[idx];
        if (old === val) continue;
        f.cells[idx] = val;
        if (f.scoring) { this.counts[old]--; this.counts[val]++; }
        changed++;
      }
    }
    return changed;
  }

  // 0 = rien, 1 = équipe 0, 2 = équipe 1
  teamAt(face, P) {
    if (!face) return 0;
    const D = new THREE.Vector3().subVectors(P, face.O);
    const i = Math.floor(D.dot(face.U) * CPU_DENS), j = Math.floor(D.dot(face.V) * CPU_DENS);
    if (i < 0 || j < 0 || i >= face.cw || j >= face.ch) return 0;
    return face.cells[j * face.cw + i];
  }

  score() {
    const t = this.scoreTotal;
    return { a: this.counts[1] / t, b: this.counts[2] / t };
  }

  // À appeler une fois par image
  update(dt) {
    const now = performance.now();
    if (this.pending.length) {
      const keep = [];
      for (const p of this.pending) (p.at <= now ? this.queue : keep).push(p.at <= now ? p.item : p);
      this.pending = keep;
    }
    // l'éclat de l'encre fraîche s'estompe par paliers (moins de travail pour la carte graphique)
    const fresh = now - this.lastSplat < 2500;
    this.fadeAcc = (this.fadeAcc || 0) + dt;
    const doFade = fresh && this.fadeAcc > 0.12;
    if (!this.queue.length && !doFade) return;
    let n = 0;
    const items = this.queue.splice(0, MAX_SPLATS);
    for (const it of items) {
      this.aCenter.setXY(n, it[0], it[1]);
      this.aRect.setXYZW(n, it[3], it[4], it[5], it[6]);
      this.aInfo.setXYZW(n, it[2], it[7], it[8], it[9]);
      n++;
    }
    this.splatGeo.instanceCount = n;
    for (const a of [this.aCenter, this.aRect, this.aInfo]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
    this.fadeMesh.visible = doFade;
    if (doFade) { this.fadeMat.uniforms.uFade.value = Math.exp(-this.fadeAcc * 1.6); this.fadeAcc = 0; }
    const r = this.renderer;
    const prev = r.getRenderTarget();
    const ac = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(this.rt);
    r.render(this.scene, this.cam);
    r.setRenderTarget(prev);
    r.autoClear = ac;
  }

  // Matériau des surfaces : couleur de base + encre (bords nets, relief, brillance, éclat quand c'est frais)
  makeSurfaceMaterial() {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
    const uniforms = {
      uPaint: { value: this.rt.texture },
      uTeamA: { value: TEAM_COLORS[0] },
      uTeamB: { value: TEAM_COLORS[1] },
      uBump: { value: 1.0 },
      uTime: { value: 0 },
    };
    this.surfaceUniforms = uniforms;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aAtlas; attribute vec2 aTile; varying vec2 vAtlas; varying vec2 vTile; varying vec3 vWorld;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvAtlas = aAtlas; vTile = aTile; vWorld = (modelMatrix * vec4(position,1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', /* glsl */`#include <common>
          uniform sampler2D uPaint; uniform vec3 uTeamA; uniform vec3 uTeamB; uniform float uBump; uniform float uTime;
          varying vec2 vAtlas; varying vec2 vTile; varying vec3 vWorld;
          float inkM; float inkFresh; vec3 inkC; float inkCov;
          vec3 inkPerturb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir) {
            vec3 vSigmaX = dFdx(surf_pos), vSigmaY = dFdy(surf_pos);
            vec3 R1 = cross(vSigmaY, surf_norm), R2 = cross(surf_norm, vSigmaX);
            float fDet = dot(vSigmaX, R1) * faceDir;
            vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
            return normalize(abs(fDet) * surf_norm - vGrad);
          }`)
        .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
          {
            // 4 lectures décalées d'un demi-texel : bords bien lisses même de près
            vec2 hx = vec2(0.5 / ${S}.0, 0.0), hy = vec2(0.0, 0.5 / ${S}.0);
            vec4 pt = 0.25 * (texture2D(uPaint, vAtlas - hx - hy) + texture2D(uPaint, vAtlas + hx - hy) + texture2D(uPaint, vAtlas - hx + hy) + texture2D(uPaint, vAtlas + hx + hy));
            inkCov = max(pt.r, pt.g);
            inkFresh = pt.b;
            float aa = fwidth(inkCov) * 0.75 + 0.02;
            inkM = smoothstep(0.5 - aa, 0.5 + aa, inkCov);
            inkC = pt.r >= pt.g ? uTeamA : uTeamB;
            // carrelage discret sur la base
            vec2 gt = abs(fract(vTile * 0.5) - 0.5);
            float gl = 1.0 - smoothstep(0.0, 0.025 + fwidth(vTile.x) * 0.5, min(gt.x, gt.y));
            vec3 base = diffuseColor.rgb * (1.0 - gl * 0.16);
            // liseré plus sombre au bord de l'encre (épaisseur)
            float rim = smoothstep(0.5 - aa, 0.5 + aa, inkCov) - smoothstep(0.56, 0.72, inkCov);
            vec3 ink = inkC * (1.0 - rim * 0.35);
            // légère variation dans l'encre (aspect liquide)
            ink *= 0.92 + 0.08 * smoothstep(0.55, 1.0, inkCov);
            diffuseColor.rgb = mix(base, ink, inkM);
          }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.16 - inkFresh * 0.1, inkM);')
        .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
          {
            float hgt = smoothstep(0.42, 0.75, inkCov);
            vec2 dH = vec2(dFdx(hgt), dFdy(hgt)) * uBump;
            normal = inkPerturb(-vViewPosition, normal, dH, faceDirection);
          }`)
        .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
          totalEmissiveRadiance += inkM * (inkC * (0.10 + inkFresh * 0.35) + vec3(inkFresh * inkFresh * 0.06));`);
    };
    return mat;
  }
}

function scaled(item, k) {
  const c = item.slice();
  c[2] *= k;
  return c;
}
