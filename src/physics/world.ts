import { Body, type Grip, type MagnetSpec } from './body';
import { bodyProximity, boundsOverlap, tableProximity, type Proximity } from './collision';
import { pairEnergy, pairWrench } from './magnetics';
import {
  IDENTITY,
  ZERO,
  add,
  addScaled,
  clampLength,
  conjugate,
  cross,
  dot,
  fromRotationVector,
  length,
  multiply,
  normalizeQuat,
  scale,
  sub,
  tangentBasis,
  toRotationVector,
  vec,
  type Quat,
  type Vec3,
} from './math';

export interface SurfaceSpec {
  /** Coulomb friction coefficient between a magnet and the table. */
  friction: number;
  /** Rolling resistance: lever arm of the normal force, m. */
  rollingResistance: number;
  /** Viscous drag while touching the table, 1/s. */
  drag: number;
  /** Radius of the round table, m. Magnets beyond it fall. */
  radius: number;
}

export interface PairForce {
  a: Body;
  b: Body;
  /** Force on b, N; a gets the opposite. */
  force: Vec3;
  /** Positive when the pair attracts, N. */
  attraction: number;
}

/** Fixed time step. Magnets snapping together oscillate at up to ~100 Hz, so this resolves them. */
export const TIME_STEP = 1 / 1200;
const GRAVITY = 9.81;
const ITERATIONS = 8;
const RELAX_ITERATIONS = 4;
const CONTACT_MARGIN = 0.002;
const PENETRATION_SLOP = 2e-5;
const PENETRATION_RATE = 0.1;
const MAX_PUSH_SPEED = 0.3;
const RESTITUTION = 0.3;
const RESTITUTION_THRESHOLD = 0.05;
const MAGNET_FRICTION = 0.2;
const MAGNET_ROLLING_RESISTANCE = 5e-5;
/** Air drag, 1/s. Ferrite is an insulator, so there is no eddy current damping. */
const AIR_DRAG = 0.05;
/** Distance below which two magnets count as touching. */
const TOUCH_DISTANCE = 2e-4;

/** The hand is a force-limited servo, so it yields rather than crushing magnets. */
const GRIP = { rate: 25, maxSpeed: 2, maxSpin: 20, maxForce: 60, maxTorque: 2 };

interface Contact extends Proximity {
  a: Body;
  b: Body | null;
  ra: Vec3;
  rb: Vec3;
  t1: Vec3;
  t2: Vec3;
  massN: number;
  massT1: number;
  massT2: number;
  spinMass: number;
  friction: number;
  rolling: number;
  targetSpeed: number;
  approachSpeed: number;
  normalImpulse: number;
  tangentImpulse: Vec3;
  rollingImpulse: Vec3;
}

interface GripState {
  body: Body;
  targetVel: Vec3;
  targetSpin: Vec3;
  impulse: Vec3;
  angularImpulse: Vec3;
}

export class World {
  readonly bodies: Body[] = [];
  pairForces: PairForce[] = [];
  /** Uniform background flux density, T. It turns magnets but does not pull them. */
  earthField: Vec3 = ZERO;
  private contacts = new Map<string, Contact>();
  private nextId = 1;

  constructor(
    public spec: MagnetSpec,
    public surface: SurfaceSpec,
  ) {}

  addBody(pos: Vec3, rot: Quat = IDENTITY): Body {
    const body = new Body(this.nextId++, this.spec, pos, rot);
    this.bodies.push(body);
    return body;
  }

  removeBody(body: Body): void {
    const i = this.bodies.indexOf(body);
    if (i >= 0) this.bodies.splice(i, 1);
    this.pairForces = this.pairForces.filter((p) => p.a !== body && p.b !== body);
    for (const [key, c] of this.contacts) {
      if (c.a === body || c.b === body) this.contacts.delete(key);
    }
  }

  clear(): void {
    this.bodies.length = 0;
    this.contacts.clear();
    this.pairForces = [];
  }

  /** Re-derive all magnets after the shared spec changed. */
  applySpec(): void {
    for (const body of this.bodies) body.applySpec(this.spec);
  }

  /** Groups of two or more magnets stuck to each other. */
  clusters(): Body[][] {
    const group = new Map(this.bodies.map((b) => [b, [b]]));
    for (const c of this.contacts.values()) {
      if (!c.b || c.gap > TOUCH_DISTANCE) continue;
      const ga = group.get(c.a)!;
      const gb = group.get(c.b)!;
      if (ga === gb) continue;
      ga.push(...gb);
      for (const body of gb) group.set(body, ga);
    }
    return [...new Set(group.values())].filter((g) => g.length > 1);
  }

