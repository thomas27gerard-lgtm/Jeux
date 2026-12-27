// Le ciel, la fumée, la poussière et la qualité du dessin (repris de main.ts de three-voxel-destruction, MIT).
import * as THREE from 'three/webgpu';
import { CAP_MIN, type DeviceProfile, type Quality } from './moteur/calibrate.ts';
import { Particles } from './moteur/particles.ts';
import type { CityRenderer } from './moteur/render.ts';
import { CitySky } from './moteur/sky.ts';

/** Les heures du jour : un ciel Polyhaven (CC0) chacune, et sa lumière. */
const CIELS: { hour: number; name: string; exposure: number; elevation?: number; sun?: number }[] = [
  { hour: 7.5, name: 'morning', exposure: 1 },
  { hour: 12, name: 'noon', exposure: 1 },
  { hour: 14.5, name: 'afternoon', exposure: 1 },
  { hour: 17, name: 'late_afternoon', exposure: 1 },
  { hour: 18.8, name: 'sunset', exposure: 1 },
  { hour: 19.6, name: 'dusk_2', exposure: 0.9, elevation: -3, sun: 0.35 },
  { hour: 21.5, name: 'night', exposure: 0.6, elevation: -25, sun: 0 },
];
interface InfoCiel {
  file: string;
  sun: number[];
  sunIrradiance: number;
}
const LUMIERE = 0.2;
const CHARGES = [1, 0.7, 0.45];
const VENT = new THREE.Vector3(1.6, 0.8, 0);

export class Ambiance {
  readonly fumee: Particles;
  heure = 14.5;
  qualite: Quality = 'high';
  profil: DeviceProfile | null = null;
  /** Cubes libres au plus, pour cette carte graphique, allégé quand ça rame. */
  plafond = 8000;
  imageMs = 16;
  private readonly ciel: CitySky;
  private index: Record<string, InfoCiel> | null = null;
  private soleil = 3;
  private readonly couleur = new THREE.Color();
  private niveauFumee: Quality = 'high';
  private charge = 0;
  private lent = 0;
  private vite = 0;
  private readonly intervalles = new Float32Array(90).fill(1000 / 60);
  private ou = 0;
  private travailMs = 8;
  private mesure = false;
  private readonly view: CityRenderer;

  constructor(view: CityRenderer) {
    this.view = view;
    this.fumee = new Particles(view.renderer, undefined, view.sceneDepth);
    view.smokeScene.add(this.fumee.object);
    view.scene.add(this.fumee.flash);
    this.ciel = new CitySky(view.sunDirection);
    view.scene.add(this.ciel.object);
  }
  async demarrer(): Promise<void> {
    this.index = await fetch('hdri/index.json')
      .then((r) => (r.ok ? (r.json() as Promise<Record<string, InfoCiel>>) : null))
      .catch(() => null);
    this.ciel.update(this.view.camera, 0);
    this.reglerHeure(this.heure);
  }
  heureSuivante(): number {
    const h = (CIELS.find((s) => s.hour > this.heure + 0.01) ?? CIELS[0]).hour;
    this.reglerHeure(h);
    return h;
  }
  private reglerHeure(hour: number): void {
    this.heure = hour;
    const { view, ciel } = this;
    const jour = (hour - 6.3) / 12.8;
    const azimut = Math.PI * (0.15 - jour * 1.1);
    const p = CIELS.reduce((a, s) => (Math.abs(s.hour - hour) < Math.abs(a.hour - hour) ? s : a));
    const info = this.index?.[p.name];
    const temps = performance.now() / 1000;
    if (!info) {
      const e = Math.max(-0.4, Math.sin(Math.PI * jour) * 0.95);
      view.sunDirection.set(Math.cos(e) * Math.cos(azimut), Math.cos(e) * Math.sin(azimut), Math.sin(e)).normalize();
      ciel.sun.copy(view.sunDirection);
      ciel.update(view.camera, temps);
      this.soleil = ciel.sunIntensity();
      view.setEnvironment(ciel.horizon, ciel.sunColor, this.soleil);
      return;
    }
    const [x, y, z] = info.sun;
    const tour = azimut - Math.atan2(y, x);
    const e = p.elevation === undefined ? Math.asin(Math.max(-1, Math.min(1, z))) : (p.elevation * Math.PI) / 180;
    const plat = Math.cos(e) / Math.max(1e-6, Math.hypot(x, y));
    view.sunDirection.set((x * Math.cos(tour) - y * Math.sin(tour)) * plat, (x * Math.sin(tour) + y * Math.cos(tour)) * plat, Math.sin(e)).normalize();
    this.soleil = info.sunIrradiance * LUMIERE * (p.sun ?? 1);
    ciel.sun.copy(view.sunDirection);
    ciel.update(view.camera, temps);
    view.renderer.toneMappingExposure = p.exposure;
    view
      .loadSky(info.file)
      .then((t) => {
        if (this.heure === hour) view.setSkyLight(t, tour, LUMIERE * 1.75);
      })
      .catch(() => view.setEnvironment(ciel.horizon, ciel.sunColor, ciel.sunIntensity()));
  }

