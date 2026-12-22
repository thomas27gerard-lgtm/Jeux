// Les matières de la cathédrale de Lindomitus, réglées d'abord dans la scène d'essai (dossier materiaux/) :
// pierre humide, rouille écaillée, dalles, cire, or ancien, slime.
// Images : public/textures/ (Poly Haven et ambientCG, licence libre CC0). Pour chaque pack :
//   _diff = couleur (sRGB), _nor_gl = relief, _arm = rouge AO, vert rugosité, bleu métal (linéaires).
// Si une image manque, le décor garde ses textures dessinées à la main.
import * as THREE from 'three';
import { IS_MOBILE } from './touch.js';

let env = null; // les reflets pour les métaux (créés par reflets(), avant le décor)
const NOMS = ['red_sandstone_tiles', 'dark_rock', 'dark_rock_02', 'rust_coarse_01', 'metal_plate', 'brown_leather', 'rock059'];
const PACKS = {};

export async function loadMatieres() {
  if (!/^https?:$/.test(location.protocol)) return;
  const image = async (nom, type) => {
    const rep = await fetch(`textures/${nom}_${type}.webp`);
    if (!rep.ok || !/image/.test(rep.headers.get('content-type') || '')) throw new Error(`${nom}_${type}`);
    const o = { imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none' };
    if (IS_MOBILE) Object.assign(o, { resizeWidth: 512, resizeHeight: 512, resizeQuality: 'high' }); // 4 fois moins de mémoire sur téléphone
    const t = new THREE.Texture(await createImageBitmap(await rep.blob(), o));
    t.flipY = false; // déjà retournée par createImageBitmap
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = IS_MOBILE ? 2 : 8;
    if (type === 'diff') t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  await Promise.all(NOMS.map(async (nom) => {
    try {
      const [map, normalMap, arm] = await Promise.all(['diff', 'nor_gl', 'arm'].map((t) => image(nom, t)));
      PACKS[nom] = { map, normalMap, arm };
    } catch (e) { console.warn('Matière absente, version simple utilisée :', e.message); }
  }));
}

// ---------- le bruit : une petite image qui se répète, calculée une fois (bien plus rapide que dans le shader) ----------
// rouge = grosses taches, vert = taches fines, bleu = filaments (pour le slime)
let bruitTex = null;
export function bruit() {
  if (bruitTex) return bruitTex;
  const N = 256, d = new Uint8Array(N * N * 4);
  const h = (x, y, s) => { let v = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); v = Math.imul(v ^ (v >>> 13), 1274126177); return ((v ^ (v >>> 16)) >>> 0) / 4294967296; };
  const val = (x, y, P, s) => { // bruit doux qui boucle tous les P carreaux
    const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), m = (k) => ((k % P) + P) % P;
    const p = (q, r) => h(m(i + q), m(j + r), s);
    return (p(0, 0) * (1 - u) + p(1, 0) * u) * (1 - v) + (p(0, 1) * (1 - u) + p(1, 1) * u) * v;
  };
  const trois = (x, y, P, s) => val(x * P, y * P, P, s) * 0.55 + val(x * P * 2, y * P * 2, P * 2, s + 1) * 0.29 + val(x * P * 4, y * P * 4, P * 4, s + 2) * 0.16;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i / N, y = j / N, k = (j * N + i) * 4;
    const tx = val(x * 6, y * 6, 6, 50) - 0.5, ty = val(x * 6, y * 6, 6, 60) - 0.5;
    const f = trois(x + tx * 0.16, y + ty * 0.16, 7, 70);
    d[k] = trois(x, y, 4, 10) * 255; d[k + 1] = trois(x, y, 12, 30) * 255;
    d[k + 2] = Math.pow(1 - Math.abs(f - 0.5) * 2, 7) * 255; d[k + 3] = 255;
  }
  bruitTex = new THREE.DataTexture(d, N, N);
  bruitTex.wrapS = bruitTex.wrapT = THREE.RepeatWrapping; bruitTex.magFilter = THREE.LinearFilter; bruitTex.minFilter = THREE.LinearMipmapLinearFilter;
  bruitTex.generateMipmaps = true; bruitTex.needsUpdate = true;
  return bruitTex;
}

