import type { MagnetSpec } from './physics/body';
import type { SurfaceSpec } from './physics/world';

/**
 * The publisher does not state dimensions or material. These defaults are those of the common
 * polished ferrite "rattlesnake egg" magnet, and are consistent with the 686 g package weight.
 */
export const DEFAULT_MAGNET: MagnetSpec = {
  length: 0.06,
  diameter: 0.018,
  mass: 0.05,
  remanence: 0.36,
  magnetization: 'across',
};

/** Magnets and drawn areas are kept within this radius of the table centre, m. */
export const TABLE_RADIUS = 0.6;

/** Roughly a tablecloth. */
export const DEFAULT_SURFACE: SurfaceSpec = {
  friction: 0.35,
  rollingResistance: 0.0006,
  drag: 1,
  radius: TABLE_RADIUS,
};

export const MAX_MAGNETS = 12;
export const DEFAULT_AREA_DIAMETER = 0.3;
