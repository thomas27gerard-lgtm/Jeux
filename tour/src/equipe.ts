// Ce qui se fait ensemble, à l'écran : la salle d'attente avant le départ, les votes du magasin, la carte de ce qu'on
// vient d'acheter, le volume, et les chiffres de la partie à la fin.
import { nomDe } from './arbre.ts';
import { achats, ARTICLES, ditDe } from './boutique.ts';
import { choisirPouvoir, DEBLOQUES, pouvoir, POUVOIRS } from './combo.ts';
import { CHATEAU } from './jeu.ts';
import { COMPTES, type Compte, type Ligne } from './stats.ts';
import { REFLEXION } from './votes.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const texte = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** La couleur de chaque joueur, celle de sa première voiture. */
export const COULEURS_JOUEURS = ['#ff5a4f', '#4f9dff', '#4fd074', '#b57bff', '#ffa63d', '#f2f2f5'];
export const couleurDe = (slot: number) => COULEURS_JOUEURS[slot % COULEURS_JOUEURS.length];

interface Present {
  name: string;
  slot: number;
  online: boolean;
  id: number;
}
/** Les trois pouvoirs, chacun pour soi : dans la salle d'attente et en haut du menu B. */
export function choixPouvoir(): HTMLElement {
  const l = document.createElement('div');
  l.className = 'pouvoirs';
  l.innerHTML = '<p>Ton pouvoir spécial, quand la barre du combo est pleine :</p>' + POUVOIRS.map((p) => `<button type="button" title="${p.dit}"><i>${p.signe}</i>${p.nom}</button>`).join('') + '<small></small>';
  const montrer = () => {
    l.querySelectorAll('button').forEach((b, k) => (b.classList.toggle('pris', k === pouvoir()), b.classList.toggle('ferme', !DEBLOQUES[k])));
    l.querySelector('small')!.textContent = POUVOIRS[pouvoir()].dit;
  };
  l.querySelectorAll('button').forEach((b, k) => (b.onclick = () => (b.blur(), DEBLOQUES[k] ? (choisirPouvoir(k), montrer()) : (l.querySelector('small')!.textContent = `${POUVOIRS[k].nom} : à débloquer au magasin (touche B)`))));
  montrer();
  return l;
}
/** La salle d'attente : le code à donner, qui est là, et le bouton de l'hôte. `null` : la partie a commencé. */
export function salon(q: { code: string; joueurs: Present[]; hote: number; moi: number; niveau: string; go: () => void } | null): void {
  const s = $('salon');
  s.classList.toggle('cache', !q);
  document.body.classList.toggle('attente', !!q);
  if (!q) return;
  const la = q.joueurs.filter((j) => j.online);
  s.innerHTML = `<h2>${texte(q.niveau)}</h2><p>Donne ce code à tes amis</p><b class="code">${texte(q.code)}</b><ul>${la
    .map((j) => `<li style="--c:${couleurDe(j.slot)}">${texte(j.name)}${j.id === q.hote ? '<small>hôte</small>' : ''}</li>`)
    .join('')}</ul>${q.moi === q.hote ? `<button type="button" id="go">GO ! ${la.length > 1 ? `On est ${la.length}` : 'Partir seul'}</button><p>La partie commence pour tout le monde quand tu appuies.</p>` : '<p class="patiente">L’hôte lance la partie quand tout le monde est là.</p>'}`;
  if (CHATEAU) s.querySelector('ul')!.after(choixPouvoir());
  const b = document.getElementById('go');
  if (b) b.onclick = () => (b.blur(), q.go());
}

