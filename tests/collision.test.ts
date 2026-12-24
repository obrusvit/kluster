import { describe, expect, it } from 'vitest';
import { DEFAULT_MAGNET } from '../src/config';
import { Body } from '../src/physics/body';
import { bodyProximity, tableProximity } from '../src/physics/collision';
import { fromRotationVector, length, sub, addScaled, scale, vec } from '../src/physics/math';

const quarter = Math.PI / 2;

describe('proximity', () => {
  it('measures height above the table lying and standing', () => {
    expect(tableProximity(new Body(1, DEFAULT_MAGNET, vec(0, 0.02, 0))).gap).toBeCloseTo(0.011, 9);
    const standing = new Body(
      1,
      DEFAULT_MAGNET,
      vec(0, 0.02, 0),
      fromRotationVector(vec(0, 0, quarter)),
    );
    expect(tableProximity(standing).gap).toBeCloseTo(-0.01, 9);
  });

  it('handles side-by-side, tip-to-tip and slightly overlapping magnets', () => {
    const a = new Body(1, DEFAULT_MAGNET);
    expect(bodyProximity(a, new Body(2, DEFAULT_MAGNET, vec(0, 0, 0.02))).gap).toBeCloseTo(
      0.002,
      7,
    );
    expect(bodyProximity(a, new Body(2, DEFAULT_MAGNET, vec(0.061, 0, 0))).gap).toBeCloseTo(
      0.001,
      7,
    );
    expect(bodyProximity(a, new Body(2, DEFAULT_MAGNET, vec(0, 0, 0.017))).gap).toBeCloseTo(
      -0.001,
      7,
    );
  });

  it('agrees with brute force for random separated poses', () => {
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    for (let trial = 0; trial < 200; trial++) {
      const turn = () => fromRotationVector(vec(random() * 2, random() * 2, random() * 2));
      const a = new Body(1, DEFAULT_MAGNET, vec(0, 0, 0), turn());
      const b = new Body(
        2,
        DEFAULT_MAGNET,
        vec(random() / 20, random() / 20, random() / 20),
        turn(),
      );
      const delta = sub(b.pos, a.pos);
      let best = -Infinity;
      const n = 4000;
      for (let i = 0; i < n; i++) {
        const y = 1 - (2 * (i + 0.5)) / n;
        const r = Math.sqrt(1 - y * y);
        const phi = i * 2.399963229728653;
        const d = vec(r * Math.cos(phi), y, r * Math.sin(phi));
        best = Math.max(
          best,
          d.x * delta.x + d.y * delta.y + d.z * delta.z - a.support(d) - b.support(d),
        );
      }
      if (best < -0.002) continue;
      const p = bodyProximity(a, b);
      expect(p.gap).toBeGreaterThan(best - 1e-9);
      expect(p.gap).toBeLessThan(best + 1e-4);
      const onB = addScaled(p.point, p.normal, -p.gap / 2);
      const support = addScaled(b.pos, b.shape(p.normal), 1 / b.support(p.normal));
      expect(length(sub(onB, support))).toBeLessThan(1e-5);
      expect(length(scale(p.normal, 1))).toBeCloseTo(1, 9);
    }
  });
});
