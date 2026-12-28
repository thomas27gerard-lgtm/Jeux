// The city's physics: every voxel a body in the GPU solver (../avbd3d/gpu), fixed until it's
// let loose. Fixed bodies cost next to nothing (they never pair with each other), so the whole
// city stands in the solver and only what's knocked loose is simulated. A blast pushes the
// loose bodies near it outward on the GPU, where their state lives.

import { B_ANGVEL, B_POS, B_ROT, B_SIZE, B_VEL, BODY_FLOATS } from 'three-avbd/advanced';
import { GpuSolver3D, gpuParams3D, REF_UP } from 'three-avbd/advanced';
import { Rigid } from 'three-avbd/advanced';
import { Solver } from 'three-avbd/advanced';
import { sphere } from 'three-avbd/advanced';
import { ASPIRE, dansLeTrou, PANS, TROU } from '../trou.ts';
import { entraine, PLATEAU, versMonde } from '../plateau.ts';
import { type City, Mat, State, VOXEL, voxelAt } from './world.ts';

/** Bodies kept spare for things thrown into the world. */
export const SPARE = 256;
/**
 * Bodies for sections falling whole (proxy): each carries its voxels as one box. At most 60 at once: the solver's
 * broadphase tests up to 64 large bodies against everything, and past that the largest left size its grid cells
 * (metres, not a voxel's), which made a demolition's collision detection some 20 times slower while they fell.
 */
// (Démolition à 6: 54, as the ground is eight bodies round the pit, and its lid)
export const PROXIES = 54;
/** Bodies before the voxels: the ground in pieces round the pit (four slabs, four corners), and the lid over it. */
const GROUND = 9;
/** Bodies the solver holds for `city`: the ground, a body per voxel, the spares, the sections'. */
export const bodyCapacity = (city: City): number => GROUND + city.count + SPARE + PROXIES;
/** A section carried as one body: its voxels, their offsets from its centre, and how they bond when it breaks. */
export interface Section {
  slot: number;
  voxels: number[];
  offsets: Float32Array;
  bond: (v: number, u: number) => number;
  born: number;
  /** Its velocity at the last readback (m/s), for telling an impact. */
  velocity: [number, number, number];
  size: [number, number, number];
  /** Where it was at the last readback (centre xyz, quaternion xyzw). */
  pose: number[];
}
/** Where bodies out of play wait: far below, a few metres apart so no broadphase cell crowds. */
const PARKED_Z = -5000;
/**
 * How hard bonds hold (force or torque, N / N m, before they break): inside a fragment (a
 * piece falls whole, and cracks only on a hard landing), across the chunk seams inside a
 * fragment (where it cracks first), between fragments of a falling section (it comes apart
 * along them when it lands), and among rubble clumps.
 */
export const Bond = { Fragment: 6000 * VOXEL ** 2, Crack: 3600 * VOXEL ** 2, Seam: 1600 * VOXEL ** 2, Rubble: 1400 * VOXEL ** 2 } as const;
/** A voxel's size, as the solver takes it. */
const CUBE = [VOXEL, VOXEL, VOXEL];

/**
 * (Démolition à 6) The solver's shaders, lighter for a city that mostly stands: a fixed body no longer looks for its
 * neighbours (the loose ones find it instead: the same pairs), nor rewrites the state it already has. A piece of
 * code that isn't there any more (another version of three-avbd) is left as it is.
 */
const ALLEGE: [string, string][] = [
  [
    '  let small = !isLarge(i);\n  let P = probeOf(i);\n  if (small) {',
    `  let small = !isLarge(i);
  if (bodies[i].size.w <= 0.0) {
    var falling = false;
    for (var k = 0u; k < params.largeCount; k++) { falling = falling || bodies[statics[k]].size.w > 0.0; }
    if (!falling) { return; }
  }
  let P = probeOf(i);
  if (small && P.dynamic) {`,
  ],
  ['if (j >= i) { continue; }', 'if (j == i || (j > i && bodies[j].size.w > 0.0)) { continue; }'],
  [
    '  // Inertial target (Eq. 2)',
    `  if (!dynamic && all(vel.xyz == vec3f(0.0)) && all(angVel == vec3f(0.0)) && all(bodies[i].initialPos.xyz == pos.xyz) && all(bodies[i].initialRot == rot)) { return; }
  // Inertial target (Eq. 2)`,
  ],
  ['  } else {\n    bodies[i].vel.w = prevUp;', '  } else if (bodies[i].vel.w != prevUp) {\n    bodies[i].vel.w = prevUp;'],
];
function allege<T>(device: GPUDevice, make: () => T): T {
  const compile = device.createShaderModule;
  // (The solver shares the device with the renderer: only while it is being built)
  device.createShaderModule = (d) => {
    let { code } = d;
    // Both halves of the pair search, or neither
    const pairs = ALLEGE.slice(0, 2).every(([a]) => code.includes(a));
    ALLEGE.forEach(([a, b], k) => void ((k > 1 || pairs) && (code = code.replace(a, () => b))));
    return compile.call(device, { ...d, code });
  };
  try {
    return make();
  } finally {
    device.createShaderModule = compile;
  }
}

/**
 * How a piece starts to move as it comes away: turning at `spin` (rad/s, world axis × rate)
 * about a pivot, so each point's velocity is `at(point)` (a tower cut through on one side
 * tips over its uncut side).
 */
export interface Motion {
  spin: number[];
  at: (p: ArrayLike<number>) => number[];
}

/** Turning at `spin` about `pivot`: v = spin × (p − pivot). */
export function turning(pivot: number[], spin: number[]): Motion {
  return {
    spin,
    at: (p) => {
      const r = [p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2]];
      return [spin[1] * r[2] - spin[2] * r[1], spin[2] * r[0] - spin[0] * r[2], spin[0] * r[1] - spin[1] * r[0]];
    },
  };
}

/** Least share of its box a section must fill to fall as one (a wall with its windows is about half). */
const FILL = 0.4;

