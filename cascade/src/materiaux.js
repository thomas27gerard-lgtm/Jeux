// GLOIRE À LINDOMITUS · banc d'essai des matériaux (page materiaux.html)
// Une petite scène autonome pour juger le rendu « industriel sombre, sale et rouillé » :
//   - sol en dalles + grille rouillée au-dessus d'une rigole de gelée verte
//   - deux piliers et un arc gothique en pierre sombre cerclés de fer rouillé
//   - un groupe de bougies (cire coulée + flamme animée), UNE lumière par groupe, sans ombres
//   - une cuve de gelée radioactive verte (shader animé) + une flaque
//   - un buste masqué en or vieilli sur un autel
//   - une rangée de sphères « nuancier » avec chaque texture Poly Haven
// Rendu : ACESFilmic + UnrealBloom (seuil haut : seuls les émissifs brillent) + FogExp2.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ───────────────────────────── 1. Moteur, caméra, post-process ─────────────────────────────
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; // appliqué par l'OutputPass à la fin
renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const FOG = 0x0b0a10;
const scene = new THREE.Scene();
scene.background = new THREE.Color(FOG);
scene.fog = new THREE.FogExp2(FOG, 0.045);

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 80);
camera.position.set(5.2, 3.1, 7.4);
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 1.4, -0.6);
controls.enableDamping = true;
controls.minDistance = 1.2;
controls.maxDistance = 16;
controls.maxPolarAngle = Math.PI * 0.49; // on reste au-dessus du sol

const composer = new EffectComposer(renderer); // cibles HalfFloat : les émissifs gardent des valeurs > 1
composer.addPass(new RenderPass(scene, camera));
// seuil 0.88 : la pierre éclairée ne « bave » pas, seuls flammes / gelée / vitraux dépassent et brillent
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.5, 0.88);
composer.addPass(bloom);
composer.addPass(new OutputPass()); // tone mapping ACES + conversion sRGB

// Uniforms partagés par tous les shaders animés
const U = { time: { value: 0 }, flick: { value: 1 } };

// Reflets : une petite « pièce » sombre avec des panneaux chauds (bougies) et verts (gelée), convertie
// en carte d'environnement. Sans ça, l'or et le métal paraissent noirs et plats.
{
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(20, 16, 8), new THREE.MeshBasicMaterial({ color: 0x07060a, side: THREE.BackSide })));
  const panel = (c, k, x, y, z, w, h) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
  };
  panel(0xff8a3a, 2.2, -6, 1, 3, 3, 2);  // groupe de bougies
  panel(0x4aff4a, 1.6, 6, 0, 2, 4, 2);   // cuve de gelée
  panel(0x9a90c0, 0.7, 0, 10, 0, 6, 6);  // lumière froide d'en haut
  panel(0x4aff4a, 0.8, 0, 3, -8, 5, 4);  // vitrail aveugle
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(env, 0.04).texture;
  pm.dispose();
}

// ───────────────────────────── 2. Textures PBR (Poly Haven) ─────────────────────────────
// Chaque matériau = 3 images préparées depuis les packs Poly Haven de Thomas :
//   *_diff.jpg   couleur          -> SRGBColorSpace (c'est une image « vue »)
//   *_nor_gl.jpg normal OpenGL     -> linéaire (ce sont des vecteurs, pas des couleurs)
//   *_arm.jpg    R=AO G=rugosité B=métal (format ARM de Poly Haven) -> linéaire
// L'ARM tient AO + rugosité + métal dans UNE texture : Three lit justement aoMap en R,
// roughnessMap en G et metalnessMap en B. Depuis r151, l'aoMap utilise le canal UV choisi
// par texture.channel (0 = uv) : plus besoin de copier uv dans uv1/uv2.
const TEX = './assets/textures/lindo/';
const maxAniso = renderer.capabilities.getMaxAnisotropy();
const loader = new THREE.TextureLoader();
const missing = new Set();
const FALLBACK = { diff: [128, 128, 128], nor_gl: [128, 128, 255], arm: [255, 200, 0] };
const texCache = new Map();

