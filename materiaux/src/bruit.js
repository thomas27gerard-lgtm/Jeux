// Le bruit : des nombres aléatoires « doux », utilisés partout (slime, suie, flaques, flammes).

// Version GLSL, à coller en tête des shaders.
export const BRUIT_GLSL = /* glsl */ `
float hasard(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float bruit(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hasard(i), hasard(i + vec3(1,0,0)), f.x), mix(hasard(i + vec3(0,1,0)), hasard(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hasard(i + vec3(0,0,1)), hasard(i + vec3(1,0,1)), f.x), mix(hasard(i + vec3(0,1,1)), hasard(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// trois couches de bruit, de la plus grosse à la plus fine (résultat entre 0 et 1)
float bruit3(vec3 p) {
  return bruit(p) * 0.55 + bruit(p * 2.13 + 7.1) * 0.29 + bruit(p * 4.31 + 3.7) * 0.16;
}`;

// Hasard reproductible : la scène est identique à chaque chargement.
export function creerHasard(graine) {
  let s = graine >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const h1 = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
// Bruit doux à une dimension, entre -1 et 1.
export function bruit1(x) {
  const i = Math.floor(x), f = x - i, k = f * f * (3 - 2 * f);
  return (h1(i) * (1 - k) + h1(i + 1) * k) * 2 - 1;
}
