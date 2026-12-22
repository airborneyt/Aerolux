# Ripple node

`ripple` is a stateless generator node that launches expanding concentric rings from an origin point. Newer rings start at full intensity, while older rings dim according to **Decay per ripple**. It accepts no upstream input.

| Control | Default | Range | Notes |
| --- | ---: | --- | --- |
| **Origin X** (`originX`) | `4.5` | `-50` to `50` canvas units | Defaults to the centre of one device at the canvas origin. |
| **Origin Y** (`originY`) | `4.5` | `-50` to `50` canvas units | Canvas vertical origin. |
| **Speed** (`speed`) | `0.08` | `0.005` to `1` units/tick | Integrated per-tick radial speed; animatable via automation lane. |
| **Ring width** (`ringWidth`) | `1.2` | `0.1` to `10` | Thickness of each expanding ring in canvas units. |
| **Launch every** (`rippleInterval`) | `96` ticks | `4` to `768` ticks | Tick spacing between successive rings. |
| **Max overlapping** (`rippleCount`) | `4` | `1` to `10` | Maximum number of recent ripples evaluated at once. |
| **Decay per ripple** (`decay`) | `0.7` | `0.1` to `0.99` | Higher values retain brightness longer across older rings. |
| **Colour** (`colour`) | Palette colour `1` | Colour or gradient | Applied to expanding rings. |
| **Loop indefinitely** (`infinite`) | On | On / Off | Overrides finite **Repetitions** when enabled. |
| **Repetitions** (`repetitions`) | `3` | `1` to `100` | Active only when **Loop indefinitely** is Off. |

## Behaviour

**Speed** drives outward expansion per tick, while **Launch every** governs the cadence between new rings. **Max overlapping** caps how many recent rings are sampled simultaneously, and **Decay per ripple** controls how strongly earlier rings attenuate relative to newer ones. When **Loop indefinitely** is off, no new launches occur after **Repetitions**, allowing already-launched rings to finish expanding.

## Example

Leave **Origin X** and **Origin Y** at `(4.5, 4.5)` for a single device at the canvas origin, or shift them across a multi-device **Stage** to anchor the rings on a specific controller. Wire a **Hue Shift** node after **Ripple** and automate **Hue** to cycle ring colours over time.