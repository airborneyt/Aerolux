# Math node

`math` is a utility node that performs per-channel arithmetic across **Input A** and **Input B**, or clamps and remaps a single field. When only one input is lit at a sample point, that field passes through; **Clamp** and **Remap** operate on **Input A**, while the remaining modes evaluate both inputs.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Operation** (`operation`) | Choice | Add | Add, Subtract, Multiply, Divide, Modulo, Clamp, Remap, Lerp | Controls active parameters; **Clamp** and **Remap** use **Input A** only. |
| **Min** (`minVal`) | Number | `0` | `0` to `63` | Output minimum for **Clamp** and **Remap**. |
| **Max** (`maxVal`) | Number | `63` | `0` to `63` | Output maximum for **Clamp** and **Remap**. |
| **Low** (`lowVal`) | Number | `0` | `0` to `63` | Input minimum for **Remap**. |
| **High** (`highVal`) | Number | `63` | `0` to `63` | Input maximum for **Remap**. |

## Behaviour

**Clamp** bounds each **Input A** channel between **Min** and **Max**. **Remap** rescales values from `[lowVal, highVal]` into `[minVal, maxVal]`. **Lerp** computes the midpoint between **Input A** and **Input B**. **Divide** returns `0` on channels where the divisor is zero; **Modulo** does not guard against zero divisors and should be avoided if **Input B** can be zero.

## Example

Route a **Waveform** into **Math** set to **Clamp** with a narrowed **Min** and **Max** range to cap peak brightness.

## Notes

* **Conditional inspector controls:** Only parameters relevant to the active **Operation** are displayed.
* **Division safety:** **Divide** zeroes out division-by-zero channels, whereas **Modulo** lacks zero-divisor protection.
* **Graph rules:** Bypass, active-range, and connection semantics follow [Graphs and connections](../../graphs-and-connections.md).

Return to [Utility](index.md).