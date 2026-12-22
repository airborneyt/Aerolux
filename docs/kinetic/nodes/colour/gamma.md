# Gamma Corrector node

`gamma` reshapes the **HSL** lightness of its input field using a power curve. At `1`, lightness passes through unchanged. Values above `1` darken midtones; values below `1` lift midtones.

| Control | Default | Range | Notes |
| --- | ---: | ---: | --- |
| **Gamma** (`gamma`) | `1` | `0.1` to `3` | Captured at field-build time. |

Although the inspector exposes **Gamma** as animatable, the node reads this parameter when its field is built rather than per sample — automation lanes therefore may not update smoothly across playback ticks. Like **Contrast**, it operates on lightness rather than scaling individual RGB channels.

Place **Gamma Corrector** after a fade or gradient to tailor its perceived falloff. Requires an input field and passes that input through unchanged when bypassed. See [Graphs and connections](../../graphs-and-connections.md).