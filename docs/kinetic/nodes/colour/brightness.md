# Brightness node

`brightness` scales each RGB channel of its input field proportionally. Values below `1` dim the output; at `1`, the input passes through unchanged. You can automate this parameter to create fades.

| Control | Default | Range | Notes |
| --- | ---: | ---: | --- |
| **Brightness** (`brightness`) | `1` | `0` to `1` | Animatable multiplier. |

**Brightness** cannot boost a channel above its incoming level. If you need brighter output, layer or combine fields with [Blend](../utility/blend.md) instead.

Requires an input field and passes it through unchanged when bypassed. **Active** ranges and automation lanes follow [Graphs and connections](../../graphs-and-connections.md).