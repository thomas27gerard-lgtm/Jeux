// La partie : niveaux de cascade, préparation, prise, points, photo, réseau.
// L'hôte fait tourner la physique et envoie l'état ~30 fois par seconde ; les autres l'affichent.
// Déroulement d'un niveau : 'prep' (on installe le décor) -> 'count' (Moteur… Action !) -> 'take' (la prise)
// -> 'result' (la photo et les points) -> niveau suivant (réussi) ou on recommence (raté).
import * as THREE from 'three';
import { reflets } from './matieres.js';
import { IS_MOBILE } from './touch.js';
import { GM_NAMES, TEAMS, CHARS_LAPS, CHARS_WIN, CHAR_PROPS, trouLevel, charsLevel, charsAI, charsGift, ringAngle, lapsOf, charsType, coopLevel, COOP_LEVELS } from './modes.js';
import { Arena } from './arena.js';
import { CarMesh } from './carmesh.js';
import { EnginMesh } from './enginmesh.js';
import { Dummy, makeHandCam } from './dummy.js';
import { Moine } from './moine.js';
import { CAR_TYPES, typeOrder } from './cartypes.js';
import { Fx } from './fx.js';
import { Physics, VEH } from './physics.js';
import { Player } from './player.js';
import { Voice, randLine } from './voice.js';
import { LEVELS, stuntCars, PANNES, ENGINS, levelProps, spawnPoint, RESET_BUTTON, UNLOCK_NAMES, circuitBoxes, inHole, overHole, inZone } from './levels.js';
import { PROPS, makePropMesh } from './props.js';
import { makeRocket } from './items3d.js';
import * as A from './audio.js';
import { tankLevel, Police, PoliceView, decodePolice, WAVES, maxAlive, TANK_SEATS, SHELL_V, G as GRAV } from './tank.js';
import { champsLayout } from './champs.js';
import { FossilMode } from './fossil.js';
import { Reperes } from './repere.js';
import { OUTILS } from './objets.js';
import { lireSauvegarde } from './quete.js';

