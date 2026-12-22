# Sat Multiplier node

`satMult` scales the **HSL** saturation of its input field without shifting where light appears. At `100%`, saturation passes through unchanged; `0%` strips saturation to greyscale, and values above `100%` boost it.

| Control | Default | Range | Notes |
| --- | ---: | ---: | --- |
| **Saturation Multiplier** (`multiplier`) | `100%` | `0` to `200%` | Animatable. |

Output saturation is clamped to its valid range. Strongly saturated results can still shift when quantised to the Launchpad palette during hardware output (**Palette** mode) or MIDI export.

Requires an input field and passes that input through unchanged when bypassed. See [Graphs and connections](../../graphs-and-connections.md) for automation lanes and **Active** ranges.