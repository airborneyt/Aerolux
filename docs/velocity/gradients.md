# Gradients

To calculate each output step, Velocity runs a fixed sequence:

1. Applies the easing curve to the step's position along the gradient.
2. Finds the two colour stops surrounding that eased position and blends between them.
3. Multiplies the blended colour by the active brightness envelope.
4. Matches the result to a Launchpad palette entry.
5. Blends toward the tint colour (if set) and re-matches to the palette.
6. Runs the anti-repeat check to avoid duplicate adjacent steps.

The resulting palette indices appear as the velocity list in the **Output** card.

## Stops

Each stop has a position from `0` to `1` and a Launchpad palette index. Velocity displays stops in position order and sorts a copy by position before calculating blends.

* **Adding and moving stops:** Click anywhere on the stops track to insert a stop — its colour automatically picks the nearest RGB palette match to the blend at that spot. Drag a marker to reposition it, or hold `Shift` while adding or dragging to snap in **5 per cent** increments. You can also select a stop and type an exact percentage (`0` to `100`) into the selected stop row.
* **Recolouring stops:** Select a stop and click a swatch in the palette. In normal mode, clicking a swatch also advances your selection to the next stop in position order, wrapping from the final stop back to the first. See [Palette](palette.md).
* **Editing actions:**
  * **Delete:** Removes the selected stop (disabled when only two stops remain).
  * **Reverse:** Mirrors all stop positions across the track (`0` becomes `1`, and vice versa).
  * **Invert colours:** Rotates each stop's hue by 180 degrees and snaps it back to the nearest palette entry.
  * **Randomise stops:** Generates `2` to `8` stops with random inner positions and random palette indices from `1` upwards, then selects the first stop.

## Steps

The **Steps** slider sets the number of discrete output values from **2 to 32** (defaulting to **16**, unless changed in **Settings**). This full `2` to `32` range is preserved across project files, text import, the Python automation panel, agentic Airbot actions, and static Launchpad previewing — see [Velocity](index.md).

## Algorithms

The **Algorithm** card determines how colours blend between stops and match to the Launchpad palette:

* **RGB nearest:** Blends stop colours in RGB space and selects the closest palette entry by RGB distance.
* **Perceptual:** Blends in RGB space, then selects the closest palette entry by perceptual LAB distance.
* **HSL path:** Converts both stop colours to HSL, interpolates hue, saturation, and lightness, converts back to RGB, and selects the closest palette entry by RGB distance. Reveals the **HSL direction** control.
* **Vivid:** Blends in RGB space, gathers close LAB matches within a threshold (`3 × best LAB distance + 5`), and picks the most saturated candidate in that group.
* **Stepped:** Skips blending altogether. Within each segment, it outputs the first stop's colour below a local position of `0.5` and the second stop's colour from `0.5` upwards, creating hard colour bands at segment midpoints.

## Easings

The **Curve** pills provide **13** easing curves: **Linear**, **Ease in**, **Ease out**, **S-curve**, **Cubic in**, **Cubic out**, **Sine in**, **Sine out**, **Sine both**, **Expo in**, **Expo out**, **Bounce**, and **Elastic**.

Easing reshapes step positions across the whole gradient before surrounding stops are evaluated. **Linear** spaces steps evenly between the first and last stops, while other curves cluster steps toward the start, end, centre, or repeating bounce and elastic patterns.

## HSL direction

Available only when **HSL path** is active (and hidden for all other algorithms, which do not interpolate in HSL space), **HSL direction** offers two modes:

* **Shortest:** Interpolates along the shorter arc around the colour wheel (within 180 degrees).
* **Longest:** Interpolates the long way round the wheel. If both stops share the exact same hue, **Longest** sweeps through a full 360-degree hue turn between them.

## Hue shift

The **Hue shift** slider (`0` to `360` degrees) rotates every stop's hue before blending occurs. Each rotated stop snaps back to the nearest palette entry by RGB distance, and Velocity blends using those shifted colours. Select **Reset** to return the slider to `0`.

## Tint

**Tint** blends every matched step toward a secondary palette colour:

* **Strength (`0` to `100` per cent):** Sets how strongly the tint colour overrides the gradient.
* **Pick:** Switches the palette into tint-picking mode so the next swatch you click sets the tint palette index.
* **Clear:** Removes the tint colour, clears the tint fade, and exits tint-picking mode.
* **Fade:** Controls how tint strength scales across the gradient before re-matching to the palette by RGB distance:
  * **None:** Applies full tint strength across every step.
  * **In:** Scales strength proportionally with step position (weakest at the start, strongest at the end).
  * **Out:** Inverts the scale (strongest at the start, weakest at the end).
  * **Centre:** Applies a bell curve that peaks in the middle and drops to zero at both ends.

## Brightness envelope shapes

The **Brightness envelope** multiplies blended RGB colours before palette matching. Every shape except **None** (which keeps brightness at `1`) reveals a **Floor** slider (`0` to `100` per cent, default `0`), while fade shapes also reveal **Attack** and **Release** sliders (`0` to `100` per cent, default `20` per cent):

* **None:** Leaves brightness unchanged at full intensity.
* **Fade in:** Rises from **Floor** to full brightness across the **Attack** portion at the start of the gradient.
* **Fade out:** Drops from full brightness to **Floor** across the **Release** portion at the end.
* **Both ends:** Applies the lower of the fade-in and fade-out values at each position.
* **Bell:** Follows a sine curve that peaks at full brightness in the centre and drops to **Floor** at both ends.
* **Valley:** Follows an inverted sine curve that dims the centre toward **Floor** while keeping both ends bright.

## Anti-repeat and Auto-fix

Enabled by default in the Gradient editor header, **Anti-repeat** prevents adjacent steps from collapsing into identical palette indices after tinting. When a step sits strictly between two stops and matches the previous velocity, Velocity searches for the next closest palette entry (excluding index `0` and the repeated velocity) and substitutes it if its RGB distance is within **2.5 times** the original match's distance. Repeats occurring right on stop boundaries are left untouched.

If duplicate adjacent steps still remain, tick marks appear on the gradient bar alongside a warning listing the repeated step pairs. Selecting **Auto-fix** in the warning attempts to eliminate repeats automatically:

1. Tests the remaining algorithms in order (**Perceptual**, **Vivid**, **HSL path**, **RGB nearest**, **Stepped**) using your current easing, tint, envelope, hue shift, and anti-repeat settings, stopping immediately if a trial reaches zero repeats or keeping whichever algorithm yields the fewest repeats.
2. If repeats still persist, steps down the **Steps** count one by one (down to a minimum of `2`) using your current algorithm.
3. Leaves the gradient untouched and reports an error if no valid combination resolves the repeats.

Whenever **Auto-fix** applies a new algorithm or step count, it saves a snapshot first so you can revert the change with Undo.