function tex(name, kind, repeat) {
  const key = `${name}_${kind}_${repeat}`;
  if (texCache.has(key)) return texCache.get(key);
  const t = loader.load(`${TEX}${name}_${kind}.jpg`, undefined, undefined, () => {
    // texture absente : on met une couleur neutre pour que la scène reste lisible
    const c = document.createElement('canvas'); c.width = c.height = 4;
    const g = c.getContext('2d'); g.fillStyle = `rgb(${FALLBACK[kind].join(',')})`; g.fillRect(0, 0, 4, 4);
    t.image = c; t.needsUpdate = true;
    missing.add(name); document.getElementById('warn').textContent = `Textures manquantes : ${[...missing].join(', ')}`;
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);         // même répétition sur diff / normal / ARM d'un matériau
  t.anisotropy = maxAniso;              // net quand on regarde le sol en rasant
  t.colorSpace = kind === 'diff' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.channel = 0;
  texCache.set(key, t);
  return t;
}

// Matériau PBR texturé. color assombrit/teinte la texture (pierre mouillée, métal gras).
function pbr(name, { repeat = 1, color = 0xffffff, roughness = 1, metalness = 0, metalMap = false, normal = 1, ao = 1, env = 0.35 } = {}) {
  const arm = tex(name, 'arm', repeat);
  return new THREE.MeshStandardMaterial({
    map: tex(name, 'diff', repeat),
    normalMap: tex(name, 'nor_gl', repeat), normalScale: new THREE.Vector2(normal, normal),
    aoMap: arm, aoMapIntensity: ao,
    roughnessMap: arm, roughness,                       // roughness multiplie la carte (G)
    metalnessMap: metalMap ? arm : null, metalness,     // metalness multiplie la carte (B) si elle existe
    color, envMapIntensity: env,
  });
}

// Matériaux de la scène. Pierre : métal 0. Rouille : métal ~0.78 constant (la carte B de ce pack est vide).
const M = {
  pierre: pbr('pierre', { color: 0x9a948c, roughness: 1, env: 0.25 }),
  pierre2: pbr('pierre2', { color: 0x7a7670, roughness: 1, env: 0.25 }),
  dalle: pbr('dalle', { color: 0x6e6460, roughness: 1, env: 0.3, normal: 1.2 }),
  verte: pbr('verte', { color: 0x7a8a76, roughness: 1, env: 0.25, normal: 1.4 }),
  rouille: pbr('rouille', { color: 0x9a8070, roughness: 1, metalness: 0.78, env: 0.6, normal: 1.3 }),
  metal: pbr('metal', { color: 0x8a8478, roughness: 1.1, metalness: 1, metalMap: true, env: 0.8 }),
  cuir: pbr('cuir', { color: 0x8a7a6a, roughness: 1, env: 0.3 }),
};
// Pierre « mouillée » : plus sombre et plus brillante (la rugosité baisse) -> reflets humides
const STONES = [M.pierre, M.pierre2, M.dalle, M.verte].map((m) => ({ m, dry: m.color.clone(), dryR: m.roughness }));
function setWet(on) {
  for (const s of STONES) { s.m.color.copy(s.dry).multiplyScalar(on ? 0.72 : 1); s.m.roughness = s.dryR * (on ? 0.62 : 1); }
}
setWet(true);

// UV en MÈTRES par projection « boîte » : chaque face prend les coordonnées du plan qu'elle regarde.
// Toute la scène a donc la même densité de texture, quel que soit l'objet (indispensable pour l'anti-cartoon).
function boxUV(geo, tile = 2, off = [0, 0]) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else if (ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv.setXY(i, u / tile + off[0], v / tile + off[1]);
  }
  uv.needsUpdate = true;
  return geo;
}

// petits outils de construction
const rng = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
function add(geo, mat, x = 0, y = 0, z = 0, { cast = true, receive = true, parent = scene } = {}) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
  m.castShadow = cast; m.receiveShadow = receive; parent.add(m); return m;
}
const rbox = (w, h, d, r = 0.03, tile = 2) => boxUV(new RoundedBoxGeometry(w, h, d, 2, r), tile, [rng(), rng()]); // arêtes biseautées

// ───────────────────────────── 3. Shaders animés ─────────────────────────────
const NOISE = /* glsl */`
  float hash(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float noise(vec3 x){
    vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a*noise(p); p = p*2.03 + vec3(1.7,9.2,3.1); a *= 0.5; } return s; }
`;

// GELÉE RADIOACTIVE : ShaderMaterial « émissif » (elle produit sa propre lumière, pas besoin d'éclairage).
//  - vertex : la surface ondule doucement (bruit 3D qui évolue avec le temps)
//  - fragment : bruit fbm « tordu » (domain warping) qui défile lentement = matière visqueuse qui tourne,
//    + petites bulles, + reflet humide et bord plus clair (fresnel), légère transparence.
//  Les valeurs de couleur montent au-dessus de 1 : c'est ce qui déclenche le bloom (seuil 0.88).
function slimeMat({ wobble = 0.035, scale = 1.2, glow = 1, alpha = 0.86 } = {}) {
  return new THREE.ShaderMaterial({
    transparent: true, fog: true, depthWrite: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uWobble: { value: wobble }, uScale: { value: scale }, uGlow: { value: glow }, uAlpha: { value: alpha },
      uDeep: { value: new THREE.Color(0x05300a) }, uMid: { value: new THREE.Color(0x4aff4a) }, uHot: { value: new THREE.Color(0x7dff6a) },
    }]),
    vertexShader: /* glsl */`
      uniform float uTime, uWobble;
      varying vec3 vW;
      #include <fog_pars_vertex>
      ${NOISE}
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.0);
        w.y += uWobble * ((noise(vec3(w.xz*2.2, uTime*0.6)) - 0.5) + 0.35*sin(uTime*1.7 + w.x*3.0 + w.z*2.0));
        vW = w.xyz;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uScale, uGlow, uAlpha;
      uniform vec3 uDeep, uMid, uHot;
      varying vec3 vW;
      #include <fog_pars_fragment>
      ${NOISE}
      void main(){
        vec2 q = vW.xz * uScale;
        float warp = fbm(vec3(q + vec2(uTime*0.04, uTime*0.025), uTime*0.08));
        float n = fbm(vec3(q*1.7 + warp*1.6 - vec2(uTime*0.03, 0.0), uTime*0.12));
        float bub = smoothstep(0.80, 0.88, noise(vec3(q*9.0, uTime*0.5)));
        vec3 N = normalize(cross(dFdx(vW), dFdy(vW)));
        vec3 V = normalize(cameraPosition - vW);
        if (dot(N, V) < 0.0) N = -N;
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        float spec = pow(max(dot(reflect(-V, N), normalize(vec3(0.3, 1.0, 0.2))), 0.0), 60.0);
        vec3 col = mix(uDeep, uMid * 0.55, smoothstep(0.3, 0.75, n));
        col += uHot * (pow(smoothstep(0.55, 0.95, n), 2.0) * 1.8 + bub * 1.2);
        col *= uGlow * (0.85 + 0.15*sin(uTime*0.9 + n*6.0));
        col += vec3(0.6, 1.0, 0.6) * (fres * 0.5 + spec * 0.8);
        gl_FragColor = vec4(col, mix(uAlpha, 1.0, fres));
        #include <fog_fragment>
      }`,
  });
}
const slimes = [];
const mkSlime = (o) => { const m = slimeMat(o); m.uniforms.uTime = U.time; slimes.push(m); return m; };

