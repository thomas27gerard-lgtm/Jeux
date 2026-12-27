// Les autres bâtiments à démolir : la maison de briques, le château de glace, les tours jumelles. En cubes de 25 cm ;
// rouge : très solide, jaune : fragile.
import { Mat, type WorldBuilder } from './moteur/world.ts';

type Pose = (x: number, y: number, z: number, m: Mat, c?: number) => void;
/** Un objet centré en (cx, cy) (cubes), de demi-côté C : ses cubes se posent autour de (0, 0). */
function centre(w: WorldBuilder, cx: number, cy: number, C: number, haut: number, remplir: (put: Pose, chaque: (dx: number, dy: number, f: (x: number, y: number) => void) => void) => void): void {
  w.place(cx - C, cy - C, 2 * C, 2 * C, haut, (put0) =>
    remplir(
      (x, y, z, m, c) => put0(Math.floor(x + C), Math.floor(y + C), z, m, c),
      (dx, dy, f) => {
        for (let y = -dy + 0.5; y < dy; y++) for (let x = -dx + 0.5; x < dx; x++) f(x, y);
      },
    ),
  );
}

/** La maison de briques (12 x 10 m, cinq étages) : des briques, un toit à deux pentes, une cheminée. */
export function maison(w: WorldBuilder): void {
  const [X, Y, ETAGE, N] = [24, 21, 12, 5];
  const H = ETAGE * N;
  centre(w, 0, 0, 34, H + 26, (put, chaque) => {
    for (let z = 0; z < H; z++) {
      const k = z % ETAGE;
      const e = Math.floor(z / ETAGE);
      chaque(X, Y, (x, y) => {
        const [dx, dy] = [X - Math.abs(x), Y - Math.abs(y)];
        const d = Math.min(dx, dy);
        if (d >= 2) {
          if (k === 0) put(x, y, z, z ? Mat.Wood : Mat.Concrete, z ? 0xb08a5c : undefined);
          else if (Math.abs(Math.abs(x) - 11) < 1 && Math.abs(Math.abs(y) - 9) < 1) put(x, y, z, e === 2 ? Mat.Jaune : Mat.Rouge);
          else if (Math.abs(x) < 1 && Math.abs(y) > 6) put(x, y, z, Mat.Plaster, 0xefe6d4);
          return;
        }
        const a = dy <= dx ? x : y;
        const travee = ((((a + 5) % 10) + 10) % 10) - 5;
        const coin = Math.max(Math.abs(x) - X, Math.abs(y) - Y) > -2 && Math.min(dx, dy) < 2 && Math.max(dx, dy) < 3;
        const porte = e === 0 && Math.abs(a) < 2.5 && k > 0 && k < 9;
        if (porte) return;
        if (!coin && Math.abs(travee) < 3 && k >= 4 && k < 10) {
          if (d >= 1) put(x, y, z, (e * 7 + Math.floor((a + 45) / 10)) % 3 ? Mat.Glass : Mat.LitGlass);
          return;
        }
        // Le deuxième étage, là où arrive un saut, est fragile : des blocs jaunes entre les fenêtres
        if (e === 2 && k >= 4 && k < 10) return put(x, y, z, Mat.Jaune);
        put(x, y, z, k === 0 || k === ETAGE - 1 ? Mat.Trim : Mat.Brick, k === 0 || k === ETAGE - 1 ? 0xf1ead8 : (Math.floor(z / 2) + Math.floor((a + 60) / 3)) % 5 ? 0xb4573c : 0x9d4730);
      });
    }
    // Le plafond, puis le toit : deux pentes de tuiles et leurs pignons
    chaque(X, Y, (x, y) => put(x, y, H, Mat.Wood, 0xb08a5c));
    for (let k = 0; k < 19; k++) {
      const demi = Y + 2 - k * 1.4;
      if (demi < 0) break;
      chaque(X + 2, Y + 3, (x, y) => {
        const v = Math.abs(y);
        if (v > demi) return;
        if (v > demi - 2.8) put(x, y, H + 1 + k, Mat.Steel, k % 3 ? 0x8d3428 : 0x7a2b21);
        else if (Math.abs(x) < X && Math.abs(x) > X - 2) put(x, y, H + 1 + k, Mat.Plaster, 0xefe6d4);
      });
    }
    chaque(3, 3, (x, y) => {
      if (Math.max(Math.abs(x), Math.abs(y)) > 1.5) for (let z = H + 1; z < H + 24; z++) put(x + 14, y + 8, z, Mat.Brick, 0x8a4030);
    });
  });
}

