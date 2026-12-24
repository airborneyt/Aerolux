# Logic node

`logic` is a utility node that applies boolean or comparison operations across two input fields, quantising output channels to `0` or `63`. Use it for hard intersections or binary gating instead of **Mask**'s graduated luminance response.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Operation** (`operation`) | Choice | AND | AND, OR, NOT, XOR, Compare | Boolean or comparison rule; **NOT** uses **Input A** only. |
| **Compare Mode** (`compareMode`) | Choice | Equal | Equal, Greater, Less, Greater or Equal, Less or Equal | Active when **Operation** is set to **Compare**. |

## Behaviour

Non-zero channel values evaluate as true, and output channels resolve to `0` or `63`. **AND**, **OR**, **XOR**, and **Compare** read both inputs, while **NOT** inverts **Input A** and ignores **Input B**. In **Compare** mode, **Compare Mode** selects the relation between inputs, subject to a per-channel quirk: the red channel tests zero vs. non-zero presence, whereas green and blue compare their `0` to `63` magnitudes directly.

## Example

Wire a hard-edged shape and an effect into **Logic** with **Operation = AND** to produce a crisp binary cutout.

## Notes

* **Red-channel comparison:** Account for the red channel's zero/non-zero comparison rule when using **Compare**.
* **Luminance fallback:** See [Mask](mask.md) if you need soft, graduated edge transitions.
* **Graph rules:** Bypass and connection semantics follow [Graphs and connections](../../graphs-and-connections.md).

Return to [Utility](index.md).