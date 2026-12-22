# Airbot in Velocity

Velocity provides two Airbot panels. The generative panel builds new gradients from a text prompt (and an optional image), while the automation panel edits your open gradient or produces a batch of variations. Both panels use the provider configured in **Settings** — the generative panel can start the local model on its own, whereas automation requires a ready runtime. For provider configuration and data handling, see [Airbot](../airbot/index.md).

## Generate gradients

Type a description and select **Generate** (or press `Enter` inside the prompt field). While a run is active, **Generate** switches to **Stop**.

* **Count:** Sets how many results to generate (`1` to `20`).
* **Stops (optional):** Caps the number of colour stops (`2` to `8`). Leave blank to let the model choose.
* **Length (optional):** Sets the output step count (`2` to `32`). Leave blank to let the model choose.

You can attach a `PNG`, `JPG`, `JPEG`, `WebP`, or `GIF` image to guide the colours. When using a local model, image input requires an `mmproj` vision projector — without it, the panel warns that the model may ignore the image, though text-only generation still works. External providers skip this local projector check.

Each result displays a preview with **Load into editor** and **Download** actions:

* **Load into editor:** Replaces the current gradient in Velocity.
* **Download:** Saves the gradient as a `.txt` list of velocity indices (or as a `.zip` archive when a run returns multiple results).
* **Clear all:** Removes every displayed result from the panel.

Previews combine the generated stops, algorithm, easing, and HSL direction with the editor's active tint, brightness envelope, anti-repeat, and hue shift values at generation time, then map the output to your current palette.

## Change the open gradient

Open the **Automation** card, switch to the **Airbot automation** tab, and describe the edit you want — for example, adding a stop, switching the algorithm, or shortening the gradient. **Run** stays disabled until you enter a prompt and the model runtime is ready (pressing `Enter` in the prompt field also starts a run).

* **Single run:** Applies returned edits directly to the editor. Each action is a separate undo step, so multi-part changes can take several undos to reverse.
* **Batch mode:** Generates `2` to `20` named variations (`5` by default) for preview without modifying the editor automatically. Select **Load** on a variation to apply it.

Airbot automation can modify stops, algorithm, HSL direction, easing, step count, and tint. Stop positions stay within `0–1`, palette indices within `1–127`, and step counts within `2–32`. Any action with an unrecognised value is ignored.

Each automation request includes your current stops, palette indices, colours, step count, algorithm, easing, and HSL direction (plus tint index and strength when set). It omits brightness envelope, hue shift, and anti-repeat, so those settings may not inform the model's choices.

Batch previews simulate gradients with no brightness envelope, zero hue shift, and anti-repeat enabled. A loaded variation can therefore differ from its preview if your editor uses other values for those settings, and **Download** saves the simulated preview values.