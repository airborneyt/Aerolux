# Stage

The Stage is Kinetic's device arrangement. It is opened from the Stage button in the Kinetic header, and it is the only interface that edits the project's device list. The Stage decides where each Launchpad sits in the shared canvas, how it is rotated, how bright it is, whether it is enabled, and which MIDI output port it uses.

## Pages in this section

- [Devices and placement](devices-and-placement.md): adding devices, moving and rotating them, layers, naming, brightness, primary device and the Logo or Mode light preference.
- [Multi-device canvas](multi-device-canvas.md): how one field is sampled across several devices, how previews are tiled, and what happens with device-specific Output targets.

## TL;DR

Author effects in canvas coordinates. Place devices in the Stage. Each device samples the canvas region under its own 10 by 10 footprint, rotated and translated into place. A sweep authored across a 30 unit wide canvas therefore appears to travel from the left Launchpad to the right Launchpad without any per-device animation.

There is no maximum device count in the Stage interface. In practice you are limited by USB bandwidth, MIDI ports your operating system exposes, and your own ability to read the preview.

## Defaults

A new Stage device starts with:

- Instance name LP 1, LP 2, and so on, editable up to 32 characters.
- Position chosen by automatic placement (see below), rotation 0 degrees.
- Layer assigned automatically above existing devices when added.
- Device enabled, which can be disabled.
- Logo light preference, palette display mode.
- No MIDI port connected until you choose one.

The first device in a new project is primary. Exactly one device is primary at a time. Removing the primary promotes the first remaining device.
