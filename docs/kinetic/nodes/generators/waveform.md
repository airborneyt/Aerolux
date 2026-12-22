# Waveform node

`waveform` is a stateless generator node that sweeps a continuous brightness wave across the canvas. Rather than cutting hard-edged shapes, it modulates intensity smoothly — resembling light drifting through fog.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Direction** (`angleDegrees`) | Knob (number) | `0` | `-180°` to `180°` | Propagation axis across the canvas. |
| **Speed** (`speed`) | Number | `0.05` | `-1` to `1` units/tick | Negative values reverse travel; integrated and animatable. |
| **Frequency** (`frequency`) | Number | `0.3` | `0.01` to `5` cycles/unit | Spatial wave density. |
| **Wave shape** (`waveType`) | Choice | Sine | Sine, Triangle, Square | Waveform profile. |
| **Amplitude** (`amplitude`) | Number | `1` | `0` to `1` | `0` = no modulation; `1` = full brightness swing. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | Any value in control range | Multiplied by the wave brightness. |
| **Loop indefinitely** (`infinite`) | Toggle | On | On / Off | Overrides finite **Repetitions** when enabled. |
| **Repetitions** (`repetitions`) | Integer | `3` | `1` to `100` | Active only when **Loop indefinitely** is Off. |

## Behaviour

**Direction** sets the travel axis, **Frequency** spaces cycles per canvas unit, and **Speed** integrates per-tick motion so automation lanes adjust velocity without phase jumps. **Wave shape** selects between **Sine** (soft pulses), **Triangle** (linear ramps), and **Square** (stepped bands). **Amplitude** sets modulation depth from flat (`0`) to full swing (`1`). When **Loop indefinitely** is off, output stops after the configured cycle count.

## Example

Route **Waveform** (`Amplitude = 1`, `Wave shape = Square`) into a **Hue Shift** node and automate **Hue** to track the wave. Switch to **Sine** when you want softer, fog-like swells.

## Notes

* **Brightness multiplication:** Evaluated as a `0`–`1` brightness envelope and multiplied by **Colour** or the active gradient. At `Amplitude = 1`, wave troughs drop to zero and can read as gaps; lower **Amplitude** when layering over an existing base field.

Return to [Generators](index.md).