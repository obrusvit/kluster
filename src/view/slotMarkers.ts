import * as THREE from 'three';
import { rimSpacing, type Slot } from '../strategy';
import { NORTH, SOUTH } from './magnetMeshes';

/** Above the field slice, below the magnets. */
const HEIGHT = 0.0008;
const INK = '#ffffff';

/** Numbered outlines on the table showing where and which way round magnets go. */
export class SlotMarkers {
  readonly group = new THREE.Group();

  clear(): void {
    this.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.Line)) return;
      object.geometry.dispose();
      const material = object.material as THREE.MeshBasicMaterial;
      material.map?.dispose();
      material.dispose();
    });
    this.group.clear();
  }

  /** a and b are the half-length and half-width of the magnets. */
  show(slots: readonly Slot[], a: number, b: number): void {
    this.clear();
    slots.forEach((slot, i) => {
      const marker = new THREE.Group();
      marker.position.set(slot.x, HEIGHT, slot.z);
      marker.rotation.y = slot.yaw;
      // Local +z is the north side of a magnet lying with its poles sideways.
      const far = slot.kind === 'centre' ? NORTH : SOUTH;
      marker.add(half(a, b, 0, NORTH), half(a, b, Math.PI, far), outline(a, b));
      this.group.add(marker);

      const label = text(`${i + 1}`, 0.022);
      const radius = Math.hypot(slot.x, slot.z);
      const out = radius > 0 ? (radius + a + 0.014) / radius : 0;
      label.position.set(slot.x * out, HEIGHT, radius > 0 ? slot.z * out : b + 0.014);
      this.group.add(label);
    });
    this.showSpacing(slots.filter((s) => s.kind === 'rim'));
  }

  /** Dimension line between the first slot and its nearest neighbour. */
  private showSpacing(rim: readonly Slot[]): void {
    const [first, ...others] = rim;
    if (!first || others.length < 2) return;
    const distance = (s: Slot) => Math.hypot(s.x - first.x, s.z - first.z);
    const next = others.reduce((p, s) => (distance(s) < distance(p) - 1e-6 ? s : p));
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(first.x, HEIGHT, first.z),
        new THREE.Vector3(next.x, HEIGHT, next.z),
      ]),
      new THREE.LineBasicMaterial({ color: INK }),
    );
    const spacing = rimSpacing(rim.length, Math.hypot(first.x, first.z));
    const label = text(`${Math.round(spacing * 1000)} mm`, 0.014);
    label.position.set((first.x + next.x) * 0.45, HEIGHT, (first.z + next.z) * 0.45);
    this.group.add(line, label);
  }
}

function half(a: number, b: number, start: number, color: THREE.Color): THREE.Mesh {
  // Turning the circle face up maps its +y to -z, so start = 0 needs the lower half to land on +z.
  const geometry = new THREE.CircleGeometry(1, 32, start + Math.PI, Math.PI)
    .scale(a, b, 1)
    .rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 1;
  return mesh;
}

function outline(a: number, b: number): THREE.LineLoop {
  const points = Array.from({ length: 64 }, (_, i) => {
    const t = (2 * Math.PI * i) / 64;
    return new THREE.Vector3(a * Math.cos(t), 0, b * Math.sin(t));
  });
  const line = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color: INK }),
  );
  line.renderOrder = 2;
  return line;
}

/** Text lying flat on the table, readable from the default camera side. */
function text(content: string, height: number): THREE.Mesh {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d')!;
  const font = '600 96px system-ui, sans-serif';
  context.font = font;
  canvas.width = Math.ceil(context.measureText(content).width) + 24;
  canvas.height = 128;
  context.font = font;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineWidth = 16;
  context.lineJoin = 'round';
  context.strokeStyle = '#14161a';
  context.fillStyle = INK;
  context.strokeText(content, canvas.width / 2, 68);
  context.fillText(content, canvas.width / 2, 68);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry((height * canvas.width) / canvas.height, height).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  );
  mesh.renderOrder = 3;
  return mesh;
}
