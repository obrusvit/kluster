import { MAX_MAGNETS } from './config';
import { fromRotationVector, multiply, vec, type Quat } from './physics/math';

/**
 * The densest reliable way found to place magnets one at a time without them snapping together.
 *
 * Magnets lie around the rim like spokes with their poles sideways, all the same way round. The pulls
 * of the neighbours then cancel, the remaining force acts lengthwise, where an oval magnet has to slide
 * rather than roll, and neighbours hold each other's poles in line. One more fits in the middle.
 * Found by simulation for the default magnet; see the README.
 */
export interface Slot {
  kind: 'rim' | 'centre';
  x: number;
  z: number;
  /** Direction of the long axis, rotation about y. */
  yaw: number;
  /** Rotation about the long axis: 0 has north up, a quarter turn has north sideways. */
  roll: number;
}

/** Below this distance a new magnet usually snaps to its neighbour, m. */
export const MIN_SPACING = 0.08;
/** The centre magnet needs this much distance to the rim magnets, m. */
const MIN_CENTRE_RADIUS = 0.115;
/** Keeps magnet centres clear of the rope, m. */
const RIM_INSET = 0.004;

export const slotRotation = (slot: Slot): Quat =>
  multiply(fromRotationVector(vec(0, slot.yaw, 0)), fromRotationVector(vec(slot.roll, 0, 0)));

/** Distance between neighbouring rim magnets, m. */
export const rimSpacing = (count: number, radius: number): number =>
  2 * radius * Math.sin(Math.PI / count);

/** Slots for a circular area, in the order in which to fill them. */
export function spokeStrategy(areaDiameter: number, limit = MAX_MAGNETS): Slot[] {
  const radius = areaDiameter / 2 - RIM_INSET;
  const centre = radius >= MIN_CENTRE_RADIUS;
  let count = Math.max(1, limit - Number(centre));
  while (count > 1 && rimSpacing(count, radius) < MIN_SPACING) count--;
  const rim = Array.from({ length: count }, (_, i): Slot => {
    const angle = (2 * Math.PI * i) / count - Math.PI / 2;
    return {
      kind: 'rim',
      x: radius * Math.cos(angle),
      z: radius * Math.sin(angle),
      yaw: -angle,
      roll: Math.PI / 2,
    };
  });
  const slots = farthestFirst(rim);
  if (centre) slots.push({ kind: 'centre', x: 0, z: 0, yaw: 0, roll: 0 });
  return slots;
}

/** Order slots so that each one is as far as possible from those already filled. */
function farthestFirst(slots: readonly Slot[]): Slot[] {
  const [first, ...rest] = slots;
  if (!first) return [];
  const ordered = [first];
  while (rest.length > 0) {
    let best = 0;
    let bestDistance = -1;
    rest.forEach((slot, i) => {
      const distance = Math.min(...ordered.map((o) => Math.hypot(o.x - slot.x, o.z - slot.z)));
      if (distance > bestDistance + 1e-6) {
        best = i;
        bestDistance = distance;
      }
    });
    ordered.push(...rest.splice(best, 1));
  }
  return ordered;
}
