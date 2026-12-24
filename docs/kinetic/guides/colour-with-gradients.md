# Colour with gradients in Kinetic

**Velocity** converts colour stops into a sequence of Launchpad palette indices. Supported **Kinetic** nodes can play that gradient sequence instead of a single palette colour, using either the active workspace gradient or a saved preset.

## Use the current gradient

1. Author a gradient in **Velocity** so an active gradient is available to **Kinetic**.
2. Select a node with a **Colour** control and switch its source to **Gradient**.
3. Choose **Current gradient**, then configure **Cycle** and **Cycle length**.

### Cycling modes and timing

| Mode | Timing behaviour | Release option (**When released**) |
| --- | --- | --- |
| **Synced** | All lit pads read the same gradient phase at the current tick. | — |
| **Per-pad** | Each pad starts its own cycle when it first lights. | **Stop with pad** ends colour playback when the pad turns off; **Play full gradient** lets the cycle finish after release. |

**Cycle length** sets the gradient duration in ticks. At the default transport (**TimeDiv** `96`), a **Cycle length** of `96` ticks completes one cycle per beat.

## Use a saved preset

Gradient controls can also target a **Velocity** preset stored locally on the machine:

* **Portability:** Presets live outside `.alx` project files. To move a preset to another computer, export and transfer it, or rely on the active gradient saved inside the `.alx` file as **Current gradient**.

## Recolour a field

Place a colour node downstream of a generator, shape, or mask to alter colour without changing the lit footprint:

| Node / control | Effect | Notes |
| --- | --- | --- |
| **Hue Shift** | Rotates hue over time. | Direct parameter evaluation; supports hue cycling. |
| **Brightness** | Scales field intensity (for fades). | Preserves spatial bounds. |
| **Sat Multiplier** & **Contrast** | Adjust saturation and tonal spread. | Applied to field colour channels. |
| **Gamma** & **Posterise** | Gamma curve and quantised posterisation. | Resolved when the field is built; automation behaves differently from per-sample controls. |

## Notes

* **6-bit RGB and snapping:** **Kinetic** fields operate in 6-bit RGB. Palette display mode and MIDI export snap continuous values to the Launchpad palette (skipping index `0`), so adjacent preview shades can collapse to the same hardware index. See [MIDI output](../../midi/output.md).
* **Cross-references:** See [Terminology](../../reference/terminology.md) for palette-snapping and gradient-cycling definitions, and [Performance and timing problems](../../troubleshooting/performance-and-timing.md) if hue automation causes cache churn.

Return to [Kinetic guides](index.md).