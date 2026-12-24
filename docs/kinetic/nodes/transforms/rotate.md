# Rotate node

`rotate` is a transform node that remaps sample coordinates around a pivot point, turning the visible field without modifying the upstream input.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Rotation** (`degrees`) | Number | `0°` | `-180°` to `180°` | Animatable via automation lane; angle in degrees. |
| **Pivot X** (`pivotX`) | Number | `0` | `-50` to `50` | Canvas units; defaults to the canvas origin. |
| **Pivot Y** (`pivotY`) | Number | `0` | `-50` to `50` | Canvas units; defaults to the canvas origin. |

## Behaviour

**Rotate** transforms lookup coordinates around `(pivotX, pivotY)` before sampling the input field. Because the default pivot is `(0, 0)`, set both **Pivot X** and **Pivot Y** to `4.5` to spin around the centre of a single device placed at the origin. Automating **Rotation** sweeps the pattern over time.

## Example

Set **Pivot X** and **Pivot Y** to `4.5`, then automate **Rotation** from `-180°` to `180°` to spin a pattern around a single device grid.

## Notes

* **Input & bypass:** Requires an input and passes it through unchanged when bypassed; see [Graphs and connections](../../graphs-and-connections.md).
* **Sampling aliasing:** Sampling at pad positions can introduce aliasing on fine details at non-orthogonal angles.
* **Automation:** **Rotation** supports automation lanes; **Pivot X** and **Pivot Y** are not marked animatable in the current definition.

Return to [Transforms](index.md).