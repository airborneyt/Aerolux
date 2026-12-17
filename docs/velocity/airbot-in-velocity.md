# Airbot in Velocity

Velocity contains two Airbot surfaces. The generative panel generates new gradients from a prompt. The agentic panel edits the gradient that is already open. The generative panel sits in the bottom row of the Velocity screen. The agentic panel is the Airbot automation tab in the Automation card under the Palette card. The wider Airbot documentation is at [Airbot](../airbot/index.md).

Both panels need a ready model runtime. The generative panel can use the local llama server started from that panel, or an external endpoint configured in Settings. The agentic panel does not start the local server itself. Just as its banner states, the model should be loaded from the Airbot panel at the bottom of the screen, and the panel becomes usable when the runtime reports ready.

## Generative panel controls

The generative panel header shows a status pill. In local mode, the panel offers a compatibility check, Start Airbot while the server is idle or failed, and Stop while the server is ready. Starting checks for the local engine binary and model file and downloads any missing component before starting the server. Download progress is shown for the engine and the model.

In external mode, the panel shows which external model is configured and offers Check Connection instead of the local start controls.

The prompt field accepts a text description of a gradient. Example prompts rotate in the field while it is empty and unfocused. Enter in the prompt field starts generation when generation is not already running. The image attach button opens a file picker for png, jpg, jpeg, webp and gif files.

Count sets how many gradients to generate in one run. The field accepts a value of 1 to 20. Stops is an optional override from 2 to 8. Length is an optional override from 2 to 32. Leaving Stops or Length empty lets the model choose those values. Generation is disabled until the runtime is ready, and the Generate button becomes Stop while a run is active.

The model is instructed to return one JSON object with a name, a description, colour stops with positions and RGB values, a length, an algorithm, an HSL direction and an easing. The panel validates the algorithm, easing and HSL direction values and falls back to rgb, linear and shortest when a returned value is not recognised. Length is clamped to 2 to 32, or replaced by the Length override when one is set.

The preview velocities on a result card are calculated with the model algorithm, easing and HSL direction, the current editor tint, envelope, anti-repeat and hue shift at generation time, and stop colours matched to the nearest palette entry. Each result card shows the name, description and gradient bar, with Load into editor and Download buttons. Download writes the preview velocities as a `.txt` file. When more than one result exists, a bulk export button downloads all result files in one zip archive. Clear all removes the result cards.

## Image attachment and the mmproj warning

Attaching an image shows a thumbnail, the file name and a remove button. The image is sent with the prompt so the model can take its dominant colours and mood into account.

In local mode, vision also needs the mmproj projector file. If the panel cannot find an mmproj path, attaching an image shows a warning that the vision projector was not found and the model might ignore the image. The attachment preview then reports No mmproj, while a found projector is reported as vision ready. The image can still be attached and generation can still run in that state, but a local model without the projector may not use the image content. External mode does not show the local mmproj warning.

The image remove button is disabled while generation is running.

## Agentic panel controls

The agentic panel prompt describes a change to the current gradient, such as changing the algorithm, adding a stop, warming the colours or shortening the length. Run is disabled until the prompt is not empty and the runtime is ready. Enter in the prompt field also starts a run.

Each run sends a snapshot of the current state to the model. The snapshot includes steps, algorithm, easing, HSL direction, stops with position, palette index and hex colour, the palette size, and the tint palette index and strength when a tint is set. Envelope, hue shift and anti repeat are not included in that snapshot.

Batch mode changes the run from one edit into a set of named variations. The Variations field accepts 2 to 20 variations and defaults to 5. A batch run does not apply its results immediately. It shows variation cards with a simulated preview bar, the step count, Load, Download and bulk zip controls. Download is disabled for a variation with no preview velocities.

A single mode run applies the returned action list to the editor as soon as the response is parsed. Each applied setter pushes its own undo snapshot, so undo may need to be pressed more than once to reverse a multi action response.

## Agentic actions

The single and batch prompts allow these actions:

* `setStops` with a stops array. Each stop has pos and paletteIdx. The panel requires at least 2 stops, clamps pos to the range 0 to 1, clamps paletteIdx to 1 to 127, and forces the first stop position to 0 and the last stop position to 1.
* `setAlgorithm` with value rgb, lab, hsl, vivid or stepped. Other values are ignored.
* `setHslDir` with value shortest or longest. Other values are ignored.
* `setEasing` with one of the 13 editor easing values, from linear through elastic in camelCase spelling. Other values are ignored.
* `setSteps` with a step count from 2 to 32.
* `setTint` with paletteIdx and strength. The panel clamps paletteIdx to 1 to 127 and strength to 0 to 100, and sets the tint fade to none. A missing paletteIdx or a paletteIdx below 1 clears the tint instead.
* `clearTint` removes the tint colour.

Batch previews are simulated before loading. The simulation uses no brightness envelope, hue shift 0 and anti repeat on, regardless of the current editor envelope, hue shift and anti repeat values. A loaded batch variation can therefore differ from its preview when those editor settings are active. Download writes the simulated preview velocities.