// ---------- UV en mètres : chaque triangle reçoit l'image par sa face la plus directe ----------
export function uvMetres(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position.array, n = g.attributes.position.count, uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i += 3) {
    const a = i * 3, ux = p[a + 3] - p[a], uy = p[a + 4] - p[a + 1], uz = p[a + 5] - p[a + 2], vx = p[a + 6] - p[a], vy = p[a + 7] - p[a + 1], vz = p[a + 8] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, X = Math.abs(nx), Y = Math.abs(ny), Z = Math.abs(nz);
    for (let k = 0; k < 3; k++) {
      const q = a + k * 3, o = (i + k) * 2;
      if (Y >= X && Y >= Z) { uv[o] = p[q]; uv[o + 1] = -p[q + 2]; } else if (X >= Z) { uv[o] = nx > 0 ? -p[q + 2] : p[q + 2]; uv[o + 1] = p[q + 1]; } else { uv[o] = nz > 0 ? p[q] : -p[q]; uv[o + 1] = p[q + 1]; }
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

// ---------- pierre et métal ----------
// La lumière des centaines de bougies des étages et le jour derrière la statue : calculés par une formule selon l'endroit,
// parce que de vraies lampes partout seraient trop lourdes. À garder en accord avec les étages de cathedral.js.
const LUEURS_GLSL = `
vec3 lueurs(vec3 p, vec3 n) {
  vec3 L = vec3(0.0); float sz = p.z < 0.0 ? -1.0 : 1.0, az = abs(p.z);
  float flotte = 0.85 + 0.3 * texture2D(uBruit, vec2(p.x * 0.031, 0.3)).r; // les bougies ne sont pas toutes groupées pareil
  // deux rangées de bougies (galerie et corniche) de chaque côté de la nef
  vec3 d1 = vec3(0.0, 12.9 - p.y, sz * 12.2 - p.z), d2 = vec3(0.0, 20.2 - p.y, sz * 12.2 - p.z);
  L += vec3(1.0, 0.46, 0.16) * flotte * (max(0.0, dot(n, (viewMatrix * vec4(normalize(d1), 0.0)).xyz) * 0.8 + 0.2) / (1.0 + 0.3 * dot(d1, d1))
    + 1.3 * max(0.0, dot(n, (viewMatrix * vec4(normalize(d2), 0.0)).xyz) * 0.8 + 0.2) / (1.0 + 0.12 * dot(d2, d2)));
  // les lustres sous la voûte : une lueur chaude qui monte
  vec3 d3 = vec3(0.0, 22.0 - p.y, sz * 6.5 - p.z);
  L += vec3(0.95, 0.68, 0.42) * smoothstep(18.0, 20.0, p.y) * max(0.0, dot(n, (viewMatrix * vec4(normalize(d3), 0.0)).xyz) * 0.7 + 0.3) * 42.0 / (40.0 + dot(d3, d3));
  // le fond du chœur : le jour pâle autour de la statue, et les bougies de l'estrade par dessous
  if (p.x < -30.0) {
    vec3 d4 = vec3(-31.0, 22.0, 0.0) - p, d5 = vec3(-31.0, 3.0, p.z * 0.5) - p;
    L += vec3(0.72, 0.95, 0.6) * max(0.0, dot(n, (viewMatrix * vec4(normalize(d4), 0.0)).xyz) * 0.85 + 0.15) * 85.0 / (40.0 + dot(d4, d4));
    L += vec3(1.0, 0.5, 0.18) * max(0.0, dot(n, (viewMatrix * vec4(normalize(d5), 0.0)).xyz) * 0.85 + 0.15) * 20.0 / (16.0 + dot(d5, d5));
  }
  return L;
}`;
// humide : flaques au sol, coulures sur les murs. suie : grandes taches noires.
function salir(mat, { humide = 0.8, suie = 0.8 } = {}) {
  const U = { uBruit: { value: bruit() }, uSale: { value: new THREE.Vector2(humide, suie) }, uGl: SLIME_G };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMonde; varying vec3 vNMonde;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMonde = (modelMatrix * vec4(position, 1.0)).xyz; vNMonde = mat3(modelMatrix) * objectNormal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMonde; varying vec3 vNMonde; uniform sampler2D uBruit; uniform vec2 uSale; uniform float uGl; float mouille, dessus;' + LUEURS_GLSL)
      .replace('#include <map_fragment>', `#include <map_fragment>
        dessus = smoothstep(0.6, 0.95, abs(normalize(vNMonde).y));
        vec2 mur = vec2(vMonde.x + vMonde.z, vMonde.y);
        float eau = mix(texture2D(uBruit, mur * vec2(0.42, 0.045)).r, texture2D(uBruit, vMonde.xz * 0.11).r, dessus);
        mouille = smoothstep(0.47, 0.6, eau) * uSale.x;
        vec2 bt = texture2D(uBruit, mix(mur, vMonde.xz, step(0.5, dessus)) * 0.06 + 0.37).rg;
        diffuseColor.rgb *= 1.0 - 0.68 * smoothstep(0.4, 0.68, bt.r) * uSale.y;
        diffuseColor.rgb *= 1.0 - 0.4 * mouille;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, mix(0.32, 0.12, dessus), mouille);`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, mouille * dessus * 0.85));')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * lueurs(vMonde, normal) * uGl;`);
  };
  return mat;
}

