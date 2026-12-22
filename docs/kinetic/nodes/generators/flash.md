# Flash node

`flash` is a stateless generator node that illuminates the entire canvas at once and decays in brightness on a repeating interval — the simplest strobe-style source in Kinetic.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Flash every** (`interval`) | Integer | `96` | `4` to `768` ticks | Spacing between successive flashes. |
| **Decay over** (`decayTicks`) | Integer | `30` | `1` to `480` ticks | Fall-off duration. |
| **Stagger** (`stagger`) | Choice | None (all at once) | None (all at once), By row, By column | Offsets flash timing across rows or columns. |
| **Stagger amount** (`staggerAmount`) | Integer | `4` | `0` to `96` ticks/index | Per-row or per-column phase delay. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | Any value in control range | Applied to flashing pads. |
| **Loop indefinitely** (`infinite`) | Toggle | On | On / Off | Overrides finite **Repetitions** when enabled. |
| **Repetitions** (`repetitions`) | Integer | `3` | `1` to `100` | Active only when **Loop indefinitely** is Off. |

## Behaviour

**Flash every** controls the tick spacing between pulses, and **Decay over** defines how many ticks brightness takes to fall from full to zero. **Stagger** delays each row or column by **Stagger amount** ticks, turning a full-surface strobe into a directional roll. When **Loop indefinitely** is off, flashes stop after **Repetitions**, allowing the final pulse to decay normally.

## Example

Set **Stagger** to **By row** and **Stagger amount** to `8` for a top-to-bottom rolling pulse, then feed it into a **Mask** node driven by a **Circle** shape so only the disc flashes.

## Notes

**Flash** fills the entire sampled canvas unless masked. Intervals shorter than **Decay over** overlap and can keep pads permanently lit at a reduced level.

Return to [Generators](index.md).