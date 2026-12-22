# Contrast node

`contrast` adjusts the **HSL** lightness of its input field around the `0.5` midpoint. At the default multiplier (`100%`), colours pass through unchanged. Values above `100%` push lightness away from the midpoint; values below `100%` pull it toward the midpoint. Hue and saturation remain intact aside from conversion rounding and clamping.

| Control | Default | Range | Notes |
| --- | ---: | --- | --- |
| **Contrast Multiplier** (`multiplier`) | `100%` | `0` to `200%` | Animatable. |

High settings can clip highlights and shadows, flattening tonal detail. Because **Contrast** works in HSL lightness rather than per-channel RGB, it preserves overall hue character better than raw channel scaling.

Place **Contrast** after a generator such as **Waveform** and raise the multiplier to sharpen the separation between crests and troughs. Requires an input field and passes it through unchanged when bypassed. See [Graphs and connections](../../graphs-and-connections.md) for **Active** ranges and automation lanes.