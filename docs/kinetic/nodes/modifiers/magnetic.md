# Magnetic node

`magnetic` is a stateful particle modifier node that applies a radial attraction or repulsion field around an origin point, creating inward pulls, outward dispersal, or orbital motion across pooled particles.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Grid resolution** (`resolution`) | Integer | `9` | `4` to `20` | Board span is `resolution + 1` per axis (`9` = `10×10`). |
| **Origin X** (`originX`) | Number | `4.5` | `-50` to `50` | Field centre X in canvas units (defaults to one grid midpoint). |
| **Origin Y** (`originY`) | Number | `4.5` | `-50` to `50` | Field centre Y in canvas units. |
| **Strength** (`strength`) | Number | `10` | `-50` to `50` | Positive attracts toward the centre; negative repels outward. |
| **Falloff** (`falloff`) | Number | `1` | `0.1` to `10` | Modulates how quickly field force decays with distance. |
| **Steps/sec** (`stepsPerSecond`) | Number | `20` | `1` to `60` | Simulation step rate. |
| **Wrap edges** (`wrapEdges`) | Toggle | On | On / Off | Toroidal wrapping; exiting one edge reappears on the opposite side. |
| **Seed** (`seed`) | Integer | `0` | `0` to `9999` | Deterministic initial board seed. |

## Behaviour

**Magnetic** participates in the shared particle system and **Channel** / **Scope** pooling described in [Modifiers](index.md). Before each simulation step, any wired lit input cells feed into the particle pool. Radial force scales with **Strength** and decays inversely with squared distance (modulated by **Falloff**), pulling particles inward for positive values and pushing them away for negative values. When **Wrap edges** is enabled, particles wrap toroidally across opposite edges.

## Example

Set **Strength** to `15` and **Falloff** to `3` to form a magnetic well that pulls particles inward and sends them into tighter orbits around `(4.5, 4.5)`.

## Notes

* **Field model & stability:** Uses an inverse-square distance model; high **Strength** or low **Falloff** can cause rapid orbiting or tight clustering.
* **Wall bounds:** Uses the shared wall boundary rules in [Modifiers](index.md) when **Clamp** or **Bounce** is active on a compatible pool member.
* **Grid dimensions:** **Grid resolution** maps to `resolution + 1` cells per axis (default `9` yields a `10×10` board).

Return to [Modifiers](index.md).