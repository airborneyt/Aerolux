# Square node

`square` is a stateless shape generator that draws a static square aligned to canvas axes prior to rotation — the most direct rectangular mask and frame primitive.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Size** (`size`) | Number | `4` | `0.2` to `30` | Side length in canvas units. |
| **Origin X** (`originX`) | Number | `4.5` | `-20` to `20` | Canvas X centre (defaults to one grid midpoint). |
| **Origin Y** (`originY`) | Number | `4.5` | `-20` to `20` | Canvas Y centre. |
| **Rotation** (`rotation`) | Knob (number) | `0` | `-180°` to `180°` | Shared shape rotation angle. |
| **Filled** (`filled`) | Toggle | On | On / Off | Off draws a thin outline; ignored when **Donut** is On. |
| **Donut** (`donut`) | Toggle | Off | On / Off | Renders a frame using **Border thickness**. |
| **Border thickness** (`borderThickness`) | Number | `0.6` | `0.05` to `10` | Active only when **Donut** is On. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | Any value in control range | Applied to lit pixels. |

## Behaviour

**Size** sets the side length, while the shared shape controls govern **Origin X** / **Origin Y**, **Rotation**, fill/frame presentation, and **Colour**.

## Example

Disable **Filled** on **Square**, enable **Donut**, and increase **Border thickness** to frame a single controller in a rectangular border.

## Notes

* **Outline vs. Donut:** With **Filled** off and **Donut** off, rendering falls back to a fixed thin stroke; **Border thickness** only takes effect when **Donut** is enabled.
* **Donut precedence:** Solid by default; enabling **Donut** switches to a frame controlled by **Border thickness** and overrides **Filled**.

Return to [Shapes](index.md) and [Generators](../index.md).