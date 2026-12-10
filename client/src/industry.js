import * as THREE from 'three';
import { getGroundHeight } from './world.js';
import { glowMaterial } from './effects.js';
import { CELL } from './blocks.js';

// La chaîne de production :
//   gisement de pierre → (brise-roche) → pierres au sol → (camion) → fabrique → blocs de béton

const STONES_PER_BLOCK = 3; // il faut 3 pierres pour fabriquer 1 bloc
const HITS_PER_STONE = 1.1; // secondes de marteau pour détacher une pierre

// Petits éclats qui volent quand on tape dans la roche
class Debris {
  constructor(scene) {
    this.parts = [];
    const geo = new THREE.TetrahedronGeometry(0.12);
    const mat = new THREE.MeshStandardMaterial({ color: 0x8a8378, roughness: 1 });
    const sparkMat = glowMaterial(0xffb347, 5);
    for (let i = 0; i < 80; i++) {
      const m = new THREE.Mesh(geo, i % 4 === 0 ? sparkMat : mat);
      m.visible = false;
      scene.add(m);
      this.parts.push({ m, v: new THREE.Vector3(), life: 0 });
    }
  }
  burst(at, count = 8) {
    for (let n = 0; n < count; n++) {
      const p = this.parts.find((p) => p.life <= 0);
      if (!p) return;
      p.m.position.copy(at);
      p.v.set((Math.random() - 0.5) * 6, 2 + Math.random() * 4, (Math.random() - 0.5) * 6);
      p.life = 0.6 + Math.random() * 0.6;
      p.m.visible = true;
    }
  }
  update(dt) {
    for (const p of this.parts) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.v.y -= 18 * dt;
      p.m.position.addScaledVector(p.v, dt);
      p.m.rotation.x += dt * 10;
      p.m.rotation.y += dt * 7;
      if (p.m.position.y < 0.05) {
        p.m.position.y = 0.05;
        p.v.multiplyScalar(0.3);
      }
      if (p.life <= 0) p.m.visible = false;
    }
  }
}

export class Industry {
  constructor({ scene, assets, colliders, blocks, listener }) {
    this.scene = scene;
    this.colliders = colliders;
    this.blocks = blocks;
    this.listener = listener;
    this.sounds = assets.sounds;
    this.lib = assets.models.construction.scene;
    this.deposits = [];
    this.stones = []; // pierres posées au sol, prêtes à être ramassées
    this.debris = new Debris(scene);
    this.time = 0;

    // Gisements de pierre (avec des cristaux violets qui brillent)
    for (const [x, z] of [
      [-6.5, -28],
      [-27.5, -18],
      [27.5, 27.5],
    ]) {
      this.addDeposit(x, z);
    }
    this.buildFactory(24, -25);
  }

  // Son positionnel ponctuel à un endroit du monde
  playAt(name, pos, volume = 1, ref = 8) {
    const buf = this.sounds[name];
    if (!buf) return;
    const holder = new THREE.Object3D();
    holder.position.copy(pos);
    this.scene.add(holder);
    const a = new THREE.PositionalAudio(this.listener);
    a.setBuffer(buf);
    a.setRefDistance(ref);
    a.setVolume(volume);
    holder.add(a);
    a.onEnded = () => {
      a.isPlaying = false;
      this.scene.remove(holder);
    };
    a.play();
  }

