// Le dôme du « Jeu du château » : une bulle d'énergie autour du château, nourrie par les tours en bois. De chacune part un
// laser ; tant qu'il en reste une debout, rien ne passe. La dernière tombe : les lasers se coupent et le dôme éclate.
import * as THREE from 'three/webgpu';
import { abs, cameraPosition, float, fract, max, normalWorld, positionLocal, positionWorld, sin, smoothstep, uniform, vec3 } from 'three/tsl';

/** Où est le dôme, et son rayon (m ; 0 : il n'y en a pas). */
export const DOME = { x: 0, y: 0, r: 0 };
/** À quelle profondeur (m) ce point est dans le dôme ; 0 : dehors. */
export const dansLeDome = (x: number, y: number, z: number, marge = 0): number => (DOME.r ? Math.max(0, DOME.r + marge - Math.hypot(x - DOME.x, y - DOME.y, z)) : 0);

interface Laser {
  tour: number;
  objet: THREE.Group;
  force: { value: number };
  /** Coupé depuis (s) ; -1 : il brille. */
  coupe: number;
}
export class Dome {
  readonly object = new THREE.Group();
  private readonly bulle: THREE.Mesh;
  private readonly temps = uniform(0);
  private readonly choc = uniform(new THREE.Vector3(0, 0, -99));
  private readonly eclair = uniform(0);
  private readonly plein = uniform(1);
  private lasers: Laser[] = [];
  /** Il éclate depuis (s) ; -1 : non. */
  private fin = -1;

