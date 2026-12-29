import { ZERO, type Vec3 } from './math';

/**
 * Magnetostatics of uniformly magnetized prolate spheroids ("oval" magnets).
 *
 * Outside a homogeneous prolate spheroid the potential is *exactly* that of a line density
 * (3/4c)(1 - s²/c²) on the segment between its foci, c = sqrt(a² - b²). Differentiating along the
 * magnetization gives the same statement for a uniformly magnetized spheroid: its external field is
 * that of dipoles spread over the focal segment with this weight.
 *
 * The reverse also holds. The field of another magnet is harmonic inside this one, and the volume
 * average of a harmonic function over a spheroid equals its weighted average over the focal
 * segment. So force and torque between two magnets are a double integral of the point dipole
 * interaction over both focal segments. The only approximation is the quadrature order below.
 */
export const MU0 = 1.25663706212e-6;
const K = MU0 / (4 * Math.PI);

export interface MagnetPose {
  readonly pos: Vec3;
  /** Unit vector along the long axis. */
  readonly axis: Vec3;
  /** Magnetic moment in world space, A·m². */
  readonly moment: Vec3;
  /** Half the distance between the foci, m. */
  readonly focal: number;
}

export interface Quadrature {
  /** Nodes on [-1, 1]. */
  readonly x: readonly number[];
  /** Weights, summing to 1. */
  readonly w: readonly number[];
}

/** Dipole moment of a body with remanence br (T) and volume (m³), assuming recoil permeability 1. */
export const momentFromRemanence = (br: number, volume: number): number => (br * volume) / MU0;

const cache = new Map<number, Quadrature>();

/** Gauss-Jacobi rule for the weight 3/4 (1 - x²): the interior nodes of the Gauss-Lobatto rule. */
export function focalQuadrature(n: number): Quadrature {
  const cached = cache.get(n);
  if (cached) return cached;
  const degree = n + 1;
  const x: number[] = [];
  const w: number[] = [];
  for (let i = 1; i <= n; i++) {
    let t = -Math.cos((Math.PI * i) / degree);
    let p = 0;
    for (let iter = 0; iter < 50; iter++) {
      let prev = 1;
      p = t;
      for (let k = 2; k <= degree; k++) {
        [prev, p] = [p, ((2 * k - 1) * t * p - (k - 1) * prev) / k];
      }
      // Newton on P'_degree, using the Legendre differential equation for the second derivative.
      const d1 = (degree * (prev - t * p)) / (1 - t * t);
      const d2 = (2 * t * d1 - degree * (degree + 1) * p) / (1 - t * t);
      const step = d1 / d2;
      t -= step;
      if (Math.abs(step) < 1e-15) break;
    }
    x.push(t);
    w.push((1.5 * (1 - t * t)) / (degree * (degree + 1) * p * p));
  }
  const rule = { x, w };
  cache.set(n, rule);
  return rule;
}

/** Quadrature order that keeps the pair force error below about 1 % at any separation. */
export function orderForDistance(distance: number, focal: number): number {
  if (focal < 1e-6) return 1;
  const ratio = distance / focal;
  if (ratio > 8) return 2;
  if (ratio > 4) return 3;
  if (ratio > 2.6) return 5;
  return 9;
}

export interface Wrench {
  /** Force on magnet B; magnet A gets the opposite. N */
  force: [number, number, number];
  /** Torques about the respective centres. N·m */
  torqueA: [number, number, number];
  torqueB: [number, number, number];
}

