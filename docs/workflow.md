# Workflow

Every Aerolux project holds two main components: a **Velocity** gradient and a **Kinetic** node graph. You can start working in either editor; the sequence below outlines a typical path from a blank project to hardware playback and export.

## Creating or opening a project

* **Start fresh:** Select **New Project** on the Home screen, or go to **File > New Project**.
* **Resume existing work:** Select **File > Open** to load an `.alx` project file.

An `.alx` file stores both your Velocity and Kinetic data together, even if you only work in one editor. Save regularly with `Cmd+S` (macOS) or `Ctrl+S` (Windows/Linux). Whenever Aerolux overwrites an existing file, it automatically saves a `.bak` backup alongside it. See [Project files](reference/project-files.md) for full details.

## Building a gradient in Velocity

In the **Velocity** editor, place colour stops along the gradient track, choose an interpolation method and easing curve, and set the number of discrete output steps. Aerolux maps each step to a Launchpad palette index.

Any Kinetic node set to a gradient colour mode automatically draws from your current Velocity gradient. To reuse a gradient across other projects, save it as a preset in the **Output** card; presets are stored separately from your `.alx` project file.

## Building an effect in Kinetic

1. Add a generator node (such as **Sweep**) and an **Output** node to the canvas, then wire the generator directly to the Output node.
2. Insert processing nodes between them to reshape the field, shift colours, or blend multiple fields together. Every node operates on a shared canvas field, and Stage devices sample the exact region sitting beneath them.
3. Use the transport bar to play, pause, scrub, or loop your graph.

Aerolux measures time in **ticks**. At the default tempo of 120 BPM and 96 ticks per beat, a 768-tick timeline equals eight beats.

## Arranging devices on the Stage

Every new project begins with one Stage device placed at the canvas origin. Open the **Stage** editor from the Kinetic header to add more devices, adjust their positions and rotations, or toggle which devices are enabled.

Because each device samples its own area of the shared canvas, visual patterns flow across multiple Launchpads automatically. To send live lighting to physical hardware, assign a MIDI output port to each device; if you are working without hardware, the on-screen preview runs without a MIDI port selected. See [Stage](stage/index.md) for more information.

## Refining and previewing

Once your core effect is running, you can fine-tune timing and structure:

* **Automation and control:** Add keyframes to any animatable parameter, restrict when a node runs by setting an **Active** range, bypass nodes temporarily, or bundle multiple nodes into a single group.
* **Kinetic preview:** Displays all enabled Stage devices at the current playhead position. In the default **Palette** display mode, preview colours snap to the nearest Launchpad palette colour so the screen matches physical hardware. Switching Stage to **SysEx** display mode outputs unsnapped 6-bit RGB values instead. See [Execution](kinetic/execution.md) and [MIDI output](midi/output.md) for details.
* **Velocity preview:** Uses its own **Launchpad Preview** panel to send gradients directly to hardware, running independently of Kinetic's preview and live MIDI output.

## Exporting or sending to a DAW

* **MIDI export:** Kinetic exports one Standard MIDI File per enabled Stage device. Notes follow the Launchpad Pro Drum Rack layout, with note velocities encoding the corresponding palette indices. See [MIDI output](midi/output.md) for exact formatting and sampling rules.
* **Ableton Live integration:** When the Aerolux bridge is connected to Ableton Live, select **Send to Live** to push or update a MIDI clip for every enabled Stage device.
* **Importing MIDI:** You can bring external MIDI files back into Kinetic using either **Clip Import** or the **Note** node.

## Optional features

* **Airbot:** Assists inside both editors depending on the active mode. In Kinetic, it answers questions about your graph or suggests edits, which you must review and approve before they load into your project. In Velocity, dedicated panels generate or modify gradients. See [Airbot](airbot/index.md).
* **Ambience:** Runs separately from the main project workflow. It renders live, layered lighting scenes and can analyse local audio, though it does not export as a Kinetic MIDI lightshow. See [Ambience](ambience/index.md).