# Scale node

`scale` is a transform node that enlarges or shrinks its input field around a pivot point without modifying the underlying pattern.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Scale** (`scale`) | Number | `1` | `0.05` to `8` | Animatable via automation lane; `> 1` enlarges, `< 1` shrinks. |
| **Pivot X** (`pivotX`) | Number | `0` | `-50` to `50` | Canvas units; defaults to the canvas origin. |
| **Pivot Y** (`pivotY`) | Number | `0` | `-50` to `50` | Canvas units; defaults to the canvas origin. |

## Behaviour

**Scale** remaps sample lookups radially relative to `(pivotX, pivotY)` before reading the upstream input. Because the default pivot is `(0, 0)`, set **Pivot X** and **Pivot Y** to `4.5` to zoom around the centre of a single device at the origin. Automating **Scale** creates zooms or rhythmic pulses.

## Example

Set **Pivot X** and **Pivot Y** to `4.5`, then automate **Scale** between `0.5` and `2` to pulse a pattern inward and outward around a single device grid.

## Notes

* **Input & bypass:** Requires an input and passes it through unchanged when bypassed; see [Graphs and connections](../../graphs-and-connections.md).
* **Grid sampling loss:** Shrinking compresses multiple sample positions between pads, while enlarging stretches existing samples across the grid.
* **Automation:** **Scale** supports automation lanes; **Pivot X** and **Pivot Y** are not marked animatable in the current definition.

Return to [Transforms](index.md).