// Un petit robot adversaire pour s'entraîner seul : il peint les zones libres,
// tire sur toi s'il te voit, recharge en plongeant dans son encre et lance parfois une bombe.
import * as THREE from 'three';
import { HALF_X, HALF_Z } from './level.js';

export function botInput(bot, game, dt) {
  const ai = (bot.ai ||= { target: null, retarget: 0, stuck: 0, sweep: Math.random() * 6, bombT: 4 + Math.random() * 4, refill: 0, wasFire: false });
  const me = game.me;
  ai.retarget -= dt; ai.bombT -= dt; ai.sweep += dt;

  // choisir un endroit à peindre
  if (!ai.target || ai.retarget <= 0 || bot.pos.distanceTo(ai.target) < 2) {
    let best = null, bestScore = -1;
    for (let i = 0; i < 10; i++) {
      const p = new THREE.Vector3((Math.random() * 2 - 1) * (HALF_X - 2), 0, (Math.random() * 2 - 1) * (HALF_Z - 2));
      const gr = game.level.groundAt(p.x, p.z, 10);
      p.y = gr.y;
      const owner = game.paint.teamAt(gr.face, p);
      const d = p.distanceTo(bot.pos);
      const s = (owner === bot.team + 1 ? 0 : owner === 0 ? 2 : 3) + Math.random() - d * 0.03;
      if (s > bestScore) { bestScore = s; best = p; }
    }
    ai.target = best; ai.retarget = 4 + Math.random() * 3;
  }

  const input = { mx: 0, mz: 1, jumpPressed: false, dive: false, fire: false, firePressed: false, bombPressed: false, aim: null };
  let face = Math.atan2(ai.target.x - bot.pos.x, ai.target.z - bot.pos.z);

  // l'adversaire est-il proche et visible ?
  let enemy = null;
  if (me.alive && me.invuln <= 0) {
    const d = me.pos.distanceTo(bot.pos);
    if (d < 17) {
      const seen = !game.level.segmentHit(bot.pos.clone().setY(bot.pos.y + 1), me.center());
      if (seen && !(me.submerged && me.speed < 3 && d > 6)) enemy = me;
    }
  }

  if (bot.ink < 0.12 || ai.refill > 0) {
    // recharge : plonger dans son encre
    if (ai.refill <= 0) ai.refill = 2.2;
    ai.refill -= dt;
    input.dive = true;
    if (bot.groundTeam === bot.team + 1) input.mz = 0.3;
  } else if (enemy) {
    const c = enemy.center();
    const lead = enemy.vel.clone().multiplyScalar(c.distanceTo(bot.pos) / 27);
    const aim = c.add(lead);
    aim.x += (Math.random() - 0.5) * 2.2; aim.z += (Math.random() - 0.5) * 2.2; aim.y += (Math.random() - 0.5) * 0.8;
    face = Math.atan2(aim.x - bot.pos.x, aim.z - bot.pos.z);
    input.aim = aim;
    input.fire = true;
    input.mz = 0.4; input.mx = Math.sin(ai.sweep * 1.7) > 0 ? 1 : -1;
    if (ai.bombT <= 0 && bot.ink > 0.7 && enemy.pos.distanceTo(bot.pos) > 6) { input.bombPressed = true; input.fire = false; ai.bombT = 9 + Math.random() * 5; }
  } else {
    // peindre devant soi en balayant
    const ahead = 4 + Math.sin(ai.sweep * 0.7) * 2;
    const side = Math.sin(ai.sweep * 2.3) * 2.5;
    const f = new THREE.Vector3(Math.sin(face), 0, Math.cos(face));
    const r = new THREE.Vector3(-Math.cos(face), 0, Math.sin(face));
    input.aim = bot.pos.clone().addScaledVector(f, ahead).addScaledVector(r, side);
    input.fire = true;
    if (ai.bombT <= 0 && bot.ink > 0.9) { input.aim.addScaledVector(f, 6); input.bombPressed = true; input.fire = false; ai.bombT = 8 + Math.random() * 6; }
    // traverser son encre en nageant
    if (bot.groundTeam === bot.team + 1 && bot.ink < 0.5) { input.fire = false; input.dive = true; }
  }

  // tourner doucement
  let dy = face - bot.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  bot.yaw += dy * Math.min(1, dt * 7);
  if (input.aim) {
    const d = input.aim.clone().sub(bot.pos);
    bot.pitch = Math.atan2(d.y - 0.7, Math.hypot(d.x, d.z));
  }

  // coincé ?
  if (bot.speed < 1 && (input.mz || input.mx)) ai.stuck += dt; else ai.stuck = Math.max(0, ai.stuck - dt);
  if (ai.stuck > 0.6) { input.jumpPressed = true; }
  if (ai.stuck > 1.5) { ai.retarget = 0; ai.stuck = 0; }

  input.firePressed = input.fire && !ai.wasFire;
  ai.wasFire = input.fire;
  return input;
}
