# Circle node

`circle` is a stateless shape generator that draws a static disc — the core round primitive for masks, backdrops, and radial effects.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Size** (`size`) | Number | `4` | `0.2` to `30` | Disc diameter in canvas units. |
| **Origin X** (`originX`) | Number | `4.5` | `-20` to `20` | Canvas X centre (defaults to one grid midpoint). |
| **Origin Y** (`originY`) | Number | `4.5` | `-20` to `20` | Canvas Y centre. |
| **Rotation** (`rotation`) | Knob (number) | `0` | `-180°` to `180°` | Shared shape rotation angle. |
| **Filled** (`filled`) | Toggle | On | On / Off | Off draws a thin outline; ignored when **Donut** is On. |
| **Donut** (`donut`) | Toggle | Off | On / Off | Renders a ring using **Border thickness**. |
| **Border thickness** (`borderThickness`) | Number | `0.6` | `0.05` to `10` | Active only when **Donut** is On. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | Any value in control range | Applied to lit pixels. |

## Behaviour

**Size** sets the disc diameter, while the shared shape controls govern **Origin X** / **Origin Y**, **Rotation**, fill/ring mode, and **Colour**.

## Example

Route **Circle** into the mask input of a **Mask** node to confine a **Sweep** field to a disc, or feed it into a **Scale** node to animate a pulsing backdrop.

## Notes

* **Donut precedence:** Solid by default; enabling **Donut** switches to a ring governed by **Border thickness** and overrides **Filled**.

Return to [Shapes](index.md) and [Generators](../index.md).