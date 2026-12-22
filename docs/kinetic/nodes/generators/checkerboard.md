# Checkerboard node

`checkerboard` is a stateless generator node that draws a static checkerboard grid across the canvas. It works well as a mask or alignment pattern when verifying device placement in **Stage**.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Cell size** (`cellSize`) | Number | `1` | `0.1` to `20` | Canvas units per square. |
| **Origin X** (`originX`) | Number | `0` | `-20` to `20` | Horizontal grid offset. |
| **Origin Y** (`originY`) | Number | `0` | `-20` to `20` | Vertical grid offset. |
| **Rotation** (`rotation`) | Knob (number) | `0` | `-180°` to `180°` | Grid rotation angle. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | Any value in control range | Applied to lit squares. |

## Behaviour

**Cell size** sets the width and height of each square in canvas units; **Origin X** and **Origin Y** translate the grid, and **Rotation** tilts it. Roughly half of the squares illuminate, and the field stays static across ticks.

## Example

Route **Checkerboard** into the mask input of a **Mask** node driven by a gradient **Sweep** as its base. The sweep illuminates only alternating squares, producing a segmented chase without extra timing nodes.

## Notes

Because the pattern is static, **Checkerboard** exposes no **Repetitions** or **Loop** controls. Cell sizes smaller than `1` canvas unit can alias against pad centres and flicker when downstream transforms move or rotate the result.

Return to [Generators](index.md).