  reglerQualite(q: Quality, resolution = 1): void {
    this.qualite = this.niveauFumee = q;
    this.view.baseResolution = resolution;
    this.view.setQuality(q);
    this.ciel.setQuality(q);
    this.fumee.setQuality(q);
  }
  appliquer(p: DeviceProfile): void {
    this.profil = p;
    this.plafond = p.looseCap;
    this.fumee.budget = p.particles;
    this.reglerQualite(p.quality, p.resolution);
  }

  explosion(at: ArrayLike<number>, rayon: number): void {
    this.fumee.explosion(at, rayon);
  }
  image(dt: number, sim: number): void {
    const { view, ciel, fumee } = this;
    this.couleur.copy(ciel.sunColor).multiplyScalar(0.45 * ciel.sunIntensity());
    fumee.sunColour.value.copy(this.couleur);
    fumee.skyAmbient.value.copy(ciel.horizon).multiplyScalar(0.75);
    fumee.update(sim, view.camera, view.sunDirection, VENT);
    ciel.update(view.camera, performance.now() / 1000);
    this.adapter(dt);
  }
  eclairer(foyer: THREE.Vector3): void {
    this.view.update(foyer, this.ciel.sunColor, this.soleil, this.ciel.horizon);
  }
  chronometrer(device: GPUDevice, debut: number): void {
    if (this.mesure) return;
    this.mesure = true;
    void device.queue.onSubmittedWorkDone().then(() => {
      this.travailMs += (performance.now() - debut - this.travailMs) * 0.2;
      this.mesure = false;
    });
  }
  /** Si les images ralentissent : fumée plus légère, puis moins de cubes libres ; et l'inverse. */
  private adapter(dt: number): void {
    this.imageMs += (dt * 1000 - this.imageMs) * 0.12;
    this.intervalles[this.ou++ % this.intervalles.length] = dt * 1000;
    const ecran = Math.max(1000 / 240, Math.min(...this.intervalles));
    const lent = Math.max(15, ecran * 1.4);
    const vite = ecran < 12 ? this.imageMs < 9.5 : this.travailMs < 10 && this.imageMs < ecran * 1.1;
    const veut: Quality = this.imageMs > lent + 0.5 ? 'low' : this.imageMs > Math.max(12.5, ecran * 1.2) ? (this.qualite === 'high' ? 'medium' : 'low') : vite ? this.qualite : this.niveauFumee;
    if (veut !== this.niveauFumee) this.fumee.setQuality((this.niveauFumee = veut));
    this.lent = this.imageMs > lent ? this.lent + dt : 0;
    this.vite = vite ? this.vite + dt : 0;
    if (this.lent > 1 && this.charge < CHARGES.length - 1) {
      this.charge++;
      this.lent = 0;
    } else if (this.vite > 4 && this.charge > 0) {
      this.charge--;
      this.vite = 0;
    }
    this.plafond = Math.max(CAP_MIN, Math.round((this.profil?.looseCap ?? 8000) * CHARGES[this.charge]));
  }
}
