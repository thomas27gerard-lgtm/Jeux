// État de la partie, séparé du rendu. Toutes les actions des joueurs passent par
// ici (marquer, tirer, impact) : pour le multijoueur, il suffira de les envoyer
// au serveur et de rejouer celles des autres joueurs avec les mêmes fonctions.

export const BLAST_RADIUS = 16; // m

export function createGame({ cannon, monster }) {
  const listeners = {};
  const state = { status: 'playing', shots: 0, marks: [] };
  const emit = (ev, data) => (listeners[ev] || []).forEach((f) => f(data));

  return {
    state,
    on(ev, f) { (listeners[ev] ||= []).push(f); },
    reset() { state.status = 'playing'; state.shots = 0; state.nest = false; state.marks = []; emit('marks', state.marks); },
    addMark(X, Y) {
      state.marks.push({ X, Y, time: performance.now() });
      if (state.marks.length > 6) state.marks.shift();
      emit('marks', state.marks);
    },
    fire() {
      if (state.status !== 'playing') return false;
      const ok = cannon.fire();
      if (ok) state.shots++;
      return ok;
    },
    onImpact(p) {
      if (monster.alive && monster.inNest) {
        const dn = Math.hypot(p.x - monster.nestPos.x, p.z - monster.nestPos.z);
        if (dn < BLAST_RADIUS) {
          monster.destroyNest();
          state.status = 'won'; state.nest = true; emit('end', true);
          return { hit: true, kill: true, nest: true, dist: dn };
        }
        return { hit: false, kill: false, dist: dn };
      }
      const dist = Math.hypot(p.x - monster.pos.x, p.z - monster.pos.z);
      const wasAlive = monster.alive;
      const hit = wasAlive && dist < BLAST_RADIUS;
      if (hit) monster.hit(1);
      const kill = hit && !monster.alive;
      if (kill) { state.status = 'won'; emit('end', true); }
      return { hit, kill, dist };
    },
    update() {
      if (state.status === 'playing' && monster.alive && monster.distToVillage() <= 0) {
        state.status = 'lost'; emit('end', false);
      }
    },
  };
}
