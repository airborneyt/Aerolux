# MIDI

Aerolux uses MIDI across two distinct pathways: **live hardware connections** that transmit lighting messages directly to your Launchpad, and **exported MIDI show files** that record pad state changes as standard MIDI note events using Launchpad Pro note numbers and colour palette indices.

These two pathways operate independently — an active hardware connection does not alter how MIDI files are formatted, and exported MIDI files store palette index numbers rather than raw RGB values. To reproduce your colours and pad positions accurately, any DAW or lightshow player reading an exported MIDI file must use the same pad layout and colour palette.

## Pages in this section

* [MIDI basics](midi-basics.md): Ticks, tempo, palette indices, and 6-bit RGB colour values.
* [Input](input.md): Using Launchpad pad presses inside the Kinetic **Note** node editor.
* [Output](output.md): Live hardware lighting, Standard MIDI File export, and Clip Import.
* [Devices](devices.md): Connecting, managing, and troubleshooting MIDI ports.