# Ambience problems

Most **Ambience** issues stem from two core rules: Ambience saves scenes in standalone JSON files separate from `.alx` projects, and claims hardware outputs under strict device-ownership rules.

## Symptoms at a glance

| Symptom | Primary cause | Quick fix |
| --- | --- | --- |
| **Start scene disabled** | No device attached, or attached devices owned by **Velocity**/**Kinetic**. | Attach a Launchpad in **Stage**, or click **Take over** while Ambience is stopped. |
| **Stage dark while Live** | Unhealthy device, zero-opacity/disabled layer, or errored layer skipped. | Check per-device health (`ok`/`failing`/`stalled`/`idle`), layer opacity, and layer error badges. |
| **Song Mood ignores audio** | **Audio Input** listening is not active or input gain is too low/clipped. | Select a **Song Mood** layer, pick an input in **Listening**, press **Listen**, and adjust gain (`-24 dB` to `+24 dB`). |
| **Mapping has no effect** | Mapping disabled, no **Adaptive** layer active, or audio listening stopped. | Enable mapping, run a scene with an **Adaptive** layer, and start **Listen**. |
| **Generative panel blocked** | Generation toggle is off, scene state blocks resources, or 4-layer cap reached. | Enable generation in **Stage**, preview candidate, and click **Add to stage** (max `4` layers). |
| **Scene fails or drops layers** | Newer schema/mode version, invalid parameters, or more than `4` layers. | Inspect the load report and toast warnings before assuming data loss. |

## Start scene is disabled

Inspect the header status badge to identify the blocker:

| Header state | Meaning | Resolution |
| --- | --- | --- |
| **No output** | No startable device is attached. | Attach a Launchpad output in the **Stage** pane, then click **Start scene**. |
| **Devices busy** | Every attached device is claimed by another feature. | Click **Take over** in the **Stage** output list (confirming the current owner prompt). Takeover is blocked while Ambience is already running. |
| **Ready** | At least one device can be claimed. | Click **Start scene** to claim devices and begin playback. |

If attachment fails with *device is already attached*, *no device could be claimed*, or *port disconnected*, unplug and reconnect the hardware, refresh the output list, and verify no other application holds the MIDI port.

## The stage stays dark but layers look right

First verify the header state: **Ready** means the scene is configured but idle; **Live** confirms the engine tick is running and claiming devices. Press **Start scene** if the header still reads **Ready**.

If the header reads **Live** and hardware remains dark:
* **Check per-device health:** Each output reports its status as `ok`, `failing`, `stalled`, or `idle`. Reconnect or refresh any device showing `failing` or `stalled`.
* **Inspect layer visibility and blend settings:** Confirm the base layer is enabled and upper layers do not hide it via opaque blending or `0` opacity (transparent pixels reveal lower layers; zero-opacity layers contribute nothing).
* **Check for layer error badges:** Ambience skips any layer displaying an error badge while continuing to render the rest of the stack. Fix that layer's parameters directly.
* **Verify audio listening for sound-reactive layers:** Without active audio capture, audio-reactive layers remain in their idle state (**Song Mood** shows a subtle idle glow by default).

## Song Mood does not react to music

**Song Mood** (`audio` kind) requires the **Listening** module to capture audio:

1. Add or select a **Song Mood** layer—the **Listening** module appears in the **Stage** pane only when an audio-kind layer is present in the stack.
2. Select an input device (OS loopback and monitor inputs appear where supported; the system default input is marked).
3. Click **Listen** (Aerolux opens no audio stream until **Listen** is pressed).
4. Adjust input gain (`-24 dB` to `+24 dB`) if input levels appear flat or clipped.
5. Confirm that level and onset meters move with the music in the header and **Music intelligence** rail.

Removing the last audio-kind layer stops audio capture automatically. Navigating away from the Ambience page does **not** stop capture — click **Stop** in **Listening** or remove the audio layer to release the input device.

> Element labels such as **Bass**, **Drums**, and **Vocals** reflect heuristic estimates rather than true stem separation; occasional misclassifications on specific tracks are expected. See [Ambience](../ambience/audio-and-mapping.md).

## Mapping does nothing

Mapping intentions, presets, and custom rules modulate output only through **Adaptive** layers (plus internal stretching inside **Song Mood**); standard generative layers render identically whether mapping is on or off. When no live decision exists, the **Mapping** tab states so explicitly.

To activate live mapping decisions, satisfy all three conditions simultaneously:
1. Enable mapping in the **Mapping** tab or **Settings** persistence.
2. Run a scene that includes at least one **Adaptive** layer.
3. Run **Listen** on an active audio input so perception estimates are generated.

## Generative panel will not generate

* **Enable generation:** Generation is off by default; turn on the **Stage** generation toggle before generating or adding a **Generated** layer.
* **Playback resource contention:** Generation refuses to run while a live scene holds conflicting playback resources.
* **Accepting candidates:** The generator runs on a background worker thread and produces a preview candidate rather than modifying the stack silently. Click **Add to stage** on an accepted candidate to insert it, respecting the `4`-layer maximum per scene.

## Learning and models look unavailable

* **Manual teaching vs. automatic capture:** Manual teaching sliders and annotations always operate locally with zero cloud uploads. Automatic capture of mapping edits, effect overrides, and accepted generated programs occurs only when learning capture is enabled.
* **Training thresholds:** Model training requires at least `3` usable examples (`8` or more for a proper validation split). Any trained head that scores worse on validation than the base estimator is discarded rather than applied.

## Scene will not load

Ambience scenes are versioned JSON files managed inside Ambience separately from `.alx` project files:
* **Version mismatches:** Scenes or modes saved with a newer schema version are rejected whole.
* **Partial loads and warnings:** Unknown parameter keys are ignored and logged, invalid parameter values revert to defaults, and any layers beyond the `4`-layer cap are refused. Always review the load report and toast notifications before assuming data loss.
* **Saving behaviour:** Edits inside Ambience autosave continuously to the working scene; use **Save scene** in the layer stack to export a named scene file for backup or sharing.

Return to [Troubleshooting](index.md).