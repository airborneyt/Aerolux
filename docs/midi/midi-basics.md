# MIDI basics

Kinetic places events along a timeline measured in **ticks**, while exported MIDI Files store pad colours as MIDI note velocities mapped to a colour palette. Understanding how Aerolux handles timing and palette indices explains why an exported lightshow can play back with accurate rhythm in another program yet display different colours.

## Ticks and tempo

* **Tempo and TimeDiv:** Project speed is measured in **beats per minute (BPM)**, while **TimeDiv** defines how many Kinetic ticks equal one beat (and sets the ticks-per-quarter-note header when Aerolux exports a MIDI File).
* **Tick rate formula:** Aerolux calculates ticks per second using `BPM × TimeDiv ÷ 60`.
* **Default timing:** A new project defaults to **120 BPM** and a **TimeDiv** of **96**, producing **192 ticks per second** — meaning a `768`-tick sequence lasts exactly four seconds.

Each node reference page specifies whether a parameter uses ticks, seconds, degrees, or canvas units. When you adjust the project BPM, parameters measured in ticks remain anchored to their exact beat positions, whereas parameters defined in seconds shift relative to the beat.

## Palette indices and colour

Aerolux's default Launchpad palette holds **128 entries** numbered `0` to `127`, where each entry defines red, green, and blue values in 6-bit range (`0` to `63`). Index `0` represents **off** and is skipped during colour snapping, leaving **127** usable colours. Projects can embed a custom palette, and you can configure a custom default palette in **Settings**.

* **Kinetic snapping:** Internal Kinetic fields carry full 6-bit RGB colours. Whenever a feature requires a palette index, Aerolux matches each colour to the closest usable palette entry in RGB space.
* **Velocity gradients:** Velocity calculates smooth transitions between gradient stops using your chosen algorithm, then snaps each resulting step to the nearest palette index.

Because exported MIDI files record **palette indices** as note velocities rather than raw RGB data, playing the same `.mid` file against a different palette table will change the colours displayed on your pads.

## Kinetic MIDI files

* **MIDI export:** Writes a **Format 0** MIDI File containing a single track, a tempo meta-event, and note events on **MIDI channel 0**. Note numbers follow the **Launchpad Pro Drum Rack** layout, and note velocity encodes the palette index (`0` turns a pad off). Channel 0 is strictly a file convention and does not affect live hardware output.
* **Clip Import:** Reads MIDI files, importing note on/off events and tempo changes before mapping note numbers through the Launchpad Pro layout. See [MIDI output](output.md) for the note mapping and [Clip Import](../kinetic/nodes/generators/clip-import.md) for node settings.

## Live output

During live playback, Aerolux sends **SysEx** lighting packets directly to connected Launchpads rather than MIDI note events — meaning MIDI channels and note velocities do not apply to live hardware lighting.

* **Palette display mode:** Snaps colours to active palette entries before transmitting them to hardware.
* **SysEx display mode:** Sends unsnapped 6-bit RGB colour values directly to the controller.

See [Devices](devices.md) for port connection behaviour.