import { TABLE_RADIUS } from './config';

export interface Point {
  /** Table coordinates, m. */
  x: number;
  z: number;
}

/** The playing area: a closed polygon laid on the table. */
export type Area = readonly Point[];

const MIN_AREA = 0.0025;

export function circleArea(diameter: number, segments = 96): Area {
  return Array.from({ length: segments }, (_, i) => {
    const t = (2 * Math.PI * i) / segments;
    return { x: (diameter / 2) * Math.cos(t), z: (diameter / 2) * Math.sin(t) };
  });
}

/** Turn a freehand stroke into an area, or null if it encloses too little. */
export function areaFromStroke(stroke: readonly Point[], spacing = 0.008): Area | null {
  const points: Point[] = [];
  for (const p of stroke) {
    const last = points.at(-1);
    const r = Math.hypot(p.x, p.z);
    const s = r > TABLE_RADIUS ? TABLE_RADIUS / r : 1;
    const q = { x: p.x * s, z: p.z * s };
    if (!last || Math.hypot(q.x - last.x, q.z - last.z) >= spacing) points.push(q);
  }
  return points.length >= 3 && enclosedArea(points) >= MIN_AREA ? points : null;
}

export function enclosedArea(area: Area): number {
  let twice = 0;
  area.forEach((p, i) => {
    const q = area[(i + 1) % area.length]!;
    twice += p.x * q.z - q.x * p.z;
  });
  return Math.abs(twice) / 2;
}

export function contains(area: Area, p: Point): boolean {
  let inside = false;
  area.forEach((a, i) => {
    const b = area[(i + 1) % area.length]!;
    if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) {
      inside = !inside;
    }
  });
  return inside;
}
