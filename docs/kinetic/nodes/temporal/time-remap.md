# Time Remap node

`timeRemap` is a temporal node that warps how ticks are distributed inside a repeating window of a stateless input — using easing curves or a pinch profile to compress and stretch playback within each cycle.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Window length** (`period`) | Integer | `192` ticks | `4` to `1920` ticks | Repeating cycle duration; not animatable in the current node definition. |
| **Curve** (`curveType`) | Choice | Linear | Linear, Ease in, Ease out, Ease in/out, Pinch | Timing shape inside each window; **Linear** preserves input timing. |
| **Pinch amount** (`pinchAmount`) | Number | `0.5` | `-10` to `10` | Shown for **Pinch**; animatable via automation lane. Positive = slow-fast-slow; negative = fast-slow-fast. |

## Behaviour

**Time Remap** uses the shared temporal wrapper described in [Temporal nodes](index.md). Incoming ticks fold into repeating windows of **Window length** and remap through **Curve** before sampling a stateless input. **Linear** passes timing straight through; **Ease in**, **Ease out**, and **Ease in/out** shape acceleration across the cycle; **Pinch** uses **Pinch amount** (`> 0` for slow edges and fast centre, `< 0` for the inverse). Automation lanes on **Pinch amount** evaluate directly at each sampled tick.

## Example

Set **Window length** to `192` ticks and **Curve** to **Ease in/out** (or **Pinch** with `Pinch amount = 0.5`) on a stateless **Sweep** so the band accelerates through the middle of each cycle and eases at the boundaries.

## Notes

* **Stateful passthrough:** Stateful inputs (simulations and particle modifiers) pass through unchanged rather than being retimed.
* **Automation:** Only **Pinch amount** is animatable; see [Graphs and connections](../../graphs-and-connections.md) for automation-lane semantics.

Return to [Temporal nodes](index.md).