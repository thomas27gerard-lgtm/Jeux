import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Forme, MODELES, monteeEn } from '../src/formes.ts';
import { PLANS } from '../src/jeu.ts';
import { combien, ENSEMBLE, GROSSE, vague } from '../src/vagues.ts';

test('L’arène : les vagues grossissent, changent, et restent jouables', () => {
  for (let n = 1; n < 60; n++) for (const j of [1, 2, 6]) {
    const v = vague(n, j);
    assert.ok(combien(v) >= 3 && combien(v) <= GROSSE, `vague ${n} à ${j} : ${combien(v)}`);
    assert.notEqual(v.nom, vague(n + 1, j).nom);
    assert.ok(combien(v) >= combien(vague(n, 1)) || combien(v) > GROSSE - 6); // (arrondis, sous le plafond)
    for (const k of Object.keys(v.qui)) assert.ok(k in ENSEMBLE);
  }
  for (let n = 6; n < 40; n++) assert.ok(combien(vague(n + 5)) >= Math.min(combien(vague(n)), GROSSE - 6));
  assert.ok(ENSEMBLE.archer + ENSEMBLE.porteur + ENSEMBLE.costaud <= 48);
});

test('L’arène : dix rampes, deux par tour, qui montent sans trou', () => {
  const p = PLANS.find((q) => q.arene)!;
  assert.equal(p.rampes.length, MODELES.length);
  assert.equal(p.rampes.length, 2 * (p.tours.length + p.arene!.pierres.length + 1));
  assert.equal(new Set(MODELES.map((m) => m.nom)).size, 10);
  for (const f of ['droite', 'courbe', 'palier', 'double'] as Forme[]) for (const w of [-0.4, 0.4]) {
    assert.equal(monteeEn(f, 0, w), 0);
    for (let s = 0; s < 1; s += 0.05) assert.ok(monteeEn(f, s + 0.05, w) >= monteeEn(f, s, w) - 1e-9);
  }
  assert.ok(monteeEn('droite', 1, 0) === 1 && Math.abs(monteeEn('palier', 1, 0) - 1) < 1e-9);
  // Toutes loin les unes des autres, et dans le terrain avec de quoi s'élancer
  p.rampes.forEach(([x, y, cap], k) => {
    p.rampes.forEach(([a, b], l) => l > k && assert.ok(Math.hypot(a - x, b - y) > 22, `${MODELES[k].nom} et ${MODELES[l].nom}`));
    assert.ok(Math.hypot(x - 70 * Math.cos(cap), y - 70 * Math.sin(cap)) < p.limite - 5, `${MODELES[k].nom} : pas d'élan`);
  });
});

test('L’arène : chaque rampe tient dans la grille de cubes des engins', () => {
  // (moteur/car.ts `pack` : au-delà, le bout de la rampe se replie sur son début)
  for (const { nom, taille } of MODELES) {
    assert.ok(taille.long / 0.125 < 247, nom);
    assert.ok(taille.large / 0.125 < 119 && taille.haut / 0.125 < 119, nom);
  }
});
