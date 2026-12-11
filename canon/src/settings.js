// Menu des réglages (Échap ou bouton ⚙). Les choix sont gardés dans le navigateur.
const KEY = 'canon-settings';
export const settings = Object.assign(
  { quality: 'moyen', sens: 1, invertY: false, master: 0.8, music: 0.6, voice: 1, cinema: true },
  JSON.parse(localStorage.getItem(KEY) || '{}'),
);

export function createSettingsMenu(onChange) {
  const el = document.createElement('div'); el.id = 'settings'; el.className = 'hidden';
  el.innerHTML = `
    <div class="panel">
      <h2>Réglages</h2>
      <label>Qualité graphique
        <select id="st-quality"><option value="bas">Basse (PC modeste)</option><option value="moyen">Moyenne</option><option value="haut">Haute</option></select></label>
      <label>Sensibilité de la souris <input id="st-sens" type="range" min="0.3" max="2.5" step="0.05"><span id="st-sens-v"></span></label>
      <label class="chk"><input id="st-inv" type="checkbox"> Inverser la souris (haut / bas)</label>
      <label>Volume général <input id="st-master" type="range" min="0" max="1" step="0.05"></label>
      <label>Musique <input id="st-music" type="range" min="0" max="1" step="0.05"></label>
      <label>Voix des joueurs <input id="st-voice" type="range" min="0" max="1.5" step="0.05"></label>
      <label class="chk"><input id="st-cine" type="checkbox"> Caméra cinéma quand le canon tire</label>
      <button id="st-mic">🎙 Activer mon micro</button>
      <div class="hint">Talkie-walkie : maintiens <b>V</b> pour parler à toute l’équipe. Sinon on t’entend seulement de près.</div>
      <button id="st-close">Reprendre</button>
    </div>`;
  document.body.appendChild(el);
  const $ = (id) => el.querySelector(id);
  const bind = () => {
    $('#st-quality').value = settings.quality; $('#st-sens').value = settings.sens; $('#st-sens-v').textContent = (+settings.sens).toFixed(2);
    $('#st-inv').checked = settings.invertY; $('#st-master').value = settings.master; $('#st-music').value = settings.music; $('#st-voice').value = settings.voice; $('#st-cine').checked = settings.cinema;
  };
  bind();
  const save = () => {
    Object.assign(settings, { quality: $('#st-quality').value, sens: +$('#st-sens').value, invertY: $('#st-inv').checked, master: +$('#st-master').value, music: +$('#st-music').value, voice: +$('#st-voice').value, cinema: $('#st-cine').checked });
    localStorage.setItem(KEY, JSON.stringify(settings)); $('#st-sens-v').textContent = settings.sens.toFixed(2);
    onChange(settings);
  };
  el.querySelectorAll('input,select').forEach((i) => i.addEventListener('input', save));
  el.addEventListener('keydown', (e) => e.stopPropagation());
  const api = {
    el, open: false,
    toggle(on = !api.open) { api.open = on; el.classList.toggle('hidden', !on); if (on) bind(); },
    onMic: null,
  };
  $('#st-close').addEventListener('click', () => api.toggle(false));
  $('#st-mic').addEventListener('click', async () => { const ok = await api.onMic?.(); $('#st-mic').textContent = ok ? '🎙 Micro activé' : '🎙 Micro refusé ou indisponible'; });
  return api;
}
