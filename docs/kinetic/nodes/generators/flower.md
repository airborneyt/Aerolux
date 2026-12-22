# Flower node

`flower` is a stateless generator node that grows a rotationally symmetric rose curve outward from an origin, combining petal count, growth rate, and rotation to produce a blooming effect.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Origin X** (`originX`) | Number | `4.5` | `-20` to `20` | Canvas X centre (defaults to one grid midpoint). |
| **Origin Y** (`originY`) | Number | `4.5` | `-20` to `20` | Canvas Y centre. |
| **Petals** (`petals`) | Integer | `6` | `2` to `16` | Rotational symmetry count. |
| **Filled** (`filled`) | Toggle | On | On / Off | Off draws a thin petal outline only. |
| **Outline width** (`petalWidth`) | Number | `0.35` | `0.05` to `3` | Active only when **Filled** is Off. |
| **Max radius** (`maxRadius`) | Number | `4` | `0.5` to `30` | Maximum bloom extent in canvas units. |
| **Growth speed** (`growthSpeed`) | Number | `1.2` | `0.05` to `20` units/s | Radial expansion rate. |
| **Rotation speed** (`rotationSpeedDeg`) | Number | `6` | `-360°` to `360°/s` | Angular spin rate. |
| **Bloom mode** (`bloomMode`) | Choice | Continuous (blooms once, stays open) | Continuous (blooms once, stays open), Cyclic (repeats) | Controls one-shot vs. repeating growth. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | Any value in control range | Applied to lit petals. |
| **Loop indefinitely** (`infinite`) | Toggle | On | On / Off | Overrides finite **Repetitions** when enabled. |
| **Repetitions** (`repetitions`) | Integer | `3` | `1` to `100` | Active only when **Loop indefinitely** is Off. |

## Behaviour

Radius expands at **Growth speed** canvas units per second up to **Max radius**, while **Rotation speed** spins the curve in degrees per second. **Filled** renders a solid bloom; turning it off switches to an outline of **Outline width**. **Continuous** blooms once and holds at full size; **Cyclic** repeats the growth cycle. When **Loop indefinitely** is off, **Repetitions** caps the shown cycles or rotations according to the active **Bloom mode**.

## Example

Set **Petals** to `8`, **Bloom mode** to **Cyclic**, and **Filled** off for an unfolding outline rose, then wire a **Trail** node downstream to smooth each reset.

## Notes

* **Geometry:** Rendered as a continuous rose curve rather than separate petal primitives; high **Petals** counts with **Filled** on can saturate most of the canvas once expanded.
* **Transport coupling:** Seconds-based growth and rotation convert through transport ticks per second, so changing **BPM** or **TimeDiv** shifts perceived speed.

Return to [Generators](index.md).