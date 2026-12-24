import type { Body } from './body';
import {
  UP,
  addScaled,
  dot,
  length,
  normalize,
  scale,
  sub,
  tangentBasis,
  vec,
  type Vec3,
} from './math';

export interface Proximity {
  /** Unit normal pointing from B (or the table) towards A. */
  normal: Vec3;
  /** Contact point: midway between the two closest surface points. */
  point: Vec3;
  /** Signed distance; negative when penetrating. */
  gap: number;
}

/** Table surface is y = 0. */
export function tableProximity(body: Body): Proximity {
  const s = body.shape(UP);
  const h = Math.sqrt(s.y);
  const bottom = addScaled(body.pos, s, -1 / h);
  return { normal: UP, point: vec(bottom.x, bottom.y / 2, bottom.z), gap: bottom.y };
}

/**
 * Signed distance between two spheroids.
 *
 * The distance is the maximum over unit directions d (from A to B) of the gap between the two
 * tangent planes, s(d) = d·(cB - cA) - hA(d) - hB(d). On the sphere s is concave wherever
 * s > -(sum of the smallest curvature radii), so a safeguarded Newton iteration converges in a few
 * steps, particularly when warm-started with the previous normal.
 */
export function bodyProximity(a: Body, b: Body, guess?: Vec3): Proximity {
  const delta = sub(b.pos, a.pos);
  let d = guess ? scale(guess, -1) : normalize(delta);
  const gapAlong = (n: Vec3) => dot(n, delta) - a.support(n) - b.support(n);
  let gap = gapAlong(d);

  for (let iter = 0; iter < 30; iter++) {
    const sa = a.shape(d);
    const sb = b.shape(d);
    const ha = Math.sqrt(dot(d, sa));
    const hb = Math.sqrt(dot(d, sb));
    const grad = sub(addScaled(delta, sa, -1 / ha), scale(sb, 1 / hb));
    const [t1, t2] = tangentBasis(d);
    const g1 = dot(grad, t1);
    const g2 = dot(grad, t2);
    if (g1 * g1 + g2 * g2 < 1e-14) break;

    // Negative Hessian of s in the tangent plane.
    const curvature = (u: Vec3, v: Vec3) =>
      dot(u, a.shape(v)) / ha -
      (dot(u, sa) * dot(v, sa)) / ha ** 3 +
      dot(u, b.shape(v)) / hb -
      (dot(u, sb) * dot(v, sb)) / hb ** 3;
    const k11 = curvature(t1, t1) + gap;
    const k22 = curvature(t2, t2) + gap;
    const k12 = curvature(t1, t2);
    const det = k11 * k22 - k12 * k12;
    let s1: number;
    let s2: number;
    if (det > 0 && k11 > 0) {
      s1 = (k22 * g1 - k12 * g2) / det;
      s2 = (k11 * g2 - k12 * g1) / det;
    } else {
      const size = a.a + b.a;
      s1 = g1 / size;
      s2 = g2 / size;
    }
    const stepLength = Math.hypot(s1, s2);
    let t = stepLength > 1 ? 1 / stepLength : 1;

    let improved = false;
    for (let k = 0; k < 12; k++, t /= 2) {
      const next = normalize(addScaled(addScaled(d, t1, s1 * t), t2, s2 * t));
      const nextGap = gapAlong(next);
      if (nextGap > gap) {
        d = next;
        gap = nextGap;
        improved = true;
        break;
      }
    }
    if (!improved) break;
  }

  const onA = addScaled(a.pos, a.shape(d), 1 / a.support(d));
  return { normal: scale(d, -1), point: addScaled(onA, d, gap / 2), gap };
}

export const boundsOverlap = (a: Body, b: Body, margin: number): boolean =>
  length(sub(a.pos, b.pos)) < a.a + b.a + margin;
