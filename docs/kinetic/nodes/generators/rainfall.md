# Rainfall node

`rainfall` is a stateless generator node that renders falling streaks with one active drop per lane. Each lane hashes deterministically from **Seed**, keeping the active-lane layout repeatable.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Fall speed** (`fallSpeed`) | Number | `6` | `0.1` to `40` units/s | Radial/linear travel rate in seconds. |
| **Drop length** (`dropLength`) | Number | `1.5` | `0.1` to `15` | Streak length along the fall axis. |
| **Density** (`density`) | Number | `0.3` | `0` to `1` | Fraction of lanes carrying an active drop. |
| **Direction** (`directionDeg`) | Knob (number) | `90` | `-180°` to `180°` | `90°` falls straight down. |
| **Loop distance** (`loopLength`) | Number | `20` | `2` to `100` | Travel distance before wrapping back to start. |
| **Seed** (`seed`) | Integer | `0` | `0` to `9999` | Deterministic lane-hash seed. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | Any value in control range | Applied to active streaks. |
| **Loop indefinitely** (`infinite`) | Toggle | On | On / Off | Overrides finite **Repetitions** when enabled. |
| **Repetitions** (`repetitions`) | Integer | `3` | `1` to `100` | Active only when **Loop indefinitely** is Off. |

## Behaviour

**Fall speed** advances streaks in canvas units per second, while **Drop length** sets each streak's extent along the fall vector. **Direction** rotates the fall axis (`90°` = straight down), and **Loop distance** sets the wrap span. Lowering **Density** lengthens the lane cycle, producing sparser, more widely spaced drops. When **Loop indefinitely** is off, drops drain out after **Repetitions** rather than wrapping forever.

## Example

Set **Direction** to `90`, **Density** to `0.5`, and a narrow **Drop length** for vertical rain, then insert a **Rotate** node (`20°`) downstream to slant the shower without changing the fall parameters.

## Notes

* **Density and cycle coupling:** The effective cycle length is the larger of `dropLength / density` and `dropLength`, so very low density produces sparse, long-gap streaks rather than clusters of short drops.

Return to [Generators](index.md).