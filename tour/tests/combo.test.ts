import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMBO, Combo } from '../src/combo.ts';

test('combo : la série se multiplie, s’encaisse, et la même figure s’use', () => {
  const c = new Combo();
  c.ajouter('derapage', 'Dérapage violet', 500);
  c.ajouter('tour', 'Tour percutée', 400);
  assert.equal(c.avancer(10, true), 0, 'en plein dérapage, le temps ne passe pas');
  assert.equal(c.avancer(1, false), 0);
  assert.equal(c.avancer(5, false), 1800);
  assert.equal(c.jauge, 1800 / COMBO.pleine);
  assert.equal(c.multi, 0);
  c.ajouter('derapage', 'Dérapage bleu', 100);
  c.ajouter('derapage', 'Dérapage bleu', 100);
  assert.equal(c.points, 170);
  assert.equal(c.perdre(), true);
  assert.equal(c.perdre(), false);
  assert.equal(c.jauge, 1800 / COMBO.pleine, 'la barre reste');
  for (let k = 0; k < 40; k++) c.ajouter(String(k), 'x', 1000);
  assert.equal(c.multi, COMBO.multi);
  c.avancer(9, false);
  assert.ok(c.pleine && c.jauge === 1);
});
