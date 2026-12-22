# Turbulence node

`turbulence` is a stateless modifier node that warps colour-field sample positions using low-frequency noise, producing a boiling or marbling effect without maintaining simulation state.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Intensity** (`intensity`) | Knob (number) | `0.5` | `0` to `1` | Warp magnitude; animatable via automation lane. |
| **Scale** (`scale`) | Knob (number) | `1` | `0.1` to `5` | Spatial extent of the noise field; larger values yield broader turbulence. |
| **Seed** (`seed`) | Integer | `0` | `0` to `9999` | Deterministic noise seed. |

## Behaviour

**Turbulence** offsets each pad's colour lookup coordinates using algorithmic low-frequency noise without carrying state between ticks. **Intensity** scales displacement magnitude, **Scale** sets the spatial reach of the distortion, and **Seed** selects the deterministic pattern. **Intensity** supports automation lanes for evolving warp depth.

## Example

Route a **Ripple** into **Turbulence** (`Intensity = 0.6`, `Scale = 3`) to turn expanding rings into a boiling, marbled field.

## Notes

* **Stateless sampling:** Evaluates independently per frame with no particle pool, accumulation, or external audio/input coupling.
* **Bounds clamping:** Warp offsets clamp to stay within canvas sampling bounds.

Return to [Modifiers](index.md).