// ───────────────────────────── 4. Sol, grille et rigole verte ─────────────────────────────
const GZ = 1.9, GW = 0.9, GL = 12; // rigole le long de x, en z = GZ
{
  // sol en deux moitiés de part et d'autre de la rigole
  const back = boxUV(new THREE.BoxGeometry(GL + 8, 0.2, 10), 2.2);
  add(back, M.dalle, 0, -0.1, GZ - GW / 2 - 5, { cast: false });
  const front = boxUV(new THREE.BoxGeometry(GL + 8, 0.2, 6), 2.2);
  add(front, M.dalle, 0, -0.1, GZ + GW / 2 + 3, { cast: false });
  // la rigole : parois et fond en pierre
  add(boxUV(new THREE.BoxGeometry(GL + 8, 0.08, GW), 2), M.pierre2, 0, -0.5, GZ, { cast: false });
  // bordures en tôle antidérapante (le « métal pour limite sol / grille »)
  for (const s of [-1, 1]) add(rbox(GL + 8, 0.05, 0.28, 0.01, 1.2), M.metal, 0, 0.012, GZ + s * (GW / 2 + 0.14));
  // barreaux de grille rouillés (instanciés : une seule géométrie, 1 appel de dessin)
  const bars = new THREE.InstancedMesh(boxUV(new THREE.BoxGeometry(0.05, 0.06, GW + 0.06), 0.6), M.rouille, Math.floor((GL + 8) / 0.14));
  const o = new THREE.Object3D();
  for (let i = 0; i < bars.count; i++) { o.position.set(-(GL + 8) / 2 + 0.07 + i * 0.14, -0.035, GZ); o.updateMatrix(); bars.setMatrixAt(i, o.matrix); }
  bars.castShadow = bars.receiveShadow = true; scene.add(bars);
  // longerons sous les barreaux
  for (const s of [-1, 1]) add(boxUV(new THREE.BoxGeometry(GL + 8, 0.08, 0.05), 0.6), M.rouille, 0, -0.1, GZ + s * 0.22);
  // la gelée qui coule dans la rigole
  add(new THREE.PlaneGeometry(GL + 8, GW, 160, 8).rotateX(-Math.PI / 2), mkSlime({ wobble: 0.025, scale: 0.9, glow: 1.1 }), 0, -0.3, GZ, { cast: false, receive: false });
}

