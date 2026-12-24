# Mask and combine fields

**Kinetic** nodes pass fields downstream from one operation to the next. Use **Mask** to gate where a field appears, and **Blend** or **Selection** to combine or switch between two fields.

## Show an effect through a shape

1. Add an effect generator — such as [Sweep](../nodes/generators/sweep.md) — and a shape — such as [Circle](../nodes/generators/shapes/circle.md).
2. Add [Mask](../nodes/utility/mask.md), wiring the shape to **Input A** (`input`) and the effect to **Input B** (`inputB`).
3. Connect **Mask** to **Output**.

**Mask** scales the incoming effect by the luminance of **Input A**: white preserves full strength, black hides it, and grey dims it proportionally. For a hard binary intersection instead of graduated dimming, use [Logic](../nodes/utility/logic.md) in **AND** mode.

## Combine two effects

Use [Blend](../nodes/utility/blend.md) when both fields should contribute to the result:

| Mode | Channel behaviour | Typical use |
| --- | --- | --- |
| **Add** | Sums channel values and clamps at `63`. | Additive highlights and overlapping emitters. |
| **Max** | Keeps the higher channel value per sample. | Brightest - wins layering without washout. |
| **Normal** | Crossfades toward **Input B** using **Opacity**. | Standard alpha-style compositing. |
| **Multiply** / **Divide** | Multiplies or divides channels; can darken output. | Shading, darkening, or ratio modulation. |

When only one input is lit at a sample point, **Blend** passes that lit field straight through—handy for layering sparse effects over a solid backdrop.

## Switch or crossfade between fields

[Selection](../nodes/utility/selection.md) chooses between **Input A** and **Input B** either by threshold or by interpolation:

* **Switch mode:** Compares **Input A**'s red channel against **Threshold**. Values strictly greater than **Threshold** select **Input B**; otherwise **Input A** passes through. Use a changing selector field to flip between show sections.
* **Blend mode:** Crossfades between **Input A** and **Input B** using **Opacity** for gradual transitions.

## Notes

* **Hard vs. soft edges:** Prefer [Mask](../nodes/utility/mask.md) for luminance-weighted apertures and [Logic](../nodes/utility/logic.md) (`AND`) for crisp `0`/`63` cutouts.
* **Graph rules:** Bypass, active-range, and connection semantics follow [Graphs and connections](../../graphs-and-connections.md).

Return to [Kinetic guides](index.md).