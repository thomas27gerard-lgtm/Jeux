// Le sol de la cathédrale : grandes dalles sombres et usées, fissures et flaques de slime, rigoles, tuyaux qui se déversent.
// Les flaques et les fissures sont dessinées dans le shader du sol (une carte vue de dessus), donc sans objet en plus.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DETAIL_GLSL, LIQUIDE_GLSL, SLIME, SLIME_G, SLIME_T, bruit, pbr } from './matieres.js';

const alea = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

// la carte des flaques : blanc = épais, noir = sec ; taches = [x, z, rayon, force]
function carteTex(hx, hz, taches, rects) {
  const c = document.createElement('canvas'), W = (c.width = 1024), H = (c.height = 512), g = c.getContext('2d'), k = W / (2 * hx);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighter';
  // une bande humide le long des rigoles
  g.filter = 'blur(9px)'; g.fillStyle = 'rgb(105,105,105)';
  for (const [x0, z0, x1, z1] of rects) g.fillRect((x0 - 0.5 + hx) * k, (z0 - 0.5 + hz) * k, (x1 - x0 + 1) * k, (z1 - z0 + 1) * k);
  g.filter = 'none';
  for (const [x, z, r, f = 1] of taches) {
    const X = (x + hx) * k, Z = (z + hz) * k, R = r * k * 1.5, d = g.createRadialGradient(X, Z, 0, X, Z, R);
    d.addColorStop(0, `rgba(255,255,255,${0.85 * f})`); d.addColorStop(0.45, `rgba(255,255,255,${0.55 * f})`); d.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = d; g.fillRect(X - R, Z - R, R * 2, R * 2);
  }
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t;
}

// les joints des dalles (posés exactement sur ceux de la photo) et quelques cassures. Même UV que la photo, donc l'image boucle.
// rouge = le creux, avec un bord doux
function jointsTex(flipY) {
  const c = document.createElement('canvas'), W = (c.width = c.height = 1024), g = c.getContext('2d'), r = alea(77);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, W); g.lineJoin = g.lineCap = 'round';
  const passe = (dessin) => { for (const [l, k] of [[15, 40], [9, 95], [1, 255]]) { g.strokeStyle = `rgb(${k},${k},${k})`; for (const dx of [-W, 0, W]) for (const dy of [-W, 0, W]) dessin(l, dx, dy); } };
  const lignes = [];
  const ligne = (x0, y0, x1, y1, l, jeu) => { const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 34)), pts = []; for (let i = 0; i <= n; i++) { const m = i && i < n ? jeu : 0; pts.push([x0 + (x1 - x0) * i / n + (r() - 0.5) * m, y0 + (y1 - y0) * i / n + (r() - 0.5) * m]); } lignes.push([pts, l]); };
  const X = [30, 370, 710, 1054], Y = [[30, 286, 540, 816], [30, 260, 540, 800], [30, 286, 566, 830]];
  for (let k = 0; k < 3; k++) { ligne(X[k], 0, X[k], W, 6, 5); for (const y of Y[k]) ligne(X[k], y, X[k + 1], y, 5 + r() * 2, 5); }
  // les cassures : quelques segments droits qui traversent un coin ou une dalle, d'un joint à l'autre
  for (const [k, j, ax, ay, bx, by] of [[0, 1, 0.55, 0, 1, 0.6], [1, 2, 0, 0.35, 0.7, 1], [2, 0, 0.2, 0, 0.45, 1], [0, 3, 0, 0.5, 0.35, 1]]) {
    const y0 = Y[k][j], y1 = Y[k][j + 1] ?? W + 30, P = (u, v) => [X[k] + (X[k + 1] - X[k]) * u, y0 + (y1 - y0) * v];
    const [p0, p1] = [P(ax, ay), P(bx, by)]; ligne(...p0, ...p1, 3.5, 26);
    const m = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2]; ligne(...m, ...P(ax > 0.5 ? 1 : 0.9, r() * 0.4), 2, 18);
  }
  passe((l, dx, dy) => { for (const [pts, e] of lignes) { g.lineWidth = l > 1 ? e + l : e; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x + dx, y + dy) : g.moveTo(x + dx, y + dy))); g.stroke(); } });
  const t = new THREE.CanvasTexture(c); t.flipY = flipY; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

