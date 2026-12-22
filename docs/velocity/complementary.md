# Complementary gradients

Complementary gradients generates eight colour relationships derived from the gradient currently open in Velocity. Each relationship appears as a preview card showing the fitted palette result alongside a **Load** button.

## Choosing a relationship

Before picking a relationship, adjust the target appearance and alignment of the generated colours:

* **Role controls:** Adjust target lightness and saturation across all eight candidates:
  * **Balanced:** Preserves the sampled lightness and saturation of your source gradient.
  * **Backdrop:** Lowers lightness and reduces saturation for subtler background layers.
  * **Highlight:** Targets a lightness of `0.58` and saturation of `0.95` for bright accent colours.
* **Phase offset:** Shifts which source step is sampled when fitting each output step. Because the offset wraps around the ends of the gradient, later steps can be paired with earlier ones.

Aerolux calculates eight distinct colour relationships:

* **Complementary:** Uses hues directly opposite your source gradient on the colour wheel.
* **Opposite:** Uses opposite hues while also reversing the lightness curve.
* **Split-complementary, Triadic, and Square:** Distribute hues across wider geometric intervals around the colour wheel.
* **Analogous:** Selects neighbouring hues close to the original gradient.
* **Tonal:** Keeps the original hues while shifting lightness levels.
* **Max separation:** Picks colours by perceptual LAB distance without enforcing a fixed hue angle.

Each card reports a **hue error** (for relationships with a defined hue angle) and a **ΔE** score measuring perceptual distance in LAB colour space. These values indicate how closely the Launchpad palette matches the target relationship — they do not guarantee a specific visual contrast on every physical device.

## Loading a result

Selecting **Load** on a card updates your active Velocity gradient in a single undoable step:

* **Replaced settings:** Replaces all existing colour stops with one evenly spaced stop per generated step (`0` to `1`), sets **Steps** to match the stop count, switches **Algorithm** to **RGB nearest** and **Curve** to **Linear**, clears any active tint, and resets the brightness envelope and hue shift.
* **Preserved settings:** Keeps your current palette, HSL direction, and anti-repeat settings intact.