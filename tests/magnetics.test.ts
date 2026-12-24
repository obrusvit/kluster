import { describe, expect, it } from 'vitest';
import {
  MU0,
  fieldAt,
  fieldSources,
  focalQuadrature,
  momentFromRemanence,
  pairEnergy,
  pairWrench,
  type MagnetPose,
} from '../src/physics/magnetics';
import { Body } from '../src/physics/body';
import { DEFAULT_MAGNET } from '../src/config';
import {
  add,
  addScaled,
  cross,
  dot,
  fromRotationVector,
  length,
  normalize,
  multiply,
  sub,
  vec,
  type Vec3,
} from '../src/physics/math';

const field = (m: MagnetPose, p: Vec3, order = 24): Vec3 => {
  const out: [number, number, number] = [0, 0, 0];
  fieldAt(fieldSources([m], order), p.x, p.y, p.z, out);
  return vec(...out);
};

const relativeError = (a: Vec3, b: Vec3) => length(sub(a, b)) / length(b);

describe('focalQuadrature', () => {
  it('integrates polynomials against 3/4 (1 - x²)', () => {
    const { x, w } = focalQuadrature(5);
    const integrate = (f: (x: number) => number) => x.reduce((s, xi, i) => s + w[i]! * f(xi), 0);
    expect(integrate(() => 1)).toBeCloseTo(1, 12);
    expect(integrate((t) => t ** 2)).toBeCloseTo(1 / 5, 12);
    expect(integrate((t) => t ** 8)).toBeCloseTo(1.5 * (1 / 9 - 1 / 11), 12);
  });
});

describe('field of a spheroid', () => {
  it('matches direct integration over the magnetized volume', () => {
    const body = new Body(1, DEFAULT_MAGNET);
    // Midpoint rule over the ellipsoid in scaled spherical coordinates.
    const direct = (p: Vec3): Vec3 => {
      const [nr, nt, np] = [60, 100, 80];
      let sum = vec(0, 0, 0);
      let total = 0;
      for (let i = 0; i < nr; i++) {
        for (let j = 0; j < nt; j++) {
          for (let k = 0; k < np; k++) {
            const r = (i + 0.5) / nr;
            const c = -1 + (2 * (j + 0.5)) / nt;
            const s = Math.sqrt(1 - c * c);
            const phi = (2 * Math.PI * (k + 0.5)) / np;
            const q = vec(
              body.a * r * c,
              body.b * r * s * Math.cos(phi),
              body.b * r * s * Math.sin(phi),
            );
            const d = sub(p, q);
            const l = length(d);
            const dv = r * r;
            const b = addScaled(
              addScaled(vec(0, 0, 0), d, (3 * dot(body.moment, d)) / l ** 5),
              body.moment,
              -1 / l ** 3,
            );
            sum = addScaled(sum, b, dv);
            total += dv;
          }
        }
      }
      return addScaled(vec(0, 0, 0), sum, MU0 / (4 * Math.PI) / total);
    };
    for (const p of [vec(0, 0.014, 0), vec(0.02, 0.012, 0.008), vec(0.036, 0.003, 0)]) {
      expect(relativeError(field(body, p), direct(p))).toBeLessThan(0.01);
    }
  });

  it('gives the textbook dipole field for a sphere', () => {
    const sphere = new Body(1, { ...DEFAULT_MAGNET, length: 0.02, diameter: 0.02 });
    const b = field(sphere, vec(0, 0.05, 0));
    expect(b.y).toBeCloseTo((MU0 * 2 * sphere.momentSize) / (4 * Math.PI * 0.05 ** 3), 10);
    // At the pole of a uniformly magnetized sphere B = 2/3 Br.
    expect(field(sphere, vec(0, 0.01, 0)).y).toBeCloseTo((2 / 3) * 0.36, 5);
  });

  it('computes the moment from remanence', () => {
    expect(momentFromRemanence(MU0, 2)).toBeCloseTo(2, 12);
  });
});

describe('pairWrench', () => {
  const a = new Body(1, DEFAULT_MAGNET, vec(0, 0, 0), fromRotationVector(vec(0.3, 0.2, -0.4)));
  const place = (pos: Vec3, turn = vec(-0.5, 0.9, 0.2)) =>
    new Body(2, DEFAULT_MAGNET, pos, fromRotationVector(turn));

  it('reproduces the coaxial point dipole force at long range', () => {
    const far = 1;
    const m = new Body(1, DEFAULT_MAGNET);
    const n = new Body(2, DEFAULT_MAGNET, vec(0, far, 0));
    const expected = (-3 * MU0 * m.momentSize ** 2) / (2 * Math.PI * far ** 4);
    expect(pairWrench(m, n).force[1] / expected).toBeCloseTo(1, 2);
  });

  it('is the gradient of the interaction energy', () => {
    const energy = (b: Body) => pairEnergy(a, b, 16);
    const b = place(vec(0.03, 0.025, 0.01));
    const wrench = pairWrench(a, b, 16);
    const h = 1e-6;
    const units = [vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1)];
    units.forEach((e, i) => {
      const slope =
        (energy(place(addScaled(b.pos, e, h))) - energy(place(addScaled(b.pos, e, -h)))) / (2 * h);
      expect(wrench.force[i]! / -slope).toBeCloseTo(1, 4);

      const turned = (angle: number) => {
        const spin = fromRotationVector(addScaled(vec(0, 0, 0), e, angle));
        return new Body(2, DEFAULT_MAGNET, b.pos, multiply(spin, b.rot));
      };
      const twist = (energy(turned(h)) - energy(turned(-h))) / (2 * h);
      expect(wrench.torqueB[i]! / -twist).toBeCloseTo(1, 4);
    });
  });

  it('conserves angular momentum', () => {
    const b = place(vec(0.04, 0.02, 0.01));
    const w = pairWrench(a, b);
    const total = add(
      add(vec(...w.torqueA), vec(...w.torqueB)),
      cross(sub(b.pos, a.pos), vec(...w.force)),
    );
    expect(length(total)).toBeLessThan(1e-9);
  });

  it('stays accurate with the automatic quadrature order, down to contact', () => {
    let worst = 0;
    for (const direction of [vec(0, 1, 0), vec(1, 0, 0), vec(0, 0, 1), vec(1, 1, 0)]) {
      for (const distance of [0.018, 0.025, 0.04, 0.06, 0.08, 0.115, 0.12, 0.2, 0.23, 0.4]) {
        const m = new Body(1, DEFAULT_MAGNET);
        const n = new Body(
          2,
          DEFAULT_MAGNET,
          addScaled(vec(0, 0, 0), normalize(direction), distance),
        );
        // Skip poses in which the magnets would overlap.
        if (distance < 2 * m.support(normalize(direction)) - 1e-9) continue;
        const exact = vec(...pairWrench(m, n, 40).force);
        worst = Math.max(worst, relativeError(vec(...pairWrench(m, n).force), exact));
      }
    }
    expect(worst).toBeLessThan(0.01);
  });
});
