# Clock Scale node

`clockScale` is a temporal node that multiplies the tick passed to a stateless input, scaling playback speed or reversing time without altering spatial layout.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Factor** (`factor`) | Number | `1` | `-4` to `4` | Animatable via automation lane; `> 1` speeds up, `0` to `1` slows down, `0` holds at tick `0`, `< 0` reverses. |

## Behaviour

**Clock Scale** uses the shared temporal wrapper described in [Temporal nodes](index.md). Values above `1` advance through a stateless input faster; values between `0` and `1` stretch it; `0` pins sampling to tick `0`; negative values sample backwards. Automation lanes evaluate **Factor** directly at each sampled tick rather than integrating a cumulative rate over time.

## Example

Set **Factor** to `0.5` on a **Note** pattern so the sequence plays across twice as many transport ticks.

## Notes

* **Stateful passthrough:** Stateful inputs (simulations and particle modifiers) pass through unchanged rather than being retimed.
* **Negative factors:** Only produce meaningful output where the upstream source defines values at the resulting negative ticks.
* **Automation:** See [Graphs and connections](../../graphs-and-connections.md) for automation-lane semantics.

Return to [Temporal nodes](index.md).