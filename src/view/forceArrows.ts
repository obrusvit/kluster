import * as THREE from 'three';
import type { Body } from '../physics/body';
import { scale, type Vec3 } from '../physics/math';
import type { World } from '../physics/world';

export const FORCE_COLORS = { net: 0xffd43b, attract: 0x51cf66, repel: 0xff6bd6, torque: 0x9775fa };

const shaft = new THREE.CylinderGeometry(1, 1, 1, 10).translate(0, 0.5, 0);
const head = new THREE.ConeGeometry(1, 1, 14).translate(0, 0.5, 0);
const Y = new THREE.Vector3(0, 1, 0);

/** Arrow with constant thickness, drawn on top of everything. */
class Arrow extends THREE.Group {
  private readonly shaft: THREE.Mesh;
  private readonly head: THREE.Mesh;

  constructor(
    material: THREE.Material,
    private readonly thickness: number,
  ) {
    super();
    this.shaft = new THREE.Mesh(shaft, material);
    this.head = new THREE.Mesh(head, material);
    this.shaft.renderOrder = this.head.renderOrder = 10;
    this.add(this.shaft, this.head);
  }

  set(origin: Vec3, vector: Vec3, length: number): void {
    const headLength = Math.min(this.thickness * 7, length * 0.5);
    this.position.copy(origin);
    this.quaternion.setFromUnitVectors(Y, new THREE.Vector3().copy(vector).normalize());
    this.shaft.scale.set(this.thickness, length - headLength, this.thickness);
    this.head.scale.set(this.thickness * 2.8, headLength, this.thickness * 2.8);
    this.head.position.y = length - headLength;
  }
}

class ArrowPool {
  readonly group = new THREE.Group();
  private used = 0;
  private readonly material: THREE.Material;

  constructor(
    color: number,
    private readonly thickness: number,
  ) {
    this.material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });
  }

  begin(): void {
    this.used = 0;
  }

  draw(origin: Vec3, vector: Vec3, length: number): void {
    let arrow = this.group.children[this.used] as Arrow | undefined;
    if (!arrow) {
      arrow = new Arrow(this.material, this.thickness);
      this.group.add(arrow);
    }
    arrow.visible = true;
    arrow.set(origin, vector, length);
    this.used++;
  }

  end(): void {
    this.group.children.forEach((child, i) => (child.visible = i < this.used));
  }
}

/** Forces span 1 mN to 20 N, so arrow length grows logarithmically. */
const arrowLength = (value: number, unit: number) => 0.016 * Math.asinh(value / unit);

export interface ForceOptions {
  net: boolean;
  pairs: boolean;
  torque: boolean;
}

/** Magnetic forces: net per magnet, contribution of each other magnet, and torque. */
export class ForceArrows {
  readonly group = new THREE.Group();
  private readonly net = new ArrowPool(FORCE_COLORS.net, 0.0013);
  private readonly attract = new ArrowPool(FORCE_COLORS.attract, 0.0007);
  private readonly repel = new ArrowPool(FORCE_COLORS.repel, 0.0007);
  private readonly torque = new ArrowPool(FORCE_COLORS.torque, 0.001);
  private readonly pools = [this.attract, this.repel, this.net, this.torque];

  constructor() {
    for (const pool of this.pools) this.group.add(pool.group);
  }

  update(world: World, options: ForceOptions): void {
    for (const pool of this.pools) pool.begin();
    if (options.pairs) {
      for (const { a, b, force, attraction } of world.pairForces) {
        const pool = attraction > 0 ? this.attract : this.repel;
        this.drawForce(pool, b, force, 0.002);
        this.drawForce(pool, a, scale(force, -1), 0.002);
      }
    }
    for (const body of world.bodies) {
      if (options.net) this.drawForce(this.net, body, body.magneticForce, 0.001);
      if (options.torque) {
        const size = Math.hypot(
          body.magneticTorque.x,
          body.magneticTorque.y,
          body.magneticTorque.z,
        );
        if (size > 2e-5) this.torque.draw(body.pos, body.magneticTorque, arrowLength(size, 2e-4));
      }
    }
    for (const pool of this.pools) pool.end();
  }

  private drawForce(pool: ArrowPool, body: Body, force: Vec3, threshold: number): void {
    const size = Math.hypot(force.x, force.y, force.z);
    if (size > threshold) pool.draw(body.pos, force, arrowLength(size, 0.01));
  }
}