// ───────────────────────────── 5. Piliers, arc gothique, mur aveugle ─────────────────────────────
const PX = 3.0, PZ = -3.0, SPRING = 5.3;
for (const s of [-1, 1]) {
  const x = s * PX;
  add(rbox(1.3, 0.6, 1.3, 0.05), M.pierre, x, 0.3, PZ);                      // socle
  add(boxUV(new THREE.CylinderGeometry(0.42, 0.48, SPRING - 1.0, 8), 1.6, [rng(), 0]), M.pierre, x, 0.6 + (SPRING - 1.0) / 2, PZ); // fût octogonal
  add(rbox(1.15, 0.4, 1.15, 0.05), M.pierre, x, SPRING - 0.2, PZ);           // chapiteau
  for (const y of [1.3, 3.4]) add(boxUV(new THREE.CylinderGeometry(0.5, 0.5, 0.14, 8), 0.8), M.rouille, x, y, PZ); // frettes de fer
  // tuyau vert le long du pilier (les néons de la DA)
  const tube = add(new THREE.CylinderGeometry(0.035, 0.035, SPRING - 1.4, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x4aff4a).multiplyScalar(2.2), toneMapped: false }), x + s * 0.5, 0.8 + (SPRING - 1.4) / 2, PZ + 0.38, { cast: false, receive: false });
  tube.userData.neon = tube.material.color.clone();
}
{
  // arc brisé (deux arcs de cercle qui se croisent), extrudé avec un biseau
  const c = 2.2, Ro = 5.2, Ri = 4.35;
  const ao = Math.atan2(Math.sqrt(Ro * Ro - c * c), -c), ai = Math.atan2(Math.sqrt(Ri * Ri - c * c), -c);
  const sh = new THREE.Shape();
  sh.moveTo(c - Ro, 0);
  sh.absarc(c, 0, Ro, Math.PI, ao, true);
  sh.absarc(-c, 0, Ro, Math.PI - ao, 0, true);
  sh.lineTo(Ri - c, 0);
  sh.absarc(-c, 0, Ri, 0, Math.PI - ai, false);
  sh.absarc(c, 0, Ri, ai, Math.PI, false);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.8, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2, curveSegments: 28 });
  g.translate(0, 0, -0.4);
  add(boxUV(g, 1.8), M.pierre, 0, SPRING, PZ);
  // mur aveugle derrière, avec trois lancettes vertes rétroéclairées (on ne voit jamais l'extérieur)
  add(rbox(14, 12, 0.5, 0.04, 2.4), M.pierre2, 0, 5.8, PZ - 0.75, { cast: false });
  const glass = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x4aff4a).multiplyScalar(1.5), toneMapped: false });
  glass.userData.neon = glass.color.clone();
  for (const [x, h] of [[-0.75, 2.4], [0, 3.1], [0.75, 2.4]]) {
    const w = 0.26, sg = new THREE.Shape();
    sg.moveTo(-w / 2, 0); sg.lineTo(w / 2, 0); sg.lineTo(w / 2, h); sg.quadraticCurveTo(w / 2, h + 0.25, 0, h + 0.4); sg.quadraticCurveTo(-w / 2, h + 0.25, -w / 2, h);
    add(new THREE.ShapeGeometry(sg), glass, x, 2.9, PZ - 0.49, { cast: false, receive: false });
    // meneaux rouillés devant le verre
    for (let k = 1; k < 5; k++) add(new THREE.BoxGeometry(w + 0.06, 0.035, 0.05), M.rouille, x, 2.9 + (k * h) / 5, PZ - 0.46);
  }
  const winL = new THREE.PointLight(0x4aff4a, 3, 6, 2); winL.position.set(0, 4.3, PZ + 0.2); scene.add(winL);
}

// ───────────────────────────── 6. Autel et buste en or vieilli ─────────────────────────────
// Or : métal 0.9, rugosité 0.25–0.38 (carte procédurale), crasse sombre dans les creux.
function goldTextures() {
  const S = 256, col = document.createElement('canvas'), rough = document.createElement('canvas');
  col.width = col.height = rough.width = rough.height = S;
  const gc = col.getContext('2d'), gr = rough.getContext('2d');
  const ic = gc.createImageData(S, S), ir = gr.createImageData(S, S);
  // bruit de valeur 2D, 4 octaves (calculé une fois au démarrage)
  const H = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const vn = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const w = (a, b) => H(((a % 16) + 16) % 16, ((b % 16) + 16) % 16); // périodique 16 -> texture qui se répète sans couture
    return (w(xi, yi) * (1 - u) + w(xi + 1, yi) * u) * (1 - v) + (w(xi, yi + 1) * (1 - u) + w(xi + 1, yi + 1) * u) * v;
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let n = 0, a = 0.5, f = 16 / S;
    for (let o = 0; o < 4; o++) { n += a * vn(x * f * (1 << o), y * f * (1 << o)); a *= 0.5; }
    const grime = Math.min(1, Math.max(0, (n - 0.52) / 0.2));
    const i = (y * S + x) * 4;
    const c = 255 * (1 - 0.6 * grime) * (0.92 + 0.08 * H(x, y));
    ic.data[i] = c; ic.data[i + 1] = c * (1 - 0.08 * grime); ic.data[i + 2] = c * (1 - 0.2 * grime); ic.data[i + 3] = 255;
    const r = 255 * (0.25 + 0.13 * n + 0.3 * grime); // 0.25-0.38 sur l'or propre, ~0.65 dans la crasse
    ir.data[i] = ir.data[i + 1] = ir.data[i + 2] = r; ir.data[i + 3] = 255;
  }
  gc.putImageData(ic, 0, 0); gr.putImageData(ir, 0, 0);
  const tc = new THREE.CanvasTexture(col), tr = new THREE.CanvasTexture(rough);
  for (const t of [tc, tr]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); t.anisotropy = maxAniso; }
  tc.colorSpace = THREE.SRGBColorSpace;
  return { map: tc, roughnessMap: tr };
}
const GOLD = new THREE.MeshPhysicalMaterial({ color: 0xd4a843, metalness: 0.9, roughness: 1, envMapIntensity: 1.4, ...goldTextures() });

