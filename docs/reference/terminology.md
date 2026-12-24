# Terminology

Definitions for core terms used across the Aerolux interface and documentation, grouped by workspace and subsystem.

## Canvas, fields, and timing

| Term | Definition |
| --- | --- |
| **Canvas** | Kinetic's shared coordinate space sampled by Stage devices. Canvas coordinates are continuous positions rather than discrete pad indices. |
| **Field** | A function mapping a canvas position (and tick for stateless fields) to a 6-bit RGB colour or an unlit state. Nodes generate and transform fields. |
| **Stateless field** | A field evaluated purely from canvas position and tick. Supports backward scrubbing. |
| **Stateful field** | A field that maintains internal simulation state over time, such as simulations and particle modifiers. Cannot be rewound; backward scrubbing resets the state. |
| **Tick** | The fundamental unit of Kinetic time. Transport **TimeDiv** sets ticks per beat, and most node timing controls are measured in ticks. |
| **Beat** | One musical beat defined by **BPM** and **TimeDiv** (`96` ticks per beat at default settings). |

## Velocity and colour

| Term | Definition |
| --- | --- |
| **Palette index** | An integer from `0` to `127` identifying a colour in the 128-entry Launchpad palette. Index `0` is off and reserved; Velocity outputs and MIDI export velocities use palette indices. |
| **Velocity steps** | The number of discrete output steps (`2` to `32`) in a Velocity gradient, set via the **Steps** slider and preserved across project loading, import, Python generation, and static Launchpad sends. |
| **Stop** | A coloured control point on the Velocity gradient track with a position (`0` to `1`) and a palette index. |
| **Algorithm** | The Velocity interpolation and nearest-colour method: **RGB nearest**, **Perceptual**, **HSL path**, **Vivid**, or **Stepped**. |
| **Easing** | The curve applied to step positions before interpolation, such as **Linear**, **Ease In**, or **Bounce**. |
| **Gradient cycling** | Kinetic playback of a Velocity gradient across ticks, running either **Synced** across all lit pads or **Per-pad** from each pad's trigger tick. |
| **Palette snapping** | Converting continuous 6-bit RGB values to the nearest usable palette index (skipping index `0`). Occurs during MIDI export, bake-to-notes, and Rust palette-mode live output. |

## Kinetic graphs and composites

| Term | Definition |
| --- | --- |
| **Node instance** | A placed node in a Kinetic graph with its own parameter values, canvas position, bypass state, active range, and automation lanes. |
| **Wire** | A connection carrying a field from a node's output port to another node's **Input A** (`input`) or **Input B** (`inputB`) port. |
| **Input A and Input B** | The primary upper input port (`input`) and optional secondary lower input port (`inputB`) on multi-input nodes. |
| **Bypass** | Inspector toggle switching a node between **Live** and **Bypassed**. A bypassed processing node passes its primary input through; a bypassed **Output** node is ignored. |
| **Active range** | Per-instance start and end tick gate. Leaving it unset keeps the node instance always active. |
| **Automation lane** | Per-parameter keyframes placed at ticks, supporting **Hold**, **Linear**, **Ease In**, **Ease Out**, or **Ease In/Out** interpolation. |
| **Composite** | A grouped subgraph presented as a single node (`composite`). Can nest inside other composites and uses internal **Group Input**, **Group Input B**, and an internal **Output** targeting `group`. |
| **Bake** | Sampling a **Composite** subgraph into an in-memory frame cache for playback performance. Bake caches are not saved in `.alx` project files. |
| **Seed resolution** | Particle modifier grid-density parameter; resolution $N$ samples a grid of $N + 1$ points per axis. |
| **Channel and Scope** | Particle modifier grouping rules: modifiers sharing the same channel and type scope—or the same channel with global scope—share a particle pool and forces. |

## Stage and hardware output

| Term | Definition |
| --- | --- |
| **Stage device** | A configured Launchpad placement in a project, storing position, rotation, layer, brightness, enabled state, primary flag, Logo/Mode preference, display mode, and session port connection. |
| **Primary device** | The single Stage device designated as primary, used as the reference for **Output** targeting and particle seeding stamps. |
| **Live push** | Transmitting sampled colours to connected hardware during Kinetic playback or preview at the Stage refresh rate. |
| **SysEx display mode** | A Stage device display mode with palette quantisation disabled, sending full 6-bit RGB values directly to hardware. |

## Airbot and Ambience

| Term | Definition |
| --- | --- |
| **Effort level** | Airbot's selectable operating mode in Kinetic: **Advise** or **Fix**. |
| **Shadow graph** | Airbot's cloned working copy of a Kinetic graph where mutations are applied and validated before being loaded explicitly into the active workspace. |
| **Layer (Ambience)** | A generative or audio-reactive generator inside an Ambience scene stack (maximum four layers), configured with blend mode, opacity, enabled flag, and generator parameters. Unrelated to Kinetic Stage layers. |
| **Intention (Ambience mapping)** | A per-frame set of derived modulation values (such as brightness and speed multipliers) computed from perception estimates and applied temporarily via Adaptive layers without overwriting user parameters. |

## Notes

* **Related reference pages:** See [Settings](settings.md) for default transport and hardware values, and [Project files](project-files.md) for which states persist to `.alx` files.

Return to [Reference index](index.md).