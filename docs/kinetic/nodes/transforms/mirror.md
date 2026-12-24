# Mirror node

`mirror` is a transform node that reflects its input across an axis or folds it into radial symmetry around a pivot, with the inspector preview illustrating how sample coordinates fold.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Symmetry** (`mode`) | Choice | Horizontal | Horizontal, Vertical, Radial | Reflection layout; **Horizontal** and **Vertical** fold across the pivot axes. |
| **Keep side** (`keep`) | Choice | Left / top | Left / top, Right / bottom | Used in **Radial** mode to select the retained side. |
| **Divisions** (`divisions`) | Integer | `6` | `2` to `24` | **Radial** mode slice count; uses even divisions. |
| **Axis angle** (`axisAngle`) | Number | `0°` | `-180°` to `180°` | **Radial** mode symmetry orientation; animatable via automation lane. |
| **Pivot X** (`pivotX`) | Number | `4.5` | `-20` to `20` | Animatable via automation lane; defaults to one grid midpoint. |
| **Pivot Y** (`pivotY`) | Number | `4.5` | `-20` to `20` | Animatable via automation lane; defaults to one grid midpoint. |

## Behaviour

**Horizontal** and **Vertical** reflect sample lookups across the corresponding axis passing through `(pivotX, pivotY)`. **Radial** mode partitions the area around the pivot into slices (using even **Divisions**) and mirrors alternating sectors, using **Keep side** to choose which side anchors the symmetry.

## Example

Switch **Symmetry** to **Radial**, set **Divisions** to `8` for an eight-part pattern, and animate **Axis angle** to rotate the symmetry field.

## Notes

* **Input & bypass:** Requires an input and passes it through unchanged when bypassed; see [Graphs and connections](../../graphs-and-connections.md).
* **Automation:** **Axis angle**, **Pivot X**, and **Pivot Y** support automation lanes.

Return to [Transforms](index.md).