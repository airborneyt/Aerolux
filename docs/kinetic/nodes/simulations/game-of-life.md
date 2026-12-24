# Game of Life node

`gameOfLife` is a stateful simulation node that runs Conway's cellular automaton on a canvas grid. It can operate from its own seeded board or accept an input field to inject live cells before each generation.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Grid resolution** (`resolution`) | Integer | `9` | `4` to `20` | Board span is `resolution + 1` per axis (`9` = `10×10`; `20` = `21×21`). |
| **Seed density** (`density`) | Number | `0.35` | `0` to `1` | Initial probability that a cell starts alive. |
| **Seed** (`seed`) | Integer | `0` | `0` to `9999` | Deterministic initial board seed. |
| **Generations/sec** (`stepsPerSecond`) | Number | `6` | `0.5` to `30` | Automaton update rate on the fixed `60`-step/s clock. |
| **Wrap edges** (`wrapEdges`) | Toggle | On | On / Off | Toroidal board; cells crossing one edge reappear on the opposite side. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | `127` usable swatches (`0` disabled) or gradient | Palette mode tints live cells; **Per-pad** gradient mode replays once from each cell's birth tick. |

## Behaviour

The board seeds lazily from **Seed** and **Seed density**. Before each generation step, any wired lit input cells are added to the board. Standard Conway rules apply: live cells survive with `2` or `3` live neighbours, and dead cells are born with exactly `3` live neighbours. When **Wrap edges** is On, neighbour counts wrap toroidally across opposite edges. Colour and gradient modes follow [Simulations](index.md), with **Per-pad** gradient timing anchored to each cell's birth tick and not extending dead cells.

## Example

Leave **Wrap edges** On at `Generations/sec = 6` for self-sustaining oscillators and gliders, or wire a pulsed **Shape** into the input to periodically seed new colonies.

## Notes

* **Grid dimensions:** **Grid resolution** maps to `resolution + 1` cells per axis (`9` = `10×10`, `20` = `21×21`).
* **Lazy seeding & resets:** Editing **Seed** or **Seed density** mid-playback may not reseed an active board until the graph recompiles or playback resets the stateful field.
* **State & resets:** Advances on the simulation clock and resets on recompile or backwards scrubs per [Simulations](index.md).

Return to [Simulations](index.md).