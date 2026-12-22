# Triangle node

`triangle` is a stateless shape generator that draws a static triangle in **Equilateral**, **Isosceles**, or **Right-angle** variants — suited to directional cues such as play icons and corner accents.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Size** (`size`) | Number | `4` | `0.2` to `30` | Overall span in canvas units. |
| **Type** (`triangleType`) | Choice | Equilateral | Equilateral, Isosceles, Right-angle | Selects triangle geometry. |
| **Base width** (`apexWidthRatio`) | Number | `1` | `0.05` to `2` | **Isosceles** only; scales base width. |
| **Origin X** (`originX`) | Number | `4.5` | `-20` to `20` | Canvas X centre (defaults to one grid midpoint). |
| **Origin Y** (`originY`) | Number | `4.5` | `-20` to `20` | Canvas Y centre. |
| **Rotation** (`rotation`) | Knob (number) | `0` | `-180°` to `180°` | Shared shape rotation angle. |
| **Filled** (`filled`) | Toggle | On | On / Off | Off draws a thin outline; ignored when **Donut** is On. |
| **Donut** (`donut`) | Toggle | Off | On / Off | Renders a border using **Border thickness**. |
| **Border thickness** (`borderThickness`) | Number | `0.6` | `0.05` to `10` | Active only when **Donut** is On. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | Any value in control range | Applied to lit pixels. |

## Behaviour

**Size** controls overall scale, **Type** selects the geometry variant, and **Base width** widens or narrows the base exclusively in **Isosceles** mode. The shared shape controls govern **Origin X** / **Origin Y**, **Rotation**, fill/border presentation, and **Colour**.

## Example

Set **Type** to **Right-angle** and apply a `45°` **Rotation** so the triangle points into a corner of the **Stage**.

## Notes

* **Variant scoping:** **Base width** has no effect on **Equilateral** or **Right-angle** triangles.
* **Centroid offset:** **Equilateral** shifts slightly relative to the origin so its visual centre aligns with `(originX, originY)`.
* **Donut precedence:** Solid by default; enabling **Donut** switches to a border controlled by **Border thickness** and overrides **Filled**.

Return to [Shapes](index.md) and [Generators](../index.md).