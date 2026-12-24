# Simulation nodes

**Simulations** are stateful fields that evolve internal grids or particle pools over time. Depending on the node, they run from a seeded state, react to an input field, or require an input to emit (**Trail** and **Flow Field** produce nothing without input). Because outputs depend on accumulated history, stateful simulations cannot scrub backwards directly.

## How simulations run

* **Clock, cadence, and resets:** Stateful fields advance on the fixed `60`-step-per-second simulation clock in [Execution](../../execution.md), independent of BPM. Most nodes accumulate clock steps via **Steps/sec** or **Generations/sec**; **Trail** updates on every simulation clock step. All simulations reset on graph recompile or backwards playhead scrubs.
* **Grid sampling and inputs:** **Grid resolution** defines an inclusive `0` to resolution axis (`resolution + 1` cells per side). Input fields sample at integer grid cells, discarding sub-grid detail. Optional inputs merge into or shift the simulation's state, and stateful inputs advance before sampling.
* **Instance controls and automation:** No parameters on simulation nodes are marked animatable in the current node definition. **Bypass**, **Active range**, and related controls follow [Graphs and connections](../../graphs-and-connections.md). Outside **Active range**, advancement pauses while the last retained state remains readable.

## Colour and gradients

**Game of Life**, **Diffusion**, **Attractor**, **Flocking**, and **Reaction-Diffusion** expose a **Colour** control:

* **Palette mode:** Selects a swatch (`0` is disabled, leaving `127` usable colours; default is `1`).
* **Gradient mode:** Uses **Current gradient** (live) or a preset gradient, with **Synced** or **Per-pad** timing and a **Cycle length** in ticks.
* **Synced vs. Per-pad:** **Synced** aligns every lit pad to the same cycle phase at a given tick. **Per-pad** starts a pad's cycle on its first lit tick.
* **Hold behaviour:** In per-pad mode, **Stop with pad** ends tinting when the pad goes dark, whereas **Play full gradient** lets a triggered cycle complete. **Attractor**, **Flocking**, and **Reaction-Diffusion** honour both hold modes; **Game of Life** and **Diffusion** tint only while a cell is lit, so **Play full gradient** does not extend dead or faded cells.
* **Colour preservation:** These controls tint simulation brightness rather than preserving input colours. **Flow Field** and **Trail** instead carry stored input colours.

## Nodes

| Node | Node ID | Behaviour |
| --- | --- | --- |
| [Trail](trail.md) | `trail` | Retains recently lit cells and fades them over time. |
| [Game of Life](game-of-life.md) | `gameOfLife` | Runs Conway's cellular automaton across the canvas grid. |
| [Diffusion](diffusion.md) | `diffusion` | Spreads energy from lit input cells to orthogonal neighbours with decay. |
| [Attractor](attractor.md) | `attractor` | Pulls a fixed particle pool toward a target point with fading trails. |
| [Flow Field](flow-field.md) | `flowField` | Advects input colour through a hashed flow field like dye. |
| [Flocking](flocking.md) | `flocking` | Simulates boids with separation, alignment, cohesion, and fading trails. |
| [Reaction-Diffusion](reaction-diffusion.md) | `reactionDiffusion` | Runs a Gray-Scott two-chemical simulation producing organic patterns. |