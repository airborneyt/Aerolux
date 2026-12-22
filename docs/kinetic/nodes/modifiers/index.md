# Modifier nodes

**Modifiers** either warp sample coordinates without storing state (**Turbulence**, **Shiver**) or simulate particles across time (**Gravity**, **Wind**, **Drag**, **Vortex**, **Magnetic**, **Explode**, **Collision**, **Atomise**). Particle modifiers detect lit input cells on a sampling grid, spawn particles at those cells, and advance them under forces, bounds, and collisions.

## Shared particle behaviour

* **Grid sampling and colour inheritance:** Inputs are sampled on the **Seed resolution** grid (`0` to resolution inclusive on both axes; default `9` yields a `10×10` grid). Each newly lit cell seeds one particle for that node. While a particle stays anchored to a lit origin cell, it refreshes its colour from that cell; once it moves or the cell darkens, it retains its last colour.
* **Channel and Scope pooling:** Nodes sharing **Channel** with **Scope = Same type** pool particles only with matching node types. **Scope = Global (any type)** pools all global-scope modifiers on that channel regardless of type. Pooled members step together: every force member applies its force to the shared pool (so a force or collision node can run without its own input if another member seeds), and a **Collision** member resolves collisions across the whole group.
* **Output and activation timing:** Each node outputs only its own particles at rounded canvas coordinates. Input passes through unchanged before **Effect starts at**, after which newly lit cells seed particles and the output switches to the particle field. **Explode** uses **Trigger at tick** for one-shot seeding and ignores **Effect starts at**.
* **Pool cap and eviction:** The effective cap is the minimum of **Max particles**, `98` per enabled device, and the hard cap of `250`. When full, the node may evict the longest-invisible particle (outside every enabled device footprint) before refusing a new seed.
* **Edge and wall bounds:** **Gravity**, **Wind**, **Drag**, **Vortex**, **Magnetic**, and **Atomise** apply **Clamp** and **Bounce** against **Wall min X**, **Wall max X**, **Wall min Y**, and **Wall max Y**. **Explode** and **Collision** ignore wall parameters and bound particles to the local seed grid (`0` to **Seed resolution**). **Clamp** halts motion and zeros velocity at the boundary; **Bounce** reflects normal velocity scaled by **Bounce energy**.
* **Clock, resets, and automation:** Particle modifiers advance on the fixed simulation clock in [Execution](../../execution.md) (independent of BPM) and reset on graph recompile or backwards playhead scrubs. None of the parameters in this category are marked animatable in the current node definition, so automation lanes are unavailable. **Bypass**, **Active range**, and other instance controls follow [Graphs and connections](../../graphs-and-connections.md).

## Nodes

| Node | Node ID | Behaviour |
| --- | --- | --- |
| [Gravity](gravity.md) | `gravity` | Applies constant directional acceleration. |
| [Wind](wind.md) | `wind` | Applies directional force with optional per-particle gustiness. |
| [Drag](drag.md) | `drag` | Applies velocity-dependent damping to the group pool. |
| [Vortex](vortex.md) | `vortex` | Applies tangential force around a centre point. |
| [Magnetic](magnetic.md) | `magnetic` | Pulls or pushes particles toward a point, or acts as a two-pole dipole. |
| [Explode](explode.md) | `explode` | Blasts seeded particles outward from a point at a trigger tick and fades them. |
| [Collision](collision.md) | `collision` | Resolves particle-to-particle bounces within a channel and scope group. |
| [Atomise](atomise.md) | `atomise` | Converts lit cells into short-lived particles with random outward impulses. |
| [Turbulence](turbulence.md) | `turbulence` | Warps sampled coordinates with drifting hash noise. |
| [Shiver](shiver.md) | `shiver` | Applies stepped pseudo-random per-cell coordinate jitter. |