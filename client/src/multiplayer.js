import * as THREE from 'three';

// Partie à 2 : on envoie ce qu'on fait (où on est, l'engin qu'on conduit, les blocs qu'on pose)
// et on reçoit ce que fait l'autre joueur.
//  - L'hôte (le premier connecté) fait vivre les ennemis, les vagues et la fabrique.
//  - Chacun est le "chef" de l'engin qu'il conduit : il envoie son état, l'autre l'affiche.
const SEND_EVERY = 1 / 15; // 15 messages par seconde
// nombres qu'on ne recopie pas (l'étage de la grue passe par les messages de vague)
const SKIP = new Set(['level', 'remoteUntil']);

// Le bonhomme qui représente l'autre joueur : casque jaune, gilet orange
function makeAvatar() {
  const g = new THREE.Group();
  const vest = new THREE.MeshStandardMaterial({ color: 0xff6a00, roughness: 0.6 });
  const stripe = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xe8f0ff).multiplyScalar(1.4) });
  const pants = new THREE.MeshStandardMaterial({ color: 0x2b3a55, roughness: 0.8 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xd9a07a, roughness: 0.7 });
  const helmet = new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.4 });
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  const legs = [add(new THREE.BoxGeometry(0.2, 0.8, 0.22), pants, 0.12, 0.4, 0), add(new THREE.BoxGeometry(0.2, 0.8, 0.22), pants, -0.12, 0.4, 0)];
  add(new THREE.BoxGeometry(0.55, 0.65, 0.32), vest, 0, 1.15, 0);
  add(new THREE.BoxGeometry(0.56, 0.06, 0.33), stripe, 0, 1.05, 0);
  add(new THREE.BoxGeometry(0.56, 0.06, 0.33), stripe, 0, 1.25, 0);
  const arms = [add(new THREE.BoxGeometry(0.14, 0.6, 0.16), vest, 0.36, 1.15, 0), add(new THREE.BoxGeometry(0.14, 0.6, 0.16), vest, -0.36, 1.15, 0)];
  add(new THREE.BoxGeometry(0.3, 0.3, 0.3), skin, 0, 1.65, 0);
  add(new THREE.SphereGeometry(0.21, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), helmet, 0, 1.74, 0);
  add(new THREE.BoxGeometry(0.46, 0.03, 0.46), helmet, 0, 1.75, 0.03);
  g.userData.legs = legs;
  g.userData.arms = arms;
  return g;
}

