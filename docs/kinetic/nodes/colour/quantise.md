# Quantise node

`quantise` snaps each 6-bit RGB channel onto a uniform numeric grid prior to downstream palette conversion at hardware output or MIDI export. Coarser grids produce visibly stepped colour bands.

| Control | Default | Range | Notes |
| --- | ---: | ---: | --- |
| **Quantisation Strength** (`quantiseStrength`) | `0.5` | `0` to `1` | Animatable. |

> **Inverted scale:** Despite the label, lower values produce coarser quantisation while higher values preserve finer detail. The effective grid divisor is `10` at `0`, `5.5` at the default `0.5`, and `1` (effectively unchanged) at `1`.

Lower the strength for bold, stepped blocks of colour, then raise it toward `1` for smoother transitions. Requires an input field and passes it through unchanged when bypassed. See [Graphs and connections](../../graphs-and-connections.md) for automation lanes and **Active** ranges.