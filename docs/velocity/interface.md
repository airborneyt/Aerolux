# Interface

Velocity's workspace centres on the gradient editor, surrounded by supporting tools:

* **Left column:** The Launchpad palette and automation tools.
* **Right column:** Gradient calculation settings, text output, and complementary gradients.
* **Bottom strip:** **Launchpad Preview**, generative **Airbot**, and **Session history**.
* **Header:** **Presets** (opens the saved-gradient overlay), **Import** (loads a `.txt` gradient file), and **Help** (opens the Velocity help panel).

## Editing a gradient

The **Gradient editor** card displays your colour stops above the calculated output bar. Click anywhere between stops to add a new one, drag a marker to reposition it, or select a stop and click a swatch in the **Palette** card to recolour it. Hold `Shift` while adding or dragging a stop to snap in **5 per cent** increments. The selected stop row lets you type an exact percentage or delete the stop (Velocity always keeps at least two stops).

The editor toolbar provides quick actions for reshaping your stops:

* **Reverse:** Mirrors stop positions from end to end.
* **Invert colours:** Rotates every stop's hue by 180 degrees.
* **Randomise stops:** Replaces the current stops with a new random set.
* **Anti-repeat, Undo, and Redo:** Toggles duplicate-step prevention or steps through your edit history.

See [Gradients](gradients.md) for how each operation affects the output.

## Settings and palette

* **Settings row:** Holds **Steps** (output colour count), **Curve** (easing curve and brightness envelope), **Algorithm** (interpolation and palette-matching method), and **Tint** (blending toward a secondary palette colour).
* **Palette card:** Lets you filter, sort, and pick Launchpad colours. In **Pick** mode, clicking swatches builds a multi-swatch selection; in all other modes, clicking a swatch assigns that colour to the selected stop (unless **Tint** picking is active). See [Palette](palette.md).

## Output and related panels

* **Output card:** Displays the finished gradient preview, palette indices (velocities), and formatted text ready to copy or export.
* **Complementary gradients:** Suggests eight related colour schemes that you can load directly into the editor.
* **Automation card:** Exports a Python batch script or edits the open gradient using Airbot.
* **Bottom panels:** **Launchpad Preview** sends or animates gradients on connected hardware, **Airbot** generates new gradients from text prompts or images, and **Session history** tracks gradients exported during your current session.

See [Output and presets](output-and-presets.md), [Complementary gradients](complementary.md), [Automation](automation.md), [Airbot in Velocity](airbot-in-velocity.md), and [Launchpad preview and MIDI](midi-preview.md) for details on each workflow.

## Importing a text gradient

Select **Import** in the header to load a `.txt` file containing one `step, velocity;` entry per line. Files must contain **2 to 32** entries, and every velocity must match a valid index in your active palette. Once confirmed, Velocity builds stops from runs of repeated values and sets **Steps** to match the final step number, while keeping your current algorithm, easing, tint, brightness envelope, and hue shift unchanged.

## Keyboard controls

When no text field is focused, you can control Velocity from the keyboard:

| Shortcut | Action |
|---|---|
| `Arrow keys` | Move focus across palette swatches |
| `Enter` | Select the focused palette swatch |
| `Esc` | Cancel active tint picking |
| `Cmd+Z` / `Ctrl+Z` | Undo last edit |
| `Cmd+Y` / `Ctrl+Y` | Redo edit |
| `R` | Randomise stops (inside the Gradient editor) |
| `I` | Invert stop colours (inside the Gradient editor) |

Default Velocity behaviour — including starting step count, algorithm, easing, and palette — can be configured in [Settings](../reference/settings.md).