/** Le château de glace : quatre tours rondes à toit pointu, des remparts à créneaux, un donjon au milieu. */
export function chateau(w: WorldBuilder): void {
  const [CLAIR, GLACE, BLEU, FONCE] = [0xeaf8ff, 0xb9e2f5, 0x7cc3ea, 0x2f6fae];
  const T = 34; // le milieu des tours
  const [MUR, TOUR, DONJON] = [32, 52, 92];
  const teinte = (x: number, y: number, z: number) => (Math.imul(Math.floor(z / 4) * 31 + Math.floor((x + y + 90) / 5) * 17, 2654435761) >>> 29 < 2 ? CLAIR : GLACE);
  centre(w, 0, 0, 44, DONJON + 40, (put, chaque) => {
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        chaque(9, 9, (x, y) => {
          const r = Math.hypot(x, y);
          for (let z = 0; z < TOUR; z++) {
            if (r > 8.6) break;
            const [px, py] = [sx * T + x, sy * T + y];
            if (r < 1.5) put(px, py, z, Mat.Rouge);
            else if (r > 6.4) {
              const meurtriere = z % 16 > 6 && z % 16 < 12 && (Math.abs(x) < 1 || Math.abs(y) < 1);
              if (!meurtriere) put(px, py, z, z > 28 && z < 36 ? Mat.Jaune : Mat.Plaster, z > 28 && z < 36 ? undefined : z % 16 === 15 ? BLEU : teinte(px, py, z));
            } else if (z % 16 === 15) put(px, py, z, Mat.Concrete, CLAIR);
          }
          for (let k = 0; k < 22; k++) {
            const R = 9 - k * 0.42;
            if (r < R && r > R - 2.4) put(sx * T + x, sy * T + y, TOUR + k, Mat.Steel, k % 5 ? FONCE : BLEU);
          }
        });
    // Les remparts, une porte en arche sur chaque face, un chemin de ronde
    chaque(T + 3, T + 3, (x, y) => {
      const d = Math.max(Math.abs(x), Math.abs(y));
      const a = Math.abs(x) > Math.abs(y) ? y : x;
      if (d < T - 2 || Math.hypot(Math.abs(x) - T, Math.abs(y) - T) <= 8.6) return;
      for (let z = 0; z < MUR; z++) {
        const porte = z < 12 ? Math.abs(a) < 8 : a * a + (z - 12) ** 2 < 64;
        if (!porte) put(x, y, z, z === MUR - 1 ? Mat.Trim : Mat.Plaster, z === MUR - 1 ? CLAIR : teinte(x, y, z));
      }
      if (d > T + 1 && ((Math.floor(a / 3) % 2) + 2) % 2) for (let z = MUR; z < MUR + 4; z++) put(x, y, z, Mat.Trim, CLAIR);
    });
    // Le donjon
    const D = 15;
    for (let z = 0; z < DONJON; z++) {
      const k = z % 14;
      const e = Math.floor(z / 14);
      chaque(D + 1, D + 1, (x, y) => {
        const d = D - Math.max(Math.abs(x), Math.abs(y));
        const a = Math.abs(x) > Math.abs(y) ? y : x;
        if (d < 0) return void (k === 0 && z && put(x, y, z, Mat.Trim, CLAIR));
        if (d >= 2) {
          if (k === 0) put(x, y, z, Mat.Concrete, CLAIR);
          else if (Math.abs(Math.abs(x) - 9) < 1 && Math.abs(Math.abs(y) - 9) < 1) put(x, y, z, Mat.Rouge);
          return;
        }
        const fen = Math.abs(Math.abs(a) - 6);
        if (e > 0 && k > 3 && k < 11 && fen < 2.5) {
          if (d >= 1) put(x, y, z, (e + (a > 0 ? 1 : 0)) % 3 ? Mat.Glass : Mat.LitGlass);
        } else if (e % 3 === 2 && k > 3 && k < 11) put(x, y, z, Mat.Jaune);
        else if (e === 0 && k > 0 && k < 10 && Math.abs(a) < 4) return;
        else put(x, y, z, Mat.Plaster, teinte(x, y, z));
      });
    }
    for (let k = 0; k < 34; k++)
      chaque(D + 2, D + 2, (x, y) => {
        const r = Math.max(Math.abs(x), Math.abs(y));
        const R = (D + 2) * (1 - k / 34) + 0.6;
        if (r < R && (r > R - 2.4 || k === 0)) put(x, y, DONJON + k, Mat.Steel, k % 6 ? FONCE : BLEU);
      });
  });
}

