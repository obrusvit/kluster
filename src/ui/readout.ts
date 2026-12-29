import type { Body } from '../physics/body';
import { cross, length } from '../physics/math';
import type { World } from '../physics/world';

const KEYS: [string, string][] = [
  ['N', 'New magnet in hand'],
  ['Click / drag magnet', 'Pick up (click again to let go)'],
  ['↑ ↓', 'Height of held magnet'],
  ['Wheel, ← →, Q E', 'Turn'],
  ['Shift + wheel, A D', 'Roll (swaps the poles)'],
  ['W S', 'Tilt'],
  ['Space', 'Let go'],
  ['Delete', 'Remove magnet'],
  ['P', 'Pause'],
  ['Drag table / right-drag / wheel', 'Orbit / pan / zoom'],
];

export function renderHelp(element: HTMLElement): void {
  const table = document.createElement('table');
  for (const [key, action] of KEYS) {
    const row = table.insertRow();
    row.insertCell().textContent = key;
    row.insertCell().textContent = action;
  }
  element.replaceChildren(table);
}

export function formatForce(newtons: number): string {
  return newtons < 1 ? `${(newtons * 1000).toFixed(1)} mN` : `${newtons.toFixed(2)} N`;
}

export interface ReadoutState {
  world: World;
  selected: Body | null;
  held: boolean;
  height: number;
  outside: number;
  /** Fraction of real time the simulation achieves, relative to the requested speed. */
  speed: number;
}

export function renderReadout(element: HTMLElement, s: ReadoutState): void {
  const rows: string[] = [];
  const row = (label: string, value: string, warn = false) =>
    rows.push(`<dt>${label}</dt><dd${warn ? ' class="warn"' : ''}>${value}</dd>`);
  const clusters = s.world.clusters();
  row('Magnets', `${s.world.bodies.length}`);
  row('Clusters', clusters.map((c) => c.length).join(' + ') || 'none', clusters.length > 0);
  row('Outside the area', `${s.outside}`, s.outside > 0);
  if (s.speed < 0.9) row('Running at', `${Math.round(s.speed * 100)} % speed`, true);
  let html = `<h2>Table</h2><dl>${rows.join('')}</dl>`;

  if (s.selected) {
    rows.length = 0;
    const b = s.selected;
    const force = length(b.magneticForce);
    if (s.held) row('Height', `${(s.height * 1000).toFixed(0)} mm`);
    row('Magnetic force', formatForce(force));
    row('… relative to weight', `${(force / (b.mass * 9.81)).toFixed(2)} ×`);
    row('Magnetic torque', `${(length(b.magneticTorque) * 1000).toFixed(2)} mN·m`);
    const earth = length(cross(b.moment, s.world.earthField));
    if (earth > 0) row("… from Earth's field", `${(earth * 1000).toFixed(2)} mN·m`);
    row('Moment', `${b.momentSize.toFixed(2)} A·m²`);
    html += `<h2>${s.held ? 'Held magnet' : 'Magnet'}</h2><dl>${rows.join('')}</dl>`;
  }
  element.innerHTML = html;
}
