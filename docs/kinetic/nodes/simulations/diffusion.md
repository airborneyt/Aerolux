# Diffusion node

`diffusion` is a stateful simulation node that injects energy from lit input cells, spreads it to orthogonal neighbours, and fades the field over time — producing soft blooms and heat-like dispersion.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Grid resolution** (`resolution`) | Integer | `9` | `4` to `20` | Board span is `resolution + 1` per axis (`9` = `10×10`). |
| **Spread rate** (`diffusionRate`) | Number | `0.15` | `0` to `0.24` | Fraction of a cell's energy sent to each orthogonal neighbour per step; stay below `0.25` to prevent overshoot. |
| **Decay per step** (`decay`) | Number | `0.92` | `0.5` to `0.999` | Per-step multiplier applied to the board. |
| **Inject amount** (`injectAmount`) | Number | `1` | `0` to `2` | Energy added at lit input cells on each step. |
| **Steps/sec** (`stepsPerSecond`) | Number | `20` | `1` to `60` | Simulation update rate on the fixed `60`-step/s clock. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | `127` usable swatches (`0` disabled) or gradient | Palette mode tints brightness; gradient mode uses **Synced** or **Per-pad** timing (does not extend dead/faded cells). |

## Behaviour

On each simulation step, **Diffusion** injects **Inject amount** at lit input cells, transfers **Spread rate** of each cell's energy to its four orthogonal neighbours, and multiplies the grid by **Decay per step**. Cells falling below a small threshold output as unlit. Colour and gradient controls tint the resulting brightness field rather than preserving raw input colours; see [Simulations](index.md) for palette and gradient hold rules.

## Example

Wire a short **Flash** or a small **Circle** into **Diffusion** (`Decay per step = 0.92`, `Steps/sec = 20`) so the pulse blooms outward into surrounding pads while fading.

## Notes

* **Input dependency:** An unfed board decays to black over time; keep an input feeding the node for sustained blooms.
* **Stability & cost:** Keep **Spread rate** below `0.25` to avoid numerical overshoot; higher **Grid resolution** values increase compute cost.
* **Colour preservation:** Outputs a tinted brightness field rather than original input colours.

Return to [Simulations](index.md).