# Noise node

`noise` is a stateless generator node that shimmers every pad using its own phase of a shared wave. Because phases are assigned per pad rather than spatially, the result reads as a scattered twinkle instead of a travelling pattern.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Speed** (`speed`) | Number | `0.01` | `-0.2` to `0.2` cycles/tick | Integrated over time; animatable via automation lane. |
| **Phase spread** (`phaseRange`) | Number | `1` | `0` to `1` | `0` locks pads in sync; `1` scatters phases across a full cycle. |
| **Seed** (`seed`) | Integer | `0` | `0` to `999999` | Deterministic pseudo-random phase seed. |
| **Min brightness** (`minBrightness`) | Number | `0.15` | `0` to `1` | Lower brightness floor during wave troughs. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | Any value in control range | Applied to shimmering pads. |
| **Loop indefinitely** (`infinite`) | Toggle | On | On / Off | Overrides finite **Repetitions** when enabled. |
| **Repetitions** (`repetitions`) | Integer | `3` | `1` to `100` | Active only when **Loop indefinitely** is Off. |

## Behaviour

Each pad derives a repeatable pseudo-random phase offset from **Seed** and **Phase spread**, ranging from locked synchronisation (`0`) to full-cycle dispersion (`1`). **Speed** is measured in cycles per tick and integrated across playback, keeping automation lanes smooth. **Min brightness** sets a floor so troughs stay dim rather than dropping completely dark. With **Loop indefinitely** off, output stops after the configured number of full cycles.

## Example

Automate **Speed** on **Noise** from `0.01` to `0.2` across the first half of a track to build tension, keeping **Phase spread** at `1` so individual pads twinkle independently.

## Notes

* **No spatial coherence:** **Noise** has no inherent neighbourhood structure. To form clusters or patches rather than per-pad sparkle, mask it with a shape or feed it into **Diffusion**.

Return to [Generators](index.md).