  constructor() {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const p = positionWorld;
    const trait = (v: ReturnType<typeof float>) => smoothstep(float(0.46), float(0.5), abs(fract(v).sub(0.5)));
    // Des anneaux et des méridiens fins, des ondes qui descendent du sommet, le bord plus marqué, et l'onde des chocs
    const l = positionLocal;
    const tranche = l.z.mul(9);
    const quartier = l.y.atan(l.x).mul(24 / (2 * Math.PI));
    const grille = max(trait(tranche as never), trait(quartier as never).mul(smoothstep(float(0.98), float(0.8), l.z)));
    const onde = smoothstep(float(0.86), float(1), fract(l.z.mul(2.2).add(this.temps.mul(0.45))));
    const bord = float(1).sub(abs(cameraPosition.sub(p).normalize().dot(normalWorld))).pow(2.5);
    const pied = smoothstep(float(0.1), float(0), l.z);
    const rond = smoothstep(float(9), float(0), p.sub(this.choc).length()).mul(this.eclair);
    m.colorNode = vec3(0.12, 0.5, 1.7).add(vec3(0.7, 1, 1.5).mul(rond)).add(vec3(0.1, 0.35, 0.6).mul(onde)) as unknown as THREE.Node<'color'>;
    m.opacityNode = float(0.1).add(grille.mul(0.14)).add(onde.mul(0.12)).add(bord.mul(0.42)).add(pied.mul(0.35)).add(rond.mul(0.6)).clamp(0, 0.85).mul(this.plein);
    this.bulle = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), m);
    this.bulle.renderOrder = 3;
    this.object.add(this.bulle);
    this.object.visible = false;
  }
  /** Autour de (x, y), nourri par ces tours : [numéro, x, y, hauteur du laser (m)]. Rayon 0 : pas de dôme ici. */
  placer(x: number, y: number, r: number, tours: [number, number, number, number][]): void {
    Object.assign(DOME, { x, y, r });
    this.object.visible = r > 0;
    this.fin = -1;
    this.plein.value = 1;
    this.eclair.value = 0;
    this.bulle.position.set(x, y, 0);
    this.bulle.scale.setScalar(Math.max(0.01, r));
    for (const l of this.lasers) l.objet.removeFromParent();
    this.lasers = r > 0 ? tours.map(([tour, u, v, z]) => this.laser(tour, new THREE.Vector3(u, v, z))) : [];
  }
  private laser(tour: number, de: THREE.Vector3): Laser {
    const force = uniform(1);
    // Il touche le dôme là où la droite vers le haut du château le perce
    const vers = new THREE.Vector3(DOME.x, DOME.y, 0).sub(de).setZ(0).normalize();
    const la = new THREE.Vector3(DOME.x - vers.x * DOME.r * 0.78, DOME.y - vers.y * DOME.r * 0.78, DOME.r * 0.62);
    const long = la.distanceTo(de);
    const objet = new THREE.Group();
    const tube = (r: number, coul: [number, number, number], a: number, pouls: number) => {
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      // Des paquets de lumière filent de la tour vers le dôme
      const file = smoothstep(float(0.55), float(1), fract(positionLocal.z.div(7).sub(this.temps.mul(3.2))));
      const doux = abs(cameraPosition.sub(positionWorld).normalize().dot(normalWorld));
      m.colorNode = vec3(...coul).mul(float(1).add(file.mul(pouls))) as unknown as THREE.Node<'color'>;
      m.opacityNode = doux.mul(a).mul(float(0.88).add(sin(this.temps.mul(31)).mul(0.12))).mul(force);
      return new THREE.Mesh(new THREE.CylinderGeometry(r, r, long, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, long / 2), m);
    };
    const faisceau = new THREE.Group();
    faisceau.add(tube(0.16, [1.6, 2.6, 4], 1, 0.6), tube(0.6, [0.1, 0.5, 1.8], 0.55, 1.6));
    faisceau.position.copy(de);
    faisceau.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), la.clone().sub(de).normalize());
    objet.add(faisceau);
    for (const [p, r] of [[de, 0.75], [la, 1.1]] as const) {
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
      const face = abs(cameraPosition.sub(positionWorld).normalize().dot(normalWorld)).pow(2);
      m.colorNode = vec3(0.5, 1.4, 3) as unknown as THREE.Node<'color'>;
      m.opacityNode = face.mul(float(0.75).add(sin(this.temps.mul(9)).mul(0.2))).mul(force);
      const o = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), m);
      o.position.copy(p);
      objet.add(o);
    }
    this.object.add(objet);
    return { tour, objet, force, coupe: -1 };
  }
  frapper(at: THREE.Vector3): void {
    this.choc.value.copy(at);
    this.eclair.value = 1;
  }
  /** Cette tour est tombée : son laser grésille et se coupe. */
  couper(tour: number): boolean {
    const l = this.lasers.find((x) => x.tour === tour && x.coupe < 0);
    if (l) l.coupe = 0;
    return !!l;
  }
  /** Plus une tour : il éclate. `muet` : il n'est déjà plus là. */
  eclater(muet = false): void {
    if (!DOME.r) return;
    DOME.r = 0;
    this.fin = 0;
    for (const l of this.lasers) if (l.coupe < 0) l.coupe = 0;
    if (muet) this.object.visible = false;
  }
  image(dt: number): void {
    if (!this.object.visible) return;
    this.temps.value += dt;
    this.eclair.value *= Math.exp(-dt * 2.5);
    for (const l of this.lasers) {
      if (l.coupe < 0) continue;
      l.coupe += dt;
      l.force.value = l.coupe > 0.9 ? 0 : (Math.sin(l.coupe * 70) > 0 ? 1 : 0.15) * (1 - l.coupe / 0.9);
      l.objet.visible = l.coupe < 0.9;
    }
    if (this.fin < 0) return;
    // Il clignote, gonfle un peu et se dissout
    this.fin += dt;
    const u = Math.min(1, Math.max(0, (this.fin - 0.5) / 1.1));
    this.bulle.scale.setScalar(this.bulle.scale.x * (1 + 0.16 * u * dt * 3));
    this.plein.value = this.fin < 0.5 ? (Math.sin(this.fin * 60) > 0 ? 1.8 : 0.4) : 1.6 * (1 - u) ** 2;
    if (u >= 1) this.object.visible = false;
  }
}
