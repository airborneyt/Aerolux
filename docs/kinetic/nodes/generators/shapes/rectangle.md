# Rectangle node

`rectangle` is a stateless shape generator that draws a static rectangle with independent width and height — suited to bars, panels, and controller-sized masks.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Width** (`width`) | Number | `5` | `0.2` to `40` | Horizontal span in canvas units. |
| **Height** (`height`) | Number | `3` | `0.2` to `40` | Vertical span in canvas units. |
| **Origin X** (`originX`) | Number | `4.5` | `-20` to `20` | Canvas X centre (defaults to one grid midpoint). |
| **Origin Y** (`originY`) | Number | `4.5` | `-20` to `20` | Canvas Y centre. |
| **Rotation** (`rotation`) | Knob (number) | `0` | `-180°` to `180°` | Shared shape rotation angle. |
| **Filled** (`filled`) | Toggle | On | On / Off | Off draws a thin outline; ignored when **Donut** is On. |
| **Donut** (`donut`) | Toggle | Off | On / Off | Renders a frame using **Border thickness**. |
| **Border thickness** (`borderThickness`) | Number | `0.6` | `0.05` to `10` | Active only when **Donut** is On. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | Any value in control range | Applied to lit pixels. |

## Behaviour

**Width** and **Height** set the horizontal and vertical spans, while the shared shape controls govern **Origin X** / **Origin Y**, **Rotation**, fill/frame mode, and **Colour**.

## Example

Set **Rectangle** to `9` by `9` units centred on a controller and feed it into a **Mask** node to isolate an effect to one device on a multi-device **Stage**.

## Notes

* **Axis alignment:** Aligned to the canvas axes before **Rotation** is applied.
* **Donut precedence:** Solid by default; enabling **Donut** switches to a frame controlled by **Border thickness** and overrides **Filled**.

Return to [Shapes](index.md) and [Generators](../index.md).