// Ce qui s'affiche par-dessus le jeu : menu, objectifs, engins, aide, annonces.
import { dessinerArbre } from './arbre.ts';
import { achats, ARBRE, ARTICLES, bloque, ditDe, ouvertes, PHASES, prix, rangees, REMORQUES } from './boutique.ts';
import { type Ambiance, QUALITES } from './ambiance.ts';
import { eclaboussure } from './carnage.ts';
import { NIVEAUX } from './carte.ts';
import { MECA } from './deux.ts';
import { choixPouvoir } from './equipe.ts';
import { dessinerGivre } from './effets.ts';
import { aPart, CHATEAU, EN_CHANTIER } from './jeu.ts';
import { AMELIORATIONS, ENGINS, GENRES, NOMS, VOITURES } from './parc.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const AIDES = {
  voiture: `<kbd>ZQSD</kbd> conduire &nbsp;<kbd>Espace</kbd> ${CHATEAU ? '(maintenu en tournant) déraper, puis lâche : turbo &nbsp;<kbd>W</kbd> sauter &nbsp;<kbd>A</kbd> ou <kbd>clic gauche</kbd> pouvoir spécial, barre pleine' : 'frein à main'} &nbsp;<kbd>Maj</kbd> roquette &nbsp;<kbd>R</kbd> retour au départ`,
  grue: '<kbd>ZQSD</kbd> rouler &nbsp;<kbd>←→</kbd> tourner la flèche &nbsp;<kbd>↑↓</kbd> allonger &nbsp;<kbd>Espace</kbd> prendre ou poser une rampe &nbsp;<kbd>A</kbd><kbd>R</kbd> tourner la rampe',
  bull: '<kbd>ZQSD</kbd> pousser les blocs dans le trou &nbsp;<kbd>↑↓</kbd> lame &nbsp;<kbd>Maj</kbd> plus vite &nbsp;<kbd>R</kbd> retour au départ',
  belier: '<kbd>ZQSD</kbd> avancer (très lentement) &nbsp; fonce dans la porte : le tronc l’enfonce &nbsp;<kbd>R</kbd> retour au camp',
  pied: '<kbd>ZQSD</kbd> marcher et pousser &nbsp;<kbd>Clic</kbd> ou <kbd>F</kbd> coup de pelle (répare aussi une rampe cassée) &nbsp;<kbd>Maj</kbd> courir &nbsp;<kbd>Espace</kbd> sauter',
};
/** Où sont gardés les temps réussis : chaque jeu a les siens. */
const RECORDS = CHATEAU ? 'chateau-niveaux' : 'demolition-niveaux';
const texte = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export class Interface {
  private minuteur = 0;
  private dernier = new Map<string, string>();
  /** Le niveau où on joue. */
  private enCours = 0;
  /** Le niveau choisi au menu. */
  niveau = 0;
  constructor() {
    const nom = $<HTMLInputElement>('nom');
    try {
      nom.value = localStorage.getItem('demolition-nom') ?? '';
    } catch {
      // pas de stockage
    }
    const code = new URLSearchParams(location.search).get('code');
    if (code) $<HTMLInputElement>('code').value = code.toUpperCase();
    this.niveau = Math.min(NIVEAUX.filter((n) => !aPart(n.plan)).length - 1, Math.max(0, this.faits().findIndex((s) => !s)));
    if (CHATEAU) {
      document.querySelector('#boutique small')!.innerHTML = 'Clique, ou tape le numéro affiché (à plusieurs, on vote) &nbsp;<kbd>B</kbd> fermer';
      document.title = 'Le jeu du château';
      document.body.classList.add('chateau');
      for (const h of document.querySelectorAll('#menu h1, #loader h1')) h.textContent = 'Le jeu du château';
      document.querySelector('#menu p')!.textContent = 'Des petits niveaux, un château à faire tomber à la fin de chacun. Seul ou jusqu’à 6 : chacun a sa voiture.';
      const essai = Object.assign(document.createElement('button'), { className: 'doux', textContent: 'Simulateur de tours', onclick: () => (location.href = '?simulateur') });
      $('autres').parentElement!.after(Object.assign(document.createElement('div'), { className: 'rang' }));
      $('autres').parentElement!.nextElementSibling!.append(essai);
      document.querySelector('#boutique h2')!.innerHTML = 'Arbre de compétences<span id="mespoints"></span>';
      $('articles').after(Object.assign(document.createElement('div'), { id: 'detail' }));
      document.querySelector('#boutique p')!.textContent = 'Pousse les débris des tours dans le trou : un cube, un point.';
    }
    // L'ancien lien de « Spécial château », retiré : il mène au « Jeu du château »
    if (!CHATEAU && new URLSearchParams(location.search).get('niveau') === 'chateau') location.replace('../chateau/');
    this.liste('niveaux', this.niveau, (n) => (this.niveau = n));
    $('fermer').onclick = () => $('choix').classList.add('cache');
    dessinerGivre($<HTMLCanvasElement>('givre').getContext('2d')!, 1024, 576, 1000);
    $('autres').onclick = () => (location.href = '../');
  }
  /** Le réglage de l'image : trois boutons, et ce que change celui qui est choisi. */
  image(a: Ambiance): void {
    const montrer = () => {
      const b = $('qualites').querySelectorAll('button');
      b.forEach((x, k) => {
        x.classList.toggle('choisi', k === a.rang);
        x.setAttribute('aria-pressed', String(k === a.rang));
      });
      $('qualite').textContent = QUALITES[a.rang].dit;
    };
    $('qualites').replaceChildren(
      ...QUALITES.map(({ nom }, k) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'doux';
        b.textContent = nom;
        b.onclick = () => {
          a.choisir(k);
          montrer();
        };
        return b;
      }),
    );
    montrer();
  }
  /** Le menu : `jouer` rend une promesse, son échec s'affiche. */
  menu(jouer: (quoi: 'create' | 'join' | 'solo', nom: string, code: string) => Promise<void>, testerSon: () => Promise<string>): void {
    $('testson').onclick = async () => {
      $('son').textContent = 'Écoute…';
      $('son').textContent = await testerSon().catch((e: Error) => `Le son ne démarre pas : ${e.message}`);
    };
    $('menu').classList.remove('cache');
    const lancer = (quoi: 'create' | 'join' | 'solo') => async () => {
      const nom = $<HTMLInputElement>('nom').value.trim() || 'Joueur';
      const code = $<HTMLInputElement>('code').value.trim().toUpperCase();
      if (quoi === 'join' && code.length !== 4) return void ($('erreur').textContent = 'Le code fait 4 lettres.');
      try {
        localStorage.setItem('demolition-nom', nom);
      } catch {
        // pas de stockage
      }
      const boutons = document.querySelectorAll<HTMLButtonElement>('#menu button:not(.chantier)');
      boutons.forEach((b) => (b.disabled = true));
      $('erreur').textContent = quoi === 'solo' ? '' : 'Connexion…';
      try {
        await jouer(quoi, nom, code);
        this.jeu();
      } catch (e) {
        $('erreur').textContent = (e as Error).message;
      }
      boutons.forEach((b) => (b.disabled = false));
    };
    $('creer').onclick = lancer('create');
    $('rejoindre').onclick = lancer('join');
    $('solo').onclick = lancer('solo');
    $('code').onkeydown = (e) => {
      if (e.key === 'Enter') void lancer('join')();
    };
  }
  /** Le meilleur temps (s) de chaque niveau réussi sur cet ordinateur. */
  private faits(): (number | null)[] {
    try {
      const t = JSON.parse(localStorage.getItem(RECORDS) ?? '{}');
      return NIVEAUX.map((n) => t[n.nom] ?? null);
    } catch {
      return NIVEAUX.map(() => null);
    }
  }
  /** Niveau réussi : rend vrai si c'est un record. */
  reussi(n: number, s: number): boolean {
    const avant = this.faits()[n];
    if (avant !== null && avant <= s) return false;
    try {
      const t = Object.fromEntries(NIVEAUX.map((x, k) => [x.nom, k === n ? s : this.faits()[k]]).filter(([, v]) => v !== null));
      localStorage.setItem(RECORDS, JSON.stringify(t));
    } catch {
      // pas de stockage
    }
    return true;
  }
  private liste(ou: string, choisi: number, prendre: (n: number) => void): void {
    const faits = this.faits();
    $(ou).innerHTML = NIVEAUX.map((n, k) => `<button type="button" class="niveau${k === choisi ? ' pris' : ''}"><b>${n.plan?.arene ? '⚔️ ' : n.plan?.essai ? '🧪 ' : `${k + 1}. `}${n.nom}</b><small>${'★'.repeat(n.dur)}${'☆'.repeat(5 - n.dur)}${faits[k] === null ? '' : ` &nbsp;✓ ${Math.floor(faits[k]! / 60)}:${String(faits[k]! % 60).padStart(2, '0')}`}</small></button>`).join('') + (CHATEAU ? EN_CHANTIER.map((nom, k) => `<button type="button" class="niveau chantier" disabled><b>${NIVEAUX.filter((n) => !aPart(n.plan)).length + k + 1}. ${nom}</b><small>🚧 En cours de construction</small></button>`).join('') : '') + `<p>${NIVEAUX[choisi].but}</p>`;
    [...$(ou).querySelectorAll<HTMLElement>('.niveau:not(.chantier)')].forEach((b, k) => {
      b.onclick = () => {
        prendre(k);
        this.liste(ou, k, prendre);
      };
    });
  }
  /** (Hôte) Changer de niveau en pleine partie. */
  choisir(actuel: number, prendre: (n: number) => void): void {
    const ouvert = !$('choix').classList.toggle('cache');
    if (!ouvert) return;
    document.exitPointerLock?.();
    this.liste('niveaux2', actuel, (n) => {
      $('choix').classList.add('cache');
      (document.activeElement as HTMLElement | null)?.blur();
      prendre(n);
    });
  }
  jeu(): void {
    $('menu').classList.add('cache');
    $('hud').classList.remove('cache');
    (document.activeElement as HTMLElement | null)?.blur();
  }
  private mettre(id: string, html: string): void {
    if (this.dernier.get(id) === html) return;
    this.dernier.set(id, html);
    $(id).innerHTML = html;
  }
  but(debout: number, seuil: number, avales: number, objectif: number): void {
    $('jtour').style.width = `${debout * 100}%`;
    this.mettre('ttour', debout <= seuil ? 'démolie !' : `${Math.ceil(debout * 100)} %`);
    $('jtrou').style.width = `${Math.min(100, (100 * avales) / objectif)}%`;
    this.mettre('ttrou', `${avales.toLocaleString('fr')} / ${objectif.toLocaleString('fr')}`);
  }
  /** Au château : ce qu'il faut faire maintenant, la jauge qui va avec, la bannière et l'or (null : un autre niveau). */
  siege(q: { phase: number; bouton: 'moi' | 'passager' | 'personne' | null; boulet: number | null; mission: string; nom: string; part: number; dit: string; camp: number | null; or: number | null; etapes?: string[] } | null): void {
    $('mission').classList.toggle('cache', !q);
    $('lcamp').classList.toggle('cache', !q || q.camp === null);
    $('or').classList.toggle('cache', !q || q.or === null);
    $('ltrou').classList.toggle('cache', !!q);
    const b = q?.bouton ?? null;
    $('boum').classList.toggle('cache', !b);
    $('boum').classList.toggle('attend', b !== 'moi');
    if (b) {
      this.mettre('boum', b === 'moi' ? `<b>BOUM</b><small>${this.conduit ? 'Entrée' : 'Espace'}</small>` : `<b>BOUM</b><small>${b === 'passager' ? 'ton passager a le bouton' : 'il te faut un passager'}</small>`);
      $('boum').onclick = () => this.appuyer();
    }
    $('etapes').classList.toggle('cache', !q);
    $('boulet').classList.toggle('cache', !q || q.boulet === null || q.boulet > 26);
    if (!q) return this.mettre('ntour', 'Tour debout');
    this.mettre('etapes', (q.etapes ?? PHASES).map((_, k) => `<i class="${k + 1 < q.phase ? 'faite' : k + 1 === q.phase ? 'ici' : ''}">${k + 1 < q.phase ? '✓' : k + 1}</i>`).join(''));
    if (q.boulet !== null) this.mettre('boulet', `🔥 Le château vise la rampe : <b>${Math.ceil(q.boulet)} s</b> pour la déplacer`);
    this.mettre('mission', q.etapes ? q.mission : `Phase ${q.phase} : ${q.mission}`);
    this.mettre('ntour', q.nom);
    $('jtour').style.width = `${q.part * 100}%`;
    this.mettre('ttour', q.dit);
    $('jcamp').style.width = `${(q.camp ?? 1) * 100}%`;
    this.mettre('tcamp', `${Math.ceil((q.camp ?? 1) * 100)} %`);
    if (q.or === null) return;
    this.mettre('tor', q.or === Infinity ? '∞' : q.or.toLocaleString('fr'));
    if (!$('boutique').classList.contains('cache')) this.etal(q.or);
  }
  /** Une jauge prend un coup : elle saute et flashe. */
  touche(id: 'ltour' | 'lcamp' | 'or' | 'compteur'): void {
    const e = $(id);
    if (e.getAnimations().some((a) => (a.currentTime as number) < 200)) return;
    e.classList.remove('touche');
    void e.offsetWidth;
    e.classList.add('touche');
  }
  acheter: (k: number) => void = () => {};
  get boutique(): boolean {
    return !$('boutique').classList.contains('cache');
  }
  ouvrirBoutique(or: number, ouvre = !this.boutique): void {
    $('boutique').classList.toggle('cache', !ouvre);
    if (!ouvre) this.apercu(null);
    if (!ouvre) return;
    document.exitPointerLock?.();
    this.etal(or);
    if (CHATEAU) {
      document.querySelector('#boutique .pouvoirs')?.remove();
      document.querySelector('#boutique h2')!.after(choixPouvoir());
    }
  }
  /** L'arbre : une colonne par phase, les cases reliées ; fermée tant que sa phase n'est pas atteinte. */
  private etal(or: number): void {
    if (CHATEAU) this.mettre('mespoints', ARBRE.magasin ? (or === Infinity ? '∞ points' : `${or.toLocaleString('fr')} point${or > 1 ? 's' : ''}`) : '');
    const touches = ouvertes();
    const cle = `${achats}|${ARBRE.phase}|${ARBRE.magasin}|${ARTICLES.map((_, k) => (prix(k) ?? 1e9) <= or)}`;
    if (this.dernier.get('etal') === cle) return;
    this.dernier.set('etal', cle);
    // (Magasin encore fermé : il ne reste que le choix du pouvoir)
    $('articles').classList.toggle('cache', !ARBRE.magasin);
    if (CHATEAU) document.querySelector('#boutique > p')!.textContent = ARBRE.arene ? 'Écrase des ennemis, repousse des vagues, abats des tours : tout rapporte des points.' : ARBRE.magasin ? 'Pousse les débris des tours dans le trou : un cube, un point.' : NIVEAUX[this.enCours].plan?.trou ? 'Les articles arrivent quand la première tour est tombée.' : 'Rien à acheter dans ce niveau.';
    if (CHATEAU) {
      dessinerArbre($('articles'), or, (k) => this.acheter(k), (b, k) => this.apercu(b && ARTICLES[k].apercu ? b : null, ARTICLES[k]));
      return this.apercu(null);
    }
    $('articles').innerHTML =
      rangees()
        .map((cases, c) => {
          const p = c + 1;
          const etat = p < ARBRE.phase ? 'faite' : p === ARBRE.phase ? 'ici' : 'close';
          return `<section class="${CHATEAU ? '' : etat}">${CHATEAU ? `<h3>${c ? 'Tes pouvoirs, en mieux' : 'Pour l’équipe'}</h3>` : `<h3><i>${etat === 'faite' ? '✓' : etat === 'close' ? '🔒' : p}</i><span>Phase ${p}<small>${PHASES[c]}</small></span></h3>`}${cases
            .map((k) => {
              const [a, q, non] = [ARTICLES[k], prix(k), bloque(k)];
              const n = touches.indexOf(k) + 1;
              const genre = [a.apres !== undefined ? 'suite' : '', achats[k] ? 'prise' : '', non === 'plein' ? 'plein' : non ? 'fermee' : q! <= or ? 'peut' : ''].join(' ');
              const pas = a.sansFin ? '' : `<em>${a.prix.map((_, j) => `<u class="${j < achats[k] ? 'oui' : ''}"></u>`).join('')}</em>`;
              return `<button type="button" data-k="${k}" class="${genre}"><i>${non === 'phase' ? '🔒' : a.signe}</i><span><b>${a.nom}</b><small>${CHATEAU ? ditDe(k) : a.dit}</small>${pas}</span><strong>${n && !non ? `<kbd>${n}</kbd>` : ''}${non === 'plein' ? '✓' : non === 'phase' ? '' : q || 'gratuit'}</strong></button>`;
            })
            .join('')}</section>`;
        })
        .join('') + (CHATEAU ? '' : `<div class="roi ${ARBRE.phase === 5 ? 'ici' : ''}">👑 Phase 5 : le roi</div>`);
    [...$('articles').querySelectorAll<HTMLElement>('button')].forEach((b) => (b.onclick = () => (b.blur(), this.acheter(+b.dataset.k!))));
    for (const b of $('articles').querySelectorAll<HTMLElement>('button')) {
      const a = ARTICLES[+b.dataset.k!];
      if (a.apercu) (b.onpointerenter = () => this.apercu(b, a)), (b.onpointerleave = () => this.apercu(null));
    }
    this.apercu(null);
  }
  /** À côté de la case survolée : une scène en boucle qui montre à quoi ça sert, et une phrase. */
  private apercu(b: HTMLElement | null, a?: (typeof ARTICLES)[number]): void {
    const p = $('apercu');
    const film = p.querySelector('video')!;
    p.classList.toggle('cache', !b);
    if (!b || !a?.apercu) return film.pause();
    if (!film.src.endsWith(`/${a.apercu.film}.webm`)) film.src = `./apercus/${a.apercu.film}.webm`;
    film.currentTime = 0;
    void film.play().catch(() => {});
    p.querySelector('b')!.textContent = a.nom;
    p.querySelector('span')!.textContent = a.apercu.dit;
    const [r, w, h] = [b.getBoundingClientRect(), p.offsetWidth, p.offsetHeight];
    const droite = r.right + 14 + w < innerWidth;
    const cote = droite || r.left - 14 - w > 0;
    const x = droite ? r.right + 14 : cote ? r.left - 14 - w : (innerWidth - w) / 2;
    const y = cote ? r.top + r.height / 2 - h / 2 : r.bottom + 10 + h < innerHeight ? r.bottom + 10 : r.top - 10 - h;
    p.style.transform = `translate(${x}px,${Math.max(10, Math.min(innerHeight - h - 10, y))}px)`;
  }
  /** Les bandes noires, le temps d'une grosse cascade : on garde le volant. */
  cine(oui: boolean): void {
    $('cine').classList.toggle('la', oui);
  }
  appuyer: () => void = () => {};
  /** Des pièces volent jusqu'au compteur, depuis (x, y) de l'écran (0 à 1). */
  pieces(n: number, x: number, y: number): void {
    const la = $('or').getBoundingClientRect();
    for (let k = 0; k < Math.min(9, n); k++) {
      if (document.querySelectorAll('.piece').length > 40) return;
      const p = document.createElement('div');
      p.className = 'piece';
      document.body.append(p);
      const [a, b] = [x * innerWidth + (Math.random() - 0.5) * 90, y * innerHeight + (Math.random() - 0.5) * 60];
      const [c, d] = [la.left + 14, la.top + 14];
      p.animate([{ transform: `translate(${a}px,${b}px) scale(.3)` }, { transform: `translate(${a + (c - a) * 0.25}px,${b - 110 - Math.random() * 90}px) scale(1.2)`, offset: 0.35 }, { transform: `translate(${c}px,${d}px) scale(.7)` }], { duration: 650 + Math.random() * 300, delay: k * 45, easing: 'ease-in', fill: 'both' }).onfinish = () => {
        p.remove();
        this.touche('or');
      };
    }
  }
  confettis(): void {
    for (let k = 0; k < 150; k++) {
      const p = document.createElement('div');
      p.className = 'confetti';
      p.style.background = ['#ffcf3a', '#e8453a', '#4da3ff', '#5fdc7a', '#ff8ae2', '#fff'][k % 6];
      document.body.append(p);
      const [x, d] = [Math.random() * innerWidth, (Math.random() - 0.5) * 320];
      p.animate([{ transform: `translate(${x}px,-30px) rotate(0)` }, { transform: `translate(${x + d}px,${innerHeight + 40}px) rotate3d(1,.4,.7,${900 + Math.random() * 1400}deg)` }], { duration: 2600 + Math.random() * 2800, delay: Math.random() * 1500, fill: 'both' }).onfinish = () => p.remove();
    }
  }
  /** Ce que je sens dans ma voiture : le givre gagne l'écran par les bords, le feu l'éclaire en orange. */
  sens(gel: number, feu: number, t: number): void {
    $('givre').style.opacity = gel > 0.02 ? String(Math.min(0.85, gel)) : '0';
    $('givre').style.transform = `scale(${1.45 - 0.45 * Math.min(1, gel * 1.3)})`;
    $('braise').style.opacity = feu > 0 ? String(Math.min(1, feu) * (0.62 + 0.2 * Math.sin(t * 17) + 0.18 * Math.sin(t * 41))) : '0';
  }
  partie(code: string, joueurs: { name: string; online: boolean }[], niveau: number, hote: boolean, triche: boolean): void {
    this.enCours = niveau;
    const n = `<br><small>${aPart(NIVEAUX[niveau].plan) ? '' : `Niveau ${niveau + 1} : `}${NIVEAUX[niveau].nom}${hote ? '<br><kbd>N</kbd> changer de niveau' : ''}</small>${triche ? '<br><strong class="triche">★ ' + (CHATEAU ? 'Mode test' : 'Mode triche') + '</strong>' : ''}${CHATEAU && hote ? '<br><small><kbd>9</kbd> mode test</small>' : ''}`;
    const noms = joueurs.map((j) => texte(j.name) + (j.online ? '' : ' (déconnecté)')).join('<br>');
    this.mettre('partie', (code ? `Code <b>${texte(code)}</b><br>${noms}` : 'Partie solo') + n);
  }
  /** Les touches 1 à 9 changent d'engin (les essais, ou le mode triche). */
  touches = false;
  engins(moi: number, qui: string[][], la: (i: number) => boolean, numero: (i: number) => number): void {
    this.mettre('engins', [...NOMS, 'À pied'].map((n, i) => (la(i) ? `<div class="${i === Math.min(moi, ENGINS) ? 'moi' : ''}">${CHATEAU && !this.touches ? '' : `<kbd>${numero(i)}</kbd>`}${n}<small>${qui[i].map(texte).join(', ') || (i < ENGINS ? 'libre' : '')}</small></div>` : '')).join(''));
  }
  private conduit = false;
  aide(i: number, conduit: boolean): void {
    this.conduit = conduit;
    const commun = ' &nbsp;<kbd>E</kbd> ' + (i < ENGINS ? 'descendre' : 'monter') + ' &nbsp;<kbd>V</kbd> changer de vue' + ' &nbsp;<kbd>C</kbd> montrer un endroit &nbsp;<kbd>K</kbd> réglages du son &nbsp;<kbd>M</kbd> couper la musique &nbsp;<kbd>L</kbd> morceau suivant &nbsp;<kbd>G</kbd> 3, 2, 1 &nbsp;<kbd>T</kbd> lumière &nbsp;<kbd>O</kbd> image';
    this.mettre('aide', i < 0 ? CHATEAU ? 'Approche-toi d’un engin et appuie sur <kbd>E</kbd>' : 'Choisis un engin : <kbd>1</kbd> à <kbd>9</kbd>' : (conduit ? AIDES[GENRES[i]].replace(CHATEAU && !AMELIORATIONS.booster && !MECA.aspiration ? '<kbd>Maj</kbd> roquette &nbsp;' : '§', '').replace('roquette', AMELIORATIONS.booster || MECA.aspiration ? (CHATEAU ? 'nitro' : 'roquette') : 'roquette (à débloquer)') + (i < VOITURES && AMELIORATIONS.air ? ' &nbsp;<kbd>ZQSD</kbd> en l’air : propulseurs' : '') + (i < VOITURES && achats[REMORQUES] ? ' &nbsp;<kbd>F</kbd> remorque' + (CHATEAU ? ' &nbsp;<kbd>P</kbd> la rappeler au camp' : '') : '') + (i < VOITURES && MECA.chaine ? ' &nbsp;<kbd>X</kbd> chaîne' : '') + (i < VOITURES && !MECA.chaine && (AMELIORATIONS.lame || AMELIORATIONS.bombe || AMELIORATIONS.leurre) ? ' &nbsp;<kbd>X</kbd> équipement' : '') : 'Tu es passager. <kbd>1</kbd> à <kbd>9</kbd> pour changer d’engin') + commun);
  }
  compteur(html: string): void {
    this.mettre('compteur', html);
    $('compteur').classList.toggle('cache', !html);
  }
  images(t: string): void {
    this.mettre('images', t);
  }
  annoncer(t: string, ms = 2600): void {
    const a = $('annonce');
    a.textContent = t;
    a.style.opacity = '1';
    clearTimeout(this.minuteur);
    this.minuteur = window.setTimeout(() => (a.style.opacity = '0'), ms);
  }
  private gouttes: HTMLCanvasElement[] = [];
  /** Du sang sur le pare-brise (jamais en plein milieu : on doit voir la route) ; il coule et s'efface. */
  sang(force: number): void {
    const la = $('sang');
    if (!this.gouttes.length)
      this.gouttes = Array.from({ length: 5 }, () => {
        const c = eclaboussure(3);
        const x = c.getContext('2d')!;
        x.globalCompositeOperation = 'source-in';
        const g = x.createRadialGradient(128, 128, 10, 128, 128, 120);
        g.addColorStop(0, 'rgba(96,3,3,.9)');
        g.addColorStop(1, 'rgba(122,5,5,.78)');
        x.fillStyle = g;
        x.fillRect(0, 0, 256, 256);
        return c;
      });
    for (let k = 0; k < 3 + Math.round(6 * force) && la.childElementCount < 26; k++) {
      const m = this.gouttes[Math.floor(Math.random() * this.gouttes.length)];
      const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
      c.getContext('2d')!.drawImage(m, 0, 0);
      const a = Math.random() * Math.PI * 2;
      const r = 27 + Math.random() * 24;
      const t = 3 + Math.random() ** 2.5 * 17 * (0.5 + force);
      c.style.cssText = `width:${t}vmin;height:${t}vmin;left:calc(${50 + Math.cos(a) * r}% - ${t / 2}vmin);top:calc(${46 + Math.sin(a) * r}% - ${t / 2}vmin);rotate:${Math.random() * 360}deg;filter:blur(${t > 9 ? 1.5 : 0.6}px)`;
      la.append(c);
      c.animate([{ opacity: 0, translate: '0 0', scale: '.5' }, { opacity: 1, translate: '0 0', scale: '1', offset: 0.02 }, { opacity: 0.85, translate: '0 1.5vh', offset: 0.45 }, { opacity: 0, translate: '0 5vh' }], { duration: 2600 + Math.random() * 1800 }).onfinish = () => c.remove();
    }
  }
  gros(t: string): void {
    const g = $('gros');
    g.style.fontSize = t.length > 6 ? 'min(84px, 9vw)' : '';
    g.textContent = t;
    g.getAnimations().forEach((a) => a.cancel());
    g.animate([{ opacity: 1, transform: 'scale(1.4)' }, { opacity: 1, transform: 'scale(1)', offset: 0.3 }, { opacity: 0, transform: 'scale(.9)' }], { duration: 950 });
  }
  fin(bilan: string | null, hote: boolean, suivant?: () => void, perdu = false, dernier = false): void {
    $('fin').classList.toggle('cache', bilan === null);
    if (bilan === null) return;
    $('bilan').innerHTML = bilan + (hote ? '' : `<br>L’hôte ${perdu ? 'relance la partie' : 'lance le niveau suivant'}.`);
    $('titrefin').textContent = perdu ? 'Le camp est tombé !' : 'Niveau réussi !';
    $('suivant').textContent = perdu ? 'Recommencer' : dernier ? 'Rejouer le niveau 1' : 'Niveau suivant';
    $('suivant').classList.toggle('cache', !hote);
    $('suivant').onclick = () => suivant?.();
  }
}
