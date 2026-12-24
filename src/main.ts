import { areaFromStroke, circleArea, contains, type Area } from './area';
import { DEFAULT_AREA_DIAMETER, DEFAULT_MAGNET, DEFAULT_SURFACE, MAX_MAGNETS } from './config';
import type { Body } from './physics/body';
import { fieldSources } from './physics/magnetics';
import { TIME_STEP, World } from './physics/world';
import { Hand } from './ui/hand';
import { createPanel, type SimSettings, type ViewSettings } from './ui/panel';
import { renderHelp, renderReadout } from './ui/readout';
import { FieldLines } from './view/fieldLines';
import { FieldPlane, VIEW_ORDER, legendGradient } from './view/fieldPlane';
import { ForceArrows } from './view/forceArrows';
import { MagnetMeshes } from './view/magnetMeshes';
import { Stage } from './view/stage';

const SPAWN_HEIGHT = 0.05;
/** Physics budget per frame. Beyond it the simulation slows down instead of stalling the page. */
const FRAME_BUDGET_MS = 20;

const byId = (id: string) => document.getElementById(id)!;
const notice = byId('notice');

const view: ViewSettings = {
  heatmap: true,
  needles: true,
  sliceHeight: 0,
  lines: true,
  linesPerMagnet: 20,
  net: true,
  pairs: true,
  torque: false,
};
const sim: SimSettings = { paused: false, speed: 1 };

const world = new World({ ...DEFAULT_MAGNET }, { ...DEFAULT_SURFACE });
const stage = new Stage(byId('scene') as HTMLCanvasElement);
const meshes = new MagnetMeshes();
const lines = new FieldLines();
const plane = new FieldPlane();
const arrows = new ForceArrows();
stage.scene.add(meshes.group, plane.mesh, lines.object, arrows.group);

let area: Area = [];
function setArea(next: Area): void {
  area = next;
  stage.setArea(area);
}
setArea(circleArea(DEFAULT_AREA_DIAMETER));

let noticeTimer = 0;
function notify(text: string, ms = 0): void {
  clearTimeout(noticeTimer);
  notice.textContent = text;
  if (ms) noticeTimer = window.setTimeout(() => (notice.textContent = ''), ms);
}

function addMagnet(): void {
  if (world.bodies.length >= MAX_MAGNETS) {
    notify(`All ${MAX_MAGNETS} magnets are on the table.`, 2500);
    return;
  }
  stopDrawing();
  hand.release();
  const hit = hand.pointOnPlane(SPAWN_HEIGHT);
  const r = hit ? Math.hypot(hit.x, hit.z) : 0;
  const s = r > 0.4 ? 0.4 / r : 1;
  const body = world.addBody({ x: (hit?.x ?? 0) * s, y: SPAWN_HEIGHT, z: (hit?.z ?? 0) * s });
  hand.take(body, SPAWN_HEIGHT);
  panel.setAreaLocked(true);
  notify('');
}

function removeMagnet(body: Body): void {
  if (hand.held === body) hand.release();
  if (hand.hovered === body) hand.hovered = null;
  world.removeBody(body);
  panel.setAreaLocked(world.bodies.length > 0);
}

function stopDrawing(): void {
  hand.onStroke = null;
  stage.setStroke([]);
}

function drawArea(): void {
  notify('Drag on the table to draw the playing area.');
  hand.onStroke = (points, done) => {
    if (!done) {
      stage.setStroke(points);
      return;
    }
    const drawn = areaFromStroke(points);
    stage.setStroke([]);
    if (!drawn) {
      notify('That area is too small. Drag a larger loop.');
      return;
    }
    setArea(drawn);
    stopDrawing();
    notify('Press N to take the first magnet.');
  };
}

const hand = new Hand(stage, meshes, {
  add: addMagnet,
  remove: removeMagnet,
  togglePause: () => {
    sim.paused = !sim.paused;
    panel.refresh();
  },
});

const panel = createPanel(world.spec, world.surface, view, sim, DEFAULT_AREA_DIAMETER, {
  addMagnet,
  clear: () => {
    hand.release();
    hand.hovered = null;
    world.clear();
    panel.setAreaLocked(false);
  },
  setCircle: (diameter) => {
    stopDrawing();
    notify('');
    setArea(circleArea(diameter));
  },
  drawArea,
  specChanged: () => world.applySpec(),
});

renderHelp(byId('help'));
byId('legend-bar').style.background = legendGradient;
notify('Set the playing area on the right, then press N to take the first magnet.');

const isOutside = (body: Body) => body !== hand.held && !contains(area, body.pos);

/** Changes whenever the field picture has to be redrawn. */
const fieldKey = () =>
  world.bodies
    .map((b) => [b.pos.x, b.pos.y, b.pos.z, b.moment.x, b.moment.y, b.moment.z, b.a, b.b])
    .flat()
    .map((v) => v.toFixed(4))
    .join() + view.linesPerMagnet;

let last = performance.now();
let backlog = 0;
let achieved = 1;
let lastReadout = 0;
let drawnKey = '';

function frame(now: number): void {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  hand.update(dt);

  if (sim.paused) {
    world.updateMagnetics();
  } else {
    backlog += dt * sim.speed;
    const wanted = backlog;
    const deadline = performance.now() + FRAME_BUDGET_MS;
    while (backlog >= TIME_STEP && performance.now() < deadline) {
      world.step();
      backlog -= TIME_STEP;
    }
    if (backlog >= TIME_STEP) {
      achieved += 0.1 * ((wanted - backlog) / wanted - achieved);
      backlog = 0;
    } else {
      achieved += 0.1 * (1 - achieved);
    }
    // Magnets that rolled off the table.
    for (const body of world.bodies.filter((b) => b.pos.y < -1)) {
      removeMagnet(body);
      notify('A magnet fell off the table. Press N to take it again.', 3000);
    }
  }

  meshes.update(world.bodies, world.spec.magnetization, hand.held ?? hand.hovered, isOutside);
  const sources = fieldSources(world.bodies, VIEW_ORDER);
  plane.mesh.visible = view.heatmap;
  plane.update(sources, view.sliceHeight, view.needles);
  lines.object.visible = view.lines;
  if (view.lines) {
    const key = fieldKey();
    if (key !== drawnKey) lines.update(world.bodies, sources, view.linesPerMagnet);
    drawnKey = key;
  }
  arrows.update(world, view);

  if (now - lastReadout > 100) {
    lastReadout = now;
    renderReadout(byId('readout'), {
      world,
      selected: hand.held ?? hand.hovered,
      held: hand.held !== null,
      height: hand.height,
      outside: world.bodies.filter(isOutside).length,
      speed: achieved,
    });
  }
  stage.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// For experimenting from the browser console, and for automated browser checks.
Object.assign(window, { kluster: { world, hand, stage } });
