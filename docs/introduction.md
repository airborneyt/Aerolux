# Introduction

Aerolux is a desktop application for building lightshows for Novation Launchpad devices. It separates lightshow creation into two project editors — **Velocity** for colour gradients and **Kinetic** for visual effects — alongside a **Stage** layout tool and an independent **Ambience** mode for idle lighting.

## Velocity

Velocity builds colour gradients from specific colour stops. In this editor, you control how colours blend between stops and how many discrete steps the final gradient contains. Aerolux converts each step into a matching Launchpad palette index. You can preview gradients directly on a connected Launchpad, save them as reusable presets, or feed them into Kinetic nodes that accept gradient colours.

## Kinetic

Kinetic is a visual node graph editor. Rather than placing clips on a traditional timeline, you connect blocks (nodes) with virtual wires:

* **Nodes and fields:** Every node generates or modifies a *field* — which outputs either a colour or no colour — for a specific position on the canvas at a given point in time (a tick).
* **Output:** Wiring a branch into an **Output** node marks that field to be previewed on screen, sent to hardware, or exported.
* **Grid sampling:** A device on the **Stage** reads the field at the exact canvas positions covered by its pad grid.

Because every device reads from the same shared canvas, a single effect can flow across multiple Launchpads at once. For exact, pad-by-pad patterns, you can also use the **Note** node or import existing MIDI clips.

## Stage

Stage controls how your hardware is arranged within a Kinetic project. Every project starts with one device, and you can add more placements as needed. For each device placement, you set its position and rotation on the canvas, along with its output settings.

Each placed device samples a different region of the *same* underlying Kinetic canvas. If you want live hardware playback, select a MIDI port for each device; if you are only using the on-screen preview, no MIDI port is required.

## Airbot

Airbot provides optional AI assistance across both editors:

* **In Kinetic:** **Advise** answers questions about your node graph structure, and **Fix** suggests repairs for broken graphs. You must review and approve any generated changes before Aerolux loads them into your project.
* **In Velocity:** Dedicated panels generate new gradients from scratch or modify gradients you already have open.

Airbot can run locally on your machine or connect to a configured external provider. When using an external provider, your requests are sent to that service. See the [Airbot](airbot/index.md) documentation for setup details.

## Ambience

Ambience renders live, layered lighting scenes and can optionally react to audio playing on your computer. It operates separately from Velocity and Kinetic, uses its own file format, and does not export as a Kinetic MIDI lightshow. See the [Ambience](ambience/index.md) documentation for more information.

## Hardware and colour output

Aerolux is tested primarily with the **Launchpad Pro**. Other MIDI controllers may appear in your port lists, but Aerolux formats all outgoing hardware messages and exported note layouts strictly around Launchpad conventions.

Internally, Kinetic calculates colours as 6-bit RGB values, which Aerolux outputs in one of two ways:

* **Palette mode:** Maps 6-bit RGB values to the nearest Launchpad palette index for hardware output. All exported MIDI files also use palette indices.
* **SysEx mode:** Sends raw 6-bit RGB values directly to supported hardware.

See [Compatibility](compatibility/index.md) and [MIDI](midi/index.md) for full hardware and colour specifications.

## Next steps

* [Getting started](getting-started/index.md): Install Aerolux, create a project, and build your first lightshow.
* [Workflow](workflow.md): Follow a standard route through Velocity, Kinetic, Stage, and MIDI export.
* **Component guides:** Explore [Velocity](velocity/index.md), [Kinetic](kinetic/index.md), [Stage](stage/index.md), [Airbot](airbot/index.md), and [Ambience](ambience/index.md) in detail.

Aerolux is developed by Airborne and is not affiliated with Novation.