export function setupMultiplayer({ net, scene, player, camera, vehicles, blocks, combat, crane, industry, world, toast, getDriving, exitVehicle }) {
  combat.net = net;
  industry.net = net;
  const others = new Map(); // id → { avatar, target, yaw, driving, seen }
  let timer = 0;
  let waveTimer = 0;
  const liftables = world.liftables;
  const containers = world.containers || [];

  // ---- Objets transportables : un nom court pour les désigner
  const idOf = (o) => {
    if (!o) return null;
    if (o.userData.isBlock) return 'b' + o.userData.id;
    const li = liftables.indexOf(o);
    if (li >= 0) return 'l' + li;
    const ci = containers.indexOf(o);
    if (ci >= 0) return 'c' + ci;
    return null;
  };
  const byId = (id) => {
    if (!id) return null;
    const n = Number(id.slice(1));
    if (id[0] === 'b') return blocks.blocks.find((b) => b.userData.id === n) || null;
    if (id[0] === 'l') return liftables[n] || null;
    if (id[0] === 'c') return containers[n] || null;
    return null;
  };

  // ---- État d'un engin : tous ses nombres (cap, vitesse, bras, flèche…) + sa position
  function snapVehicle(v) {
    const st = {};
    for (const k of Object.keys(v)) if (typeof v[k] === 'number') st[k] = v[k];
    st.engineOn = v.engineOn;
    st.lightsOn = v.lightsOn;
    const p = v.root.position;
    st.px = p.x;
    st.py = p.y;
    st.pz = p.z;
    st.load = idOf(v.load);
    if (v.load) {
      const lp = v.load.position;
      st.lp = [lp.x, lp.y, lp.z, v.load.rotation.y];
    }
    return st;
  }
  function applyVehicle(v, st) {
    for (const k of Object.keys(st)) if (!SKIP.has(k) && typeof st[k] === 'number' && typeof v[k] === 'number') v[k] = st[k];
    if (st.engineOn && !v.engineOn) {
      v.engineOn = true;
      v.sfx.shot('engine_start', { volume: 1.2, ref: 8 });
    }
    v.lightsOn = st.lightsOn;
    v.netPos = new THREE.Vector3(st.px, st.py, st.pz);
    if (!v.root.userData.netSeen) {
      v.root.position.copy(v.netPos);
      v.root.userData.netSeen = true;
    }
    const obj = byId(st.load);
    if (obj && v.load !== obj) {
      v.load = obj;
      obj.userData.carried = true;
      obj.userData.collider?.makeEmpty();
      if (obj.userData.isBlock) blocks.settleAll(); // ce qui était posé dessus retombe
    }
    if (!obj && v.load) v.load = null; // il l'a lâché : sa position finale arrivera juste après
    v.netLoad = obj && st.lp ? st.lp : null;
    v.remoteUntil = performance.now() + 600;
  }

  // ---- Messages reçus
  net.on('join', (m) => {
    toast('Un deuxième joueur arrive sur le chantier !');
    // l'hôte envoie l'état du chantier au nouveau
    if (net.isHost) {
      net.send({
        t: 'snap',
        to: m.id,
        blocks: blocks.blocks.filter((b) => !b.userData.carried).map((b) => blocks.state(b)),
        liftables: liftables.map((o) => [o.position.x, o.position.y, o.position.z, o.rotation.y]),
        phase: combat.phase,
        wave: combat.wave,
        lvl: crane.level,
      });
    }
  });
  net.on('leave', (m) => {
    const o = others.get(m.id);
    if (o) scene.remove(o.avatar);
    others.delete(m.id);
    toast('L’autre joueur est parti.');
    if (net.isHost) {
      // on devient l'hôte : les ennemis affichés continuent chez nous
      for (const e of combat.enemies) if (e.alive) e.waypoints = [];
    }
  });
  net.on('snap', (m) => {
    blocks.applyingRemote = true;
    const keep = new Set(m.blocks.map((s) => s.id));
    for (const b of [...blocks.blocks]) if (!keep.has(b.userData.id)) blocks.remove(b);
    blocks.applyingRemote = false;
    for (const s of m.blocks) blocks.applyRemote({ ...s, quiet: true });
    m.liftables.forEach(([x, y, z, r], i) => placeObject(liftables[i], x, y, z, r));
    combat.phase = m.phase;
    combat.wave = m.wave;
    while (crane.level < m.lvl && crane.raise()) {
      /* la grue monte jusqu'au bon étage */
    }
  });
  net.on('p', (m) => {
    let o = others.get(m.from);
    if (!o) {
      o = { avatar: makeAvatar(), target: new THREE.Vector3(m.x, m.y, m.z), yaw: m.yaw, walk: 0 };
      o.avatar.position.copy(o.target);
      scene.add(o.avatar);
      others.set(m.from, o);
    }
    o.target.set(m.x, m.y, m.z);
    o.yaw = m.yaw;
    o.driving = m.d;
  });
  net.on('v', (m) => {
    const v = vehicles[m.i];
    if (v && v !== getDriving()) applyVehicle(v, m.st);
  });
  net.on('vx', (m) => {
    const v = vehicles[m.i];
    if (v && v !== getDriving()) {
      v.stopEngine?.();
      v.remoteUntil = 0;
    }
  });
  net.on('b', (m) => {
    // si c'est moi qui tiens ce bloc, je garde la main
    const mine = getDriving()?.load;
    if (mine && mine.userData.id === m.s.id) return;
    blocks.applyRemote(m.s);
  });
  net.on('o', (m) => placeObject(liftables[m.i], m.x, m.y, m.z, m.r));
  net.on('e', (m) => net.isGuest && combat.applyEnemies(m.a));
  net.on('boom', (m) => {
    if (!net.isGuest) return;
    const e = combat.enemies[m.i];
    if (!e) return;
    e.group.position.set(m.x, m.y, m.z);
    e.alive = true;
    combat.explode(e);
  });
  net.on('hit', (m) => {
    if (!net.isHost) return;
    const e = combat.enemies[m.i];
    if (!e || !e.alive || e.dying) return;
    const dir = new THREE.Vector3(...m.dir);
    combat.damageEnemy(e, m.dmg, dir, e.group.position.clone().setY(e.group.position.y + e.R), true);
  });
  net.on('start', () => net.isHost && combat.startWave());
  net.on('stones', (m) => net.isHost && (industry.factory.stones += m.n));
  net.on('w', (m) => {
    if (!net.isGuest) return;
    if (m.phase === 'wave' && combat.phase !== 'wave') toast(`Vague ${m.wave} : ils arrivent de la forêt !`);
    if (m.phase === 'prep' && combat.phase === 'wave') toast(`Vague ${combat.wave} repoussée !`);
    combat.phase = m.phase;
    combat.wave = m.wave;
    combat.netRemaining = m.n;
    while (crane.level < m.lvl && crane.raise()) {
      /* la grue monte d'un étage */
    }
  });

  function placeObject(o, x, y, z, r) {
    if (!o) return;
    o.position.set(x, y, z);
    o.rotation.y = r;
    o.userData.carried = false;
    o.updateMatrixWorld(true);
    o.userData.collider?.setFromObject(o);
  }

  // ---- Ce que j'envoie
  blocks.onSync = (b, gone) => net.send({ t: 'b', s: blocks.state(b, gone) });
  for (const v of vehicles) {
    v.onObjectLanded = (o) => {
      const i = liftables.indexOf(o);
      if (i >= 0) net.send({ t: 'o', i, x: o.position.x, y: o.position.y, z: o.position.z, r: o.rotation.y });
    };
  }
  let lastDriving = null;

  // À appeler à chaque image, juste après la mise à jour des engins
  function update(dt) {
    if (!net.online) return;
    const driving = getDriving();
    if (lastDriving && lastDriving !== driving) net.send({ t: 'vx', i: vehicles.indexOf(lastDriving) });
    lastDriving = driving;

    // les engins conduits par l'autre glissent vers leur dernière position connue
    for (const v of vehicles) {
      if (v === driving || !v.netPos || !(v.remoteUntil > performance.now())) continue;
      v.root.position.lerp(v.netPos, Math.min(1, dt * 10));
      if (v.load && v.netLoad) {
        const [x, y, z, r] = v.netLoad;
        v.load.position.set(x, y, z);
        v.load.rotation.set(0, r, 0);
      }
    }

    // l'autre joueur
    const targets = [];
    for (const o of others.values()) {
      const a = o.avatar;
      const before = a.position.clone();
      a.position.lerp(o.target, Math.min(1, dt * 12));
      a.rotation.y = o.yaw;
      a.visible = o.driving < 0;
      const speed = before.distanceTo(a.position) / Math.max(dt, 1e-3);
      o.walk += dt * speed * 2.5;
      const s = Math.sin(o.walk) * Math.min(1, speed / 2);
      a.userData.legs[0].rotation.x = s * 0.6;
      a.userData.legs[1].rotation.x = -s * 0.6;
      a.userData.arms[0].rotation.x = -s * 0.5;
      a.userData.arms[1].rotation.x = s * 0.5;
      if (o.driving < 0) targets.push(a.position);
    }
    combat.remoteTargets = targets;

    timer -= dt;
    if (timer <= 0) {
      timer = SEND_EVERY;
      const dir = camera.getWorldDirection(new THREE.Vector3());
      const p = player.position;
      net.send({ t: 'p', x: p.x, y: p.y, z: p.z, yaw: Math.atan2(dir.x, dir.z), d: driving ? vehicles.indexOf(driving) : -1 });
      if (driving) net.send({ t: 'v', i: vehicles.indexOf(driving), st: snapVehicle(driving) });
      if (net.isHost) {
        const a = [];
        combat.enemies.forEach((e, i) => {
          if (!e.alive) return;
          const q = e.group.position;
          a.push([i, +q.x.toFixed(2), +q.y.toFixed(2), +q.z.toFixed(2), Math.round(e.R * 100), e.dying ? 1 : 0]);
        });
        net.send({ t: 'e', a });
      }
    }
    if (net.isHost) {
      waveTimer -= dt;
      if (waveTimer <= 0 || combat.phase !== update.lastPhase) {
        waveTimer = 0.5;
        update.lastPhase = combat.phase;
        const n = combat.enemies.filter((e) => e.alive).length + combat.toSpawn;
        net.send({ t: 'w', phase: combat.phase, wave: combat.wave, n, lvl: crane.level });
      }
    }
  }

  // on ne monte pas dans un engin que l'autre conduit
  const isTaken = (v) => v.remoteUntil > performance.now();
  return { update, isTaken, others, exitVehicle };
}
