# Flocking node

`flocking` is a stateful simulation node that advances a fixed pool of boids under separation, alignment, and cohesion rules, leaving fading brightness trails across the grid.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Grid resolution** (`resolution`) | Integer | `9` | `4` to `20` | Board span is `resolution + 1` per axis (`9` = `10×10`). |
| **Boid count** (`count`) | Integer | `12` | `2` to `60` | Fixed pool size; wired inputs respawn existing boids rather than adding new ones. |
| **Max speed** (`maxSpeed`) | Number | `3` | `0.5` to `10` | Speed cap per boid. |
| **Separation radius** (`separationRadius`) | Number | `1.5` | `0.2` to `6` | Avoidance distance; alignment and cohesion neighbourhoods extend to `3 × separationRadius`. |
| **Separation** (`separationStrength`) | Number | `1.2` | `0` to `5` | Weight of short-range repulsion from nearby boids. |
| **Alignment** (`alignmentStrength`) | Number | `0.6` | `0` to `5` | Weight of velocity matching with neighbours. |
| **Cohesion** (`cohesionStrength`) | Number | `0.4` | `0` to `5` | Weight of steering toward the local neighbour centroid. |
| **Trail decay** (`decay`) | Number | `0.9` | `0.5` to `0.99` | Rate at which deposited brightness fades in the trail buffer. |
| **Wrap edges** (`wrapEdges`) | Toggle | On | On / Off | Toroidal wrapping; exiting one edge reappears on the opposite side. |
| **Seed** (`seed`) | Integer | `0` | `0` to `9999` | Deterministic initial boid placement and headings. |
| **Steps/sec** (`stepsPerSecond`) | Number | `20` | `1` to `60` | Simulation update rate on the fixed `60`-step/s clock. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | `127` usable swatches (`0` disabled) or gradient | Palette mode tints brightness; gradient mode supports **Synced** or **Per-pad** timing with **Stop with pad** or **Play full gradient**. |

## Behaviour

**Separation radius**, **Separation**, **Alignment**, and **Cohesion** balance local steering, while **Max speed** clamps velocity and **Trail decay** fades deposited trails. When **Wrap edges** is On, boids wrap toroidally across grid bounds; when Off, they remain inside the grid. Wiring an input respawns boids at lit cells without growing the pool. Colour and gradient modes follow [Simulations](index.md) (including per-pad hold options).

## Example

Set **Boid count** to `20`, raise **Separation** while lowering **Cohesion** for a looser flock (or raise **Cohesion** to tighten grouping), and wire a **Note** pattern to respawn boids at its lit cells.

## Notes

* **Fixed pool recycling:** Connected inputs do not increase **Boid count**.
* **Neighbourhood reach:** Alignment and cohesion evaluate neighbours out to `3 × separationRadius`.
* **State & resets:** Advances on the simulation clock and resets on recompile or backwards scrubs per [Simulations](index.md).

Return to [Simulations](index.md).