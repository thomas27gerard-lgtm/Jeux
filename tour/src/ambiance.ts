// La lumière du labo, la fumée, la poussière et la qualité du dessin (repris de main.ts de three-voxel-destruction, MIT).
import * as THREE from 'three/webgpu';
import { CAP_MIN, type DeviceProfile, type Quality } from './moteur/calibrate.ts';
import { Particles } from './moteur/particles.ts';
import type { CityRenderer } from './moteur/render.ts';

/** Deux éclairages : tous les néons, ou les projecteurs seuls. */
const ECLAIRAGES = [
  { nom: 'Plein éclairage', soleil: 2.6, couleur: new THREE.Color(1, 0.98, 0.94), ambiance: 0.95, brume: new THREE.Color(0.4, 0.43, 0.48), expo: 1 },
  { nom: 'Projecteurs seuls', soleil: 1.9, couleur: new THREE.Color(1, 0.86, 0.66), ambiance: 0.2, brume: new THREE.Color(0.05, 0.06, 0.09), expo: 1.05 },
  { nom: 'Panne de courant', soleil: 0.03, couleur: new THREE.Color(0.55, 0.7, 1), ambiance: 0.022, brume: new THREE.Color(0.004, 0.005, 0.009), expo: 1.1 },
  { nom: 'Soleil rasant', soleil: 4.2, couleur: new THREE.Color(1, 0.7, 0.4), ambiance: 0.5, brume: new THREE.Color(0.92, 0.66, 0.46), expo: 0.94 },
  { nom: 'Plein soleil', soleil: 3.1, couleur: new THREE.Color(1, 0.95, 0.84), ambiance: 0.55, brume: new THREE.Color(0.62, 0.74, 0.88), expo: 0.88 },
];
const PANNE = 2;
/** Dehors : le premier de ses deux éclairages. */
const DEHORS = 3;
const CHARGES = [1, 0.7, 0.45];
/** L'image, au choix du joueur : l'herbe, les ombres, la netteté, la fumée et les cubes libres. */
export const QUALITES = [
  { nom: 'Beau', dit: 'herbe épaisse, ombres fines, image la plus nette', q: 'high', resolution: 1, cubes: 1, fumee: 1 },
  { nom: 'Équilibré', dit: 'moins d’herbe, ombres plus simples', q: 'medium', resolution: 1, cubes: 1, fumee: 1 },
  { nom: 'Rapide', dit: 'peu d’herbe, image un peu moins nette, pour un PC modeste', q: 'low', resolution: 0.75, cubes: 0.7, fumee: 0.6 },
] as const satisfies readonly { nom: string; dit: string; q: Quality; resolution: number; cubes: number; fumee: number }[];
const MA_QUALITE = 'demolition-qualite';
const VENT = new THREE.Vector3(0.3, 0.15, 0);

export class Ambiance {
  readonly fumee: Particles;
  eclairage = 0;
  qualite: Quality = 'high';
  profil: DeviceProfile | null = null;
  /** Cubes libres au plus, pour cette carte graphique, allégé quand ça rame. */
  plafond = 8000;
  imageMs = 16;
  private readonly couleur = new THREE.Color();
  private niveauFumee: Quality = 'high';
  private charge = 0;
  /** Le rang choisi dans QUALITES ; sans choix, celui mesuré pour ce PC. */
  private choix: number | null = null;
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
  }
  get dehors(): boolean {
    return this.eclairage >= DEHORS;
  }
  get lumiere(): { couleur: THREE.Color; brume: THREE.Color } {
    return ECLAIRAGES[this.eclairage];
  }
  demarrer(): void {
    this.regler(0);
  }
  /** Change d'éclairage, et dit son nom. */
  suivant(): string {
    if (this.eclairage === PANNE) return 'Panne de courant : rien ne s’allume !';
    this.regler(this.eclairage >= DEHORS ? (this.eclairage === DEHORS ? DEHORS + 1 : DEHORS) : (this.eclairage + 1) % PANNE);
    return ECLAIRAGES[this.eclairage].nom;
  }
  /** Le courant saute, ou revient. */
  panne(oui: boolean, dehors = false): void {
    const veut = dehors ? DEHORS : oui ? PANNE : 0;
    const est = this.eclairage >= DEHORS ? DEHORS : this.eclairage === PANNE ? PANNE : 0;
    if (veut !== est) this.regler(veut);
  }
  private regler(n: number): void {
    this.eclairage = n;
    const e = ECLAIRAGES[n];
    const { view } = this;
    // (Rasant : bas au-dessus des collines, sur le côté quand on roule vers le château : chaque tour a un flanc doré et une longue ombre)
    if (n === DEHORS) view.sunDirection.set(0.55, 0.8, 0.26).normalize();
    else if (n > DEHORS) view.sunDirection.set(0.62, -0.5, 0.62).normalize();
    else view.sunDirection.set(0.52, -0.3, 0.8).normalize();
    view.renderer.toneMappingExposure = e.expo;
    view.hemi.intensity = [0.35, 0.05, 0.006, 0.6, 0.45][n];
    if (n >= DEHORS) view.setEnvironment(e.brume, e.couleur, e.soleil);
    else view.setHall(e.ambiance, e.couleur);
    (view.scene.fog as THREE.FogExp2).density = n >= DEHORS ? 0.0011 : 0.0005;
  }

  reglerQualite(q: Quality, resolution = 1): void {
    this.qualite = this.niveauFumee = q;
    this.view.baseResolution = resolution;
    this.view.setQuality(q);
    this.fumee.setQuality(q);
  }
  appliquer(p: DeviceProfile): void {
    this.profil = p;
    this.plafond = p.looseCap;
    this.fumee.budget = p.particles;
    this.reglerQualite(p.quality, p.resolution);
    try {
      const n = QUALITES.findIndex((q) => q.q === localStorage.getItem(MA_QUALITE));
      if (n >= 0) this.choisir(n);
    } catch {
      // pas de stockage
    }
  }
  /** Le réglage en cours, dans QUALITES. */
  get rang(): number {
    return this.choix ?? QUALITES.findIndex((q) => q.q === this.qualite);
  }
  /** Le joueur règle l'image ; ce PC s'en souvient. */
  choisir(n: number): void {
    const { q, resolution, fumee } = QUALITES[n];
    this.choix = n;
    this.fumee.budget = (this.profil?.particles ?? 1) * fumee;
    this.reglerQualite(q, resolution);
    try {
      localStorage.setItem(MA_QUALITE, q);
    } catch {
      // pas de stockage
    }
  }

  explosion(at: ArrayLike<number>, rayon: number): void {
    this.fumee.explosion(at, rayon);
  }
  image(dt: number, sim: number): void {
    const { view, fumee } = this;
    const e = ECLAIRAGES[this.eclairage];
    this.couleur.copy(e.couleur).multiplyScalar(0.45 * e.soleil);
    fumee.sunColour.value.copy(this.couleur);
    fumee.skyAmbient.value.copy(e.brume).multiplyScalar(1.1);
    fumee.update(sim, view.camera, view.sunDirection, VENT);
    this.adapter(dt);
  }
  eclairer(foyer: THREE.Vector3): void {
    const e = ECLAIRAGES[this.eclairage];
    this.view.update(foyer, e.couleur, e.soleil, e.brume);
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
    this.plafond = Math.max(CAP_MIN, Math.round((this.profil?.looseCap ?? 8000) * CHARGES[this.charge] * (this.choix === null ? 1 : QUALITES[this.choix].cubes)));
  }
}