/** Magnetic force and torques between two magnets. */
export function pairWrench(
  a: MagnetPose,
  b: MagnetPose,
  order = orderForDistance(
    Math.hypot(b.pos.x - a.pos.x, b.pos.y - a.pos.y, b.pos.z - a.pos.z),
    Math.max(a.focal, b.focal),
  ),
): Wrench {
  const { x: nodes, w: weights } = focalQuadrature(order);
  const { x: ax, y: ay, z: az } = a.moment;
  const { x: bx, y: by, z: bz } = b.moment;
  const mm = ax * bx + ay * by + az * bz;
  const dx = b.pos.x - a.pos.x;
  const dy = b.pos.y - a.pos.y;
  const dz = b.pos.z - a.pos.z;

  // Force on B, field integrals, and first moments of force along each axis.
  let fx = 0, fy = 0, fz = 0; // prettier-ignore
  let bax = 0, bay = 0, baz = 0; // prettier-ignore
  let bbx = 0, bby = 0, bbz = 0; // prettier-ignore
  let gax = 0, gay = 0, gaz = 0; // prettier-ignore
  let gbx = 0, gby = 0, gbz = 0; // prettier-ignore

  for (let i = 0; i < order; i++) {
    const s = nodes[i]! * a.focal;
    for (let j = 0; j < order; j++) {
      const t = nodes[j]! * b.focal;
      const rx = dx + t * b.axis.x - s * a.axis.x;
      const ry = dy + t * b.axis.y - s * a.axis.y;
      const rz = dz + t * b.axis.z - s * a.axis.z;
      const r2 = rx * rx + ry * ry + rz * rz + 1e-12;
      const inv2 = 1 / r2;
      const inv3 = weights[i]! * weights[j]! * K * inv2 * Math.sqrt(inv2);
      const inv5 = 3 * inv3 * inv2;
      const ar = ax * rx + ay * ry + az * rz;
      const br = bx * rx + by * ry + bz * rz;
      const radial = mm - 5 * ar * br * inv2;
      const px = inv5 * (ar * bx + br * ax + radial * rx);
      const py = inv5 * (ar * by + br * ay + radial * ry);
      const pz = inv5 * (ar * bz + br * az + radial * rz);
      fx += px;
      fy += py;
      fz += pz;
      gax += s * px;
      gay += s * py;
      gaz += s * pz;
      gbx += t * px;
      gby += t * py;
      gbz += t * pz;
      // Field of A at B, and of B at A.
      bax += inv5 * ar * rx - inv3 * ax;
      bay += inv5 * ar * ry - inv3 * ay;
      baz += inv5 * ar * rz - inv3 * az;
      bbx += inv5 * br * rx - inv3 * bx;
      bby += inv5 * br * ry - inv3 * by;
      bbz += inv5 * br * rz - inv3 * bz;
    }
  }

  return {
    force: [fx, fy, fz],
    torqueA: [
      ay * bbz - az * bby - (a.axis.y * gaz - a.axis.z * gay),
      az * bbx - ax * bbz - (a.axis.z * gax - a.axis.x * gaz),
      ax * bby - ay * bbx - (a.axis.x * gay - a.axis.y * gax),
    ],
    torqueB: [
      by * baz - bz * bay + (b.axis.y * gbz - b.axis.z * gby),
      bz * bax - bx * baz + (b.axis.z * gbx - b.axis.x * gbz),
      bx * bay - by * bax + (b.axis.x * gby - b.axis.y * gbx),
    ],
  };
}

/** Interaction energy of two magnets, J. */
export function pairEnergy(a: MagnetPose, b: MagnetPose, order = 9): number {
  const { x, w } = focalQuadrature(order);
  const sources = fieldSources([a], order);
  const field: [number, number, number] = [0, 0, 0];
  let energy = 0;
  for (let i = 0; i < order; i++) {
    const t = x[i]! * b.focal;
    fieldAt(sources, b.pos.x + t * b.axis.x, b.pos.y + t * b.axis.y, b.pos.z + t * b.axis.z, field);
    energy -= w[i]! * (field[0] * b.moment.x + field[1] * b.moment.y + field[2] * b.moment.z);
  }
  return energy;
}

/** Point dipoles equivalent to a set of magnets, flattened for fast field evaluation. */
export interface FieldSources {
  count: number;
  /** x, y, z per dipole. */
  position: Float64Array;
  moment: Float64Array;
  /** Uniform field added everywhere, T. */
  background: Vec3;
}

export function fieldSources(
  magnets: readonly MagnetPose[],
  order: number,
  background: Vec3 = ZERO,
): FieldSources {
  const { x, w } = focalQuadrature(order);
  const count = magnets.length * order;
  const position = new Float64Array(count * 3);
  const moment = new Float64Array(count * 3);
  let o = 0;
  for (const m of magnets) {
    for (let i = 0; i < order; i++) {
      const s = x[i]! * m.focal;
      position[o] = m.pos.x + s * m.axis.x;
      position[o + 1] = m.pos.y + s * m.axis.y;
      position[o + 2] = m.pos.z + s * m.axis.z;
      moment[o] = m.moment.x * w[i]!;
      moment[o + 1] = m.moment.y * w[i]!;
      moment[o + 2] = m.moment.z * w[i]!;
      o += 3;
    }
  }
  return { count, position, moment, background };
}

/** Flux density in tesla at a point outside the magnets, written to out. */
export function fieldAt(
  s: FieldSources,
  x: number,
  y: number,
  z: number,
  out: [number, number, number],
): void {
  let { x: bx, y: by, z: bz } = s.background;
  const { position: p, moment: m } = s;
  for (let o = 0; o < s.count * 3; o += 3) {
    const rx = x - p[o]!;
    const ry = y - p[o + 1]!;
    const rz = z - p[o + 2]!;
    const inv2 = 1 / (rx * rx + ry * ry + rz * rz + 1e-12);
    const inv3 = K * inv2 * Math.sqrt(inv2);
    const mx = m[o]!;
    const my = m[o + 1]!;
    const mz = m[o + 2]!;
    const radial = 3 * (mx * rx + my * ry + mz * rz) * inv2;
    bx += inv3 * (radial * rx - mx);
    by += inv3 * (radial * ry - my);
    bz += inv3 * (radial * rz - mz);
  }
  out[0] = bx;
  out[1] = by;
  out[2] = bz;
}
