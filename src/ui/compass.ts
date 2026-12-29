import type { EarthSpec } from '../physics/earth';

const DIAL = `
  <svg viewBox="-50 -50 100 100" role="img" aria-label="Compass">
    <circle r="47" class="dial" />
    <text y="-36">N</text><text x="36">E</text><text y="37">S</text><text x="-36">W</text>
    <path d="M0-28 8 0H-8Z" class="north" />
    <path d="M0 28 8 0H-8Z" class="south" />
    <circle r="2" class="pivot" />
  </svg>
  <div class="caption"></div>`;

/** Beyond this the dial would be edge-on and unreadable. */
const MAX_TILT = 65;

/** Compass dial lying parallel to the table, so it turns and tilts with the camera. */
export class Compass {
  private readonly dial: SVGElement;
  private readonly caption: HTMLElement;

  constructor(private readonly element: HTMLElement) {
    element.innerHTML = DIAL;
    this.dial = element.querySelector('svg')!;
    this.caption = element.querySelector('.caption')!;
  }

  /** Camera angles in radians: azimuth about the vertical, polar angle from straight above. */
  update(earth: EarthSpec, azimuth: number, polar: number): void {
    this.element.hidden = !earth.enabled;
    const turn = earth.north + (azimuth * 180) / Math.PI;
    const tilt = Math.min((polar * 180) / Math.PI, MAX_TILT);
    this.dial.style.transform = `rotateX(${tilt.toFixed(1)}deg) rotateZ(${turn.toFixed(1)}deg)`;
    const text = `Earth's field, ${Math.round(earth.strength * 1e6)} µT`;
    if (this.caption.textContent !== text) this.caption.textContent = text;
  }
}