// visage : une sphère déformée (arcade, nez, orbites, bouche, pommettes)
function headGeo() {
  const g = new THREE.SphereGeometry(0.2, 96, 72), p = g.attributes.position, v = new THREE.Vector3(), n = new THREE.Vector3();
  const G = (x, y, cx, cy, sx, sy) => Math.exp(-((x - cx) ** 2) / (sx * sx) - ((y - cy) ** 2) / (sy * sy));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); n.copy(v).normalize();
    const x = v.x, y = v.y, f = Math.max(0, n.z);
    let d = 0;
    d += 0.03 * G(x, y, 0, -0.005, 0.016, 0.055) * f;                                  // arête du nez
    d += 0.02 * G(x, y, 0, -0.05, 0.026, 0.02) * f;                                    // bout du nez
    d += 0.016 * G(0, y, 0, 0.058, 1, 0.016) * f;                                      // arcade
    d -= 0.032 * (G(x, y, 0.064, 0.028, 0.03, 0.02) + G(x, y, -0.064, 0.028, 0.03, 0.02)) * f; // orbites
    d -= 0.012 * G(x, y, 0, -0.1, 0.042, 0.006) * f;                                   // bouche fermée
    d += 0.01 * G(x, y, 0, -0.118, 0.04, 0.014) * f;                                   // lèvre
    d += 0.012 * (G(x, y, 0.09, -0.03, 0.03, 0.03) + G(x, y, -0.09, -0.03, 0.03, 0.03)) * f; // pommettes
    v.addScaledVector(n, d); v.x *= 0.82; v.y *= 1.12; v.z *= 0.92;
    if (v.y < -0.12) v.z += (v.y + 0.12) * 0.25;                                       // menton fuyant
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
const ALTAR = { x: 0, z: -2.1 };
{
  add(rbox(3.2, 0.2, 2.0, 0.03), M.pierre2, ALTAR.x, 0.1, ALTAR.z);   // marche
  add(rbox(2.2, 0.85, 1.0, 0.04), M.pierre, ALTAR.x, 0.62, ALTAR.z);  // bloc d'autel
  add(rbox(2.35, 0.06, 1.12, 0.015, 1), M.rouille, ALTAR.x, 1.07, ALTAR.z); // plateau de fer

  const bust = new THREE.Group(); bust.position.set(ALTAR.x, 1.1, ALTAR.z); scene.add(bust);
  add(new THREE.LatheGeometry([[0, 0], [0.3, 0], [0.31, 0.04], [0.26, 0.1], [0.22, 0.2], [0.2, 0.26], [0.09, 0.3], [0.075, 0.42], [0, 0.42]].map(([x, y]) => new THREE.Vector2(x, y)), 40), GOLD, 0, 0, 0, { parent: bust });
  const head = add(headGeo(), GOLD, 0, 0.6, 0.01, { parent: bust });
  head.rotation.x = -0.08;
  // capuche de pierre derrière le masque (moine-prophète)
  const hood = add(new THREE.SphereGeometry(0.25, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.62), M.cuir, 0, 0.62, -0.05, { parent: bust });
  hood.rotation.x = -0.5; hood.scale.set(1, 1.1, 1);
  // auréole de fer doré à rayons, derrière la tête
  const halo = new THREE.Group(); halo.position.set(0, 0.64, -0.2); bust.add(halo);
  add(new THREE.TorusGeometry(0.34, 0.018, 8, 64), GOLD, 0, 0, 0, { parent: halo });
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2, r = add(new THREE.ConeGeometry(0.018, k % 2 ? 0.1 : 0.17, 6), GOLD, Math.cos(a) * 0.42, Math.sin(a) * 0.42, 0, { parent: halo });
    r.rotation.z = a - Math.PI / 2;
  }
  // deux petits yeux bleus au fond des orbites
  const eyeM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3a8cff).multiplyScalar(3), toneMapped: false });
  for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.011, 10, 8), eyeM, s * 0.052, 0.632, 0.165, { parent: bust, cast: false });
}