  addDeposit(x, z) {
    const y = getGroundHeight(x, z);
    const group = new THREE.Group();
    group.position.set(x, y, z);
    const rock = this.lib.getObjectByName('stone_005').clone();
    rock.position.set(0, -0.2, 0);
    rock.scale.setScalar(0.45);
    rock.traverse((m) => m.isMesh && (m.castShadow = m.receiveShadow = true));
    group.add(rock);
    // éboulis autour du gisement (petites pierres du pack) et halo violet au sol
    const pebbles = ['stone_013', 'stone_019', 'stone_020', 'stone_014', 'stone_017'];
    for (let i = 0; i < 14; i++) {
      const t = this.lib.getObjectByName(pebbles[i % pebbles.length]);
      if (!t) continue;
      const p = t.clone();
      const a = Math.random() * Math.PI * 2;
      const d = 2 + Math.random() * 1.8;
      p.position.set(Math.cos(a) * d, -0.05, Math.sin(a) * d);
      p.rotation.set(0, Math.random() * 6.28, 0);
      p.scale.setScalar(1.2 + Math.random() * 2);
      p.traverse((m) => m.isMesh && (m.castShadow = m.receiveShadow = true));
      group.add(p);
    }
    if (!Industry.halo) {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d');
      const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grd.addColorStop(0, 'rgba(255,255,255,0.7)');
      grd.addColorStop(0.45, 'rgba(255,255,255,0.2)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, 128, 128);
      Industry.halo = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: new THREE.Color(0xb04dff).multiplyScalar(0.6), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    }
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2), Industry.halo);
    halo.position.y = 0.06;
    group.add(halo);
    // cristaux
    const crystalMat = glowMaterial(0xb04dff, 2);
    const crystals = [];
    for (let i = 0; i < 7; i++) {
      // prisme hexagonal pointu qui sort de la roche, penché vers l'extérieur
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0, 0.22, 1.1, 6).translate(0, 0.55, 0), crystalMat);
      const a = (i / 7) * Math.PI * 2 + Math.random();
      c.position.set(Math.cos(a) * 1.2, 0.6 + Math.random() * 0.5, Math.sin(a) * 1.2);
      c.scale.setScalar(0.8 + Math.random() * 0.7);
      c.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6);
      group.add(c);
      crystals.push(c);
    }
    const light = new THREE.PointLight(0xb04dff, 6, 8, 1.8);
    light.position.y = 1.6;
    group.add(light);
    this.scene.add(group);
    const collider = new THREE.Box3(new THREE.Vector3(x - 1.7, y - 1, z - 1.7), new THREE.Vector3(x + 1.7, y + 1.4, z + 1.7));
    this.colliders.push(collider);
    this.deposits.push({ group, rock, crystals, light, collider, hp: 8, progress: 0, regrow: 0, pos: new THREE.Vector3(x, y, z) });
  }

  // Le brise-roche tape à cet endroit pendant dt secondes. Retourne true si ça touche de la roche.
  hammer(tip, dt) {
    for (const d of this.deposits) {
      if (d.hp <= 0) continue;
      if (Math.hypot(tip.x - d.pos.x, tip.z - d.pos.z) > 2.6 || tip.y > d.pos.y + 2.2) continue;
      d.progress += dt;
      if (Math.random() < dt * 14) this.debris.burst(tip, 2);
      if (d.progress >= HITS_PER_STONE) {
        d.progress = 0;
        d.hp--;
        this.spawnStone(d);
        this.debris.burst(tip, 14);
        this.playAt('debris', tip, 1, 8);
        const s = 0.45 * (0.55 + 0.45 * (d.hp / 8));
        d.rock.scale.setScalar(s);
        if (d.hp <= 0) {
          d.group.visible = false;
          d.collider.makeEmpty();
          d.regrow = 60; // le gisement repousse au bout d'une minute
        }
      }
      return true;
    }
    return false;
  }

  spawnStone(d) {
    const name = Math.random() < 0.5 ? 'stone_019' : 'stone_020';
    const stone = this.lib.getObjectByName(name).clone();
    stone.scale.setScalar(1.8);
    const a = Math.random() * Math.PI * 2;
    const r = 2.4 + Math.random() * 1.2;
    const x = d.pos.x + Math.cos(a) * r;
    const z = d.pos.z + Math.sin(a) * r;
    stone.position.set(x, getGroundHeight(x, z) + 0.4, z);
    stone.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    stone.traverse((m) => m.isMesh && (m.castShadow = true));
    // un petit éclat violet pour bien les voir dans le noir
    const glow = new THREE.Mesh(new THREE.OctahedronGeometry(0.12), glowMaterial(0xb04dff, 4));
    glow.position.y = 0.25;
    stone.add(glow);
    this.scene.add(stone);
    this.stones.push({ obj: stone, flying: null });
  }

  // ---------------------------------------------------------------- Fabrique de blocs
  buildFactory(x, z) {
    const y = getGroundHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const yellow = new THREE.MeshStandardMaterial({ color: 0xd9a21b, roughness: 0.6, metalness: 0.2 });
    const grey = new THREE.MeshStandardMaterial({ color: 0x6d6f73, roughness: 0.8, metalness: 0.3 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.7 });
    const add = (geo, mat, px, py, pz) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(px, py, pz);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      return m;
    };
    // bâtiment
    add(new THREE.BoxGeometry(5, 3.2, 4), grey, 0, 1.6, 0);
    add(new THREE.BoxGeometry(5.2, 0.3, 4.2), yellow, 0, 3.3, 0);
    // silo + trémie (entonnoir) où l'on verse les pierres
    add(new THREE.CylinderGeometry(1.2, 1.2, 4, 20), yellow, -1.2, 5.3, 0);
    const hopper = add(new THREE.CylinderGeometry(2.2, 0.8, 1.6, 20, 1, true), dark, -4.8, 1.5, 0);
    hopper.material = dark.clone();
    hopper.material.side = THREE.DoubleSide;
    add(new THREE.BoxGeometry(2.8, 0.25, 0.8).rotateZ(-0.5), dark, -3.2, 2.6, 0); // tapis vers le silo
    // sortie des blocs (vers l'ouest)
    add(new THREE.BoxGeometry(0.2, 1.6, 2), dark, 0, 0.8, 2.1);
    // néons
    const neon = glowMaterial(0xff7a1e, 2.5);
    for (const sx of [-2.5, 2.5]) add(new THREE.BoxGeometry(0.08, 3.2, 0.08), neon, sx, 1.6, 2.02);
    add(new THREE.TorusGeometry(2.2, 0.06, 8, 40).rotateX(Math.PI / 2), neon, -4.8, 2.3, 0);
    // panneau "BLOCS"
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 256, 64);
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillStyle = '#ff9a3c';
    ctx.textAlign = 'center';
    ctx.fillText('BLOCS', 128, 48);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const signMat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(3, 3, 3) });
    add(new THREE.PlaneGeometry(2.4, 0.6), signMat, 0, 2.7, 2.03);

    const light = new THREE.PointLight(0xff8a2e, 12, 12, 1.6);
    light.position.set(-4.8, 3, 0);
    g.add(light);
    this.scene.add(g);
    this.colliders.push(new THREE.Box3().setFromObject(g).expandByScalar(-0.2));

    // Zone de vidage (à côté de la trémie) : cercle orange au sol
    this.dumpZone = new THREE.Vector3(x - 8.5, y, z);
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 2.75, 48), glowMaterial(0xff7a1e, 1.2));
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(this.dumpZone).setY(y + 0.06);
    this.scene.add(ring);
    this.ring = ring;

    // Où sortent les blocs : quelques cases devant la fabrique (vers le centre de l'arène)
    this.outputCells = [];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) this.outputCells.push([Math.round((x - 9 + i * 2 * CELL) / CELL) * CELL, (Math.floor((z + 6 + j * CELL) / CELL) + 0.5) * CELL]);
    this.factory = { group: g, stones: 0, timer: 0, made: 0, pos: new THREE.Vector3(x, y, z), light };
  }

  // Le camion vide sa benne : si c'est dans la zone, les pierres vont à la fabrique
  deliver(count, at) {
    if (at.distanceTo(this.dumpZone) > 5) return false;
    this.addStones(count);
    return true;
  }

  // Pierres livrées à la fabrique (partie à 2 : chez l'invité, on les envoie à l'hôte qui fabrique)
  addStones(n) {
    if (this.net?.isGuest) this.net.send({ t: 'stones', n });
    else this.factory.stones += n;
  }

  update(dt, trucks) {
    this.time += dt;
    this.debris.update(dt);
    // gisements : les cristaux pulsent, et repoussent après un moment
    for (const d of this.deposits) {
      d.light.intensity = 5 + Math.sin(this.time * 2 + d.pos.x) * 2;
      if (d.hp <= 0) {
        d.regrow -= dt;
        if (d.regrow <= 0) {
          d.hp = 8;
          d.rock.scale.setScalar(0.45);
          d.group.visible = true;
          d.collider.set(new THREE.Vector3(d.pos.x - 1.7, d.pos.y - 1, d.pos.z - 1.7), new THREE.Vector3(d.pos.x + 1.7, d.pos.y + 1.4, d.pos.z + 1.7));
        }
      }
    }

    // Pierres poussées par le bulldozer dans la zone de la fabrique : elles y vont directement
    for (let i = this.stones.length - 1; i >= 0; i--) {
      const s = this.stones[i];
      if (s.flying || s.obj.position.distanceTo(this.dumpZone) > 3.2) continue;
      this.debris.burst(s.obj.position, 8);
      this.playAt('debris', s.obj.position, 0.8, 8);
      this.scene.remove(s.obj);
      this.stones.splice(i, 1);
      this.addStones(1);
    }
    // Les camions ramassent les pierres en passant à côté (elles volent dans la benne)
    for (const s of this.stones) {
      if (s.flying) continue;
      for (const t of trucks) {
        if (t.cargo >= t.capacity) continue;
        if (t.root.position.distanceTo(s.obj.position) < 4.5) {
          s.flying = { truck: t, k: 0, from: s.obj.position.clone() };
          t.cargo++;
          break;
        }
      }
    }
    for (let i = this.stones.length - 1; i >= 0; i--) {
      const s = this.stones[i];
      if (!s.flying) continue;
      s.flying.k += dt * 2;
      const to = s.flying.truck.bedPoint(new THREE.Vector3());
      const k = Math.min(1, s.flying.k);
      s.obj.position.lerpVectors(s.flying.from, to, k);
      s.obj.position.y += Math.sin(k * Math.PI) * 3;
      if (k >= 1) {
        this.scene.remove(s.obj);
        this.stones.splice(i, 1);
        s.flying.truck.onStoneLoaded();
      }
    }

    // Fabrique : 3 pierres → 1 bloc, toutes les 4 secondes
    const f = this.factory;
    this.ring.material.color.setHex(0xff7a1e).multiplyScalar(2 + Math.sin(this.time * 4) * 1.2);
    if (f.stones >= STONES_PER_BLOCK) {
      f.timer += dt;
      f.light.intensity = 12 + Math.sin(this.time * 20) * 6;
      if (f.timer >= 4) {
        f.timer = 0;
        f.stones -= STONES_PER_BLOCK;
        const [bx, bz] = this.outputCells[f.made % this.outputCells.length];
        f.made++;
        this.blocks.spawn(bx, bz, 0, 'bloc', true);
        this.playAt('press', new THREE.Vector3(bx, 1, bz), 1, 10);
        this.debris.burst(new THREE.Vector3(bx, 1.5, bz), 6);
      }
    } else f.light.intensity = 12;
  }
}
