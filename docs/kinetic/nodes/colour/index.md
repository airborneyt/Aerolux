# Colour nodes

**Colour** nodes remap the RGB colour returned by an input field on a per-pad basis. They alter colour values without shifting positions, shapes, or timing.

| Node | Node ID | Behaviour |
| --- | --- | --- |
| [Hue Shift](hue-shift.md) | `hueShift` | Rotates the hue of the input colour by a set angle in degrees. |
| [Brightness](brightness.md) | `brightness` | Scales the overall luminance of the input colour. |
| [Sat Multiplier](sat-multiplier.md) | `satMult` | Scales the colour saturation of the input field. |
| [Contrast](contrast.md) | `contrast` | Expands or compresses lightness around the midpoint of the tonal range. |
| [Invert](invert.md) | `invert` | Blends each input colour toward its complementary opposite. |
| [Gamma Corrector](gamma.md) | `gamma` | Shapes the perceived brightness curve using a power-law exponent. |
| [Posterise](posterise.md) | `posterise` | Reduces continuous tonal gradients into a limited number of discrete steps. |
| [Quantise](quantise.md) | `quantise` | Snaps colour channels onto a uniform numeric step grid. |