const SNAP_DT = 1 / 30;
const INTERP = 0.085; // retard d'affichage chez les invités (s)
// pas de chrono : la préparation dure jusqu'à « Action ! », la prise jusqu'à ce que tout s'arrête (ou « Coupez ! »)
const RESULT_TIME = 11, TAKE_MIN = 5, CALM_TIME = 2.5, TAKE_MAX = 150;
const fmt = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const ENGIN_NAME = { chariot: 'chariot élévateur', grue: 'grue', remorque: 'remorque', rouleau: 'rouleau compresseur' };
const esc = (t) => String(t).replace(/[<>&"]/g, '');

export class Game {
  constructor({ renderer, hud, net, solo, myName, startLv = 0, gm = 'cascade' }) {
    this.renderer = renderer; this.hud = hud; this.net = net; this.solo = solo; this.myName = myName;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 600);
    this.scene.add(this.camera);
    this.photoCam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 600);
    // l'appareil photo du caméraman, tenu en main (vue subjective)
    this.handCam = makeHandCam(); this.handCam.position.set(0.3, -0.27, -0.55); this.handCam.rotation.set(0.05, -0.12, 0); this.handCam.visible = false;
    this.camera.add(this.handCam);
    if (gm === 'fossile' || !solo) reflets(renderer); // avant le décor : les métaux de la cathédrale en ont besoin
    this.arena = new Arena(this.scene);
    this.fx = new Fx(this.scene);
    this.voice = new Voice(hud);
    this.me = new Player();
    this.mySlot = solo ? 0 : net.slot;
    this.cars = []; this.props = []; this.lamps = []; this.reperes = new Reperes(this);
    this.dummies = new Map();
    this.myDummy = new Dummy(this.scene, this.mySlot, myName);
    this.myDummy.group.visible = false;
    this.st = { s: 'attente', lv: 0, gen: 0, stT: 0, tl: 0, seats: [], lamps: [], ev: [], stats: {}, score: 0, gm, seed: 1 + Math.floor(Math.random() * 1e9), cnt: [0, 0], pts: [0, 0], laps: [0, 0], manche: 1, placed: [] };
    this.hs = null;
    this.shownGen = -1;
    this.buf = [];
    this.t = 0; this.snapT = 0; this.pT = 0; this.driveT = 0;
    this.shake = 0; this.chase = false; this.camPos = new THREE.Vector3(); this.timeScale = 1; this.slowT = 0;
    this.lastVel = []; this.hornLog = []; this.cool = {}; this.seenEv = 0; this.booms = [];
    this.prevSeat = null; this.lastDrive = '';
    this.snapCanvas = document.createElement('canvas'); this.snapCanvas.width = 640; this.snapCanvas.height = 360;
    this.isHost = net.isHost;
    if (this.isHost) this.becomeHost(null);
    this.respawn();
    this.bindNet();
    if (!this.isHost) this.net.act('sync');
    { const lb = document.querySelector('#sub b'); if (lb) lb.textContent = gm === 'cascade' ? 'LA RÉAL' : gm === 'tank' ? 'RADIO' : 'É.V.A.'; }
    if (gm === 'tank') this.makeTankHud();
    if (this.isHost) { this.sayAll(gm === 'cascade' ? 'bienvenue' : gm + '_intro'); if (solo && gm === 'cascade') this.hostLoad(startLv); }
  }

  // ---------- réseau ----------
  bindNet() {
    const n = this.net;
    n.on('s', (m) => { if (!this.isHost) this.receiveSnap(m); });
    n.on('p', (m) => this.receivePlayer(m));
    n.on('act', (m) => { if (this.isHost) this.hostAct(m); });
    n.on('say', (m) => this.voice.say(m.k, m.i, m.n));
    n.on('eject', (m) => { if ((m.ids || []).includes(this.myId())) this.ejected = { car: m.car, v: new THREE.Vector3(m.vx, m.vy, m.vz) }; });
    n.on('boom', (m) => this.onBoom(m));
    n.on('photoimg', (m) => this.onPhotoImg(m));
    n.on('replay', (m) => { this.replay = (m.frames || []).slice(0, 60); this.hud.replay(this.replay); if (this.st.s === 'result') this.hud.result(this.st, this.lvl(this.st), this.lastPhoto, LEVELS.length); });
    n.on('fh', (m) => this.fossil?.onFh(m));
    n.on('fsold', (m) => this.fossil?.card(m));
    n.on('fbuy', (m) => this.fossil?.onBuy(m));
    n.on('fcall', (m) => this.fossil?.onCall(m));
    n.on('fcogne', (m) => this.fossil?.onCogne(m));
    n.on('ftab', (m) => this.fossil?.onTab(m));
    n.on('feveil', (m) => this.fossil?.onEveil(m));
    n.on('fere', (m) => this.fossil?.onEre(m));
    n.on('fseau', (m) => this.fossil?.onSeau(m));
    n.on('fflotte', (m) => { const F = this.fossil; if (F && m.rk === F.rk) F.creuxTombe(m.u, m.runs); });
    n.on('fretour', (m) => this.fossil && this.hud.pop(`${OUTILS[m.k]} : de retour sur la table des outils`, 0));
    n.on('repere', (m) => this.reperes.ajouter(m));
    n.on('need-sync', () => { this.foSyncT = 0; this.keyT = 99; }); // un joueur arrive : image complète tout de suite
    n.on('roster', () => { this.keyT = 99; });
    n.on('shot', (m) => { if ((m.ids || []).includes(this.myId()) && this.me.mode === 'foot') { this.hud.big('TOUCHÉ !', '#ff4040', 2, 'La police t\'a eu. Reste dans le char !'); this.hud.hit(); this.shake = 1; A.fail(); this.respawn(); } });
    n.on('clap', (m) => { const d = m.from === this.myId() ? this.me.pos : this.dummies.get(m.from)?.pos; A.clap(d || this.camera.position); this.hud.big('🎬 CLAP !', '#fff', 1); });
    n.on('press', () => { this.arena.pressReset(); A.thud(new THREE.Vector3(RESET_BUTTON.x, 1, RESET_BUTTON.z)); });
    n.on('host', (id) => { if (id === n.id && !this.isHost && !this.solo) this.becomeHost(this.lastSnap); });
    n.on('left', (id) => { const d = this.dummies.get(id); if (d) { d.d.dispose(); this.dummies.delete(id); } });
  }
  // le niveau complet (voitures + engins, accessoires du hangar)
  lvl(st = this.st) {
    const gm = st.gm || 'cascade';
    if (gm !== 'cascade') {
      const key = `${gm}|${st.gen}|${st.seed}|${st.lv}`;
      if (this._lk !== key) { this._lk = key; this._lc = gm === 'fossile' ? { name: GM_NAMES.fossile, arena: 'cathedrale', fossile: true, cars: [], boxes: [], cones: [], propList: [], lamps: [] } : gm === 'trou' ? trouLevel(st) : gm === 'coop' ? coopLevel(st) : gm === 'tank' ? tankLevel(st) : charsLevel(st); }
      return this._lc;
    }
    const lk = `${st.lv}|${st.nc || 1}`;
    if (this._lk !== lk) {
      const L = LEVELS[st.lv] || LEVELS[0];
      this._lk = lk;
      this._lc = { ...L, arena: 'aero', boxes: [...circuitBoxes(), ...(L.boxes || [])], cones: [], cars: [...stuntCars(L, st.nc || 1), ...ENGINS], propList: levelProps(st.lv) };
    }
    return this._lc;
  }
  sayAll(k, name = '') { this.net.broadcast('say', { k, i: randLine(k), n: name }); }
  myId() { return this.solo ? 1 : this.net.id; }

  becomeHost(snap) {
    this.isHost = true;
    this.phys = new Physics();
    this.phys.solo = this.solo;
    this.phys.holderPose = (id) => this.holderPose(id);
    if ((snap ? snap.st.gm : this.st.gm) === 'tank') { this.police = new Police(); this.tAim = { ty: 0, tp: 0.05, my: 0, mp: 0 }; this.shells = []; this.mgAcc = 0; this.spawnAcc = 0; }
    if (snap) {
      this.hs = { ...snap.st, ev: [...snap.st.ev], lamps: (snap.st.lamps || []).map((l) => [...l]) };
      if (this.hs.fo) this.hs.fo = JSON.parse(JSON.stringify(this.hs.fo));
      this.phys.loadLevel(this.lvl(this.hs));
      this.phys.restore(snap);
      this.phys.cars.forEach((c, i) => { c.seats = [...(snap.st.seats[i] || c.seats)]; });
      this.phys.score = this.hs.score || 0;
      Object.assign(this.phys.stats, this.hs.stats || {});
      const gm = this.hs.gm || 'cascade';
      this.phys.take = this.hs.s === 'take'; this.phys.lockStunt = gm === 'cascade' ? !(this.hs.s === 'take' || this.hs.s === 'prep') : !(this.hs.s === 'jeu' || this.hs.s === 'course');
      this.phys.rehearse = gm === 'cascade' && this.hs.s === 'prep';
      if (gm === 'cascade' && this.hs.s !== 'prep' && this.hs.s !== 'attente') this.phys.lockProps();
      if (gm !== 'cascade') {
        for (const c of this.phys.cars) if (c.body.position.y < -30) this.phys.retire(c); // voitures déjà comptées
        this.modeSetup();
        for (const c of this.phys.cars) if (c.spec.char && snap.st.angs) { c.ang = snap.st.angs[c.spec.team] ?? c.ang; }
      }
    } else {
      this.hs = { ...this.st, ev: [], lamps: [] };
      if (this.hs.gm === 'tank') this.hs.tk = this.tankInit();
      if (this.hs.gm === 'fossile') { this.hs.fo = FossilMode.init(1 + Math.floor(Math.random() * 1e9), lireSauvegarde()); this.foSave = true; this.hs.s = 'jeu'; }
      this.phys.loadLevel(this.lvl(this.hs));
      this.phys.lockStunt = true;
      if ((this.hs.gm || 'cascade') !== 'cascade') this.modeSetup();
    }
  }
  // position d'un joueur (pour porter un accessoire)
  holderPose(id) {
    if (id === this.myId()) return this.me.mode === 'foot' ? { x: this.me.pos.x, y: this.me.pos.y, z: this.me.pos.z, yaw: this.me.yaw } : null;
    const d = this.dummies.get(id);
    if (!d || !d.target || d.mode === 'seat') return null;
    return { x: d.target.x, y: d.target.y, z: d.target.z, yaw: d.tyaw || 0 };
  }

  // l'hôte reçoit une action d'un joueur (ou de lui-même)
  hostAct(m) {
    const P = this.phys; if (!P) return;
    const hs = this.hs;
    const car = P.cars[m.car];
    const from = m.from || this.net.id || 1;
    const gm = hs.gm || 'cascade';
    // quand peut-on porter / tourner des accessoires, et pousser ?
    const prepping = gm === 'cascade' ? hs.s === 'prep' || hs.s === 'attente' : (gm === 'trou' || gm === 'coop') ? true : hs.s === 'pose' || hs.s === 'attente';
    const canPush = gm === 'cascade' ? prepping : true;
    if (gm === 'fossile' && m.a?.[0] === 'f') {
      const F = this.ensureFossil();
      if (m.a === 'fhit') F.hostHit(m, hs.fo); else F.hostAct(m, hs.fo);
      return;
    }
    switch (m.a) {
      case 'repere': { const { x, y, z, o, i, n, sl } = m; this.net.broadcast('repere', { x, y, z, o, i, n, sl, par: from }); break; }
      case 'drive':
        if (car?.spec.ecole && !this.solo) {
          // auto-école (double volant) : le conducteur a les pédales, le passager avant a le volant (et un frein)
          const si = car.seats.indexOf(from), I = car.input;
          if (si === 0) { I.th = m.th; I.horn = m.horn; I.br0 = m.br; }
          else if (si === 1) { I.st = m.st; I.br1 = m.br; }
          I.br = I.br0 || I.br1 ? 1 : 0;
        } else if (car && car.seats[0] === from) car.input = { th: m.th, st: m.st, br: m.br, horn: m.horn, lift: m.lift || 0, tilt: m.tilt || 0, boost: m.boost || 0 };
        if (car && m.hornPress) this.hornSpam();
        break;
      case 'aim': if (this.tAim && car?.spec.tank) {
        const si = car.seats.indexOf(from);
        if (si === 1 || (this.solo && si !== 2)) { this.tAim.ty = +m.ty || 0; this.tAim.tp = Math.max(-0.12, Math.min(0.45, +m.tp || 0)); }
        if (si === 2) { this.tAim.my = +m.my || 0; this.tAim.mp = Math.max(-0.3, Math.min(0.6, +m.mp || 0)); }
      } break;
      case 'fire': if (car?.spec.tank && car.seats[1] === from) this.tankFire(car); break;
      case 'mg': if (car?.spec.tank && car.seats[2] === from) this.mgWant = !!m.on; break;
      case 'rep': if (car?.spec.tank && car.seats[3] === from) this.repWant = !!m.on; break;
      case 'seat': if (car?.spec.tank && m.idx >= 0 && m.idx < 4 && !car.seats[m.idx]) {
        const cur = car.seats.indexOf(from); if (cur < 0) break;
        car.seats[cur] = 0; car.seats[m.idx] = from;
        if (cur === 0) car.input = { th: 0, st: 0, br: 0, horn: 0, lift: 0, tilt: 0, boost: 0 };
        if (cur === 2) this.mgWant = false; if (cur === 3) this.repWant = false;
      } break;
      case 'sync': this.keyT = 99; break; // un joueur vient d'entrer dans la partie : image complète tout de suite
      case 'hook': if (car?.kind === 'grue' && car.seats[0] === from && car.mode) P.toggleHook(car); break;
      case 'mode':
        if (car?.kind === 'grue' && car.seats[0] === from) {
          // les pieds se posent même si la grue roule encore : elle s'arrête net
          if (!car.mode) { car.body.velocity.x *= 0.1; car.body.velocity.z *= 0.1; car.body.angularVelocity.set(0, 0, 0); }
          car.mode = car.mode ? 0 : 1;
        }
        break;
      case 'enter': {
        if (!car || P.cars.some((c) => c.seats.includes(from))) break;
        if (gm === 'cascade' && from === hs.cam && (hs.s === 'count' || hs.s === 'take')) break; // le caméraman filme, il ne conduit pas
        if (gm === 'cascade' && !prepping && car.kind !== 'car') break; // pendant la prise, les engins sont rangés
        if (car.done) break;
        if (car.spec.team != null && car.spec.team !== this.teamOf(from)) break; // on ne conduit que les voitures de son équipe
        const s = car.seats.findIndex((x) => !x);
        if (s >= 0) car.seats[s] = from;
        P.dropProp(from);
        break;
      }
      case 'exit':
        for (const c of P.cars) {
          const i = c.seats.indexOf(from); if (i < 0) continue;
          if (gm === 'cascade' && hs.s === 'prep' && i === 0 && c.spec.stunt) this.endRehearsal(); // fin de l'essai à blanc : tout revient en place
          c.seats[i] = 0;
          if (i === 0) c.input = { th: 0, st: 0, br: 0, horn: 0, lift: 0, tilt: 0, boost: 0 };
          if (c.spec.tank && i === 2) this.mgWant = false;
          if (c.spec.tank && i === 3) this.repWant = false;
        }
        break;
      case 'push':
        if (car && canPush) P.push({ car: m.car, from, px: m.px, pz: m.pz, dx: m.dx, dz: m.dz });
        else if (m.prop != null && canPush) P.push({ prop: m.prop, from, px: m.px, pz: m.pz, dx: m.dx, dz: m.dz });
        break;
      case 'grab': {
        const isCamProp = P.props[m.i]?.type === 'trepied';
        if (isCamProp && gm === 'cascade' && hs.cam && from !== hs.cam) break; // l'appareil photo est au caméraman
        if (prepping || (isCamProp && gm === 'cascade')) P.grabProp(m.i, from);
        break;
      }
      case 'clap': // le clap claque : « Action ! »
        if (gm === 'cascade' && hs.s === 'prep' && P.props.some((q) => q.type === 'clap' && q.holder === from)) { this.net.broadcast('clap', { from }); this.hostAction(); }
        break;
      case 'pyro': // l'artificier allume tous les feux d'artifice posés (une fois par prise)
        if (gm === 'cascade' && hs.s === 'take' && !hs.fire) { hs.fire = { t: +hs.tl.toFixed(2) }; this.sayAll('pyro'); }
        break;
      case 'spot': // nuit : le joueur de la régie pointe les projecteurs
        if (m.on === 0) { if (hs.spot?.by === from) hs.spot = { ...hs.spot, by: 0 }; }
        else if (!hs.spot?.by || hs.spot.by === from) hs.spot = { by: from, x: +(+m.x || 0).toFixed(1), z: +(+m.z || 0).toFixed(1) };
        break;
      case 'drop': P.dropProp(from); break;
      case 'rot': if (prepping) P.rotateProp(m.i, from); break;
      case 'flip':
        if (car && car.seats.includes(from) && (gm !== 'cascade' || prepping || hs.s === 'take')) P.flip(car);
        break;
      case 'start':
        if (gm !== 'cascade') { this.modeStart(); break; }
        if (hs.s === 'attente') this.hostLoad(hs.lv || 0);
        else if (hs.s === 'prep' && (this.solo && IS_MOBILE)) this.hostAction(); // sur téléphone en solo, le bouton reste possible
        else if (hs.s === 'take' && hs.tl > 1.5) this.cut = true; // « Coupez ! » à la main
        break;
      case 'reset':
        this.net.broadcast('press');
        if (!(this.cool.reset > 0)) { this.cool.reset = 2; this.hostLoad(hs.lv, true); }
        break;
      case 'photo':
        if (hs.s === 'take' && !hs.photo) {
          hs.photo = { pts: Math.max(0, Math.min(20000, Math.round(+m.pts || 0))), tags: (m.tags || []).slice(0, 9).map((t) => [esc(t[0]).slice(0, 40), Math.round(+t[1] || 0)]), name: esc(m.name || '').slice(0, 16), auto: !!m.auto, photo_all: !!m.all, photo_air: !!m.allAir };
          if (hs.ended) hs.stT = Math.max(hs.stT, 2.5);
          this.sayAll(hs.photo.pts < 100 ? 'rate' : 'photo');
        }
        break;
      case 'lamp': {
        const l = hs.lamps[m.i]; if (!l) break;
        if (l[3] === from) { l[0] = m.x; l[1] = m.y; l[2] = m.z; l[3] = 0; }
        else if (!l[3] && !hs.lamps.some((o) => o[3] === from)) l[3] = from;
        break;
      }
    }
  }

  // équipe d'un joueur (orange = 0, bleu = 1) : d'après sa place dans la partie
  teamOf(id) {
    if (this.solo) return 0;
    const p = this.net.roster.find((q) => q.id === id);
    return (p?.slot ?? 0) % 2;
  }

  hornSpam() {
    const now = this.t;
    this.hornLog = this.hornLog.filter((x) => now - x < 3); this.hornLog.push(now);
    if (this.hornLog.length >= 7 && !(this.cool.klaxon > 0)) { this.sayAll('klaxon'); this.cool.klaxon = 40; this.hornLog = []; }
  }

  // qui tient la caméra pour ce niveau (chacun son tour) ; personne en solo (caméra sur pied)
  pickCam(att) {
    if (this.solo) return 0;
    const ids = this.net.roster.filter((p) => p.online !== false).map((p) => p.id).sort((a, b) => a - b);
    if (ids.length < 2) return 0;
    return ids[att % ids.length];
  }

  // ---------- modes Course au trou / Course de chars (hôte) ----------
  // nouvelle génération du décor du mode (nouvelle partie, ou nouvelle manche)
  modeReload() {
    const hs = this.hs, P = this.phys;
    hs.gen++;
    const L = this.lvl(hs);
    P.loadLevel(L);
    hs.lamps = (L.lamps || []).map(([x, z]) => [x, 0, z, 0]);
    P.lockStunt = true; P.take = false;
    this.modeSetup();
  }
  modeSetup() {
    const hs = this.hs, P = this.phys;
    if (hs.gm !== 'chars') return;
    // une équipe sans joueur est conduite par le pilote automatique
    const teams = this.solo ? [0] : [...new Set(this.net.roster.filter((p) => p.online !== false).map((p) => (p.slot ?? 0) % 2))];
    for (const c of P.cars) {
      if (!c.spec.char) continue;
      c.ai = teams.includes(c.spec.team) ? null : charsAI;
      const p = c.body.position; c.raw = c.ang = ringAngle(p.x, p.z);
    }
  }
  // Entrée de l'hôte : départ, manche suivante, ou nouvelle partie
  modeStart() {
    const hs = this.hs;
    if (hs.gm === 'tank') {
      if (hs.s === 'attente') { hs.s = 'count'; hs.stT = 4; this.sayAll('tank_go'); }
      else if (hs.s === 'fin') { hs.tk = this.tankInit(); hs.s = 'attente'; hs.tl = 0; this.police.reset(); this.shells = []; this.modeReload(); this.sayAll('tank_intro'); }
      return;
    }
    if (hs.gm === 'coop' && hs.s === 'jeu') { this.modeReload(); hs.s = 'count'; hs.stT = 3; this.sayAll('reset'); return; } // recommencer l'essai
    if (hs.s === 'attente' || hs.s === 'pose') { hs.s = 'count'; hs.stT = 3; this.sayAll(hs.gm === 'coop' ? 'c' + hs.lv : 'action_eva'); }
    else if (hs.s === 'fin') {
      Object.assign(hs, { seed: 1 + Math.floor(Math.random() * 1e9), cnt: [0, 0], pts: [0, 0], laps: [0, 0], manche: 1, placed: [], gifts: null, win: null, tl: 0, s: 'attente', lv: 0 });
      this.modeReload();
      this.sayAll(hs.gm + '_intro');
    }
  }
  // Crash-Trou coop : toutes les voitures de l'essai dans le trou, puis l'essai suivant
  coopTick(dt) {
    const hs = this.hs, P = this.phys, L = this.lvl(hs);
    if (hs.s === 'count' && hs.stT <= 0) { hs.s = 'jeu'; hs.tl = 0; P.lockStunt = false; }
    if (hs.s === 'jeu') hs.tl += dt;
    let cnt = 0, need = 0;
    for (const c of P.cars) {
      if (!c.spec.coop) continue;
      need++;
      if (c.done) { cnt++; continue; }
      const cp = c.body.position;
      if (hs.s === 'jeu' && (inHole(cp.x, cp.y, cp.z) || (overHole(cp.x, cp.z) && cp.y < -0.2))) {
        c.holeT = (c.holeT || 0) + dt;
        if (c.holeT > 1.2) { P.retire(c); cnt++; this.modeEv(`Dans le trou : ${cnt} / ${need}`); if (!(this.cool.trou > 0)) { this.cool.trou = 6; this.sayAll('trou_eva'); } }
      }
      // zone interdite : le laser brûle les mannequins qui y entrent en voiture (ils sont éjectés)
      if (L.zone && inZone(L.zone, cp.x, cp.z) && c.seats.some(Boolean)) {
        c.seats = c.seats.map(() => 0); c.input = { th: 0, st: 0, br: 0, horn: 0, lift: 0, tilt: 0, boost: 0 };
        if (!(this.cool.zone > 0)) { this.cool.zone = 8; this.sayAll('zone'); }
      }
    }
    for (const c of P.cars) if (c.kind !== 'car' && L.zone && inZone(L.zone, c.body.position.x, c.body.position.z) && c.seats.some(Boolean)) c.seats = c.seats.map(() => 0);
    hs.cnt = [cnt, 0]; hs.need = [need, 0];
    if (hs.s === 'jeu' && need > 0 && cnt >= need) {
      hs.s = 'reussi'; hs.stT = 4.5; this.sayAll(hs.lv + 1 >= COOP_LEVELS.length ? 'coop_fin' : 'coop_ok');
      const best = +(localStorage.getItem('tass-coop') || 0); if (hs.lv + 1 > best) localStorage.setItem('tass-coop', String(hs.lv + 1));
    }
    if (hs.s === 'reussi' && hs.stT <= 0) {
      if (hs.lv + 1 >= COOP_LEVELS.length) { hs.s = 'fin'; return; }
      hs.lv++; this.modeReload(); hs.s = 'count'; hs.stT = 6;
      this.sayAll('c' + hs.lv);
    }
  }
  // ---------- mode Tank (hôte) ----------
  tankInit() { return { hp: 100, fire: 0, track: 0, jam: 0, ty: 0, tp: 0.05, my: 0, mp: 0, mgOn: 0, heat: 0, hot: 0, rel: 0, shots: 0, wave: 0, kills: 0, left: 0, al: 0, sh: [], rep: 0, repK: '', bot: 0 }; }
  tankWave(n) {
    const tk = this.hs.tk;
    tk.wave = n; tk.left = WAVES[n - 1]; this.spawnAcc = 0;
    this.sayAll('tk_wave', String(n));
  }
  // position (repère du char) du bout du canon et sa direction
  barrelLocal(tk) {
    const cy = Math.cos(tk.ty), sy = Math.sin(tk.ty), cp = Math.cos(tk.tp), sp = Math.sin(tk.tp);
    const dir = new THREE.Vector3(sy * cp, sp, cy * cp);
    const pivot = new THREE.Vector3(sy * 1.55, 0.28 + 0.42, -0.4 + cy * 1.55);
    return { pivot, dir, tip: pivot.clone().addScaledVector(dir, 4.7) };
  }
  tankFire(car) {
    const hs = this.hs, tk = hs.tk;
    if (tk.rel > 0 || hs.s === 'fin') return;
    tk.rel = 2.4; tk.shots++;
    const b = car.body, q = new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    const { dir, tip } = this.barrelLocal(tk);
    tip.applyQuaternion(q).add(new THREE.Vector3(b.position.x, b.position.y, b.position.z));
    dir.applyQuaternion(q);
    this.shells.push({ p: tip, v: dir.clone().multiplyScalar(SHELL_V).add(new THREE.Vector3(b.velocity.x, b.velocity.y, b.velocity.z)), t: 0 });
    // recul
    b.velocity.x -= dir.x * 0.5; b.velocity.z -= dir.z * 0.5;
  }
  shellBoom(p) {
    const tk = this.hs.tk, P = this.phys;
    const n = this.police.blast(p.x, p.z, 8.5);
    tk.kills += n;
    if (n >= 4 && !(this.cool.multi > 0)) { this.cool.multi = 10; this.sayAll('tk_multi'); }
    if (n) this.modeEv(`Obus : ${n} voiture${n > 1 ? 's' : ''} de police`);
    this.net.broadcast('boom', { x: p.x, y: Math.max(0.3, p.y), z: p.z });
    P.explode(p.x, Math.max(0.3, p.y), p.z, 6, 9000);
    const c = P.cars[0]; if (c) { const bp = c.body.position, d = Math.hypot(bp.x - p.x, bp.y - p.y, bp.z - p.z); if (d < 7) tk.hp -= 14 * (1 - d / 7); }
  }
  tankTick(dt) {
    const hs = this.hs, P = this.phys, tk = hs.tk, car = P.cars[0], Pol = this.police;
    if (!car || !tk) return;
    const b = car.body;
    const tq = new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    const tf = new THREE.Vector3(0, 0, 1).applyQuaternion(tq), tyaw = Math.atan2(tf.x, tf.z);
    if (hs.s === 'count' && hs.stT <= 0) { hs.s = 'jeu'; hs.tl = 0; this.tankWave(1); }
    const playing = hs.s === 'jeu' || hs.s === 'vague';
    if (hs.s === 'jeu') hs.tl += dt;
    const rot = (cur, want, sp) => { let d = want - cur; d = Math.atan2(Math.sin(d), Math.cos(d)); return cur + Math.max(-sp * dt, Math.min(sp * dt, d)); };
    // la tourelle tourne lentement vers là où vise le canonnier
    const A2 = this.tAim;
    if (!tk.jam) { tk.ty = rot(tk.ty, A2.ty, 1.15); tk.tp += Math.max(-0.6 * dt, Math.min(0.6 * dt, A2.tp - tk.tp)); }
    // mitrailleuse : un joueur, sinon le mitrailleur automatique
    let mgOn = false; tk.bot = 0;
    if (car.seats[2]) { tk.my = rot(tk.my, A2.my, 4); tk.mp += (A2.mp - tk.mp) * Math.min(1, dt * 8); mgOn = !!this.mgWant && !tk.hot; }
    else if (playing && hs.s === 'jeu') {
      let best = -1, bd = 55 * 55;
      for (let i = 0; i < Pol.st.length; i++) if (Pol.st[i] === 1) { const d = (Pol.x[i] - b.position.x) ** 2 + (Pol.z[i] - b.position.z) ** 2; if (d < bd) { bd = d; best = i; } }
      if (best >= 0) {
        const want = Math.atan2(Pol.x[best] - b.position.x, Pol.z[best] - b.position.z) - tyaw;
        tk.my = rot(tk.my, want, 2.2); tk.mp *= 0.9;
        let e = want - tk.my; e = Math.atan2(Math.sin(e), Math.cos(e));
        mgOn = Math.abs(e) < 0.12 && !tk.hot; tk.bot = 1;
      }
    }
    tk.mgOn = mgOn ? 1 : 0;
    if (mgOn) {
      tk.heat += dt / 7; if (tk.heat >= 1) { tk.hot = 1; if (car.seats[2]) this.sayAll('tk_chaud'); }
      this.mgAcc += dt * (tk.bot ? 5 : 11);
      const wy = tyaw + tk.my;
      const ox = b.position.x + Math.sin(tyaw) * -0.4, oz = b.position.z + Math.cos(tyaw) * -0.4;
      while (this.mgAcc >= 1) {
        this.mgAcc--;
        if (tk.mp > 0.35) continue; // tir en l'air
        const a = wy + (Math.random() - 0.5) * (tk.bot ? 0.09 : 0.045);
        const i = Pol.ray(ox, oz, Math.sin(a), Math.cos(a), 95);
        if (i >= 0 && Math.random() < (tk.bot ? 0.55 : 0.85)) { Pol.hp[i] -= 1; if (Pol.hp[i] <= 0 && Pol.kill(i, 0)) tk.kills++; }
      }
    } else { tk.heat = Math.max(0, tk.heat - dt / 4); if (tk.hot && tk.heat < 0.25) tk.hot = 0; }
    tk.rel = Math.max(0, tk.rel - dt);
    // obus en vol
    const boxes = champsLayout().boxes;
    for (const sh of this.shells) {
      for (let k = 0; k < 4 && !sh.dead; k++) {
        const h = dt / 4;
        sh.p.addScaledVector(sh.v, h); sh.v.y -= GRAV * h; sh.t += h;
        const p = sh.p;
        if (p.y <= 0.05 || (p.y < 2.2 && Pol.near(p.x, p.z, 2.4) >= 0) || boxes.some((bx) => Math.abs(p.x - bx.x) < bx.hx + 0.3 && Math.abs(p.z - bx.z) < bx.hz + 0.3 && p.y < bx.hy * 2 + 0.3) || Math.abs(p.x) > 150 || Math.abs(p.z) > 150) { sh.dead = true; this.shellBoom(p); }
        if (sh.t > 5) sh.dead = true;
      }
    }
    this.shells = this.shells.filter((x) => !x.dead);
    tk.sh = this.shells.map((x) => [+x.p.x.toFixed(1), +x.p.y.toFixed(1), +x.p.z.toFixed(1)]);
    // la police
    if (playing) {
      const foot = [];
      if (this.me.mode === 'foot') foot.push({ id: this.myId(), x: this.me.pos.x, z: this.me.pos.z });
      for (const [id, d] of this.dummies) if (d.mode === 'foot' && d.target) foot.push({ id, x: d.target.x, z: d.target.z });
      const sp = Math.hypot(b.velocity.x, b.velocity.z);
      const out = Pol.step(dt, { tx: b.position.x, tz: b.position.z, vx: b.velocity.x, vz: b.velocity.z, speed: sp, foot });
      if (out.crushed) { tk.kills += out.crushed; if (!(this.cool.ecr > 0)) { this.cool.ecr = 12; this.sayAll('tk_ecrase'); } }
      if (out.foot.length) this.net.broadcast('shot', { ids: out.foot });
      for (let k = 0; k < out.tank; k++) {
        tk.hp -= 0.22 * (1 + tk.wave * 0.05);
        const r = Math.random();
        if (r < 0.012 && !tk.fire) { tk.fire = 1; this.sayAll('tk_feu'); }
        else if (r < 0.02 && !tk.track) { tk.track = 1; this.sayAll('tk_chenille'); }
        else if (r < 0.028 && !tk.jam) { tk.jam = 1; this.sayAll('tk_tourelle'); }
      }
      if (Math.random() < dt / 40 && !(this.cool.mega > 0)) { this.cool.mega = 30; this.sayAll('tk_megaphone'); }
    }
    if (tk.fire && playing) tk.hp -= dt * 1.6;
    // réparations : le mécano (clic maintenu), sinon un petit mécano automatique, lent
    const rate = car.seats[3] ? (this.repWant ? 1 : 0) : playing ? 0.3 : 0;
    tk.repK = '';
    if (rate > 0) {
      const job = tk.fire ? ['fire', 1.6, 'Extincteur'] : tk.track ? ['track', 3, 'Chenille'] : tk.jam ? ['jam', 2.2, 'Tourelle'] : null;
      if (job) {
        tk.rep += (dt * rate) / job[1]; tk.repK = job[2];
        if (tk.rep >= 1) { tk.rep = 0; tk[job[0]] = 0; this.modeEv(`Réparé : ${job[2].toLowerCase()}`); }
      } else if (tk.hp < 100) { tk.hp = Math.min(100, tk.hp + dt * 5 * (car.seats[3] ? rate : 0.12)); tk.repK = 'Blindage'; tk.rep = 0; }
    }
    if (!rate) tk.rep = Math.max(0, tk.rep - dt * 0.1);
    car.pannes = tk.track ? ['chenille'] : [];
    // les vagues
    tk.al = Pol.alive();
    if (hs.s === 'jeu') {
      this.spawnAcc += dt * (3 + tk.wave * 0.6);
      while (this.spawnAcc >= 1 && tk.left > 0 && tk.al < maxAlive(tk.wave)) { this.spawnAcc--; if (!Pol.spawn(tk.wave, b.position.x, b.position.z)) break; tk.left--; tk.al++; }
      if (this.spawnAcc > 3) this.spawnAcc = 3;
      if (tk.left <= 0 && tk.al === 0) {
        if (tk.wave >= WAVES.length) { hs.s = 'fin'; hs.win = 1; this.sayAll('tk_win'); this.tankBest(); }
        else { hs.s = 'vague'; hs.stT = 9; tk.hp = Math.min(100, tk.hp + 20); this.sayAll('tk_vague'); }
      }
    }
    if (hs.s === 'vague' && hs.stT <= 0) { hs.s = 'jeu'; this.tankWave(tk.wave + 1); }
    tk.hp = Math.max(0, tk.hp);
    if (playing && tk.hp <= 0) {
      hs.s = 'fin'; hs.win = 0; this.sayAll('tk_fin'); this.tankBest();
      this.net.broadcast('boom', { x: b.position.x, y: b.position.y + 1, z: b.position.z });
      b.velocity.y += 6; b.angularVelocity.x += 1.5;
      for (const c of P.cars) { if (c.seats.some(Boolean)) { c.ejectReq = c.seats.filter(Boolean); c.ejectSent = false; } }
    }
  }
  tankBest() { const tk = this.hs.tk, best = +(localStorage.getItem('tass-tank') || 0); const sc = tk.wave * 1000 + tk.kills; if (sc > best) localStorage.setItem('tass-tank', String(sc)); tk.best = Math.max(best, sc); }
  modeEv(txt) { const hs = this.hs; hs.evId = (hs.evId || 0) + 1; hs.ev.push([hs.evId, txt, 0]); if (hs.ev.length > 10) hs.ev.splice(0, hs.ev.length - 10); }
  modeTick(dt) {
    const hs = this.hs, P = this.phys;
    hs.stT -= dt;
    P.events = [];
    if (hs.gm === 'coop') { this.coopTick(dt); return; }
    if (hs.gm === 'tank') { this.tankTick(dt); return; }
    if (hs.gm === 'fossile') { this.ensureFossil().hostTick(hs.fo, dt); return; }
    if (hs.s === 'count' && hs.stT <= 0) { hs.s = hs.gm === 'trou' ? 'jeu' : 'course'; hs.tl = 0; P.lockStunt = false; this.modeSetup(); }
    if (hs.gm === 'trou') {
      if (hs.s === 'jeu') hs.tl += dt;
      const cnt = [0, 0], need = [0, 0];
      for (const c of P.cars) {
        const t = c.spec.team; if (t == null) continue;
        need[t]++;
        if (c.done) { cnt[t]++; continue; }
        // une voiture qui reste au fond du trou est comptée, puis elle disparaît (place pour les suivantes)
        const cp = c.body.position;
        if (hs.s === 'jeu' && c.kind === 'car' && (inHole(cp.x, cp.y, cp.z) || (overHole(cp.x, cp.z) && cp.y < -0.2))) {
          c.holeT = (c.holeT || 0) + dt;
          if (c.holeT > 1.2) { P.retire(c); cnt[t]++; this.modeEv(`<span style="color:${TEAMS[t].css}">${TEAMS[t].name}</span> : ${cnt[t]} / ${need[t]}`); if (!(this.cool.trou > 0)) { this.cool.trou = 6; this.sayAll('trou_eva'); } }
        }
      }
      hs.cnt = cnt; hs.need = need;
      if (hs.s === 'jeu') {
        const done = (this.solo ? [0] : [0, 1]).filter((t) => need[t] > 0 && cnt[t] >= need[t]);
        if (done.length) {
          hs.s = 'fin'; hs.win = done[0]; this.sayAll(this.solo ? 'fin_solo' : 'gagne_' + done[0]);
          if (this.solo) { const best = +(localStorage.getItem('tass-trou') || 0); if (!best || hs.tl < best) localStorage.setItem('tass-trou', String(Math.round(hs.tl))); hs.best = Math.round(Math.min(best || 1e9, hs.tl)); }
        }
      }
      return;
    }
    // course de chars
    if (hs.s === 'course') {
      hs.tl += dt;
      for (const c of P.cars) {
        if (!c.spec.char) continue;
        const p = c.body.position, a = ringAngle(p.x, p.z);
        let d = a - c.raw; d = Math.atan2(Math.sin(d), Math.cos(d));
        c.ang += d; c.raw = a;
        hs.laps[c.spec.team] = Math.min(CHARS_LAPS, lapsOf(c.ang));
        (hs.angs ||= [0, 0])[c.spec.team] = +c.ang.toFixed(3);
        if (c.ang >= -Math.PI / 2 + Math.PI * 2 * CHARS_LAPS && hs.s === 'course') {
          const t = c.spec.team;
          hs.pts[t]++; hs.win = t; hs.s = 'manche'; hs.stT = 4;
          this.sayAll('manche_' + t);
        }
      }
    }
    if (hs.s === 'manche' && hs.stT <= 0) {
      if (hs.pts[hs.win] >= CHARS_WIN) { hs.s = 'fin'; this.sayAll('gagne_' + hs.win); return; }
      // on garde les accessoires là où ils sont, et chaque équipe en reçoit un nouveau à son dépôt
      for (const pr of P.props) if (pr.holder) P.dropProp(pr.holder);
      const placed = [];
      for (const pr of P.props) {
        if (pr.dead) continue;
        if (!pr.body) { placed.push({ type: pr.type, x: pr.x, z: pr.z, yaw: pr.yaw }); continue; }
        const b = pr.body, y = pr.P.box && b.position.y > pr.P.box[1] + 0.3 ? b.position.y : undefined;
        placed.push({ type: pr.type, x: +b.position.x.toFixed(2), z: +b.position.z.toFixed(2), yaw: +P.yawOf(b).toFixed(3), ...(y != null ? { y: +y.toFixed(2) } : {}) });
      }
      const r = () => CHAR_PROPS[Math.floor(Math.random() * CHAR_PROPS.length)];
      hs.gifts = [r(), r()];
      hs.gifts.forEach((g, t) => placed.push(...charsGift(g, t)));
      hs.placed = placed; hs.manche++; hs.laps = [0, 0]; hs.s = 'pose'; hs.tl = 0;
      this.modeReload();
      this.sayAll('pose');
    }
  }

  hostLoad(lv, isReset = false) {
    const P = this.phys, hs = this.hs;
    hs.lv = lv; hs.gen++;
    // autant de voitures de cascade que de joueurs moins le photographe (1 à 3) ; sans conducteur, un robot fonce tout droit
    hs.nc = this.solo ? 1 : Math.max(1, Math.min(3, this.net.roster.filter((q) => q.online !== false).length - 1));
    const L = this.lvl(hs);
    P.loadLevel(L);
    P.take = false; P.lockStunt = false; P.rehearse = true; this.rehSave = null; // préparation : essai à blanc permis
    hs.att = (hs.att || 0) + 1;
    hs.s = 'prep'; hs.stT = 0; hs.tl = 0;
    hs.cam = this.pickCam(hs.att);
    hs.score = 0; hs.ev = []; hs.photo = null; hs.res = null; hs.stats = { ...P.stats }; hs.spot = null; hs.ended = false; hs.fire = null;
    hs.lamps = (L.lamps || []).map(([x, z]) => [x, 0, z, 0]);
    // le caméraman a l'appareil photo en main dès la préparation
    if (hs.cam) { const ti = P.props.findIndex((q) => q.type === 'trepied'); if (ti >= 0) P.grabProp(ti, hs.cam); }
    this.cand = null; this.replayBuf = [];
    this.sayAll(isReset ? 'reset' : 'l' + lv);
    this.cool.prep = 7;
  }

  // « Action ! » : on fige le décor, compte à rebours, puis la prise
  hostAction() {
    const hs = this.hs, P = this.phys;
    hs.s = 'count'; hs.stT = 3;
    this.endRehearsal();
    P.lockStunt = true; P.rehearse = false;
    P.lockProps();
    for (const c of P.cars) {
      // pendant la prise, les engins restent garés
      if (c.kind !== 'car') { c.seats = c.seats.map(() => 0); c.input = { th: 0, st: 0, br: 1, horn: 0, lift: 0, tilt: 0 }; }
    }
    hs.lamps.forEach((l) => { l[3] = 0; });
    this.sayAll('action');
  }

  // essai à blanc : on retient la place des petits objets dès que la voiture de cascade roule, puis on remet tout
  watchRehearsal() {
    const P = this.phys;
    if (this.rehSave || !P.rehearse) return;
    if (!P.cars.some((c) => c.spec.stunt && c.body.velocity.length() > 1.5)) return;
    this.rehSave = P.props.map((pr) => (pr.body && !pr.P.big && !pr.holder ? { p: pr.body.position.clone(), q: pr.body.quaternion.clone() } : null));
  }
  endRehearsal() {
    const P = this.phys; if (!P) return;
    for (const c of P.cars) if (c.spec.stunt) P.resetCar(c);
    if (this.rehSave) P.props.forEach((pr, i) => {
      const s = this.rehSave[i]; if (!s || pr.holder || !pr.body) return;
      pr.body.position.copy(s.p); pr.body.quaternion.copy(s.q); pr.body.velocity.set(0, 0, 0); pr.body.angularVelocity.set(0, 0, 0);
      pr.hit = false;
    });
    this.rehSave = null;
  }

  hostUpdate(dt) {
    const st = this.hs, P = this.phys, L = this.lvl(st);
    for (const k in this.cool) this.cool[k] -= dt;
    this.slowT -= dt;
    this.timeScale += ((this.slowT > 0 ? 0.4 : 1) - this.timeScale) * Math.min(1, dt * 8);
    P.step(dt * this.timeScale);
    const gm = st.gm || 'cascade';
    if (gm === 'cascade') {
      st.stT -= dt;
      if (st.s === 'prep' && this.cool.prep < 0 && !this.saidPrep) { this.saidPrep = true; this.sayAll('prep'); }
      if (st.s !== 'prep') this.saidPrep = false;
      if (st.s === 'prep') this.watchRehearsal();
      if (st.s === 'count' && st.stT <= 0) {
        st.s = 'take'; st.tl = 0; this.calm = 0; this.cut = false;
        P.take = true; P.lockStunt = false; P.resetStats();
        for (const c of P.cars) if (c.spec.stunt && !c.seats[0]) c.robot = true;
      }
      if (st.s === 'take') {
        st.tl += dt; // temps écoulé (pas affiché)
        // en solo, les feux d'artifice partent tout seuls quand la voiture passe à côté
        if (this.solo && !st.fire) for (const pr of P.props) if (pr.type === 'pyro' && !pr.holder && pr.body && P.cars.some((c) => c.spec.stunt && c.body.position.distanceTo(pr.body.position) < 9)) { st.fire = { t: +st.tl.toFixed(2) }; break; }
        // la prise s'arrête quand toutes les voitures se sont arrêtées un moment
        const moving = P.cars.some((c) => c.kind === 'car' && !c.dead && (c.seats[0] || c.robot) && c.body.velocity.length() > 1.5);
        this.calm = moving ? 0 : this.calm + dt;
        if (!st.ended && ((st.tl > TAKE_MIN && this.calm > CALM_TIME) || this.cut || st.tl > TAKE_MAX)) { st.ended = true; st.stT = 1.5; }
        // exploits : points et petits textes
        for (const e of P.events) {
          st.evId = (st.evId || 0) + 1;
          st.ev.push([st.evId, e.txt, e.pts, e.x, e.y, e.z]);
          if (e.txt === 'TONNEAU' || e.txt === 'SALTO') { this.slowT = 0.6; if (!(this.cool.tonneau > 0)) { this.cool.tonneau = 8; this.sayAll('tonneau'); } }
          if (e.txt === 'DANS LE TROU' && !(this.cool.trou > 0)) { this.cool.trou = 8; this.sayAll('trou'); this.slowT = 0.8; }
          if (e.txt.includes('ÉJECTÉ') && !(this.cool.ej > 0)) { this.cool.ej = 8; this.sayAll('ejecte'); this.slowT = 0.7; }
        }
        if (st.ev.length > 10) st.ev.splice(0, st.ev.length - 10);
        P.events = [];
        st.score = P.score; st.stats = { ...P.stats };
        // fin de la prise sans photo : si l'appareil a été posé sur son pied, il a gardé sa meilleure photo
        if (st.ended && !st.photo && !this.autoShot) {
          this.autoShot = true;
          const c = this.cand;
          if (c) { this.net.broadcast('photoimg', { img: c.img, name: 'Appareil posé (auto)' }); this.net.act('photo', { pts: c.pts, tags: c.tags, name: 'Appareil posé (auto)', auto: true, all: c.all, allAir: c.allAir }); }
          else if (this.camHolder()) { st.photo = { pts: 0, tags: [['Pas de photo prise !', 0]], name: esc(this.nameOf(this.camHolder())).slice(0, 16), auto: true }; this.sayAll('rate'); }
          else this.takePhoto(true);
        }
        if (st.ended && st.stT <= -2 && !st.photo) st.photo = { pts: 0, tags: [['Pas de photo', 0]], name: 'Appareil posé', auto: true };
        if (st.photo && st.ended && st.stT <= 0) this.hostResult();
      } else { P.events = []; this.autoShot = false; }
    } else this.modeTick(dt);
    // explosions et nitro : effets chez tout le monde
    for (const b of P.booms) { this.net.broadcast('boom', b); if (b.crush) { if (!(this.cool.crush > 0)) { this.cool.crush = 6; this.sayAll('crush'); } } else if (!b.nitro && !(this.cool.boum > 0)) { this.cool.boum = 6; this.sayAll('boum'); } }
    P.booms = [];
    // éjections : les cascadeurs sortent de la voiture (ils s'envolent chez eux)
    for (const c of P.cars) {
      if (!c.ejectReq || c.ejectSent) continue;
      c.ejectSent = true;
      const v = c.body.velocity;
      this.net.broadcast('eject', { car: c.id, ids: c.ejectReq, vx: v.x, vy: v.y, vz: v.z });
      c.seats = c.seats.map(() => 0); c.input = { th: 0, st: 0, br: 0, horn: 0, lift: 0, tilt: 0, boost: 0 };
    }
    if (gm === 'cascade') {
      if (st.s === 'result' && st.stT <= 0) {
        if (st.res.ok) {
          if (st.lv + 1 < LEVELS.length) this.hostLoad(st.lv + 1);
          else { st.s = 'fin'; st.stT = 12; this.sayAll('fin'); }
        } else this.hostLoad(st.lv, true);
      }
      if (st.s === 'fin' && st.stT <= 0) this.hostLoad(0);
    }
    // instantané
    const snap = P.snapshot();
    st.seats = P.cars.map((c) => [...c.seats]);
    snap.st = { ...st, ev: [...st.ev], lamps: st.lamps.map((l) => [+l[0].toFixed(2), +l[1].toFixed(2), +l[2].toFixed(2), l[3]]) };
    this.applySnap(snap, true);
    this.snapT -= dt;
    if (this.snapT <= 0 && this.net.online) {
      this.snapT = SNAP_DT;
      const msg = { t: 's', ...snap, cars: this.deltaCars(snap.cars, st.gen), T: performance.now() };
      if (st.fo) msg.st = { ...msg.st, fo: this.alleger(st.fo) };
      if (this.police && (this.polN = (this.polN || 0) + 1) % 3 === 0) msg.pol = this.police.encode(); // la police : 10 fois par seconde
      // rocher à fossiles : de temps en temps (et quand quelqu'un arrive), la liste des coups du rocher en cours
      if (this.fossil && st.gm === 'fossile') { this.foSyncT = (this.foSyncT ?? 0) - SNAP_DT; if (this.foSyncT <= 0) { this.foSyncT = 2.5; msg.fh = { rk: this.fossil.rk, h: this.fossil.log }; } }
      this.net.send(msg);
    }
  }

  // fin de la prise : points x photo, défi réussi ?
  hostResult() {
    const st = this.hs, L = this.lvl(st), P = this.phys;
    const g = L.goal, val = P.stats[g.k] || 0;
    const goalOk = g.k.startsWith('photo') ? !!st.photo[g.k] : val >= g.n;
    // seuls comptent les points de la photo ; le défi est une suggestion qui rapporte +25 %
    const bonus = goalOk ? Math.round(st.photo.pts * 0.25) : 0;
    const total = st.photo.pts + bonus;
    const ok = total >= L.target;
    st.res = { pts: st.photo.pts, bonus, total, target: L.target, goalOk, val: Math.round(val), ok, unlock: ok ? L.unlock || null : null };
    st.s = 'result'; st.stT = RESULT_TIME;
    P.take = false; P.lockStunt = true; st.ended = false;
    this.sayAll(ok ? 'reussi' : 'rejete');
    if (ok) { const best = +(localStorage.getItem('tass-lv') || 0); if (st.lv + 1 > best) localStorage.setItem('tass-lv', String(st.lv + 1)); }
  }

  // beaucoup de voitures : celles qui ne bougent pas sont envoyées comme 0 (image complète chaque seconde)
  deltaCars(cars, gen) {
    this.keyT = (this.keyT || 0) + 1;
    const key = this.sentGen !== gen || this.keyT >= 30 || cars.length < 12;
    if (key) { this.keyT = 0; this.sentGen = gen; this.sentCars = cars; return cars; }
    const near = (a, b, n, e) => { for (let i = 0; i < n; i++) if (Math.abs(a[i] - b[i]) > e) return false; return true; };
    const out = cars.map((c, i) => {
      const p = this.sentCars[i];
      if (p && Math.abs(c[7]) < 0.05 && Math.abs(c[8]) < 0.05 && Math.abs(c[9]) < 0.05 && near(c, p, 7, 0.004) && JSON.stringify(c.slice(16)) === JSON.stringify(p.slice(16))) return 0;
      this.sentCars[i] = c;
      return c;
    });
    return out;
  }
  // Lindomitus : les longues listes (pépites, tas, trous…) ne partent que si elles ont changé, et une fois par seconde pour les nouveaux venus
  alleger(fo) {
    const L = (this.foEnv ||= { t: 0, v: {} }), tout = ++L.t % 30 === 0, out = { ...fo }, idem = [];
    for (const k of ['po', 'ta', 'ou', 'jh', 'pp', 'col', 'sc']) { const v = JSON.stringify(fo[k] ?? null); if (!tout && L.v[k] === v) { delete out[k]; idem.push(k); } L.v[k] = v; }
    out.idem = idem; return out;
  }
  receiveSnap(m) {
    if (m.st?.fo?.idem) { const p = (this.foRec ||= {}); for (const k of m.st.fo.idem) m.st.fo[k] = p[k]; for (const k of ['po', 'ta', 'ou', 'jh', 'pp', 'col', 'sc']) p[k] = m.st.fo[k]; delete m.st.fo.idem; }
    if (m.fh) { if (this.fossil) this.fossil.pendingLog = m.fh; else this.fossilPending = m.fh; }
    if (m.pol) { this.ensurePolView(); this.polView.push(decodePolice(m.pol), performance.now() / 1000); }
    if (m.cars) {
      if (this.fullGen !== m.st.gen) { this.fullGen = m.st.gen; this.fullCars = null; }
      const base = this.fullCars;
      if (m.cars.some((c) => c === 0) && !base) return; // on attend une image complète
      m.cars = m.cars.map((c, i) => (c === 0 ? base[i] : c));
      if (m.cars.some((c) => !c)) return;
      this.fullCars = m.cars;
    }
    m.at = performance.now() / 1000;
    this.buf.push(m);
    if (this.buf.length > 30) this.buf.shift();
    this.lastSnap = m;
  }

  clientUpdate() {
    if (!this.buf.length) return;
    const rt = performance.now() / 1000 - INTERP;
    let a = this.buf[0], b = this.buf[0];
    for (let i = 0; i < this.buf.length - 1; i++) { if (this.buf[i].at <= rt && this.buf[i + 1].at >= rt) { a = this.buf[i]; b = this.buf[i + 1]; break; } }
    if (rt > this.buf[this.buf.length - 1].at) a = b = this.buf[this.buf.length - 1];
    const k = a === b ? 0 : (rt - a.at) / (b.at - a.at);
    if (a.st.gen !== b.st.gen) { this.applySnap(b, false); return; }
    const lerpPose = (x, y, extra) => {
      const out = [...y];
      for (let i = 0; i < 3; i++) out[i] = x[i] + (y[i] - x[i]) * k;
      const qa = new THREE.Quaternion(x[3], x[4], x[5], x[6]), qb = new THREE.Quaternion(y[3], y[4], y[5], y[6]);
      qa.slerp(qb, k); out[3] = qa.x; out[4] = qa.y; out[5] = qa.z; out[6] = qa.w;
      if (extra) for (const i of [7, 8, 9, 10, 11, 12, 13, 14, 15, 17, 19, 20, 21, 22, 28]) if (x[i] != null && typeof y[i] === 'number') out[i] = x[i] + (y[i] - x[i]) * k;
      return out;
    };
    const snap = {
      st: b.st,
      cars: b.cars.map((c, i) => (a.cars[i] ? lerpPose(a.cars[i], c, true) : c)),
      props: (b.props || []).map((c, i) => (a.props?.[i] ? lerpPose(a.props[i], c, false) : c)),
    };
    this.applySnap(snap, b !== this.appliedRaw);
    this.appliedRaw = b;
  }

  applySnap(snap, fresh) {
    const st = snap.st;
    const prev = this.st;
    if (st.gen !== this.shownGen) this.buildLevel(st);
    if (prev.s !== st.s || prev.gen !== st.gen) this.onState(st.s, st, prev);
    this.st = st;
    snap.cars.forEach((s, i) => {
      const c = this.cars[i]; if (!c) return;
      c.apply(s); c.raw = s; c.seats = st.seats[i] || c.seats;
    });
    (snap.props || []).forEach((s, i) => {
      const g = this.props[i]; if (!g) return;
      g.position.set(s[0], s[1], s[2]); g.quaternion.set(s[3], s[4], s[5], s[6]);
      g.userData.holder = s[7] || 0; g.visible = !s[8] && !(g.userData.holder && g.userData.type === 'trepied'); g.userData.kmh = s[9] || 0;
    });
    // nouveaux exploits : petits textes à l'écran (et on retient où ils ont eu lieu : la photo ne compte que ce qu'elle montre)
    for (const [id, txt, pts, x, y, z] of st.ev || []) {
      if (id <= this.seenEv) continue;
      this.seenEv = id;
      this.hud.pop(txt, pts);
      if (y != null && y > -50) (this.recentEv ||= []).push({ t: this.t, txt, pts, p: new THREE.Vector3(x, y, z) });
    }
    if (this.recentEv?.length) this.recentEv = this.recentEv.filter((e) => this.t - e.t < 1.6);
    if (fresh) this.detectImpacts();
    this.syncSeat();
  }

  detectImpacts() {
    const now = this.t;
    if (this.lastImpactCheck && now - this.lastImpactCheck < SNAP_DT * 0.9) return;
    this.lastImpactCheck = now;
    this.cars.forEach((c, i) => {
      const lv = this.lastVel[i];
      if (lv) {
        const dv = Math.hypot(c.vel.x - lv.x, c.vel.y - lv.y, c.vel.z - lv.z);
        if (dv > 3.2) {
          A.crash(c.pos, dv);
          this.fx.sparks(c.pos.clone().add(new THREE.Vector3(0, 0.2, 0)), Math.min(40, Math.round(dv * 2.5)));
          this.fx.dust(c.pos, 6);
          const mine = this.me.seat?.car === i;
          const d = mine ? 0 : this.me.pos.distanceTo(c.pos);
          this.shake = Math.max(this.shake, Math.min(1, dv / 10) * Math.max(0, 1 - d / 30) * (mine ? 1.4 : 0.8));
        }
      }
      this.lastVel[i] = c.vel.clone();
    });
  }

  onBoom(m) {
    const p = new THREE.Vector3(m.x, m.y, m.z);
    if (m.crush) { // rouleau compresseur : CRUNCH, tôle et poussière
      A.crash(p, 30); A.thud(p); this.fx.sparks(p, 30); this.fx.dust(p, 14); this.hud.pop('APLATIE !', 0);
      this.shake = Math.max(this.shake, Math.max(0, 0.8 - this.me.pos.distanceTo(p) / 30)); return;
    }
    if (m.nitro) { A.whoosh?.(); for (let i = 0; i < 10; i++) this.fx.spawn(p, { color: 0x40b0ff, size: 0.8, grow: 1.5, life: 0.5, opacity: 0.8, additive: true, vel: new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3) }); return; }
    this.booms.push({ p, t: this.t });
    A.crash(p, 40); A.crash(p, 25);
    this.fx.flash(p);
    for (let i = 0; i < 26; i++) this.fx.spawn(p, { color: [0xffd040, 0xff7a10, 0xff3010][i % 3], size: 1.2, grow: 3.2, life: 0.7 + Math.random() * 0.5, opacity: 0.95, additive: true, vel: new THREE.Vector3((Math.random() - 0.5) * 12, Math.random() * 9, (Math.random() - 0.5) * 12) });
    for (let i = 0; i < 16; i++) this.fx.spawn(p.clone().add(new THREE.Vector3(0, 1, 0)), { color: 0x222222, size: 1.5, grow: 4, life: 2.5 + Math.random(), opacity: 0.55, vel: new THREE.Vector3((Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 3) });
    this.fx.sparks(p, 40);
    const d = this.me.pos.distanceTo(p);
    this.shake = Math.max(this.shake, Math.max(0, 1.2 - d / 40));
  }

  modeEnterLabel(st) {
    if (st.gm === 'fossile') return '';
    if (st.gm === 'tank') return st.s === 'attente' ? 'COMMENCER' : st.s === 'fin' ? 'REJOUER' : '';
    if (st.gm === 'coop') return st.s === 'attente' ? 'COMMENCER' : st.s === 'jeu' ? 'RECOMMENCER L\'ESSAI' : st.s === 'fin' ? 'REJOUER' : '';
    if (st.s === 'attente') return st.gm === 'trou' ? 'COMMENCER LA COURSE' : 'COMMENCER (manche 1)';
    if (st.s === 'pose') return `PARTEZ ! (manche ${st.manche || 1})`;
    if (st.s === 'fin') return 'REJOUER';
    return '';
  }
  modeHud(st) {
    const hud = this.hud, gm = st.gm, T = TEAMS;
    const mmss = (t) => `${Math.floor((t || 0) / 60)}:${String(Math.floor((t || 0) % 60)).padStart(2, '0')}`;
    const team = (t, txt) => `<b style="color:${T[t].css}">${T[t].name} ${txt}</b>`;
    const solo = this.solo, myT = this.teamOf(this.myId());
    let phase = '', line = '', scr = {};
    if (gm === 'fossile') {
      const fo = st.fo || {}, F = this.fossil, fos = F?.fos || [];
      const done = fos.filter((f) => f.s >= 1).length;
      hud.top(`${GM_NAMES.fossile} <span class="phase">ROCHER N°${fo.n || 1}</span>`, '', `Trésors sortis : <b>${done} / ${fos.length}</b> · caisse commune : <b>${Math.round(fo.money || 0)} 💰</b>`, false);
      this.arena.drawScreen({ title: `ROCHER N°${fo.n || 1}`, timer: `${Math.round(fo.money || 0)}`, cars: 'CRÉDITS DU MUSÉE', note: `${done} / ${fos.length} trésors · tapez, déterrez, vendez !`, color: '#ffd21a' });
      hud.wait(false);
      return;
    }
    if (gm === 'tank') {
      const tk = st.tk || {}, w = tk.wave || 0, rest = (tk.left || 0) + (tk.al || 0);
      phase = { attente: 'En attente', count: 'ILS ARRIVENT…', jeu: `● VAGUE ${w}/${WAVES.length}`, vague: 'VAGUE REPOUSSÉE', fin: st.win ? 'VICTOIRE' : 'CHAR DÉTRUIT' }[st.s] || '';
      line = `Vague <b>${w || 1}/${WAVES.length}</b> · police restante : <b>${rest}</b> · voitures détruites : <b>${tk.kills || 0}</b>`;
      scr = { title: 'AVIS DE RECHERCHE · CHAR VOLÉ', timer: String(tk.kills || 0), cars: 'VOITURES DE POLICE DÉTRUITES', note: `Vague ${w || 1} sur ${WAVES.length}` };
    } else if (gm === 'coop') {
      const D = COOP_LEVELS[st.lv || 0] || COOP_LEVELS[0], c = (st.cnt || [0])[0], n = (st.need || [0])[0];
      phase = { attente: 'En attente', count: 'PRÊTS…', jeu: '● ESSAI EN COURS', reussi: 'RÉUSSI !', fin: 'TERMINÉ' }[st.s] || '';
      line = `Essai n°${(st.lv || 0) + 1}/${COOP_LEVELS.length} : <b>${D.name}</b> · voitures dans le trou : <b>${c} / ${n}</b>`;
      scr = { title: `ESSAI N°${(st.lv || 0) + 1} · ${D.name.toUpperCase()}`, timer: `${c} / ${n}`, cars: phase, note: D.brief };
    } else if (gm === 'trou') {
      const c = st.cnt || [0, 0], n = st.need || [0, 0];
      phase = { attente: 'En attente', count: 'PRÊTS…', jeu: '● COURSE EN COURS', fin: 'TERMINÉ' }[st.s] || '';
      line = solo ? `${team(0, `${c[0]} / ${n[0]}`)} voitures dans le trou${st.best ? ` · record : ${mmss(st.best)}` : ''}`
        : `${team(0, `${c[0]} / ${n[0]}`)} &nbsp;·&nbsp; ${team(1, `${c[1]} / ${n[1]}`)} · Ton équipe : ${team(myT, '')}`;
      scr = { title: 'COURSE AU TROU', timer: mmss(st.tl), cars: solo ? `${c[0]} / ${n[0]} DANS LE TROU` : `${c[0]} ORANGE · ${c[1]} BLEU`, note: 'Mettez toutes vos voitures dans le trou !' };
    } else {
      const p = st.pts || [0, 0], l = st.laps || [0, 0];
      phase = { attente: 'En attente', count: 'PRÊTS…', course: '● COURSE', manche: 'ARRIVÉE !', pose: 'POSE TON ACCESSOIRE', fin: 'TERMINÉ' }[st.s] || '';
      line = `${team(0, `${p[0]} pt${p[0] > 1 ? 's' : ''}`)} (tour ${Math.min(CHARS_LAPS, l[0] + 1)}/${CHARS_LAPS}) &nbsp;·&nbsp; ${team(1, `${p[1]} pt${p[1] > 1 ? 's' : ''}`)} (tour ${Math.min(CHARS_LAPS, l[1] + 1)}/${CHARS_LAPS}) · premier à ${CHARS_WIN} · ${solo ? 'tu es ' : 'Ton équipe : '}${team(myT, '')}`;
      const ctn = CAR_TYPES[charsType(st)].name;
      line += ` · voiture : <b>${ctn}</b>`;
      scr = { title: `MANCHE ${st.manche || 1} · ${ctn}`, timer: `${p[0]} - ${p[1]}`, cars: phase, note: `${CHARS_LAPS} tours · voiture cassée ? grue, chariot ou poussez à deux` };
    }
    hud.top(`${GM_NAMES[gm]} <span class="phase ${st.s === 'jeu' || st.s === 'course' ? 'take' : st.s}">${phase}</span>`, st.s === 'jeu' || st.s === 'course' ? mmss(st.tl) : st.s === 'count' ? String(Math.max(1, Math.ceil(st.stT))) : '', line, false);
    this.arena.drawScreen({ ...scr, color: st.s === 'jeu' || st.s === 'course' ? '#ff4040' : '#7fd4ff' });
    const intro = gm === 'tank' ? `Vous avez volé un char d'assaut, perdus au milieu des champs. Toute la police arrive : ${WAVES.length} vagues, de plus en plus nombreuses (jusqu'à ${WAVES[WAVES.length - 1]} voitures !).<br>4 postes dans le char : <b>pilote</b>, <b>canonnier</b> (obus), <b>mitrailleur</b>, <b>mécano</b> (répare le feu, la chenille, la tourelle). Tab pour changer de poste. Écrasez-les !`
      : gm === 'coop' ? `Crash-Trou en équipe : ${COOP_LEVELS.length} essais de plus en plus durs. À chaque essai, mettez TOUTES les voitures dans le trou.<br>Chaque voiture a son caractère (Guimauve, Brique, Toupie, Fusée…). Poussez à deux, prenez la grue, sautez, évitez le laser.` : gm === 'trou' ? (solo ? 'Mets les 25 voitures ORANGE dans le trou le plus vite possible.' : 'Deux équipes, 25 voitures chacune. La première équipe qui a mis toutes ses voitures dans le trou gagne.') + '<br>Certaines sont en panne (pneu crevé, moteur HS, double volant, remorque…) : poussez-les à deux, ou prenez le chariot et la grue.'
      : `Une voiture par équipe, ${CHARS_LAPS} tours de piste. La première arrivée marque 1 point (premier à ${CHARS_WIN}).<br>Après chaque manche, chaque équipe pose un nouvel accessoire sur la piste. Voiture cassée ? grue, chariot, ou poussez-la à deux.`;
    { const sb = document.getElementById('start'); if (sb && sb.dataset.gm !== gm) { sb.dataset.gm = gm; sb.textContent = 'Commencer la partie'; } }
    hud.wait(st.s === 'attente', `${intro}<br><br>` + (this.isHost ? (IS_MOBILE ? 'Appuie sur <b>Commencer</b>.' : 'Appuie sur <b>Entrée</b> pour commencer.') : 'L\'hôte va lancer la partie…'), this.isHost, solo ? '' : this.net.code);
  }
  modeState(s, st, prev) {
    const hud = this.hud, T = TEAMS;
    hud.result(null); hud.toggle('polaroid', false);
    const team = (t) => `<span style="color:${T[t].css}">${T[t].name}</span>`;
    if (st.gm === 'fossile') return;
    if (s === 'jeu' || s === 'course') A.alarm();
    if (s === 'attente' && st.gm === 'chars') { const ct = CAR_TYPES[charsType(st)]; hud.big(`Manche ${st.manche || 1} : ${ct.name}`, '#ffc61a', 6, ct.desc); }
    if (st.gm === 'tank') {
      const tk = st.tk || {};
      if (s === 'count') { hud.big('ILS ARRIVENT !', '#4fa0ff', 3.5, 'Montez dans le char (E) : pilote, canonnier, mitrailleur, mécano.'); A.alarm(); }
      if (s === 'jeu') { hud.big(`VAGUE ${tk.wave || 1}`, '#ff4040', 3, `${WAVES[(tk.wave || 1) - 1]} voitures de police`); A.alarm(); }
      if (s === 'vague') { hud.big('VAGUE REPOUSSÉE !', '#9be02a', 4, 'Le char récupère un peu de blindage. La suivante arrive…'); A.success(); }
      if (s === 'fin') {
        const txt = `Vague ${tk.wave} · ${tk.kills} voitures de police détruites${tk.best ? ` · record : vague ${Math.floor(tk.best / 1000)}, ${tk.best % 1000} voitures` : ''}<br>Entrée pour rejouer.`;
        if (st.win) { hud.big('LA POLICE ABANDONNE !', '#9be02a', 12, txt); A.success(); } else { hud.big('CHAR DÉTRUIT', '#ff4040', 12, txt); A.fail(); }
      }
      return;
    }
    if (st.gm === 'coop') {
      const D = COOP_LEVELS[st.lv || 0] || COOP_LEVELS[0];
      if (s === 'count') { hud.big(`Essai n°${(st.lv || 0) + 1} : ${D.name}`, '#ffc61a', 5.5, D.brief); A.alarm(); }
      if (s === 'reussi') { hud.big('ESSAI RÉUSSI !', '#7fd4ff', 4, (st.lv || 0) + 1 < COOP_LEVELS.length ? 'Essai suivant dans un instant…' : ''); A.success(); }
      if (s === 'fin') { hud.big(`LES ${COOP_LEVELS.length} ESSAIS SONT RÉUSSIS !`, '#7fd4ff', 12, 'É.V.A. est presque impressionnée. Entrée pour rejouer.'); A.success(); }
      return;
    }
    if (s === 'manche') { hud.big(`${T[st.win].name} GAGNE LA MANCHE !`, T[st.win].css, 4, `Score : ${team(0)} ${st.pts[0]} - ${st.pts[1]} ${team(1)}`); A.success(); }
    if (s === 'pose') {
      const g = st.gifts || [], my = this.teamOf(this.myId());
      const nm = (k) => (PROPS[k]?.name || k).toLowerCase();
      const ct = CAR_TYPES[charsType(st)];
      hud.big(`Manche ${st.manche} : posez vos accessoires`, '#ffc61a', 7, `Ton équipe (${team(my)}) reçoit : <b>${nm(g[my])}</b>, à votre dépôt.<br>Posez-le sur la piste pour gêner l'autre équipe (grue pour les structures), puis l'hôte appuie sur Entrée.<br><br>Voiture de la manche : <b>${ct.name}</b> · ${ct.desc}`);
      A.alarm();
    }
    if (s === 'fin') {
      if (st.gm === 'trou' && this.solo) hud.big('TOUTES DANS LE TROU !', '#7fd4ff', 10, `Temps : <b>${Math.floor(st.tl / 60)} min ${Math.floor(st.tl % 60)} s</b>${st.best ? ` · record : ${Math.floor(st.best / 60)} min ${st.best % 60} s` : ''}<br>Entrée pour rejouer.`);
      else hud.big(`L'ÉQUIPE ${T[st.win].name} GAGNE !`, T[st.win].css, 10, st.gm === 'chars' ? `Score final : ${st.pts[0]} - ${st.pts[1]}. Entrée pour rejouer.` : 'Toutes leurs voitures sont dans le trou. Entrée pour rejouer.');
      A.success();
    }
  }
  onState(s, st, prev) {
    if (st.gm && st.gm !== 'cascade') { this.modeState(s, st, prev); return; }
    const L = LEVELS[st.lv];
    const me = this.myId();
    this.hud.result(null);
    if (s === 'prep') {
      const camTxt = st.cam ? (st.cam === me ? '📷 C\'est TOI le photographe. <b>Clic gauche</b> = photo, <b>clic droit</b> = zoom, <b>F</b> = poser / reprendre l\'appareil. Entraîne-toi maintenant (photos d\'essai illimitées) : pendant la prise, UNE seule photo !' : `📷 Photographe : ${esc(this.nameOf(st.cam))}`) : '📷 L\'appareil photo : porte-le (F) près de l\'endroit où ça va casser. Posé, il photographie tout seul pendant la prise (ou F en voiture pour déclencher). Tu peux aussi le garder en main et photographier la voiture robot.';
      this.hud.big(`Niveau ${st.lv + 1} : ${L.name}`, '#ffc61a', 8, `${L.brief}<br><b>Objectif :</b> ${L.target} pts sur la PHOTO (seul ce qu'elle montre compte)<br><b>Défi suggéré</b> (+25 %) : ${L.goal.t}${L.dark ? '<br>🔦 Nuit : un joueur va à la <b>régie</b> (pupitre au pied de la tour) et pilote les projecteurs.' : ''}<br>${camTxt}<br>🚗 <b>Essai à blanc</b> : conduisez la voiture de cascade, elle ne s'abîme pas (on sort : tout revient en place). 🎆 Feux d'artifice au dépôt : posez-les (F), l'artificier les allume avec <b>G</b> au moment de la photo.<br>🎬 Quand tout est prêt : ramassez le <b>clap</b> (au dépôt, à côté de l'appareil photo) et cliquez pour le faire claquer. Action !`);
      A.alarm();
    }
    if (s === 'take') { this.replaySent = false; this.photoDone = false; this.cand = null; this.replayBuf = []; this.replay = null; this.hud.replay(null); }
    this.hud.toggle('polaroid', false);
    if (s === 'result') {
      this.hud.big('COUPEZ !', '#ff5050', 1.2);
      A.flashPop();
      this.hud.result(st, L, this.lastPhoto, LEVELS.length);
      if (st.res?.ok) A.success(); else A.fail();
    }
    if (s === 'fin') { this.hud.big('TOUS LES NIVEAUX SONT TOURNÉS', '#7fd4ff', 10, 'Bravo, les cascadeurs ! On recommence depuis le début dans un instant.'); A.success(); }
  }
  nameOf(id) { return this.net.roster.find((p) => p.id === id)?.name || 'quelqu\'un'; }

  buildLevel(st) {
    this.shownGen = st.gen;
    const L = this.lvl(st);
    this.arena.buildLevel(L);
    this.arena.setDark(!!L.dark);
    this.renderer.toneMappingExposure = L.arena === 'cathedrale' ? 1.3 : 1.0;
    if (L.fossile) this.ensureFossil().addColliders(this.arena);
    else if (this.fossil) { this.fossil.dispose(); this.fossil = null; }
    for (const c of this.cars) c.dispose();
    A.stopEngines();
    this.cars = L.cars.map((spec, i) => {
      const kind = spec.kind || 'car', V = VEH[kind];
      const c = kind === 'car' ? new CarMesh(this.scene, spec, i) : new EnginMesh(this.scene, spec, i);
      c.apply([spec.x, V.spawnY - 0.08, spec.z, 0, Math.sin(spec.yaw / 2), 0, Math.cos(spec.yaw / 2), 0, 0, 0, 0, V.rest, V.rest, V.rest, V.rest, 0, 0, 0]);
      if (spec.rocket) { const r = makeRocket(3.2); r.position.set(0, 1.45, -0.3); c.group.add(r); c.rocket = r; }
      if ((L.dark || spec.tank) && kind !== 'remorque') {
        const sp = new THREE.SpotLight(0xffe6b0, 60, 40, 0.5, 0.7, 1.4);
        const front = spec.tank ? 3.3 : kind === 'car' ? 2.1 : V.hz + 0.2;
        sp.position.set(0, 0.25, front); sp.target.position.set(0, -0.6, front + 10);
        c.group.add(sp, sp.target); c.headlight = sp;
      }
      return c;
    });
    this.lastVel = [];
    this.buildSpotRig(L);
    for (const g of this.props) this.scene.remove(g);
    this.props = L.propList.map((sp) => {
      const g = makePropMesh(sp.type);
      g.userData.type = sp.type;
      const P = PROPS[sp.type];
      g.position.set(sp.x, sp.y ?? (P.box ? P.box[1] : 0), sp.z); g.rotation.y = sp.yaw;
      this.scene.add(g);
      return g;
    });
    for (const l of this.lamps) this.scene.remove(l);
    this.lamps = (L.lamps || []).map(() => this.makeLamp());
    this.seenEv = 0; this.booms = [];
    if (L.tank) this.ensurePolView();
    this.me.mode = 'foot'; this.me.seat = null; this.prevSeat = null; this.ejected = null;
    this.respawn();
  }

  ensureFossil() {
    if (!this.fossil) {
      this.fossil = new FossilMode(this);
      if (this.fossilPending) { this.fossil.pendingLog = this.fossilPending; this.fossilPending = null; }
    }
    return this.fossil;
  }

  makeLamp() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.16), new THREE.MeshStandardMaterial({ color: 0xffc61a, roughness: 0.5 }));
    body.position.y = 0.14; g.add(body);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.02), new THREE.MeshBasicMaterial({ color: 0xfff2c8 }));
    glass.position.set(0, 0.16, 0.085); g.add(glass);
    const light = new THREE.PointLight(0xffdca0, 30, 22, 1.3); light.position.set(0, 0.6, 0.15); g.add(light);
    g.userData.light = light;
    this.scene.add(g);
    return g;
  }

  respawn() {
    const tc = this.st.gm === 'tank' && this.cars[0];
    if (tc && tc.pos.lengthSq() > 1) {
      const a = tc.yaw() + Math.PI / 2, d = 5 + (this.mySlot % 4);
      this.me.pos.set(Math.max(-145, Math.min(145, tc.pos.x + Math.sin(a) * d)), 0, Math.max(-145, Math.min(145, tc.pos.z + Math.cos(a) * d))); this.me.vel.set(0, 0, 0); this.me.mode = 'foot';
      this.me.yaw = a; this.wantYaw = a; return;
    }
    const sp = spawnPoint(this.mySlot);
    this.me.pos.set(sp.x, 0, sp.z); this.me.vel.set(0, 0, 0); this.me.mode = 'foot';
    this.me.yaw = sp.yaw;
    this.wantYaw = sp.yaw;
  }

  // ---------- mon siège ----------
  syncSeat() {
    const id = this.myId();
    let seat = null;
    this.cars.forEach((c, i) => { const s = (c.seats || []).indexOf(id); if (s >= 0) seat = { car: i, idx: s }; });
    const had = this.prevSeat;
    if (seat && (!had || had.car !== seat.car || had.idx !== seat.idx)) {
      const c = this.cars[seat.car];
      this.me.mode = 'seat'; this.me.seat = seat; this.wantYaw = Math.PI; this.wantPitch = -0.08;
      this.chase = c.kind !== 'car' || !!c.spec?.tank;
      if (c.spec?.tank && (seat.idx === 1 || seat.idx === 2)) { this.wantYaw = c.yaw() + Math.PI; this.wantPitch = -0.04; }
      if (c.spec?.tank) this.hud.big(`Poste : ${TANK_SEATS[seat.idx]}`, '#9be02a', 2.2, ['ZQSD pour rouler (il tourne sur place). Tab : changer de poste.', 'Vise avec la souris, clic gauche : TIRER un obus. Clic droit : viseur.', 'Clic gauche maintenu : mitrailleuse. Attention à la surchauffe.', 'Clic gauche maintenu : réparer (feu, chenille, tourelle, blindage).'][seat.idx]);
      A.door(c.pos);
    }
    if (!seat && had) {
      const c = this.cars[had.car];
      if (c && this.ejected && this.ejected.car === had.car) {
        // éjecté par le pare-brise : on vole !
        const v = this.ejected.v; this.ejected = null;
        const p = c.seatWorld(had.idx);
        this.me.pos.set(p.x, p.y + 0.4, p.z);
        this.me.vel.set(v.x * 1.05, Math.max(5, v.y + 6), v.z * 1.05);
        this.me.mode = 'fly'; this.me.flyT = 1.6; this.me.onGround = false; this.me.seat = null;
        this.shake = 1.2; this.hud.hit();
      } else {
        if (c) {
          const [sx, , sz] = c.V.seats[had.idx];
          const side = new THREE.Vector3((Math.sign(sx) || 1) * (c.V.hx + 0.6), 0, sz).applyQuaternion(c.quat).add(c.pos);
          this.me.pos.set(side.x, Math.max(0, c.pos.y - 0.7), side.z);
          this.me.vel.set(c.vel.x, 0, c.vel.z);
          this.wantYaw = c.yaw() + Math.PI;
          A.door(c.pos);
        }
        this.me.mode = 'foot'; this.me.seat = null;
      }
      this.chase = false;
    }
    this.prevSeat = seat;
  }

  // l'objet touché par un ping (tous les modes) : voiture, engin, accessoire ou joueur
  objetTouche(o) {
    for (let x = o; x; x = x.parent) {
      const c = this.cars.findIndex((k) => k.group === x); if (c >= 0) return { o: 'voiture', i: c };
      const p = this.props.indexOf(x); if (p >= 0) return { o: 'accessoire', i: p };
      for (const [id, d] of this.dummies) if (d.d.group === x) return { o: 'joueur', i: id };
    }
    return null;
  }
  objetPing(t, i) {
    if (t === 'joueur' && i === this.myId()) return { meshes: [], nom: 'TOI !', h: 2.2, vu: () => false, pos: () => this.me.pos.clone() };
    const c = t === 'voiture' ? this.cars[i] : null, pr = t === 'accessoire' ? this.props[i] : null, d = t === 'joueur' ? this.dummies.get(i) : null, g = c?.group || pr || d?.d.group; if (!g) return null;
    const meshes = []; g.traverseVisible((m) => { if (m.isMesh && !m.isInstancedMesh && !m.isSkinnedMesh && ![].concat(m.material)[0]?.transparent) meshes.push(m); });
    const nom = c ? (c.kind === 'car' ? c.spec.name || (c.spec.tank ? 'Char' : c.spec.cible ? 'Voiture cible' : 'Voiture') : ENGIN_NAME[c.kind]) : pr ? PROPS[pr.userData.type]?.name || 'Accessoire' : d.n;
    return { meshes: meshes.slice(0, 60), nom: nom[0].toUpperCase() + nom.slice(1), h: c ? 1.9 : d ? 2.2 : 1.3, vu: () => g.visible && !!g.parent, pos: () => (g.parent ? g.getWorldPosition(new THREE.Vector3()) : null) };
  }

  // ---------- boucle ----------
  update(dt, input) {
    this.t += dt;
    if (this.wantYaw != null) { input.yaw = this.wantYaw; input.pitch = this.wantPitch ?? -0.05; this.wantYaw = null; this.wantPitch = null; }
    if (this.isHost) this.hostUpdate(dt); else this.clientUpdate();
    const me = this.me, st = this.st, id = this.myId();
    const gmode = st.gm || 'cascade';
    // zone interdite (Crash-Trou coop) : le laser brûle le mannequin à pied, il revient au départ
    { const Lz = this.lvl(st).zone; if (Lz && me.mode === 'foot' && inZone(Lz, me.pos.x, me.pos.z)) { this.hud.big('BRÛLÉ PAR LE LASER', '#ff4040', 1.5, 'Zone interdite aux mannequins'); A.fail?.(); this.respawn(); } }
    const prepping = gmode === 'cascade' ? st.s === 'prep' || st.s === 'attente' : (gmode === 'trou' || gmode === 'coop') ? true : st.s === 'pose' || st.s === 'attente';
    const holdCam = gmode === 'cascade' && this.holdsCam();
    if (input.pingPressed) this.reperes.montrer();
    this.reperes.update(dt);
    if (gmode === 'fossile' && this.fossil && this.fossil.update(dt, input)) input.enterPressed = false;
    // E : bouton rouge, ou monter / descendre
    if (input.enterPressed) {
      if (this.spotCtl) { this.spotCtl = false; this.net.act('spot', { on: 0 }); }
      else if (me.mode === 'seat') this.net.act('exit');
      else if (me.mode === 'foot') {
        if (this.nearDesk()) { if (this.st.spot?.by && this.st.spot.by !== id) this.hud.big('La régie est occupée', '#ff7a6a', 1.2); else { this.spotCtl = true; this.hud.big('RÉGIE DES PROJECTEURS', '#7fd4ff', 2.5, 'Vise avec la souris : les projecteurs suivent. Éclaire la voiture, sinon la photo ne voit rien ! <b>E</b> pour quitter.'); } }
        else if (this.nearReset()) this.net.act('reset');
        else { const n = this.nearestCar(); if (n) this.net.act('enter', { car: n.id }); }
      }
    }
    // F : porter / poser (lampe ou petit accessoire) ; en voiture (sans caméraman) : photo avec la caméra sur pied
    if (input.lampPressed) {
      if (me.mode === 'foot') this.carryPress(prepping);
      else if (me.mode === 'seat' && st.s === 'take' && !this.camHolder() && !st.photo && !this.photoDone) this.takePhoto(true);
    }
    // R à pied : tourner l'accessoire porté (ou le gros accessoire le plus proche)
    if (input.flipPressed && me.mode === 'foot' && prepping) {
      const held = this.heldProp();
      if (held >= 0) this.net.act('rot', { i: held });
      else { const b = this.nearestBig(); if (b >= 0) this.net.act('rot', { i: b }); }
    }
    // le clap en main : clic = « Action ! »
    const heldI = this.heldProp();
    if (gmode === 'cascade' && heldI >= 0 && this.props[heldI].userData.type === 'clap' && input.hornPressed && me.mode === 'foot') { if (st.s === 'prep') this.net.act('clap'); }
    // l'appareil en main : clic gauche = photo (essais illimités en préparation, UNE seule pendant la prise), clic droit = zoom
    this.camZoom = holdCam && input.mouseR;
    if (holdCam && input.hornPressed) {
      if (st.s === 'prep' || st.s === 'attente') this.takePhoto(false, true);
      else if (st.s === 'count') this.hud.big('Attends « Action ! »', '#ffc61a', 1);
      else if (st.s === 'take' && !st.photo && !this.photoDone) this.takePhoto(false);
    }
    if (gmode === 'cascade' && !this.camHolder() && me.mode === 'foot' && input.hornPressed && st.s === 'take' && !st.photo && !this.photoDone) this.takePhoto(true);
    if (input.startPressed && gmode === 'cascade' && st.s === 'prep' && !(this.solo && IS_MOBILE)) this.hud.big('🎬 Il faut le CLAP', '#ffc61a', 2.5, 'Pour lancer la prise : ramasse le clap (F, près de l\'appareil photo au dépôt) puis clique pour le faire claquer.');
    if (input.startPressed && this.isHost && (st.s === 'attente' || st.s === 'prep' || ((st.gm || 'cascade') !== 'cascade' && (st.s === 'pose' || st.s === 'fin' || (st.gm === 'coop' && st.s === 'jeu'))))) this.net.act('start');
    if (input.chasePressed) this.chase = !this.chase;
    // G : allumer les feux d'artifice (pendant la prise, une seule fois)
    if (gmode === 'cascade' && input.minePressed) { if (st.s === 'take' && !st.fire) this.net.act('pyro'); else if (st.s !== 'take') this.hud.big('Les feux d\'artifice s\'allument pendant la prise', '#ffc61a', 1.4); }
    if (this.spotCtl && (me.mode !== 'foot' || !this.spotRig)) this.spotCtl = false;
    this.updateSpotRig(dt, input);
    // fin de la prise : celui qui filmait envoie le clip à tout le monde (à revoir sur l'écran des points)
    if (gmode === 'cascade' && st.s === 'take' && st.ended && !this.replaySent && this.amRecorder()) { this.replaySent = true; this.sendReplay(); }
    // conduite
    if (me.mode === 'seat') {
      const c = this.cars[me.seat.car];
      me.yaw = input.yaw; me.pitch = input.pitch;
      if (c?.spec?.tank) this.tankControls(dt, input, c, me.seat.idx);
      else input.yaw = Math.max(Math.PI - 2.3, Math.min(Math.PI + 2.3, input.yaw));
      // auto-école : le passager avant tient le volant, il envoie aussi ses commandes
      if (c && (me.seat.idx === 0 || (me.seat.idx === 1 && c.spec?.ecole && !this.solo))) {
        const engin = c.kind !== 'car';
        const d = {
          th: input.mz, st: -input.mx, br: input.brake && !(c.kind === 'grue' && c.mode) ? 1 : 0,
          horn: (engin ? input.hornKey : input.horn) ? 1 : 0,
          lift: engin ? (input.mouseL ? 1 : 0) - (input.mouseR ? 1 : 0) : 0,
          tilt: c.kind === 'chariot' && input.xHeld ? 1 : 0,
          boost: input.sprint ? 1 : 0,
        };
        const key = Object.values(d).join(',');
        this.driveT -= dt;
        if (key !== this.lastDrive || this.driveT <= 0 || input.hornPressed) {
          this.net.act('drive', { car: me.seat.car, ...d, hornPress: input.hornPressed && !engin ? 1 : 0 });
          this.lastDrive = key; this.driveT = 0.1;
        }
        if (c.kind === 'grue') {
          if (input.xPressed) this.net.act('mode', { car: me.seat.car });
          if (input.jumpPressed && c.mode) this.net.act('hook', { car: me.seat.car });
        }
      }
      if (input.flipPressed) this.net.act('flip', { car: me.seat.car });
    } else {
      me.yaw = input.yaw; me.pitch = input.pitch;
      this.mgSent = this.repSent = false;
      if (this.camZoom) { input.mz *= 0.4; input.mx *= 0.4; }
      if (this.spotCtl) { input.mz = 0; input.mx = 0; input.jumpPressed = false; input.sprint = false; } // à la régie, on ne bouge plus
      me.update(dt, input, {
        colliders: this.arena.colliders, cars: this.cars, walk: this.arena.walk,
        props: this.walkProps(),
        onPush: (car, px, pz, dx, dz) => { this.pushCar = car; this.net.act('push', { car: car.id, px, pz, dx, dz }); },
        onPushProp: (pr, px, pz, dx, dz) => { this.pushProp = pr; this.net.act('push', { prop: pr.i, px, pz, dx, dz }); },
        onHit: (car, sp) => { A.thud(me.pos); A.crash(me.pos, sp); this.hud.hit(); this.shake = 1; if (!(this.cool.ecrase > 0)) { this.cool.ecrase = 15; this.net.broadcast('say', { k: 'ecrase', i: randLine('ecrase'), n: this.myName }); } },
        onPit: () => { this.respawn(); if (!(this.cool.tombe > 0)) { this.cool.tombe = 15; this.net.broadcast('say', { k: 'tombe', i: randLine('tombe'), n: this.myName }); } },
        onStep: () => A.step(), onJump: () => A.jump(), onLand: (v) => { A.thud(me.pos); this.shake = Math.max(this.shake, Math.min(0.6, v / 25)); },
      });
      if (gmode === 'fossile') this.fossil?.bloque(me);
    }
    if (!this.isHost) for (const k in this.cool) this.cool[k] -= dt;
    // envoyer ma position
    this.pT -= dt;
    if (this.pT <= 0 && this.net.online) {
      this.pT = 1 / 15;
      const p = me.pos;
      this.net.send({ t: 'p', x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), yaw: +me.yaw.toFixed(2), m: me.mode, sp: +me.speed.toFixed(1), slot: this.mySlot, n: this.myName, pr: this.fossil?.praying ? 1 : 0, tl: this.fossil?.tool ?? -1 });
    }
    this.updateVisuals(dt);
    this.updateHud(dt);
  }

  // ---------- mode Tank (chez chaque joueur) ----------
  tankControls(dt, input, c, idx) {
    const st = this.st, tk = st.tk || {};
    // changer de poste : Tab (le suivant de libre) ou 1, 2, 3, 4
    if (input.seatPressed != null) {
      let to = input.seatPressed;
      if (to === 'next') { to = -1; for (let k = 1; k < 4; k++) { const j = (idx + k) % 4; if (!c.seats[j]) { to = j; break; } } }
      if (to >= 0 && to < 4 && to !== idx) { if (c.seats[to]) this.hud.big('Poste occupé', '#ff7a6a', 1.2); else this.net.act('seat', { car: c.id, idx: to }); }
    }
    this.camZoom = idx === 1 && input.mouseR;
    if (idx === 1 || idx === 2) {
      // ce que vise le réticule (au centre de l'écran) : le sol, ou très loin
      const cam = this.camera, f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
      const tgt = f.y < -0.01 ? cam.position.clone().addScaledVector(f, Math.min(400, -cam.position.y / f.y)) : cam.position.clone().addScaledVector(f, 300);
      this.aimPt = tgt;
      const cy = c.yaw();
      const L = idx === 1 ? this.barrelLocal({ ty: tk.ty || 0, tp: 0 }).pivot : new THREE.Vector3(0.55, 1.4, -0.65);
      const P0 = L.applyQuaternion(c.quat).add(c.pos);
      const dx = tgt.x - P0.x, dz = tgt.z - P0.z, dh = Math.hypot(dx, dz), dy = tgt.y - P0.y;
      const yaw = Math.atan2(dx, dz) - cy;
      let pitch = Math.atan2(dy, dh);
      if (idx === 1) pitch += 0.5 * Math.asin(Math.min(1, (GRAV * dh) / (SHELL_V * SHELL_V))); // l'obus tombe un peu : on vise plus haut
      this.aimT = (this.aimT || 0) - dt;
      const key = `${yaw.toFixed(3)},${pitch.toFixed(3)}`;
      if (this.aimT <= 0 && key !== this.aimKey) { this.aimT = 0.05; this.aimKey = key; this.net.act('aim', idx === 1 ? { car: c.id, ty: yaw, tp: pitch } : { car: c.id, my: yaw, mp: pitch }); }
    }
    if (idx === 1 && input.hornPressed) {
      if ((tk.rel || 0) > 0) this.hud.big('Rechargement…', '#ffc61a', 0.8); else this.net.act('fire', { car: c.id });
    }
    const hold = !!input.mouseL;
    if (idx === 2 && hold !== !!this.mgSent) { this.mgSent = hold; this.net.act('mg', { car: c.id, on: hold ? 1 : 0 }); }
    if (idx === 3 && hold !== !!this.repSent) { this.repSent = hold; this.net.act('rep', { car: c.id, on: hold ? 1 : 0 }); }
    if (idx !== 2 && this.mgSent) { this.mgSent = false; }
    if (idx !== 3 && this.repSent) { this.repSent = false; }
    if (idx === 3 && hold && tk.repK && Math.random() < dt * 6) A.wrench();
  }
  ensurePolView() { if (!this.polView) this.polView = new PoliceView(this.scene); }
  tankVisuals(dt) {
    const st = this.st, tk = st.tk, c = this.cars[0];
    if (!tk || !c || !c.turret) return;
    c.ty = tk.ty; c.tp = tk.tp; c.my = tk.my; c.mp = tk.mp; c.mgOn = tk.mgOn;
    const toW = (v) => v.applyQuaternion(c.quat).add(c.pos);
    // coup de canon : recul, flamme, fumée, gros bruit
    if (this.lastShots == null || st.gen !== this.tkGen) { this.lastShots = tk.shots; this.tkGen = st.gen; this.lastHp = tk.hp; }
    if (tk.shots !== this.lastShots) {
      this.lastShots = tk.shots; c.recoil = 1;
      const { tip, dir } = this.barrelLocal(tk);
      const p = toW(tip), d = dir.applyQuaternion(c.quat);
      this.fx.flash(p);
      for (let i = 0; i < 14; i++) this.fx.spawn(p.clone(), { color: i < 5 ? 0xffd070 : 0x8a8a8a, size: i < 5 ? 1.2 : 1.6, grow: 3, life: i < 5 ? 0.25 : 1.8, opacity: i < 5 ? 1 : 0.5, additive: i < 5, vel: d.clone().multiplyScalar(4 + Math.random() * 6).add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 1.5, (Math.random() - 0.5) * 3)) });
      for (let i = 0; i < 8; i++) this.fx.dust(c.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 6, -0.9, (Math.random() - 0.5) * 6)), 1);
      A.cannon(p);
      this.shake = Math.max(this.shake, Math.max(0, 1 - this.camera.position.distanceTo(p) / 40));
    }
    // mitrailleuse : traçantes et bruit
    this.mgFx = (this.mgFx || 0) - dt;
    if (tk.mgOn && this.mgFx <= 0 && this.polView) {
      this.mgFx = tk.bot ? 0.16 : 0.08;
      const cy = Math.cos(tk.ty), sy = Math.sin(tk.ty);
      const base = new THREE.Vector3(sy * -0.25 + cy * 0.55, 0.28 + 0.78 + 0.32, -0.4 + cy * -0.25 - sy * 0.55);
      const dir = new THREE.Vector3(Math.sin(tk.my) * Math.cos(tk.mp), Math.sin(tk.mp), Math.cos(tk.my) * Math.cos(tk.mp));
      const from = toW(base.addScaledVector(dir, 1.5)), dw = dir.applyQuaternion(c.quat);
      dw.x += (Math.random() - 0.5) * 0.04; dw.y += (Math.random() - 0.5) * 0.03; dw.z += (Math.random() - 0.5) * 0.04;
      const to = from.clone().addScaledVector(dw, 95);
      this.polView.tracer(from, to, [1.8, 1.3, 0.4], 0.12);
      A.mgShot();
    }
    // obus en vol : petites boules lumineuses
    if (!this.shellMeshes) {
      this.shellMeshes = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe0a0, toneMapped: false })); m.visible = false; this.scene.add(m); return m; });
    }
    this.shellMeshes.forEach((m, i) => { const sp = (tk.sh || [])[i]; m.visible = !!sp; if (sp) { m.position.set(sp[0], sp[1], sp[2]); if (Math.random() < 0.5) this.fx.smoke(m.position.clone(), 0x777777); } });
    // balles sur le blindage
    if (tk.hp < this.lastHp - 0.05 && st.s !== 'fin') {
      const p = toW(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 1.2 - 0.2, (Math.random() - 0.5) * 6));
      this.fx.sparks(p, 6); A.ting(p);
      if (this.me.mode === 'seat' && this.me.seat?.car === 0) { this.shake = Math.max(this.shake, 0.25); if (tk.hp < this.lastHp - 3) this.hud.hit(); }
    }
    this.lastHp = tk.hp;
    // char en feu, ou détruit
    this.tkFxT = (this.tkFxT || 0) - dt;
    if (this.tkFxT <= 0) {
      this.tkFxT = 0.05;
      if (tk.fire || (st.s === 'fin' && !st.win)) {
        const p = toW(new THREE.Vector3((Math.random() - 0.5) * 2, 0.6, -2.2 + Math.random()));
        this.fx.spawn(p, { color: Math.random() < 0.5 ? 0xff6a10 : 0xffb030, size: 1, grow: 1.8, life: 0.5, opacity: 0.9, additive: true, vel: new THREE.Vector3((Math.random() - 0.5), 3, (Math.random() - 0.5)) });
        this.fx.smoke(p.clone().setY(p.y + 1), 0x1a1a1a);
      } else if (tk.hp < 35) this.fx.smoke(toW(new THREE.Vector3(0, 0.6, -2.4)), 0x333333);
    }
    // la police
    if (this.polView) {
      if (this.isHost && this.police) this.polView.fromHost(this.police);
      this.polView.update(dt, this.t, { fx: this.fx, tank: c.pos, eye: this.camera.position, A, now: performance.now() / 1000 });
    }
  }
  makeTankHud() {
    if (document.getElementById('tankhud')) return;
    const css = document.createElement('style');
    css.textContent = `#tankhud{position:fixed;left:12px;top:12px;z-index:6;pointer-events:none;font:700 13px Arial,sans-serif;color:#eee;text-align:left;text-shadow:0 1px 2px #000;width:min(270px,30vw);background:#0006;padding:8px 10px;border-radius:10px}#tankhud .crew div{white-space:nowrap}
#tankhud .bar{height:14px;background:#0008;border:2px solid #9be02a;border-radius:8px;overflow:hidden;margin:3px 0}#tankhud .bar i{display:block;height:100%;background:linear-gradient(90deg,#d22,#fc3 40%,#9be02a 70%)}
#tankhud .tags span{display:inline-block;margin:3px 4px;padding:2px 8px;border-radius:6px;background:#c22;color:#fff}#tankhud .tags span.ok{background:#2a6a2a}
#tankhud .crew{font-weight:600;font-size:12px;opacity:.9}#tankhud .sm{height:6px;border-color:#fc3}#tankhud .sm i{background:#fc3}
#tank-cross{position:fixed;left:50%;top:50%;width:44px;height:44px;margin:-22px 0 0 -22px;z-index:6;pointer-events:none;border:2px solid #9be02a;border-radius:50%;box-shadow:0 0 6px #000}
#tank-cross:before,#tank-cross:after{content:'';position:absolute;background:#9be02a}#tank-cross:before{left:50%;top:-12px;bottom:-12px;width:2px;margin-left:-1px}#tank-cross:after{top:50%;left:-12px;right:-12px;height:2px;margin-top:-1px}
#tank-cross.mg{width:24px;height:24px;margin:-12px 0 0 -12px;border-color:#fc3}#tank-cross.mg:before,#tank-cross.mg:after{background:#fc3}#tank-cross.zoom{width:120px;height:120px;margin:-60px 0 0 -60px}`;
    document.head.appendChild(css);
    const el = document.createElement('div'); el.id = 'tankhud'; document.body.appendChild(el);
    const cr = document.createElement('div'); cr.id = 'tank-cross'; cr.className = 'hidden'; document.body.appendChild(cr);
  }
  tankHud(st) {
    if (!document.getElementById('tankhud')) this.makeTankHud();
    const el = document.getElementById('tankhud'), cr = document.getElementById('tank-cross');
    const tk = st.tk || {}, c = this.cars[0], me = this.me;
    const seat = me.mode === 'seat' && me.seat?.car === 0 ? me.seat.idx : -1;
    cr.classList.toggle('hidden', !(seat === 1 || seat === 2));
    cr.classList.toggle('mg', seat === 2); cr.classList.toggle('zoom', seat === 1 && !!this.camZoom);
    const tags = [];
    if (tk.fire) tags.push('🔥 EN FEU');
    if (tk.track) tags.push('⛓ CHENILLE CASSÉE');
    if (tk.jam) tags.push('⚙ TOURELLE BLOQUÉE');
    if (tk.hot) tags.push('🌡 MITRAILLEUSE EN SURCHAUFFE');
    const canon = tk.rel > 0 ? `Canon : recharge ${tk.rel.toFixed(1)} s` : '<b style="color:#9be02a">Canon : PRÊT</b>';
    const crew = TANK_SEATS.map((n, i) => { const id = c?.seats?.[i]; return `<div>${i + 1}. ${n} : ${id ? esc(id === this.myId() ? 'toi' : this.nameOf(id)) : i === 2 ? '<i>auto</i>' : i === 3 ? '<i>auto (lent)</i>' : '<i>vide</i>'}</div>`; }).join('');
    const rep = tk.repK ? `<div>🔧 ${tk.repK}${tk.rep > 0 ? ` ${Math.round(tk.rep * 100)} %` : ''}</div>` : '';
    const html = `<div>BLINDAGE ${Math.ceil(tk.hp || 0)} %</div><div class="bar"><i style="width:${Math.max(0, tk.hp || 0)}%"></i></div>
<div class="tags">${tags.map((t) => `<span>${t}</span>`).join('')}</div><div>${canon}</div><div>Mitrailleuse <span style="color:${tk.hot ? '#f55' : '#fc3'}">${Math.round((tk.heat || 0) * 100)} %</span></div>${rep}<div class="crew">${crew}</div>`;
    if (html !== this._tkh) { this._tkh = html; el.innerHTML = html; }
    el.style.display = st.s === 'attente' ? 'none' : '';
  }
  tankCtl(idx, st) {
    const tk = st.tk || {};
    const sw = ['Tab', 'door', 'Changer de poste (1 à 4)'];
    if (idx === 0) return [['ZQSD', 'wheel', 'Rouler (tourne sur place)'], ['Espace', 'brake', 'Frein'], sw, ['C', 'camera', 'Caméra'], ['R', 'flip', 'Remettre droit'], ['E', 'door', 'Sortir']];
    if (idx === 1) return [['Clic G', 'camera', tk.rel > 0 ? 'Recharge…' : 'TIRER (obus)'], ['Clic D', 'camera', 'Viseur (zoom)'], sw, ['E', 'door', 'Sortir']];
    if (idx === 2) return [['Clic G', 'camera', tk.hot ? 'Surchauffe…' : 'Mitrailleuse (maintenir)'], sw, ['E', 'door', 'Sortir']];
    return [['Clic G', 'flip', 'Réparer (maintenir)'], sw, ['E', 'door', 'Sortir']];
  }

  // accessoires pour les collisions du mannequin (sauf les plats et ceux qu'on porte)
  walkProps() {
    const L = this.lvl(this.st), out = [];
    this.props.forEach((g, i) => {
      const type = L.propList[i]?.type, P = PROPS[type];
      if (!P || P.flat || !g.visible || g.userData.holder) return;
      const f = new THREE.Vector3(0, 0, 1).applyQuaternion(g.quaternion);
      out.push({ i, type, P, big: !!P.big, x: g.position.x, y: g.position.y, z: g.position.z, yaw: Math.atan2(f.x, f.z) });
    });
    return out;
  }
  heldProp() { return this.props.findIndex((g) => g.userData.holder === this.myId()); }
  nearestBig() {
    const L = this.lvl(this.st); let best = -1, bd = 1e9;
    this.props.forEach((g, i) => {
      const P = PROPS[L.propList[i]?.type]; if (!P?.big) return;
      const d = Math.hypot(g.position.x - this.me.pos.x, g.position.z - this.me.pos.z) - Math.max(P.hx, P.hz);
      if (d < 2 && d < bd) { bd = d; best = i; }
    });
    return best;
  }
  nearestSmall() {
    const L = this.lvl(this.st); let best = -1, bd = 2.2;
    this.props.forEach((g, i) => {
      const P = PROPS[L.propList[i]?.type]; if (!P || P.big || !g.visible || g.userData.holder) return;
      const d = Math.hypot(g.position.x - this.me.pos.x, g.position.z - this.me.pos.z) - (P.r || P.fz || 0) * 0.7;
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }
  carryPress(prepping) {
    const st = this.st, id = this.myId();
    const lampMine = (st.lamps || []).findIndex((l) => l[3] === id);
    if (lampMine >= 0) {
      const f = new THREE.Vector3(-Math.sin(this.me.yaw), 0, -Math.cos(this.me.yaw)).multiplyScalar(0.7).add(this.me.pos);
      this.net.act('lamp', { i: lampMine, x: f.x, y: this.me.pos.y, z: f.z }); return;
    }
    if (this.heldProp() >= 0) { this.net.act('drop'); return; }
    { // l'appareil photo se reprend à tout moment
      const ci = this.camIdx(), g = this.props[ci];
      if (g && g.visible && !g.userData.holder && Math.hypot(g.position.x - this.me.pos.x, g.position.z - this.me.pos.z) < 2.4) {
        if (st.cam && st.cam !== id) this.hud.big('C\'est l\'appareil du caméraman', '#ff7a6a', 1.5);
        else this.net.act('grab', { i: ci });
        return;
      }
    }
    if (!prepping) { const l = this.nearestLamp(); if (l >= 0) this.net.act('lamp', { i: l }); return; }
    const sm = this.nearestSmall(), l = this.nearestLamp();
    if (l >= 0 && (sm < 0)) { this.net.act('lamp', { i: l }); return; }
    if (sm >= 0) { this.net.act('grab', { i: sm }); return; }
    if (this.nearestBig() >= 0) { this.hud.big('Trop lourd !', '#ff7a6a', 1.8, 'Les structures sont soudées au sol : seule la grue peut les déplacer.'); }
  }

  // ---------- nuit : la tour à projecteurs et sa régie ----------
  buildSpotRig(L) {
    if (this.spotRig) { this.scene.remove(this.spotRig.g); this.arena.colliders = this.arena.colliders.filter((c) => !c.spotRig); this.spotRig = null; }
    this.spotCtl = false;
    if (!L.dark || L.arena !== 'aero') return;
    const g = new THREE.Group(), X = 0, Z = 48, H = 18;
    const steel = new THREE.MeshStandardMaterial({ color: 0x3a3f48, metalness: 0.6, roughness: 0.5 });
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.25, H, 0.25), steel); leg.position.set(X + dx * 1.2, H / 2, Z + dz * 1.2); g.add(leg); }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.3, 3.4), steel); deck.position.set(X, H, Z); g.add(deck);
    const heads = [], lights = [];
    for (const dx of [-0.9, 0.9]) {
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.9, 16), new THREE.MeshStandardMaterial({ color: 0x222, emissive: 0xfff2c0, emissiveIntensity: 2 }));
      head.position.set(X + dx, H + 0.8, Z); g.add(head); heads.push(head);
      const L1 = new THREE.SpotLight(0xfff4d8, 9000, 170, 0.2, 0.45, 1.3);
      L1.position.copy(head.position); g.add(L1, L1.target); L1.target.position.set(X, 0, 74); lights.push(L1);
    }
    // le pupitre de la régie, au pied de la tour
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.0, 0.7), new THREE.MeshStandardMaterial({ color: 0x23262c }));
    desk.position.set(X, 0.5, Z - 3); g.add(desk);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.5), new THREE.MeshBasicMaterial({ color: 0x40ff90 }));
    scr.position.set(X, 1.05, Z - 3.36); scr.rotation.x = -0.5; scr.rotation.y = Math.PI; g.add(scr);
    this.scene.add(g);
    this.arena.colliders.push({ x: X, y: H / 2, z: Z, hx: 1.4, hy: H / 2, hz: 1.4, spotRig: true }, { x: X, y: 0.5, z: Z - 3, hx: 0.7, hy: 0.5, hz: 0.35, spotRig: true });
    this.spotRig = { g, lights, heads, on: true, eye: new THREE.Vector3(X, H + 3.6, Z - 2.6), desk: new THREE.Vector3(X, 0, Z - 3.9), aim: new THREE.Vector3(X, 0, 74) };
  }
  nearDesk() { const r = this.spotRig; return r && this.me.mode === 'foot' && Math.hypot(this.me.pos.x - r.desk.x, this.me.pos.z - r.desk.z) < 2.2; }
  updateSpotRig(dt, input) {
    const r = this.spotRig; if (!r) return;
    const st = this.st, sp = st.spot;
    let want = null;
    if (this.spotCtl) {
      // ce que je vise depuis le haut de la tour
      const f = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      if (f.y < -0.02) want = r.eye.clone().addScaledVector(f, Math.min(260, -r.eye.y / f.y));
      this.spotT = (this.spotT || 0) - dt;
      if (want && this.spotT <= 0) { this.spotT = 0.1; this.net.act('spot', { x: want.x, z: want.z }); }
    } else if (sp?.by) want = new THREE.Vector3(sp.x, 0, sp.z);
    else if (this.solo) { const c = this.cars.find((q) => q.spec?.stunt); if (c) want = c.pos.clone().setY(0); } // en solo, les projecteurs suivent la voiture tout seuls
    else if (sp) want = new THREE.Vector3(sp.x, 0, sp.z);
    if (want) r.aim.lerp(want, Math.min(1, dt * (this.spotCtl ? 12 : 4)));
    for (const L of r.lights) { L.target.position.copy(r.aim); L.target.updateMatrixWorld(); }
    for (const h of r.heads) h.lookAt(r.aim);
  }
  nearReset() { return Math.hypot(this.me.pos.x - RESET_BUTTON.x, this.me.pos.z - RESET_BUTTON.z) < 2.3; }

  // la voiture la plus proche où je peux monter (other : celle de l'autre équipe, pour le dire au joueur)
  nearestCar(other = false) {
    let best = null, bd = 4.2;
    const st = this.st, isCam = st.cam === this.myId() && (st.s === 'count' || st.s === 'take');
    if (isCam) return null;
    const myT = this.teamOf(this.myId());
    for (const c of this.cars) {
      if (c.upright() < 0.3) continue;
      // les engins sont rangés pendant la prise (seulement en mode Cascades)
      if (c.kind !== 'car' && (st.gm || 'cascade') === 'cascade' && !(st.s === 'prep' || st.s === 'attente')) continue;
      if (c.spec?.team != null && (c.spec.team !== myT) !== other) continue;
      const d = Math.hypot(c.pos.x - this.me.pos.x, c.pos.z - this.me.pos.z) - (c.spec?.tank ? 3 : c.V.hz - 2);
      if (d < bd && Math.abs(c.pos.y - this.me.pos.y) < 2.8 && (c.seats || []).some((x) => !x)) { bd = d; best = c; }
    }
    return best;
  }

  nearestLamp() {
    let best = -1, bd = 1.8;
    (this.st.lamps || []).forEach((l, i) => {
      if (l[3]) return;
      const d = Math.hypot(l[0] - this.me.pos.x, l[2] - this.me.pos.z);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }

  // le personnage qui va avec le mode : un moine pour le rocher à fossiles, un mannequin de crash test ailleurs
  perso(actuel, slot, nom) {
    const moine = this.st.gm === 'fossile';
    if (actuel && !!actuel.moine === moine) return actuel;
    actuel?.dispose();
    const d = new (moine ? Moine : Dummy)(this.scene, slot, nom); d.moine = moine;
    return d;
  }

  receivePlayer(m) {
    if (m.from === this.net.id) return;
    let d = this.dummies.get(m.from);
    if (!d) { d = { d: this.perso(null, m.slot ?? 0, m.n || 'Joueur'), n: m.n || 'Joueur', slot: m.slot ?? 0, pos: new THREE.Vector3(m.x, m.y, m.z), yaw: m.yaw }; this.dummies.set(m.from, d); }
    d.target = new THREE.Vector3(m.x, m.y, m.z); d.tyaw = m.yaw; d.mode = m.m; d.sp = m.sp; d.slot = m.slot ?? 0; d.pr = m.pr ? 1 : 0; d.tl = m.tl ?? -1;
  }

  // ---------- l'appareil photo (un seul) ----------
  // le caméraman le porte (clic = photo) ; posé sur son pied, il photographie tout seul pendant la prise
  camIdx() { return (this.st.gm || 'cascade') === 'cascade' ? this.lvl(this.st).propList.findIndex((p) => p.type === 'trepied') : -1; }
  camHolder() { const i = this.camIdx(); return i >= 0 ? this.props[i]?.userData.holder || 0 : 0; }
  holdsCam() { return this.camHolder() === this.myId() && this.me.mode === 'foot'; }
  // celui qui filme le clip de la prise : le porteur de l'appareil, sinon l'hôte (appareil posé)
  amRecorder() { const h = this.camHolder(); return h ? h === this.myId() : this.isHost; }
  // practice = essai pendant la préparation (ne compte pas) ; tripod = l'appareil posé sur son pied
  takePhoto(tripod, practice = false) {
    if (!practice) this.photoDone = true;
    this.pendingPhoto = { tripod, practice };
  }
  // est-ce éclairé ? (nuit : lampes portées et projecteurs de la régie ; sinon toujours)
  lit(p) {
    if (!this.lvl(this.st).dark) return true;
    for (const g of this.lamps) if (g.position.distanceTo(p) < 13) return true;
    const pa = this.pyroAge(); if (pa >= 0 && pa < 5) for (const g of this.pyroList()) if (g.position.distanceTo(p) < 14) return true;
    const sp = this.spotRig;
    if (sp?.on) for (const L of sp.lights) {
      const d = p.clone().sub(L.position), len = d.length();
      if (len < L.distance && d.normalize().dot(L.target.position.clone().sub(L.position).normalize()) > Math.cos(L.angle * 1.05)) return true;
    }
    return false;
  }
  // ce que montre la photo, en points : seulement ce qui est dans le cadre (et éclairé)
  photoScore(cam) {
    cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const eye = cam.getWorldPosition(new THREE.Vector3());
    const vis = (p, r) => fr.intersectsSphere(new THREE.Sphere(p, r)) && p.distanceTo(eye) < 170 && this.lit(p);
    const tags = []; let pts = 0, n = 0, close = false, air = 0, roof = 0, wreck = 0, fast = 0, sN = 0, sV = 0, sAir = 0;
    for (const c of this.cars) if (c.spec?.stunt && c.pos.y > -5) { sN++; if (vis(c.pos, 1.6)) { sV++; if (c.pos.y > 1.6) sAir++; } }
    const add = (t, v) => { v = Math.round(v); if (!v) return; tags.push([t, v]); pts += v; };
    for (const c of this.cars) {
      if (c.kind !== 'car' || c.pos.y < -5 || !vis(c.pos, 1.6)) continue;
      n++;
      if (c.pos.distanceTo(eye) < 18) close = true;
      if (c.pos.y > 1.6) air++;
      if (c.upright() < -0.3) roof++;
      if (c.dmg && c.dmg.reduce((a, b) => a + b, 0) > 1.2) wreck++;
      if (c.vel.length() > 22) fast++;
    }
    let fly = 0;
    for (const d of this.dummies.values()) if (d.mode === 'fly' && vis(d.pos.clone().setY(d.pos.y + 1), 1)) fly++;
    if (this.me.mode === 'fly' && cam !== this.camera && vis(this.me.pos.clone().setY(this.me.pos.y + 1), 1)) fly++;
    const boom = this.booms.some((b) => this.t - b.t < 1.2 && vis(b.p, 3));
    const pa = this.pyroAge(), pyroOn = pa >= 0 && pa < 5;
    const nPyro = pyroOn ? this.pyroList().filter((g) => vis(g.position.clone().setY(g.position.y + 2), 2.5)).length : 0;
    const nBurst = (this.bursts || []).filter((b) => this.t - b.t < 1.2 && fr.intersectsSphere(new THREE.Sphere(b.p, 4))).length;
    if (!n && !fly && !boom && !nPyro && !nBurst) return { pts: 0, tags: [[this.lvl(this.st).dark ? 'Rien d\'éclairé dans le cadre !' : 'Aucune voiture dans le cadre !', 0]] };
    if (n) add(n > 1 ? `${n} voitures dans le cadre` : 'Voiture dans le cadre', 40 * Math.min(4, n));
    const all = sN > 1 && sV === sN, allAir = sN > 0 && sAir === sN;
    if (all) add(`Les ${sN} voitures de cascade ensemble`, 150 * sN);
    if (fast) add('Voiture lancée à fond', 60 * fast);
    if (air) add(air > 1 ? `${air} voitures en l'air` : 'Voiture en l\'air', 250 * air);
    if (roof) add('Sur le toit', 150 * roof);
    if (wreck) add('Épave', 80 * wreck);
    if (fly) add('Cascadeur qui vole', 350 * fly);
    if (boom) add('Explosion', 400);
    if (nPyro) add(nPyro > 1 ? `${nPyro} feux d'artifice` : 'Feu d\'artifice', 60 * Math.min(4, nPyro));
    if (nBurst) add('Bouquet dans le ciel', 50 * Math.min(3, nBurst));
    const L = this.lvl(this.st);
    const flying = this.props.filter((g, i) => L.propList[i]?.type === 'carton' && g.visible && g.position.y > 1.3 && vis(g.position, 0.5)).length;
    if (flying >= 2) add(`${flying} cartons qui volent`, 25 * Math.min(16, flying));
    // les exploits qui viennent d'avoir lieu DANS le cadre (un tonneau hors champ ne compte pas)
    let hidden = 0;
    for (const e of this.recentEv || []) {
      if (this.t - e.t > 1.5 || e.txt === 'CARTON') continue;
      if (vis(e.p, 2)) add(e.txt, e.pts); else hidden++;
    }
    if (close && pts > 0) add('Gros plan', pts * 0.2);
    if (hidden) tags.push([`${hidden} exploit${hidden > 1 ? 's' : ''} hors du cadre`, 0]);
    return { pts: Math.round(pts), tags: tags.slice(0, 9), all: sN === 1 ? sV === 1 : all, allAir: allAir && sV === sN };
  }
  // l'appareil posé sur son pied vise tout seul la voiture de cascade la plus intéressante
  setupTripod() {
    const i = this.camIdx();
    const g = this.props[i];
    const pos = g ? g.position.clone().add(new THREE.Vector3(0, 0.9, 0)) : new THREE.Vector3(60, 5, -20);
    let target = null, best = -1;
    for (const c of this.cars) {
      if (!c.spec?.stunt) continue;
      const v = c.pos.y * 3 + c.vel.length();
      if (v > best) { best = v; target = c.pos; }
    }
    this.photoCam.position.copy(pos);
    this.photoCam.lookAt(target || new THREE.Vector3(0, 0, 0));
    const dist = target ? target.distanceTo(pos) : 30;
    this.photoCam.fov = Math.max(5, Math.min(60, 2 * Math.atan(9 / Math.max(5, dist)) * 57.3)); // zoom automatique
    this.photoCam.aspect = 16 / 9;
    this.photoCam.updateProjectionMatrix();
    return this.photoCam;
  }
  capture() {
    const src = this.renderer.domElement, W = src.width, H = src.height;
    let sw = W, sh = W * 9 / 16; if (sh > H) { sh = H; sw = H * 16 / 9; }
    const g = this.snapCanvas.getContext('2d');
    g.drawImage(src, (W - sw) / 2, (H - sh) / 2, sw, sh, 0, 0, 640, 360);
    return this.snapCanvas.toDataURL('image/jpeg', 0.72);
  }
  // une petite image pour le clip de la prise (depuis l'écran, ou rendue en petit depuis l'appareil posé)
  replayFrame(cam) {
    const r = this.renderer, src = r.domElement, W = 256, H = 144;
    const c = (this.repCanvas ||= Object.assign(document.createElement('canvas'), { width: W, height: H })), g = c.getContext('2d');
    if (cam) {
      const pr = r.getPixelRatio(), size = r.getSize(new THREE.Vector2());
      r.setScissorTest(true); r.setViewport(0, 0, W / pr, H / pr); r.setScissor(0, 0, W / pr, H / pr);
      r.render(this.scene, cam);
      g.drawImage(src, 0, src.height - H, W, H, 0, 0, W, H);
      r.setScissorTest(false); r.setViewport(0, 0, size.x, size.y);
    } else {
      const sw = src.width, sh = Math.min(src.height, sw * 9 / 16), ww = sh * 16 / 9;
      g.drawImage(src, (src.width - ww) / 2, (src.height - sh) / 2, ww, sh, 0, 0, W, H);
    }
    return c.toDataURL('image/jpeg', 0.6);
  }
  sendReplay() {
    const f = (this.replayBuf || []).map((x) => x.img);
    if (f.length > 3) this.net.broadcast('replay', { frames: f });
  }
  onPhotoImg(m) {
    this.lastPhoto = m.img;
    A.flashPop(); this.hud.flash(0.9);
    this.hud.polaroid(m.img, m.name);
  }

  updateVisuals(dt) {
    const t = this.t;
    // son moteur : seulement les 8 véhicules les plus proches qui bougent ou ont quelqu'un dedans
    const eye = this.camera.position, loud = new Set();
    if (this.cars.length > 12) {
      const live = this.cars.filter((c) => c.kind !== 'remorque' && c.pos.y > -20 && (c.seats.some(Boolean) || Math.abs(c.speed) > 0.6 || (c.flags & 4)));
      live.sort((a, b) => a.pos.distanceToSquared(eye) - b.pos.distanceToSquared(eye));
      for (const c of live.slice(0, 8)) loud.add(c);
    }
    for (const c of this.cars) {
      c.update(dt, t, this.fx);
      const grounded = c.susp.some((s) => s < c.V.rest - 0.005);
      const engin = c.kind !== 'car';
      if (this.cars.length > 12 && !loud.has(c)) A.releaseEngine(c.id);
      else if (c.kind !== 'remorque') A.engine({ id: c.id, kind: c.kind, pos: c.pos, speed: c.speed, rpm: c.rpm, gear: c.gear, thr: c.thr, th: (c.flags & 8) || (c.flags & 16), lifting: c.flags & 16, horn: c.flags & 4, skid: grounded ? c.skid : 0, dead: c.pannes.includes('moteur') || c.pannes.includes('bloquee'), dmg: c.dmg ? c.dmg[0] : 0 }, dt);
      if (c.headlight) c.headlight.intensity = c.seats.some(Boolean) || Math.abs(c.speed) > 0.5 || c.spec.stunt ? 60 : 20;
      if (engin && grounded && c.skid > 2.5 && Math.random() < 0.5) this.fx.dust(c.pos.clone().add(new THREE.Vector3(0, -0.6, 0)), 1);
      // flamme de la fusée
      if (c.rocket && c.raw && c.raw[33]) {
        const p = new THREE.Vector3(0, 1.45, -2.6).applyQuaternion(c.quat).add(c.pos);
        const back = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quat);
        for (let k = 0; k < 3; k++) this.fx.spawn(p, { color: k ? 0xff7a10 : 0xfff0a0, size: 0.7, grow: 1.6, life: 0.35, opacity: 0.95, additive: true, vel: back.clone().multiplyScalar(8 + Math.random() * 4).add(new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5))) });
        this.fx.smoke(p.clone().addScaledVector(back, 1.5), 0x888888);
      }
    }
    if (this.st.gm === 'tank') this.tankVisuals(dt);
    this.updatePyro(dt);
    this.updateArrows();
    const seatOf = (id) => { for (const c of this.cars) { const i = (c.seats || []).indexOf(id); if (i >= 0) return { c, i }; } return null; };
    for (const [id, d] of this.dummies) {
      d.d = this.perso(d.d, d.slot || 0, d.n);
      const s = seatOf(id);
      if (s) {
        d.d.group.position.copy(s.c.seatBase(s.i));
        d.d.group.quaternion.copy(s.c.quat);
        d.d.pose('sit', dt, 0, s.i === 0);
        continue;
      }
      if (d.target) d.pos.lerp(d.target, Math.min(1, dt * 12));
      let dy = (d.tyaw ?? 0) - d.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); d.yaw += dy * Math.min(1, dt * 12);
      d.d.group.position.copy(d.pos);
      d.d.group.quaternion.setFromEuler(new THREE.Euler(0, d.yaw + Math.PI, 0));
      d.d.setCam((this.st.gm || 'cascade') === 'cascade' && id === this.camHolder());
      d.d.pose(d.pr ? 'pray' : d.mode === 'fly' ? 'fly' : 'walk', dt, d.sp || 0);
    }
    if (this.fossil && this.st.gm === 'fossile') this.fossil.dummyPose(dt);
    const md = (this.myDummy = this.perso(this.myDummy, this.mySlot, this.myName));
    if (this.me.mode === 'seat' && this.cars[this.me.seat.car]) {
      const c = this.cars[this.me.seat.car];
      md.group.visible = true; md.head.visible = this.chase; md.label.visible = false;
      md.group.position.copy(c.seatBase(this.me.seat.idx));
      md.group.quaternion.copy(c.quat);
      md.pose('sit', dt, 0, this.me.seat.idx === 0);
    } else if (this.fossil?.praying && this.me.mode === 'foot') { // je prie : on me voit à genoux (vue de l'extérieur)
      md.group.visible = true; md.head.visible = true; md.label.visible = false;
      md.group.position.copy(this.me.pos); md.group.quaternion.setFromEuler(new THREE.Euler(0, this.me.yaw + Math.PI, 0));
      md.pose('pray', dt);
    } else md.group.visible = false;
    // accessoire que je porte : devant moi (sans attendre l'hôte)
    const held = this.heldProp();
    if (held >= 0 && this.me.mode === 'foot') {
      const g = this.props[held], P = PROPS[g.userData.type];
      const fwd = new THREE.Vector3(-Math.sin(this.me.yaw), 0, -Math.cos(this.me.yaw));
      const d = P.flat ? 1.6 + (P.r || P.fz || 1) : 1.0;
      g.position.copy(this.me.pos).addScaledVector(fwd, d); g.position.y = P.flat ? this.me.pos.y : this.me.pos.y + P.box[1] + 0.25;
    }
    this.updateCamera(dt);
    this.updateLamps(t);
    this.fx.update(dt);
    this.arena.focus = this.camera.position;
    this.scene.userData.bufH = this.renderer.domElement.height; this.arena.cathSound = A.cathDrip;
    this.arena.update(dt, t, this.cars.map((c) => c.pos), this.voice.speaking, this.camera);
  }

  // feux d'artifice allumés par l'artificier : fontaines d'étincelles et bouquets dans le ciel pendant 5 s
  pyroAge() { const st = this.st, f = st.fire; return f && (st.gm || 'cascade') === 'cascade' && (st.s === 'take' || st.s === 'result') ? (st.tl || 0) - f.t : -1; }
  pyroList() { const L = this.lvl(this.st); return this.props.filter((g, i) => L.propList[i]?.type === 'pyro' && g.visible); }
  updatePyro(dt) {
    const age = this.pyroAge(), on = age >= 0 && age < 5;
    this.pyroLights ||= [];
    const list = on ? this.pyroList().slice(0, 4) : [];
    list.forEach((g, i) => {
      let L = this.pyroLights[i];
      if (!L) { L = new THREE.PointLight(0xffb040, 0, 26, 1.5); this.scene.add(L); this.pyroLights[i] = L; }
      L.position.copy(g.position).add(new THREE.Vector3(0, 1.5, 0)); L.intensity = 60 + Math.random() * 60;
      L.color.setHSL((this.t * 0.7 + i * 0.25) % 1, 1, 0.6);
      const top = g.position.clone().add(new THREE.Vector3(0, 0.6, 0));
      for (let k = 0; k < 3; k++) this.fx.spawn(top, { color: [0xffe070, 0xff6a20, 0xffffff][k], size: 0.35, grow: 0.5, life: 0.9, opacity: 1, additive: true, gravity: 9, vel: new THREE.Vector3((Math.random() - 0.5) * 3, 9 + Math.random() * 5, (Math.random() - 0.5) * 3) });
      g.userData.burstT = (g.userData.burstT ?? (i * 0.3)) - dt;
      if (g.userData.burstT <= 0) {
        g.userData.burstT = 0.9 + Math.random() * 0.5;
        const p = g.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 6, 14 + Math.random() * 8, (Math.random() - 0.5) * 6));
        const col = [0xff3040, 0x40ff80, 0x4080ff, 0xffd020, 0xff40ff][Math.floor(Math.random() * 5)];
        for (let k = 0; k < 40; k++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(7 + Math.random() * 3); this.fx.spawn(p, { color: col, size: 0.7, grow: 0.3, life: 1.3, opacity: 1, additive: !!this.lvl(this.st).dark, gravity: 3, vel: v }); }
        (this.bursts ||= []).push({ p, t: this.t });
        A.gunshot(p, 30);
      }
    });
    for (let i = list.length; i < this.pyroLights.length; i++) this.pyroLights[i].intensity = 0;
    if (this.bursts) this.bursts = this.bursts.filter((b) => this.t - b.t < 1.4);
  }

  // grosses flèches au-dessus des voitures de mon équipe (courses, Crash-Trou coop) : on voit tout de suite lesquelles sont à nous
  updateArrows() {
    const st = this.st, gm = st.gm || 'cascade';
    const on = gm === 'trou' || gm === 'chars' || gm === 'coop';
    this.arrows ||= [];
    const myT = this.teamOf(this.myId()), mine = this.me.mode === 'seat' ? this.me.seat?.car : -1;
    const eye = this.camera.position, t = this.t;
    let k = 0;
    if (on) for (const c of this.cars) {
      if (c.kind !== 'car' || c.pos.y < -5) continue;
      const team = c.spec?.team;
      if (gm === 'coop' ? !c.spec?.coop : team !== myT) continue;
      if (c.id === mine) continue;
      let a = this.arrows[k];
      if (!a) {
        a = new THREE.Group();
        const m = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.92, toneMapped: false });
        const head = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.1, 4), m); head.rotation.x = Math.PI; head.position.y = 0.55;
        const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.1, 0.42), m); shaft.position.y = 1.6;
        const edge = new THREE.Mesh(new THREE.ConeGeometry(0.92, 1.35, 4), new THREE.MeshBasicMaterial({ color: 0x111111, depthTest: false, transparent: true, opacity: 0.6 })); edge.rotation.x = Math.PI; edge.position.y = 0.6;
        a.add(edge, head, shaft); a.traverse((o) => { o.renderOrder = 20; });
        a.userData.m = m; this.scene.add(a); this.arrows[k] = a;
      }
      a.visible = true;
      a.userData.m.color.setHex(gm === 'coop' ? 0xffd21a : TEAMS[team].hex);
      const d = eye.distanceTo(c.pos), sc = Math.max(1, Math.min(4, d / 22));
      a.scale.setScalar(sc);
      a.position.set(c.pos.x, c.pos.y + (c.V?.top || 1.1) + 2.4 + Math.sin(t * 4 + c.id) * 0.25 * sc, c.pos.z);
      a.rotation.y = t * 1.5;
      k++;
    }
    for (let i = k; i < this.arrows.length; i++) this.arrows[i].visible = false;
  }

  updateLamps(t) {
    const id = this.myId();
    (this.st.lamps || []).forEach((l, i) => {
      const g = this.lamps[i]; if (!g) return;
      const carrier = l[3];
      if (!carrier) { g.position.set(l[0], l[1], l[2]); g.rotation.set(0, 0, 0); }
      else if (carrier === id) {
        g.position.copy(new THREE.Vector3(0.34, -0.36, -0.8).applyQuaternion(this.camera.quaternion).add(this.camera.position));
        g.quaternion.copy(this.camera.quaternion);
      } else {
        const d = this.dummies.get(carrier);
        if (d) { g.position.copy(d.d.group.position).add(new THREE.Vector3(0, 1.0, 0)); g.quaternion.copy(d.d.group.quaternion); }
      }
      g.userData.light.intensity = 28 + Math.sin(t * 17 + i) * 2;
    });
  }

  updateCamera(dt) {
    const cam = this.camera, me = this.me;
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const sh = this.shake * this.shake * 0.25;
    let fov = 75;
    if (me.mode === 'seat' && this.cars[me.seat.car]) {
      const c = this.cars[me.seat.car];
      const tankAim = c.spec?.tank && (me.seat.idx === 1 || me.seat.idx === 2);
      if (tankAim) {
        // canonnier / mitrailleur : caméra derrière la tourelle, dans l'axe de la visée (clic droit = viseur du canon)
        const f = new THREE.Vector3(-Math.sin(me.yaw), 0, -Math.cos(me.yaw));
        const piv = new THREE.Vector3(me.seat.idx === 1 ? 0 : 0.55, me.seat.idx === 1 ? 1.7 : 1.9, -0.4).applyQuaternion(c.quat).add(c.pos);
        const want = this.camZoom ? piv.clone().addScaledVector(f, 2.5).setY(piv.y - 0.4) : piv.clone().addScaledVector(f, -8.5).setY(piv.y + 2.3);
        this.camPos.lerp(want, Math.min(1, dt * (this.camZoom ? 20 : 10)));
        cam.position.copy(this.camPos);
        cam.quaternion.setFromEuler(new THREE.Euler(me.pitch, me.yaw, 0, 'YXZ'));
      } else if (c.spec?.tank && !this.chase) {
        // pilote sans caméra extérieure : le périscope à l'avant
        cam.position.copy(new THREE.Vector3(0, 0.75, 2.7).applyQuaternion(c.quat).add(c.pos));
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(me.pitch, me.yaw, 0, 'YXZ'));
        cam.quaternion.copy(c.quat).multiply(q);
        this.camPos.copy(cam.position);
      } else if (this.chase) {
        const yaw = c.yaw();
        const far = c.spec?.tank ? 13 : c.kind === 'grue' ? 15 : c.kind === 'chariot' ? 8.5 : 8, up = c.spec?.tank ? 5.5 : c.kind === 'grue' ? 7 : 3.2;
        const want = new THREE.Vector3(-Math.sin(yaw) * far, up, -Math.cos(yaw) * far).add(c.pos);
        this.camPos.lerp(want, Math.min(1, dt * 6));
        cam.position.copy(this.camPos);
        const look = c.kind === 'grue' ? c.hookWorld().hook.lerp(c.pos, 0.5) : c.kind === 'chariot' ? new THREE.Vector3(0, 0.6, 2.4).applyQuaternion(c.quat).add(c.pos) : c.pos.clone().add(new THREE.Vector3(0, 1, 0));
        cam.lookAt(look);
      } else {
        cam.position.copy(c.seatWorld(me.seat.idx));
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(me.pitch, me.yaw, 0, 'YXZ'));
        cam.quaternion.copy(c.quat).multiply(q);
        this.camPos.copy(cam.position);
      }
      fov = 75 + Math.min(18, Math.abs(c.speed) * 0.4);
      if (tankAim) fov = this.camZoom ? 22 : 72;
    } else if (this.spotCtl && this.spotRig) {
      // à la régie : on voit depuis le haut de la tour, les projecteurs suivent le regard
      cam.position.copy(this.spotRig.eye);
      cam.quaternion.setFromEuler(new THREE.Euler(me.pitch, me.yaw, 0, 'YXZ'));
      this.camPos.copy(cam.position);
      fov = 60;
    } else if (this.fossil?.praying && me.mode === 'foot') {
      // à genoux : la caméra passe derrière, un peu au-dessus (on tourne autour avec la souris)
      const want = new THREE.Vector3(Math.sin(me.yaw) * 3.4, 2.3, Math.cos(me.yaw) * 3.4).add(me.pos);
      this.camPos.lerp(want, Math.min(1, dt * 5)); cam.position.copy(this.camPos);
      cam.lookAt(me.pos.clone().add(new THREE.Vector3(0, 0.8, 0)));
    } else {
      me.eye(cam.position);
      const roll = me.mode === 'fly' ? this.t * 7 : 0;
      cam.quaternion.setFromEuler(new THREE.Euler(me.mode === 'fly' ? this.t * 5 : me.pitch, me.yaw, roll, 'YXZ'));
      this.camPos.copy(cam.position);
      if (me.speed > 6) fov = 80;
    }
    if (this.camZoom && !(me.mode === 'seat' && this.cars[me.seat.car]?.spec?.tank)) fov = 28;
    if (this.fossil && this.st.gm === 'fossile') fov += this.fossil.cameraFx(cam, dt);
    if (sh > 0) { cam.position.x += (Math.random() - 0.5) * sh; cam.position.y += (Math.random() - 0.5) * sh; cam.rotateZ((Math.random() - 0.5) * sh * 0.3); }
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * (this.camZoom ? 10 : 4)); cam.updateProjectionMatrix(); }
    A.setListener(cam.position, new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion));
  }

  updateHud(dt) {
    const st = this.st, L = this.lvl(st), hud = this.hud, me = this.me, id = this.myId();
    hud.update(dt);
    if (this._gmLbl !== st.gm) { this._gmLbl = st.gm; const lb = document.querySelector('#sub b'); if (lb) lb.textContent = (st.gm || 'cascade') === 'cascade' ? 'LA RÉAL' : st.gm === 'tank' ? 'RADIO' : 'É.V.A.'; }
    const isCam = st.cam === id;
    const timer = st.s === 'count' ? String(Math.max(1, Math.ceil(st.stT))) : st.s === 'take' ? '● REC' : '';
    // « 3, 2, 1, Action ! » en grand pour tout le monde
    const cd = st.s === 'count' ? Math.max(1, Math.ceil(st.stT)) : (st.s === 'take' || st.s === 'jeu' || st.s === 'course') ? 0 : -1;
    if (cd !== this.lastCd) {
      if (cd > 0) { hud.big(`<span style="font-size:2.6em">${cd}</span>`, '#ffd21a', 1.1); A.beep(); }
      else if (cd === 0 && this.lastCd > 0) { hud.big(st.gm === 'cascade' || !st.gm ? 'ACTION !' : 'PARTEZ !', '#ff4040', 1.6, st.gm === 'trou' ? 'Tout dans le trou !' : st.gm === 'chars' ? `${CHARS_LAPS} tours !` : st.gm === 'tank' ? 'La police arrive !' : 'Ça tourne !'); A.beep(true); }
      this.lastCd = cd;
    }
    if (st.gm === 'tank') this.tankHud(st);
    if (st.gm && st.gm !== 'cascade') this.modeHud(st);
    else {
    const phase = { attente: 'En attente', prep: 'PRÉPARATION', count: 'ACTION !', take: '● PRISE EN COURS', result: 'COUPEZ !', fin: 'Fin du tournage' }[st.s] || '';
    const g = L.goal, val = (st.stats || {})[g.k] || 0, ok = val >= g.n;
    hud.top(`Niveau ${st.lv + 1}/${LEVELS.length} : ${L.name} <span class="phase ${st.s}">${phase}</span>`, timer,
      `<span class="${ok ? 'ok' : ''}">${ok ? '✔' : '○'} ${g.t}${g.k === 'bump' || g.k === 'kmh' || g.k === 'air' ? ` (meilleur : ${Math.round(val)}${g.k === 'air' ? ' m' : ' km/h'})` : g.n > 1 ? ` (${Math.round(val)}/${g.n})` : ''}</span> · Objectif ${L.target} pts${st.s === 'take' || st.s === 'result' ? ` · <b>${st.score || 0} pts</b>` : ''}`,
      st.s === 'take');
    this.arena.drawScreen({
      title: `NIVEAU ${st.lv + 1} · ${L.name.toUpperCase()}`,
      timer: st.s === 'take' || st.s === 'result' ? String(st.score || 0) : timer,
      cars: st.s === 'take' || st.s === 'result' ? 'POINTS DE LA PRISE' : phase,
      note: g.t, color: st.s === 'take' ? '#ff4040' : '#ffd21a',
    });
    hud.wait(st.s === 'attente', this.isHost ? (IS_MOBILE ? 'Appuie sur <b>Commencer le tournage</b>.' : 'Appuie sur <b>Entrée</b> pour commencer le tournage (ou <b>F5</b> pour choisir le niveau).') : 'L\'hôte va lancer le tournage…', this.isHost, this.solo ? '' : this.net.code);
    }
    // viseur de l'appareil photo (dès la préparation, pour s'entraîner)
    const holdCam = (st.gm || 'cascade') === 'cascade' && this.holdsCam();
    hud.viewfinder(holdCam, this.camZoom, st.s === 'take' && (!!st.photo || this.photoDone), st.s === 'prep' || st.s === 'attente');
    this.handCam.visible = holdCam && !this.camZoom;
    const held = this.heldProp();
    const carryingLamp = (st.lamps || []).some((l) => l[3] === id);
    if (me.mode === 'seat') {
      const c = this.cars[me.seat.car];
      const drv = me.seat.idx === 0;
      hud.prompt(c.spec?.team != null && drv && (st.s === 'attente' || st.s === 'pose' || st.s === 'count') ? 'Voiture bloquée jusqu\'au départ (l\'hôte appuie sur <b>Entrée</b>)' : st.s === 'prep' && c.spec?.stunt && drv ? '<b>ESSAI À BLANC</b> : entraîne-toi, la voiture ne s\'abîme pas. <b>E</b> (sortir) = tout revient en place. Prêts ? Un joueur fait claquer le <b>clap</b> pour lancer la vraie prise' : '');
      let ctl;
      if (!drv) ctl = [['C', 'camera', 'Caméra'], ['E', 'door', 'Sortir']];
      else if (c.kind === 'car') ctl = [['ZQSD', 'wheel', 'Conduire'], ['Espace', 'brake', 'Frein à main'], ...(c.spec.rocket || c.spec.type === 'fusee' ? [['Maj', 'up', `Réacteur (${(c.raw?.[34] ?? 3).toFixed(1)} s)`]] : []), ...(c.spec.type === 'kangourou' ? [['Maj', 'jump', 'SAUT !']] : []), ['H', 'horn', 'Klaxon'], ...(st.s === 'take' && !this.camHolder() && !st.photo ? [['F', 'camera', 'PHOTO (appareil posé)']] : []), ['R', 'flip', 'Remettre sur roues'], ['C', 'camera', 'Caméra'], ['E', 'door', 'Sortir']];
      else if (c.kind === 'rouleau') ctl = [['ZQSD', 'wheel', 'Conduire (roule sur une voiture pour l\'aplatir)'], ['Espace', 'brake', 'Freiner'], ['C', 'camera', 'Caméra'], ['E', 'door', 'Sortir']];
      else if (c.kind === 'chariot') ctl = [['ZQSD', 'wheel', 'Conduire'], ['Clic G', 'up', 'Monter les fourches (soulève un tremplin)'], ['Clic D', 'down', 'Descendre (le pose)'], ['C', 'camera', 'Caméra'], ['E', 'door', 'Sortir']];
      else if (c.mode) ctl = [['Q|D', 'rotate', 'Tourner la flèche'], ['Z|S', 'boom', 'Lever / baisser la flèche'], ['Clic G', 'up', 'Remonter le crochet'], ['Clic D', 'down', 'Descendre le crochet'], ['Espace', 'hook', c.attached ? 'Lâcher (se soude au sol)' : 'Accrocher'], ...(c.attached ? [['R', 'rotate', 'Tourner la charge']] : []), ['X', 'legs', 'Rentrer les pieds (rouler)'], ['E', 'door', 'Sortir']];
      else ctl = [['ZQSD', 'wheel', 'Conduire'], ['X', 'legs', 'Sortir les pieds (lever)'], ['C', 'camera', 'Caméra'], ['E', 'door', 'Sortir']];
      if (c.spec?.tank) ctl = this.tankCtl(me.seat.idx, st);
      if (IS_MOBILE && this.solo && st.s === 'prep' && drv) ctl.push(['Entrée', 'camera', 'ACTION !']);
      if (this.isHost && (st.gm || 'cascade') !== 'cascade') { const k = this.modeEnterLabel(st); if (k) ctl.push(['Entrée', 'camera', k]); }
      if (this.isHost && st.s === 'take' && !st.ended) ctl.push(['Entrée', 'camera', 'COUPEZ ! (finir la prise)']);
      ctl.push(['Molette', 'camera', 'Montrer (ping)']);
      hud.controls(ctl);
      hud.speed(c.kind === 'car' ? Math.abs(c?.speed || 0) * 3.6 : null, c?.pannes.length ? c.pannes.map((p) => `⚠ ${PANNES[p] || p}`).join('<br>') : '', c.kind === 'car' ? c.gear : null, c.kind === 'car' ? c.rpm : 0);
    } else {
      const n = me.mode === 'foot' ? this.nearestCar() : null;
      const gmode = st.gm || 'cascade';
      const prepping = gmode === 'cascade' ? st.s === 'prep' || st.s === 'attente' : (gmode === 'trou' || gmode === 'coop') ? true : st.s === 'pose' || st.s === 'attente';
      let p = '';
      if (this.spotCtl) p = '🔦 <b>RÉGIE</b> : vise avec la souris pour éclairer la voiture · <b>E</b> quitter';
      else if (this.nearDesk()) p = st.spot?.by && st.spot.by !== id ? `Régie occupée par ${esc(this.nameOf(st.spot.by))}` : '<b>E</b> : piloter les projecteurs (régie)';
      else if (me.mode === 'foot' && this.nearReset()) p = '<b>E</b> : bouton rouge (recommencer le niveau)';
      else if (held >= 0) p = `Tu portes : <b>${PROPS[this.props[held].userData.type].name}</b> · <b>F</b> poser · <b>R</b> tourner${this.props[held].userData.type === 'clap' && st.s === 'prep' ? ' · <b>Clic</b> : CLAP, ACTION !' : ''}`;
      else if (me.pushing > 0 && this.pushProp && !this.solo) p = 'Pousser un gros accessoire : il faut être au moins <b>2</b> (ou le chariot élévateur)';
      else if (!n && me.mode === 'foot' && this.nearestCar(true)) { const o = this.nearestCar(true).spec.team, my = this.teamOf(this.myId()); p = `Voiture de l'équipe <b style="color:${TEAMS[o].css}">${TEAMS[o].name}</b> : prends une voiture <b style="color:${TEAMS[my].css}">${TEAMS[my].name}</b> (flèches au-dessus)`; }
      else if (n) p = `<b>E</b> : monter (${n.kind === 'car' ? (n.spec?.cible ? 'voiture cible' : !n.seats[0] ? 'conducteur' : 'passager') : ENGIN_NAME[n.kind]})`;
      else if (prepping && this.nearestSmall() >= 0) p = `<b>F</b> : porter ${PROPS[this.props[this.nearestSmall()].userData.type].name.toLowerCase()}`;
      else if (prepping && this.nearestBig() >= 0) p = `${PROPS[this.props[this.nearestBig()].userData.type].name} : soudé au sol, à déplacer avec la <b>grue</b>`;
      else if (gmode === 'cascade' && !holdCam && me.mode === 'foot' && this.camIdx() >= 0 && !this.camHolder() && this.props[this.camIdx()] && this.props[this.camIdx()].position.distanceTo(me.pos) < 3 && (!st.cam || st.cam === id)) p = '<b>F</b> : reprendre l\'appareil photo';
      else if (gmode === 'cascade' && !prepping && !holdCam && st.s === 'take' && !this.camHolder() && !st.photo) p = '<b>Clic</b> : déclencher l\'appareil posé';
      hud.prompt(p);
      const ctl = [['ZQSD', 'walk', 'Marcher'], ['Maj', 'run', 'Sprinter'], ['Espace', 'jump', 'Sauter'], ['E', 'door', 'Monter']];
      if (prepping && this.props.length) ctl.push(['F', 'lamp', held >= 0 ? 'Poser' : 'Porter un accessoire'], ...(held >= 0 ? [['R', 'rotate', 'Tourner l\'accessoire']] : []));
      if ((L.lamps || []).length) ctl.push(['F', 'lamp', carryingLamp ? 'Poser la lampe' : 'Prendre une lampe']);
      if (holdCam) ctl.push(['Clic G', 'camera', st.s === 'take' ? (st.photo || this.photoDone ? 'Photo prise ✔' : 'PHOTO (une seule !)') : 'Photo d\'essai (illimité)'], ['Clic D', 'camera', 'Zoom'], ['F', 'lamp', 'Poser l\'appareil (il photographie seul)']);
      if (gmode === 'cascade' && st.s === 'prep') ctl.push(held >= 0 && this.props[held].userData.type === 'clap' ? ['Clic G', 'camera', '🎬 CLAP ! (lancer la prise)'] : ['F', 'camera', 'Le CLAP (au dépôt) lance la prise']);
      if (this.isHost && st.s === 'take' && !st.ended) ctl.push(['Entrée', 'camera', 'COUPEZ ! (finir la prise)']);
      if (gmode === 'cascade' && (st.s === 'take' || prepping) && this.pyroList().length) ctl.push(['G', 'up', st.fire ? 'Feux d\'artifice allumés ✔' : st.s === 'take' ? 'ALLUMER LES FEUX D\'ARTIFICE' : 'Feux d\'artifice (pose-les avec F, G pendant la prise)']);
      if (gmode === 'cascade' && !holdCam && st.s === 'take' && !this.camHolder() && !st.photo && !this.photoDone) ctl.push(['Clic G', 'camera', 'PHOTO (appareil posé)']);
      if (IS_MOBILE && this.isHost && gmode === 'cascade') ctl.push(['F5', 'flip', 'Niveaux']);
      if (this.isHost && gmode !== 'cascade') { const k = this.modeEnterLabel(st); if (k) ctl.push(['Entrée', 'camera', k]); }
      if (gmode === 'fossile' && this.fossil) {
        hud.prompt(this.fossil.prompt());
        ctl.length = 0;
        ctl.push(['ZQSD', 'walk', 'Marcher'], ['Clic G', 'hammer', 'Utiliser l\'outil'], ['E', 'door', 'Prendre · verser · acheter · pupitre'], ['F', 'lamp', 'Poser l\'outil (sur la table ou par terre)'], ['G', 'pray', 'Prier'], ['Tab', 'next', 'Scores']);
      }
      ctl.push(['Molette', 'camera', 'Montrer (ping)'], ...(IS_MOBILE ? [] : [['M', 'music', 'Volume du son']]));
      hud.controls(ctl);
      hud.speed(null);
    }
    if (!this.solo) {
      const names = this.net.roster.map((p) => `<span style="color:${['#ffc61a', '#ff7a1a', '#4fc8ff', '#9be02a'][p.slot % 4]}">${esc(p.name)}${p.id === this.net.hostId ? ' ★' : ''}${p.id === st.cam ? ' 🎥' : ''}</span>`).join(' ');
      hud.roster(names);
    }
  }

  render() {
    const st = this.st, casc = (st.gm || 'cascade') === 'cascade';
    // appareil posé : l'hôte garde sa meilleure photo de la prise (et filme le clip depuis lui)
    const onStand = casc && st.s === 'take' && !this.camHolder() && this.camIdx() >= 0;
    let standCam = null;
    if (this.isHost && onStand && !st.photo && this.t - (this.candT || 0) > 0.3) {
      this.candT = this.t;
      standCam = this.setupTripod();
      const sc = this.photoScore(standCam);
      if (sc.pts > (this.cand?.pts || 0) + 30) {
        this.renderer.render(this.scene, standCam);
        this.cand = { img: this.capture(), pts: sc.pts, tags: [...sc.tags], all: sc.all, allAir: sc.allAir };
      }
    }
    // le clip de la prise (4 images par seconde, les 12 dernières secondes)
    const rec = casc && st.s === 'take' && !this.replaySent && this.amRecorder();
    if (rec && this.t - (this.repT || 0) > 0.25) {
      this.repT = this.t;
      const img = this.camHolder() ? null : this.replayFrame(standCam || this.setupTripod());
      (this.replayBuf ||= []).push({ img, wait: !img });
      if (this.replayBuf.length > 48) this.replayBuf.shift();
    }
    this.renderer.render(this.scene, this.camera);
    if (this.replayBuf?.length && this.replayBuf[this.replayBuf.length - 1].wait) { const f = this.replayBuf[this.replayBuf.length - 1]; f.img = this.replayFrame(null); f.wait = false; }
    const ph = this.pendingPhoto;
    if (!ph) return;
    this.pendingPhoto = null;
    let cam = this.camera;
    if (ph.tripod) { cam = this.setupTripod(); this.renderer.render(this.scene, cam); }
    const { pts, tags, all, allAir } = this.photoScore(cam);
    const img = this.capture();
    if (ph.tripod) this.renderer.render(this.scene, this.camera);
    if (ph.practice) { // photo d'essai : seulement pour moi, elle ne compte pas
      A.flashPop(); this.hud.flash(0.6);
      this.hud.polaroid(img, `ESSAI : ${pts} pts`, tags);
      return;
    }
    const name = ph.tripod ? 'Appareil posé' : this.myName;
    this.net.broadcast('photoimg', { img, name });
    this.net.act('photo', { pts, tags, name, auto: ph.tripod, all, allAir });
  }
  resize() { this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); }
}
