// Interface : chrono, barre de territoire, viseur + jauge d'encre, messages, minicarte, résultats.
import { TEAM_CSS, TEAM_NAMES } from './paint.js';

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.el = $('hud');
    this.timer = $('timer');
    this.barA = $('bar-a'); this.barB = $('bar-b');
    this.inkRing = $('ink-ring'); this.inkTxt = $('ink-low');
    this.cross = $('cross'); this.hitX = $('hitx');
    this.msg = $('msg'); this.feedEl = $('feed');
    this.vignette = $('vignette'); this.splatLayer = $('splats');
    this.weaponEl = $('weapon'); this.bombEl = $('bomb');
    this.respawnEl = $('respawn');
    this.waitEl = $('wait'); this.startBtn = $('start-round');
    this.results = $('results');
    this.mm = $('mm'); this.mmc = this.mm.getContext('2d');
    this.resultsShown = false;
    this.msgT = 0; this.hitT = 0; this.inkFlashT = 0;
    this.ringLen = 2 * Math.PI * 26;
    this.inkRing.style.strokeDasharray = `${this.ringLen}`;
  }
  show() { this.el.classList.remove('hidden'); }

  update(s) {
    // chrono
    const t = Math.max(0, s.state === 'play' ? s.left : s.state === 'count' ? 120 : s.state === 'end' ? 0 : 120);
    const m = Math.floor(Math.ceil(t) / 60), sec = Math.ceil(t) % 60;
    this.timer.textContent = s.state === 'wait' ? 'Échauffement' : `${m}:${String(sec).padStart(2, '0')}`;
    this.timer.classList.toggle('urgent', s.state === 'play' && t <= 10);
    // territoire (sans chiffres : on les découvre à la fin)
    const a = s.score.a, b = s.score.b, tot = Math.max(0.0001, a + b);
    const fill = Math.min(1, (a + b) * 1.4);
    this.barA.style.width = `${(a / tot) * fill * 100}%`;
    this.barB.style.width = `${(b / tot) * fill * 100}%`;
    // encre
    this.inkRing.style.strokeDashoffset = `${this.ringLen * (1 - s.ink)}`;
    this.inkRing.style.stroke = TEAM_CSS[s.team];
    this.inkTxt.classList.toggle('show', s.ink < 0.2 || this.inkFlashT > 0);
    this.inkFlashT = Math.max(0, this.inkFlashT - 1 / 60);
    $('ink-wrap').classList.toggle('dim', s.ink > 0.99 && !s.submerged);
    this.cross.classList.toggle('enemy', !!s.onEnemy);
    this.cross.classList.toggle('hidden', s.state === 'end' || !s.alive);
    this.cross.style.setProperty('--team', TEAM_CSS[s.team]);
    // vie
    this.vignette.style.opacity = s.alive ? Math.max(0, (70 - s.hp) / 70) * 0.9 : 0;
    // arme
    this.weaponEl.innerHTML = `<b class="${s.weapon === 'pistol' ? 'on' : ''}">1 · Pistolet</b><b class="${s.weapon === 'roller' ? 'on' : ''}">2 · Rouleau</b>`;
    this.bombEl.classList.toggle('ready', s.ink >= 0.55);
    // réapparition
    this.respawnEl.classList.toggle('hidden', s.alive || s.state === 'end');
    if (!s.alive) this.respawnEl.textContent = `Retour dans ${Math.max(0, Math.ceil(s.respawn))}…`;
    // échauffement (en ligne)
    this.waitEl.classList.toggle('hidden', s.state !== 'wait');
    if (s.state === 'wait') {
      this.startBtn.classList.toggle('hidden', !s.host);
      $('wait-txt').textContent = s.host
        ? (s.players < 2 ? 'En attente d’un autre joueur… (tu peux déjà t’entraîner)' : 'Tout le monde est là !')
        : 'L’hôte va lancer la manche…';
    }
    // messages
    this.msgT -= 1 / 60;
    if (this.msgT <= 0) this.msg.classList.remove('show');
    this.hitT -= 1 / 60;
    if (this.hitT <= 0) this.hitX.classList.remove('show');
  }

  message(text, color = '#fff', dur = 1.5, big = false) {
    this.msg.textContent = text;
    this.msg.style.color = color;
    this.msg.classList.toggle('big', big);
    this.msg.classList.remove('show'); void this.msg.offsetWidth; this.msg.classList.add('show');
    this.msgT = dur;
  }
  hitMarker() { this.hitX.classList.remove('show'); void this.hitX.offsetWidth; this.hitX.classList.add('show'); this.hitT = 0.25; }
  flashInk() { this.inkFlashT = 0.6; }
  feed(text, color) {
    const d = document.createElement('div');
    d.textContent = text; d.style.borderColor = '#' + color.getHexString();
    this.feedEl.prepend(d);
    setTimeout(() => d.remove(), 5000);
    while (this.feedEl.children.length > 5) this.feedEl.lastChild.remove();
  }
  // éclaboussures d'encre ennemie sur l'écran
  hurt(color) {
    const css = '#' + color.getHexString();
    for (let i = 0; i < 3; i++) {
      const s = document.createElement('div');
      s.className = 'screen-splat';
      const side = Math.random() < 0.5;
      s.style.left = `${side ? Math.random() * 25 : 70 + Math.random() * 25}%`;
      s.style.top = `${Math.random() * 80}%`;
      const size = 90 + Math.random() * 140;
      s.style.width = s.style.height = `${size}px`;
      s.style.background = css;
      s.style.borderRadius = `${40 + Math.random() * 20}% ${50 + Math.random() * 20}% ${40 + Math.random() * 30}% ${55 + Math.random() * 20}%`;
      this.splatLayer.appendChild(s);
      setTimeout(() => s.remove(), 1300);
    }
  }

  minimapRect(x, y, w, h, me, chars, HX, HZ) {
    if (x == null) { this.mm.style.display = 'none'; return; }
    const mm = this.mm, g = this.mmc;
    mm.style.display = 'block';
    if (mm.width !== w || mm.height !== h) { mm.width = w; mm.height = h; }
    mm.style.left = `${x}px`; mm.style.top = `${y}px`;
    g.clearRect(0, 0, w, h);
    const flip = me.team === 1 ? -1 : 1;
    const toS = (p) => [((p.x * flip + HX) / (2 * HX)) * w, ((p.z * flip + HZ) / (2 * HZ)) * h];
    for (const c of chars.values()) {
      if (!c.alive) continue;
      if (c.team !== me.team) continue; // les adversaires ne sont pas montrés
      const [sx, sy] = toS(c.pos);
      g.save(); g.translate(sx, sy);
      g.rotate(Math.atan2(Math.sin(c.yaw) * flip, -Math.cos(c.yaw) * flip));
      g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 6); g.lineTo(0, 3); g.lineTo(-6, 6); g.closePath();
      g.fillStyle = c === me ? '#fff' : TEAM_CSS[c.team];
      g.strokeStyle = '#000'; g.lineWidth = 2; g.stroke(); g.fill();
      g.restore();
    }
  }

  showResults(res, myTeam, canReplay, chars) {
    this.resultsShown = true;
    const r = this.results;
    r.classList.remove('hidden');
    const a = res.a * 100, b = res.b * 100;
    const win = Math.abs(a - b) < 0.05 ? -1 : a > b ? 0 : 1;
    const title = $('res-title');
    title.textContent = win === -1 ? 'ÉGALITÉ !' : win === myTeam ? 'VICTOIRE !' : 'DÉFAITE…';
    title.style.color = win === -1 ? '#fff' : TEAM_CSS[win];
    $('res-sub').textContent = win === -1 ? '' : `L’équipe ${TEAM_NAMES[win]} a le plus peint !`;
    const ra = $('res-a'), rb = $('res-b'), na = $('res-na'), nb = $('res-nb');
    ra.style.width = rb.style.width = '0%';
    na.textContent = nb.textContent = '0,0 %';
    const t0 = performance.now();
    const anim = () => {
      const k = Math.min(1, (performance.now() - t0) / 2200);
      const e = 1 - (1 - k) ** 3;
      ra.style.width = `${a * e}%`; rb.style.width = `${b * e}%`;
      na.textContent = `${(a * e).toFixed(1).replace('.', ',')} %`;
      nb.textContent = `${(b * e).toFixed(1).replace('.', ',')} %`;
      if (k < 1) requestAnimationFrame(anim);
      else { r.classList.add('done'); }
    };
    r.classList.remove('done');
    requestAnimationFrame(anim);
    // joueurs
    const rows = [...chars.values()].map((c) => `<tr style="color:${TEAM_CSS[c.team]}"><td>${esc(c.isMe ? c.name + ' (toi)' : c.name)}</td><td>${c.stats?.splats ?? 0}</td><td>${c.stats?.deaths ?? 0}</td></tr>`).join('');
    $('res-table').innerHTML = `<tr><th></th><th>Barbouillés</th><th>Tombé</th></tr>${rows}`;
    $('replay').classList.toggle('hidden', !canReplay);
    $('res-wait').classList.toggle('hidden', canReplay);
    document.exitPointerLock?.();
  }
  hideResults() { this.resultsShown = false; this.results.classList.add('hidden'); }
}

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
