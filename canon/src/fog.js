import * as THREE from 'three';

// Brouillard « en hauteur » : très épais au ras de la forêt, plus léger en altitude.
// Depuis le haut de la colline on voit une mer de brume d'où dépassent les cimes,
// tandis qu'en quad au sol on n'y voit qu'à quelques dizaines de mètres.
// On remplace les morceaux de shader de Three.js une seule fois, avant toute compilation.

export const FOG = {
  color: new THREE.Color('#33476b'),
  density: 0.026, // densité au niveau du sol
  falloff: 14.0, // hauteur (m) sur laquelle la brume s'éclaircit
  base: 2.0, // altitude de référence du sol
};

export function installHeightFog() {
  THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vFogWorld;
#endif`;

  THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vec4 fogW = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    fogW = instanceMatrix * fogW;
  #endif
  vFogWorld = ( modelMatrix * fogW ).xyz;
#endif`;

  const f = (n) => n.toFixed(5);
  THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying vec3 vFogWorld;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`;

  THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  {
    float H = ${f(FOG.falloff)};
    float y0 = max( cameraPosition.y - ${f(FOG.base)}, 0.0 );
    float y1 = max( vFogWorld.y - ${f(FOG.base)}, 0.0 );
    float dist = length( vFogWorld - cameraPosition );
    float dy = y1 - y0;
    // intégrale exacte de exp(-y/H) le long du rayon
    float hTerm = abs( dy ) > 0.01 ? H * ( exp( -y0 / H ) - exp( -y1 / H ) ) / dy : exp( -y0 / H );
    #ifdef FOG_EXP2
      float dens = fogDensity;
    #else
      float dens = 0.02;
    #endif
    float optical = dist * dens * hTerm + dist * dens * 0.045; // + voile léger partout
    float fogFactor = 1.0 - exp( -optical );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
  }
#endif`;
}
