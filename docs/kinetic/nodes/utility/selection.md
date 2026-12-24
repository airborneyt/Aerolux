# Selection node

`selection` is a utility node that either switches between **Input A** and **Input B** based on a red-channel threshold or crossfades between them. If only one input is lit at a sample point, that input passes through.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Mode** (`mode`) | Choice | Switch | Switch, Blend | Selects hard threshold switching or crossfading. |
| **Threshold** (`threshold`) | Number | `0` | `0` to `63` | Animatable via automation lane in **Switch** mode; ignored in **Blend** mode. |
| **Opacity** (`opacity`) | Number | `0.5` | `0` to `1` | Animatable via automation lane in **Blend** mode; crossfade weight from **Input A** to **Input B**. |

## Behaviour

In **Switch** mode, **Selection** compares the red channel of **Input A** against **Threshold**: when the red value exceeds **Threshold** (greater than), it outputs **Input B**; otherwise it outputs **Input A**. In **Blend** mode, **Opacity** interpolates between **Input A** and **Input B** and **Threshold** has no effect. Single-lit sample points fall back to whichever input is active.

## Example

Route a dynamic field into **Input A** so the graph flips to **Input B** whenever the red channel crosses **Threshold**, or switch **Mode** to **Blend** and automate **Opacity** for a smooth crossfade.

## Notes

* **Mode-scoped automation:** **Threshold** is animatable only in **Switch** mode; **Opacity** is animatable only in **Blend** mode.
* **Graph rules:** Bypass, active-range, and connection semantics follow [Graphs and connections](../../graphs-and-connections.md).

Return to [Utility](index.md).