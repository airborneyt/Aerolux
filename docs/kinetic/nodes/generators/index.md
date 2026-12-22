# Generator nodes

**Generators** produce a field without requiring an upstream input. Place one at the start of a graph, then wire it into transform, colour, temporal, or utility nodes to shape its output.

* [Shapes](shapes/index.md): Static filled and outlined shapes sharing common origin, rotation, donut, and colour controls.

| Node | Node ID | Behaviour |
| --- | --- | --- |
| [Clip Import](clip-import.md) | `clipImport` | Plays a Standard MIDI File back as a Kinetic field. |
| [Text](text.md) | `text` | Renders text onto the canvas using a pixel font. |
| [Sweep](sweep.md) | `sweep` | Moves a repeating band across the canvas in a straight line. |
| [Ripple](ripple.md) | `ripple` | Emits expanding rings from an origin at a steady interval. |
| [Spiral](spiral.md) | `spiral` | Draws a rotating arm winding outward from a centre point. |
| [Noise](noise.md) | `noise` | Shimmers each pad with its own phase of a shared wave. |
| [Waveform](waveform.md) | `waveform` | Sweeps a brightness wave across the canvas. |
| [Flash](flash.md) | `flash` | Pulses the entire canvas with decaying brightness at a fixed interval. |
| [Flower](flower.md) | `flower` | Grows a rotationally symmetric rose pattern outward from an origin. |
| [Rainfall](rainfall.md) | `rainfall` | Renders falling streaks with one active drop per lane. |
| [Checkerboard](checkerboard.md) | `checkerboard` | Draws a static checkerboard grid across the canvas. |
| [Note](note.md) | `noteNode` | Hand-authored note and step-pattern generator. |
| [Spline](spline.md) | `spline` | Draws a curve through editable on-canvas control points. |

Colour parameters accept either a single palette entry or a **Velocity** gradient — either synced across the field or triggered per pad on illumination (see individual node pages for supported modes). For bypass, **Active** ranges, and automation lanes, see [Graphs and connections](../../graphs-and-connections.md).