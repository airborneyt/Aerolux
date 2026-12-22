# Compatibility

Aerolux keeps its node graph and canvas separate from specific hardware protocols. While you can design effects for any layout on the canvas, driving physical lights requires a device profile that translates canvas coordinates onto your controller's pads and lighting protocol.

## Pages in this section

* [Launchpad Pro](launchpad-pro.md): Details on the hardware target and the pad layout used by Kinetic.
* [Other MIDI controllers](other-midi-controllers.md): Current behaviour with other unverified Launchpad models, third-party controllers, and virtual MIDI ports.

## Compatibility summary

| Feature or target | Support status |
| --- | --- |
| **Launchpad Pro Mk1 hardware output** | Fully tested and verified target. |
| **Other Launchpad models with a listed profile** | Lighting protocols are implemented, though physical units have not been verified in this build. See [Hardware protocols](../midi/launchpad-hardware.md). |
| **Other MIDI grid controllers** | Not officially supported — Aerolux does not provide device profiles or generic RGB pad translation for third-party controllers. |
| **Kinetic MIDI files** | Exported using the Launchpad Pro Drum Rack layout and palette indices; receiving software must follow those conventions to render colours accurately. |
| **Hardware input in Kinetic** | Pad presses are used inside the **Note** node editor for step entry and live recording, rather than controlling the main graph canvas. |

See the [MIDI reference](../midi/index.md) for full details on how Aerolux maps MIDI notes and transmits hardware output.