# Interface

The Velocity screen has three header buttons and six main areas. The header buttons are Presets, Import and Help. Presets opens the presets overlay described in [Output and presets](output-and-presets.md). Import opens the gradient import dialog. Help opens the Velocity help dialog.

## Screen layout

The left column contains the Palette card and the Automation card. The Automation card has a Mode switch with two tabs, Python script and Airbot automation. Python script is the default tab.

The right column contains the Gradient editor card, a settings row, the Output card and the Complementary gradients card. The hue shift slider sits directly under the gradient bar inside the Gradient editor card. The settings row contains Steps and Curve, Algorithm and Tint side by side.

The bottom row contains Launchpad Preview, the generative Airbot panel and Session history. See [Launchpad preview and MIDI](midi-preview.md), [Airbot in Velocity](airbot-in-velocity.md) and [Output and presets](output-and-presets.md).

## Gradient editor card

The hint text under the title states the main editing gestures: click the bar to add a stop, drag a marker to move it, then select a stop and click a swatch to recolour it.

Clicking an empty part of the stops track adds a stop at that position. The new stop colour is the nearest palette entry to the RGB blend between the surrounding stops at that position. Clicking a marker selects that stop and starts a drag. Holding Shift while adding or dragging snaps the position to steps of 5 percent.

The selected stop row shows a colour dot, a percentage number field from 0 to 100, a Delete button and the palette index as text such as Palette #48. Delete is refused while only two stops remain. The editor always keeps at least two stops.

The header row of the card contains icon buttons for the main transformations. The anti repeat toggle minimises repeated colours. The undo and redo buttons are disabled when their stacks are empty. Reverse mirrors every stop position so position 0 becomes position 1 and the reverse. Invert colours rotates each stop hue by 180 degrees and matches the result back to the nearest palette entry. Randomise stops replaces the stop set with 2 to 8 stops, with the outer stops fixed at 0 and 1 and the inner positions and palette indices chosen at random.

## Repeated colours warning

When anti repeat is on and the calculated gradient still contains the same velocity in consecutive steps, the editor shows a warning naming the repeated steps. Tick marks also appear on the gradient bar at the repeated steps. The Auto-fix button in the warning tries other algorithms first and then tries fewer steps. The full behaviour is described in [Gradients](gradients.md).

## Settings row cards

Steps and Curve contains the Steps slider, the easing pills and the Brightness envelope pills with Attack, Release and Floor sliders where the selected shape needs them.

Algorithm contains five pills; RGB nearest, Perceptual, HSL path, Vivid and Stepped. The HSL direction pills, Shortest and Longest, appear only when HSL path is selected.

Tint contains a Strength slider, a Pick button, a Clear button, the current tint index and hex value, and Fade pills for None, In, Out and Centre. Pick changes palette clicks so the next swatch click sets the tint colour instead of recolouring a stop.

## Palette card

The Palette card header contains the sort tabs Original, Hue, Sat, Lum and Pick. The grid below shows the palette swatches. The footer shows the visible colour count and, while hovering a swatch, the swatch index and hex colour. The section in this card that appears in Pick mode contains hue, brightness and region quick select buttons. See [Palette](palette.md).

## Output card

The Output card shows the calculated gradient bar, one chip per step, and a read only text area with one `step, velocity;` line per step. Clicking a chip copies that single velocity. The header buttons are Save, Copy and Export .txt. Save opens a small name field inside the card. See [Output and presets](output-and-presets.md).

## Complementary gradients card

This card analyses the current gradient and shows profile tags, role pills, a Phase offset field and eight association cards. Each card has a preview bar, a Load button and short statistics. Load replaces the current stops and resets several settings. See [Complementary gradients](complementary.md).

## Automation card

The Automation card sits under the Palette card in the left column. Python script mode is described in [Automation](automation.md). Airbot automation mode is described in [Airbot in Velocity](airbot-in-velocity.md).

## Bottom row cards

Launchpad Preview handles MIDI device selection, connection, sending, pad clearing and animation playback, plus loading a `.mid` file and injecting the current gradient into it. The generative Airbot panel generates new gradients from a text prompt and an optional image. Session history lists gradients added by Export .txt during the current session. See [Launchpad preview and MIDI](midi-preview.md), [Airbot in Velocity](airbot-in-velocity.md) and [Output and presets](output-and-presets.md).

## Import dialog

The Import button in the header opens a dialog that accepts a single `.txt` gradient file by browse, click or drop. Each line must be a step number, a comma and a velocity value, with the trailing semicolon used by the Output card accepted by the parser. The parser requires at least 2 entries and rejects more than 16 entries. Velocities must be within the current palette range, and index values in the file are matched against the current palette length.

On confirmation the dialog replaces the stops with one stop per run of equal consecutive velocities, sets position 0 for the first stop and position 1 for the last stop, and sets steps from the last step number in the file clamped to 2 to 32. Algorithm, easing, tint, envelope and hue shift are left unchanged by a text import.

## Keyboard controls

Arrow keys move the keyboard focus highlight through the palette grid when you are not typing in a field. Enter activates the highlighted swatch, which recolours the selected stop, toggles a Pick selection, or sets the tint colour while tint picking is active. Escape cancels tint picking. `Cmd` or `Ctrl`+`Z` undo. `Cmd` or `Ctrl`+`Y` redo. In the Gradient editor, `R` randomises the stops and `I` inverts the stop colours when you are not typing in a field.

## Default values in Settings

Settings contains Velocity defaults for gradient steps, algorithm and easing, plus the Default Palette upload used for custom palettes. The custom palette upload is described in [Palette](palette.md), and the Settings page is at [Settings](../reference/settings.md).
