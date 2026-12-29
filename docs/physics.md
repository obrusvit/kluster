# Physics

How the simulator computes what the magnets do. Everything is in SI units, with `y` pointing up and the
table surface at `y = 0`. Numbers refer to the default magnet unless stated otherwise.

## 1. The magnet

A magnet is a rigid prolate spheroid: an ellipsoid with one long half-axis `a` and two equal short
half-axes `b`. By default a = 30 mm, b = 9 mm, mass M = 50 g.

Its strength is given by the remanence $B_r$, the flux density that remains in the material after it was
magnetized. We assume the magnetization is uniform and permanent, so the total magnetic moment is

```math
m = \frac{B_r V}{\mu_0}, \qquad V = \tfrac{4}{3}\pi a b^2
```

With $B_r$ = 0.36 T this gives m ≈ 2.92 A·m². Typical remanences are 0.2–0.4 T for ferrite and
1.0–1.4 T for neodymium. Force grows with $m^2$, so doubling $B_r$ makes the forces four times larger.

The moment points across the short axis by default, putting the poles on the long sides. It can also be set
to point lengthwise.

The moments of inertia of the solid spheroid are $\tfrac{2}{5}Mb^2$ about the long axis and
$\tfrac{1}{5}M(a^2+b^2)$ about the others. The first is six times smaller, which is why the magnets roll
so readily.

## 2. The magnetic field

### Why not a point dipole

The simplest model treats a magnet as a point dipole at its centre. That is right far away, but these
magnets are 60 mm long and interact while touching. The error of the point dipole force, compared with the
converged result, for two parallel magnets whose moments point from one centre to the other:

| Centre distance | Force   | Point dipole error |
| --------------- | ------- | ------------------ |
| 18 mm (contact) | 12.95 N | 280 %              |
| 40 mm           | 1.10 N  | 81 %               |
| 80 mm           | 101 mN  | 24 %               |
| 200 mm          | 3.1 mN  | 4 %                |

### The exact field

The ends of a spheroid's _focal segment_ lie on the long axis at distance $c = \sqrt{a^2 - b^2}$ from the
centre (28.6 mm here). A classical result of potential theory says that outside a homogeneous prolate
spheroid, its potential equals that of a line on the focal segment with density

```math
w(s) = \frac{3}{4c}\left(1 - \frac{s^2}{c^2}\right), \qquad -c \le s \le c
```

