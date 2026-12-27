// Interface à l'écran : chrono, essai en cours, sous-titres d'É.V.A., aides, compteur de vitesse.
const $ = (id) => document.getElementById(id);
// petites icônes dessinées (traits jaunes)
const ICONS = {
  wheel: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><path d="M3.5 10h6M14.5 10h6M12 14v7"/>',
  brake: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6"/><circle cx="12" cy="16.5" r=".6"/>',
  horn: '<path d="M3 10v4h4l7 5V5L7 10z"/><path d="M17 9a4 4 0 0 1 0 6M19.5 6.5a8 8 0 0 1 0 11"/>',
  flip: '<path d="M4 12a8 8 0 0 1 14-5.3L20 9"/><path d="M20 4v5h-5"/><path d="M20 12a8 8 0 0 1-14 5.3L4 15"/><path d="M4 20v-5h5"/>',
  camera: '<rect x="3" y="7" width="18" height="13" rx="2"/><circle cx="12" cy="13.5" r="3.5"/><path d="M8 7l2-3h4l2 3"/>',
  door: '<path d="M14 4H6v16h8"/><path d="M11 12h10M17 8l4 4-4 4"/>',
  up: '<path d="M12 20V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 4v15M6 13l6 6 6-6"/>',
  tilt: '<path d="M5 19h14M7 19V8l10-3"/><path d="M15 3l3 2-2 3"/>',
  rotate: '<path d="M20 12a8 8 0 1 1-3-6.2"/><path d="M20 3v4h-4"/>',
  boom: '<path d="M4 20h6l10-14"/><path d="M18 6v8"/>',
  hook: '<path d="M12 3v8"/><path d="M12 11a4 4 0 1 1-4 4"/><path d="M8 15l-2-2"/>',
  legs: '<path d="M4 9h16M7 9l-3 9M17 9l3 9M2 18h5M17 18h5"/>',
  walk: '<circle cx="13" cy="4" r="2"/><path d="M10 21l2-7 3 3v4M12 14l-1-5 4 1 3 3M11 9l-4 3"/>',
  run: '<path d="M4 8h7M2 12h7M5 16h6"/><path d="M13 5l7 7-7 7"/>',
  jump: '<path d="M6 20h12"/><path d="M12 16V4M7 9l5-5 5 5"/>',
  push: '<rect x="11" y="8" width="10" height="9" rx="1.5"/><path d="M2 12h6M5 9l3 3-3 3"/>',
  hammer: '<path d="M4 20l9-9"/><path d="M10 5l4-2 7 7-2 4z"/>',
  pick: '<path d="M5 19L15 9"/><path d="M8 6c4-3 9-2 12 1-3-1-6-1-9 2"/>',
  lamp: '<path d="M9 3h6l2 7H7z"/><path d="M12 10v4"/><path d="M8 18l-2 3M16 18l2 3M12 17v4"/>',
};

export class Hud {
  constructor() {
    this.el = $('hud');
    this.msgT = 0;
  }
  show() { this.el.classList.remove('hidden'); }
  set(id, html) { const e = $(id); if (e && e._h !== html) { e.innerHTML = html; e._h = html; } }
  toggle(id, on) { $(id)?.classList.toggle('hidden', !on); }

