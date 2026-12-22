# Explode node

`explode` is a stateful particle modifier node that blasts particles outward from an origin point across a configurable angular spread, then damps their speed over successive steps.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Grid resolution** (`resolution`) | Integer | `9` | `4` to `20` | Board span is `resolution + 1` per axis (`9` = `10×10`). |
| **Origin X** (`originX`) | Number | `4.5` | `-50` to `50` | Emission centre X in canvas units. |
| **Origin Y** (`originY`) | Number | `4.5` | `-50` to `50` | Emission centre Y in canvas units. |
| **Spread angle** (`spreadAngle`) | Number | `360` | `0` to `360°` | Total emission arc; `0°` fires straight up. |
| **Speed** (`speed`) | Number | `5` | `0` to `20` | Initial radial launch speed. |
| **Decay** (`decay`) | Number | `0.9` | `0.1` to `1` | Per-step speed multiplier. |
| **Steps/sec** (`stepsPerSecond`) | Number | `20` | `1` to `60` | Simulation step rate. |
| **Wrap edges** (`wrapEdges`) | Toggle | On | On / Off | Toroidal wrapping; exiting one edge reappears on the opposite side. |
| **Seed** (`seed`) | Integer | `0` | `0` to `9999` | Deterministic initial board seed. |

## Behaviour

**Explode** participates in the shared particle system and **Channel** / **Scope** pooling described in [Modifiers](index.md). Before each simulation step, any wired lit input cells feed into the particle pool. Particles launch radially from `(originX, originY)` within **Spread angle** at **Speed**, multiplying speed by **Decay** each step. When **Wrap edges** is enabled, particles wrap toroidally across opposite edges.

## Example

Set **Spread angle** to `180`, **Speed** to `8`, and **Decay** to `0.95` to burst particles in a half-circle that decelerates and fades across the canvas.

## Notes

* **Zero spread:** A **Spread angle** of `0°` emits straight up only.
* **Pool sharing & bounds:** Shares the fixed particle pool governed by **Channel** and **Scope**, and uses the local seed grid (`0` to **Grid resolution**) as its simulation bounds rather than **Wall min/max X/Y**.
* **Grid dimensions:** **Grid resolution** maps to `resolution + 1` cells per axis (default `9` yields a `10×10` board).

Return to [Modifiers](index.md).