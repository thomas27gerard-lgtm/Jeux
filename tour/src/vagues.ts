// Les vagues de « L'arène » : sans fin, de plus en plus grosses, et chacune avec un autre mélange d'ennemis.

export type Ennemi = 'archer' | 'porteur' | 'costaud' | 'cavalier' | 'char';
export interface Vague {
  nom: string;
  dit: string;
  qui: Partial<Record<Ennemi, number>>;
}
/** Le temps avant la première, et entre deux (s) ; ceux qui traînent n'empêchent pas la suivante : au bout de `traine` s, s'il en reste `peu` au plus. */
export const PAUSE = { premiere: 8, entre: 7, traine: 75, peu: 3 } as const;
/** Combien de chaque sorte sur le terrain en même temps : les autres attendent leur tour, et le jeu reste fluide. */
export const ENSEMBLE: Record<Ennemi, number> = { archer: 36, porteur: 30, costaud: 6, cavalier: 48, char: 8 };
/** Une vague ne dépasse jamais ce nombre d'ennemis, joueurs en plus compris. */
export const GROSSE = 180;

/** Le mode expert (essai.ts) : tout se multiplie ; `pause` en secondes ; `auto` : les vagues s'enchaînent. */
export interface Reglages {
  nombre: number;
  vie: number;
  degats: number;
  vitesse: number;
  pause: number;
  auto: boolean;
  /** Les dégâts du giga boost sur les tours (dans tous les niveaux). */
  boost: number;
}
export const NORMAL: Readonly<Reglages> = { nombre: 1, vie: 1, degats: 1, vitesse: 1, pause: PAUSE.entre, auto: true, boost: 1 };
/** Les réglages en cours, les mêmes chez tous. */
export const REGLAGE: Reglages = { ...NORMAL };
/** La vie d'un ennemi qui en a `n` d'habitude. */
export const viePour = (n: number): number => Math.max(1, Math.round(n * REGLAGE.vie));
/** Ce que rapporte chaque ennemi, une vague repoussée et une tour abattue : dans l'arène, c'est ce qui paie le magasin. */
export const GAIN = { archer: 25, porteur: 45, cavalier: 35, costaud: 200, char: 60, vague: 150, suite: 50, tour: 400 } as const;

/** Les cinq premières présentent chacune un ennemi. */
const DEBUT: Vague[] = [
  { nom: 'LES ARCHERS', dit: 'Des archers à pied : roule-leur dessus', qui: { archer: 10 } },
  { nom: 'LES CAVALIERS', dit: 'Ils foncent sur toi, en ligne', qui: { cavalier: 13 } },
  { nom: 'LES BOUCLIERS', dit: 'De face, ils t’arrêtent : prends-les de côté, ou en boost', qui: { porteur: 10, archer: 6 } },
  { nom: 'LES CHARRETTES', dit: 'Percute-les à pleine vitesse', qui: { char: 3, archer: 8 } },
  { nom: 'LE COSTAUD', dit: 'Il faut plusieurs chocs, et du boost : écarte-toi quand il lève sa massue', qui: { costaud: 2, porteur: 8, archer: 6 } },
];
/** Ensuite, ces mélanges reviennent, plus gros à chaque fois. */
const SUITE: Vague[] = [
  { nom: 'LA CHARGE', dit: 'Des cavaliers, couverts par des archers', qui: { cavalier: 18, archer: 12 } },
  { nom: 'LE MUR DE BOUCLIERS', dit: 'Contourne-les, ou traverse en boost', qui: { porteur: 20, char: 2, archer: 8 } },
  { nom: 'LES COSTAUDS', dit: 'Gèle-les, puis fonce', qui: { costaud: 4, archer: 14, cavalier: 8 } },
  { nom: 'LES CHARS', dit: 'Des charrettes et leur escorte', qui: { char: 5, cavalier: 18 } },
  { nom: 'TOUT LE MONDE', dit: 'Tous les ennemis à la fois', qui: { archer: 13, porteur: 11, cavalier: 13, char: 3, costaud: 2 } },
];
/** La vague `n` (la première : 1), pour `joueurs` joueurs. */
export function vague(n: number, joueurs = 1): Vague {
  const v = n <= DEBUT.length ? DEBUT[n - 1] : SUITE[(n - DEBUT.length - 1) % SUITE.length];
  const f = (1 + 0.18 * Math.max(0, n - DEBUT.length)) * (1 + 0.35 * (joueurs - 1)) * REGLAGE.nombre;
  // (Les gros se multiplient moins vite)
  const l = Object.entries(v.qui).map(([k, q]) => [k, Math.max(1, Math.round(q * (k === 'costaud' || k === 'char' ? 1 + (f - 1) * 0.5 : f)))] as const);
  const total = l.reduce((a, [, q]) => a + q, 0);
  const trop = Math.min(1, GROSSE / total);
  return { ...v, qui: Object.fromEntries(l.map(([k, q]) => [k, Math.max(1, Math.floor(q * trop))])) };
}
export const combien = (v: Vague): number => Object.values(v.qui).reduce((a, q) => a + q, 0);
