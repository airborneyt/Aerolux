# Flip node

`flip` is a transform node that reflects its input field horizontally, vertically, diagonally, or in combinations around a pivot — turning the layout over without selecting a single side to preserve.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Flip X** (`flipX`) | Toggle | On | On / Off | Mirrors horizontally around **Pivot X**. |
| **Flip Y** (`flipY`) | Toggle | Off | On / Off | Mirrors vertically around **Pivot Y**. |
| **Diagonal** (`diagonal`) | Choice | Off | Off, Main (`\`), Anti (`/`) | Reflects across the main or anti-diagonal passing through the pivot. |
| **Pivot X** (`pivotX`) | Number | `4.5` | `-50` to `50` | Animatable via automation lane; defaults to one grid midpoint. |
| **Pivot Y** (`pivotY`) | Number | `4.5` | `-50` to `50` | Animatable via automation lane; defaults to one grid midpoint. |

## Behaviour

**Flip** remaps sample coordinates around `(pivotX, pivotY)` — defaulting to `(4.5, 4.5)`, the centre of a single device grid. **Main** reflects across the top-left to bottom-right diagonal through the pivot; **Anti** reflects across the top-right to bottom-left diagonal. Enabling both **Flip X** and **Flip Y** yields a `180°` rotation without interpolation blur, and pairing a diagonal flip with **Flip X** or **Flip Y** produces `90°` rotations. Turning all flips off passes the input through unchanged.

## Example

Enable both **Flip X** and **Flip Y** on a directional pattern to invert it `180°` around `(4.5, 4.5)`, or automate **Pivot X** and **Pivot Y** to sweep the reflection axes across the canvas.

## Notes

* **Input & bypass:** Requires an input and passes it through unchanged when bypassed; see [Graphs and connections](../../graphs-and-connections.md).
* **Automation:** **Pivot X** and **Pivot Y** support automation lanes for moving pivot centres.

Return to [Transforms](index.md).