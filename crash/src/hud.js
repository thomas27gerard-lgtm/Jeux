// Interface à l'écran : chrono, essai en cours, sous-titres d'É.V.A., aides, compteur de vitesse.
const $ = (id) => document.getElementById(id);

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
  help(txt) { this.set('help', txt); }
  speed(kmh, pannes) {
    this.toggle('speedo', kmh != null);
    if (kmh != null) this.set('kmh', `${Math.round(kmh)}<small> km/h</small>`);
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
  roster(list) { this.set('players', list); }
  update(dt) {
    if (this.msgT > 0) { this.msgT -= dt; if (this.msgT <= 0) this.set('big', ''); }
  }
}
