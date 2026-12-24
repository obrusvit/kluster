import {
  IDENTITY,
  ZERO,
  add,
  addScaled,
  cross,
  dot,
  rotate,
  scale,
  vec,
  type Quat,
  type Vec3,
} from './math';
import { momentFromRemanence, type MagnetPose } from './magnetics';

export type Magnetization = 'across' | 'along';

export interface MagnetSpec {
  /** Full length of the oval along its axis of symmetry, m. */
  length: number;
  /** Full diameter, m. Must not exceed length. */
  diameter: number;
  /** kg */
  mass: number;
  /** Remanent flux density Br, T. */
  remanence: number;
  /** Magnetized across the short axis (N and S on the long sides) or along the long axis. */
  magnetization: Magnetization;
}

/** Where the user's hand wants a held magnet to be. */
export interface Grip {
  pos: Vec3;
  rot: Quat;
}

/** A magnet: a rigid prolate spheroid whose axis of symmetry is local x. */
export class Body implements MagnetPose {
  pos: Vec3;
  rot: Quat;
  vel: Vec3 = ZERO;
  angVel: Vec3 = ZERO;
  /** Set while the magnet is held. */
  grip: Grip | null = null;

  // Diagnostics of the most recent step.
  magneticForce: Vec3 = ZERO;
  magneticTorque: Vec3 = ZERO;
  gripForce: Vec3 = ZERO;

  // Derived from the spec and pose.
  axis: Vec3 = vec(1, 0, 0);
  moment: Vec3 = ZERO;
  a = 0;
  b = 0;
  focal = 0;
  mass = 0;
  momentSize = 0;
  inertiaAxial = 0;
  inertiaTransverse = 0;
  private localMoment: Vec3 = ZERO;

  constructor(
    readonly id: number,
    spec: MagnetSpec,
    pos: Vec3 = ZERO,
    rot: Quat = IDENTITY,
  ) {
    this.pos = pos;
    this.rot = rot;
    this.applySpec(spec);
  }

  applySpec(spec: MagnetSpec): void {
    this.b = spec.diameter / 2;
    this.a = Math.max(spec.length / 2, this.b);
    this.focal = Math.sqrt(this.a * this.a - this.b * this.b);
    this.mass = spec.mass;
    this.inertiaAxial = 0.4 * spec.mass * this.b * this.b;
    this.inertiaTransverse = 0.2 * spec.mass * (this.a * this.a + this.b * this.b);
    const volume = (4 / 3) * Math.PI * this.a * this.b * this.b;
    this.momentSize = momentFromRemanence(spec.remanence, volume);
    this.localMoment = scale(
      spec.magnetization === 'across' ? vec(0, 1, 0) : vec(1, 0, 0),
      this.momentSize,
    );
    this.updateDerived();
  }

  /** Call after changing rot. */
  updateDerived(): void {
    this.axis = rotate(this.rot, vec(1, 0, 0));
    this.moment = rotate(this.rot, this.localMoment);
  }

  /** (S n), where the surface is x·S⁻¹x = 1 about the centre. */
  shape(n: Vec3): Vec3 {
    const b2 = this.b * this.b;
    return addScaled(scale(n, b2), this.axis, (this.a * this.a - b2) * dot(this.axis, n));
  }

  /** Distance from the centre to the tangent plane with unit normal n. */
  support(n: Vec3): number {
    return Math.sqrt(dot(n, this.shape(n)));
  }

  applyInertia(w: Vec3): Vec3 {
    const extra = (this.inertiaAxial - this.inertiaTransverse) * dot(this.axis, w);
    return addScaled(scale(w, this.inertiaTransverse), this.axis, extra);
  }

  applyInverseInertia(l: Vec3): Vec3 {
    const extra = (1 / this.inertiaAxial - 1 / this.inertiaTransverse) * dot(this.axis, l);
    return addScaled(scale(l, 1 / this.inertiaTransverse), this.axis, extra);
  }

  velocityAt(r: Vec3): Vec3 {
    return add(this.vel, cross(this.angVel, r));
  }

  applyImpulse(impulse: Vec3, r: Vec3): void {
    this.vel = addScaled(this.vel, impulse, 1 / this.mass);
    this.angVel = add(this.angVel, this.applyInverseInertia(cross(r, impulse)));
  }

  /** Velocity change along n per unit impulse along n applied at r. */
  inverseMassAt(r: Vec3, n: Vec3): number {
    const rn = cross(r, n);
    return 1 / this.mass + dot(rn, this.applyInverseInertia(rn));
  }
}
