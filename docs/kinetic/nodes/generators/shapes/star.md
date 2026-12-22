# Star node

`star` is a stateless shape generator that draws a static star with configurable point count and sharpness — suited to accents and centrepieces.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Size** (`size`) | Number | `4` | `0.2` to `30` | Outer span in canvas units. |
| **Points** (`points`) | Integer | `5` | `3` to `12` | Number of star points. |
| **Point sharpness** (`innerRadiusRatio`) | Number | `0.5` | `0.1` to `0.95` | Ratio of inner to outer radius; lower values produce sharper points. |
| **Origin X** (`originX`) | Number | `4.5` | `-20` to `20` | Canvas X centre (defaults to one grid midpoint). |
| **Origin Y** (`originY`) | Number | `4.5` | `-20` to `20` | Canvas Y centre. |
| **Rotation** (`rotation`) | Knob (number) | `0` | `-180°` to `180°` | Shared shape rotation angle. |
| **Filled** (`filled`) | Toggle | On | On / Off | Off draws a thin outline; ignored when **Donut** is On. |
| **Donut** (`donut`) | Toggle | Off | On / Off | Renders a border using **Border thickness**. |
| **Border thickness** (`borderThickness`) | Number | `0.6` | `0.05` to `10` | Active only when **Donut** is On. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | Any value in control range | Applied to lit pixels. |

## Behaviour

**Size** sets the outer span, **Points** sets vertex count from `3` to `12`, and **Point sharpness** controls the inner-to-outer radius ratio (lower values yield sharper spikes). The shared shape controls govern **Origin X** / **Origin Y**, **Rotation**, fill/border presentation, and **Colour**.

## Example

Position a `5`-pointed **Star** at `(4.5, 4.5)` and route it into a **Rotate** node with an automated rotation angle for a slow spin.

## Notes

* **Extreme sharpness:** Very low **Point sharpness** values form narrow spikes that can drop between pads; very high values approach a regular polygon.
* **Donut precedence:** Solid by default; enabling **Donut** switches to a border controlled by **Border thickness** and overrides **Filled**.

Return to [Shapes](index.md) and [Generators](../index.md).