# Kinetic guides

Task-based recipes for **Kinetic** graph authoring. Each guide assumes you know how to add nodes from the node menu, connect outputs to **Input A** (`input`) or **Input B** (`inputB`), and control transport playback. Parameter schemas live on the individual pages linked from the [node reference](../nodes/index.md).

## Guides in this section

| Guide | File | Focus |
| --- | --- | --- |
| [Masking and combining effects](masking-and-combining.md) | `masking-and-combining.md` | Aperture masking with **Mask**, hard gating with **Logic**, blending/switching fields, and composite grouping. |
| [Colour with gradients in Kinetic](colour-with-gradients.md) | `colour-with-gradients.md` | Velocity gradients inside **Kinetic**, synced vs. per-pad cycling, and colour/math nodes for fades and cycles. |
| [Stateful effects and particles](stateful-effects.md) | `stateful-effects.md` | **Trail**, **Diffusion**, simulation nodes, particle modifiers, and channel/scope pool sharing. |
| [Hand-drawn patterns with Note and Spline](hand-drawn-patterns.md) | `hand-drawn-patterns.md` | Authoring notes and strokes, positioning/repeating across canvas coordinates, and MIDI/bake export. |

## Prerequisites and workflow

* **End-to-end setup:** For first-time project creation, **Stage** device placement, and live output checks, start with [Creating your first lightshow](../../getting-started/creating-your-first-lightshow.md).
* **Timing & scrubbing:** Stateful recipes follow the `60` Hz simulation clock and reset on backward scrubs; see [Performance and timing problems](../../troubleshooting/performance-and-timing.md) before tuning high-density pools.

Return to [Kinetic](index.md).