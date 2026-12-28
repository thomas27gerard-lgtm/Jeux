// Les voitures conduites par le jeu : un copain de route, pour essayer seul ce qui se fait à deux. L'hôte les conduit.
import { REPOS, type Commandes } from './parc.ts';
import type { Voiture } from './conduite.ts';

/** Leur numéro de « joueur » commence là : 1000 + l'engin conduit. */
export const ROBOT = 1000;
export const estRobot = (id: number) => id >= ROBOT;
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const borne = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Rouler vers (x, y) à cette allure (m/s). */
export function vers(c: Voiture, x: number, y: number, vite: number): Commandes {
  const ecart = angle(Math.atan2(y - c.position.y, x - c.position.x) - c.heading);
  const v = c.speed;
  const veut = Math.abs(ecart) > 1.2 ? Math.min(vite, 9) : vite;
  return { ...REPOS, gaz: v < veut - 0.5 ? 1 : v > veut + 3 ? -1 : 0, tourne: borne(ecart * 2.4, -1, 1), frein: vite < 0.5 && Math.abs(v) < 4 };
}
/** Rouler à côté de `chef`, du côté `cote` (1 : à sa gauche), à `ecart` m. */
export function aCote(c: Voiture, chef: Voiture, cote: number, ecart: number): Commandes {
  const [cs, sn] = [Math.cos(chef.heading), Math.sin(chef.heading)];
  const v = Math.max(0, chef.speed);
  const [dx, dy] = [chef.position.x - c.position.x, chef.position.y - c.position.y];
  const retard = dx * cs + dy * sn;
  // (Loin : il revient d'abord près de lui)
  const devant = retard > 25 ? 0 : 7 + v * 0.5;
  return vers(c, chef.position.x + cs * devant - sn * cote * ecart, chef.position.y + sn * devant + cs * cote * ecart, v < 1.5 && Math.abs(retard) < 5 ? 0 : borne(v + retard * 0.9, 0, 55));
}
