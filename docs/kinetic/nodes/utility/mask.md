# Mask node

`mask` is a utility node that uses **Input A** as a luminance mask to gate and scale the base field on **Input B** — black hides the base field, white preserves full strength, and grey dims it proportionally.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| — | — | — | — | No user-configurable parameters. |

## Behaviour

**Mask** converts **Input A** to luminance using Rec. 709 weighting (green contributes more than red and blue) and multiplies the colour channels of **Input B** by that factor. Both inputs must be lit at a sample point for output to appear; the result retains **Input B**'s colour rather than tinting it with the mask.

## Example

Wire a **Circle** into **Input A** and a **Sweep** into **Input B** so the moving band is revealed inside the circular aperture.

## Notes

* **Bypass fallback:** Bypassing **Mask** passes **Input A** straight through rather than **Input B**.
* **Hard intersection alternative:** Use [Logic](logic.md) in **AND** mode when you want a binary on/off cutout instead of graduated luminance dimming.
* **Graph rules:** See [Graphs and connections](../../graphs-and-connections.md) for port ordering and evaluation details.

Return to [Utility](index.md).