/** v rotated by the unit quaternion q (xyzw). */
function rotate(q: number[], v: number[]): number[] {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

const density = (m: number) => (m === Mat.Glass || m === Mat.LitGlass ? 0.6 : m === Mat.Steel ? 2.5 : m === Mat.Brick ? 1.6 : m === Mat.Leaf ? 0.3 : m === Mat.Wood ? 0.7 : 1.8);

const blastWGSL = /* wgsl */ `
struct Blast { centre: vec4f, push: vec4f }  // centre xyz, radius; push: outward, lift, spin, body count
@group(0) @binding(0) var<uniform> blast: Blast;
@group(0) @binding(1) var<storage, read_write> bodies: array<vec4f>;

fn hash(n: u32) -> f32 {
  var x = n * 747796405u + 2891336453u;
  x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u;
  return f32((x >> 22u) ^ x) / 4294967295.0;
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= u32(blast.push.w)) { return; }
  let base = i * ${BODY_FLOATS / 4}u;
  if (bodies[base + ${B_SIZE / 4}u].w <= 0.0) { return; }
  let d = bodies[base + ${B_POS / 4}u].xyz - blast.centre.xyz;
  let dist = length(d);
  if (dist > blast.centre.w) { return; }
  // Falls off with distance; lighter pieces fly further
  let f = (1.0 - dist / blast.centre.w) / sqrt(max(bodies[base + ${B_SIZE / 4}u].w, 0.2));
  // Outwards, a little up (none in orbit, where there's no lift either: nothing to throw it up against)
  let up = select(0.0, 0.25, blast.push.y > 0.0);
  let dir = normalize(d + vec3f(0.0, 0.0, up * blast.centre.w) + vec3f(1e-4));
  // Raised to the blast's throw along it, not added to: blasts that overlap (charges going off
  // together) don't stack, and debris already flying faster keeps its speed
  var v = bodies[base + ${B_VEL / 4}u];
  let kick = (dir * blast.push.x + vec3f(0.0, 0.0, blast.push.y)) * f;
  let speed = length(kick);
  let along = kick / max(speed, 1e-6);
  v = vec4f(v.xyz + along * max(0.0, speed - dot(v.xyz, along)), v.w);
  bodies[base + ${B_VEL / 4}u] = v;
  let spin = vec3f(hash(i * 3u), hash(i * 3u + 1u), hash(i * 3u + 2u)) - 0.5;
  var w = bodies[base + ${B_ANGVEL / 4}u];
  bodies[base + ${B_ANGVEL / 4}u] = vec4f(w.xyz + spin * blast.push.z * f, w.w);
}
`;

const gatherWGSL = /* wgsl */ `
@group(0) @binding(0) var<storage, read> which: array<u32>;
@group(0) @binding(1) var<storage, read> bodies: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;
@group(0) @binding(3) var<uniform> count: vec4u;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let k = gid.x;
  if (k >= count.x) { return; }
  let base = which[k] * ${BODY_FLOATS / 4}u;
  out[3u * k] = bodies[base + ${B_POS / 4}u];
  out[3u * k + 1u] = bodies[base + ${B_VEL / 4}u];
  out[3u * k + 2u] = bodies[base + ${B_ROT / 4}u];
}
`;

/** (Démolition à 6) The standing voxels of a turning building: carried round by the turntable, each step. */
const manegeWGSL = /* wgsl */ `
struct Tour { angle: f32, vitesse: f32, nombre: f32, vide: f32 }
@group(0) @binding(0) var<uniform> tour: Tour;
@group(0) @binding(1) var<storage, read_write> bodies: array<vec4f>;
@group(0) @binding(2) var<storage, read> places: array<vec4f>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= u32(tour.nombre) || places[i].w < 0.5) { return; }
  let base = i * ${BODY_FLOATS / 4}u;
  let c = cos(tour.angle);
  let s = sin(tour.angle);
  let p = places[i].xyz;
  let q = vec2f(p.x * c - p.y * s, p.x * s + p.y * c);
  bodies[base + ${B_POS / 4}u] = vec4f(q, p.z, bodies[base + ${B_POS / 4}u].w);
  bodies[base + ${B_ROT / 4}u] = vec4f(0.0, 0.0, sin(tour.angle / 2.0), cos(tour.angle / 2.0));
  bodies[base + ${B_VEL / 4}u] = vec4f(-q.y * tour.vitesse, q.x * tour.vitesse, 0.0, bodies[base + ${B_VEL / 4}u].w);
  bodies[base + ${B_ANGVEL / 4}u] = vec4f(0.0, 0.0, tour.vitesse, bodies[base + ${B_ANGVEL / 4}u].w);
}
`;

/** (Démolition à 6) The pit draws the loose cubes near it: they swirl round, slide to the edge and spiral down. */
const aspireWGSL = /* wgsl */ `
struct Trou { centre: vec4f, reste: vec4f }  // x, y, rim, reach; body count, time
@group(0) @binding(0) var<uniform> trou: Trou;
@group(0) @binding(1) var<storage, read_write> bodies: array<vec4f>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= u32(trou.reste.x)) { return; }
  let base = i * ${BODY_FLOATS / 4}u;
  let size = bodies[base + ${B_SIZE / 4}u];
  if (size.w <= 0.0 || size.x > 0.6) { return; }
  let p = bodies[base + ${B_POS / 4}u].xyz;
  let d = p.xy - trou.centre.xy;
  let r = length(d);
  if (r > trou.centre.w || p.z > 5.0 || p.z < -20.0) {
    // Elsewhere they're heavy: near the ground they drag to a stop instead of gliding (not on the turntable, which carries them)
    var g = bodies[base + ${B_VEL / 4}u];
    if (p.z > 1.8 || p.z < 0.0 || abs(g.z) > 2.5 || length(p.xy) < trou.reste.z) { return; }
    let pose = select(0.45, 1.0, p.z < 0.4);
    let s = length(g.xy);
    let k = max(0.0, s * (1.0 - 0.075 * pose) - 0.17 * pose) / max(s, 0.001);
    bodies[base + ${B_VEL / 4}u] = vec4f(g.xy * k, g.z, g.w);
    let t = bodies[base + ${B_ANGVEL / 4}u];
    bodies[base + ${B_ANGVEL / 4}u] = vec4f(t.xyz * (1.0 - 0.14 * pose), t.w);
    return;
  }
  let dehors = d / max(r, 0.01);
  let autour = vec2f(-dehors.y, dehors.x);
  var v = bodies[base + ${B_VEL / 4}u];
  let hasard = fract(f32(i) * 0.6180340);
  if (p.z < 0.1 && r < trou.centre.z + 0.4) {
    // Inside: round and round, held up a little so the whirl is seen
    // The deeper, the tighter and the faster: a funnel of cubes
    let creux = clamp(-p.z / 5.4, 0.0, 1.0);
    let rayon = mix(trou.centre.z * 0.82, 1.3, creux) * (0.8 + 0.3 * hasard);
    let veut = autour * (7.0 + 7.0 * creux) - dehors * (r - rayon) * 3.2;
    v = vec4f(v.xy + (veut - v.xy) * 0.2, clamp(v.z, -2.6 - 3.0 * creux - 1.4 * hasard, 1.0), v.w);
  } else {
    let k = 1.0 - clamp((r - trou.centre.z) / (trou.centre.w - trou.centre.z), 0.0, 1.0);
    let veut = -dehors * (2.0 + 5.5 * k) + autour * (1.0 + 4.5 * k);
    // A little hop, off the ground's grip
    let saut = select(0.0, 1.1 * k, p.z < 0.35 && fract(trou.reste.y * 1.7 + hasard) < 0.08);
    v = vec4f(v.xy + (veut - v.xy) * (0.05 + 0.13 * k), select(v.z, max(v.z, saut), saut > 0.0), v.w);
  }
  bodies[base + ${B_VEL / 4}u] = v;
  let w = bodies[base + ${B_ANGVEL / 4}u];
  bodies[base + ${B_ANGVEL / 4}u] = vec4f(mix(w.xyz, vec3f(3.0 * hasard - 1.5, 2.0 - 4.0 * hasard, 5.0), 0.05), w.w);
}
`;

export class CityPhysics {
  readonly solver: GpuSolver3D;
  /** Voxel → GPU body, and back (-1: the ground or a spare). */
  readonly body: Int32Array;
  readonly voxelOf: Int32Array;
  /** Spare bodies' GPU indices (thrown balls, oldest reused first). */
  readonly spares: number[] = [];
  /** Sections falling whole, and the bodies free for more. */
  readonly sections = new Map<number, Section>();
  private readonly freeSlots: number[] = [];
  /** Told when voxels are carried by a section's body, or let go (parent -1): the renderer draws them there. */
  onCarry: (bodies: number[], parent: number, offsets?: Float32Array) => void = () => {};
  private nextSpare = 0;
  private readonly scratch = new Solver();
  private readonly blastPipe: GPUComputePipeline;
  private readonly blastGroup: GPUBindGroup;
  private readonly blastParams: GPUBuffer;
  private readonly manege: Passe;
  private readonly aspire: Passe;
  private readonly places: GPUBuffer;
  /** (Démolition à 6) What stands has changed: the turntable's list of voxels is out of date. */
  private change = true;
  private temps = 0;
  loose = 0;
  private balls = 0;
  /** Loose voxels, in the order they came loose (some since gone or at rest), for readLoose. */
  private looseList: number[] = [];
  /** Each loose voxel's joints (slots), and each joint's voxels: released when either comes to rest or goes. */
  private readonly joints = new Map<number, Set<number>>();
  private readonly jointVoxels = new Map<number, [number, number]>();
  /** Rubble at rest: where it lies (xyz, quaternion xyzw) per voxel, and the list of it. */
  readonly rest: Float32Array;
  rubble = new Set<number>();
  /** (Démolition à 6) Rubble laid down or moved since the host last told the other players. */
  readonly moved = new Set<number>();
  private gather: { pipe: GPUComputePipeline; which: GPUBuffer; out: GPUBuffer; staging: GPUBuffer; count: GPUBuffer; capacity: number; group: GPUBindGroup } | null = null;
  private readonly bodyBuffer: GPUBuffer;

  private readonly device: GPUDevice;
  private readonly city: City;

  constructor(device: GPUDevice, city: City, bodyBuffer: GPUBuffer) {
    this.device = device;
    this.city = city;
    this.bodyBuffer = bodyBuffer;
    this.rest = new Float32Array(city.count * 7);
    const ref = new Solver();
    // The ground (body 0): in orbit there's none, so it waits far off, out of everything's way
    // (Démolition à 6: a pinwheel of four slabs and four corners set at 45°, leaving an eight-sided pit, closed by a lid until it opens)
    const slab = (x0: number, y0: number, x1: number, y1: number, depth: number) => new Rigid(ref, [x1 - x0, y1 - y0, depth], 0, 0.8, [(x0 + x1) / 2, (y0 + y1) / 2, -depth / 2]);
    const half = PANS.demi;
    const [hx0, hx1, hy0, hy1] = [TROU.x - half, TROU.x + half, TROU.y - half, TROU.y + half];
    for (const [x0, y0, x1, y1] of PANS.dalles(2000)) slab(x0, y0, x1, y1, 20);
    for (const { x, y, cap, long, large } of PANS.coins()) new Rigid(ref, [long, large, 20], 0, 0.8, [x, y, -10]).positionAng.set([0, 0, Math.sin(cap / 2), Math.cos(cap / 2)]);
    slab(hx0, hy0, hx1, hy1, 1);
    for (let v = 0; v < city.count; v++) new Rigid(ref, CUBE, 0, 0.7, city.position.subarray(3 * v, 3 * v + 3));
    // Spares wait parked, fixed
    for (let k = 0; k < SPARE + PROXIES; k++) new Rigid(ref, CUBE, 0, 0.7, parked(city.count + k));
    this.solver = allege(device, () => new GpuSolver3D(device, ref, {
      bodyBuffer,
      bodyCapacity: ref.bodies.length,
      capacity: { pairs: 8 * 65536, manifolds: 8 * 65536, contacts: 24 * 65536, colors: 32, joints: 2 * 65536 },
    }));
    Object.assign(this.solver.params, gpuParams3D(), { dt: 1 / 60, iterations: 6, gravity: city.weightless ? 0 : -9.81, up: REF_UP });
    this.body = new Int32Array(city.count);
    this.voxelOf = new Int32Array(ref.bodies.length).fill(-1);
    for (let v = 0; v < city.count; v++) {
      this.body[v] = this.solver.gpuIndex(v + GROUND);
      this.voxelOf[this.body[v]] = v;
    }
    for (let k = 0; k < SPARE; k++) this.spares.push(this.solver.gpuIndex(city.count + GROUND + k));
    for (let k = 0; k < PROXIES; k++) this.freeSlots.push(this.solver.gpuIndex(city.count + GROUND + SPARE + k));

    this.blastParams = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const module = device.createShaderModule({ code: blastWGSL });
    this.blastPipe = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'main' } });
    this.blastGroup = device.createBindGroup({
      layout: this.blastPipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.blastParams } },
        { binding: 1, resource: { buffer: bodyBuffer } },
      ],
    });
    this.places = device.createBuffer({ size: ref.bodies.length * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.manege = passe(device, manegeWGSL, 16, [bodyBuffer, this.places]);
    this.aspire = passe(device, aspireWGSL, 32, [bodyBuffer]);
  }

  /** (Démolition à 6) The turntable and the pit's pull, on the GPU, before the solver's step. */
  private entrainer(): void {
    const n = this.solver.bodyCount;
    this.temps += 1 / 60;
    if (PLATEAU.actif) {
      if (this.change) {
        const { city } = this;
        const l = new Float32Array(n * 4);
        for (let v = 0; v < city.count; v++) {
          if (city.state[v] !== State.Fixed) continue;
          const [x, y] = [city.position[3 * v], city.position[3 * v + 1]];
          if (x * x + y * y < PLATEAU.rayon ** 2) l.set([x, y, city.position[3 * v + 2], 1], 4 * this.body[v]);
        }
        this.device.queue.writeBuffer(this.places, 0, l);
        this.change = false;
      }
      this.device.queue.writeBuffer(this.manege.reglage, 0, new Float32Array([PLATEAU.angle - PLATEAU.vitesse / 60, PLATEAU.vitesse, n, 0]));
    }
    this.device.queue.writeBuffer(this.aspire.reglage, 0, new Float32Array([TROU.x, TROU.y, TROU.demi, TROU.ouvert ? ASPIRE : 0, n, this.temps, PLATEAU.actif ? PLATEAU.rayon : 0, 0]));
    const encoder = this.device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    for (const p of [...(PLATEAU.actif ? [this.manege] : []), ...(this.loose ? [this.aspire] : [])]) {
      pass.setPipeline(p.pipe);
      pass.setBindGroup(0, p.groupe);
      pass.dispatchWorkgroups(Math.ceil(n / 64));
    }
    pass.end();
    this.device.queue.submit([encoder.finish()]);
  }

  get bodyCount(): number {
    return this.solver.bodyCount;
  }

  step(): void {
    this.entrainer();
    // Nothing loose, nothing falling: a step would only go over a standing city
    if (this.loose || this.sections.size || this.balls) this.solver.step();
  }

  /**
   * Let fixed voxels loose. With `bond`, face neighbours among them are held together by
   * joints of the strength it gives each pair (0: none), so a section falls whole and breaks
   * along its weak seams when it lands.
   */
  loosen(voxels: number[], bond?: (v: number, u: number) => number, motion?: Motion): void {
    if (!voxels.length) return;
    const { city } = this;
    const order = voxels.filter((v) => city.state[v] === State.Fixed).sort((a, b) => this.body[a] - this.body[b]);
    if (!order.length) return;
    this.change = true;
    const bodies = order.map((v) => {
      city.state[v] = State.Loose;
      const at = versMonde(city.position.subarray(3 * v, 3 * v + 3));
      const body = new Rigid(this.scratch, CUBE, density(city.material[v]), 0.7, at);
      if (motion) {
        body.velocityLin.set(motion.at(at));
        body.velocityAng.set(motion.spin);
      } else if (surPlateau(at)) {
        body.positionAng.set(quart());
        body.velocityLin.set(entraine(at));
        body.velocityAng.set([0, 0, PLATEAU.vitesse]);
      }
      return body;
    });
    this.solver.rewriteBodies(
      order.map((v) => this.body[v]),
      bodies,
    );
    this.scratch.clear();
    this.loose += order.length;
    this.looseList.push(...order);
    if (bond) this.join(order, bond);
  }

  /** Joints between face neighbours among `voxels` (all just let loose, so still unturned). */
  private join(voxels: number[], bond: (v: number, u: number) => number): void {
    const { city } = this;
    const inSet = new Set(voxels);
    const lists = new Map<number, { a: number; b: number; rA: number[]; rB: number[] }[]>();
    for (const v of voxels) {
      const b = city.buildings[city.building[v]];
      const c = city.cell[v];
      const [x, y] = [c % b.w, Math.floor(c / b.w) % b.d];
      const z = Math.floor(c / (b.w * b.d));
      const neighbours: [number, number[]][] = [];
      const h = VOXEL / 2;
      if (x + 1 < b.w) neighbours.push([c + 1, [h, 0, 0]]);
      if (y + 1 < b.d) neighbours.push([c + b.w, [0, h, 0]]);
      if (z + 1 < b.h) neighbours.push([c + b.w * b.d, [0, 0, h]]);
      for (const [n, r] of neighbours) {
        const u = b.cells[n];
        if (u < 0 || !inSet.has(u)) continue;
        const strength = bond(v, u);
        if (strength <= 0) continue;
        let list = lists.get(strength);
        if (!list) lists.set(strength, (list = []));
        list.push({ a: this.body[v], b: this.body[u], rA: r, rB: r.map((s) => -s) });
      }
    }
    for (const [strength, list] of lists) {
      const slots = this.solver.appendJoints(list, strength, true);
      list.forEach((j, n) => {
        const pair: [number, number] = [this.voxelOf[j.a], this.voxelOf[j.b]];
        this.jointVoxels.set(slots[n], pair);
        for (const v of pair) {
          let mine = this.joints.get(v);
          if (!mine) this.joints.set(v, (mine = new Set()));
          mine.add(slots[n]);
        }
      });
    }
  }

  /** Release the joints of these voxels (their partners' too), so the solver can reuse the slots. */
  private unjoin(voxels: number[]): void {
    const slots: number[] = [];
    for (const v of voxels) {
      const mine = this.joints.get(v);
      if (!mine) continue;
      for (const slot of mine) {
        slots.push(slot);
        const pair = this.jointVoxels.get(slot);
        this.jointVoxels.delete(slot);
        for (const u of pair ?? []) if (u !== v) this.joints.get(u)?.delete(slot);
      }
      this.joints.delete(v);
    }
    if (slots.length) this.solver.releaseJoints(slots);
  }

  /**
   * Loose voxels come to rest: fixed where they lie (`poses`: xyz and quaternion per voxel),
   * their joints switched off, so a settled heap costs next to nothing. Blasts wake them.
   */
  freeze(voxels: number[], poses: Float32Array): void {
    const { city } = this;
    const keep = voxels.map((v, k) => [v, k]).filter(([v]) => city.state[v] === State.Loose);
    if (!keep.length) return;
    this.unjoin(keep.map(([v]) => v));
    const at = new Float32Array(keep.length * 7);
    keep.forEach(([, k], i) => at.set(poses.subarray(7 * k, 7 * k + 7), 7 * i));
    this.settleAt(
      keep.map(([v]) => v),
      at,
    );
    this.loose -= keep.length;
    this.looseList = this.looseList.filter((v) => city.state[v] === State.Loose);
  }

  /** Rubble within `radius` of `at` wakes: loose again where it lay (a blast is coming). */
  wake(at: ArrayLike<number>, radius: number): void {
    this.wakeVoxels(
      [...this.rubble].filter((v) => {
        const o = 7 * v;
        return (this.rest[o] - at[0]) ** 2 + (this.rest[o + 1] - at[1]) ** 2 + (this.rest[o + 2] - at[2]) ** 2 < radius * radius;
      }),
    );
  }

  /**
   * Rubble with nothing left to rest on wakes and falls. Rubble is frozen where it came to
   * rest, and nothing else moves it: when what it lay on fell or was blown away (a floor
   * collapsing under a heap), it hung in the air. Rubble is held by the ground, by a fixed
   * voxel under it or beside it (leaning), or by held rubble under it; taken bottom up, so a
   * heap is held from its base. Loose voxels at `supports` (xyz triples: debris still loose,
   * but lying still) hold rubble too, or rubble on them would wake and refreeze over and over.
   * Returns how many woke.
   */
  settle(supports: ArrayLike<number> = []): number {
    const { city } = this;
    if (!this.rubble.size) return 0;
    const h = VOXEL;
    const cellKey = (x: number, y: number, z: number) => (Math.floor(x / h) + 4096) * 67108864 + (Math.floor(y / h) + 4096) * 8192 + (Math.floor(z / h) + 64);
    const byCell = new Map<number, number[]>();
    const list = [...this.rubble];
    for (const v of list) {
      const o = 7 * v;
      const k = cellKey(this.rest[o], this.rest[o + 1], this.rest[o + 2]);
      const at = byCell.get(k);
      if (at) at.push(v);
      else byCell.set(k, [v]);
    }
    list.sort((a, b) => this.rest[7 * a + 2] - this.rest[7 * b + 2]);
    const held = new Set<number>();
    const looseAt = new Set<number>();
    for (let k = 0; k + 2 < supports.length; k += 3) looseAt.add(cellKey(supports[k], supports[k + 1], supports[k + 2]));
    const fixedNear = (x: number, y: number, z: number) => voxelAt(city, x, y, z) >= 0;
    // A falling section's box (where it was last read back) holds what lies on it
    const boxes = [...this.sections.values()].map((sec) => ({ c: sec.pose.slice(0, 3), q: sec.pose.slice(3, 7), half: sec.size.map((s) => s / 2 + h) }));
    const onSection = (x: number, y: number, z: number) =>
      boxes.some(({ c, q, half }) => {
        const l = rotate([-q[0], -q[1], -q[2], q[3]], [x - c[0], y - c[1], z - c[2]]);
        return Math.abs(l[0]) <= half[0] && Math.abs(l[1]) <= half[1] && Math.abs(l[2]) <= half[2];
      });
    const unheld: number[] = [];
    for (const v of list) {
      const o = 7 * v;
      const [x, y, z] = [this.rest[o], this.rest[o + 1], this.rest[o + 2]];
      // The common cases first, a lookup each: on the ground, on loose debris, on a fixed
      // voxel straight below, on held rubble straight below
      let ok = z < h * 1.2 || looseAt.has(cellKey(x, y, z - h)) || fixedNear(x, y, z - h * 0.9) || onSection(x, y, z - h);
      if (!ok) {
        const below = byCell.get(cellKey(x, y, z - h));
        if (below) for (const u of below) if (held.has(u)) ok = true;
      }
      // Then a fixed voxel under it or leaning against it
      for (let k = 0; !ok && k < 9; k++) {
        const [dx, dy] = [((k % 3) - 1) * 0.6 * h, (Math.floor(k / 3) - 1) * 0.6 * h];
        ok = fixedNear(x + dx, y + dy, z - h * 0.9) || (k !== 4 && fixedNear(x + dx * 1.5, y + dy * 1.5, z));
      }
      // Held rubble just under it (within a voxel and a half, down to a voxel and a half below)
      for (let k = 0; !ok && k < 27; k++) {
        const [cx, cy, cz] = [(k % 3) - 1, (Math.floor(k / 3) % 3) - 1, -Math.floor(k / 9)];
        const near = byCell.get(cellKey(x + cx * h, y + cy * h, z + (cz - 1) * h + h * 0.5));
        if (!near) continue;
        for (const u of near) {
          if (u === v || !held.has(u)) continue;
          const q = 7 * u;
          const dz = z - this.rest[q + 2];
          if (dz > 0.05 * h && dz < 1.6 * h && Math.hypot(x - this.rest[q], y - this.rest[q + 1]) < 1.4 * h) {
            ok = true;
            break;
          }
        }
      }
      if (ok) held.add(v);
      else unheld.push(v);
    }
    this.wakeVoxels(unheld);
    return unheld.length;
  }

  /** These rubble voxels wake: loose again where they lay. */
  wakeVoxels(voxels: number[]): void {
    const { city } = this;
    const woken = voxels.filter((v) => city.state[v] === State.Rubble);
    if (!woken.length) return;
    woken.sort((a, b) => this.body[a] - this.body[b]);
    const bodies = woken.map((v) => {
      city.state[v] = State.Loose;
      this.rubble.delete(v);
      this.moved.delete(v);
      const r = new Rigid(this.scratch, CUBE, density(city.material[v]), 0.7, this.rest.subarray(7 * v, 7 * v + 3));
      r.positionAng.set(this.rest.subarray(7 * v + 3, 7 * v + 7));
      return r;
    });
    this.solver.rewriteBodies(
      woken.map((v) => this.body[v]),
      bodies,
    );
    this.scratch.clear();
    this.loose += woken.length;
    this.looseList.push(...woken);
  }

  /**
   * Carry `voxels` (fixed, just cut off) as one rigid box falling whole, rather than a body
   * each: a tower's falling storeys are tens of thousands of voxels, far past what can be
   * simulated a voxel at a time. Only sections filling at least `fill` of their box (a storey
   * of a hollow building is mostly air, and falls well enough as a box) with nothing fixed
   * inside their box qualify, so the box doesn't start inside what still stands. `bond`: how its voxels bond when it breaks (shatter). False if it didn't qualify
   * or no body was free: the caller lets the voxels loose instead.
   */
  proxy(voxels: number[], bond: (v: number, u: number) => number, now = performance.now() / 1000, fill = FILL, motion?: Motion): boolean {
    const { city } = this;
    if (voxels.length < 8 || !this.freeSlots.length) return false;
    const h = VOXEL / 2;
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    const inside = new Set(voxels);
    for (const v of voxels) {
      if (city.state[v] !== State.Fixed) return false;
      for (let a = 0; a < 3; a++) {
        lo[a] = Math.min(lo[a], city.position[3 * v + a] - h);
        hi[a] = Math.max(hi[a], city.position[3 * v + a] + h);
      }
    }
    const size: [number, number, number] = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
    const cells = (size[0] / VOXEL) * (size[1] / VOXEL) * (size[2] / VOXEL);
    if (voxels.length / cells < fill) return false;
    // Nothing fixed inside the box (its own voxels aside), read straight off its object's grid
    const b = city.buildings[city.building[voxels[0]]];
    const cell = (m: number) => Math.floor(m / VOXEL + 1e-4);
    const [x0, x1] = [Math.max(0, cell(lo[0] + h) - b.x0), Math.min(b.w - 1, cell(hi[0] - h) - b.x0)];
    const [y0, y1] = [Math.max(0, cell(lo[1] + h) - b.y0), Math.min(b.d - 1, cell(hi[1] - h) - b.y0)];
    const [z0, z1] = [Math.max(0, cell(lo[2] + h)), Math.min(b.h - 1, cell(hi[2] - h))];
    for (let z = z0; z <= z1; z++)
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const u = b.cells[x + b.w * (y + b.d * z)];
          if (u >= 0 && city.state[u] === State.Fixed && !inside.has(u)) return false;
        }
    const slot = this.freeSlots.pop()!;
    const milieu = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    const centre = versMonde(milieu);
    let mass = 0;
    for (const v of voxels) mass += density(city.material[v]);
    const volume = size[0] * size[1] * size[2];
    // The box a hair smaller than the voxels, so it starts clear of what it was cut from
    const box = new Rigid(this.scratch, size.map((s) => s - 0.02) as [number, number, number], (mass * VOXEL ** 3) / volume, 0.7, centre);
    const q = surPlateau(centre) ? quart() : [0, 0, 0, 1];
    box.positionAng.set(q);
    if (motion) {
      box.velocityLin.set(motion.at(centre));
      box.velocityAng.set(motion.spin);
    } else if (surPlateau(centre)) {
      box.velocityLin.set(entraine(centre));
      box.velocityAng.set([0, 0, PLATEAU.vitesse]);
    }
    this.solver.rewriteBodies([slot], [box]);
    this.scratch.clear();
    const offsets = new Float32Array(voxels.length * 3);
    voxels.forEach((v, k) => {
      for (let a = 0; a < 3; a++) offsets[3 * k + a] = city.position[3 * v + a] - milieu[a];
    });
    // Its voxels' own bodies wait parked; they're drawn on the box
    this.park(voxels, State.Carried);
    this.onCarry(
      voxels.map((v) => this.body[v]),
      slot,
      offsets,
    );
    this.sections.set(slot, { slot, voxels, offsets, bond, born: now, velocity: [0, 0, 0], size, pose: [...centre, ...q] });
    return true;
  }

  /** Whether the point (m) is inside a section's box (where it was last read back), other than `except`. */
  inSection(x: number, y: number, z: number, except = -1): boolean {
    const h = VOXEL / 2;
    for (const sec of this.sections.values()) {
      if (sec.slot === except) continue;
      const [c, q] = [sec.pose.slice(0, 3), sec.pose.slice(3, 7)];
      const l = rotate([-q[0], -q[1], -q[2], q[3]], [x - c[0], y - c[1], z - c[2]]);
      if (Math.abs(l[0]) <= sec.size[0] / 2 + h && Math.abs(l[1]) <= sec.size[1] / 2 + h && Math.abs(l[2]) <= sec.size[2] / 2 + h) return true;
    }
    return false;
  }

  /** A section's lowest voxels (world xyz, the `n` lowest) at pose (centre xyz, quaternion xyzw). */
  underside(slot: number, pose: ArrayLike<number>, n = 12): Float32Array {
    const section = this.sections.get(slot);
    if (!section) return new Float32Array(0);
    const q = [pose[3], pose[4], pose[5], pose[6]];
    const zs = section.voxels.map((_, k) => pose[2] + rotate(q, [section.offsets[3 * k], section.offsets[3 * k + 1], section.offsets[3 * k + 2]])[2]);
    const order = zs.map((_, k) => k).sort((a, b) => zs[a] - zs[b]).slice(0, n);
    const out = new Float32Array(order.length * 3);
    order.forEach((k, i) => {
      const r = rotate(q, [section.offsets[3 * k], section.offsets[3 * k + 1], section.offsets[3 * k + 2]]);
      out.set([pose[0] + r[0], pose[1] + r[1], pose[2] + r[2]], 3 * i);
    });
    return out;
  }

  /**
   * A section breaks where it is (pose: centre xyz, quaternion xyzw; moving at `velocity`):
   * `loose` of its voxels (a share, the ones nearest `towards`, the impact side) fly on as
   * bodies, bonded; the rest settle there as rubble. Returns the world positions of its
   * lowest voxels (what it came down on, for crushing).
   */
  shatter(slot: number, pose: ArrayLike<number>, velocity: ArrayLike<number>, loose: number): Float32Array {
    const { city } = this;
    const section = this.sections.get(slot);
    if (!section) return new Float32Array(0);
    this.sections.delete(slot);
    const q = [pose[3], pose[4], pose[5], pose[6]];
    const where = new Float32Array(section.voxels.length * 3);
    section.voxels.forEach((_, k) => {
      const r = rotate(q, [section.offsets[3 * k], section.offsets[3 * k + 1], section.offsets[3 * k + 2]]);
      for (let a = 0; a < 3; a++) where[3 * k + a] = pose[a] + r[a];
    });
    // The lowest ones take the blow and fly; the rest lie where they are
    const order = section.voxels.map((_, k) => k).sort((a, b) => where[3 * a + 2] - where[3 * b + 2]);
    const count = Math.round(section.voxels.length * loose);
    const flying = new Set(order.slice(0, count).concat(order.filter(() => Math.random() < loose * 0.25)));
    const flyVoxels: number[] = [];
    const flyBodies: Rigid[] = [];
    const lie: number[] = [];
    const liePoses: number[] = [];
    section.voxels.forEach((v, k) => {
      if (flying.has(k)) {
        flyVoxels.push(v);
        const b = new Rigid(this.scratch, CUBE, density(city.material[v]), 0.7, where.subarray(3 * k, 3 * k + 3));
        b.positionAng.set(q);
        const kick = 1 + (Math.random() - 0.5) * 0.6;
        b.velocityLin.set([velocity[0] * kick + (Math.random() - 0.5) * 2, velocity[1] * kick + (Math.random() - 0.5) * 2, Math.abs(velocity[2]) * 0.15 * Math.random()]);
        flyBodies.push(b);
      } else {
        lie.push(v);
        liePoses.push(where[3 * k], where[3 * k + 1], where[3 * k + 2], q[0], q[1], q[2], q[3]);
      }
    });
    // Let go of the carried voxels, park the box
    this.onCarry(
      section.voxels.map((v) => this.body[v]),
      -1,
    );
    this.solver.rewriteBodies([slot], [new Rigid(this.scratch, CUBE, 0, 0.7, parked(city.count + slot))]);
    this.scratch.clear();
    this.freeSlots.push(slot);
    if (flyVoxels.length) {
      const order2 = flyVoxels.map((v, k) => [v, k]).sort((a, b) => this.body[a[0]] - this.body[b[0]]);
      for (const [v] of order2) city.state[v] = State.Loose;
      this.solver.rewriteBodies(
        order2.map(([v]) => this.body[v]),
        order2.map(([, k]) => flyBodies[k]),
      );
      this.scratch.clear();
      this.loose += flyVoxels.length;
      this.looseList.push(...flyVoxels);
      this.join(flyVoxels, section.bond);
    }
    if (lie.length) this.settleAt(lie, Float32Array.from(liePoses));
    const low = order.slice(0, Math.min(order.length, 12));
    const out = new Float32Array(low.length * 3);
    low.forEach((k, i) => out.set(where.subarray(3 * k, 3 * k + 3), 3 * i));
    return out;
  }

  /** Voxels (carried, or loose) laid down as rubble at poses (xyz, quaternion xyzw each). */
  private settleAt(voxels: number[], poses: Float32Array): void {
    const { city } = this;
    const order = voxels.map((v, k) => [v, k]).sort((a, b) => this.body[a[0]] - this.body[b[0]]);
    const at = new Float32Array(order.length * 3);
    const turn = new Float32Array(order.length * 4);
    order.forEach(([v, k], i) => {
      city.state[v] = State.Rubble;
      this.rubble.add(v);
      this.moved.add(v);
      this.rest.set(poses.subarray(7 * k, 7 * k + 7), 7 * v);
      at.set(poses.subarray(7 * k, 7 * k + 3), 3 * i);
      turn.set(poses.subarray(7 * k + 3, 7 * k + 7), 4 * i);
    });
    this.solver.rewriteFixed(
      order.map(([v]) => this.body[v]),
      at,
      CUBE,
      0.7,
      turn,
    );
  }

  /** Park voxels' bodies out of play in `state` (gone, or carried by a section). */
  private park(voxels: number[], state: number): void {
    this.change = true;
    const { city } = this;
    const order = voxels.filter((v) => city.state[v] !== State.Gone).sort((a, b) => this.body[a] - this.body[b]);
    if (!order.length) return;
    this.unjoin(order);
    const at = new Float32Array(order.length * 3);
    order.forEach((v, k) => {
      if (city.state[v] === State.Loose) this.loose--;
      this.rubble.delete(v);
      this.moved.delete(v);
      city.state[v] = state;
      at.set(parked(v), 3 * k);
    });
    this.solver.rewriteFixed(
      order.map((v) => this.body[v]),
      at,
      CUBE,
      0.7,
    );
  }

  /** (Démolition à 6) The pit's lid goes: what lay on it falls in. */
  openPit(): void {
    this.solver.rewriteFixed([this.solver.gpuIndex(GROUND - 1)], [0, 0, PARKED_Z * 2], [1, 1, 1], 0.7);
    const over = [...this.rubble].filter((v) => dansLeTrou(this.rest[7 * v], this.rest[7 * v + 1]));
    this.wakeVoxels(over);
  }

  /** (Démolition à 6) Loose, resting or absent voxels laid down as rubble at `poses` (xyz, quaternion): where another player's game has them. */
  layDown(voxels: number[], poses: Float32Array): void {
    const { city } = this;
    const ok = voxels.map((_, k) => k).filter((k) => city.state[voxels[k]] === State.Gone || city.state[voxels[k]] === State.Loose || city.state[voxels[k]] === State.Rubble);
    if (!ok.length) return;
    const list = ok.map((k) => voxels[k]);
    this.unjoin(list);
    const loose = list.filter((v) => city.state[v] === State.Loose).length;
    const at = new Float32Array(ok.length * 7);
    ok.forEach((k, i) => at.set(poses.subarray(7 * k, 7 * k + 7), 7 * i));
    this.settleAt(list, at);
    if (loose) {
      this.loose -= loose;
      this.looseList = this.looseList.filter((v) => city.state[v] === State.Loose);
    }
  }

  /** (Démolition à 6) Voxels put back where they were built, fixed: the host says they still stand. */
  restore(voxels: number[]): void {
    this.change = true;
    const { city } = this;
    const wanted = new Set(voxels);
    for (const [slot, section] of [...this.sections]) if (section.voxels.some((v) => wanted.has(v))) this.discard(slot);
    const order = voxels.filter((v) => city.state[v] !== State.Fixed).sort((a, b) => this.body[a] - this.body[b]);
    if (!order.length) return;
    this.unjoin(order);
    const at = new Float32Array(order.length * 3);
    order.forEach((v, k) => {
      if (city.state[v] === State.Loose) this.loose--;
      this.rubble.delete(v);
      this.moved.delete(v);
      city.state[v] = State.Fixed;
      at.set(city.position.subarray(3 * v, 3 * v + 3), 3 * k);
    });
    this.looseList = this.looseList.filter((v) => city.state[v] === State.Loose);
    this.solver.rewriteFixed(
      order.map((v) => this.body[v]),
      at,
      CUBE,
      0.7,
    );
  }

  /** Take voxels out of play (blown to dust): parked far away, fixed. */
  remove(voxels: number[]): void {
    this.park(voxels, State.Gone);
  }

  /** Take a section out of play whole (drifted off for good): its voxels gone, its box parked for the next. */
  discard(slot: number): void {
    const section = this.sections.get(slot);
    if (!section) return;
    this.sections.delete(slot);
    this.onCarry(
      section.voxels.map((v) => this.body[v]),
      -1,
    );
    this.solver.rewriteBodies([slot], [new Rigid(this.scratch, CUBE, 0, 0.7, parked(this.city.count + slot))]);
    this.scratch.clear();
    this.freeSlots.push(slot);
    this.park(section.voxels, State.Gone);
  }

  /** Push loose bodies within `radius` of `at` outward (m/s at the centre), up and spinning. */
  blast(at: ArrayLike<number>, radius: number, push: number, lift = this.city.weightless ? 0 : push * 0.4, spin = 6): void {
    this.wake(at, radius);
    this.device.queue.writeBuffer(this.blastParams, 0, new Float32Array([at[0], at[1], at[2], radius, push, lift, spin, this.solver.bodyCount]));
    const encoder = this.device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(this.blastPipe);
    pass.setBindGroup(0, this.blastGroup);
    pass.dispatchWorkgroups(Math.ceil(this.solver.bodyCount / 64));
    pass.end();
    this.device.queue.submit([encoder.finish()]);
  }

  /**
   * Where the loose voxels are now: their voxel numbers and, per voxel (12 floats), position
   * (xyzw), velocity (xyzw) and rotation (quaternion), gathered on the GPU so only they are
   * read back.
   */
  async readLoose(): Promise<{ voxels: number[]; data: Float32Array; sections: number[]; sectionData: Float32Array }> {
    const voxels = this.looseList.filter((v) => this.city.state[v] === State.Loose);
    const sections = [...this.sections.keys()];
    const n = voxels.length + sections.length;
    if (!n) return { voxels, data: new Float32Array(0), sections, sectionData: new Float32Array(0) };
    const d = this.device;
    let g = this.gather;
    if (!g || g.capacity < n) {
      g?.which.destroy();
      g?.out.destroy();
      g?.staging.destroy();
      const capacity = Math.max(4096, 2 ** Math.ceil(Math.log2(n)));
      const pipe = g?.pipe ?? d.createComputePipeline({ layout: 'auto', compute: { module: d.createShaderModule({ code: gatherWGSL }), entryPoint: 'main' } });
      const which = d.createBuffer({ size: capacity * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      const out = d.createBuffer({ size: capacity * 48, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
      const staging = d.createBuffer({ size: capacity * 48, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      const count = g?.count ?? d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      const group = d.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [which, this.bodyBuffer, out, count].map((buffer, binding) => ({ binding, resource: { buffer } })),
      });
      g = this.gather = { pipe, which, out, staging, count, capacity, group };
    }
    d.queue.writeBuffer(g.which, 0, Uint32Array.from([...voxels.map((v) => this.body[v]), ...sections]));
    d.queue.writeBuffer(g.count, 0, new Uint32Array([n, 0, 0, 0]));
    const encoder = d.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(g.pipe);
    pass.setBindGroup(0, g.group);
    pass.dispatchWorkgroups(Math.ceil(n / 64));
    pass.end();
    encoder.copyBufferToBuffer(g.out, 0, g.staging, 0, n * 48);
    d.queue.submit([encoder.finish()]);
    await g.staging.mapAsync(GPUMapMode.READ, 0, n * 48);
    const all = new Float32Array(g.staging.getMappedRange(0, n * 48).slice(0));
    g.staging.unmap();
    return { voxels, data: all.subarray(0, voxels.length * 12), sections, sectionData: all.subarray(voxels.length * 12) };
  }

  /**
   * A body for a vehicle driven from the CPU (a section slot): a fixed box of `size` (m) that
   * `drive` moves each step. Fixed with a velocity, it's kinematic in the solver: it shoves the
   * debris it runs into and carries what lands on it, and nothing pushes it back. (Fixed voxels
   * it can't touch: the solver never pairs two fixed bodies, so what it breaks, it breaks on
   * the CPU.) Returns the slot, or -1 if none is free.
   */
  vehicle(size: number[], at: ArrayLike<number>): number {
    const slot = this.freeSlots.pop();
    if (slot === undefined) return -1;
    this.solver.rewriteFixed([slot], at, size, 0.6);
    return slot;
  }

  /**
   * The vehicle in `slot` is at `at` turned by `q` (xyzw) now, moving at `v` and turning at `w`
   * (rad/s about each axis): the step advances it by them, so it's where the CPU will have it
   * after the step, sliding there (contacts see it move) rather than jumping.
   */
  drive(slot: number, at: ArrayLike<number>, q: ArrayLike<number>, v: ArrayLike<number>, w: ArrayLike<number>): void {
    const base = slot * BODY_FLOATS * 4;
    const put = (offset: number, values: ArrayLike<number>) => this.device.queue.writeBuffer(this.bodyBuffer, base + offset * 4, new Float32Array(Array.from(values)));
    put(B_POS, [at[0], at[1], at[2]]);
    put(B_ROT, [q[0], q[1], q[2], q[3]]);
    put(B_VEL, [v[0], v[1], v[2]]);
    put(B_ANGVEL, [w[0], w[1], w[2]]);
  }

  /** (Démolition à 6) A vehicle's box let go (`vehicle`): parked, free for another. */
  release(slot: number): void {
    this.solver.rewriteFixed([slot], parked(this.city.count + slot), CUBE, 0.7);
    this.freeSlots.push(slot);
  }

  /** Throw a ball (radius m, density) from `at` with velocity `v`, reusing the oldest spare. */
  throwBall(at: ArrayLike<number>, v: ArrayLike<number>, radius: number, ballDensity: number): number {
    const slot = this.spares[this.nextSpare];
    this.nextSpare = (this.nextSpare + 1) % this.spares.length;
    const ball = sphere(this.scratch, radius, ballDensity, 0.6, at, v);
    this.solver.rewriteBodies([slot], [ball]);
    this.scratch.clear();
    this.balls++;
    return slot;
  }

  destroy(): void {
    this.solver.destroy();
    this.blastParams.destroy();
    for (const b of [this.places, this.manege.reglage, this.aspire.reglage]) b.destroy();
    for (const b of [this.gather?.which, this.gather?.out, this.gather?.staging, this.gather?.count]) b?.destroy();
  }
}

/** (Démolition à 6) A compute pass over the bodies: its settings (uniform, binding 0), then its buffers. */
interface Passe {
  pipe: GPUComputePipeline;
  groupe: GPUBindGroup;
  reglage: GPUBuffer;
}
function passe(device: GPUDevice, code: string, taille: number, buffers: GPUBuffer[]): Passe {
  const reglage = device.createBuffer({ size: taille, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const pipe = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: 'main' } });
  return { pipe, reglage, groupe: device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [reglage, ...buffers].map((buffer, binding) => ({ binding, resource: { buffer } })) }) };
}
const surPlateau = (p: ArrayLike<number>) => PLATEAU.actif && p[0] * p[0] + p[1] * p[1] < PLATEAU.rayon ** 2;
const quart = () => [0, 0, Math.sin(PLATEAU.angle / 2), Math.cos(PLATEAU.angle / 2)];

/** A parking spot for body k, out of play. */
function parked(k: number): [number, number, number] {
  return [-40000 + (k % 2000) * 4, -40000 + Math.floor(k / 2000) * 4, PARKED_Z];
}

export const PARKED_BELOW = PARKED_Z / 2;
