# Hue Shift node

Node ID: `hueShift`
Category: Colour
Kind: Stateless

## Overview

`hueShift` rotates the input colour's hue in **HSL** space, shifting tones while preserving the incoming shape and — apart from conversion rounding — its saturation and lightness.

## Controls

| Control | Default | Range | Notes |
| --- | ---: | ---: | --- |
| **Hue** (`degrees`) | `0°` | `-180°` to `180°` | Animatable. |

Insert **Hue Shift** downstream of a generator or mask to recolour its active pads — for example, keyframing **Hue** across a **Ripple**'s lifetime cycles expanding rings through different hues. In **Palette** display mode and during MIDI export, shifted colours still quantise to the Launchpad palette, so adjacent hue angles may snap to the same index.

Requires an input field and passes that input through unchanged when bypassed. See [Graphs and connections](../../graphs-and-connections.md) for automation lanes and **Active** ranges.