  /** Recompute magnetic forces for the current poses. */
  updateMagnetics(): void {
    const { bodies } = this;
    const forces = bodies.map(() => ZERO);
    const torques = bodies.map(() => ZERO);
    this.pairForces = [];
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i]!;
        const b = bodies[j]!;
        const w = pairWrench(a, b);
        const force = vec(...w.force);
        forces[i] = sub(forces[i]!, force);
        forces[j] = add(forces[j]!, force);
        torques[i] = add(torques[i]!, vec(...w.torqueA));
        torques[j] = add(torques[j]!, vec(...w.torqueB));
        const delta = sub(a.pos, b.pos);
        const attraction = dot(force, delta) / Math.max(length(delta), 1e-9);
        this.pairForces.push({ a, b, force, attraction });
      }
    }
    bodies.forEach((body, i) => {
      body.magneticForce = forces[i]!;
      body.magneticTorque = add(torques[i]!, cross(body.moment, this.earthField));
    });
  }

  /** Kinetic + gravitational + magnetic energy, J. */
  energy(): number {
    let total = 0;
    this.bodies.forEach((body, i) => {
      total += 0.5 * body.mass * dot(body.vel, body.vel) + body.mass * GRAVITY * body.pos.y;
      total -= dot(body.moment, this.earthField);
      total += 0.5 * dot(body.angVel, body.applyInertia(body.angVel));
      for (const other of this.bodies.slice(i + 1)) total += pairEnergy(body, other);
    });
    return total;
  }

  step(dt = TIME_STEP): void {
    this.updateMagnetics();
    this.integrateForces(dt);
    this.findContacts(dt);
    const grips = this.bodies.flatMap((body) => (body.grip ? [makeGrip(body, body.grip)] : []));
    this.solve(grips, dt);
    this.integratePoses(dt);
    this.relax(grips, dt);
  }

  private integrateForces(dt: number): void {
    for (const body of this.bodies) {
      const touching = (this.contacts.get(`${body.id}`)?.normalImpulse ?? 0) > 0;
      const damping = Math.exp(-dt * (AIR_DRAG + (touching ? this.surface.drag : 0)));
      const acc = addScaled(vec(0, -GRAVITY, 0), body.magneticForce, 1 / body.mass);
      body.vel = scale(addScaled(body.vel, acc, dt), damping);
      const angAcc = body.applyInverseInertia(body.magneticTorque);
      body.angVel = scale(addScaled(body.angVel, angAcc, dt), damping);
    }
  }

  private findContacts(dt: number): void {
    const previous = this.contacts;
    this.contacts = new Map();
    const { bodies, surface } = this;
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i]!;
      const table = tableProximity(a);
      const onTable = a.pos.y > 0 && Math.hypot(table.point.x, table.point.z) < surface.radius;
      if (onTable && table.gap < CONTACT_MARGIN) {
        const key = `${a.id}`;
        this.contacts.set(key, makeContact(a, null, table, surface, dt, previous.get(key)));
      }
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j]!;
        if (!boundsOverlap(a, b, CONTACT_MARGIN)) continue;
        const key = `${a.id}:${b.id}`;
        const old = previous.get(key);
        const prox = bodyProximity(a, b, old?.normal);
        if (prox.gap > CONTACT_MARGIN) continue;
        const material = {
          friction: MAGNET_FRICTION,
          rollingResistance: MAGNET_ROLLING_RESISTANCE,
        };
        this.contacts.set(key, makeContact(a, b, prox, material, dt, old));
      }
    }
  }

  private solve(grips: GripState[], dt: number): void {
    const contacts = [...this.contacts.values()];
    for (const c of contacts) {
      applyPair(c, addScaled(c.tangentImpulse, c.normal, c.normalImpulse));
      applySpin(c, c.rollingImpulse);
    }
    for (let i = 0; i < ITERATIONS; i++) {
      for (const g of grips) solveGrip(g, dt);
      for (const c of contacts) solveContact(c);
    }
  }

  /**
   * Solve again without the velocity that corrected gaps and penetration. That velocity has already
   * moved the magnets; leaving it in would feed energy into resting clusters.
   */
  private relax(grips: GripState[], dt: number): void {
    const active = [...this.contacts.values()].filter((c) => c.normalImpulse > 0);
    for (const c of active) c.targetSpeed = 0;
    for (let i = 0; i < RELAX_ITERATIONS; i++) {
      for (const g of grips) solveGrip(g, dt);
      for (const c of active) solveContact(c);
    }
    for (const c of active) {
      if (c.approachSpeed < -RESTITUTION_THRESHOLD && c.normalImpulse > 0) {
        solveNormal(c, -RESTITUTION * c.approachSpeed);
      }
    }
    for (const body of this.bodies) body.gripForce = ZERO;
    for (const g of grips) g.body.gripForce = scale(g.impulse, 1 / dt);
  }

  private integratePoses(dt: number): void {
    for (const body of this.bodies) {
      body.pos = addScaled(body.pos, body.vel, dt);
      // Conserving angular momentum rather than angular velocity gives correct precession.
      const momentum = body.applyInertia(body.angVel);
      body.rot = normalizeQuat(multiply(fromRotationVector(scale(body.angVel, dt)), body.rot));
      body.updateDerived();
      body.angVel = body.applyInverseInertia(momentum);
    }
  }
}

