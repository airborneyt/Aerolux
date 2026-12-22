# Drag node

`drag` is a stateful particle modifier node that applies velocity-dependent damping to particles in a pooled group, slowing their motion each simulation step.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Grid resolution** (`resolution`) | Integer | `9` | `4` to `20` | Board span is `resolution + 1` per axis (`9` = `10×10`). |
| **Drag coefficient** (`coefficient`) | Number | `0.9` | `0` to `1` | Per-step velocity multiplier; higher values retain speed longer, lower values damp faster. |
| **Steps/sec** (`stepsPerSecond`) | Number | `20` | `1` to `60` | Simulation step rate. |
| **Wrap edges** (`wrapEdges`) | Toggle | On | On / Off | Toroidal wrapping; exiting one edge reappears on the opposite side. |
| **Seed** (`seed`) | Integer | `0` | `0` to `9999` | Deterministic initial board seed. |

## Behaviour

**Drag** participates in the shared particle system and **Channel** / **Scope** pooling described in [Modifiers](index.md). Each simulation step multiplies particle velocity by **Drag coefficient** across the group pool, and any wired lit input cells feed into the pool before the step. When **Wrap edges** is enabled, particles wrap toroidally across opposite edges.

## Example

Wire a fast-moving **Note** pattern into **Drag** (`Drag coefficient = 0.5`) to bleed off velocity across steps until the notes settle.

## Notes

* **Multiplier semantics:** Acts as a per-step velocity multiplier rather than a physical friction model; values near `1` preserve momentum over many steps, whereas values near `0` halt particles almost immediately.
* **Grid dimensions:** **Grid resolution** maps to `resolution + 1` cells per axis (default `9` yields a `10×10` board).

Return to [Modifiers](index.md).