# Gradients

Velocity builds each step by easing a position across the whole gradient, finding the two stops that surround that eased position, blending between those stops, applying the brightness envelope, matching the blend to a palette entry, applying tint, and then applying anti repeat. The result of that calculation is the list of velocities shown in the Output card.

## Stops

A stop has a position from 0 to 1 and a palette index. The editor stores stops in position order for display, and the gradient calculation sorts a copy by position before blending.

Click the stops track to add a stop. Its palette index is the nearest RGB match to the blend between the neighbouring stops at the clicked position. Drag a marker to move a stop. Hold `Shift` while adding or dragging to snap to 5 percent increments. Select a stop to use the percentage field in the selected stop row, which accepts values from 0 to 100 and stores them as a fraction.

Delete removes the selected stop. Deletion is refused when only two stops remain. Reverse mirrors all stop positions. Invert colours rotates the hue of each stop colour by 180 degrees and matches the rotated colour back to the nearest palette entry. Randomise stops creates 2 to 8 stops with random inner positions and random palette indices from 1 upwards, then selects the first stop.

Select a stop and click a palette swatch to set its palette index. Clicking a swatch in normal mode also advances the selection to the next stop in position order, wrapping from the last stop back to the first. See [Palette](palette.md).

## Steps

The Steps slider sets the number of output steps and ranges from 2 to 32. The default in a new editor state is 16, unless you've changed it in Settings.

Steps are preserved across project loading, text import, the Python panel, agentic Airbot actions and static Launchpad sending across the full 2 to 32 range. See the steps note in [Velocity](index.md).

## Algorithms

The Algorithm card offers five settings: RGB nearest, Perceptual, HSL path, Vivid and Stepped.

RGB nearest blends stop colours in RGB space and chooses the closest palette entry by RGB distance.

Perceptual also blends in RGB space. It differs at the matching stage, where the closest palette entry is chosen by LAB distance instead of RGB distance.

HSL path converts the two stop colours to HSL, blends hue, saturation and lightness, converts the result back to RGB, and then chooses the closest palette entry by RGB distance. The HSL direction control appears only for this algorithm.

Vivid blends in RGB space, finds the closest LAB matches, keeps the candidates within a distance threshold based on the best match, and then chooses the most saturated candidate from that close set. The threshold is three times the best LAB distance plus 5.

Stepped does not blend. Within a stop segment it uses the first stop colour while the local segment position is below 0.5 and the second stop colour at 0.5 and above, then matches that colour to the palette. The result is hard bands at the segment midpoints.

## Easings

The Curve pills offer 13 easings: Linear, Ease in, Ease out, S-curve, Cubic in, Cubic out, Sine in, Sine out, Sine both, Expo in, Expo out, Bounce and Elastic.

Easing is applied to the overall step position before the surrounding stops are found. With Linear, step positions are spread evenly between the first and last stops. The other easings move step density toward the start, toward the end, toward the centre, or in the repeating patterns used by Bounce and Elastic.

## HSL direction

HSL direction has two modes; Shortest and Longest. Shortest takes the hue difference that stays within half of the colour wheel. Longest takes the other way round the wheel. When both stop hues are equal and Longest is selected, the calculation uses a full hue turn between the stops.

HSL direction has no effect unless the HSL path algorithm is selected, because the control is hidden for the other algorithms and the other algorithms do not blend in HSL space.

## Hue shift

Hue shift is a slider under the gradient bar with a range of 0 to 360 degrees. The value is applied to each stop colour before interpolation. The rotated stop colour is matched back to the nearest palette entry by RGB distance, and that matched colour is used for blending.

Reset sets hue shift back to 0.

## Tint

Tint blends the matched colour toward a second palette colour. The Strength slider ranges from 0 to 100 percent. Pick puts the palette into tint picking mode, so the next swatch click sets the tint palette index. Clear removes the tint index, clears the tint fade and cancels tint picking.

The Fade options are None, In, Out and Centre. With no fade, the full tint strength applies at every step. In scales strength by the overall step position, so tint is weakest at the first step. Out scales strength by one minus the overall step position, so tint is weakest at the last step. Centre scales strength by a bell centred in the gradient, strongest in the middle and zero at both ends. After tint blending, the colour is matched to the palette again by RGB distance.

## Brightness envelope shapes

The Brightness envelope options are None, Fade in, Fade out, Both ends, Bell and Valley. None is the default and applies a brightness factor of 1.

The envelope multiplies the blended RGB colour before palette matching. Attack and Release sliders appear for the fade shapes that need them. The Floor slider appears for every shape except None. Attack, Release and Floor are entered as percentages from 0 to 100 and stored as fractions. The defaults are attack 0.2, release 0.2 and floor 0.

Fade in rises from Floor to full brightness across the attack portion of the gradient. Fade out falls from full brightness to Floor across the release portion at the end. Both ends applies the weaker of the fade in and fade out brightness values at each position. Bell uses a sine curve that is strongest in the centre and lowest at the ends, moving between Floor and full brightness. Valley uses the inverse sine movement, dimming the centre toward Floor while the ends stay bright.

## Anti repeat and auto-fix

The anti repeat toggle in the Gradient editor header is on by default. When it is on, the calculation checks each step after tint. If a step matches the previous velocity and the step lies strictly between two stops, the calculation looks for the nearest other palette entry to the blended colour, excluding index 0 and excluding the previous velocity. It substitutes that entry only when its RGB distance is no more than 2.5 times the distance of the original match. Repeats at stop boundaries are not substituted by this check.

If repeats remain, tick marks appear on the gradient bar and a warning lists the repeated step pairs. The Auto-fix button in the warning first tries the other algorithms in the order lab, vivid, hsl, rgb and stepped, excluding the current algorithm. It evaluates each trial with the current easing, tint, envelope, hue shift and anti repeat settings, keeps the trial with the lowest repeat count that improves on the current count, and stops early when a trial has no repeats. If no algorithm improves the result enough to reach zero repeats, Auto-fix then tries reducing the step count one step at a time down to a minimum of 2 steps with the current algorithm. If the repeats cannot be resolved that way, it reports that it could not resolve them and leaves the gradient unchanged. A successful Auto-fix change saves the current gradient before applying the new algorithm or step count, so you can always undo it.
