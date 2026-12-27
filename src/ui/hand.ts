import * as THREE from 'three';
import { TABLE_RADIUS } from '../config';
import type { Body } from '../physics/body';
import type { MagnetMeshes } from '../view/magnetMeshes';
import type { Stage } from '../view/stage';

const LIFT_SPEED = 0.08;
const TURN_SPEED = 2;
const MAX_HEIGHT = 0.3;
const CLICK_PIXELS = 5;

export interface HandEvents {
  add(): void;
  remove(body: Body): void;
  togglePause(): void;
}

/** Turns mouse and keyboard input into the grip of the held magnet. */
export class Hand {
  held: Body | null = null;
  hovered: Body | null = null;
  /** Clearance between the lowest point of the held magnet and the table, m. */
  height = 0;
  /** When set, dragging on the table draws an area instead of moving anything. */
  onStroke: ((points: { x: number; z: number }[], done: boolean) => void) | null = null;

  private readonly target = new THREE.Vector3();
  private readonly angles = new THREE.Euler(0, 0, 0, 'YZX');
  private readonly pointer = new THREE.Vector2();
  private readonly offset = new THREE.Vector2();
  private readonly raycaster = new THREE.Raycaster();
  private readonly keys = new Set<string>();
  private readonly guide: THREE.Group;
  private press: { x: number; y: number; justGrabbed: boolean } | null = null;
  private stroke: { x: number; z: number }[] | null = null;

  constructor(
    private readonly stage: Stage,
    private readonly meshes: MagnetMeshes,
    private readonly events: HandEvents,
  ) {
    this.guide = makeGuide();
    stage.scene.add(this.guide);
    const { canvas } = stage;
    // Capture phase, so that the camera controls can be disabled before they see the event.
    canvas.addEventListener('pointerdown', (e) => this.onDown(e), { capture: true });
    addEventListener('pointermove', (e) => this.onMove(e));
    addEventListener('pointerup', (e) => this.onUp(e));
    addEventListener('pointercancel', () => this.release());
    canvas.addEventListener('wheel', (e) => this.onWheel(e), { capture: true, passive: false });
    addEventListener('keydown', (e) => this.onKey(e));
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    // Panel buttons and checkboxes keep the focus after a click, which would swallow the shortcuts.
    addEventListener('click', (e) => {
      const control = (e.target as Element).closest('button, input[type=checkbox]');
      if (control instanceof HTMLElement) control.blur();
    });
  }

  /** Take a magnet, keeping its current pose. */
  grab(body: Body): void {
    this.release();
    this.held = body;
    this.target.copy(body.pos);
    this.angles.setFromQuaternion(new THREE.Quaternion().copy(body.rot));
    this.height = Math.max(0, body.pos.y - body.support({ x: 0, y: 1, z: 0 }));
    this.anchor();
    this.stage.controls.enableZoom = false;
  }

  /** Bring a new magnet to the cursor at the given height. */
  take(body: Body, height: number): void {
    this.grab(body);
    this.height = height;
    this.offset.set(0, 0);
    this.follow();
  }

  release(): void {
    if (this.held) this.held.grip = null;
    this.held = null;
    this.press = null;
    this.stage.controls.enableZoom = true;
    this.stage.controls.enabled = true;
  }

  pointOnPlane(y: number): THREE.Vector3 | null {
    this.raycaster.setFromCamera(this.pointer, this.stage.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y);
    return this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
  }

  /** Apply held keys and refresh the grip; call once per frame. */
  update(dt: number): void {
    const body = this.held;
    this.guide.visible = body !== null;
    if (!body) return;
    const axis = (plus: string, minus: string) =>
      Number(this.keys.has(plus)) - Number(this.keys.has(minus));

    this.height = THREE.MathUtils.clamp(
      this.height + axis('ArrowUp', 'ArrowDown') * LIFT_SPEED * dt,
      0,
      MAX_HEIGHT,
    );
    const turn = TURN_SPEED * dt;
    this.angles.y += (axis('ArrowLeft', 'ArrowRight') + axis('KeyQ', 'KeyE')) * turn;
    this.angles.z += axis('KeyW', 'KeyS') * turn;
    this.angles.x += axis('KeyD', 'KeyA') * turn;

    const rot = new THREE.Quaternion().setFromEuler(this.angles);
    const long = new THREE.Vector3(1, 0, 0).applyQuaternion(rot);
    const support = Math.sqrt(body.b ** 2 + (body.a ** 2 - body.b ** 2) * long.y ** 2);
    const y = this.height + support;
    if (Math.abs(y - this.target.y) > 1e-9) {
      // Raising the magnet must not slide it sideways under a resting cursor.
      this.target.y = y;
      this.anchor();
    }
    body.grip = {
      pos: { x: this.target.x, y, z: this.target.z },
      rot: { x: rot.x, y: rot.y, z: rot.z, w: rot.w },
    };
    this.guide.position.set(body.pos.x, 0, body.pos.z);
    this.guide.children[0]!.scale.y = Math.max(body.pos.y, 1e-4);
  }

