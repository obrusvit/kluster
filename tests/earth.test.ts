import { describe, expect, it } from 'vitest';
import { DEFAULT_EARTH, DEFAULT_MAGNET, DEFAULT_SURFACE } from '../src/config';
import { earthField } from '../src/physics/earth';
import { fieldAt, fieldSources } from '../src/physics/magnetics';
import { cross, dot, fromRotationVector, length, multiply, vec } from '../src/physics/math';
import { TIME_STEP, World } from '../src/physics/world';

const makeWorld = (surface = {}) => {
  const world = new World({ ...DEFAULT_MAGNET }, { ...DEFAULT_SURFACE, ...surface });
  world.earthField = earthField(DEFAULT_EARTH);
  return world;
};
const run = (world: World, seconds: number) => {
  for (let i = 0; i < seconds / TIME_STEP; i++) world.step();
};

describe("Earth's field", () => {
  it('points north and down, clockwise from the far side of the table', () => {
    const north = earthField({ ...DEFAULT_EARTH, north: 0 });
    expect(length(north)).toBeCloseTo(49e-6, 12);
    expect(north.z).toBeLessThan(0);
    expect(north.y).toBeLessThan(0);
    const east = earthField({ ...DEFAULT_EARTH, north: 90, dip: 0 });
    expect(east.x).toBeCloseTo(49e-6, 12);
    expect(length(earthField({ ...DEFAULT_EARTH, enabled: false }))).toBe(0);
  });

  it('is what remains far from any magnet', () => {
    const background = earthField(DEFAULT_EARTH);
    const out: [number, number, number] = [0, 0, 0];
    fieldAt(fieldSources([], 5, background), 1, 2, 3, out);
    expect(out).toEqual([background.x, background.y, background.z]);
  });

  it('exerts no force, and a torque equal to the energy gradient', () => {
    const world = makeWorld();
    const rot = fromRotationVector(vec(0.4, 0.7, -0.3));
    const body = world.addBody(vec(0, 0.1, 0), rot);
    world.updateMagnetics();
    expect(length(body.magneticForce)).toBe(0);
    const h = 1e-4;
    for (const axis of [vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1)]) {
      const energy = (angle: number) => {
        const w = makeWorld();
        const turn = fromRotationVector(vec(axis.x * angle, axis.y * angle, axis.z * angle));
        w.addBody(body.pos, multiply(turn, rot));
        return w.energy();
      };
      const expected = -(energy(h) - energy(-h)) / (2 * h);
      expect(dot(body.magneticTorque, axis)).toBeCloseTo(expected, 9);
    }
  });

  it('rolls a magnet towards north only when little resists', () => {
    // Long axis east-west, so rolling can bring the red side fully in line with the field.
    const free = makeWorld({ rollingResistance: 0 });
    const roller = free.addBody(vec(0, 0.009, 0));
    run(free, 12);
    const { earthField: b } = free;
    expect(dot(roller.moment, b) / (length(roller.moment) * length(b))).toBeGreaterThan(0.99);

    const normal = makeWorld();
    const rester = normal.addBody(vec(0, 0.009, 0));
    const before = rester.moment;
    run(normal, 2);
    expect(length(cross(before, rester.moment)) / length(before) ** 2).toBeLessThan(0.02);
  });
});
