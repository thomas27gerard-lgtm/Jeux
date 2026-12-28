// Les boulets de feu du château (phase 2) : une grande rampe laissée 30 s au même endroit se fait viser. Un décompte
// flotte au-dessus d'elle, puis un énorme boulet arrive lentement. Déplacée à temps, elle est sauvée. L'hôte décide.
import * as THREE from 'three/webgpu';
import { FORT } from './batiments.ts';
import type { Flammes } from './effets.ts';
import type { Rampe } from './engins.ts';
import { textTex } from './textures.ts';

/** Le temps laissé (s), la durée du vol (s), jusqu'où le château vise (m), et ce que le boulet souffle autour (m). */
export const BOULET = { attente: 30, vol: 8, portee: 215, souffle: 10 } as const;

export interface MondeBoulets {
  rampes: Rampe[];
  tenue(): number;
  hote(): boolean;
  envoyer(k: number, at: number[]): void;
  /** Le boulet part ; il est en l'air ; il touche le sol. */
  part(k: number, at: THREE.Vector3): void;
  traine(p: THREE.Vector3): void;
  tombe(at: THREE.Vector3): void;
}
interface Vol {
  at: THREE.Vector3;
  t: number;
  p: THREE.Vector3;
}

export class Boulets {
  readonly object = new THREE.Group();
  /** Depuis combien de temps chaque rampe est là, à portée (s). */
  readonly ages: number[] = [];
  private readonly ancres: THREE.Vector2[] = [];
  vols: Vol[] = [];
  private readonly boules: THREE.Mesh[] = [];
  private readonly halos: THREE.Mesh[] = [];
  private readonly cibles: THREE.Mesh[] = [];
  private readonly pancartes: THREE.Sprite[] = [];
  private readonly textes = new Map<number, THREE.Texture>();
  private repos = 0;
  private readonly monde: MondeBoulets;
  constructor(monde: MondeBoulets) {
    this.monde = monde;
    const roche = new THREE.MeshStandardMaterial({ color: 0x2a1208, emissive: 0xff4a08, emissiveIntensity: 2.4, roughness: 0.9, flatShading: true });
    const halo = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.7, 0.1), transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const rouge = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.25, 0.08), transparent: true, opacity: 0.75, depthWrite: false, fog: false, side: THREE.DoubleSide });
    monde.rampes.forEach((_, k) => {
      this.ages[k] = 0;
      this.ancres[k] = new THREE.Vector2(1e6, 0);
      this.boules.push(new THREE.Mesh(new THREE.IcosahedronGeometry(2.2, 1), roche));
      this.halos.push(new THREE.Mesh(new THREE.IcosahedronGeometry(3.4, 2), halo));
      this.cibles.push(new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48), rouge));
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false, fog: false }));
      s.renderOrder = 21;
      this.pancartes.push(s);
    });
    this.object.add(...this.boules, ...this.halos, ...this.cibles, ...this.pancartes);
    for (const o of this.object.children) o.visible = false;
  }
  vider(): void {
    this.vols = [];
    this.ages.fill(0);
    this.repos = 0;
    for (const o of this.object.children) o.visible = false;
  }
  /** Le plus petit décompte en cours (s), ou null. */
  get reste(): number | null {
    const m = Math.max(...this.ages);
    return m > 0 ? Math.max(0, BOULET.attente - m) : null;
  }
  pas(dt: number, actif: boolean): void {
    this.repos -= dt;
    this.monde.rampes.forEach((r, k) => {
      const { x, y, z } = r.position;
      const la = actif && r.blocs && z < 0.3 && this.monde.tenue() !== k && Math.hypot(x - FORT.x, y - FORT.y) < BOULET.portee;
      if (!la || Math.hypot(x - this.ancres[k].x, y - this.ancres[k].y) > 3) {
        this.ages[k] = 0;
        this.ancres[k].set(x, y);
        return;
      }
      if (this.vols[k]) return;
      this.ages[k] += dt;
      if (this.ages[k] < BOULET.attente || !this.monde.hote() || this.repos > 0) return;
      this.repos = 4;
      const at = [x, y, 1.5].map((v) => Math.round(v * 10) / 10);
      this.monde.envoyer(k, at);
      this.lancer(k, at);
    });
    this.vols.forEach((v, k) => {
      if (!v) return;
      v.t += dt;
      const u = Math.min(1, v.t / BOULET.vol) ** 1.3;
      v.p.set(FORT.x + (v.at.x - FORT.x) * u, FORT.y + (v.at.y - FORT.y) * u, 27 + (v.at.z - 27) * u + 75 * u * (1 - u));
      if (v.t < BOULET.vol) return;
      delete this.vols[k];
      this.monde.tombe(v.at);
    });
  }
  lancer(k: number, at: number[]): void {
    this.ages[k] = 0;
    const v = { at: new THREE.Vector3(...at), t: 0, p: new THREE.Vector3(FORT.x, FORT.y, 27) };
    this.vols[k] = v;
    this.monde.part(k, v.at);
  }
  private texte(n: number): THREE.Texture {
    let t = this.textes.get(n);
    if (!t) this.textes.set(n, (t = textTex(n < 0 ? ['BOULET !', 'Écartez-vous'] : [`BOULET DANS ${n}`, 'Déplacez la rampe'], { w: 512, h: 192, bg: n < 0 || n < 11 ? 'rgba(130,14,4,.9)' : 'rgba(40,16,8,.82)', fg: '#ffe9c0', border: '#ff7a20' as never }) as unknown as THREE.Texture));
    return t;
  }
  image(dt: number, t: number, flammes: Flammes): void {
    this.monde.rampes.forEach((r, k) => {
      const v = this.vols[k];
      const [boule, halo, cible, s] = [this.boules[k], this.halos[k], this.cibles[k], this.pancartes[k]];
      boule.visible = halo.visible = !!v;
      const vu = !!v || this.ages[k] > 4;
      cible.visible = s.visible = vu;
      if (!vu) return;
      const ici = v ? v.at : r.position;
      const presse = v ? 1 : Math.max(0, (this.ages[k] - 18) / 12);
      const bat = 0.5 + 0.5 * Math.sin(t * (4 + 10 * presse));
      cible.position.set(ici.x, ici.y, 0.12);
      cible.scale.setScalar((v ? 2 + 8 * (1 - v.t / BOULET.vol) : 8) + 0.5 * bat);
      const carte = this.texte(v ? -1 : Math.ceil(BOULET.attente - this.ages[k]));
      if (s.material.map !== carte) {
        s.material.map = carte;
        s.material.needsUpdate = true;
      }
      s.position.set(ici.x, ici.y, 8.5);
      s.scale.set(0.2, 0.075, 1).multiplyScalar(1 + 0.22 * presse * bat);
      if (!v) return;
      boule.position.copy(v.p);
      halo.position.copy(v.p);
      halo.scale.setScalar(1 + 0.12 * Math.sin(t * 23));
      boule.rotation.set(t * 2.1, t * 1.4, 0);
      for (let n = 0; n < 5; n++) flammes.ajouter(new THREE.Vector3(v.p.x + Math.cos(n * 1.26) * 1.4, v.p.y + Math.sin(n * 1.26) * 1.4, v.p.z), 3.4, n + k);
      if (dt > 0) this.monde.traine(v.p);
    });
  }
}
