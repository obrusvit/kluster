import * as THREE from 'three';
import { MAX_MAGNETS, TABLE_RADIUS } from '../config';
import type { FieldSources } from '../physics/magnetics';
import { NORTH, SOUTH } from './magnetMeshes';

/** Dipoles per magnet used for drawing; the physics uses more where needed. */
export const VIEW_ORDER = 5;
const MAX_DIPOLES = MAX_MAGNETS * VIEW_ORDER;

/** Colour stops for log10 |B|, from 10 µT to 100 mT. */
const STOPS = ['#0d1b3e', '#1f4e8c', '#2a9d8f', '#e9c46a', '#fff3d6'];

export const legendGradient = `linear-gradient(to right, ${STOPS.join(', ')})`;

const vertexShader = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = /* glsl */ `
  uniform int uCount;
  uniform vec3 uPosition[${MAX_DIPOLES}];
  uniform vec3 uMoment[${MAX_DIPOLES}];
  uniform vec3 uBackground;
  uniform vec3 uStops[${STOPS.length}];
  uniform vec3 uNorth;
  uniform vec3 uSouth;
  uniform float uOpacity;
  uniform float uNeedles;
  varying vec3 vWorld;

  const float CELL = 0.012;

  vec3 field(vec3 p) {
    vec3 b = vec3(0.0);
    for (int i = 0; i < ${MAX_DIPOLES}; i++) {
      if (i >= uCount) break;
      vec3 r = p - uPosition[i];
      float inv2 = 1.0 / max(dot(r, r), 1e-8);
      b += (3.0 * dot(uMoment[i], r) * inv2 * r - uMoment[i]) * inv2 * sqrt(inv2);
    }
    return b * 1e-7 + uBackground;
  }

  /** 0 at 10 µT, 1 at 100 mT. */
  float level(float b) {
    return clamp((log(max(b, 1e-12)) / log(10.0) + 5.0) / 4.0, 0.0, 1.0);
  }

  vec3 ramp(float t) {
    float s = t * ${(STOPS.length - 1).toFixed(1)};
    vec3 c = uStops[0];
    for (int i = 1; i < ${STOPS.length}; i++) {
      c = mix(c, uStops[i], clamp(s - float(i - 1), 0.0, 1.0));
    }
    return c;
  }

  void main() {
    float edge = 1.0 - smoothstep(${(TABLE_RADIUS * 0.9).toFixed(3)}, ${TABLE_RADIUS.toFixed(3)}, length(vWorld.xz));
    float t = level(length(field(vWorld)));
    vec3 color = ramp(t);
    float alpha = uOpacity * smoothstep(0.0, 0.25, t);

    // One compass needle per cell, pointing along the in-plane field at the cell centre.
    if (uNeedles > 0.5) {
      vec2 centre = (floor(vWorld.xz / CELL) + 0.5) * CELL;
      vec3 b = field(vec3(centre.x, vWorld.y, centre.y));
      float size = length(b);
      vec2 dir = b.xz / max(length(b.xz), 1e-12);
      // A needle seen end-on, where the field is vertical, looks short.
      float halfLength = CELL * 0.42 * max(length(b.xz) / max(size, 1e-12), 0.18);
      vec2 q = vWorld.xz - centre;
      float u = dot(q, dir);
      float v = abs(dot(q, vec2(-dir.y, dir.x)));
      float d = v - CELL * 0.09 * (1.0 - abs(u) / halfLength);
      float aa = fwidth(vWorld.x) + fwidth(vWorld.z);
      float mask = (1.0 - smoothstep(-0.5 * aa, 0.5 * aa, d)) * step(abs(u), halfLength);
      mask *= smoothstep(0.02, 0.2, level(size));
      color = mix(color, u > 0.0 ? uNorth : uSouth, mask);
      alpha = max(alpha, mask);
    }
    gl_FragColor = vec4(color, alpha * edge);
    #include <colorspace_fragment>
  }
`;

/** Horizontal slice through the field: |B| as colour, direction as compass needles. */
export class FieldPlane {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor() {
    const vectors = () => Array.from({ length: MAX_DIPOLES }, () => new THREE.Vector3());
    this.mesh = new THREE.Mesh(
      new THREE.CircleGeometry(TABLE_RADIUS, 96).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uCount: { value: 0 },
          uPosition: { value: vectors() },
          uMoment: { value: vectors() },
          uBackground: { value: new THREE.Vector3() },
          uStops: { value: STOPS.map((c) => new THREE.Color(c)) },
          uNorth: { value: NORTH },
          uSouth: { value: SOUTH },
          uOpacity: { value: 0.75 },
          uNeedles: { value: 1 },
        },
      }),
    );
  }

  update(sources: FieldSources, height: number, needles: boolean): void {
    const { uCount, uPosition, uMoment, uBackground, uNeedles } = this.mesh.material.uniforms;
    uCount!.value = Math.min(sources.count, MAX_DIPOLES);
    (uBackground!.value as THREE.Vector3).copy(sources.background);
    uNeedles!.value = needles ? 1 : 0;
    for (let i = 0; i < uCount!.value; i++) {
      (uPosition!.value[i] as THREE.Vector3).fromArray(sources.position, i * 3);
      (uMoment!.value[i] as THREE.Vector3).fromArray(sources.moment, i * 3);
    }
    // Just above the table, so that it does not flicker against it.
    this.mesh.position.y = Math.max(height, 0.0004);
  }
}
