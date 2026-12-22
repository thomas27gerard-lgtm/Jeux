// Version téléphone : détecte un écran tactile et affiche un joystick, une zone pour regarder
// autour et des boutons. Les boutons suivent les commandes affichées par le jeu (à pied, en voiture,
// chariot, grue, caméraman), donc ils changent tout seuls selon la situation.
// Forcer : ?mobile (mode téléphone) ou ?pc (mode ordinateur).
const q = location.search;
export const IS_MOBILE = /[?&]pc\b/.test(q) ? false
  : /[?&]mobile\b/.test(q) || (matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0);

// touche du jeu -> ce que fait le bouton (code clavier, ou souris)
const MAP = {
  Espace: 'Space', E: 'KeyE', F: 'KeyF', R: 'KeyR', H: 'KeyH', C: 'KeyC', X: 'KeyX', Maj: 'ShiftLeft', 'Entrée': 'Enter',
  'Clic G': 'mouseL', 'Clic D': 'mouseR', F5: 'F5', Tab: 'Tab', G: 'KeyG', Molette: 'Ping',
};
// boutons gardés enfoncés (les autres : un appui)
const HOLD = new Set(['Space', 'ShiftLeft', 'mouseL', 'mouseR', 'KeyH', 'Tab']);

export function setupTouch({ input, setMouse, onLook }) {
  document.body.classList.add('mobile');
  const root = document.createElement('div');
  root.id = 'touch';
  root.innerHTML = `<div id="t-look"></div><div id="t-stick"><div class="ring"><i></i></div></div><div id="t-btns"></div><div id="t-rotate">Tourne ton téléphone<br><small>le jeu se joue à l'horizontale</small></div>`;
  document.body.appendChild(root);
  const stick = root.querySelector('#t-stick'), ring = stick.querySelector('.ring'), knob = ring.querySelector('i');
  const look = root.querySelector('#t-look'), btns = root.querySelector('#t-btns');
  const joy = { x: 0, z: 0, id: null, cx: 0, cy: 0 };
  const R = 55;

  // --- joystick (moitié gauche) ---
  stick.addEventListener('pointerdown', (e) => {
    if (joy.id != null) return;
    joy.id = e.pointerId; joy.cx = e.clientX; joy.cy = e.clientY;
    ring.style.left = `${e.clientX}px`; ring.style.top = `${e.clientY}px`; ring.classList.add('on');
    stick.setPointerCapture(e.pointerId); moveStick(e); e.preventDefault();
  });
  const moveStick = (e) => {
    if (e.pointerId !== joy.id) return;
    let dx = e.clientX - joy.cx, dy = e.clientY - joy.cy;
    const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    const dead = (v) => (Math.abs(v) < 0.12 ? 0 : v);
    const x = dead(dx / R);
    joy.x = Math.sign(x) * Math.abs(x) ** 1.6; joy.z = dead(-dy / R); // direction plus douce au centre
  };
  stick.addEventListener('pointermove', moveStick);
  const endStick = (e) => {
    if (e.pointerId !== joy.id) return;
    joy.id = null; joy.x = joy.z = 0; knob.style.transform = ''; ring.classList.remove('on');
  };
  stick.addEventListener('pointerup', endStick); stick.addEventListener('pointercancel', endStick);

  // --- regarder autour (moitié droite) ---
  const lk = new Map();
  look.addEventListener('pointerdown', (e) => { lk.set(e.pointerId, [e.clientX, e.clientY]); look.setPointerCapture(e.pointerId); e.preventDefault(); });
  look.addEventListener('pointermove', (e) => {
    const p = lk.get(e.pointerId); if (!p) return;
    onLook(e.clientX - p[0], e.clientY - p[1]); p[0] = e.clientX; p[1] = e.clientY;
  });
  const endLook = (e) => lk.delete(e.pointerId);
  look.addEventListener('pointerup', endLook); look.addEventListener('pointercancel', endLook);

  // --- boutons ---
  const key = (code, down) => {
    if (code === 'mouseL' || code === 'mouseR') { setMouse(code, down); return; }
    dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }));
  };
  let sig = '', held = new Set();
  function setButtons(list) {
    const items = [];
    for (const [k, ic, label, svg] of list) {
      for (const part of (k || '').split('|')) {
        const code = MAP[part];
        if (code && !items.some((b) => b.code === code)) items.push({ code, label, svg });
      }
    }
    const s = items.map((b) => b.code + b.label).join(';');
    if (s === sig) return;
    sig = s;
    for (const c of held) key(c, false);
    held.clear();
    btns.innerHTML = items.map((b) => `<button data-c="${b.code}" class="${/PHOTO/.test(b.label) ? 'big' : ''}">${b.svg ? `<svg viewBox="0 0 24 24">${b.svg}</svg>` : ''}<span>${b.label.replace(/\s*\(.*\)/, '')}</span></button>`).join('');
  }
  btns.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    e.preventDefault();
    const c = b.dataset.c;
    b.classList.add('on');
    key(c, true); held.add(c);
    b.setPointerCapture(e.pointerId);
    if (!HOLD.has(c)) setTimeout(() => { if (held.delete(c)) key(c, false); b.classList.remove('on'); }, 90);
  });
  const up = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const c = b.dataset.c; b.classList.remove('on');
    if (held.delete(c)) key(c, false);
  };
  btns.addEventListener('pointerup', up); btns.addEventListener('pointercancel', up);
  root.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    setButtons,
    // ajoute le joystick aux touches lues par le jeu
    apply() {
      if (joy.x || joy.z) {
        input.mx = Math.max(-1, Math.min(1, input.mx + joy.x));
        input.mz = Math.max(-1, Math.min(1, input.mz + joy.z));
      }
    },
    show(on) { root.classList.toggle('hidden', !on); },
  };
}

// plein écran + paysage (à appeler pendant un appui sur un bouton)
export function goFullscreen() {
  try {
    const el = document.documentElement;
    const p = el.requestFullscreen?.({ navigationUI: 'hide' }) || el.webkitRequestFullscreen?.();
    Promise.resolve(p).then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
  } catch {}
}