function makeContact(
  a: Body,
  b: Body | null,
  prox: Proximity,
  material: { friction: number; rollingResistance: number },
  dt: number,
  old: Contact | undefined,
): Contact {
  const { normal, point, gap } = prox;
  const ra = sub(point, a.pos);
  const rb = b ? sub(point, b.pos) : ZERO;
  const [t1, t2] = tangentBasis(normal);
  const massAlong = (n: Vec3) => 1 / (a.inverseMassAt(ra, n) + (b ? b.inverseMassAt(rb, n) : 0));
  const contact: Contact = {
    a,
    b,
    normal,
    point,
    gap,
    ra,
    rb,
    t1,
    t2,
    massN: massAlong(normal),
    massT1: massAlong(t1),
    massT2: massAlong(t2),
    spinMass: 1 / (1 / a.inertiaAxial + (b ? 1 / b.inertiaAxial : 0)),
    friction: material.friction,
    rolling: material.rollingResistance,
    // Separated: allow closing exactly the gap. Penetrating: push out gently.
    targetSpeed:
      gap > 0
        ? -gap / dt
        : Math.min((PENETRATION_RATE * Math.max(-gap - PENETRATION_SLOP, 0)) / dt, MAX_PUSH_SPEED),
    approachSpeed: 0,
    normalImpulse: old?.normalImpulse ?? 0,
    tangentImpulse: old
      ? addScaled(old.tangentImpulse, normal, -dot(old.tangentImpulse, normal))
      : ZERO,
    rollingImpulse: old?.rollingImpulse ?? ZERO,
  };
  contact.approachSpeed = dot(relativeVelocity(contact), normal);
  return contact;
}

function relativeVelocity(c: Contact): Vec3 {
  const va = c.a.velocityAt(c.ra);
  return c.b ? sub(va, c.b.velocityAt(c.rb)) : va;
}

function applyPair(c: Contact, impulse: Vec3): void {
  c.a.applyImpulse(impulse, c.ra);
  c.b?.applyImpulse(scale(impulse, -1), c.rb);
}

function applySpin(c: Contact, impulse: Vec3): void {
  c.a.angVel = add(c.a.angVel, c.a.applyInverseInertia(impulse));
  if (c.b) c.b.angVel = sub(c.b.angVel, c.b.applyInverseInertia(impulse));
}

function solveNormal(c: Contact, targetSpeed: number): void {
  const speed = dot(relativeVelocity(c), c.normal);
  const total = Math.max(0, c.normalImpulse + c.massN * (targetSpeed - speed));
  const change = total - c.normalImpulse;
  c.normalImpulse = total;
  applyPair(c, scale(c.normal, change));
}

function solveContact(c: Contact): void {
  // Rolling resistance: a torque of at most (lever arm × normal force) opposing relative spin.
  const spin = c.b ? sub(c.a.angVel, c.b.angVel) : c.a.angVel;
  const rolling = clampLength(
    addScaled(c.rollingImpulse, spin, -c.spinMass),
    c.rolling * c.normalImpulse,
  );
  applySpin(c, sub(rolling, c.rollingImpulse));
  c.rollingImpulse = rolling;

  // Coulomb friction.
  const v = relativeVelocity(c);
  const wanted = addScaled(
    addScaled(c.tangentImpulse, c.t1, -c.massT1 * dot(v, c.t1)),
    c.t2,
    -c.massT2 * dot(v, c.t2),
  );
  const tangent = clampLength(wanted, c.friction * c.normalImpulse);
  applyPair(c, sub(tangent, c.tangentImpulse));
  c.tangentImpulse = tangent;

  solveNormal(c, c.targetSpeed);
}

function makeGrip(body: Body, grip: Grip): GripState {
  const turn = toRotationVector(multiply(grip.rot, conjugate(body.rot)));
  return {
    body,
    targetVel: clampLength(scale(sub(grip.pos, body.pos), GRIP.rate), GRIP.maxSpeed),
    targetSpin: clampLength(scale(turn, GRIP.rate), GRIP.maxSpin),
    impulse: ZERO,
    angularImpulse: ZERO,
  };
}

function solveGrip(g: GripState, dt: number): void {
  const { body } = g;
  const impulse = clampLength(
    addScaled(g.impulse, sub(g.targetVel, body.vel), body.mass),
    GRIP.maxForce * dt,
  );
  body.vel = addScaled(body.vel, sub(impulse, g.impulse), 1 / body.mass);
  g.impulse = impulse;

  const angular = clampLength(
    add(g.angularImpulse, body.applyInertia(sub(g.targetSpin, body.angVel))),
    GRIP.maxTorque * dt,
  );
  body.angVel = add(body.angVel, body.applyInverseInertia(sub(angular, g.angularImpulse)));
  g.angularImpulse = angular;
}
