import GUI from 'lil-gui';
import type { MagnetSpec } from '../physics/body';
import type { EarthSpec } from '../physics/earth';
import type { SurfaceSpec } from '../physics/world';

export interface ViewSettings {
  /** Master switch for lines, slice and needles. Display only; the physics is unaffected. */
  field: boolean;
  heatmap: boolean;
  needles: boolean;
  sliceHeight: number;
  lines: boolean;
  linesPerMagnet: number;
  net: boolean;
  pairs: boolean;
  torque: boolean;
}

export interface SimSettings {
  paused: boolean;
  speed: number;
  showSlots: boolean;
}

export interface PanelActions {
  addMagnet(): void;
  clear(): void;
  setCircle(diameter: number): void;
  drawArea(): void;
  playStrategy(): void;
  slotsToggled(): void;
  specChanged(): void;
  earthChanged(): void;
}

export interface Panel {
  /** The area can only be changed while there are no magnets on the table. */
  setAreaLocked(locked: boolean): void;
  refresh(): void;
}

export function createPanel(
  spec: MagnetSpec,
  surface: SurfaceSpec,
  earthSpec: EarthSpec,
  view: ViewSettings,
  sim: SimSettings,
  areaDiameter: number,
  actions: PanelActions,
): Panel {
  const gui = new GUI({ title: 'Kluster simulator' });
  gui.add(actions, 'addMagnet').name('Add magnet (N)');
  gui.add(actions, 'clear').name('Clear table');

  // Everyday units for the sliders; the simulation itself is in SI.
  const ui = {
    length: spec.length * 1000,
    diameter: spec.diameter * 1000,
    mass: spec.mass * 1000,
    earth: earthSpec.strength * 1e6,
    rolling: surface.rollingResistance * 1000,
    area: areaDiameter * 1000,
    slice: view.sliceHeight * 1000,
  };

  const area = gui.addFolder('Playing area (before the first magnet)');
  const areaControls = [
    area
      .add(ui, 'area', 100, 800, 10)
      .name('Circle diameter (mm)')
      .onChange((v: number) => actions.setCircle(v / 1000)),
    area.add(actions, 'drawArea').name('Draw freehand'),
  ];

  const strategy = gui.addFolder('Best placement strategy');
  strategy.add(actions, 'playStrategy').name('Clear table and play');
  strategy
    .add(sim, 'showSlots')
    .name('Show numbered slots')
    .onChange(() => actions.slotsToggled());

  const magnet = gui.addFolder('Magnets');
  const specChange = () => {
    spec.length = Math.max(ui.length, ui.diameter) / 1000;
    spec.diameter = ui.diameter / 1000;
    spec.mass = ui.mass / 1000;
    actions.specChanged();
  };
  magnet.add(ui, 'mass', 5, 200, 1).name('Mass (g)').onChange(specChange);
  magnet.add(spec, 'remanence', 0, 1.4, 0.01).name('Remanence Br (T)').onChange(specChange);
  magnet.add(ui, 'length', 10, 80, 1).name('Length (mm)').onChange(specChange);
  magnet.add(ui, 'diameter', 8, 30, 1).name('Diameter (mm)').onChange(specChange);
  magnet
    .add(spec, 'magnetization', {
      Across: 'across',
      Lengthwise: 'along',
    })
    .name('Magnetized')
    .onChange(specChange);

  const table = gui.addFolder('Surface');
  table.add(surface, 'friction', 0, 1.2, 0.01).name('Sliding friction μ');
  table
    .add(ui, 'rolling', 0, 3, 0.05)
    .name('Rolling resistance (mm)')
    .onChange((v: number) => (surface.rollingResistance = v / 1000));
  table.add(surface, 'drag', 0, 20, 0.1).name('Viscous drag (1/s)');

  const earth = gui.addFolder("Earth's magnetic field");
  const earthChange = () => actions.earthChanged();
  earth.add(earthSpec, 'enabled').name('Enabled').onChange(earthChange);
  // The real field is 25–65 µT; the rest of the range exaggerates it.
  earth
    .add(ui, 'earth', 0, 500, 1)
    .name('Strength (µT)')
    .onChange((v: number) => {
      earthSpec.strength = v / 1e6;
      earthChange();
    });
  earth.add(earthSpec, 'dip', -90, 90, 1).name('Dip below horizontal (°)').onChange(earthChange);
  earth.add(earthSpec, 'north', 0, 359, 1).name('Direction of north (°)').onChange(earthChange);

  const field = gui.addFolder('Magnetic field');
  const showField = field.add(view, 'field').name('Show magnetic field');
  const fieldControls = [
    field.add(view, 'lines').name('Field lines (3D)'),
    field.add(view, 'linesPerMagnet', 4, 40, 1).name('Lines per magnet'),
    field.add(view, 'heatmap').name('Field slice'),
    field.add(view, 'needles').name('Compass needles'),
    field
      .add(ui, 'slice', 0, 200, 1)
      .name('Slice height (mm)')
      .onChange((v: number) => (view.sliceHeight = v / 1000)),
  ];
  showField.onChange((on: boolean) => fieldControls.forEach((c) => c.enable(on)));

  const forces = gui.addFolder('Forces');
  forces.add(view, 'net').name('Net force (yellow)');
  forces.add(view, 'pairs').name('Pairs (green pull, pink push)');
  forces.add(view, 'torque').name('Torque (violet)');

  const time = gui.addFolder('Time');
  time.add(sim, 'paused').name('Pause (P)');
  time.add(sim, 'speed', 0.02, 1, 0.01).name('Speed');

  return {
    setAreaLocked: (locked) => areaControls.forEach((c) => c.enable(!locked)),
    refresh: () => gui.controllersRecursive().forEach((c) => c.updateDisplay()),
  };
}
