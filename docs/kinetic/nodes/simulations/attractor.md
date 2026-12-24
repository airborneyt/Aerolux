# Attractor node

`attractor` is a stateful simulation node that pulls a fixed particle pool toward an origin point under a softened inverse-square field, leaving fading brightness trails.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Origin X** (`originX`) | Number | `4.5` | `-50` to `50` | Attractor centre X in canvas units (defaults to one grid midpoint). |
| **Origin Y** (`originY`) | Number | `4.5` | `-50` to `50` | Attractor centre Y in canvas units. |
| **Grid resolution** (`resolution`) | Integer | `9` | `4` to `20` | Board span is `resolution + 1` per axis (`9` = `10×10`). |
| **Particle count** (`count`) | Integer | `16` | `1` to `60` | Fixed pool size; input injection recycles existing particles. |
| **Pull strength** (`strength`) | Number | `8` | `0` to `50` | Acceleration magnitude toward the origin. |
| **Damping** (`damping`) | Number | `0.9` | `0.5` to `0.999` | Per-step velocity retention; lower values increase orbit/overshoot before settling. |
| **Trail decay** (`decay`) | Number | `0.92` | `0.5` to `0.99` | Rate at which deposited brightness fades in the trail buffer. |
| **Seed** (`seed`) | Integer | `0` | `0` to `9999` | Deterministic initial particle distribution. |
| **Steps/sec** (`stepsPerSecond`) | Number | `30` | `1` to `60` | Simulation update rate on the fixed `60`-step/s clock. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | `127` usable swatches (`0` disabled) or gradient | Palette mode tints brightness; gradient mode supports **Synced** or **Per-pad** timing with **Stop with pad** or **Play full gradient**. |

## Behaviour

Particles initialise across the grid from **Seed** and accelerate toward `(originX, originY)` via a softened inverse-square pull scaled by **Pull strength**. **Damping** retains velocity across steps, and **Trail decay** fades deposited brightness in the buffer. When an input is wired, lit cells sampled on the grid respawn pool particles in round-robin order without expanding the pool. Colour and gradient modes follow the rules in [Simulations](index.md) (including per-pad hold options).

## Example

Set **Particle count** to `24` and **Pull strength** to `12`, then wire a moving **Note** pattern into **Attractor** so incoming notes respawn into an orbiting cluster around the origin.

## Notes

* **Fixed pool recycling:** Input injection respawns existing particles rather than allocating new ones; dense inputs recycle slots rapidly.
* **Grid sampling:** Sub-grid input detail is discarded when sampling onto the `resolution + 1` grid.
* **State & resets:** Advances on the simulation clock and resets on recompile or backwards scrubs per [Simulations](index.md).

Return to [Simulations](index.md).