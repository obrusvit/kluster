import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Area } from '../area';
import { TABLE_RADIUS } from '../config';

const ROPE_RADIUS = 0.0015;

/** Renderer, camera, lights, table and rope. */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.01, 10);
  readonly renderer: THREE.WebGLRenderer;
  readonly controls: OrbitControls;
  private readonly rope: THREE.Mesh;
  private readonly stroke: THREE.Line;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.scene.background = new THREE.Color(0x14161a);

    this.camera.position.set(0, 0.34, 0.42);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.minDistance = 0.08;
    this.controls.maxDistance = 2;
    this.controls.maxPolarAngle = Math.PI * 0.495;

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x404858, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(0.25, 0.9, 0.35);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 4;
    sun.shadow.bias = -0.0005;
    Object.assign(sun.shadow.camera, { left: -0.6, right: 0.6, top: 0.6, bottom: -0.6 });
    sun.shadow.camera.near = 0.1;
    sun.shadow.camera.far = 2;
    this.scene.add(sun);

    const table = new THREE.Mesh(
      new THREE.CylinderGeometry(TABLE_RADIUS, TABLE_RADIUS, 0.02, 128),
      new THREE.MeshStandardMaterial({ color: 0x343a44, roughness: 0.95 }),
    );
    table.position.y = -0.01;
    table.receiveShadow = true;
    this.scene.add(table);

    this.rope = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshStandardMaterial({ color: 0xf2a33c, roughness: 0.8 }),
    );
    this.rope.castShadow = true;
    this.stroke = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xf2a33c }),
    );
    this.stroke.frustumCulled = false;
    this.scene.add(this.rope, this.stroke);

    addEventListener('resize', () => this.resize());
    this.resize();
  }

  setArea(area: Area): void {
    const curve = new THREE.CatmullRomCurve3(
      area.map((p) => new THREE.Vector3(p.x, ROPE_RADIUS, p.z)),
      true,
    );
    this.rope.geometry.dispose();
    this.rope.geometry = new THREE.TubeGeometry(curve, area.length * 3, ROPE_RADIUS, 8, true);
  }

  /** Preview of an area being drawn; hides the current rope while non-empty. */
  setStroke(points: Area): void {
    this.rope.visible = points.length === 0;
    this.stroke.geometry.dispose();
    this.stroke.geometry = new THREE.BufferGeometry().setFromPoints(
      points.map((p) => new THREE.Vector3(p.x, 0.002, p.z)),
    );
  }

  /** Move the camera to a steep view of the table centre from the given distance, m. */
  lookFrom(distance: number): void {
    const elevation = THREE.MathUtils.degToRad(62);
    this.controls.target.set(0, 0, 0);
    this.camera.position.set(0, distance * Math.sin(elevation), distance * Math.cos(elevation));
  }

  render(): void {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