  private follow(): void {
    const p = this.pointOnPlane(this.target.y);
    if (!p) return;
    const xz = new THREE.Vector2(p.x + this.offset.x, p.z + this.offset.y);
    xz.clampLength(0, TABLE_RADIUS * 0.95);
    this.target.x = xz.x;
    this.target.z = xz.y;
  }

  private anchor(): void {
    const p = this.pointOnPlane(this.target.y);
    if (p) this.offset.set(this.target.x - p.x, this.target.z - p.z);
  }

  private setPointer(e: PointerEvent): void {
    const r = this.stage.canvas.getBoundingClientRect();
    this.pointer.set(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      1 - ((e.clientY - r.top) / r.height) * 2,
    );
  }

  private pick(): Body | null {
    this.raycaster.setFromCamera(this.pointer, this.stage.camera);
    return this.meshes.pick(this.raycaster);
  }

  private onDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    this.setPointer(e);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (this.onStroke) {
      this.stage.controls.enabled = false;
      this.stroke = [];
      return;
    }
    if (this.held) {
      this.press = { x: e.clientX, y: e.clientY, justGrabbed: false };
    } else {
      const body = this.pick();
      if (!body) return;
      this.grab(body);
      this.press = { x: e.clientX, y: e.clientY, justGrabbed: true };
    }
    this.stage.controls.enabled = false;
  }

  private onMove(e: PointerEvent): void {
    this.setPointer(e);
    if (this.stroke) {
      const p = this.pointOnPlane(0);
      if (p) this.stroke.push({ x: p.x, z: p.z });
      this.onStroke?.(this.stroke, false);
    } else if (this.held) {
      // With another button down the user is moving the camera.
      if ((e.buttons & ~1) === 0) this.follow();
      else this.anchor();
    } else {
      this.hovered = e.target === this.stage.canvas && e.buttons === 0 ? this.pick() : null;
      this.stage.canvas.style.cursor = this.onStroke ? 'crosshair' : this.hovered ? 'grab' : '';
    }
  }

  private onUp(e: PointerEvent): void {
    if (e.button !== 0) return;
    if (this.stroke) {
      const stroke = this.stroke;
      this.stroke = null;
      this.stage.controls.enabled = true;
      this.onStroke?.(stroke, true);
      return;
    }
    if (!this.press) return;
    const moved = Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) > CLICK_PIXELS;
    // A click picks up and the next click lets go; a drag lets go when the button is released.
    if (this.press.justGrabbed && !moved) {
      this.press = null;
      this.stage.controls.enabled = true;
    } else {
      this.release();
    }
  }

  private onWheel(e: WheelEvent): void {
    if (!this.held) return;
    e.preventDefault();
    // Browsers report shift + wheel as horizontal scrolling.
    const turn = -Math.sign(e.deltaY || e.deltaX) * (Math.PI / 24);
    if (e.shiftKey) this.angles.x += turn;
    else this.angles.y += turn;
  }

  private onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof HTMLElement && e.target.closest('input, select, button')) return;
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    this.keys.add(e.code);
    if (e.repeat) return;
    if (e.code === 'KeyN') this.events.add();
    if (e.code === 'KeyP') this.events.togglePause();
    if (e.code === 'Space' || e.code === 'Escape') this.release();
    const body = this.held ?? this.hovered;
    if ((e.code === 'Delete' || e.code === 'Backspace') && body) this.events.remove(body);
  }
}

/** Vertical line and ring that show where a hovering magnet is above the table. */
function makeGuide(): THREE.Group {
  const color = 0xffffff;
  const line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 1, 0),
    ]),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.6 }),
  );
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.008, 0.0092, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 }),
  );
  ring.position.y = 0.001;
  const group = new THREE.Group();
  group.add(line, ring);
  group.visible = false;
  return group;
}
