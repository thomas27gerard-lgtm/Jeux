import assert from 'node:assert/strict';
import { test } from 'node:test';
// (Les règles du château, pas celles du chantier)
Object.assign(globalThis, { location: { pathname: '/chateau/', search: '' } });
const { BRANCHES, noeuds } = await import('../src/arbre.ts');
const { achats, ARBRE, ARTICLES, MIEUX } = await import('../src/boutique.ts');
const { PLANS } = await import('../src/jeu.ts');

test('L’arbre : chaque case a sa place, sans se chevaucher', () => {
  const l = Object.entries(BRANCHES).flatMap(([k, b]) => {
    assert.equal(b.cases.length, ARTICLES[+k].prix.length, ARTICLES[+k].nom);
    return b.cases;
  });
  for (const [i, a] of [[0, 0], ...l].entries()) for (const b of l.slice(i)) assert.ok(Math.abs(a[0] - b[0]) > 0.95 || Math.abs(a[1] - b[1]) > 0.9, `${a} et ${b}`);
  for (const p of PLANS) for (const k of [...(p.etal ?? []), ...MIEUX]) assert.ok(k in BRANCHES, `${p.nom} : ${k}`);
});
test('L’arbre : on ne voit que ce qu’on peut prendre, et tout finit par s’ouvrir', () => {
  Object.assign(ARBRE, { magasin: true, arene: true, etal: [15, 16, 18, 4, 0, 17, 8, 14, ...MIEUX] });
  achats.fill(0);
  assert.ok(noeuds().filter((n) => n.etat === 'possible').every((n) => n.n === 0));
  const total = Object.values(BRANCHES).reduce((n, b) => n + b.cases.length, 0);
  assert.ok(noeuds().length < total * 0.7);
  for (let tours = 0; tours < 40; tours++) {
    const p = noeuds().find((n) => n.etat === 'possible');
    if (p) achats[p.k]++;
  }
  assert.equal(noeuds().filter((n) => n.etat === 'prise').length, total);
  // Dans un niveau à débris, le bulldozer d'abord
  achats.fill(0);
  ARBRE.arene = false;
  assert.deepEqual(noeuds().filter((n) => n.etat === 'possible').map((n) => n.k), [15]);
});
