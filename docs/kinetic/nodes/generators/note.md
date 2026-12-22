# Note node

`noteNode` is a stateless generator node for hand-authored, pad-by-pad lightshow authoring. You place coloured notes at canvas coordinates and timeline ticks inside the **Note** editor, and the node plays them back as a field.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Pattern** (`pattern`) | Note pattern | Empty (`768` ticks, looping, no notes) | Any valid pattern payload | Editable in the **Note** editor. |
| **Default colour** (`defaultColour`) | Colour or gradient | Palette colour `8` | Any value in control range | Fallback when neither a note nor its row specifies a colour. |

## Behaviour

Each note defines a canvas coordinate, start tick, duration in ticks, velocity (`0` to `1` brightness scale), and optional per-note colour. Notes sharing a position form a lane evaluated in start-tick order:

* **Hold and crossfades:** A note can hold until the next note in its lane begins and blend into that note across a configured tick window using a blend mode.
* **Colour fallback order:** Per-note colour → row default colour for that position → **Default colour**.
* **Looping and bounds:** Patterns specify a tick length and loop flag; looping patterns wrap playback, while non-looping patterns emit nothing outside their length.

## Example

Author a horizontal row of short notes across the middle of the canvas with a `24`-tick hold blend, then wire **Note** into a **Shift** node with an automated **X Shift**. The pattern translates as a unit while preserving its internal rhythm.

## Notes

* **Non-overlapping lanes:** Overlapping notes on the same position are disallowed; editor validation rejects them, and invalid entries are stripped on load.
* **Multi-device placement:** Coordinates live in canvas space, so notes only light pads where a Stage device overlaps that position.
* **Hardware pad entry:** When a Stage device with a connected port fires inside the **Note** editor, held pads while paused insert chord steps at the snapped playhead (matching on-screen pads), and held pads during playback with **Rec** armed record for their held duration, mapped through that device's placement. Hardware presses outside the editor do not insert notes.

Return to [Generators](index.md).