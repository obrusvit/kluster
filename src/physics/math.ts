/** Minimal immutable vector/quaternion helpers. SI units, y is up. */
export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Quat extends Vec3 {
  readonly w: number;
}

export const vec = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
export const ZERO: Vec3 = vec(0, 0, 0);
export const UP: Vec3 = vec(0, 1, 0);
export const IDENTITY: Quat = { x: 0, y: 0, z: 0, w: 1 };

export const add = (a: Vec3, b: Vec3): Vec3 => vec(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a: Vec3, b: Vec3): Vec3 => vec(a.x - b.x, a.y - b.y, a.z - b.z);
export const scale = (a: Vec3, s: number): Vec3 => vec(a.x * s, a.y * s, a.z * s);
/** a + b * s */
export const addScaled = (a: Vec3, b: Vec3, s: number): Vec3 =>
  vec(a.x + b.x * s, a.y + b.y * s, a.z + b.z * s);
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: Vec3, b: Vec3): Vec3 =>
  vec(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const length = (a: Vec3): number => Math.sqrt(dot(a, a));

export function normalize(a: Vec3, fallback: Vec3 = UP): Vec3 {
  const l = length(a);
  return l > 1e-12 ? scale(a, 1 / l) : fallback;
}

export function clampLength(a: Vec3, max: number): Vec3 {
  const l = length(a);
  return l > max ? scale(a, max / l) : a;
}

/** Two unit vectors that together with unit vector n form an orthonormal basis. */
export function tangentBasis(n: Vec3): [Vec3, Vec3] {
  const helper = Math.abs(n.x) < 0.6 ? vec(1, 0, 0) : vec(0, 1, 0);
  const t1 = normalize(cross(n, helper));
  return [t1, cross(n, t1)];
}

export const conjugate = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });

export function multiply(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

export function normalizeQuat(q: Quat): Quat {
  const s = 1 / Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w);
  return { x: q.x * s, y: q.y * s, z: q.z * s, w: q.w * s };
}

export function rotate(q: Quat, v: Vec3): Vec3 {
  const t = scale(cross(q, v), 2);
  return add(addScaled(v, t, q.w), cross(q, t));
}

/** Quaternion for a rotation of |r| radians about r. */
export function fromRotationVector(r: Vec3): Quat {
  const angle = length(r);
  const s = angle > 1e-9 ? Math.sin(angle / 2) / angle : 0.5;
  return { x: r.x * s, y: r.y * s, z: r.z * s, w: Math.cos(angle / 2) };
}

/** Inverse of fromRotationVector, taking the short way round. */
export function toRotationVector(q: Quat): Vec3 {
  const sign = q.w < 0 ? -1 : 1;
  const v = scale(q, sign);
  const s = length(v);
  if (s < 1e-9) return scale(v, 2);
  return scale(v, (2 * Math.atan2(s, q.w * sign)) / s);
}
