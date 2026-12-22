# Shiver node

`shiver` is a stateless modifier node that warps colour-field sample positions using stepped pseudo-random noise, producing a glittering or shimmering texture without maintaining simulation state.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Intensity** (`intensity`) | Knob (number) | `0.5` | `0` to `1` | Warp magnitude; animatable via automation lane. |
| **Frequency** (`frequency`) | Knob (number) | `10` | `1` to `30` | Spatial noise density; higher values create finer shimmer. |
| **Seed** (`seed`) | Integer | `0` | `0` to `9999` | Deterministic noise seed. |

## Behaviour

**Shiver** offsets each pad's colour lookup coordinates using algorithmic noise without carrying state between ticks. **Intensity** scales displacement magnitude, **Frequency** controls cell granularity, and **Seed** selects the deterministic pattern. **Intensity** supports automation lanes for evolving shimmer.

## Example

Route a **Sweep** into **Shiver** (`Intensity = 0.7`, `Frequency = 20`) to break up the travelling band with a glittering, unstable edge.

## Notes

* **Stateless sampling:** Evaluates independently per frame with no particle pool, accumulation, or external audio/input coupling.
* **Bounds clamping:** Warp offsets clamp to stay within canvas sampling bounds.

Return to [Modifiers](index.md).