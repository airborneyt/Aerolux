# Flow Field node

`flowField` is a stateful simulation node that advects input colours through a noise-based flow field — behaving like dye carried by wind or water while preserving the input's stored colour values.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Grid resolution** (`resolution`) | Integer | `9` | `4` to `20` | Board span is `resolution + 1` per axis (`9` = `10×10`). |
| **Flow cell size** (`noiseScale`) | Number | `3` | `0.5` to `10` | Spatial scale of hashed flow cells; larger values form broader, smoother currents. |
| **Swirl speed** (`swirlSpeed`) | Number | `0.002` | `0` to `0.05` | Rate at which the flow field rotates over time. |
| **Push amount** (`pushFraction`) | Number | `0.6` | `0.1` to `1` | Fraction of each cell's dye advected toward the downstream neighbour per step. |
| **Decay per step** (`decay`) | Number | `0.92` | `0.5` to `0.99` | Per-step retention multiplier for existing dye. |
| **Seed** (`seed`) | Integer | `0` | `0` to `9999` | Deterministic flow-field hash seed. |
| **Steps/sec** (`stepsPerSecond`) | Number | `20` | `1` to `60` | Simulation update rate on the fixed `60`-step/s clock. |

## Behaviour

Each step computes a hashed flow direction per cell from **Seed**, **Flow cell size**, and **Swirl speed**, decays existing dye by **Decay per step**, shifts **Push amount** of each cell's colour to its downstream neighbour, and injects fresh dye at lit input cells. Unlike palette-tinted simulations, **Flow Field** preserves incoming colours; dye reaching the grid boundary is not wrapped to the opposite edge.

## Example

Wire a multi-colour **Sweep** into **Flow Field** and raise **Flow cell size** for broad currents (or lower it for tight eddies) so the band curves through the field instead of crossing straight.

## Notes

* **No Colour control & input requirement:** Has no **Colour** parameter of its own; without an input, output vanishes once retained dye decays.
* **Field independence:** Flow vectors derive from hashed cells plus slow swirl, not input contours.
* **State & resets:** Advances on the simulation clock and resets on recompile or backwards scrubs per [Simulations](index.md).

Return to [Simulations](index.md).