// ───────────────────────────── 7. Bougies : cire coulée + flamme, UNE lumière par groupe ─────────────────────────────
// Cire : cylindre déformé (coulures verticales, cuvette fondue en haut, rebord irrégulier).
function candleGeo(seed) {
  let s = seed; const r = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  const R = 1, H = 1, g = new THREE.CylinderGeometry(R, R * 1.04, H, 18, 10);
  g.translate(0, H / 2, 0);
  const drips = Array.from({ length: 5 }, () => ({ a: r() * Math.PI * 2, w: 0.18 + r() * 0.25, len: 0.15 + r() * 0.6, amp: 0.1 + r() * 0.14 }));
  const p = g.attributes.position, top = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const rr = Math.hypot(x, z), a = Math.atan2(z, x), yn = y / H;
    if (rr > 0.01) {
      let k = 1;
      for (const d of drips) {
        const da = Math.atan2(Math.sin(a - d.a), Math.cos(a - d.a));
        const along = THREE.MathUtils.smoothstep(yn, 1 - d.len, 1 - d.len + 0.12);         // la coulure descend jusqu'à 1-len
        k += d.amp * Math.exp(-(da * da) / (d.w * d.w * 0.25)) * along;
      }
      k += 0.025 * Math.sin(a * 7 + seed) * yn;                                            // petites rides
      if (yn > 0.99) k *= 1 + 0.06 * Math.sin(a * 5 + seed);                                // rebord inégal
      x *= k; z *= k;
      if (yn > 0.99 && rr < R * 0.99) y -= 0.12 * (1 - rr / R);                            // cuvette fondue
    } else if (yn > 0.99) y -= 0.12;                                                       // centre de la cuvette
    if (yn > 0.99) y += 0.03 * Math.sin(a * 3 + seed);
    p.setXYZ(i, x, y, z); top[i] = Math.max(0, yn);
  }
  g.setAttribute('aTop', new THREE.BufferAttribute(top, 1));
  g.computeVertexNormals();
  return g;
}
// Cire : MeshStandard + un peu de lueur orange près de la flamme (faux « subsurface ») qui vacille avec elle.
const WAX = new THREE.MeshStandardMaterial({ color: 0xd8ccae, roughness: 0.62, metalness: 0, envMapIntensity: 0.3 });
WAX.onBeforeCompile = (sh) => {
  sh.uniforms.uTime = U.time; sh.uniforms.uFlick = U.flick;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aTop; attribute float aPh; varying float vTop; varying float vPh;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTop = aTop; vPh = aPh;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uFlick; varying float vTop; varying float vPh;')
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float fk = 1.0 + 0.25 * uFlick * (0.5*sin(uTime*7.0 + vPh) + 0.3*sin(uTime*13.0 + vPh*2.3) + 0.2*sin(uTime*23.0 + vPh*4.1));
      totalEmissiveRadiance += vec3(1.0, 0.42, 0.1) * pow(vTop, 8.0) * 1.6 * fk;`);
};

// Flamme : goutte de révolution, ShaderMaterial additif. Cœur blanc-jaune (valeurs HDR > 1 -> bloom),
// bord orange, base bleutée ; elle s'étire et ondule (3 sinus de fréquences différentes = vacillement).
const FLAME = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime: U.time, uFlick: U.flick },
  vertexShader: /* glsl */`
    uniform float uTime, uFlick;
    attribute float aPh;
    varying float vY; varying vec3 vN; varying vec3 vV;
    void main(){
      vec3 p = position; float h = clamp(p.y / 0.1, 0.0, 1.0);
      float f = 0.5*sin(uTime*7.0 + aPh) + 0.3*sin(uTime*13.0 + aPh*2.3) + 0.2*sin(uTime*23.0 + aPh*4.1);
      p.y *= 1.0 + 0.22 * f * uFlick;
      p.x += 0.012 * h * h * sin(uTime*5.0 + aPh*1.3) * uFlick;
      p.z += 0.009 * h * h * cos(uTime*4.3 + aPh) * uFlick;
      vY = h;
      mat4 m = modelMatrix * instanceMatrix;
      vec4 w = m * vec4(p, 1.0);
      vN = normalize(mat3(m) * normal);
      vV = normalize(cameraPosition - w.xyz);
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */`
    varying float vY; varying vec3 vN; varying vec3 vV;
    void main(){
      float facing = abs(dot(normalize(vN), normalize(vV)));
      vec3 core = vec3(1.0, 0.9, 0.65) * 7.0, mid = vec3(1.0, 0.5, 0.1) * 3.0, tip = vec3(0.9, 0.22, 0.03) * 1.6, base = vec3(0.2, 0.3, 1.0) * 1.2;
      vec3 c = mix(mid, core, pow(facing, 2.5));
      c = mix(c, tip, smoothstep(0.55, 1.0, vY));
      c = mix(base, c, smoothstep(0.0, 0.2, vY));
      float a = pow(facing, 1.5) * (1.0 - 0.6 * smoothstep(0.75, 1.0, vY));
      gl_FragColor = vec4(c * a, 1.0);
    }`,
});
const flameGeo = new THREE.LatheGeometry(Array.from({ length: 14 }, (_, i) => { const t = i / 13; return new THREE.Vector2(0.024 * Math.pow(Math.sin(Math.PI * t), 0.9) * (1 - 0.6 * t), t * 0.1); }), 16);

