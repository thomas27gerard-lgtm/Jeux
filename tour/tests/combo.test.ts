import assert from 'node:assert/strict';
import { test } from 'node:test';
import { choisirPouvoir, DEBLOQUES, COMBO, Combo, pouvoir, POUVOIRS } from '../src/combo.ts';
import { bouclierDe, gelDe, gigaDe } from '../src/forces.ts';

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

test('pouvoirs : trois au choix, sans le salto', () => {
  assert.deepEqual(POUVOIRS.map((p) => p.nom), ['Giga boost', 'Bouclier', 'Zone de gel']);
  choisirPouvoir(9);
  assert.equal(pouvoir(), 0); // (pas encore débloqué)
  DEBLOQUES[2] = true;
  assert.equal(pouvoir(), 2);
  choisirPouvoir(0);
  assert.equal(pouvoir(), 0);
});

test('pouvoirs : chaque amélioration ajoute ce qu’elle promet, et rien d’autre avant', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((n) => bouclierDe(n).allies), [0, 0, 0, 1, 2, 3]);
  assert.ok(!gigaDe(2).visee && gigaDe(3).visee && !gigaDe(3).enLair && gigaDe(4).enLair);
  assert.deepEqual([0, 1, 2, 3].map((n) => gelDe(n).rayon), [10, 10, 13, 13]);
  assert.ok(!gelDe(2).degats && gelDe(3).degats);
});
