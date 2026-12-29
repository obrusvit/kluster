import { areaFromStroke, circleArea, contains, type Area } from './area';
import {
  DEFAULT_AREA_DIAMETER,
  DEFAULT_EARTH,
  DEFAULT_MAGNET,
  DEFAULT_SURFACE,
  MAX_MAGNETS,
} from './config';
import { Demo } from './demo';
import type { Body } from './physics/body';
import { earthField } from './physics/earth';
import { fieldSources } from './physics/magnetics';
import { TIME_STEP, World } from './physics/world';
import { spokeStrategy } from './strategy';
import { Compass } from './ui/compass';
import { Hand } from './ui/hand';
import { createPanel, type SimSettings, type ViewSettings } from './ui/panel';
import { renderHelp, renderReadout } from './ui/readout';
import { FieldLines } from './view/fieldLines';
import { FieldPlane, VIEW_ORDER, legendGradient } from './view/fieldPlane';
import { ForceArrows } from './view/forceArrows';
import { MagnetMeshes } from './view/magnetMeshes';
import { SlotMarkers } from './view/slotMarkers';
import { Stage } from './view/stage';

const SPAWN_HEIGHT = 0.05;
/** Physics budget per frame. Beyond it the simulation slows down instead of stalling the page. */
const FRAME_BUDGET_MS = 20;

const byId = (id: string) => document.getElementById(id)!;
const notice = byId('notice');

const view: ViewSettings = {
  field: true,
  heatmap: true,
  needles: true,
  sliceHeight: 0,
  lines: true,
  linesPerMagnet: 20,
  net: true,
  pairs: true,
  torque: false,
};
const sim: SimSettings = { paused: false, speed: 1, showSlots: false };

const world = new World({ ...DEFAULT_MAGNET }, { ...DEFAULT_SURFACE });
const earth = { ...DEFAULT_EARTH };
world.earthField = earthField(earth);
const compass = new Compass(byId('compass'));
const stage = new Stage(byId('scene') as HTMLCanvasElement);
const meshes = new MagnetMeshes();
const lines = new FieldLines();
const plane = new FieldPlane();
const arrows = new ForceArrows();
const markers = new SlotMarkers();
stage.scene.add(meshes.group, plane.mesh, lines.object, arrows.group, markers.group);

let area: Area = [];
/** Last circle chosen; the placement strategy is defined for circles only. */
let circleDiameter = DEFAULT_AREA_DIAMETER;
let demo: Demo | null = null;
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

function clearTable(): void {
  stopDemo();
  hand.release();
  hand.hovered = null;
  world.clear();
  panel.setAreaLocked(false);
}

function setCircle(diameter: number): void {
  stopDrawing();
  circleDiameter = diameter;
  setArea(circleArea(diameter));
  updateSlots();
}

function updateSlots(): void {
  if (!sim.showSlots) markers.clear();
  else markers.show(spokeStrategy(circleDiameter), world.spec.length / 2, world.spec.diameter / 2);
}

function playStrategy(): void {
  clearTable();
  sim.showSlots = true;
  sim.paused = false;
  setCircle(circleDiameter);
  panel.refresh();
  panel.setAreaLocked(true);
  // Look down on the ring steeply enough to see all of it.
  stage.lookFrom(circleDiameter * 1.95 + 0.1);
  demo = new Demo(world, spokeStrategy(circleDiameter));
}

/** Also called when the user takes over. */
function stopDemo(): void {
  if (!demo) return;
  demo.stop();
  demo = null;
  notify('');
}

function describeDemo(d: Demo): string {
  const total = d.slots.length;
  if (d.status === 'done') return `All ${total} magnets placed, none touching.`;
  if (d.status === 'snapped') {
    return `Magnets snapped together at number ${d.index + 1}. This strategy is tuned for the default settings.`;
  }
  const step = `${d.index + 1} of ${total}: `;
  if (d.slot?.kind === 'centre') return `${step}the last one goes in the centre, one pole up.`;
  if (d.index === 0) return `${step}on the rim, tip towards the centre, poles sideways.`;
  if (d.index === 1) return `${step}opposite side, poles the same way round.`;
  return `${step}middle of the largest gap, red side facing a blue side.`;
}

function addMagnet(): void {
  stopDemo();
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
  stopDemo();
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
    sim.showSlots = false;
    updateSlots();
    panel.refresh();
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

const panel = createPanel(world.spec, world.surface, earth, view, sim, DEFAULT_AREA_DIAMETER, {
  addMagnet,
  clear: clearTable,
  setCircle: (diameter) => {
    notify('');
    setCircle(diameter);
  },
  drawArea,
  playStrategy,
  slotsToggled: () => {
    // Slots belong to a circle, so replace a hand-drawn area while that is still allowed.
    if (sim.showSlots && world.bodies.length === 0) setCircle(circleDiameter);
    else updateSlots();
  },
  earthChanged: () => {
    world.earthField = earthField(earth);
  },
  specChanged: () => {
    world.applySpec();
    updateSlots();
  },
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
    .join() +
  view.linesPerMagnet +
  JSON.stringify(world.earthField);

let last = performance.now();
let backlog = 0;
let achieved = 1;
let lastReadout = 0;
let drawnKey = '';

function frame(now: number): void {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (hand.held) stopDemo();
  hand.update(dt);

  if (sim.paused) {
    world.updateMagnetics();
  } else {
    backlog += dt * sim.speed;
    const wanted = backlog;
    const deadline = performance.now() + FRAME_BUDGET_MS;
    while (backlog >= TIME_STEP && performance.now() < deadline) {
      demo?.step(TIME_STEP);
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

  if (demo) {
    notify(describeDemo(demo));
    if (demo.status !== 'placing') demo = null;
  }

  meshes.update(world.bodies, world.spec.magnetization, hand.held ?? hand.hovered, isOutside);
  const sources = fieldSources(world.bodies, VIEW_ORDER, world.earthField);
  plane.mesh.visible = view.field && view.heatmap;
  byId('legend').hidden = !plane.mesh.visible;
  plane.update(sources, view.sliceHeight, view.needles);
  lines.object.visible = view.field && view.lines;
  if (lines.object.visible) {
    const key = fieldKey();
    if (key !== drawnKey) lines.update(world.bodies, sources, view.linesPerMagnet);
    drawnKey = key;
  }
  arrows.update(world, view);
  compass.update(earth, stage.controls.getAzimuthalAngle(), stage.controls.getPolarAngle());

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
