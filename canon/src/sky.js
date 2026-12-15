import * as THREE from 'three';
import { FOG } from './fog.js';

// Ciel de nuit peint : dégradé, étoiles scintillantes, voie lactée et une
// grosse planète à anneaux qui se lève derrière les montagnes.
export const MOON_DIR = new THREE.Vector3(0.45, 0.55, -0.35).normalize();

export function createSky() {
  const uniforms = {
    uTime: { value: 0 },
    uHorizon: { value: FOG.color.clone().multiplyScalar(1.05) },
    uZenith: { value: new THREE.Color('#060818') },
    uPlanetDir: { value: new THREE.Vector3(-0.55, 0.22, -0.8).normalize() },
    uMoonDir: { value: MOON_DIR.clone() },
    uCam: { value: new THREE.Vector3() },
    uCloudQuality: { value: 1 },
    uAurora: { value: 0 },
    uMeteorA: { value: new THREE.Vector3(0, 1, 0) },
    uMeteorB: { value: new THREE.Vector3(0, 1, 0) },
    uMeteorT: { value: -1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize( position );
        vec4 p = modelViewMatrix * vec4( position, 1.0 );
        gl_Position = projectionMatrix * p;
        gl_Position.z = gl_Position.w; // toujours au fond
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uHorizon, uZenith, uPlanetDir, uMoonDir, uCam;
      uniform float uCloudQuality, uAurora, uMeteorT;
      uniform vec3 uMeteorA, uMeteorB;
      varying vec3 vDir;

      float hash( vec3 p ) {
        p = fract( p * 0.3183099 + 0.1 ); p *= 17.0;
        return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
      }

      float h3( vec3 p ) { return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); }
      float n3( vec3 p ) {
        vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
        return mix( mix( mix( h3( i ), h3( i + vec3( 1, 0, 0 ) ), f.x ), mix( h3( i + vec3( 0, 1, 0 ) ), h3( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
                    mix( mix( h3( i + vec3( 0, 0, 1 ) ), h3( i + vec3( 1, 0, 1 ) ), f.x ), mix( h3( i + vec3( 0, 1, 1 ) ), h3( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
      }
      const float CB = 170.0, CT = 330.0; // bas et haut de la couche de nuages
      float cloudDens( vec3 p, int oct ) {
        vec3 q = p * 0.0045 + vec3( uTime * 0.006, 0.0, uTime * 0.004 );
        float v = 0.0, a = 0.55;
        for ( int i = 0; i < 4; i++ ) { if ( i >= oct ) break; v += a * n3( q ); q = q * 2.03 + vec3( 1.7, 9.2, 3.1 ); a *= 0.5; }
        float hgt = ( p.y - CB ) / ( CT - CB );
        float shape = smoothstep( 0.0, 0.25, hgt ) * smoothstep( 1.0, 0.55, hgt );
        // nuages plus présents au loin (au-dessus des montagnes) qu'au-dessus du canon
        float cover = 0.58 - 0.08 * smoothstep( 200.0, -400.0, p.z );
        return max( 0.0, ( v - cover ) * 3.2 ) * shape;
      }
      // nuages volumétriques : marche de rayons dans la couche
      vec4 clouds( vec3 ro, vec3 rd ) {
        if ( rd.y < 0.015 ) return vec4( 0.0, 0.0, 0.0, 1.0 );
        float t0 = max( 0.0, ( CB - ro.y ) / rd.y ), t1 = ( CT - ro.y ) / rd.y;
        t1 = min( t1, t0 + 1600.0 );
        const int STEPS = 22;
        float dt = ( t1 - t0 ) / float( STEPS );
        float T = 1.0; vec3 L = vec3( 0.0 );
        float jitter = h3( rd * 1000.0 + uTime );
        vec3 moonCol = vec3( 0.55, 0.62, 0.85 ), planetCol = vec3( 0.75, 0.48, 0.3 );
        for ( int i = 0; i < STEPS; i++ ) {
          vec3 p = ro + rd * ( t0 + dt * ( float( i ) + jitter ) );
          float d = cloudDens( p, 4 );
          if ( d > 0.001 ) {
            float dl = cloudDens( p + uMoonDir * 35.0, 2 );
            float dp = cloudDens( p + uPlanetDir * 35.0, 2 );
            float hgt = ( p.y - CB ) / ( CT - CB );
            vec3 amb = mix( vec3( 0.06, 0.07, 0.13 ), vec3( 0.14, 0.15, 0.24 ), hgt );
            vec3 lit = amb + moonCol * exp( -dl * 4.0 ) * 0.38 + planetCol * exp( -dp * 4.0 ) * 0.35;
            // reflet chaud du village sous les nuages
            lit += vec3( 0.35, 0.16, 0.05 ) * ( 1.0 - hgt ) * exp( -length( p.xz - vec2( 235.0, 250.0 ) ) / 260.0 ) * 0.8;
            float a = 1.0 - exp( -d * dt * 0.035 );
            L += T * a * lit;
            T *= 1.0 - a;
            if ( T < 0.03 ) break;
          }
        }
        float fade = smoothstep( 0.015, 0.12, rd.y ); // fondu vers l'horizon
        return vec4( L * fade, mix( 1.0, T, fade ) );
      }

      float stars( vec3 d, float scale, float thresh ) {
        vec3 p = d * scale;
        vec3 c = floor( p );
        float h = hash( c );
        if ( h < thresh ) return 0.0;
        vec3 off = vec3( hash( c + 1.3 ), hash( c + 7.1 ), hash( c + 3.7 ) );
        float dd = length( fract( p ) - off * 0.8 - 0.1 );
        float tw = 0.65 + 0.35 * sin( uTime * ( 1.0 + h * 3.0 ) + h * 60.0 );
        return smoothstep( 0.09, 0.0, dd ) * tw * ( h - thresh ) / ( 1.0 - thresh );
      }

      void main() {
        vec3 d = normalize( vDir );
        float y = clamp( d.y, -0.2, 1.0 );
        vec3 col = mix( uHorizon, uZenith, pow( smoothstep( -0.05, 0.6, y ), 0.6 ) );

        // voie lactée : bande diagonale teintée
        vec3 band = normalize( vec3( 0.4, 0.75, 0.52 ) );
        float b = 1.0 - abs( dot( d, band ) );
        float milky = pow( b, 14.0 );
        float mwc = 0.5 + 0.5 * sin( d.x * 23.0 + sin( d.z * 17.0 ) * 2.0 ) * sin( d.y * 19.0 + d.z * 11.0 );
        col += vec3( 0.32, 0.22, 0.45 ) * milky * ( 0.5 + 0.5 * mwc ) * 0.55;

        // étoiles (deux couches)
        float s = stars( d, 220.0, 0.93 ) + stars( d, 90.0, 0.975 ) * 1.6 + stars( d, 420.0, 0.9 ) * milky * 2.0;
        vec3 starCol = mix( vec3( 1.0, 0.85, 0.7 ), vec3( 0.7, 0.85, 1.0 ), hash( floor( d * 220.0 ) + 2.0 ) );
        col += starCol * s * smoothstep( -0.02, 0.15, d.y ) * 1.6;

        // planète géante à anneaux
        float pd = acos( clamp( dot( d, uPlanetDir ), -1.0, 1.0 ) );
        float R = 0.16;
        if ( pd < R ) {
          vec3 up = vec3( 0.0, 1.0, 0.0 );
          vec3 right = normalize( cross( up, uPlanetDir ) );
          vec3 pup = cross( uPlanetDir, right );
          float lat = dot( d - uPlanetDir, pup ) / R;
          float lon = dot( d - uPlanetDir, right ) / R;
          float bands = sin( lat * 22.0 + sin( lon * 4.0 ) * 0.8 ) * 0.5 + 0.5;
          vec3 pc = mix( vec3( 0.86, 0.55, 0.38 ), vec3( 0.98, 0.84, 0.62 ), bands );
          float lit = clamp( 0.35 + 0.9 * ( lon * 0.6 + lat * 0.5 ), 0.08, 1.0 );
          float edge = smoothstep( R, R * 0.93, pd );
          col = mix( col, pc * lit * 0.75, edge );
        }
        // anneau
        {
          vec3 right = normalize( cross( vec3( 0.0, 1.0, 0.0 ), uPlanetDir ) );
          vec3 pup = cross( uPlanetDir, right );
          vec3 rn = normalize( pup * 0.94 + right * 0.34 ); // normale du plan de l'anneau (incliné)
          vec3 rel = d - uPlanetDir;
          float h = dot( rel, rn );
          vec3 inPlane = rel - rn * h;
          float r = length( inPlane ) / R;
          float thick = abs( h ) / R;
          float ring = smoothstep( 1.35, 1.4, r ) * smoothstep( 2.2, 2.1, r ) * smoothstep( 0.05, 0.0, thick * 1.0 );
          ring *= 0.6 + 0.4 * sin( r * 40.0 );
          bool behind = pd < R && dot( rel, pup ) > 0.0;
          if ( !behind ) col = mix( col, vec3( 0.95, 0.8, 0.62 ), ring * 0.7 );
        }
        // étoile filante : une traînée entre A et B
        if ( uMeteorT >= 0.0 && uMeteorT <= 1.0 ) {
          vec3 head = normalize( mix( uMeteorA, uMeteorB, uMeteorT ) );
          vec3 tail = normalize( mix( uMeteorA, uMeteorB, max( 0.0, uMeteorT - 0.22 ) ) );
          vec3 seg = head - tail; float sl = max( dot( seg, seg ), 1e-6 );
          float k = clamp( dot( d - tail, seg ) / sl, 0.0, 1.0 );
          float dist = length( d - ( tail + seg * k ) );
          float fade = sin( uMeteorT * 3.14159 );
          col += vec3( 0.85, 0.95, 1.0 ) * smoothstep( 0.0016, 0.0, dist ) * k * k * fade * 2.5;
        }
        // aurore (victoire) : rideaux verts et violets qui ondulent
        if ( uAurora > 0.001 && d.y > 0.02 ) {
          float a = atan( d.x, -d.z );
          float curtain = 0.0;
          for ( int i = 0; i < 3; i++ ) {
            float fi = float( i );
            float wave = sin( a * ( 3.0 + fi ) + uTime * ( 0.15 + fi * 0.07 ) + sin( a * 7.0 + uTime * 0.3 ) * 0.6 );
            float hgt = 0.28 + 0.1 * fi + 0.06 * wave;
            curtain += smoothstep( hgt - 0.2, hgt, d.y ) * smoothstep( hgt + 0.25, hgt, d.y ) * ( 0.6 + 0.4 * sin( a * 40.0 + fi * 3.0 + uTime * 0.8 ) );
          }
          vec3 ac = mix( vec3( 0.2, 1.0, 0.55 ), vec3( 0.65, 0.3, 1.0 ), smoothstep( 0.3, 0.6, d.y ) );
          col += ac * curtain * 0.35 * uAurora;
        }
        // lune
        float md = dot( d, uMoonDir );
        col += vec3( 0.75, 0.82, 1.0 ) * smoothstep( 0.99965, 0.9998, md ) * 1.4;
        col += vec3( 0.35, 0.42, 0.65 ) * pow( max( md, 0.0 ), 180.0 ) * 0.5;
        // nuages volumétriques par-dessus tout le ciel
        if ( uCloudQuality > 0.5 ) {
          vec4 cl = clouds( uCam, d );
          col = col * cl.a + cl.rgb;
        }
        // halo chaud près de l'horizon
        col += vec3( 0.25, 0.12, 0.05 ) * pow( 1.0 - abs( y ), 18.0 ) * 0.4;
        gl_FragColor = vec4( col, 1.0 );
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(2500, 48, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, uniforms };
}
