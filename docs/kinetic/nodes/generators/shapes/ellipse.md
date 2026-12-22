# Ellipse node

`ellipse` is a stateless shape generator that draws a static ellipse with independent horizontal and vertical axes. It suits stretched masks and effects tailored to wide or tall controller layouts.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Width** (`width`) | Number | `5` | `0.2` to `40` | Horizontal axis span in canvas units. |
| **Height** (`height`) | Number | `3` | `0.2` to `40` | Vertical axis span in canvas units. |
| **Origin X** (`originX`) | Number | `4.5` | `-20` to `20` | Canvas X centre (defaults to one grid midpoint). |
| **Origin Y** (`originY`) | Number | `4.5` | `-20` to `20` | Canvas Y centre. |
| **Rotation** (`rotation`) | Knob (number) | `0` | `-180°` to `180°` | Shared shape rotation angle. |
| **Filled** (`filled`) | Toggle | On | On / Off | Off draws a thin outline; ignored when **Donut** is On. |
| **Donut** (`donut`) | Toggle | Off | On / Off | Renders a ring using **Border thickness**. |
| **Border thickness** (`borderThickness`) | Number | `0.6` | `0.05` to `10` | Active only when **Donut** is On. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | Any value in control range | Applied to lit pixels. |

## Behaviour

**Width** and **Height** define the two axes, while the shared shape controls govern **Origin X** / **Origin Y**, **Rotation**, fill/ring mode, and **Colour**.

## Example

Size an **Ellipse** to match the footprint of a wide multi-device **Stage** arrangement and wire it into a **Mask** input so a background effect stays confined to active controllers rather than empty canvas space.

## Notes

* **Rotation bounds:** **Rotation** tilts the ellipse independently of **Width** and **Height**; a rotated ellipse extends beyond its unrotated bounding box, so allow extra canvas margin.
* **Donut precedence:** Solid by default; enabling **Donut** switches to a border controlled by **Border thickness** and overrides **Filled**.

Return to [Shapes](index.md) and [Generators](../index.md).