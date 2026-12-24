import * as THREE from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import type { Body } from '../physics/body';
import { fieldAt, type FieldSources } from '../physics/magnetics';
import { NORTH, SOUTH } from './magnetMeshes';

const MAX_SEGMENTS = 24_000;
const MAX_STEPS = 120;
const MAX_LENGTH = 0.6;

const MIDDLE = new THREE.Color(0xffffff);

/** Red at the north end, through white, to blue at the south end. */
const lineColor = (out: THREE.Color, t: number): THREE.Color =>
  t < 0.5 ? out.copy(NORTH).lerp(MIDDLE, t * 2) : out.copy(MIDDLE).lerp(SOUTH, t * 2 - 1);

const insideAny = (bodies: readonly Body[], x: number, y: number, z: number): boolean => {
  for (const m of bodies) {
    const dx = x - m.pos.x;
    const dy = y - m.pos.y;
    const dz = z - m.pos.z;
    const along = dx * m.axis.x + dy * m.axis.y + dz * m.axis.z;
    const radial2 = dx * dx + dy * dy + dz * dz - along * along;
    if ((along * along) / (m.a * m.a) + radial2 / (m.b * m.b) < 1) return true;
  }
  return false;
};

/** 3D field lines, traced from the north side of every magnet. Red end north, blue end south. */
export class FieldLines {
  readonly object: LineSegments2;
  private readonly geometry = new LineSegmentsGeometry();
  private readonly positions = new Float32Array(MAX_SEGMENTS * 6);
  private readonly colors = new Float32Array(MAX_SEGMENTS * 6);

  constructor() {
    this.geometry.setPositions(this.positions);
    this.geometry.setColors(this.colors);
    this.geometry.instanceCount = 0;
    const material = new LineMaterial({
      vertexColors: true,
      linewidth: 2.4,
      transparent: true,
      opacity: 0.95,
    });
    this.object = new LineSegments2(this.geometry, material);
    this.object.frustumCulled = false;
  }

  update(bodies: readonly Body[], sources: FieldSources, linesPerMagnet: number): void {
    const path = new Float32Array((MAX_STEPS + 1) * 3);
    const color = new THREE.Color();
    let segments = 0;
    // Fibonacci points on a unit sphere; about half lie on the north side.
    const seeds = linesPerMagnet * 2;
    for (const body of bodies) {
      const size = body.momentSize || 1;
      const m = body.moment;
      for (let k = 0; k < seeds; k++) {
        const h = 1 - (2 * (k + 0.5)) / seeds;
        const r = Math.sqrt(1 - h * h);
        const phi = k * 2.399963229728653;
        const u = { x: r * Math.cos(phi), y: h, z: r * Math.sin(phi) };
        if ((u.x * m.x + u.y * m.y + u.z * m.z) / size < 0.08) continue;
        // Stretch the sphere point onto the spheroid.
        const stretch =
          (body.a - body.b) * (u.x * body.axis.x + u.y * body.axis.y + u.z * body.axis.z);
        const lift = 1.003;
        path[0] = body.pos.x + lift * (u.x * body.b + body.axis.x * stretch);
        path[1] = body.pos.y + lift * (u.y * body.b + body.axis.y * stretch);
        path[2] = body.pos.z + lift * (u.z * body.b + body.axis.z * stretch);
        const count = this.trace(path, bodies, sources);
        for (let i = 0; i < count && segments < MAX_SEGMENTS; i++, segments++) {
          const o = segments * 6;
          for (let e = 0; e < 6; e++) this.positions[o + e] = path[i * 3 + e]!;
          lineColor(color, i / count).toArray(this.colors, o);
          lineColor(color, (i + 1) / count).toArray(this.colors, o + 3);
        }
      }
    }
    this.upload('instanceStart', this.positions, segments);
    this.upload('instanceColorStart', this.colors, segments);
    this.geometry.instanceCount = segments;
  }

  private upload(name: string, data: Float32Array, segments: number): void {
    const attribute = this.geometry.getAttribute(name) as THREE.InterleavedBufferAttribute;
    (attribute.data.array as Float32Array).set(data.subarray(0, segments * 6));
    attribute.data.needsUpdate = true;
  }

  /** Midpoint integration along B; returns the number of segments. */
  private trace(path: Float32Array, bodies: readonly Body[], sources: FieldSources): number {
    const b: [number, number, number] = [0, 0, 0];
    let step = 0.0015;
    let travelled = 0;
    for (let i = 0; i < MAX_STEPS; i++) {
      const o = i * 3;
      const x = path[o]!;
      const y = path[o + 1]!;
      const z = path[o + 2]!;
      fieldAt(sources, x, y, z, b);
      let s = step / 2 / Math.hypot(b[0], b[1], b[2]);
      const [ux, uy, uz] = b;
      const n0 = Math.hypot(ux, uy, uz);
      fieldAt(sources, x + b[0] * s, y + b[1] * s, z + b[2] * s, b);
      const n1 = Math.hypot(b[0], b[1], b[2]);
      s = step / n1;
      path[o + 3] = x + b[0] * s;
      path[o + 4] = y + b[1] * s;
      path[o + 5] = z + b[2] * s;
      if (insideAny(bodies, path[o + 3]!, path[o + 4]!, path[o + 5]!)) return i + 1;
      travelled += step;
      if (travelled > MAX_LENGTH) return i + 1;
      // Lengthen the step where the line is straight, shorten it where it bends.
      const cosine = (ux * b[0] + uy * b[1] + uz * b[2]) / (n0 * n1);
      if (cosine < 0.995) step = Math.max(step * 0.6, 0.0007);
      else if (cosine > 0.999) step = Math.min(step * 1.3, 0.012);
    }
    return MAX_STEPS;
  }
}