// le matériau du sol. Sans les textures photo, on garde l'ancien sol.
export function solMat(simple, { hx, hz, taches, rects }) {
  const mat = pbr('red_sandstone_tiles', simple, { taille: 7, relief: 1.6, color: new THREE.Color(3.1, 3.3, 3.2), roughness: 0.78, humide: 0.75, suie: 0.75 });
  if (!mat.userData.metres) return mat;
  const base = mat.onBeforeCompile, U = { uCarte: { value: carteTex(hx, hz, taches, rects) }, uFiss: { value: jointsTex(mat.map.flipY) }, uT: SLIME_T, uGs: SLIME_G, uVif: { value: new THREE.Color(SLIME) }, uDemi: { value: new THREE.Vector2(hx, hz) } };
  mat.onBeforeCompile = (sh) => {
    base(sh); Object.assign(sh.uniforms, U); // uBruit et vMonde viennent de pbr()
    sh.fragmentShader = sh.fragmentShader
      .replace('float mouille, dessus;', `float mouille, dessus;\nuniform sampler2D uCarte, uFiss; uniform float uT, uGs; uniform vec3 uVif; uniform vec2 uDemi; float flaque, hautS; vec3 lueurS;${DETAIL_GLSL}${LIQUIDE_GLSL}`)
      .replace('#include <roughnessmap_fragment>', `{
        vec2 p = vMonde.xz;
        // grisaille froide : la photo est un peu rose, l'image de Thomas est gris vert
        float gris = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); diffuseColor.rgb = mix(diffuseColor.rgb, gris * vec3(0.92, 1.04, 0.95), 0.75) * 1.7;
        float carte = texture2D(uCarte, (p + uDemi) / (2.0 * uDemi)).r;
        vec3 nz = texture2D(uBruit, p * 0.21).rgb;
        float ep = carte * (0.45 + 1.1 * nz.r) + (nz.g - 0.5) * 0.22 * step(0.02, carte);
        flaque = smoothstep(0.5, 0.525, ep);
        float fi = texture2D(uFiss, vMapUv).r;
        float fente = smoothstep(0.45, 0.85, fi), vive = fente * smoothstep(0.1, 0.32, carte + (nz.r - 0.5) * 0.3);
        // la pierre mouillée et tachée de vert autour des flaques
        float tache = smoothstep(0.12, 0.5, ep) * (1.0 - flaque);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.32, 0.55, 0.26), tache * 0.8);
        diffuseColor.rgb *= 1.0 - 0.9 * max(fente, smoothstep(0.05, 0.5, fi) * 0.5);
        vec3 liq = vec3(0.0); if (flaque > 0.0) liq = liquide(p, uVif, vec2(0.02, 0.013), 0.55, uT);
        // un bourrelet épais et clair sur le bord de la flaque
        float bourrelet = flaque * (1.0 - smoothstep(0.525, 0.6, ep));
        lueurS = liq * flaque * (0.6 + 0.5 * bourrelet) + uVif * vive * (1.0 - flaque) * 0.5 + uVif * tache * 0.012;
        diffuseColor.rgb = mix(diffuseColor.rgb, uVif * 0.06, max(flaque, vive));
        hautS = min(1.0, max(0.0, ep - 0.5) * 7.0) * 0.03 - fi * 0.012 * (1.0 - flaque) * (1.0 - smoothstep(0.004, 0.016, length(fwidth(p)))); // de loin, le creux ne se voit que par la couleur
      }
      #include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.12, flaque);`)
      .replace('normal = normalize(mix(normal, nonPerturbedNormal, mouille * dessus * 0.85));', `normal = normalize(mix(normal, nonPerturbedNormal, max(flaque, mouille * dessus * 0.85)));
        normal = bosseler(normal, -vViewPosition, hautS);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lueurS * uGs;');
  };
  mat.customProgramCacheKey = () => 'sol';
  return mat;
}

// les bordures de pierre d'un réseau de rigoles : on saute les endroits où deux rigoles se rejoignent
export function bordures(rects, poser) {
  const dans = (x, z, sauf) => rects.some((q, i) => i !== sauf && x > q[0] && x < q[2] && z > q[1] && z < q[3]);
  rects.forEach(([x0, z0, x1, z1], i) => {
    for (const [ax, az, bx, bz, nx, nz] of [[x0, z0, x1, z0, 0, -1], [x0, z1, x1, z1, 0, 1], [x0, z0, x0, z1, -1, 0], [x1, z0, x1, z1, 1, 0]]) {
      const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 0.45));
      let debut = null;
      for (let k = 0; k <= n; k++) {
        const t = (k + 0.5) / n, libre = k < n && !dans(ax + (bx - ax) * t + nx * 0.1, az + (bz - az) * t + nz * 0.1, i);
        if (libre && debut === null) debut = k;
        if (!libre && debut !== null) { const a = debut / n, b = k / n, m = (a + b) / 2; poser(ax + (bx - ax) * m + nx * 0.11, az + (bz - az) * m + nz * 0.11, nx ? 0.22 : L * (b - a) + 0.2, nx ? L * (b - a) + 0.2 : 0.22); debut = null; }
      }
    }
  });
}

// la nappe épaisse qui tombe d'un tuyau : de (0, h, 0) jusqu'au sol, en avançant vers +z
export function nappeGeo(h, larg, avance) {
  const nu = 18, nv = 26, pos = [], idx = [], r = alea(Math.floor(h * 977));
  const ph = r() * 6;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const v = j / nv, a = i / nu * Math.PI * 2, t = Math.min(1, v * 1.02);
    const l = larg * (1 - 0.35 * Math.sin(Math.min(1, t * 1.3) * Math.PI * 0.5) + 0.75 * Math.max(0, t - 0.86) * 7) * (1 + 0.09 * Math.sin(a * 3 + ph + v * 5));
    pos.push(Math.cos(a) * l, h * (1 - t * t * 0.985), avance * Math.sin(t * Math.PI / 2) + Math.sin(a) * l * (0.5 + 0.12 * Math.sin(v * 9 + ph)));
    if (i < nu && j < nv) { const p = j * (nu + 1) + i, q = p + nu + 1; idx.push(p, p + 1, q, q, p + 1, q + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
export const nappes = (rects, y) => mergeGeometries(rects.map(([x0, z0, x1, z1]) => new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2)));

// ---------- brouillard au ras du sol ----------
// Le brouillard de three.js ne dépend que de la distance. Ici, quand fog.near est négatif (seulement dans la cathédrale),
// on ajoute une nappe verte, dense en bas, calculée d'un coup le long du regard : aucun objet transparent en plus.
export function brouillardAuSol() {
  const C = THREE.ShaderChunk; if (C.fog_vertex.includes('vFogY')) return;
  C.fog_pars_vertex = C.fog_pars_vertex.replace('varying float vFogDepth;', 'varying float vFogDepth; varying vec3 vFogY;');
  C.fog_vertex = C.fog_vertex.replace('vFogDepth = - mvPosition.z;', 'vFogDepth = - mvPosition.z;\n\tvFogY = transpose( mat3( viewMatrix ) ) * mvPosition.xyz + cameraPosition;');
  C.fog_pars_fragment = C.fog_pars_fragment.replace('varying float vFogDepth;', 'varying float vFogDepth; varying vec3 vFogY;');
  C.fog_fragment = C.fog_fragment.replace('smoothstep( fogNear, fogFar, vFogDepth )', 'smoothstep( abs( fogNear ), fogFar, vFogDepth )')
    .replace('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );', `gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
	#ifndef FOG_EXP2
	if ( fogNear < 0.0 ) {
		float yo = max( cameraPosition.y, -0.5 ), yp = max( vFogY.y, -0.5 ), dy = yp - yo, B = 0.75;
		float moy = abs( dy ) < 0.02 ? exp( -B * yo ) : ( exp( -B * yo ) - exp( -B * yp ) ) / ( B * dy );
		float volutes = 0.75 + 0.25 * sin( vFogY.x * 0.45 + sin( vFogY.z * 0.6 ) * 1.4 ) * sin( vFogY.z * 0.38 + vFogY.x * 0.17 );
		float nappe = 1.0 - exp( -0.06 * moy * volutes * distance( cameraPosition, vFogY ) );
		gl_FragColor.rgb = mix( gl_FragColor.rgb, vec3( 0.1, 0.3, 0.13 ), min( nappe, 0.45 ) );
	}
	#endif`);
}
