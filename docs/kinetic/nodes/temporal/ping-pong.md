# Ping Pong node

`pingPong` is a temporal node that folds the tick used to sample a stateless input back and forth — playing forward for one half-cycle, then reversing for the next without altering the input field itself.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Half-cycle length** (`period`) | Integer | `192` ticks | `4` to `1920` ticks | Duration of one forward or backward pass; not animatable in the current node definition. |

## Behaviour

**Ping Pong** uses the shared temporal wrapper described in [Temporal nodes](index.md). For a stateless input, incoming ticks fold symmetrically across alternating forward and reverse segments of **Half-cycle length**, producing continuous oscillation without abrupt jump cuts at turnarounds.

## Example

Wire a **Sweep** into **Ping Pong** so the band travels back and forth across the stage in alternating directions.

## Notes

* **Stateful passthrough:** Stateful inputs (simulations and particle modifiers) pass through unchanged rather than being retimed; see [Execution](../../execution.md).
* **Automation:** **Half-cycle length** is not marked animatable in the current node definition.

Return to [Temporal nodes](index.md).