// Un matériau PBR, ou `simple` (l'ancien matériau) si les images ne sont pas là. `taille` = mètres couverts par l'image.
export function pbr(nom, simple, { taille, relief = 1, humide, suie, ...options }) {
  const P = PACKS[nom]; if (!P) return simple;
  const t = (x) => { const c = x.clone(); c.repeat.setScalar(1 / taille); return c; }; // la copie partage la même image sur la carte graphique
  const arm = t(P.arm);
  const mat = new THREE.MeshStandardMaterial({ map: t(P.map), normalMap: t(P.normalMap), roughnessMap: arm, aoMap: arm, normalScale: new THREE.Vector2(relief, relief), envMap: options.metalness ? env : null, ...options });
  mat.userData.metres = true; // demande des UV en mètres
  return salir(mat, { humide, suie });
}

// ---------- détail de pierre pour les objets sans UV (rocher à casser, statue) ----------
// Renvoie le code GLSL d'une fonction qui lit l'image par la face la plus directe.
export const DETAIL_GLSL = `
vec2 uvDirect(vec3 p, vec3 n) { vec3 a = abs(n); return a.y >= a.x && a.y >= a.z ? p.xz : a.x >= a.z ? p.zy : p.xy; }
// fait ressortir une hauteur h (en mètres) dans la lumière
vec3 bosseler(vec3 N, vec3 pos, float h) {
  vec3 sx = dFdx(pos), sy = dFdy(pos), r1 = cross(sy, N), r2 = cross(N, sx); float d = dot(sx, r1);
  vec3 g = sign(d) * (clamp(dFdx(h), -0.02, 0.02) * r1 + clamp(dFdy(h), -0.02, 0.02) * r2);
  return normalize(abs(d) * N - g + N * 1e-9);
}`;
// Le métal des objets sans UV en mètres (grilles, pince, chariot) : entièrement de la couleur de la texture rouille.
// La texture est posée selon la position ; si l'image n'est pas là, l'ancien matériau reste tel quel.
export const rouiller = (mat, { taille = 1.2, gain = 1.2, lueur = 0 } = {}) => poser(mat, 'rust_coarse_01', { taille, gain, lueur, metalness: 0.25, roughness: 0.85 });
export const cuir = (mat, { taille = 0.5, gain = 1.3, lueur = 0 } = {}) => poser(mat, 'brown_leather', { taille, gain, lueur, metalness: 0, roughness: 0.75 });
// lueur : un peu de lumière propre, pour que les objets tenus en main restent lisibles dans le noir
function poser(mat, nom, { taille, gain, lueur, metalness, roughness }) {
  const P = PACKS[nom]; if (!P) return mat;
  mat.metalness = metalness; mat.roughness = roughness;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uPhoto: { value: P.map }, uTaille: { value: 1 / taille }, uGain: { value: gain }, uLueur: { value: lueur } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPosR, vNorR;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPosR = position; vNorR = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vPosR, vNorR; uniform sampler2D uPhoto; uniform float uTaille, uGain, uLueur;${DETAIL_GLSL}`)
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = texture2D(uPhoto, uvDirect(vPosR, vNorR) * uTaille).rgb * uGain;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uLueur;');
  };
  mat.customProgramCacheKey = () => 'poser';
  return mat;
}
export const refletsPrets = () => env;
export const packPret = (nom) => PACKS[nom] || null;

// ---------- slime et gelée : sans éclairage (donc rapide), filaments qui défilent ----------
export const SLIME = 0x86e02c; // le vert acide de toute la cathédrale
export const SLIME_T = { value: 0 }, SLIME_G = { value: 1 }; // le temps, et la force des lumières de la nef
// La couleur d'un slime épais vu de dessus : fond sombre, plaques claires qui dérivent, filaments, bulles qui gonflent et crèvent.
export const LIQUIDE_GLSL = `
vec3 liquide(vec2 p, vec3 vif, vec2 flux, float ech, float t) {
  vec2 q = (p - flux * t) * ech;
  vec3 b1 = texture2D(uBruit, q * 0.6 + t * 0.003).rgb;
  vec3 b2 = texture2D(uBruit, q + (b1.rg - 0.5) * 0.35 - t * 0.006).rgb;
  float masse = smoothstep(0.38, 0.6, b2.r * 0.75 + b1.g * 0.25), creme = smoothstep(0.55, 0.72, b2.r * 0.6 + b1.r * 0.4);
  vec3 c = mix(vif * vif * 0.16, vif * vif * 0.62, masse);
  c += vif * creme * 0.3 + (vif * 0.6 + 0.12) * b2.b * b2.b * 0.4;
  // bulles : une par case, chacune à son rythme
  vec2 g = p * 1.5 - flux * t * 1.5, id = floor(g), f = fract(g) - 0.5;
  vec2 h = fract(sin(vec2(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)))) * 43758.5);
  float vie = fract(t * (0.12 + 0.16 * h.x) + h.y), ray = 0.17 * h.x * smoothstep(0.0, 0.8, vie) * step(vie, 0.93), d = length(f - (h - 0.5) * 0.55);
  float peau = smoothstep(ray, ray - 0.03, d) * step(0.03, ray);
  c = mix(c, vif * vif * 0.85 + vif * 0.25 * smoothstep(ray * 0.45, ray, d), peau * 0.75);
  c += peau * smoothstep(0.045, 0.0, length(f - (h - 0.5) * 0.55 - ray * vec2(0.3, -0.35))) * 0.8;
  return c;
}`;
export function slimeMat(couleur, { flux = [0.05, 0.03], echelle = 0.5, gonfle = 0.03, ...options } = {}) {
  const mat = new THREE.MeshBasicMaterial({ color: couleur, toneMapped: false, ...options });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uBruit: { value: bruit() }, uT: SLIME_T, uFlux: { value: new THREE.Vector2(...flux) }, uEch: { value: echelle } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT; varying vec3 vMo, vNo, vVu;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        mat4 mm = modelMatrix * instanceMatrix;
        #else
        mat4 mm = modelMatrix;
        #endif
        vec3 mo = (mm * vec4(position, 1.0)).xyz;
        float g = sin(uT * 1.1 + mo.x * 3.1 + mo.y * 2.3) * 0.5 + sin(uT * 0.8 + mo.z * 2.7 - mo.y * 3.9) * 0.5;
        transformed += normal * g * ${gonfle.toFixed(3)};
        vMo = mo; vNo = normalize(mat3(mm) * normal); vVu = cameraPosition - mo;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uBruit; uniform float uT, uEch; uniform vec2 uFlux; varying vec3 vMo, vNo, vVu;${LIQUIDE_GLSL}`)
      .replace('#include <map_fragment>', `
        vec3 n = normalize(vNo), v = normalize(vVu), vif = diffuseColor.rgb;
        vec3 relief;
        if (abs(n.y) > 0.6) { diffuseColor.rgb = liquide(vMo.xz, vif, uFlux, uEch, uT); relief = texture2D(uBruit, vMo.xz * uEch - uFlux * uT * uEch).rgb; }
        else { // sur un flanc : de longs filets qui coulent
          vec2 q = vec2((vMo.x + vMo.z) * 1.1, vMo.y * 0.16 + uT * 0.07);
          relief = texture2D(uBruit, q).rgb; vec3 fin = texture2D(uBruit, q * 1.9 + relief.rg * 0.1).rgb;
          diffuseColor.rgb = mix(vif * vif * 0.22, vif * vif * 0.7, smoothstep(0.36, 0.62, fin.r)) + vif * fin.b * fin.b * 0.4;
        }
        diffuseColor.rgb += vif * pow(1.0 - abs(dot(n, v)), 3.0) * 0.3;
        // reflet gras : la lumière d'en haut glisse sur les bosses
        vec3 nb = normalize(n + vec3(relief.r - 0.5, 0.0, relief.g - 0.5) * 1.4);
        diffuseColor.rgb += pow(max(0.0, dot(reflect(-v, nb), normalize(vec3(0.3, 0.9, 0.25)))), 40.0) * mix(vif, vec3(1.0), 0.6) * 0.5;`);
  };
  return mat;
}

