# Complementary gradients

The Complementary gradients card derives eight partner gradients from the gradient currently calculated in the editor. Each card shows a preview bar, a name, a short description, fit statistics and a Load button. The preview for each card is built with the same settings that Load applies, except for the stop ids assigned when the result is loaded into the editor.

## Profile tags

The tag row at the top of the card describes the current gradient. Tags can report the temperature as Neutral, Warm, Cool or Mixed. Character tags are neutral, monochrome, analogous, diverging or spectral. A chromatic gradient also shows its hue span in degrees. Lightness tags are dark to light, light to dark or steady lightness. Saturation tags are vivid, muted or balanced.

## Role control

The role pills are Balanced, Backdrop and Highlight. The role changes the target lightness and saturation used when candidate palette colours are fitted to each step.

Balanced applies no extra role adjustment. Backdrop remaps lightness toward a low band starting at 0.12, scaled by the lightness range of the current gradient, and reduces saturation to 55 percent of the sampled value. Highlight targets lightness 0.58 and saturation 0.95 for every step.

## Phase offset control

Phase offset is a number field that shifts which current step each candidate colour is fitted against. The value wraps around the current gradient, so a partner colour for the first preview step can be fitted against a later step of the current gradient when the offset is greater than 0. The field maximum is the current step count minus 1, and walues are clamped to that maximum for the preview calculation.

The field title describes the control as how many steps out of phase the two effects run.

## The eight associations

Complementary is a direct hue opposite at 180 degrees with matched lightness. Its description is Directly opposite on the wheel, similar weight.

Opposite is also at 180 degrees, but lightness is inverted across the current gradient range. Its description is Opposite hue with lightness inverted, a true negative.

Split-complementary uses hues at 150 degrees and 210 degrees from the sampled hue, with matched lightness. Its description is The two hues flanking the complement.

Triadic uses hues 120 degrees either side of the sampled hue. Its description is Evenly spaced, 120° either side.

Square uses hues 90 degrees and 270 degrees from the sampled hue. Its description is A quarter turn either side.

Analogous uses nearby hues at minus 30 degrees and plus 30 degrees, with lightness moved away from the sampled lightness by a contrast step. Its description is Close neighbours, separated by lightness.

Tonal keeps the sampled hue and applies the same lightness contrast rule. Its description is Same hue, clearly lighter or darker.

Max separation allows any hue. It chooses the candidate colour that stays furthest from the sampled colour in LAB distance, with a larger minimum separation target than the other associations. Its description is Whatever is furthest from the original at each step.

## Fit statistics on each card

Each card can show a hue error value preceded by plus or minus and followed by degrees. That value is the weighted average hue gap for associations that have hue offsets. Cards also show a ΔE value, which is the minimum LAB distance between the fitted partner colours and the sampled current gradient colours after the phase offset is applied. Max separation has no hue offsets, so it shows ΔE without the hue error value.

The fitting process scores hue relation, lightness target, saturation target and minimum separation for every step, then chooses a path through the candidates that also keeps the step spacing close to the spacing of the current gradient.

## Load behaviour

Load pushes an undo snapshot and replaces the editor stops with one stop per step of the current gradient. Stop positions are spread evenly from 0 to 1 across those steps, and the step count is set to the number of fitted stops.

Load also resets these settings: algorithm becomes RGB nearest, easing becomes Linear, tint is cleared to no tint colour, strength 0 and no fade, the brightness envelope is reset to None with attack 0.2, release 0.2 and floor 0, and hue shift becomes 0.

Load does not change the current palette, HSL direction or anti-repeat setting. The preview calculation uses RGB nearest and Linear with no tint, no envelope and hue shift 0, while retaining the editor anti repeat setting at the time the card is drawn.
