# Velocity

Velocity is the gradient editor. You place colour stops along a line, choose how the space between stops is filled, and Aerolux converts each step to a Launchpad palette index. In Aerolux files and in the Output card, that palette index is called a velocity.

The editor starts with two stops. Index 1 sits at position 0 and index 48 sits at position 1. The starting settings are 16 steps, RGB nearest, Linear easing, Shortest HSL direction, hue shift 0, anti repeat on, no tint and no brightness envelope.

## Pages in this section

[Interface](interface.md) describes the layout of the Velocity screen and the controls in each card.

[Gradients](gradients.md) covers stops, steps, the five algorithms, all 13 easings, HSL direction, hue shift, tint, brightness envelopes, repeated colours and Auto-fix.

[Palette](palette.md) covers the 128 entry palette, the invalid index 0, the grey, deep and pastel regions, sort modes, pick filters and custom palettes from Settings.

[Output and presets](output-and-presets.md) covers the Output card text format, Save, Copy and Export .txt, session history, undo and redo, and the presets overlay.

[Complementary gradients](complementary.md) covers the eight generated partner gradients, the role and phase offset controls, and what Load changes in the editor.

[Automation](automation.md) covers the Python script generator in the Automation card, its variation packs, and how to run the generated `aerolux_batch.py` file outside Aerolux.

[Airbot in Velocity](airbot-in-velocity.md) covers the generative Airbot panel and the agentic Airbot panel, including image attachment and image projector limits.

[Launchpad preview and MIDI](midi-preview.md) covers device connection, live sending, animation playback, and injecting a gradient into a `.mid` file for Ableton.

## Steps up to 32

The Steps slider in the editor allows 2 to 32 steps and is labelled with a maximum of 32. Project loading, text import, the Python panel and agentic Airbot step actions all accept the full 2 to 32 range. Static Launchpad sending fills four rows of eight pads, for steps 1 to 32 in order. Preset length tags also run from 2 to 32 steps.

If you attempt to send a gradient that is longer than 16 steps directly to Eyedrop, Aerolux will warn you and prevent this action. You will only be able to send gradients of length 16 and below.

## Related pages

[Documentation home](../index.md), [Kinetic](../kinetic/index.md), [Airbot](../airbot/index.md), [MIDI](../midi/index.md) and [Settings](../reference/settings.md).
