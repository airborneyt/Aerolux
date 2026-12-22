# Sweep node

`sweep` is a stateless generator node that projects a repeating band across the canvas along a chosen angle. It takes no upstream input; wire its output into a transform, colour, temporal, or **Output** node.

| Control | Default | Range / values | Notes |
| --- | ---: | --- | --- |
| **Direction** (`angleDegrees`) | `0°` | `-180°` to `180°` | `0°` travels along `+x`; `90°` travels along `+y`. |
| **Speed** (`speed`) | `0.05` | `-1` to `1` units/tick | Negative values reverse travel; integrated and animatable. |
| **Band width** (`bandWidth`) | `1` | `0.1` to `20` | Thickness of each band in canvas units; animatable. |
| **Repeat period** (`period`) | `4` | `0.1` to `40` units | Spacing between repeating bands. |
| **Colour** (`colour`) | Palette colour `1` | Colour or gradient | Applied to active bands. |
| **Loop indefinitely** (`infinite`) | On | On / Off | Overrides finite **Repetitions** when enabled. |
| **Repetitions** (`repetitions`) | `3` | `1` to `100` | Active only when **Loop indefinitely** is Off. |

## Behaviour

**Speed** is integrated across ticks, so automation lanes change band velocity smoothly without phase discontinuities. Inverting **Speed** reverses motion relative to **Direction**. When **Loop indefinitely** is off, generation stops after **Repetitions**.

## Example

Wire a **Circle** into a **Mask** node with **Sweep** as the base to restrict the travelling band to a disc. Because **Sweep** produces hard edges, route the result through **Trail** or **Diffusion** to feather the transition. See [Colour with gradients](../../guides/colour-with-gradients.md) for animated colour setups.