/** Qui vote quoi, sur les cases du magasin. `reste` : avant l'achat (s), -1 sans majorité. */
export function votes(l: { nom: string; slot: number; k: number }[], gagnant: number, combien: number): void {
  for (const b of document.querySelectorAll<HTMLElement>('#articles button')) {
    const k = +b.dataset.k!;
    const pour = l.filter((v) => v.k === k);
    let z = b.querySelector<HTMLElement>('.votants');
    if (!z) b.append((z = Object.assign(document.createElement('div'), { className: 'votants' })));
    const html = pour.map((v) => `<span style="--c:${couleurDe(v.slot)}">${texte(v.nom)}</span>`).join('') + (k === gagnant ? `<i style="animation-duration:${REFLEXION}s"></i>` : '');
    if (z.dataset.vu !== html) (z.dataset.vu = html), (z.innerHTML = html);
    b.classList.toggle('gagne', k === gagnant);
  }
  const d = $('depouille');
  const t = combien < 2 ? '' : gagnant >= 0 ? `Majorité pour ${CHATEAU ? nomDe(gagnant, achats[gagnant]) : ARTICLES[gagnant].nom} : achat dans un instant` : l.length ? `${l.length} vote${l.length > 1 ? 's' : ''} sur ${combien}. Il en faut plus de la moitié pour le même article` : 'Chacun vote en cliquant sur un article';
  if (d.textContent !== t) d.textContent = t;
}

let minuteur = 0;
/** Ce qu'on vient d'acheter, en grand, chez tout le monde en même temps. */
export function achat(k: number, par: string): void {
  const a = ARTICLES[k];
  const e = $('achat');
  e.innerHTML = `<i>${a.signe}</i><b>${CHATEAU ? nomDe(k, achats[k] - 1) : a.nom}</b><span>${ditDe(k, achats[k] - 1)}</span>${par ? `<small>${texte(par)}</small>` : ''}`;
  e.classList.remove('cache', 'la');
  void e.offsetWidth;
  e.classList.add('la');
  clearTimeout(minuteur);
  minuteur = window.setTimeout(() => e.classList.add('cache'), 3400);
}

const VOLUMES = 'chateau-volumes';
/** Les deux réglages du volume, gardés sur cet ordinateur (0 à 1). */
export const volumes = { sons: 1, musique: 1 };
/** Ouvre ou ferme les réglages du son en jeu (à pied, la souris est rendue pour les attraper). */
export function ouvrirVolume(): void {
  if ($('volume').classList.toggle('ouvert')) document.exitPointerLock?.();
}
export function reglerVolume(change: (touche?: keyof typeof volumes) => void): void {
  try {
    Object.assign(volumes, JSON.parse(localStorage.getItem(VOLUMES) ?? '{}'));
  } catch {
    // pas de stockage
  }
  const barres = document.querySelectorAll<HTMLInputElement>('[data-volume]');
  for (const b of barres) {
    const q = b.dataset.volume as keyof typeof volumes;
    b.value = String(Math.round(volumes[q] * 100));
    b.oninput = () => {
      volumes[q] = +b.value / 100;
      for (const o of barres) if (o.dataset.volume === q) o.value = b.value;
      try {
        localStorage.setItem(VOLUMES, JSON.stringify(volumes));
      } catch {
        // pas de stockage
      }
      change(q);
    };
    // (Les flèches restent à la voiture)
    b.onchange = () => b.blur();
  }
  $('hautparleur').onclick = () => {
    ouvrirVolume();
    $('hautparleur').blur();
  };
  change();
}

const beau = (n: number | undefined) => Math.round(n ?? 0).toLocaleString('fr');
/** Le tableau de la fin : une ligne par joueur, et l'équipe. Le meilleur de chaque colonne est en or. */
export function tableau(q: { lignes: Ligne[]; total: Partial<Record<Compte, number>> } | undefined): string {
  if (!q?.lignes.length) return '';
  const gagne = (c: Compte) => (c === 'pertes' || q.lignes.length < 2 ? -1 : Math.max(1, ...q.lignes.map((l) => l.n[c] ?? 0)));
  return `<table class="stats"><thead><tr><th></th>${COMPTES.map(([, s, dit]) => `<th><i>${s}</i>${dit}</th>`).join('')}</tr></thead><tbody>${q.lignes
    .map((l) => `<tr><th style="--c:${couleurDe(l.slot)}">${texte(l.nom)}</th>${COMPTES.map(([c]) => `<td class="${(l.n[c] ?? 0) === gagne(c) ? 'or' : ''}">${beau(l.n[c])}</td>`).join('')}</tr>`)
    .join('')}</tbody>${q.lignes.length > 1 ? `<tfoot><tr><th>L’équipe</th>${COMPTES.map(([c]) => `<td>${beau(q.total[c])}</td>`).join('')}</tr></tfoot>` : ''}</table>`;
}
