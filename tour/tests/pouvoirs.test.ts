import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gigaDe, TUNNEL_GELE } from '../src/forces.ts';

// (Les tours du château : la page le dit par son adresse)
Object.assign(globalThis, { location: { pathname: '/chateau/', search: '', hash: '' } });
const { NIVEAUX } = await import('../src/carte.ts');
const { CASSE, sape, traversable, tunnel } = await import('../src/casse.ts');

test('giga boost : une tour ne tombe jamais en un seul passage, même au maximum et gelée ; chaque amélioration compte', () => {
  const { city } = NIVEAUX[0].construire();
  const f = city.fragiles!.get(0)!;
  const passe = (r: number, z: number) => {
    f.niveaux.fill(0);
    for (let x = f.x + f.rayon + 3; x > f.x - f.rayon - 3; x -= 0.35) for (const s of tunnel(f, [x, f.y, z], [-1, 0], r).nets) f.niveaux[s] = CASSE;
    return sape(f, city, 1);
  };
  for (const z of [2.3, 5]) {
    const base = passe(gigaDe(0).tunnel, z);
    const plus = passe(gigaDe(1).tunnel, z);
    const tout = passe(gigaDe(4).tunnel * TUNNEL_GELE, z);
    assert.ok(base > 0.2 && base <= plus && plus <= tout && tout < 1, `${base} ${plus} ${tout}`);
  }
});

test("obsidienne : le bas de chaque tour ne casse jamais, et rien ne descend plus bas", () => {
  for (const n of NIVEAUX) {
    const { city } = n.construire();
    for (const [i, f] of city.fragiles!) {
      if (!f.tour) continue;
      const noirs = Array.from(city.buildings[i].cells).filter((v) => v >= 0 && !f.de.has(v));
      const haut = Math.max(...noirs.map((v) => city.position[3 * v + 2]));
      const bas = Math.min(...[...f.de.keys()].map((v) => city.position[3 * v + 2]));
      assert.ok(noirs.length > 100 && haut < bas, `${n.nom} ${i} : ${noirs.length} ${haut} ${bas}`);
    }
  }
});

test('giga boost : amélioré, il traverse le bois ; la pierre et le château, jamais', () => {
  assert.deepEqual([0, 1, 4].map((n) => gigaDe(n).perceBois), [false, true, true]);
  for (const n of NIVEAUX) for (const [, f] of n.construire().city.fragiles!) if (f.tour) assert.equal(traversable(f), f.matieres[0] === 'bois' && !f.fort);
  const { city } = NIVEAUX.find((n) => n.plan?.arene)!.construire();
  assert.deepEqual([...city.fragiles!.values()].filter((f) => f.tour).map(traversable), [true, true, false, false, false]);
});
