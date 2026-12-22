# Posterise node

`posterise` reduces the number of discrete values available to each 6-bit RGB channel (`0` to `63`), turning smooth transitions into visible tonal bands. It operates in continuous graph RGB space rather than snapping to Launchpad palette entries.

| Control | Default | Range | Notes |
| --- | ---: | ---: | --- |
| **Level (%)** (`level`) | `100%` | `1` to `100%` | Marked animatable; resolved when the field is built. |

At `100%`, the input passes through unchanged; lower values restrict each channel to fewer steps. Palette quantisation still applies downstream during hardware output (in **Palette** mode) or MIDI export.

Although the inspector marks **Level (%)** as animatable, the node evaluates it when its field is built rather than per sample, so changes may not track continuously during playback. Requires an input field and passes it through unchanged when bypassed. See [Graphs and connections](../../graphs-and-connections.md).