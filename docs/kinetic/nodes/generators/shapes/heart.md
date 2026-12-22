# Heart node

`heart` is a stateless shape generator that draws a scalable heart using the shared shape controls.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Size** (`size`) | Number | `9` | `0.2` to `30` | Overall span of the heart in canvas units. |
| **Origin X** (`originX`) | Number | `4.5` | `-20` to `20` | Canvas X centre (defaults to one grid midpoint). |
| **Origin Y** (`originY`) | Number | `4.5` | `-20` to `20` | Canvas Y centre. |
| **Rotation** (`rotation`) | Knob (number) | `0` | `-180°` to `180°` | Shared shape rotation angle. |
| **Filled** (`filled`) | Toggle | On | On / Off | Off draws a thin outline; ignored when **Donut** is On. |
| **Donut** (`donut`) | Toggle | Off | On / Off | Renders a border using **Border thickness**. |
| **Border thickness** (`borderThickness`) | Number | `0.6` | `0.05` to `10` | Active only when **Donut** is On. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | Any value in control range | Applied to lit pixels. |

## Behaviour

**Size** controls the overall span, while the shared shape controls set **Origin X** / **Origin Y**, **Rotation**, fill/border mode, and **Colour**. The contour is sampled from a fixed `128`-point parametric curve.

## Example

Automate **Size** on **Heart** from small to large in the inspector, then feed it into a **Mask** node over a slow **Ripple** field so the expanding rings stay framed inside the heart.

## Notes

* **Curve approximation:** Uses the shared shape wrapper for **Donut** and outline modes, but the outline approximates the `128`-point parametric curve at the active **Size**.
* **Donut precedence:** Solid by default; enabling **Donut** switches to a border controlled by **Border thickness** and overrides **Filled**.

Return to [Shapes](index.md) and [Generators](../index.md).