# Stateful effects and particles

Stateful simulations and particle modifiers maintain internal state across samples rather than evaluating purely from position and tick. Because output depends on prior history, they cannot scrub backwards like stateless generators. **Trail** is stateful, whereas **Turbulence** and **Shiver** are stateless coordinate warps despite appearing under modifiers.

## Time and scrubbing

**Kinetic** advances stateful fields on a fixed `60`-step-per-second simulation clock, allowing up to `16` catch-up steps per frame and discarding excess elapsed time after a stall. Preview and live output maintain independent simulation instances, so their states can diverge slightly at the same playhead tick. Backward scrubbing resets state to its initial seed—play forward to rebuild it.

## Simulation grids

Grid-sampled simulations evaluate **Resolution** $N$ across $N + 1$ points per axis (for example, default resolution `9` yields a `10 × 10` grid), losing detail between sample points:

| Input requirement | Nodes | Initial behaviour |
| --- | --- | --- |
| **Requires input** | **Trail**, **Flow Field** | Need an upstream field to produce output. |
| **Self-seeding** | **Game of Life**, **Attractor**, **Flocking**, **Reaction-Diffusion** | Can generate their own starting state. |
| **Empty until fed** | **Diffusion** | Starts empty and requires input to illuminate. |

## Particle modifiers

Particle modifiers spawn particles from lit input cells. Each particle tracks its source cell's colour while attached and holds the last received colour after moving away.

### Pool sharing, caps, and bounds

* **Channel and Scope:** **Same type** shares a pool and forces only with nodes of the same type on that channel; **Global** shares a pool across modifier types on the same channel (including **Collision** resolution across the shared pool).
* **Particle cap:** Limited to the lowest of **Max particles**, the engine cap (`250`), or `98` particles per enabled device. When full, particles outside enabled device footprints may be evicted before refusing new spawns.
* **Edge behaviour:** **Clamp** stops particles at configured walls; **Bounce** reflects velocity scaled by **Bounce** energy. **Collision** and **Explode** use their seed grid as bounds instead of wall controls.

## Examples

| Goal | Graph setup | Key controls |
| --- | --- | --- |
| **Falling notes** | **Note** → **Gravity** | **Direction** = `90°`, **Clamp** edges. |
| **Damped fall** | Add **Drag** on the same channel as **Gravity** | Set both nodes to **Global** scope. |
| **Soft glow** | Small **Circle** → **Diffusion** | Tune **Decay**. |
| **One-shot scatter** | Compact **Note** pattern → **Explode** | Set **Trigger at tick**. |

## Notes

* **Temporal nodes:** Temporal nodes do not retime stateful inputs — adjust the simulation's speed controls, restrict execution with **Active range**, or bake a [Composite](../nodes/utility/composite.md) (remembering bake caches are not saved in `.alx` files; see [Execution](../execution.md)).
* **Graph rules:** Bypass, active-range, and connection semantics follow [Graphs and connections](../../graphs-and-connections.md).

Return to [Kinetic guides](index.md).