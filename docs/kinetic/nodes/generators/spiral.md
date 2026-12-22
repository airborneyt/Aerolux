# Spiral node

`spiral` is a stateless generator node that draws a rotating arm winding outward from a centre point. Because its width is defined as an angle, the arm spans more canvas units as radius increases.

| Control | Default | Range | Notes |
| --- | ---: | --- | --- |
| **Centre X** (`centerX`) | `4.5` | `-50` to `50` canvas units | Defaults to the centre of one device at the canvas origin. |
| **Centre Y** (`centerY`) | `4.5` | `-50` to `50` canvas units | Canvas vertical centre. |
| **Angular speed** (`angularSpeed`) | `1` | `-360` to `360` deg/tick | Integrated per tick; animatable via automation lane. |
| **Tightness** (`tightness`) | `1.2` | `0.1` to `5` rad/unit | Lower values loosen the spiral; higher values pack more turns per unit radius. |
| **Arm width** (`armWidth`) | `0.6` | `0.05` to `3.14` rad | Angular thickness of the arm. |
| **Clockwise** (`clockwise`) | On | On / Off | Reverses rotation direction when Off. |
| **Loop indefinitely** (`infinite`) | On | On / Off | Overrides finite **Repetitions** when enabled. |
| **Repetitions** (`repetitions`) | `3` | `1` to `100` | Active only when **Loop indefinitely** is Off. |
| **Colour** (`colour`) | Palette colour `1` | Colour or gradient | Applied to the spiral arm. |

## Behaviour

**Tightness** controls winding density across radius, and **Angular speed** is integrated over ticks so automation lanes change rotation rate smoothly without phase jumps. **Clockwise** flips the spin direction. The arm spans the entire sampled canvas and exposes no length limit.

## Example

Wire **Spiral** directly into an **Output** node, or route it into a **Mask** input to carve a rotating spiral reveal out of another field. On multi-device **Stage** setups, offset **Centre X** and **Centre Y** to align the pivot with your layout; see [Stage](../../../stage/index.md).