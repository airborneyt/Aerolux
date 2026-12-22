# Invert node

`invert` blends each incoming RGB channel toward its 6-bit complement (`63 - channel`). At `0%`, the input passes through unchanged; at `100%`, every channel is fully reversed.

| Control | Default | Range | Notes |
| --- | ---: | ---: | --- |
| **Invert Intensity** (`intensity`) | `0%` | `0` to `100%` | Animatable. |

Because inversion acts directly on RGB channels rather than the colour wheel, outputs do not always match perceptual complementary hues. Use intermediate intensities to shift palettes partially without completely reversing contrast.

Requires an input field and passes that input through unchanged when bypassed. See [Graphs and connections](../../graphs-and-connections.md) for automation lanes and **Active** ranges.