const groupLights = [];
function candleGroup(cx, cy, cz, list) {
  const variants = [1, 2, 3].map((k) => candleGeo(k * 7919));
  const per = variants.map(() => []);
  list.forEach((c, i) => per[i % 3].push(c));
  const o = new THREE.Object3D(), allPh = [], flames = [];
  per.forEach((arr, vi) => {
    if (!arr.length) return;
    const geo = variants[vi].clone();
    const ph = new Float32Array(arr.length);
    const im = new THREE.InstancedMesh(geo, WAX, arr.length);
    arr.forEach((c, i) => {
      ph[i] = rng() * 40;
      o.position.set(cx + c.x, cy, cz + c.z); o.rotation.set(0, rng() * 6.28, 0); o.scale.set(c.r, c.h, c.r); o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
      im.setColorAt(i, new THREE.Color().setHSL(0.11, 0.25 + rng() * 0.2, 0.62 + rng() * 0.18)); // cires plus ou moins jaunies
      flames.push({ x: cx + c.x, y: cy + c.h * 0.9, z: cz + c.z, ph: ph[i] });
    });
    geo.setAttribute('aPh', new THREE.InstancedBufferAttribute(ph, 1));
    im.castShadow = true; im.receiveShadow = true; scene.add(im);
  });
  // mèches + flammes (instanciées)
  const wick = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.003, 0.003, 0.025, 4), new THREE.MeshBasicMaterial({ color: 0x0a0806 }), flames.length);
  const fl = new THREE.InstancedMesh(flameGeo, FLAME, flames.length);
  const fph = new Float32Array(flames.length);
  flames.forEach((f, i) => {
    o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1);
    o.position.set(f.x, f.y + 0.012, f.z); o.updateMatrix(); wick.setMatrixAt(i, o.matrix);
    o.position.set(f.x, f.y + 0.018, f.z); o.updateMatrix(); fl.setMatrixAt(i, o.matrix);
    fph[i] = f.ph;
  });
  flameGeo.setAttribute('aPh', new THREE.InstancedBufferAttribute(fph, 1));
  const flGeo = flameGeo.clone(); fl.geometry = flGeo; flameGeo.deleteAttribute('aPh');
  fl.frustumCulled = false; scene.add(wick, fl);
  // UNE seule lumière pour tout le groupe, sans ombres (les ombres de 20 lumières coûteraient trop)
  const L = new THREE.PointLight(0xff9440, 0, 9, 2);
  L.position.set(cx, cy + 0.55, cz); scene.add(L);
  groupLights.push({ L, base: 2.2 + list.length * 0.35, ph: rng() * 40 });
}
// groupe au sol à gauche de l'autel + quelques bougies sur l'autel
candleGroup(-1.95, 0.2, -1.2, Array.from({ length: 18 }, (_, i) => {
  const a = i * 2.39996, d = 0.12 + 0.11 * Math.sqrt(i);
  return { x: Math.cos(a) * d, z: Math.sin(a) * d * 0.8, r: 0.028 + rng() * 0.03, h: 0.1 + rng() * 0.32 + (i < 4 ? 0.2 : 0) };
}));
candleGroup(ALTAR.x, 1.1, ALTAR.z + 0.15, [
  { x: -0.85, z: 0.05, r: 0.04, h: 0.36 }, { x: -0.7, z: 0.25, r: 0.03, h: 0.2 }, { x: -0.6, z: -0.05, r: 0.035, h: 0.28 },
  { x: 0.85, z: 0.05, r: 0.04, h: 0.34 }, { x: 0.68, z: 0.25, r: 0.03, h: 0.16 }, { x: 0.58, z: -0.08, r: 0.034, h: 0.26 },
]);

// ───────────────────────────── 8. Cuve de gelée verte + flaque ─────────────────────────────
const VAT = { x: 3.4, z: -0.2, r: 0.85, h: 1.05 };
{
  const outer = add(boxUV(new THREE.CylinderGeometry(VAT.r, VAT.r * 1.02, VAT.h, 32, 1, true), 1.2), M.rouille, VAT.x, VAT.h / 2, VAT.z);
  outer.material = M.rouille;
  const innerM = M.rouille.clone(); innerM.side = THREE.BackSide; innerM.color = new THREE.Color(0x4a3a30);
  add(boxUV(new THREE.CylinderGeometry(VAT.r - 0.05, VAT.r - 0.05, VAT.h, 32, 1, true), 1.2), innerM, VAT.x, VAT.h / 2, VAT.z, { cast: false });
  add(new THREE.TorusGeometry(VAT.r - 0.02, 0.045, 8, 48).rotateX(Math.PI / 2), M.metal, VAT.x, VAT.h, VAT.z);  // rebord
  for (const y of [0.2, 0.7]) add(new THREE.TorusGeometry(VAT.r + 0.02, 0.03, 6, 48).rotateX(Math.PI / 2), M.rouille, VAT.x, y, VAT.z); // cerclages
  // surface de gelée (RingGeometry : des anneaux intérieurs pour que l'ondulation se voie)
  add(new THREE.RingGeometry(0, VAT.r - 0.05, 64, 18).rotateX(-Math.PI / 2), mkSlime({ wobble: 0.04, scale: 1.4, glow: 1.15 }), VAT.x, VAT.h - 0.12, VAT.z, { cast: false, receive: false });
  // coulures sur le flanc côté caméra
  const dripM = mkSlime({ wobble: 0, scale: 3, glow: 0.9, alpha: 0.9 });
  for (const [a, len] of [[0.35, 0.55], [0.75, 0.85], [1.25, 0.4]]) {
    const d = add(new THREE.CapsuleGeometry(0.035, len, 4, 8), dripM, VAT.x + Math.sin(a) * (VAT.r + 0.02), VAT.h - len / 2 - 0.02, VAT.z + Math.cos(a) * (VAT.r + 0.02), { cast: false, receive: false });
    d.scale.set(1, 1, 0.45); d.rotation.y = a;
  }
  // flaque au pied de la cuve, qui file vers la rigole (bord irrégulier par bruit)
  const pg = new THREE.RingGeometry(0, 1, 72, 10), pp = pg.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    const x = pp.getX(i), y = pp.getY(i), a = Math.atan2(y, x);
    const k = 1 + 0.22 * Math.sin(a * 3 + 1) + 0.12 * Math.sin(a * 7 + 2) + 0.06 * Math.sin(a * 13);
    pp.setXY(i, x * k * 0.9, y * k * 0.55);
  }
  pg.rotateX(-Math.PI / 2);
  const puddle = add(pg, mkSlime({ wobble: 0.006, scale: 1.1, glow: 0.8, alpha: 0.82 }), VAT.x - 0.6, 0.012, VAT.z + 1.15, { cast: false, receive: false });
  puddle.rotation.y = 0.5;
  const VL = new THREE.PointLight(0x4aff4a, 0, 7, 2); VL.position.set(VAT.x, VAT.h + 0.45, VAT.z); scene.add(VL);
  groupLights.push({ L: VL, base: 9, ph: 3, slow: true });
  for (const x of [-3.5, 0.5, 4.5]) { const g = new THREE.PointLight(0x4aff4a, 0, 3.2, 2); g.position.set(x, -0.15, GZ); scene.add(g); groupLights.push({ L: g, base: 2.2, ph: x, slow: true }); }
}

