# Temporal nodes

**Temporal nodes** remap the tick used to sample their input, altering when an effect occurs rather than where it appears — covering finite loops, ping-pong reversals, delays, speed scaling, and time warps.

## How temporal remapping works

* **Stateless vs. stateful inputs:** All five nodes share a time-mapping wrapper. Stateless inputs are sampled at the remapped tick; stateful inputs (such as simulations or particle modifiers) pass through unchanged rather than being retimed.
* **Tick units and automation:** Timing values are expressed in ticks per [Execution](../../execution.md). Parameters marked animatable in a node page evaluate at the current tick on each sample — automation lanes directly alter the mapping at that tick instead of integrating tempo across time. No other parameters in this category are marked animatable.
* **Instance controls:** **Bypass**, **Active range**, and related controls follow [Graphs and connections](../../graphs-and-connections.md).

## Nodes

| Node | Node ID | Behaviour |
| --- | --- | --- |
| [Time Remap](time-remap.md) | `timeRemap` | Warps timing inside repeating windows using easing or a pinch curve. |
| [Ping Pong](ping-pong.md) | `pingPong` | Alternates input playback forward and backward repeatedly. |
| [Loop](loop.md) | `loop` | Repeats a finite window of input indefinitely. |
| [Delay](delay.md) | `delay` | Samples input earlier in time by a configured offset. |
| [Clock Scale](clock-scale.md) | `clockScale` | Accelerates, slows, or reverses time reaching the input. |