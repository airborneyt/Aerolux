# Collision node

`collision` is a stateful particle modifier node that reflects particles within a defined boundary around the local seed grid. Within a pooled group, it also resolves particle-to-particle collisions for the shared pool.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Grid resolution** (`resolution`) | Integer | `9` | `4` to `20` | Board span is `resolution + 1` per axis (`9` = `10×10`). |
| **Seed density** (`density`) | Number | `0.35` | `0` to `1` | Initial probability that a cell starts alive. |
| **Collision margin** (`margin`) | Number | `1` | `0` to `10` | Additive bounce zone extending beyond lit cells. |
| **Steps/sec** (`stepsPerSecond`) | Number | `20` | `1` to `60` | Simulation step rate. |
| **Wrap edges** (`wrapEdges`) | Toggle | On | On / Off | Toroidal wrapping; exiting one edge reappears on the opposite side. |
| **Seed** (`seed`) | Integer | `0` | `0` to `9999` | Deterministic initial board seed. |

## Behaviour

**Collision** participates in the shared particle system and **Channel** / **Scope** pooling described in [Modifiers](index.md). Before each simulation step, any wired lit input cells feed into the particle pool. Particles reflect off the margin boundary outside active cells, and when **Wrap edges** is enabled, they wrap toroidally across opposite edges.

## Example

Wire a **Note** pattern into **Collision** with **Collision margin** set to `2` so the pattern's particles bounce inside an expanded buffer around the authored shape.

## Notes

* **Boundary vs. walls:** Uses the local seed grid (`0` to **Grid resolution**) plus **Collision margin** rather than **Wall min/max X/Y**; particles drifting past the margin are not reclaimed unless **Wrap edges** wraps them.
* **Grid dimensions:** **Grid resolution** maps to `resolution + 1` cells per axis (default `9` yields a `10×10` board).

Return to [Modifiers](index.md).