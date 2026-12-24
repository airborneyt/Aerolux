# Trail node

`trail` is a stateful simulation node that retains recently lit cells and fades them out over time — suited to afterimages, motion trails, and softening hard resets. Unlike most other simulations, it has no **Steps/sec** control and updates on every simulation clock step.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Decay per step** (`decay`) | Number | `0.85` | `0.5` to `0.99` | Per-step colour multiplier; lower values fade faster, higher values linger longer. |
| **Grid resolution** (`resolution`) | Integer | `9` | `4` to `20` | Board span is `resolution + 1` per axis (`9` = `10×10`). |

## Behaviour

On each tick of the fixed `60`-step/s simulation clock, **Trail** multiplies every stored cell colour by **Decay per step**, drops cells whose channels fall below a small threshold, and samples the input field across the inclusive `0` to **Grid resolution** grid — retaining the brightest channel value per cell. Stored input colours are carried directly rather than replaced by a palette tint. Because state accumulates over time, outputs cannot be scrubbed backwards directly.

## Example

Route a fast-moving **Shift** or **Sweep** through **Trail** (`Decay per step = 0.85`) and send the result to **Output** so the band leaves a fading afterimage.

## Notes

* **Input requirement:** Produces nothing without an input; when the input goes dark, stored trails keep decaying until cleared.
* **Clock cadence & resets:** Advances on every `60`-step/s simulation clock step (no **Steps/sec** parameter) and resets on recompile or backwards scrubs per [Simulations](index.md).
* **Discrete sampling:** Sub-grid motion can appear stepped because input is sampled at integer grid cells.

Return to [Simulations](index.md).