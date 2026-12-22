# Launchpad Pro

Aerolux is built and tested primarily around the **Novation Launchpad Pro**. Internally, Aerolux models the controller's programming grid using a 10 × 10 coordinate space — an 8 × 8 main pad grid surrounded by four rows of edge buttons, a **Setup** light, and a shared **Logo / Mode** light.

## Hardware assumptions

Aerolux expects the following protocol and grid conventions when communicating with a Launchpad Pro:

* **Grid coordinates:** An 8 × 8 main grid addressed from `(1, 1)` to `(8, 8)` inside a 10 × 10 canvas model that includes edge LEDs.
* **SysEx lighting messages:** Packets beginning with the header `F0 00 20 29 02 10 0B`, followed by pad addresses and 6-bit RGB triples (`0` to `63`), and ending with `F7`. Live output splits updates into chunks of **24 pads** per message.
* **Colour palette:** A 128-entry colour table where index `0` is reserved for off and indices `1` to `127` hold active colours.
* **Export note mapping:** Main grid pads follow the **Launchpad Pro Drum Rack** note layout, alongside dedicated MIDI note numbers for edge buttons.

In **Palette** display mode (the default), Aerolux's Rust backend snaps colours to the nearest active palette entry (`1` to `127`) using squared Euclidean distance in 6-bit RGB space. Switching a Stage device to **SysEx** display mode transmits unsnapped 6-bit RGB values directly so hardware lighting matches the on-screen preview closely — however, exported MIDI files always quantise colours to palette indices.

## Grid details that affect shows

* **Virtual bottom corners:** Aerolux includes two non-existent bottom corner cells so the internal model forms a complete 10 × 10 square. These virtual cells have no physical LEDs or MIDI note numbers and are never sent to hardware.
* **Shared Logo and Mode light:** On hardware, Logo and Mode share a single physical LED (SysEx pad `99`, export note `27`). Aerolux displays both cells separately in the preview so you can inspect them independently, then maps whichever one you select in the device's **Logo or Mode** preference to the physical LED (leaving the other unlit). See [MIDI output](../midi/output.md).
* **Note-based coordinate mapping:** Main grid SysEx addresses follow `row × 10 + column` counting from the bottom-left corner, while edge pads use separate address ranges. Because **Clip Import** maps incoming MIDI files by export note number rather than visual layout alone, files authored for the Drum Rack layout load into the expected cells, whereas files built for a different note layout will appear scrambled.

## Palette expectations

Aerolux uses its built-in 128-entry palette as the default reference for Velocity gradients and Kinetic colour snapping, though you can load a custom default palette in **Settings** or embed a custom palette directly inside a project.

Because MIDI Files store velocity indices rather than raw RGB values, any DAW or lightshow player playing your exported `.mid` files must interpret velocities using the same palette convention to reproduce your colours accurately.

## Recommendations

* **Use a direct wired USB connection** and avoid routing the same physical Launchpad to multiple active outputs simultaneously.
* **Test exported `.mid` files** inside your target DAW or player early to verify that its palette mapping matches Aerolux's indices.
* **Label multi-device rigs clearly** on both the physical controllers and their corresponding Stage tiles, testing each MIDI port individually before running a full show.