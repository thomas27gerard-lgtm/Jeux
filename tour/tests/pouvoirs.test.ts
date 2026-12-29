import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gigaDe, TUNNEL_GELE } from '../src/forces.ts';

// (Les tours du château : la page le dit par son adresse)
Object.assign(globalThis, { location: { pathname: '/chateau/', search: '', hash: '' } });
const { NIVEAUX } = await import('../src/carte.ts');
const { CASSE, sape, tunnel } = await import('../src/casse.ts');

test('giga boost : un tunnel ne suffit pas pour une tour en bois ; plus fort, ou gelée, elle tombe', () => {
  const { city } = NIVEAUX[0].construire();
  const f = city.fragiles!.get(0)!;
  const passe = (r: number, z: number) => {
    f.niveaux.fill(0);
    for (let x = f.x + f.rayon + 3; x > f.x - f.rayon - 3; x -= 0.35) for (const s of tunnel(f, [x, f.y, z], [-1, 0], r).nets) f.niveaux[s] = CASSE;
    return sape(f, city, 1);
  };
  for (const z of [2.3, 5]) {
    const base = passe(gigaDe(0).tunnel, z);
    assert.ok(base > 0.7 && base < 1, `base ${base}`);
    assert.ok(passe(gigaDe(1).tunnel, z) >= 1);
    assert.ok(passe(gigaDe(0).tunnel * TUNNEL_GELE, z) >= 1);
  }
});
