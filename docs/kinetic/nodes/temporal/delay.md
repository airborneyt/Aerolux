# Delay node

`delay` is a temporal node that samples a stateless input at an earlier tick, shifting its apparent onset later in the graph without altering spatial layout.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Delay** (`delayTicks`) | Integer | `48` ticks | `0` to `1920` ticks | Animatable via automation lane; non-negative offset subtracted from the current tick. |

## Behaviour

**Delay** uses the shared temporal wrapper described in [Temporal nodes](index.md). For a stateless input, it computes `max(0, currentTick - delayTicks)` and samples the source at that remapped tick. Because the tick clamps to `0`, playback before the delayed onset repeats the input's tick `0` state rather than outputting darkness. Automation lanes change the offset directly at each sampled tick.

## Example

At the default `96` ticks per beat, set **Delay** to `96` ticks on a stateless effect to offset its appearance by one beat.

## Notes

* **Stateful passthrough:** Stateful inputs (simulations and particle modifiers) pass through unchanged without delay.
* **Zero clamping:** Values before the delayed window hold the input's tick `0` output; see [MIDI basics](../../../midi/midi-basics.md) for tick-to-beat timing.

Return to [Temporal nodes](index.md).