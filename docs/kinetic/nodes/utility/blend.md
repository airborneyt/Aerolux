# Blend node

`blend` is a utility node that combines two input fields channel by channel, using **Input A** (upper port) and **Input B** (lower port). If one input is unlit at a sample point, the other passes through; if both are unlit, output is unlit.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Blend mode** (`mode`) | Choice | Normal | Normal, Add, Subtract, Multiply, Divide, Max | Per-channel combination rule. |
| **Opacity** (`opacity`) | Number | `1` | `0` to `1` | Blending weight applied to the combination. |

## Behaviour

**Normal** blends toward **Input B** according to **Opacity**. **Add** sums channels (clamping toward the `63` channel maximum), **Subtract** and **Multiply** operate per channel, **Divide** returns **Input A** where the divisor is effectively zero, and **Max** retains the brighter channel value.

## Example

Wire a **Sweep** into **Input A** and a **Ripple** into **Input B**, select **Add**, and lower **Opacity** if the combined output clips or becomes too bright.

## Notes

* **Bypass & fallback:** Bypassing passes **Input A** through; no special setup is required beyond wiring inputs.
* **Graph rules:** See [Graphs and connections](../../graphs-and-connections.md) for port ordering and evaluation behaviour.

Return to [Utility](index.md).