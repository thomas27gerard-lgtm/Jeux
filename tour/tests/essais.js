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
// Une vraie tentative, du départ : rampe à xr sur la ligne y, avec ou sans roquette, n fois de suite.
window.essai = async (xr, y, roq, n = 1, L = [], S = 1) => {
  const j = window.jeu, c = j.parc.voitures[0], cap = S > 0 ? Math.PI : 0; if (xr) j.parc.rampes[0].place(S * xr, y, cap);
  for (let k = 0; k < n; k++) {
    j.parc.auDepart(0); j.placer(0, S * 135, y, cap, 0);
    const q = { ...vide, gaz: 1, frein: false }, m0 = j.mesures(); j.force.set(0, q);
    let e = 0, s = 0, imp = null, haut = 0;
    for (let t = 0; t < 9; t += 0.05) {
      await va(0.05); const x = S * c.position.x, v = Math.hypot(c.velocity.length(), c.vz);
      if (roq) c.roquette = Math.max(c.roquette, x > 80 ? 3 : 0); q.boost = !!roq && x < 80;
      if (x > xr + 6) e = v; if (x > xr - 5.5) s = v; haut = Math.max(haut, c.position.z);
      if (x < 13 && !imp) imp = [+c.position.z.toFixed(1), +v.toFixed(1)];
      if (x < 25 && v < 1) break;
    }
    j.force.set(0, vide); const p = await va(3), m = j.mesures();
    L.push({ entree: +e.toFixed(1), sortie: +s.toFixed(1), haut: +haut.toFixed(1), imp, fin: [+c.position.x.toFixed(1), +c.position.y.toFixed(1), +c.position.z.toFixed(1)], debout: m.debout, coups: m.coupsVus - m0.coupsVus, grav: m.gravats, p });
  }
  return L;
};
// Faire tomber la tour tout de suite (ses blocs jaunes sautent).
window.tomber = async (sec = 8) => { const c = []; for (const x of [-7, 7]) for (const y of [-7, 7]) for (const z of [8.5, 9.8]) c.push([x, y, z, 2.4, 6, 0.1, 0]); window.jeu.frapper(c, 0); await va(0.5); window.jeu.frapper(c, 0); return [await va(sec), window.jeu.mesures().debout]; };
// Combien de cubes tombés dans la zone du bouclier, et dehors.
window.zone = () => { const p = window.jeu.physics; let a = 0, b = 0; for (const v of p.rubble) Math.max(Math.abs(p.rest[7 * v]), Math.abs(p.rest[7 * v + 1])) < 13 ? a++ : b++; return { dedans: a, dehors: b, libres: p.loose }; };
window.aller = async (i, k, sec) => { const j = window.jeu; j.force.set(i, { ...vide, frein: false, ...k }); const p = await va(sec); j.force.set(i, vide); const m = j.parc.tous[i]; return [m.position.x, m.position.y, m.position.z, m.heading].map((a) => +a.toFixed(2)).concat(p); };
// Un virage à fond, volant braqué 1,5 s : combien elle tourne, combien elle glisse de côté (degrés), et quand elle se calme.
window.glisse = async (v, frein = false) => {
  const j = window.jeu, c = j.parc.voitures[0], cote = () => { const f = c.forward; return Math.atan2(-c.velocity.x * f.y + c.velocity.y * f.x, c.speed) * 57.3; };
  j.parc.auDepart(0); j.placer(0, 150, -60, Math.PI / 2, v); j.force.set(0, { ...vide, gaz: 1, frein: false }); await va(0.6);
  const t0 = c.velocity.length(); let y = 0, mx = 0, calme = 0, toit = 1; j.force.set(0, { ...vide, gaz: 1, frein, tourne: 1 });
  await va(1.5, () => { y += c.yawRate / 60; mx = Math.max(mx, Math.abs(cote())); toit = Math.min(toit, 1 - 2 * (c.q.x ** 2 + c.q.y ** 2)); });
  j.force.set(0, { ...vide, gaz: 1, frein: false }); await va(1.5, (t) => { if (Math.abs(cote()) > 4) calme = t; }); j.force.set(0, vide);
  return JSON.stringify({ v: +t0.toFixed(0), frein, tour: Math.round(y * 57.3), derive: Math.round(mx), calmeApres: +calme.toFixed(2), sortie: +c.velocity.length().toFixed(0), droite: +toit.toFixed(2) });
};
// Un saut vers le château : rampe à (xr, y), départ à x = 300, avec ou sans roquette.
window.assaut = async (xr, y, roq, x0 = 300, cap = Math.PI) => {
  const j = window.jeu, c = j.parc.voitures[0], e = j.parc.etats[0]; if (xr) j.parc.rampes[0].place(xr, y, Math.PI);
  j.parc.auDepart(0); j.placer(0, x0, y, cap, 0);
  const a0 = j.siege.archers, d0 = j.mesures().debout, q = { ...vide, gaz: 1, frein: false }; j.force.set(0, q);
  let s = 0, haut = 0, imp = null, vie = 1, mort = null;
  for (let t = 0; t < 16; t += 0.05) {
    await va(0.05); const x = c.position.x, v = Math.hypot(c.velocity.length(), c.vz); vie = Math.min(vie, e.vie);
    if (e.mort > 0) { mort = [+x.toFixed(0), +c.position.z.toFixed(1)]; break; }
    if (roq) c.roquette = Math.max(c.roquette, x > xr + 60 ? 3 : 0); q.boost = !!roq && x < xr + 60;
    if (x > xr - 5.5) s = v; haut = Math.max(haut, c.position.z);
    if (x < 30 && !imp) imp = [+c.position.z.toFixed(1), +v.toFixed(1)];
    if (x < 40 && v < 1) break;
  }
  j.force.set(0, vide); const p = await va(3);
  return JSON.stringify({ sortie: +s.toFixed(1), haut: +haut.toFixed(1), imp, vie: +vie.toFixed(2), mort, fin: [c.position.x, c.position.y, c.position.z].map((n) => +n.toFixed(0)), tues: a0 - j.siege.archers, debout: [d0, j.mesures().debout], blocs: j.parc.rampes[0].blocs.toString(2).split('1').length - 1, p });
};
// « Spécial château » : des cavaliers immobiles sur la route, sans horde ni flèches, pour regarder les chocs.
window.calme = () => { jeu.siege.prochaine = 1e9; jeu.siege.recharges.fill(1e9); jeu.siege.cavaliers.length = 0; };
window.cav = (x, y, cap = 0, n = 1) => { for (let k = 0; k < n; k++) jeu.siege.cavaliers.push({ id: 9000 + Math.random() * 1e5 | 0, x: x - 7 * k, y: y + (k % 2 ? 0.8 : -0.6), cap, vx: 0, vy: 0, pas: k, frappe: 0, vit: 0, sens: 1, gout: 2 }); };
window.scene = async (v, n, t, dedans) => { const j = jeu; j.siege.cavaliers.length = 0; j.parc.auDepart(0); j.placer(0, 185, -30, Math.PI, v); cav(160, -30, 0, n); j.force.set(0, { ...vide, gaz: 1, frein: false }); if (dedans) { j.camera.fixe = false; j.camera.vue = 'dedans'; } const ms = []; for (let k = 0; k < t * 60; k++) { if (!dedans) { const p = j.parc.voitures[0].position; voir(p.x + 1, p.y - 8.5, 2.6, p.x - 2, p.y, 1); } ms.push(+(await va(1 / 60)).split('/')[0]); } return ms.sort((a, b) => b - a).slice(0, 5); };
window.niveau = async (n) => { await new Promise((r) => setTimeout(r, 300)); await jeu.jouer('solo', 'T'); jeu.place(0); await va(0.5); if (n) jeu.aller(n); await new Promise((r) => setTimeout(r, 6000)); await va(1.5); };
// Le château : un cap depuis (x0, y0), avec une rampe à `d` mètres devant la cible (x, y) ; rend la vie, les flèches, la tour.
window.vise = async (t, x, y, d = 34, elan = 95, cap = Math.PI, r = 0, v0 = 0, boost = false) => {
  const j = window.jeu, c = j.parc.voitures[0], e = j.parc.etats[0], f = [Math.cos(cap), Math.sin(cap)];
  j.parc.rampes.forEach((_, k) => j.siege.reparer(k, 32)); if (d) j.parc.rampes[r].place(x - f[0] * d, y - f[1] * d, cap);
  j.parc.auDepart(0); j.placer(0, x - f[0] * (d + elan), y - f[1] * (d + elan), cap, v0);
  const q = { ...vide, gaz: 1, frein: false, boost }, n0 = j.debut(t), a0 = j.siege.archers; j.force.set(0, q);
  let haut = 0, vie = 1, imp = null, vite = 0, mort = false;
  for (let s = 0; s < 10; s += 0.05) {
    await va(0.05); const loin = (x - c.position.x) * f[0] + (y - c.position.y) * f[1], v = c.velocity.length();
    if (loin < d) vite = Math.max(vite, v); haut = Math.max(haut, c.position.z); vie = Math.min(vie, e.vie);
    if (loin < 6 && !imp) imp = [+c.position.z.toFixed(1), +v.toFixed(1)];
    if (e.mort > 0) { mort = true; break; } if (loin < 14 && v < 1.5) break;
  }
  j.force.set(0, vide); const p = await va(4);
  return JSON.stringify({ vite: +vite.toFixed(0), haut: +haut.toFixed(1), imp, vie: +vie.toFixed(2), mort, vitre: e.vitre, tour: [n0, j.debut(t)], archers: [a0, j.siege.archers], abattues: j.abattues(), p });
};
window.charger = async (n = 2) => { await niveau(n); return jeu.city.buildings.map((b, i) => [i, (b.x0 + b.w / 2) / 4, (b.y0 + b.d / 2) / 4]); };
// Combien coûte une image (ms) : au processeur, et en tout (n images d'affilée, puis on attend la carte graphique).
window.cout = async (n = 40) => {
  const j = window.jeu, dev = j.view.renderer.backend.device; for (let k = 0; k < 6; k++) j.image(1 / 60); await dev.queue.onSubmittedWorkDone();
  const a = performance.now(); let c = 0; for (let k = 0; k < n; k++) { const b = performance.now(); j.image(1 / 60); c += performance.now() - b; if (k % 3 === 2) await dev.queue.onSubmittedWorkDone(); } await dev.queue.onSubmittedWorkDone();
  return [+(c / n).toFixed(1), +((performance.now() - a) / n).toFixed(1)];
};
// Le coût de chaque chose : on la cache, on remesure.
window.couts = async (liste, n = 40) => { const r = { tout: await cout(n) }; for (const [nom, oter, remettre] of liste) { oter(); r[nom] = await cout(n); remettre(); } r.fin = await cout(n); return r; };
// Banc de fluidité : au calme, puis pendant que n tours en bois tombent. Médiane et 95e centile d une image (ms), et la physique seule.
window.banc = async (n = 3) => {
  const j = window.jeu, dev = j.view.renderer.backend.device, prof = () => new Promise((ok) => { j.physics.solver.profileNextStep(ok); j.physics.solver.step(); setTimeout(() => ok(null), 1500); });
  const moy = async (n) => { const l = []; for (let k = 0; k < n; k++) { const p = await prof(); p && l.push(p.total); for (let i = 0; i < 3; i++) { j.image(1 / 60); await dev.queue.onSubmittedWorkDone(); } } l.sort((a, b) => a - b); return +(l[l.length >> 1] ?? 0).toFixed(2); };
  const img = async (n) => { const l = []; for (let k = 0; k < n; k++) { const a = performance.now(); j.image(1 / 60); await dev.queue.onSubmittedWorkDone(); l.push(performance.now() - a); } l.sort((a, b) => a - b); return [l[n >> 1], l[Math.floor(n * 0.95)]].map((x) => +x.toFixed(1)); };
  calme(); j.parc.auDepart(0); j.placer(0, 200, 18, Math.PI, 0); j.force.set(0, vide); await va(3);
  const r = { calme: await img(90), physCalme: await moy(8) }, debout = [...j.city.fragiles].filter(([i]) => i >= 17 && !j.abattues().includes(i) && (i < 19 || i > 23)).slice(0, n);
  for (const [t, f] of debout) j.frapper([[f.x, f.y, 8, 2, t, 0.35, 5]], 0);
  await va(1); r.libres = j.physics.loose; r.pans = j.physics.sections.size; r.chute = await img(90); r.physChute = await moy(10); r.libres2 = j.physics.loose; await va(8); r.apres = await img(60); return r;
};
// (three ne redessine la scène qu'une fois par image du navigateur : à la main, on lui annonce chaque image)
(() => { const v = window.jeu.view, r = v.render.bind(v), nf = (v.renderer._nodes ?? v.renderer.nodes).nodeFrame; v.render = () => { nf.update(); r(); }; })();
// ------------------------------------------------------------------ « Le jeu du château »
/** Un vrai saut sur la rampe `k`, avec `recul` m d'élan. */
window.saut = async (k, recul = 40, sec = 7, i = 0) => {
  const r = jeu.parc.rampes[k], h = r.heading, p = r.position;
  jeu.placer(i, p.x - Math.cos(h) * recul, p.y - Math.sin(h) * recul, h, 0);
  await va(sec, () => {
    const m = jeu.parc.tous[i];
    const d = (m.position.x - p.x) * -Math.sin(h) + (m.position.y - p.y) * Math.cos(h);
    const av = (m.position.x - p.x) * Math.cos(h) + (m.position.y - p.y) * Math.sin(h);
    const e = Math.atan2(Math.sin(h - m.heading), Math.cos(h - m.heading));
    jeu.force.set(i, { tourne: Math.max(-1, Math.min(1, e * 3 - d * 0.25)), frein: av > 45, boost: false, a: 0, b: 0, cap: 0, gaz: av > 40 ? 0 : 1 });
  });
  jeu.force.delete(i);
  const m = jeu.parc.tous[i].position;
  return [k, m.x | 0, m.y | 0, jeu.abattues().join(), jeu.ARBRE.phase, jeu.mesures().fini];
};
/** Foncer par le sol, de (x, y) vers (cx, cy). */
window.sol = async (x, y, cx, cy, sec = 5, i = 0) => {
  jeu.placer(i, x, y, Math.atan2(cy - y, cx - x), 0);
  await va(sec, () => {
    const m = jeu.parc.tous[i];
    const c = Math.atan2(cy - m.position.y, cx - m.position.x);
    const e = Math.atan2(Math.sin(c - m.heading), Math.cos(c - m.heading));
    jeu.force.set(i, { tourne: Math.hypot(cx - m.position.x, cy - m.position.y) < 7 ? 0 : Math.max(-1, Math.min(1, e * 3)), frein: false, boost: false, a: 0, b: 0, cap: 0, gaz: 1 });
  });
  jeu.force.delete(i);
  const m = jeu.parc.tous[i].position;
  return ['sol', m.x | 0, m.y | 0, jeu.abattues().join(), jeu.ARBRE.phase, jeu.mesures().fini];
};
window.pret = async () => {
  while (!window.jeu) await new Promise((r) => setTimeout(r, 300));
  if (window.charger) await charger();
  await new Promise((r) => setTimeout(r, 2500));
  jeu.place(0);
  await new Promise((r) => setTimeout(r, 800));
  jeu.siege.recharges.fill(1e9);
};
/** Répète des sauts sur la rampe `k` (décalés de côté) jusqu'à ce que la tour `t` tombe : ce qui est creusé après chacun. */
window.siegeDe = async (t, k, max = 8, sec = 5.5) => {
  const l = [];
  for (let n = 0; n < max && !jeu.abattues().includes(t); n++) {
    await saut(k, 50, sec);
    l.push(Math.round(100 * jeu.creuse(t)));
    if (jeu.creuse(t) >= 1) await va(6);
  }
  return [l.join(' '), jeu.abattues().join(), jeu.ARBRE.phase, jeu.mesures().gravats];
};
/** Un saut sur la petite rampe mobile, posée à `d` m de (x, y), en arrivant du cap `cap` avec `recul` m d'élan : hauteurs vues en chemin. */
window.mini = async (x, y, d, cap = Math.PI, recul = 45, sec = 8, i = 0) => {
  const r = jeu.parc.remorques[0], [c, s] = [Math.cos(cap), Math.sin(cap)];
  r.place(x - c * d, y - s * d, cap);
  jeu.placer(i, x - c * (d + recul), y - s * (d + recul), cap, 0);
  const l = [];
  let suivant = -2;
  await va(sec, () => {
    const m = jeu.parc.tous[i], av = (m.position.x - x) * c + (m.position.y - y) * s + d;
    if (av > suivant && av > -3) l.push([Math.round(av), +m.position.z.toFixed(1)]), (suivant = av + 3);
    const e = Math.atan2(Math.sin(cap - m.heading), Math.cos(cap - m.heading)), k = (m.position.x - x) * -s + (m.position.y - y) * c;
    jeu.force.set(i, { tourne: Math.max(-1, Math.min(1, e * 3 - k * 0.25)), frein: av > d + 8, boost: false, a: 0, b: 0, cap: 0, gaz: av > d ? 0 : 1 });
  });
  jeu.force.delete(i);
  const m = jeu.parc.tous[i].position;
  return [l.join(' '), m.x | 0, m.y | 0, +m.z.toFixed(1), jeu.abattues().join(), jeu.ARBRE.phase];
};
/** « Le jeu du château » : droit au niveau 2, jusqu'à l'étape `p`, sans rien jouer. */
window.etape = async (p) => {
  jeu.aller(1); await new Promise((r) => setTimeout(r, 5000)); jeu.place(0); await va(0.5); jeu.siege.recharges.fill(1e9);
  jeu.crediter(3000);
  for (let k = 2; k <= p; k++) jeu.passerPhase(k, true);
  jeu.acheter(15); jeu.acheter(8); await va(1);
  return jeu.ARBRE.phase;
};
window.cr = () => [...jeu.city.fragiles].filter(([, f]) => f.tour).map(([i]) => Math.round(100 * jeu.creuse(i))).join('/');
/** Ce qui est cassé sur la tour `t` : blocs, cubes, blocs abîmés ; et la suite des sauts sur la rampe `k`, notée dans J. */
window.bris = (t) => { const f = jeu.city.fragiles.get(t); let b = 0, c = 0, u = 0; f.niveaux.forEach((n, s) => { if (n === 255) { b++; c += f.sections[s].length; } else if (n) u++; }); return `${b}b ${c}c ${u}u`; };
window.suite = async (t, k, n, ecart = 0) => { window.J = []; for (let a = 0; a < n && !jeu.abattues().includes(t); a++) { const r = jeu.parc.rampes[k]; const y = r.position.y; const s = await saut(k, 50, 5); J.push(`${Math.round(100 * jeu.creuse(t))}% ${bris(t)} @${s.slice(1, 3)}`); if (jeu.creuse(t) >= 1) await va(6); } J.push('fin ' + jeu.abattues().join()); };
window.attends = async () => { for (let k = 0; k < 190 && !J.some((x) => String(x).startsWith('fin')); k++) await new Promise((r) => setTimeout(r, 200)); return JSON.stringify(J); };
/** Joue le niveau 2 jusqu'à la scène demandée : la première tour tombe, le trou s'ouvre, le bulldozer est acheté. */
window.voirTour = async (t, k) => { jeu.crediter(0); await suite(t, k, 20); };
/** Attend (en temps de jeu) qu'une étape arrive, 40 s au plus par appel. */
window.jusque = async (p, sec = 40) => { for (let a = 0; a < sec && jeu.ARBRE.phase < p; a++) await va(1); return [jeu.ARBRE.phase, jeu.film.quoi]; };
/** Pousse les débris au bulldozer, passe après passe, de derrière la tour (tx, ty) jusqu'au trou (hx, hy) : points gagnés et durée (s de jeu) de chaque passe, retour compris. */
window.pousse = async (tx, ty, hx, hy, passes = 6, i = 7) => {
  const c = Math.atan2(hy - ty, hx - tx), [u, v] = [Math.cos(c), Math.sin(c)];
  jeu.place(i);
  let t = jeu.parc.temps;
  for (let n = 0; n < passes; n++) {
    const e = [0, 3.5, -3.5, 6.5, -6.5, 9, -9, 1.7, -1.7, 5, -5, 11, -11][n % 13];
    const avant = jeu.mesures().avales ?? jeu.points?.();
    const b = jeu.parc.tous[i];
    // Il revient tout seul derrière le tas, à sa vitesse (on compte le trajet)
    const de = [tx - u * 17 - v * e, ty - v * 17 + u * e];
    const retour = n ? Math.hypot(b.position.x - de[0], b.position.y - de[1]) / 12 : 0;
    jeu.placer(i, de[0], de[1], c, 0);
    let fini = false;
    for (let a = 0; a < 40 && !fini; a++) await va(0.5, () => {
      const m = jeu.parc.tous[i];
      const loin = Math.hypot(hx - m.position.x, hy - m.position.y);
      const w = Math.atan2(hy - m.position.y, hx - m.position.x);
      const d = Math.atan2(Math.sin(w - m.heading), Math.cos(w - m.heading));
      fini ||= loin < 10.5;
      jeu.force.set(i, { gaz: fini ? 0 : 1, tourne: Math.max(-1, Math.min(1, d * 2)), frein: false, boost: false, a: 0, b: 0, cap: 0 });
    });
    await va(1.5);
    J.push(`${jeu.mesures().avales - avant} pts en ${Math.round(jeu.parc.temps - t + retour)} s`);
    t = jeu.parc.temps;
  }
  jeu.force.delete(i);
  J.push('fin ' + jeu.mesures().avales);
};
/** Où sont les débris : le meilleur couloir de 4,6 m vers le trou (hx, hy), sans passer sur le socle de la tour (tx, ty). */
window.couloir = (tx, ty, hx, hy) => {
  const l = [...jeu.physics.rubble].map((u) => [jeu.physics.rest[7 * u], jeu.physics.rest[7 * u + 1]]).filter(([x, y]) => Math.hypot(x - tx, y - ty) < 24);
  let mieux = [0, 0, 0];
  for (let a = 0; a < 360; a += 3) {
    const c = (a * Math.PI) / 180, [u, v] = [Math.cos(c), Math.sin(c)];
    let [n, loin] = [0, 0];
    for (const [x, y] of l) if (Math.abs((x - hx) * v - (y - hy) * u) < 2.2 && (x - hx) * u + (y - hy) * v > 0) n++, (loin = Math.max(loin, (x - hx) * u + (y - hy) * v));
    if (n > mieux[0]) mieux = [n, c, loin];
  }
  return [l.length, ...mieux];
};
window.pousse2 = async (tx, ty, hx, hy, passes = 6, i = 7) => {
  jeu.place(i);
  let t = jeu.parc.temps;
  for (let n = 0; n < passes; n++) {
    if (jeu.mesures().avales >= 2000) break;
    const [total, prevu, c, loin] = couloir(tx, ty, hx, hy);
    const avant = jeu.mesures().avales, b = jeu.parc.tous[i];
    const de = [hx + Math.cos(c) * (loin + 5), hy + Math.sin(c) * (loin + 5)];
    const retour = n ? Math.hypot(b.position.x - de[0], b.position.y - de[1]) / 12 + 2 : 0;
    jeu.placer(i, de[0], de[1], c + Math.PI, 0);
    let fini = false;
    for (let a = 0; a < 40 && !fini; a++) await va(0.5, () => {
      const m = jeu.parc.tous[i];
      const d = Math.atan2(Math.sin(c + Math.PI - m.heading), Math.cos(c + Math.PI - m.heading));
      fini ||= Math.hypot(hx - m.position.x, hy - m.position.y) < 16;
      jeu.force.set(i, { gaz: fini ? 0 : 1, tourne: Math.max(-1, Math.min(1, d * 2)), frein: false, boost: false, a: 0, b: 0, cap: 0 });
    });
    await va(1.5);
    J.push(`${jeu.mesures().avales - avant} pts (${prevu} devant, ${total} en tout) en ${Math.round(jeu.parc.temps - t + retour)} s`);
    t = jeu.parc.temps;
  }
  jeu.force.delete(i);
  J.push('fin ' + jeu.mesures().avales);
};
/** Le niveau 2 jusqu'aux débris : la tour tombe en douze sauts, le trou, le magasin, l'avion. Tout est noté dans J ; finit par « prêt ». */
window.niveau2 = async () => {
  await pret(); jeu.aller(1); await new Promise((r) => setTimeout(r, 4000)); jeu.place(0); jeu.siege.recharges.fill(1e9);
  await suite(0, 0, 24); J.pop();
  await jusque(3); jeu.acheter(15); await jusque(5); jeu.siege.recharges.fill(1e9); await va(1);
  J.push('prêt : ' + jeu.mesures().gravats + ' débris');
};
/** Des sauts sur la petite rampe mobile jusqu'à ce que la tour `t` tombe. */
window.suiteMini = async (t, x, y, d, cap, n = 20) => { window.J = []; for (let a = 0; a < n && !jeu.abattues().includes(t); a++) { const l = await mini(x, y, d, cap, 45, 6); J.push(`${Math.round(100 * jeu.creuse(t))}% ${bris(t)} @${l.slice(1, 4)}`); if (jeu.creuse(t) >= 1) await va(6); } J.push('fin ' + jeu.abattues().join() + ' phase ' + jeu.ARBRE.phase); };
/** Dans le fossé du château, tout droit vers chaque rampe de sortie (angles en degrés) : distance au milieu et hauteur en chemin. */
window.sortir = async (angles) => { const R = []; for (const d of angles) { const a = (d * Math.PI) / 180, p = []; jeu.placer(0, -80 + Math.cos(a) * 9, 14 + Math.sin(a) * 9, a, 0); for (let k = 0; k < 6; k++) { await va(0.7, () => jeu.force.set(0, { gaz: 1, tourne: 0, frein: false, boost: false, a: 0, b: 0, cap: 0 })); const m = jeu.parc.tous[0].position; p.push(`${Math.round(Math.hypot(m.x + 80, m.y - 14))}/${m.z.toFixed(1)}`); } jeu.force.delete(0); R.push(p.join(' ')); } return R; };
/** Au niveau 1, le château seul : des sauts sur les rampes 1, 2 et 3 jusqu'à la fin. */
window.chateau1 = async () => { window.J = []; jeu.passerPhase(2, true); for (const k of [1, 2, 3]) for (let a = 0; a < 16 && !jeu.abattues().includes(k); a++) { const s = await saut(k, 45, 5); J.push(`${k}: ${[1, 2, 3].map((q) => Math.round(100 * jeu.creuse(q))).join('/')} @${s.slice(1, 3)}`); if ([1, 2, 3].some((q) => jeu.creuse(q) >= 1)) await va(6); } J.push('fin ' + jeu.abattues() + ' ' + jeu.mesures().fini); };
/** Note tous les coups portés à la tour `t` (où est la voiture, quels blocs, quelle force) dans K. */
window.espion = (t) => { window.K = []; const mo = jeu.parc.monde, fr = mo.frapper, f = jeu.city.fragiles.get(t); mo.frapper = function (c, i) { const m = jeu.parc.tous[i].position; K.push([(m.x - f.x).toFixed(1), (m.y - f.y).toFixed(1), m.z.toFixed(1), 'v' + jeu.parc.tous[i].velocity.length().toFixed(0), c.length, c.filter((q) => q[3] === 99).map((q) => [f.milieux[3 * q[1]] - f.x, f.milieux[3 * q[1] + 1] - f.y, f.milieux[3 * q[1] + 2]].map((v) => v.toFixed(1)).join()).join(' ')].join(' ')); return fr.call(this, c, i); }; };
/** Le niveau 2 depuis la deuxième tour jusqu'à l'écran de fin, à la petite rampe mobile. */
window.finNiveau2 = async (sauf) => { await etape(sauf ? 7 : 6); window.L2 = []; const une = async (t, cap, d) => { const f = jeu.city.fragiles.get(t); await suiteMini(t, f.x, f.y, d, cap, 22); L2.push(t + ': ' + J.map((x) => x.split(' ')[0]).join(' ') + ' ' + J.at(-1)); }; if (!sauf) { await une(1, Math.PI, 14); await jusque(7, 20); } await va(4); jeu.siege.recharges.fill(1e9); for (const [t, cap] of [[5, -Math.PI / 2], [2, Math.PI - 0.5], [4, Math.PI + 0.5], [3, -Math.PI / 2 - 0.4]]) await une(t, cap, 38); L2.push('fin ' + jeu.mesures().fini); };
/** Un saut décalé de `o` m sur le côté de la rampe `k`, avec `recul` m d'élan ; et `n` sauts variés, comme un joueur qui vise les bords (noté dans V). */
window.sautO = async (k, recul, o, sec = 5, i = 0) => {
  const r = jeu.parc.rampes[k], h = r.heading, p = r.position, nx = -Math.sin(h), ny = Math.cos(h);
  jeu.placer(i, p.x - Math.cos(h) * recul + nx * o, p.y - Math.sin(h) * recul + ny * o, h, 0);
  await va(sec, () => {
    const m = jeu.parc.tous[i], d = (m.position.x - p.x) * nx + (m.position.y - p.y) * ny - o, av = (m.position.x - p.x) * Math.cos(h) + (m.position.y - p.y) * Math.sin(h);
    const e = Math.atan2(Math.sin(h - m.heading), Math.cos(h - m.heading));
    jeu.force.set(i, { tourne: Math.max(-1, Math.min(1, e * 3 - d * 0.25)), frein: av > 45, boost: false, a: 0, b: 0, cap: 0, gaz: av > 40 ? 0 : 1 });
  });
  jeu.force.delete(i);
};
window.varie = async (t, k, n) => {
  window.V = []; const O = [0, 1.8, -1.8, 2.6, -2.6, 1, -1], D = [50, 38, 60, 45, 32];
  for (let a = 0; a < n && !jeu.abattues().includes(t); a++) { await sautO(k, D[a % 5], O[a % 7], 4.5); V.push(bris(t)); }
  V.push('fin ' + jeu.abattues().join() + ' phase ' + jeu.ARBRE.phase);
};
// Lot « bugs » : contre un mur, elle recule tout de suite ; gaz tenus, elle se dégage ; deux voitures se frôlent
window.colle = async () => {
  const R = [];
  const v = () => jeu.parc.tous[0].position;
  for (const [nom, x, y, cap] of [['mur face', 0, 0, 0], ['mur biais', 0, 0, 0.7], ['mur flanc', 0, 0, 1.45]]) for (const gaz of [-1, 1]) {
    const r = jeu.FORT.demi + 6;
    jeu.placer(0, jeu.FORT.x + r + 6, jeu.FORT.y + 9, Math.PI + cap, 0);
    await va(1.6, () => jeu.force.set(0, { ...vide, frein: false, gaz: 1 }));
    const a = [v().x, v().y];
    let t = 0, d = 0;
    await va(3, (n) => { jeu.force.set(0, { ...vide, frein: false, gaz }); t += 1 / 60; const e = Math.hypot(v().x - a[0], v().y - a[1]); if (!d && e > 4) d = t; });
    jeu.force.delete(0);
    R.push(`${nom} ${gaz}: ${d.toFixed(1)}s`);
  }
  return R;
};
// Par les rampes de sortie : parti de `recul` m derrière la rampe, dans le château ; où elle finit (m du château), et sa hauteur au passage
window.sorties = async (recul = [2, 6]) => {
  const R = [];
  for (const k of [5, 6]) for (const q of recul) {
    const r = jeu.parc.rampes[k], a = r.heading, d = 5.5 + 2.5 + q;
    jeu.placer(0, r.position.x - Math.cos(a) * d, r.position.y - Math.sin(a) * d, a, 0);
    let haut = 0;
    await va(5, (t) => { jeu.force.set(0, { ...vide, frein: false, gaz: t < 2.6 ? 1 : 0 }); haut = Math.max(haut, jeu.parc.tous[0].position.z); });
    jeu.force.delete(0);
    const m = jeu.parc.tous[0].position;
    R.push(`${k} recul ${q}: ${Math.hypot(m.x + 80, m.y - 14).toFixed(0)} m, haut ${haut.toFixed(1)}`);
  }
  return R;
};
