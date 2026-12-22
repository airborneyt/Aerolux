# Velocity

Velocity is Aerolux's gradient editor. Place colour stops along a track, choose how colours between stops are calculated, and set the number of output steps. Aerolux matches each step to a Launchpad palette index. In the **Output** card and project files, these indices are called velocities.

A new gradient starts with palette index `1` at position `0` and index `48` at position `1`. It defaults to **16** steps, **RGB nearest** matching, and **Linear** easing — you can change the starting algorithm and easing in **Settings**.

## Pages in this section

* [Interface](interface.md): The Velocity workspace and its controls.
* [Gradients](gradients.md): Stops, steps, interpolation algorithms, easing, hue shift, tint, brightness envelopes, and repeated colours.
* [Palette](palette.md): Palette entries, sorting, filters, and custom palettes.
* [Output and presets](output-and-presets.md): Output text, copying and exporting, history, undo, and presets.
* [Complementary gradients](complementary.md): Generating partner gradients and loading results.
* [Automation](automation.md): Writing and running Python scripts for gradient variations.
* [Airbot in Velocity](airbot-in-velocity.md): Generating gradients from text or images, or editing an open gradient.
* [Launchpad preview and MIDI](midi-preview.md): Connecting hardware, sending or animating gradients, and working with MIDI files.

## Gradient steps

The **Steps** control accepts **2 to 32** output steps. Project loading, text import, Python automation, and agentic Airbot step actions all share this same range. Static Launchpad preview displays up to **32** steps across four rows of eight pads—see [Launchpad preview and MIDI](midi-preview.md) for layout and hardware details.

## Related pages

* [Kinetic](../kinetic/index.md): Use the current Velocity gradient as a colour source for nodes.
* [MIDI](../midi/index.md): Hardware routing, palette mapping, and file formats.
* [Settings](../reference/settings.md): Configure default gradient behaviour.