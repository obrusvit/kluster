# Kluster magnet simulator

A real-time 3D simulation of the magnets in the [Kluster Duo](https://rulespal.com/kluster-duo/rulebook)
board game. It covers the physics only: no turns, players or scoring.

![A resting magnet jumping towards one held above the table, with field lines and forces](docs/kluster-pole.jpg)

## Running

Needs Node 20.19 or newer and a browser with WebGL 2.

```sh
npm install
npm run dev      # development server
npm run check    # formatting, lint, types and tests
npm run build    # static site in dist/
```

Choose the playing area first (a circle, or drawn freehand). It locks once the first magnet is in play.
Press `N` to take a magnet; the controls are listed on screen.

## Placement strategy

`Best placement strategy` in the panel marks numbered slots on the table and places the magnets one by one,
with the physics running. All 12 fit in the default 300 mm circle:

![All 12 magnets placed in the circle without touching](docs/kluster-strategie.jpg)

1. Lay magnets around the rim like spokes, long axis towards the centre.
2. Turn the poles sideways, all the same way round, so red faces blue between neighbours.
3. Keep neighbours at least 80 mm apart, centre to centre.
4. Start on opposite sides, then keep filling the middle of the largest gap.
5. Put the last one in the centre with a pole facing up.

This is the best layout found by simulation, not a proven optimum. It assumes a magnet is inside the area when
its centre is, and it is tuned for the default magnet and surface. To practise, show the slots and place the
magnets yourself.

## Physical model

In short; see [docs/physics.md](docs/physics.md) for the full explanation.

**Magnetism.** Magnets are uniformly magnetized prolate spheroids with moment `m = Br·V/µ0`. Outside such
a body the field is exactly that of dipoles spread between its two foci with weight `1 - s²/c²`, and the
force and torque between two magnets are the same integral over both focal segments. This is evaluated by
Gauss-Jacobi quadrature, with more nodes for closer pairs; the error in the tested poses is below 1 %, down
to contact. Every pair interacts; nothing is cut off.

**Earth's field** is uniform, 49 µT dipping 66° by default (central Europe). It turns magnets towards north but
does not pull them. The on-screen compass shows magnetic north as seen from the camera.

**Motion.** Rigid bodies in 3D with a fixed 1/1200 s step and an impulse-based contact solver: gravity,
Coulomb friction, rolling resistance, viscous drag and slightly bouncy collisions.

**The hand** is a servo limited to 60 N and 2 N·m, so magnets pull on it and it cannot crush them.

Simplifications:

- Magnetization is fixed (recoil permeability 1). Ferrite is about 1.05–1.1.
- The rope is only a marker and does not obstruct magnets.
- No eddy currents (ferrite is an insulator).
- Restitution and magnet-to-magnet friction are plausible constants, not measurements.

### Default parameters

The publisher does not state the size, weight or material of the magnets. The defaults assume polished
ferrite "rattlesnake egg" magnets, 60 × 18 mm, 50 g, Br = 0.36 T, magnetized across the short axis. If you
have the game, measure a magnet and adjust the sliders or `src/config.ts`.

## Layout

| Path           | Contents                                                              |
| -------------- | --------------------------------------------------------------------- |
| `src/physics/` | Magnetics, collision detection and solver. No rendering or DOM. SI.   |
| `src/view/`    | Three.js scene, field lines, field slice shader, force arrows.        |
| `src/ui/`      | Mouse and keyboard handling, settings panel, readout.                 |
| `src/area.ts`  | Playing area geometry.                                                |
| `tests/`       | Physics checked against direct integration, energy and momentum laws. |
