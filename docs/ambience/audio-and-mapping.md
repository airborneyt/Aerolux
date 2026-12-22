# Audio and mapping

Ambience analyses incoming audio locally on your computer to drive **Song Mood** layers and parameter mapping. In the Music intelligence rail, the interface clearly separates direct signal measurements from higher-level musical estimates.

## Choosing an input and listening

The **Listening** controls appear whenever your scene includes at least one audio-reactive layer.

1. Select an input device from the list — operating-system microphones, line inputs, and loopback or monitor sources (when available) are shown.
2. Adjust the input gain if required.
3. Select **Listen** to open the audio stream and start live analysis.

Ambience keeps the device closed until you press **Listen**, and locks your selection while capture is active — stop listening before switching to a different input. This audio capture runs independently of Aerolux's own soundtrack playback, letting you analyse live instruments, microphones, or audio routed from another application.

Capture stays active if you navigate away from the Ambience page. To release the audio device, select **Stop listening** or remove the final audio-reactive layer from your scene.

## Reading the analysis

Live audio metrics are split across two tabs in the Music intelligence rail:

* **Signal tab:** Displays direct acoustic measurements including input level, frequency spectrum, transients, rhythm, dynamics, stereo balance, and pitch.
* **Perception tab:** Shows real-time musical estimates — such as warmth, brightness, tension, spaciousness, and likely musical elements — updated several times per second.

> **Understanding estimates:** Musical labels like **Bass**, **Drums**, **Vocals**, **Mids**, and **Highs** are inferred from spectral features rather than isolated audio stems, so dense or unusual mixes can produce unexpected readings. Tempo and musical key are also estimates that may remain blank when confidence is low, and loudness is an A-weighted estimate rather than a calibrated LUFS reading.

## Using mapping

Mapping is turned off by default. When enabled, it translates real-time perception estimates into temporary modulation targets — including brightness, speed, spread, and palette shift — defined by a **mapping profile**. Aerolux includes three built-in profiles (**Balanced**, **Impulse**, and **Atmospheric**), and you can edit or save custom profiles of your own.

* **Which layers respond:** Mapping modulates any **Adaptive** layer in your scene and also adjusts **Song Mood** layers directly. Standard generative layers ignore mapping unless wrapped inside an **Adaptive** layer (see [Modes](modes.md)).
* **Live preview:** When your scene is running, audio is actively being analysed, and at least one compatible layer is present, the **Mapping** tab displays the live modulation decisions in real time.
* **Non-destructive modulation:** Mapped values apply temporarily during playback without overwriting the settings saved in your scene. Switching mapping off immediately returns **Adaptive** layers to their stored base mode and parameters.

Mapping profiles are stored as versioned `.json` files — if a profile file is invalid or incompatible, it will be rejected entirely.