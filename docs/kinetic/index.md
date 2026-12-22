# Kinetic

**Kinetic** is Aerolux's node-based graph editor for designing Launchpad lightshow effects. Each node generates or modifies a **field** — a function returning a colour (or transparent/no colour) for any canvas coordinate and point in time. Wires pass fields from node to node, while an **Output** node marks the final result for live preview, hardware output, and MIDI export.

Enabled **Stage** devices sample the shared canvas according to their positions and rotations, allowing a single effect to span multiple Launchpads without duplicating your graph. For pad-by-pad patterns, use the **Note** node or import an existing `.mid` file with **Clip Import**.

## Pages in this section

* [Canvas and workspace](canvas-and-workspace.md): Navigate the graph canvas, add nodes, adjust parameters in the inspector, and use the preview.
* [Graphs and connections](graphs-and-connections.md): Wire nodes together, use bypass and **Active** ranges, automate parameters, and organise nodes into groups.
* [Execution](execution.md): Understand timeline ticks, stateful fields, baking, live hardware output, and MIDI export.
* [Node reference](nodes/index.md): Detailed inputs, parameters, and behaviour for every node.
* [Guides](guides/index.md): Step-by-step walkthroughs for common graph workflows.

## Node categories

| Category | Role |
| --- | --- |
| **Generators and shapes** | Generate fields directly from parameters, including patterns, text, step-sequenced notes, and geometric shapes. |
| **Transforms** | Shift, rotate, scale, or warp the canvas coordinates where an input field is sampled. |
| **Colour** | Remap, tint, blend, or adjust the colour values returned by an input field. |
| **Temporal** | Offset, loop, or scale the timeline tick used to sample stateless upstream nodes. |
| **Utility** | Composite, switch, route, and output fields to the Stage or specific devices. |
| **Simulations** | Maintain internal state that evolves step by step over time. |
| **Modifiers** | Apply particle forces or stateless coordinate warps to upstream fields. |
| **Airbot** | Opens the Airbot assistant panel directly from the graph (produces no visual output). |

## Building a first graph

1. Add a **Sweep** node and an **Output** node to the canvas.
2. Connect **Sweep**'s output socket to **Output**'s input socket.
3. Start transport playback to watch the moving band sweep across the device preview.
4. Insert transform, colour, or utility nodes between **Sweep** and **Output** to shape the effect.

## Timing and colour

* **Timeline ticks:** Kinetic measures time in **ticks**, converting ticks to seconds using your project's **BPM** and ticks per beat (**TimeDiv**). Kinetic does not perform live audio analysis — use [Ambience](../ambience/index.md) for audio-reactive scenes.
* **Colour pipeline:** Internal fields operate in full **6-bit RGB** (`0–63` per channel). In **Palette** display mode, both live hardware output and MIDI export snap colours to active palette indices (`1–127`). Switching a Stage device to **SysEx** display mode sends unsnapped 6-bit RGB values to physical hardware, though exported `.mid` files always quantise to palette indices — see [MIDI output](../midi/output.md).

## Related pages

* [Stage](../stage/index.md): Device placement, rotation, and multi-device layouts.
* [Velocity](../velocity/index.md): Creating and editing gradients used by Kinetic colour controls.
* [Project files](../reference/project-files.md): How `.alx` project files store graph state, palettes, and device settings.