/** Une des deux tours jumelles, haute et fine : couchée, elle tombe sur sa sœur. */
export function jumelle(w: WorldBuilder, cy: number, teinte: number): void {
  const [D, ETAGE, N] = [18, 12, 12];
  const H = ETAGE * N;
  centre(w, 0, cy, D + 2, H + 32, (put, chaque) => {
    for (let z = 0; z < H; z++) {
      const k = z % ETAGE;
      const e = Math.floor(z / ETAGE);
      const fragile = e === 2 || e === 3;
      chaque(D + 1, D + 1, (x, y) => {
        const d = D - Math.max(Math.abs(x), Math.abs(y));
        const a = Math.abs(x) > Math.abs(y) ? y : x;
        if (d < 0) return void (k === 0 && z && put(x, y, z, Mat.Trim, teinte));
        if (d >= 2) {
          if (k === 0) put(x, y, z, Mat.Concrete);
          else if (Math.abs(Math.abs(x) - 10) < 1 && Math.abs(Math.abs(y) - 10) < 1) put(x, y, z, fragile ? Mat.Jaune : Mat.Rouge);
          return;
        }
        const pilier = ((Math.floor(a + 60) % 6) + 6) % 6 < 2 || Math.abs(a) > D - 3;
        if (k > 1 && k < 11 && !pilier) {
          if (d >= 1) put(x, y, z, (Math.imul(e * 13 + Math.floor((a + 60) / 6) * 7 + (Math.abs(x) > Math.abs(y) ? 5 : 0), 2654435761) >>> 28) < 4 ? Mat.LitGlass : Mat.Glass);
        } else if (fragile && k > 1 && k < 11) put(x, y, z, Mat.Jaune);
        else put(x, y, z, k <= 1 || k === 11 ? Mat.Trim : Mat.Plaster, k === 1 ? teinte : 0xe9edf2);
      });
    }
    chaque(D, D, (x, y) => {
      const d = D - Math.max(Math.abs(x), Math.abs(y));
      put(x, y, H, Mat.Concrete);
      if (d < 1) for (let z = 1; z < 4; z++) put(x, y, H + z, Mat.Trim, teinte);
      if (Math.max(Math.abs(x), Math.abs(y)) < 7) for (let z = 1; z < 7; z++) if (Math.max(Math.abs(x), Math.abs(y)) > 5 || z === 6) put(x, y, H + z, Mat.Steel, 0x6d7681);
      if (Math.max(Math.abs(x), Math.abs(y)) < 1) for (let z = 7; z < 30; z++) put(x, y, H + z, Mat.Steel, z % 6 < 3 ? 0xd02a20 : 0xf4f4f4);
    });
  });
}

/** Le manège : une tour ronde de fête foraine qui tourne. Un quart de ses étages est en blocs jaunes, le reste est blindé de rouge. */
export function manege(w: WorldBuilder): void {
  const [R, ETAGE, N] = [27, 12, 9];
  const [BLANC, TURQUOISE, OR, NUIT] = [0xfaf4e6, 0x1f9e9a, 0xe0a92e, 0x24386b];
  const H = ETAGE * N;
  centre(w, 0, 0, 36, H + 56, (put, chaque) => {
    chaque(35, 35, (x, y) => {
      const r = Math.hypot(x, y);
      const a = Math.atan2(y, x);
      // Le côté fragile regarde vers +x au départ
      const faible = Math.abs(a) < 0.8;
      const travee = ((a / (2 * Math.PI)) * 16 + 16) % 1;
      const pilier = travee < 0.26 || travee > 0.74;
      const rayure = Math.floor((a / (2 * Math.PI)) * 16 + 16) % 2;
      for (let z = 0; z < H; z++) {
        const [e, k] = [Math.floor(z / ETAGE), z % ETAGE];
        const visee = e >= 2 && e <= 5;
        if (r > R) {
          if (r < R + 1.5 && k === 0 && z) put(x, y, z, Mat.Trim, e % 2 ? OR : BLANC);
          continue;
        }
        if (r < R - 2) {
          if (k === 0) put(x, y, z, Mat.Concrete);
          else if (r < 3) put(x, y, z, Mat.Rouge);
          else if (r > 14 && r < 17 && Math.abs(travee - 0.5) < 0.2 && Math.floor((a / (2 * Math.PI)) * 16 + 16) % 4 === 1) put(x, y, z, visee && faible ? Mat.Jaune : Mat.Rouge);
          continue;
        }
        if (e === 0 && k > 0 && k < 10 && !pilier) continue;
        if (visee && k > 0 && k < 11) {
          if (faible) put(x, y, z, Mat.Jaune);
          else if (pilier) put(x, y, z, Mat.Rouge);
          else if (k < 4 || k > 9) put(x, y, z, Mat.Plaster, rayure ? TURQUOISE : BLANC);
          else if (r > R - 1) put(x, y, z, Mat.LitGlass);
          continue;
        }
        if (!pilier && k > 3 && k < 10) {
          if (r > R - 1) put(x, y, z, (e * 5 + rayure) % 3 ? Mat.Glass : Mat.LitGlass);
        } else put(x, y, z, Mat.Plaster, k === 11 ? OR : rayure ? TURQUOISE : BLANC);
      }
      // Le chapiteau rayé, sa boule dorée et son drapeau
      for (let k = 0; k < 34; k++) {
        const demi = 34 * (1 - k / 34) ** 1.35 + 0.8;
        if (r < demi && (r > demi - 2.6 || k === 0)) put(x, y, H + k, Mat.Steel, k < 3 ? OR : rayure ? TURQUOISE : BLANC);
      }
      if (r < 1.5) for (let k = 34; k < 50; k++) put(x, y, H + k, Mat.Steel, k < 38 ? OR : NUIT);
      if (y > 0 && y < 9 && Math.abs(x) < 1) for (let k = 44; k < 50; k++) put(x, y, H + k, Mat.Plaster, 0xffc400);
    });
  });
}
