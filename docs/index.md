# The Library

Welcome to the Library! This is where you'll find all the documentation and guides you need to navigate and use Aerolux. The tutorials and guides have been written with clarity and ease of understanding in mind. If you ever have trouble with a particular feature or need further assistance, feel free to reach out to Airborne through his [Discord server](https://discord.gg/PfktWrR).

Aerolux is a Launchpad lightshow production suite made by Airborne. Aerolux is built and tested around the Novation Launchpad Pro. Its internal canvas and MIDI design may suit other MIDI grid controllers in principle, but Aerolux currently produces Launchpad SysEx for hardware output and Launchpad note layouts for MIDI files, so other hardware may not work as intended.

## Start here

- [Introduction](introduction.md): what Aerolux is and how its parts fit together.
- [Getting started](getting-started/index.md): install Aerolux, connect a device, and make a first lightshow.
- [Workflow](workflow.md): the order most shows are built in, from gradient to exported MIDI file.

## The editors

- [Velocity](velocity/index.md): gradient building for Launchpad palettes, with presets, complementary gradients, Python batch generation, a Launchpad preview and optional Airbot generation.
- [Kinetic](kinetic/index.md): node-based visual programming on an infinite canvas, with generators, shapes, transforms, colour, temporal, utility, simulation and particle modifier nodes.
- [Stage](stage/index.md): Kinetic's device placement. The Stage arranges one or more Launchpad grids in a shared canvas so a single effect can span several devices.
- [Ambience](ambience/index.md): a live, audio-reactive atmosphere engine that drives a Launchpad from layered generative modes and music analysis.
- [Airbot](airbot/index.md): optional AI assistance for Kinetic graphs and Velocity gradients, using a local llama.cpp model or an external OpenAI-compatible endpoint.

## Reference

- [MIDI](midi/index.md): how Aerolux sends SysEx to a Launchpad, how palette colours are snapped, and how MIDI files are exported and imported.
- [Compatibility](compatibility/index.md): what is tested, what the Launchpad Pro layout expects, and what to expect from other MIDI grid controllers.
- [Reference index](reference/index.md)
- [Keyboard shortcuts](reference/keyboard-shortcuts.md)
- [Settings](reference/settings.md)
- [Project files](reference/project-files.md): the .alx format, what is saved, and what is not.
- [Terminology](reference/terminology.md)

## Help

- [FAQ](faq.md)
- [Troubleshooting](troubleshooting/index.md)

If you are new to Launchpad lightshows, read [Introduction](introduction.md) first, then work through [Creating your first lightshow](getting-started/creating-your-first-lightshow.md). If you already know the traditional pad-by-pad approach, the [Workflow](workflow.md) page explains how Velocity gradients and Kinetic graphs replace the slow parts of that process.

Aerolux is not a Novation product and it is not affiliated with Novation.