The magnetic potential of a uniformly magnetized body is a directional derivative of that same potential
(Poisson's relation). So the external field is exactly that of point dipoles spread along the focal segment
with weight $w$:

```math
\mathbf B(\mathbf p) = \frac{\mu_0}{4\pi}\int_{-c}^{c} w(s)
\left[\frac{3(\mathbf m\cdot\mathbf r)\,\mathbf r}{r^5} - \frac{\mathbf m}{r^3}\right] ds,
\qquad \mathbf r = \mathbf p - (\mathbf x + s\,\mathbf u)
```

where $\mathbf x$ is the centre and $\mathbf u$ the unit vector along the long axis. For a sphere, c = 0 and
this reduces to the ordinary point dipole.

## 3. Force and torque between two magnets

The energy of magnet B in the field of magnet A is the integral of $-\mathbf M\cdot\mathbf B_A$ over B's
volume. Inside B, each component of $\mathbf B_A$ is a harmonic function, because its sources are all
inside A. The average of a harmonic function over a spheroid equals its average over the focal segment with
the same weight $w$. The volume integral therefore also collapses to a line, and the interaction is a double
integral over the two focal segments:

```math
U = \int\!\!\int w_A(s)\,w_B(t)\;U_{dd}(\mathbf r_{st})\;ds\,dt
```

$U_{dd}$ is the point dipole energy and $\mathbf r_{st}$ runs from a point on A's segment to one on B's.
The force between each pair of points is

```math
\mathbf F = \frac{3\mu_0}{4\pi r^5}\left[(\mathbf m_A\cdot\mathbf r)\,\mathbf m_B +
(\mathbf m_B\cdot\mathbf r)\,\mathbf m_A + (\mathbf m_A\cdot\mathbf m_B)\,\mathbf r -
\frac{5(\mathbf m_A\cdot\mathbf r)(\mathbf m_B\cdot\mathbf r)}{r^2}\,\mathbf r\right]
```

The torque about B's centre has two parts: the field twisting the dipole, and the force acting away from
the centre.

```math
\boldsymbol\tau_B = \mathbf m_B\times\mathbf B_A + t\,\mathbf u_B\times\mathbf F
```

Magnet A feels the opposite force, and its torque is computed the same way. Momentum and angular momentum are
conserved by construction.

### Numerical evaluation

The integrals use Gauss-Jacobi quadrature, whose nodes are chosen for the weight $1 - s^2/c^2$. It converges
exponentially, so a few nodes suffice. Closer magnets get more:

| Centre distance / c | Distance (default) | Nodes per magnet | Largest force error seen |
| ------------------- | ------------------ | ---------------- | ------------------------ |
| above 8             | > 229 mm           | 2                | < 0.1 %                  |
| 4 to 8              | 115–229 mm         | 3                | < 0.1 %                  |
| 2.6 to 4            | 74–115 mm          | 5                | < 0.1 %, from 80 mm up   |
| below 2.6           | < 74 mm            | 9                | 0.6 %, tips touching     |

The errors come from a set of sampled poses, not a proven bound. Much more elongated magnets than the default
would need more nodes at contact.

All pairs interact: 66 pairs for 12 magnets. Because each magnetization is fixed, pair forces simply add up
and there is no many-body correction to solve for.

### Earth's field

Earth's field $\mathbf B_E$ is uniform across a table. A uniform field exerts a torque but no net force:

```math
\boldsymbol\tau = \mathbf m\times\mathbf B_E, \qquad U = -\mathbf m\cdot\mathbf B_E
```

The default is 49 µT, pointing north and 66° below the horizontal, which is typical of central Europe. That gives
at most 0.14 mN·m on a default magnet, about half of the 0.3 mN·m that starts a roll. A lone magnet
therefore stays put, but Earth's field shifts slightly when it gives way to its neighbours. With the rolling
resistance near zero, or the strength turned up, the magnet rolls until its red side faces along the field.
Real values range from about 25 to 65 µT; the slider goes further to exaggerate the effect.

## 4. Contacts

### Finding them

The lowest point of a spheroid above the table has a closed formula. For two magnets, the solver looks for the
direction along which their tangent planes are furthest apart. That separation is the signed distance, and
a Newton iteration finds it in a few steps, starting from the previous contact normal.

### Resolving them

Contacts are solved with sequential impulses. Each contact has:

- **A normal impulse** that prevents overlap and can only push.
- **Coulomb friction**, at most µ times the normal force.
- **Rolling resistance**, a torque that opposes rolling and spinning and is at most δ times the normal force.
  The length δ is the lever arm set in the panel in millimetres.
- **Restitution** of 0.3 for impacts faster than 0.05 m/s.

Eight iterations are run per step, starting from the previous step's impulses. After positions are updated,
four more iterations remove the velocity that was only added to correct overlap. Without this pass resting
clusters jitter.

| Contact          | Friction µ | Rolling resistance δ | Viscous drag |
| ---------------- | ---------- | -------------------- | ------------ |
| Magnet on table  | 0.35       | 0.6 mm               | 1 /s         |
| Magnet on magnet | 0.2        | 0.05 mm              | none         |

The table row is adjustable in the panel. Viscous drag slows a magnet in proportion to its speed. A weak air
drag of 0.05 /s always applies.

### When does a resting magnet start to move?

Magnets usually roll or turn before they slide. Rough estimates for the defaults with one other magnet:

- **Sliding** needs a force above $\mu M g$ ≈ 0.17 N, reached at about 70 mm when the poles face each other.
- **Rolling** needs a torque above $\delta M g$ ≈ 0.3 mN·m, reached at roughly 140–180 mm depending on
  orientation.

So a magnet can start to twitch at about twice the distance at which it starts to slide.

## 5. Motion

Each step of 1/1200 s does the following:

1. Compute magnetic forces and torques for all pairs, and the torque from Earth's field.
2. Update velocities from magnetism, gravity and drag.
3. Find contacts and solve them together with the hand.
4. Move and rotate the magnets.
5. Run the relaxation pass and apply restitution.

This is semi-implicit Euler integration. Rotation conserves angular momentum rather than angular velocity,
which gives a tumbling magnet the correct precession.

The step is fixed, so the frame rate does not affect the physics. If the computer cannot keep up, the
simulation runs slower instead of taking larger steps.

## 6. The hand

A held magnet is not simply placed at the cursor. A servo drives it to the target position and
orientation, limited to 60 N, 2 N·m, 2 m/s and 20 rad/s. It still feels the other magnets, pushes them, and
can carry magnets that stick to it. On release the servo is switched off and the magnet falls.

## 7. What you see

- **Field lines** follow $\mathbf B$ from the north side (red) to the south side (blue). Their density is
  not an exact measure of field strength; use the slice for that.
- **Field slice** shows $|\mathbf B|$ on a logarithmic scale. The needles show the horizontal direction and
  shorten where the field is mostly vertical.
- **Earth's field** is included in the lines and the slice. It dominates beyond roughly 20 cm from a lone magnet,
  where the needles turn north like ordinary compasses.
- **The compass** lies parallel to the table and turns with the camera. Its red end points to magnetic north.
- **Force arrows** show magnetic forces only, not gravity or contact forces. Their length is logarithmic.
  A magnet in a resting cluster can have a long arrow, because contact forces balance it.

The drawing uses 5 nodes per magnet at every distance, so it is slightly less accurate than the forces right
at a magnet's surface.

## 8. What is left out

| Effect                                    | Consequence                                                    |
| ----------------------------------------- | -------------------------------------------------------------- |
| Magnets changing each other's strength    | Small for ferrite, whose recoil permeability is about 1.05–1.1 |
| Demagnetization by strong opposing fields | Magnets never weaken                                           |
| The rope as an obstacle                   | Magnets roll over it freely                                    |
| Flexible or uneven surface                | Covered only by the rolling resistance                         |
| Shape other than a spheroid               | The exact field solution holds only for spheroids              |

The largest uncertainty is not the model but its inputs. The magnet's size, mass and remanence are estimates,
and the friction, rolling and restitution values are plausible guesses, not measurements.

## 9. How it is checked

The tests in `tests/` verify that:

- the field matches brute-force integration over the magnet's volume,
- a sphere gives the textbook dipole field and the surface value $\tfrac{2}{3}B_r$,
- force and torque equal the numerical gradient of the energy,
- Earth's field turns a free-rolling magnet towards it, and its torque matches the energy gradient,
- angular momentum is conserved in pair interactions,
- contact distances match a brute-force search over 200 random poses, skipping deep overlaps,
- 12 magnets snapping together never gain total energy,
- a hand lifting two magnets carries the weight of both on average.

These confirm that the equations are solved correctly. They do not replace a comparison with the real game.

## Where to find it in the code

| Topic                       | File                       |
| --------------------------- | -------------------------- |
| Field, force, torque        | `src/physics/magnetics.ts` |
| Earth's field               | `src/physics/earth.ts`     |
| Magnet shape and inertia    | `src/physics/body.ts`      |
| Contact detection           | `src/physics/collision.ts` |
| Solver, time stepping, hand | `src/physics/world.ts`     |
| Default parameters          | `src/config.ts`            |
