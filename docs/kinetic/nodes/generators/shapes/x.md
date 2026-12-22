# X node

`x` is a stateless shape generator that draws a static X from two intersecting bars — suited to marks, crosses, and cancellation accents.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Arm length** (`armLength`) | Number | `3` | `0.2` to `30` | Reach from centre to each arm tip (full span = `2 × armLength`). |
| **Arm width** (`armWidth`) | Number | `1` | `0.05` to `10` | Thickness of each bar in canvas units. |
| **Origin X** (`originX`) | Number | `4.5` | `-20` to `20` | Canvas X centre (defaults to one grid midpoint). |
| **Origin Y** (`originY`) | Number | `4.5` | `-20` to `20` | Canvas Y centre. |
| **Rotation** (`rotation`) | Knob (number) | `0` | `-180°` to `180°` | Shared shape rotation angle. |
| **Filled** (`filled`) | Toggle | On | On / Off | Off draws a thin outline; ignored when **Donut** is On. |
| **Donut** (`donut`) | Toggle | Off | On / Off | Renders a border using **Border thickness**. |
| **Border thickness** (`borderThickness`) | Number | `0.6` | `0.05` to `10` | Active only when **Donut** is On. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | Any value in control range | Applied to lit pixels. |

## Behaviour

**Arm length** sets how far each arm extends from the centre, and **Arm width** controls bar thickness. The shared shape controls govern **Origin X** / **Origin Y**, **Rotation**, fill/border presentation, and **Colour**.

## Example

Pair an **X** and a **Plus** with matching dimensions in a **Blend** node (**Max** mode) to form an eight-point asterisk.

## Notes

* **Internal rotation:** Constructed by applying an internal `45°` rotation to a plus geometry; adding a `45°` **Rotation** aligns it back with a **Plus** orientation.
* **Donut precedence:** Solid by default; enabling **Donut** switches to a border controlled by **Border thickness** and overrides **Filled**.

Return to [Shapes](index.md) and [Generators](../index.md).