// ───────────────────────────── 9. Nuancier : une sphère par texture ─────────────────────────────
{
  const labels = { pierre: 'pierre sombre', pierre2: 'pierre sombre 2', dalle: 'dalles', verte: 'roche verte', rouille: 'métal rouillé', metal: 'tôle antidérapante', cuir: 'cuir (moine)' };
  Object.keys(labels).forEach((k, i) => {
    const z = -2.2 + i * 0.95, x = -5.4;
    add(rbox(0.5, 0.8, 0.5, 0.03, 1.2), M.pierre2, x, 0.4, z);
    const mat = M[k].clone();
    for (const key of ['map', 'normalMap', 'aoMap', 'roughnessMap', 'metalnessMap']) if (mat[key]) { mat[key] = mat[key].clone(); mat[key].repeat.set(2, 1); }
    add(new THREE.SphereGeometry(0.28, 48, 32), mat, x, 1.08, z);
    // étiquette
    const c = document.createElement('canvas'); c.width = 256; c.height = 48;
    const g = c.getContext('2d'); g.fillStyle = '#d4c8a8'; g.font = '26px system-ui'; g.textAlign = 'center'; g.fillText(labels[k], 128, 32);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
    sp.scale.set(0.7, 0.13, 1); sp.position.set(x, 1.5, z); scene.add(sp);
  });
}

// ───────────────────────────── 10. Lumières générales ─────────────────────────────
scene.add(new THREE.HemisphereLight(0x3a3550, 0x0b0806, 0.35)); // à peine de quoi deviner les formes
const key = new THREE.SpotLight(0xb8b0ff, 90, 22, 0.42, 0.75, 2); // lumière froide d'en haut, la seule avec ombres
key.position.set(1.2, 9, 2.5); key.target.position.set(ALTAR.x, 1.2, ALTAR.z);
key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
scene.add(key, key.target);
const neons = []; scene.traverse((o) => { if (o.material?.userData?.neon && !neons.includes(o.material)) neons.push(o.material); });

// ───────────────────────────── 11. Interface + boucle ─────────────────────────────
const $ = (id) => document.getElementById(id);
$('bloom').onchange = (e) => { bloom.enabled = e.target.checked; };
$('expo').oninput = (e) => { renderer.toneMappingExposure = +e.target.value; };
$('fog').oninput = (e) => { scene.fog.density = +e.target.value; };
$('flick').oninput = (e) => { U.flick.value = +e.target.value; };
$('wet').onchange = (e) => setWet(e.target.checked);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
});

// vacillement lent des lumières : somme de sinus aux fréquences non multiples (jamais de clignotement sec)
const wob = (t, ph) => 0.5 * Math.sin(t * 1.3 + ph) + 0.3 * Math.sin(t * 3.1 + ph * 1.7) + 0.2 * Math.sin(t * 5.3 + ph * 2.9);
const clock = new THREE.Clock();
function frame(t) {
  U.time.value = t;
  const F = U.flick.value;
  for (const g of groupLights) {
    // bougies : vacillement rapide ; gelée/vert : respiration lente
    const w = g.slow ? wob(t * 0.6, g.ph) : 0.6 * wob(t * 2.2, g.ph) + 0.4 * Math.sin(t * 9 + g.ph) * Math.sin(t * 5.7 + g.ph * 2);
    g.L.intensity = g.base * Math.max(0.15, 1 + (g.slow ? 0.3 : 0.35) * F * w);
  }
  for (const m of neons) m.color.copy(m.userData.neon).multiplyScalar(Math.max(0.2, 1 + 0.25 * F * wob(t * 0.5, 4)));
  controls.update();
  composer.render();
}
renderer.setAnimationLoop(() => frame(clock.getElapsedTime()));
window.__mat = { scene, camera, controls, renderer, frame, U, setWet, bloom };
