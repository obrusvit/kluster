import { describe, expect, it } from 'vitest';
import { areaFromStroke, circleArea, contains, enclosedArea } from '../src/area';

describe('area', () => {
  it('builds a circle of the requested diameter', () => {
    const circle = circleArea(0.3);
    expect(enclosedArea(circle)).toBeCloseTo(Math.PI * 0.15 ** 2, 3);
    expect(contains(circle, { x: 0.1, z: 0.1 })).toBe(true);
    expect(contains(circle, { x: 0.12, z: 0.12 })).toBe(false);
  });

  it('accepts concave strokes and rejects tiny ones', () => {
    const l = [
      { x: 0, z: 0 },
      { x: 0.2, z: 0 },
      { x: 0.2, z: 0.1 },
      { x: 0.1, z: 0.1 },
      { x: 0.1, z: 0.2 },
      { x: 0, z: 0.2 },
    ];
    const area = areaFromStroke(l)!;
    expect(contains(area, { x: 0.05, z: 0.15 })).toBe(true);
    expect(contains(area, { x: 0.15, z: 0.15 })).toBe(false);
    expect(areaFromStroke(l.map((p) => ({ x: p.x / 10, z: p.z / 10 })))).toBeNull();
  });
});
