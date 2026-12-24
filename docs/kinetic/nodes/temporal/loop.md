# Loop node

`loop` is a temporal node that repeats a finite window of a stateless input indefinitely, folding incoming ticks into a cycle starting at **Start tick** and spanning **Loop length**.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Loop length** (`loopLength`) | Integer | `192` ticks | `4` to `1920` ticks | Window duration; not animatable in the current node definition. |
| **Start tick** (`startTick`) | Integer | `0` | `0` to `1920` ticks | Window onset; not animatable in the current node definition. |

## Behaviour

**Loop** uses the shared temporal wrapper described in [Temporal nodes](index.md). For a stateless input, it maps ticks into the `[startTick, startTick + loopLength)` window and samples the source there, preserving any silence or rests inside the window.

## Example

Set **Loop length** to `192` ticks at the default `96`-tick-per-beat resolution to repeat a two-beat stateless pattern continuously.

## Notes

* **Stateful passthrough:** Stateful inputs (simulations and particle modifiers) pass through unchanged; to repeat a stateful field, adjust its own controls or configure **Active range** per [Execution](../../execution.md).
* **Automation:** Neither parameter is marked animatable in the current node definition.

Return to [Temporal nodes](index.md).