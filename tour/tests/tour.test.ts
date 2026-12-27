import assert from 'node:assert/strict';
import { test } from 'node:test';
import { champ, NIVEAUX } from '../src/carte.ts';
import { coderDebout, coderPoses, empreinte, lireDebout, lirePoses } from '../src/etat.ts';
import { Structure } from '../src/moteur/structure.ts';
import { State } from '../src/moteur/world.ts';

for (const n of NIVEAUX)
  test(`${n.nom} : tient debout tout seul, même tour à chaque fois`, () => {
    const { city, tours } = n.construire();
    const s = new Structure(city);
    s.margin = n.marge;
    console.log(n.nom, city.count, 'cubes, dont la tour', tours.map((t) => s.standing(t)), 'hauteur', city.buildings[tours[0]].h / 4);
    assert.ok(city.count < 130000);
    for (const t of tours) {
      assert.equal(s.unsupported(t).length, 0);
      assert.equal(s.overloaded(t).length, 0);
    }
    assert.equal(empreinte(n.construire().city), empreinte(city));
  });

test('état : aller-retour', () => {
  const { city } = NIVEAUX[0].construire();
  for (let v = 0; v < city.count; v += 3) city.state[v] = State.Gone;
  const d = lireDebout(coderDebout(city));
  for (let v = 0; v < city.count; v++) assert.equal(d(v), city.state[v] === State.Fixed);
  const p = lirePoses(coderPoses([5, 70000], [1.5, -100.25, 3, 0, 0, 0, 1, -7, 8, 0.125, 0.5, 0.5, 0.5, 0.5]));
  assert.deepEqual(p.cubes, [5, 70000]);
  assert.ok(Math.abs(p.poses[1] + 100.25) < 0.01 && Math.abs(p.poses[10] - 0.5) < 0.01);
});
test('sol : routes et place', () => assert.equal(champ(64, 180).length, 64 * 64 * 4));