// une coulure : un filet qui finit en goutte. Le haut est en y = 0.
export function coulureGeo(long, r) {
  const c = new THREE.SplineCurve([[0.001, -long], [r * 0.9, -long + r * 0.5], [r * 1.25, -long + r * 1.7], [r * 0.7, -long * 0.5], [r * 1.1, -0.05], [0.001, 0.05]].map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.LatheGeometry(c.getPoints(14), 8);
}

// ---------- cire : une bougie de hauteur 1 et de rayon 1, étirée ensuite par chaque instance ----------
export function bougieGeo(loin = IS_MOBILE) {
  const pts = [[1.45, 0], [1.12, 0.05], [1, 0.3], [0.97, 0.9], [0.9, 1], [0.6, 0.985], [0, 0.95]].map(([x, y]) => new THREE.Vector2(x, y));
  const corps = new THREE.LatheGeometry(pts, loin ? 6 : 10).toNonIndexed(), pos = [...corps.attributes.position.array], nor = [...corps.attributes.normal.array];
  // bord fondu de travers
  for (let i = 0; i < pos.length; i += 3) if (pos[i + 1] > 0.88) pos[i + 1] += Math.sin(Math.atan2(pos[i + 2], pos[i]) * 2) * 0.035;
  if (!loin) for (const [a, l, r] of [[0.4, 0.5, 0.2], [1.9, 0.75, 0.16], [3.3, 0.35, 0.24], [4.8, 0.6, 0.18]]) { // coulures
    const g = new THREE.LatheGeometry([[0, 0.99 - l - 0.06], [r * 1.3, 0.99 - l], [r * 0.8, 0.99 - l * 0.5], [0, 1.0]].map(([x, y]) => new THREE.Vector2(x, y)), 5).toNonIndexed().translate(Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95);
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
}
// La cire est éclairée de l'intérieur par sa flamme : fort en haut, plus rien en bas. Même vacillement que la flamme (aPh, uTime, uGain).
export const VACILLE_GLSL = '(0.68 + 0.17*sin(uTime*1.3+aPh) + 0.1*sin(uTime*3.1+aPh*1.7) + 0.05*sin(uTime*5.3+aPh*2.9)) * uGain';
export function cireMat(U) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPh; uniform float uTime, uGain; varying float vBas, vK;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvBas = (1.0 - position.y) * length(instanceMatrix[1].xyz); vK = ${VACILLE_GLSL};`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBas, vK;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = (vec3(1.0, 0.4, 0.09) * exp(-vBas * 15.0) * 1.15 + vec3(0.32, 0.08, 0.012) * exp(-vBas * 4.5) * 0.4) * vK * (0.35 + diffuseColor.rgb);');
  };
  return mat;
}

// ---------- reflets : une petite salle de couleurs, invisible, que les métaux renvoient ----------
export function reflets(renderer) {
  if (env) return env;
  const s = new THREE.Scene(); s.background = new THREE.Color(0x020203);
  for (const [c, f, l, h, x, y, z] of [['#6aff3a', 1, 1.5, 5, -5, 1, -2], ['#4aff4a', 0.4, 8, 1, 0, -3, 4], ['#ffb066', 6, 1.6, 1, 4, -0.5, 3], ['#ffb066', 5, 1.2, 0.8, -3, -0.8, 4], ['#ffe2b4', 3, 1, 1, 3, 5, 3], ['#2a2638', 1.5, 10, 10, 0, 7, 0]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(l, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(f), side: THREE.DoubleSide, toneMapped: false }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  }
  const pm = new THREE.PMREMGenerator(renderer); env = pm.fromScene(s, 0.03).texture; pm.dispose();
  return env;
}

// ---------- lumières : seules les plus utiles sont calculées ----------
// Chaque lampe coûte sur chaque pixel. Toutes les lampes de la nef restent « virtuelles » ; à chaque image,
// un petit groupe de vraies lampes prend la place des plus importantes pour la caméra. Le poids tombe à 0
// avant l'échange, donc on ne voit rien sauter.
export function poolLumieres(parent, virtuelles, n) {
  const vraies = Array.from({ length: Math.min(n, virtuelles.length) }, () => { const l = new THREE.PointLight(0, 0, 1, 1.6); parent.add(l); return l; });
  for (const l of virtuelles) l.visible = false;
  const p = new THREE.Vector3(), c = new THREE.Vector3(), dir = new THREE.Vector3();
  const infos = virtuelles.map((l) => ({ l, note: 0, x: 0, y: 0, z: 0 }));
  return (camera) => {
    if (camera) { camera.getWorldPosition(c); camera.getWorldDirection(dir); }
    for (const o of infos) {
      p.setFromMatrixPosition(o.l.matrixWorld); o.x = p.x; o.y = p.y; o.z = p.z;
      const devant = (p.x - c.x) * dir.x + (p.y - c.y) * dir.y + (p.z - c.z) * dir.z;
      // entièrement derrière la caméra : elle n'éclaire rien de visible
      o.note = devant < -o.l.distance ? 1e6 : Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) - o.l.distance - 2.5 * Math.sqrt(o.l.userData.base ?? 10);
    }
    infos.sort((a, b) => a.note - b.note);
    const seuil = infos[vraies.length]?.note ?? 1e6;
    vraies.forEach((v, i) => {
      const o = infos[i]; if (o.note > 1e5) { v.intensity = 0; return; }
      v.position.set(o.x, o.y, o.z); v.color.copy(o.l.color); v.distance = o.l.distance; v.decay = o.l.decay;
      v.intensity = o.l.intensity * Math.min(1, Math.max(0, (seuil - o.note) / 5));
    });
  };
}
