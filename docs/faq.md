# FAQ

## Is Aerolux a Novation product?

No. Aerolux is developed by Airborne. It is not affiliated with Novation or any other hardware company. It is built around Novation Launchpad hardware.

## Which Launchpad is supported?

The Launchpad Pro is the tested target and the hardware Aerolux is developed around. Other Launchpad generations and other MIDI grid controllers are not tested. Aerolux will list their ports, but output messages are Launchpad Pro messages and may be ignored. See [Compatibility](compatibility/index.md).

## Do I need hardware to learn Aerolux?

No. The Kinetic preview and Velocity output work fully without a device. Hardware matters only for physical input and output.

## What is the difference between Velocity and Kinetic?

Velocity builds gradients: sequences of palette indices from colour stops. Kinetic builds effects as node graphs on a canvas. A Velocity gradient can drive colour inside Kinetic. Think of Velocity as colour design and Kinetic as motion and structure design.

## What is the Stage?

The Stage, inside Kinetic, places one or more Launchpad devices on the shared canvas. Effects are authored on the canvas and sampled through each device placement.

## What is Ambience?

Ambience is a live, layered atmosphere engine that optionally reacts to audio. Ambience is a separate runtime from the project editors and not part of the normal navigation for show authoring. See [Ambience](ambience/index.md).

## Can I press pads on my Launchpad to control Kinetic?

Yes, in the Note node editor. Connect the Launchpad port for a Stage device, open a Note node's editor, and press hardware pads. Paused, held pads write chord steps at the snapped playhead. Playing with Rec armed, held pads record notes at the playhead. Outside the editor, pad presses do not drive the graph or insert notes. See [MIDI input](midi/input.md).

## Why does preview look smoother than hardware?

Kinetic works in continuous 6-bit RGB. Palette display mode on hardware snaps colours to the nearest usable palette entry, skipping index 0.  SysEx display mode on a Stage device sends unsnapped values if you would like to view your lights in full 6-bit RGB similar to the preview, however your exported MIDI files will always be quantised to the palette used.

## Why did my wire disappear?

Each input port holds one wire. Connecting a second source to the same input silently replaces the first. Fan-out from one output to many inputs is fine.

## Why is part of my graph dark with no error?

Common causes are a wire cycle, which renders unlit without a visible warning, a bypassed generator, an unwired input, a node Active range that excludes the playhead, or an effect positioned outside every Stage footprint. [Preview is dark](troubleshooting/preview-is-dark.md) works through them in order.

## How do I save my work?

Use File, Save or `Cmd` or `Ctrl`+`S`. Projects are .alx files containing both Velocity and Kinetic state. Presets are separate and live in the application preset store. See [Project files](reference/project-files.md).

## Does a project remember my Launchpad connection?

No. Live port connections are only remembered per session. Project files save device placements and settings, with ports cleared on save and load. Choose the port again in Stage after reopening.

## Can Kinetic export a MIDI file for Ableton or another player?

Yes. Export MIDI in the Kinetic header writes one format 0 .mid file per enabled Stage device, with palette indices as velocities on channel 0. Players that can interpret velocity as Launchpad colour will reproduce the effect, players that treat velocity as loudness will not. `Send to Live` through the bridge is the Ableton specific path when the bridge is connected.

## Can I import a MIDI lightshow?

Yes, with Clip Import in Kinetic, for standard MIDI files of format 0 or 1. Note numbers are interpreted through the Launchpad Pro Drum Rack layout and velocities as palette indices. Velocity also has an Ableton injection path that rewrites palette velocities inside an existing .mid file. See [MIDI input](midi/input.md) and [MIDI output](midi/output.md).

## Is Airbot required?

No. Airbot is optional. Kinetic and Velocity are fully manual without it. Airbot needs either a downloaded local llama.cpp model with GPU acceleration, or an external OpenAI-compatible endpoint you configure. See [Airbot](airbot/index.md).

## Will Airbot change my graph by itself?

No. Kinetic Airbot works on a shadow copy. Advise never mutates. Fix proposes repairs that must be loaded by you, and loading can be undone. Velocity Airbot generation produces candidate gradients to load or download. The agentic Velocity panel is the exception in immediacy: in single mode it applies structured edits to the open gradient, still as ordinary gradient actions that can be undone.

## Why does Airbot say my endpoint cannot run?

External endpoints must be reachable, serve the configured model, support tool calling through Aerolux probes, and have a known context window of at least 16384 tokens. A reachable endpoint without tool calling is not sufficient for graph work. Advise has a limited plain completion fallback in some cases.

## What audio does Ambience record?

Ambience analyses audio on your machine. It does not record or upload audio. Perception, mapping and learning features work from measured features and estimates derived locally on-device. Personalisation training data and profiles are local files. See [Ambience](ambience/index.md).

## Is Aerolux finished software?

No. Aerolux is alpha software with known and unknown bugs. If you do encounter one, please let Airborne know by either:  
1. Flagging it on GitHub.
2. Informing Airborne directly in his [Discord server](https://discord.gg/PfktWrR).