  top(level, timer, cars, urgent) {
    this.set('lvl', level);
    this.set('timer', timer);
    this.set('cars', cars);
    $('timer').classList.toggle('urgent', !!urgent);
  }
  big(txt, color = '#fff', dur = 2.5, small = '') {
    this.set('big', `<div style="color:${color}">${txt}</div>${small ? `<small>${small}</small>` : ''}`);
    const e = $('big'); e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop');
    this.msgT = dur;
  }
  subtitle(txt) {
    this.set('sub-txt', txt);
    this.toggle('sub', !!txt);
  }
  prompt(txt) { this.set('prompt', txt); this.toggle('prompt', !!txt); }
  help(txt) { this.set('controls', txt); }
  // commandes en bas à droite : [touche, icône, texte]
  controls(list) {
    this.set('controls', list.map(([k, ic, t]) => `<div class="ctl">${ICONS[ic] ? `<svg viewBox="0 0 24 24">${ICONS[ic]}</svg>` : ''}<span>${t}</span>${k ? k.split('|').map((x) => `<kbd>${x}</kbd>`).join('') : ''}</div>`).join(''));
    this.onControls?.(list.map(([k, ic, t]) => [k, ic, t, ICONS[ic]]));
  }
  speed(kmh, pannes, gear = null, rpm = 0) {
    this.toggle('speedo', kmh != null);
    if (kmh != null) {
      const g = gear == null ? '' : gear < 0 ? 'R' : gear;
      const bar = rpm ? `<div class="rpm"><i style="width:${Math.min(100, (rpm / 7000) * 100).toFixed(0)}%" class="${rpm > 6300 ? 'hot' : ''}"></i></div>` : '';
      this.set('kmh', `${Math.round(kmh)}<small> km/h</small>${g !== '' ? `<span class="gear">${g}</span>` : ''}${bar}`);
    }
    this.set('pannes', pannes || '');
  }
  flash(strength = 1) { const e = $('flash'); e.style.transition = 'none'; e.style.opacity = strength; void e.offsetWidth; e.style.transition = 'opacity .6s'; e.style.opacity = 0; }
  hit() { const e = $('vignette'); e.style.transition = 'none'; e.style.opacity = 1; void e.offsetWidth; e.style.transition = 'opacity 1.2s'; e.style.opacity = 0; }
  wait(show, txt = '', isHost = false, code = '') {
    this.toggle('wait', show);
    if (!show) return;
    this.set('wait-txt', txt);
    this.set('wait-code', code ? `Code de la partie : <b>${code}</b>` : '');
    this.toggle('start', isHost);
  }
  blind(on, info = '') { this.toggle('blind', on); if (on) this.set('blind-info', info); }
  roster(list) { this.set('players', list); }
  // petit texte qui monte quand on fait un exploit (« TONNEAU +500 »)
  pop(txt, pts) {
    const box = $('pops'); if (!box) return;
    const e = document.createElement('div');
    e.className = 'pop' + (pts >= 400 ? ' big' : '');
    e.innerHTML = pts ? `${txt} <b>+${pts}</b>` : txt;
    box.appendChild(e);
    while (box.children.length > 6) box.firstChild.remove();
    setTimeout(() => e.remove(), 2600);
  }
  // la photo qui vient d'être prise, en petit (coin de l'écran)
  polaroid(img, name, tags = null) {
    const e = $('polaroid'); if (!e) return;
    const list = tags ? `<ul class="ptags">${tags.map(([t, v]) => `<li>${t}${v ? ` <b>+${v}</b>` : ''}</li>`).join('')}</ul>` : '';
    e.innerHTML = `<img src="${img}"><div>📸 ${String(name).replace(/[<>&]/g, '')}</div>${list}`;
    e.classList.remove('hidden', 'show'); void e.offsetWidth; e.classList.add('show');
    clearTimeout(this.polT); this.polT = setTimeout(() => e.classList.add('hidden'), tags ? 6000 : 4000);
  }
  // le clip de la prise, qui tourne en boucle sur l'écran des points
  replay(frames) {
    this.repFrames = frames && frames.length ? frames : null;
    clearInterval(this.repI);
    if (!this.repFrames) return;
    let k = 0;
    this.repI = setInterval(() => { const im = document.querySelector('#result .replay img'); if (im && this.repFrames) { im.src = this.repFrames[k % this.repFrames.length]; k++; } }, 250);
  }
  // viseur du caméraman
  viewfinder(on, zoom, done, practice = false) {
    this.toggle('viewfinder', on);
    if (!on) return;
    $('viewfinder').classList.toggle('zoom', !!zoom);
    $('viewfinder').classList.toggle('practice', !!practice);
    this.set('vf-info', done ? 'PHOTO PRISE ✔' : practice ? 'ENTRAÎNEMENT · <b>Clic gauche</b> photo d\'essai · <b>Clic droit</b> zoom · <b>F</b> poser l\'appareil' : zoom ? 'ZOOM · <b>Clic gauche</b> = PHOTO' : '<b>Clic droit</b> zoom · <b>Clic gauche</b> PHOTO (une seule !) · <b>F</b> poser');
  }
  // écran de fin de prise : la photo, ce qu'elle montre, les points, le verdict
  result(st, L, img, nLevels) {
    if (!st || !st.res) { this.toggle('result', false); return; }
    const r = st.res, ph = st.photo || { pts: 0, tags: [] };
    const fmtN = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const tags = (ph.tags || []).map(([t, v]) => `<li>${t}<span>${v ? '+' + fmtN(v) : ''}</span></li>`).join('');
    const unlock = r.unlock ? `<div class="unlock">🔓 Nouvel accessoire au hangar : <b>${({ rampe: 'Tremplin', huile: 'Tache d\'huile', glace: 'Plaque de glace', carton: 'Cartons', vrille: 'Tremplin vrille', baril: 'Baril explosif', nitro: 'Plaque nitro', grande: 'Méga-tremplin', trepied: 'Caméra sur pied' })[r.unlock] || r.unlock}</b></div>` : '';
    this.set('result', `<div class="box">
      <div class="photo">${img ? `<img src="${img}">` : '<div class="noimg">Pas de photo</div>'}<div class="cap">${ph.name || ''}</div>
        ${this.repFrames ? `<div class="replay"><img src="${this.repFrames[0]}"><span>▶ CLIP DE LA PRISE</span></div>` : ''}</div>
      <div class="side">
        <h2>${r.ok ? 'PRISE VALIDÉE !' : 'ON LA REFAIT'}</h2>
        <div class="line">Ce que montre la photo</div>
        <ul class="tags">${tags}</ul>
        <div class="line">Photo <b>${fmtN(r.pts)}</b></div>
        <div class="line ${r.goalOk ? 'ok' : ''}">${r.goalOk ? '✔' : '○'} Défi suggéré : ${L.goal.t} <b>${r.bonus ? '+' + fmtN(r.bonus) : ''}</b></div>
        <div class="total">${fmtN(r.total)} <small>pts</small></div>
        <div class="line ${r.total >= r.target ? 'ok' : 'ko'}">${r.total >= r.target ? '✔' : '✘'} Objectif : ${fmtN(r.target)} pts</div>
        ${unlock}
        <div class="next">${r.ok ? (st.lv + 1 < nLevels ? `Niveau suivant dans un instant…` : 'Dernier niveau réussi !') : 'On remet le décor et on recommence…'}</div>
      </div></div>`);
    this.toggle('result', true);
  }
  update(dt) {
    if (this.msgT > 0) { this.msgT -= dt; if (this.msgT <= 0) this.set('big', ''); }
  }
}
