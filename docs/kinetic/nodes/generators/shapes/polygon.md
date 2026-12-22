# Polygon node

`polygon` is a stateless shape generator that draws a static regular polygon with configurable side count — covering hexagons, octagons, and other symmetric frames.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Size** (`size`) | Number | `4` | `0.2` to `30` | Overall span across the polygon in canvas units. |
| **Sides** (`sides`) | Integer | `6` | `3` to `16` | Regular polygon edge count. |
| **Origin X** (`originX`) | Number | `4.5` | `-20` to `20` | Canvas X centre (defaults to one grid midpoint). |
| **Origin Y** (`originY`) | Number | `4.5` | `-20` to `20` | Canvas Y centre. |
| **Rotation** (`rotation`) | Knob (number) | `0` | `-180°` to `180°` | Shared shape rotation angle. |
| **Filled** (`filled`) | Toggle | On | On / Off | Off draws a thin outline; ignored when **Donut** is On. |
| **Donut** (`donut`) | Toggle | Off | On / Off | Renders a border using **Border thickness**. |
| **Border thickness** (`borderThickness`) | Number | `0.6` | `0.05` to `10` | Active only when **Donut** is On. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | Any value in control range | Applied to lit pixels. |

## Behaviour

**Size** sets the polygon span and **Sides** sets vertex count from `3` to `16`, while the shared shape controls govern **Origin X** / **Origin Y**, **Rotation**, fill/border mode, and **Colour**.

## Example

Enable **Donut** on a `6`-sided **Polygon** to frame a central effect, then feed it into a radial **Mirror** for a kaleidoscope layout.

## Notes

* **Orientation vs. Triangle:** A `3`-sided **Polygon** uses vertex alignment that differs from the dedicated **Triangle** node; adjust **Rotation** if you need an edge to sit flat.
* **Donut precedence:** Solid by default; enabling **Donut** switches to a border controlled by **Border thickness** and overrides **Filled**.

Return to [Shapes](index.md) and [Generators](../index.md).