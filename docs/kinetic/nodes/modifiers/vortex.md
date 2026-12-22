# Vortex node

`vortex` is a stateful particle modifier node that applies a tangential rotational field around an origin point, driving pooled particles into clockwise or counter-clockwise orbits.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Grid resolution** (`resolution`) | Integer | `9` | `4` to `20` | Board span is `resolution + 1` per axis (`9` = `10×10`). |
| **Origin X** (`originX`) | Number | `4.5` | `-50` to `50` | Vortex centre X in canvas units (defaults to one grid midpoint). |
| **Origin Y** (`originY`) | Number | `4.5` | `-50` to `50` | Vortex centre Y in canvas units. |
| **Strength** (`strength`) | Number | `5` | `-50` to `50` | Positive = clockwise orbit; negative = counter-clockwise. |
| **Falloff** (`falloff`) | Number | `1` | `0.1` to `10` | Modulates how quickly rotational force decays with distance. |
| **Steps/sec** (`stepsPerSecond`) | Number | `20` | `1` to `60` | Simulation step rate. |
| **Wrap edges** (`wrapEdges`) | Toggle | On | On / Off | Toroidal wrapping; exiting one edge reappears on the opposite side. |
| **Seed** (`seed`) | Integer | `0` | `0` to `9999` | Deterministic initial board seed. |

## Behaviour

**Vortex** participates in the shared particle system and **Channel** / **Scope** pooling described in [Modifiers](index.md). Before each simulation step, any wired lit input cells feed into the particle pool. Tangential force scales with **Strength** and decays inversely with distance (modulated by **Falloff**), spinning particles clockwise for positive values and counter-clockwise for negative values. When **Wrap edges** is enabled, particles wrap toroidally across opposite edges.

## Example

Set **Strength** to `8` and **Falloff** to `2` to swing particles into a spiral that settles into an orbit around `(4.5, 4.5)`.

## Notes

* **Angular model & stability:** Uses a simplified angular velocity/force model; high **Strength** values can produce fast, tight orbits.
* **Wall bounds:** Uses the shared wall boundary rules in [Modifiers](index.md) when **Clamp** or **Bounce** is active on a compatible pool member.
* **Grid dimensions:** **Grid resolution** maps to `resolution + 1` cells per axis (default `9` yields a `10×10` board).

Return to [Modifiers](index.md).