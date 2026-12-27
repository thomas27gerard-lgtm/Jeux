// Aides pour essayer le jeu depuis la console (?test) : faire avancer le monde image par image.
window.va = async (sec, chaque) => {
  const j = window.jeu, dev = j.view.renderer.backend.device, n = Math.round(sec * 60), ms = [];
  for (let k = 0; k < n; k++) { const a = performance.now(); j.image(1 / 60); await dev.queue.onSubmittedWorkDone(); ms.push(performance.now() - a); chaque && chaque(k / 60); }
  ms.sort((a, b) => a - b); return [+ms[n >> 1].toFixed(1), +ms[Math.floor(n * 0.95)].toFixed(1), +ms[n - 1].toFixed(1)].join('/');
};
window.vide = { gaz: 0, tourne: 0, frein: true, boost: false, a: 0, b: 0 };
window.saut = async (y, suite = 5) => {
  const j = window.jeu; j.parc.auDepart(0); j.placer(0, 95, y, Math.PI, 27); j.force.set(0, { ...vide, gaz: 1, frein: false, boost: true });
  await va(3.2); j.force.set(0, vide); const p = await va(suite), m = j.mesures(); return [y, m.debout, m.coupsVus, m.gravats, m.libres, p];
};
window.voir = (x, y, z, a, b, c) => { const j = window.jeu; j.camera.fixe = true; j.view.camera.position.set(x, y, z); j.view.camera.lookAt(a, b, c); };
