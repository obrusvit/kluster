import * as THREE from 'three';
import type { Body } from '../physics/body';

/** Pole colours shared with the field lines and needles: red is north. */
export const NORTH = new THREE.Color(0xe5484d);
export const SOUTH = new THREE.Color(0x3b82f6);

/** Unit sphere coloured by pole; direction is the magnetization in local coordinates. */
function poleGeometry(direction: THREE.Vector3): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(1, 64, 48);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  const neutral = new THREE.Color(0x1b1d22);
  for (let i = 0; i < position.count; i++) {
    const pole = p.fromBufferAttribute(position, i).dot(direction);
    c.copy(neutral).lerp(
      pole > 0 ? NORTH : SOUTH,
      THREE.MathUtils.smoothstep(Math.abs(pole), 0.03, 0.3),
    );
    c.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

export class MagnetMeshes {
  readonly group = new THREE.Group();
  private readonly meshes = new Map<
    Body,
    THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  >();
  private readonly geometries = {
    across: poleGeometry(new THREE.Vector3(0, 1, 0)),
    along: poleGeometry(new THREE.Vector3(1, 0, 0)),
  };

  update(
    bodies: readonly Body[],
    magnetization: 'across' | 'along',
    highlight: Body | null,
    isOutside: (body: Body) => boolean,
  ): void {
    for (const [body, mesh] of this.meshes) {
      if (bodies.includes(body)) continue;
      this.group.remove(mesh);
      mesh.material.dispose();
      this.meshes.delete(body);
    }
    for (const body of bodies) {
      let mesh = this.meshes.get(body);
      if (!mesh) {
        const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25 });
        mesh = new THREE.Mesh(this.geometries.across, material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.body = body;
        this.meshes.set(body, mesh);
        this.group.add(mesh);
      }
      mesh.geometry = this.geometries[magnetization];
      mesh.position.copy(body.pos);
      mesh.quaternion.copy(body.rot);
      mesh.scale.set(body.a, body.b, body.b);
      if (body === highlight) mesh.material.emissive.setHex(0x303030);
      else mesh.material.emissive.setHex(isOutside(body) ? 0x5a3a00 : 0);
    }
  }

  pick(raycaster: THREE.Raycaster): Body | null {
    const hit = raycaster.intersectObjects(this.group.children, false)[0];
    return (hit?.object.userData.body as Body | undefined) ?? null;
  }
}
