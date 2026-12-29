import { vec, type Vec3 } from './math';

export interface EarthSpec {
  enabled: boolean;
  /** Total flux density, T. */
  strength: number;
  /** Angle of the field below the horizontal, degrees. Negative in the southern hemisphere. */
  dip: number;
  /** Direction of magnetic north, degrees clockwise from the far side of the table (-z). */
  north: number;
}

/** Earth's flux density in world space, T. Uniform at the scale of a table. */
export function earthField({ enabled, strength, dip, north }: EarthSpec): Vec3 {
  if (!enabled) return vec(0, 0, 0);
  const d = (dip * Math.PI) / 180;
  const n = (north * Math.PI) / 180;
  const horizontal = strength * Math.cos(d);
  return vec(horizontal * Math.sin(n), -strength * Math.sin(d), -horizontal * Math.cos(n));
}
