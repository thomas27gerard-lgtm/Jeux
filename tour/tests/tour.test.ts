import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NIVEAUX, NIVEAUX_CHATEAU, NIVEAUX_TOUR } from '../src/carte.ts';
import { coderDebout, coderPoses, empreinte, lireDebout, lirePoses } from '../src/etat.ts';
import { PLANS } from '../src/jeu.ts';
import { Structure } from '../src/moteur/structure.ts';
import { State } from '../src/moteur/world.ts';

for (const n of [...NIVEAUX_TOUR, ...NIVEAUX_CHATEAU])
  test(`${n.nom} : tient debout tout seul, même tour à chaque fois`, () => {
    const { city, tours } = n.construire();
    const s = new Structure(city);
    s.margin = n.marge;
    console.log(n.nom, city.count, 'cubes, dont la tour', tours.map((t) => s.standing(t)), 'hauteur', city.buildings[tours[0]].h / 4);
    assert.ok(city.count < 320000);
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

test('« Le jeu du château » : les plans tiennent debout', () => {
  for (const p of PLANS) {
    const n = p.garnison ? p.tours.length * (p.garnison.bois[0] + p.garnison.bois[1]) + (p.chateau.tours.length + (p.arene?.pierres.length ?? 0) + 1) * p.garnison.chateau : 0;
    assert.ok(n + p.archers.length + p.gardes.length + (p.embuscade?.length ?? 0) <= 120, `${p.nom} : trop d'archers`);
    if (!p.arene) assert.equal(p.etapes.filter((e) => e === 'tour').length, p.tours.length, `${p.nom} : une étape par tour`);
    if (p.etapes.includes('trou')) assert.ok(p.trou, `${p.nom} : où est le trou ?`);
    if (p.etapes.includes('charrettes')) assert.ok(p.charrettes && p.cavaliers, `${p.nom} : d'où sort la charrette ?`);
    if (p.cle !== undefined) assert.ok(p.etal!.includes(p.cle), `${p.nom} : l'article demandé n'est pas en vente`);
    if (p.deja?.[16]) assert.ok(p.bulldozer2, `${p.nom} : pas de place pour le gros bulldozer`);
  }
});
