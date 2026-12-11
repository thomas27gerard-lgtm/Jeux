import * as THREE from 'three';
import { heightAt } from './world.js';
import { spawnSparks } from './particles.js';
import { boom } from './audio.js';

// Ennemis volants rouge vif : ils sortent du nid / de la bête et foncent sur
// les joueurs dans la forêt. Ils brillent dans le brouillard : le tireur d'élite
// les voit depuis la colline.

const bodyMat = new THREE.MeshBasicMaterial({ color: '#ff2a1a', fog: false });
const glowMat = new THREE.MeshBasicMaterial({ color: '#ff3a20', fog: false, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false });
const wingMat = new THREE.MeshBasicMaterial({ color: '#b3140c', fog: false, side: THREE.DoubleSide });
const eyeMat = new THREE.MeshBasicMaterial({ color: '#fff2a0', fog: false });

function flyerModel() {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 0), bodyMat); b.scale.set(1, 0.8, 1.4); g.add(b);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 8), glowMat); g.add(glow);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), eyeMat); eye.position.set(0, 0.15, -0.85); g.add(eye);
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.4, 2.6, 0.2, 0.3, 0, 0, 0.8], 3));
  wingGeo.computeVertexNormals();
  const wings = [-1, 1].map((s) => { const w = new THREE.Mesh(wingGeo, wingMat); w.scale.x = s; g.add(w); return w; });
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.25, 1.4, 4), bodyMat); tail.rotation.x = Math.PI / 2; tail.position.z = 1.3; g.add(tail);
  g.userData.wings = wings;
  return g;
}

export class Flyers {
  constructor(scene, fx) {
    this.scene = scene; this.fx = fx;
    this.list = [];
    this.timer = 25;
    this.screech = null;
  }

  reset() { this.list.forEach((f) => f.mesh.removeFromParent()); this.list = []; this.timer = 25; }

  spawn(from, target) {
    const m = flyerModel();
    const p = from.clone(); p.y = heightAt(p.x, p.z) + 4;
    m.position.copy(p);
    this.scene.add(m);
    this.list.push({ mesh: m, target, vel: new THREE.Vector3(0, 8, 0), t: Math.random() * 10, state: 'rise', hp: 1 });
  }

  // origin : position du nid ou de la bête ; targets : personnages dans la forêt
  update(dt, origin, targets, onHit) {
    if (origin && targets.length) {
      this.timer -= dt;
      if (this.timer <= 0 && this.list.length < 4) {
        this.timer = 18 + Math.random() * 14;
        const n = 1 + (Math.random() < 0.4 ? 1 : 0);
        for (let i = 0; i < n; i++) this.spawn(origin.clone().add(new THREE.Vector3((Math.random() - 0.5) * 10, 0, (Math.random() - 0.5) * 10)), targets[Math.floor(Math.random() * targets.length)]);
      }
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      f.t += dt;
      const m = f.mesh;
      const tgt = f.target.mode === 'quad' && f.target.quad ? f.target.quad.pos : f.target.pos;
      const toT = new THREE.Vector3().subVectors(tgt, m.position);
      const hd = Math.hypot(toT.x, toT.z);
      let desired;
      if (f.state === 'rise') {
        desired = new THREE.Vector3(toT.x, 0, toT.z).normalize().multiplyScalar(6).setY(10);
        if (m.position.y > heightAt(m.position.x, m.position.z) + 30) f.state = 'cruise';
      } else if (f.state === 'cruise') {
        const cruiseY = heightAt(m.position.x, m.position.z) + 30 + Math.sin(f.t * 2) * 3;
        desired = new THREE.Vector3(toT.x, 0, toT.z).normalize().multiplyScalar(15);
        desired.y = (cruiseY - m.position.y) * 1.5;
        if (hd < 35) f.state = 'dive';
      } else {
        desired = toT.clone().add(new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(22);
      }
      f.vel.lerp(desired, Math.min(1, dt * 2.2));
      m.position.addScaledVector(f.vel, dt);
      m.lookAt(m.position.clone().add(f.vel));
      const flap = Math.sin(f.t * 16) * 0.7;
      m.userData.wings[0].rotation.z = flap; m.userData.wings[1].rotation.z = -flap;
      // traînée rouge
      if (Math.random() < 0.7) this.fx.glow.emit({ pos: m.position.clone(), vel: new THREE.Vector3(), life: 0.6, size: 1.0, grow: -1.2, color: new THREE.Color('#ff3020'), alpha: 0.7, drag: 0 });
      // contact
      if (f.state === 'dive' && m.position.distanceTo(tgt.clone().add(new THREE.Vector3(0, 1, 0))) < 2.6) {
        onHit(f.target, m.position.clone());
        this.kill(i, false);
        continue;
      }
      if (f.t > 90) this.kill(i, false);
    }
  }

  kill(i, byShot = true) {
    const f = this.list[i];
    spawnSparks(this.fx.glow, f.mesh.position, byShot ? 50 : 30, { color: '#ff4a2a', speed: 18, life: 1.2, size: 0.5 });
    if (byShot) boom(f.mesh.position, this.fx.listener(), { big: 0.25 });
    f.mesh.removeFromParent();
    this.list.splice(i, 1);
  }

  // tir du fusil : test rayon / sphère
  raycast(origin, dir, range = 1200) {
    let best = -1, bt = range;
    const oc = new THREE.Vector3();
    this.list.forEach((f, i) => {
      oc.subVectors(f.mesh.position, origin);
      const t = oc.dot(dir);
      if (t < 0 || t > bt) return;
      const d2 = oc.lengthSq() - t * t;
      if (d2 < 2.2 * 2.2) { bt = t; best = i; }
    });
    return best >= 0 ? { index: best, dist: bt } : null;
  }
}
