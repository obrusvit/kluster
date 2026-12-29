import { describe, expect, it } from 'vitest';
import { DEFAULT_EARTH, DEFAULT_MAGNET, DEFAULT_SURFACE } from '../src/config';
import { Demo } from '../src/demo';
import { earthField } from '../src/physics/earth';
import { TIME_STEP, World } from '../src/physics/world';
import { MIN_SPACING, spokeStrategy, type Slot } from '../src/strategy';

const play = (slots: readonly Slot[], north = 0) => {
  const world = new World({ ...DEFAULT_MAGNET }, { ...DEFAULT_SURFACE });
  world.earthField = earthField({ ...DEFAULT_EARTH, north });
  const demo = new Demo(world, slots);
  for (let i = 0; i < 40 / TIME_STEP && demo.status === 'placing'; i++) {
    demo.step(TIME_STEP);
    world.step();
  }
  return { world, demo };
};

describe('spokeStrategy', () => {
  it('fits all 12 magnets in the default circle, centre last', () => {
    const slots = spokeStrategy(0.3);
    expect(slots).toHaveLength(12);
    expect(slots.map((s) => s.kind).lastIndexOf('centre')).toBe(11);
    expect(slots.filter((s) => s.kind === 'centre')).toHaveLength(1);
  });

  it('keeps its distances for any area', () => {
    for (let diameter = 0.1; diameter <= 0.8; diameter += 0.05) {
      const slots = spokeStrategy(diameter);
      expect(slots.length).toBeLessThanOrEqual(12);
      slots.forEach((s, i) => {
        expect(Math.hypot(s.x, s.z)).toBeLessThan(diameter / 2);
        for (const o of slots.slice(i + 1)) {
          expect(Math.hypot(s.x - o.x, s.z - o.z)).toBeGreaterThanOrEqual(MIN_SPACING - 1e-9);
        }
      });
    }
  });

  it.each([0.1, 0.15, 0.2, 0.24, 0.25, 0.3, 0.4])(
    'can be placed one by one without snapping in a %s m circle',
    (diameter) => {
      const slots = spokeStrategy(diameter);
      const { world, demo } = play(slots);
      expect(demo.status).toBe('done');
      expect(world.bodies).toHaveLength(slots.length);
      expect(world.clusters()).toHaveLength(0);
      world.bodies.forEach((b, i) => {
        expect(Math.hypot(b.pos.x - slots[i]!.x, b.pos.z - slots[i]!.z)).toBeLessThan(0.015);
      });
    },
    30_000,
  );

  it.each([90, 180, 270])(
    "works with Earth's field pointing to %s°",
    (north) => {
      const { world, demo } = play(spokeStrategy(0.3), north);
      expect(demo.status).toBe('done');
      expect(world.clusters()).toHaveLength(0);
    },
    30_000,
  );

  it('reports when magnets snap together', () => {
    const crowded: Slot[] = [-0.02, 0.02].map((z) => ({
      kind: 'rim',
      x: 0,
      z,
      yaw: 0,
      roll: Math.PI / 2,
    }));
    expect(play(crowded).demo.status).toBe('snapped');
  });
});
