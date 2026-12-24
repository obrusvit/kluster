import { describe, expect, it } from 'vitest';
import { DEFAULT_MAGNET, DEFAULT_SURFACE } from '../src/config';
import { tableProximity } from '../src/physics/collision';
import { fromRotationVector, length, sub, vec, type Vec3 } from '../src/physics/math';
import { TIME_STEP, World } from '../src/physics/world';

const makeWorld = (spec = {}, surface = {}) =>
  new World({ ...DEFAULT_MAGNET, ...spec }, { ...DEFAULT_SURFACE, ...surface });
const run = (world: World, seconds: number) => {
  for (let i = 0; i < seconds / TIME_STEP; i++) world.step();
};
/** Roll about the long axis, which turns the magnetization but not the shape. */
const roll = (angle: number) => fromRotationVector(vec(angle, 0, 0));
/** Lying on the table with the magnetization horizontal. */
const REST: Vec3 = vec(0, 0.009, 0);

describe('World', () => {
  it('lets a lone magnet fall and rest on the table', () => {
    const world = makeWorld();
    const body = world.addBody(vec(0, 0.05, 0));
    run(world, 2);
    expect(Math.abs(tableProximity(body).gap)).toBeLessThan(1e-4);
    expect(length(body.vel)).toBeLessThan(1e-3);
  });

  it('slides with Coulomb friction', () => {
    const world = makeWorld({}, { friction: 0.3, drag: 0, rollingResistance: 0 });
    const body = world.addBody(REST);
    // Along the long axis the magnet slides rather than rolls, apart from slight pitching.
    body.vel = vec(0.3, 0, 0);
    run(world, 0.05);
    expect(body.vel.x).toBeGreaterThan(0.1);
    expect(body.vel.x).toBeLessThan(0.2);
  });

  it('leaves distant magnets alone but snaps close ones together', () => {
    const far = makeWorld();
    far.addBody(vec(0, 0.009, -0.2));
    const still = far.addBody(vec(0, 0.009, 0.2));
    run(far, 1);
    expect(length(sub(still.pos, vec(0, 0.009, 0.2)))).toBeLessThan(0.005);
    expect(far.clusters()).toHaveLength(0);

    // Slightly tilted: exactly parallel magnets would balance in an unstable equilibrium.
    const near = makeWorld();
    near.addBody(vec(0, 0.009, -0.02), fromRotationVector(vec(0.2, 0, 0)));
    near.addBody(vec(0, 0.009, 0.02));
    run(near, 1);
    expect(near.clusters()[0]).toHaveLength(2);
  });

  it('settles a full set into clusters without ever gaining energy', () => {
    const world = makeWorld();
    for (let i = 0; i < 12; i++) {
      world.addBody(vec(((i % 3) - 1) * 0.07, 0.009, (Math.floor(i / 3) - 1.5) * 0.04), roll(i));
    }
    let energy = world.energy();
    for (let i = 0; i < 80; i++) {
      run(world, 0.05);
      const next = world.energy();
      expect(next).toBeLessThan(energy + 1e-3);
      energy = next;
    }
    expect(Math.max(...world.clusters().map((c) => c.length))).toBeGreaterThan(3);
    const onTable = world.bodies.filter((b) => b.pos.y > 0);
    const before = onTable.map((b) => b.pos);
    run(world, 0.5);
    onTable.forEach((b, i) => {
      expect(length(sub(b.pos, before[i]!))).toBeLessThan(5e-4);
      expect(tableProximity(b).gap).toBeGreaterThan(-5e-4);
    });
  }, 20_000);

  it('moves a table magnet with one hovering above, and can lift it', () => {
    const world = makeWorld();
    const lying = world.addBody(REST);
    const held = world.addBody(vec(0.03, 0.08, 0.03));
    held.grip = { pos: held.pos, rot: held.rot };
    run(world, 0.5);
    expect(length(sub(lying.pos, REST))).toBeGreaterThan(1e-4);
    held.grip = { pos: vec(0, 0.03, 0), rot: held.rot };
    run(world, 0.5);
    held.grip = { pos: vec(0, 0.15, 0), rot: held.rot };
    run(world, 2);
    expect(lying.pos.y).toBeGreaterThan(0.1);
    // On average the hand carries the weight of both, however much the lower one swings.
    let sum = 0;
    const steps = 1 / TIME_STEP;
    for (let i = 0; i < steps; i++) {
      world.step();
      sum += held.gripForce.y;
    }
    expect(sum / steps).toBeCloseTo(2 * 0.05 * 9.81, 1);
  });

  it('does not explode when a held magnet is pressed onto another', () => {
    const world = makeWorld();
    const lying = world.addBody(REST);
    const held = world.addBody(vec(0, 0.06, 0));
    held.grip = { pos: REST, rot: held.rot };
    run(world, 1);
    for (const b of [lying, held]) {
      expect(length(b.pos)).toBeLessThan(0.1);
      expect(length(b.vel)).toBeLessThan(0.5);
    }
  });

  it('simulates a tight cluster of 12 faster than real time', () => {
    const world = makeWorld();
    for (let i = 0; i < 12; i++) {
      world.addBody(vec(((i % 3) - 1) * 0.07, 0.009, (Math.floor(i / 3) - 1.5) * 0.04), roll(i));
    }
    run(world, 1);
    expect(world.clusters()[0]!.length).toBeGreaterThan(8);
    const start = performance.now();
    run(world, 0.5);
    const load = (performance.now() - start) / 500;
    console.info(`12 clustered magnets: ${(load * 100).toFixed(0)} % of real time`);
    expect(load).toBeLessThan(1);
  }, 20_000);
});
