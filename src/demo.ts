import type { Body } from './physics/body';
import { UP, vec } from './physics/math';
import type { World } from './physics/world';
import { slotRotation, type Slot } from './strategy';

const START_HEIGHT = 0.15;
const LOWER_TIME = 0.9;
const HOLD_TIME = 0.15;
const SETTLE_TIME = 0.4;

export type DemoStatus = 'placing' | 'done' | 'snapped';

/** Places magnets into slots one by one, the way a careful player would. */
export class Demo {
  status: DemoStatus = 'placing';
  /** Index of the slot being filled. */
  index = 0;
  private time = 0;
  private body: Body | null = null;

  constructor(
    private readonly world: World,
    readonly slots: readonly Slot[],
  ) {}

  get slot(): Slot | undefined {
    return this.slots[this.index];
  }

  /** Call before every physics step. */
  step(dt: number): void {
    const { slot } = this;
    if (this.status !== 'placing' || !slot) return;
    const rot = slotRotation(slot);
    this.body ??= this.world.addBody(vec(slot.x, START_HEIGHT, slot.z), rot);
    this.time += dt;
    if (this.time < LOWER_TIME + HOLD_TIME) {
      const t = Math.min(this.time / LOWER_TIME, 1);
      const eased = t * t * (3 - 2 * t);
      const rest = this.body.support(UP);
      const y = START_HEIGHT + (rest - START_HEIGHT) * eased;
      this.body.grip = { pos: vec(slot.x, y, slot.z), rot };
      return;
    }
    this.body.grip = null;
    if (this.world.clusters().length > 0) {
      this.status = 'snapped';
    } else if (this.time > LOWER_TIME + HOLD_TIME + SETTLE_TIME) {
      this.body = null;
      this.time = 0;
      this.index++;
      if (this.index === this.slots.length) this.status = 'done';
    }
  }

  /** Let go of the magnet being placed. */
  stop(): void {
    if (this.body) this.body.grip = null;
  }
}
