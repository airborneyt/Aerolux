# Shift node

`shift` is a transform node that offsets sample coordinates across the canvas, moving the visible pattern horizontally or vertically between **Stage** devices without altering the underlying input.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **X Shift** (`shiftX`) | Number | `0` | `-100` to `100` canvas units | Animatable via automation lane; positive values shift right. |
| **Y Shift** (`shiftY`) | Number | `0` | `-100` to `100` canvas units | Animatable via automation lane; positive values shift down. |

## Behaviour

**Shift** translates lookup positions before sampling the upstream input. Positive **X Shift** moves the rendered pattern right; positive **Y Shift** moves it down. Offsets do not wrap around boundaries, so patterns pushed outside enabled device footprints disappear from preview and output.

## Example

Automate **X Shift** across a multi-device layout to pan a **Note** or **Sweep** pattern horizontally across the **Stage**.

## Notes

* **Input & bypass:** Requires an input and passes it through unchanged when bypassed; see [Graphs and connections](../../graphs-and-connections.md).
* **No wrapping & clipping:** Coordinates outside active device footprints drop out of preview and output; see [Stage](../../../stage/index.md) for device sampling rules.
* **Automation:** Both **X Shift** and **Y Shift** support automation lanes.

Return to [Transforms](index.md).