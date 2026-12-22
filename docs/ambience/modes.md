# Ambience modes

Every layer in an Ambience scene runs a single mode. Most modes generate procedural patterns independently, while **Song Mood** reacts directly to live audio analysis, **Adaptive** drives a base mode using audio mapping, and **Generated** executes a custom program created in the Generative panel.

## Generative modes

| Mode | Visual behaviour |
| --- | --- |
| **Solid Light** | Renders a uniform solid colour or a smooth vertical or horizontal colour ramp. |
| **Flowing Gradient** | Slowly shifts a colour field across the grid using drift, linear, or radial variants. |
| **Solar Sky** | Simulates sky colours driven by the sun's real-time position at a chosen geographic location. See [Solar and location](solar-location.md). |
| **Aurora** | Draws drifting, rippling curtains of colour. |
| **Breathing** | Pulses smoothly between a minimum and maximum brightness level. |
| **Starfield** | Scatters twinkling points across a transparent background — ideal for layering over a darker backdrop. |
| **Ripples** | Radiates expanding rings outward from the centre, fading older rings over time. |
| **Rainfall** | Drops diagonal streaks with fading trails across the pads. |
| **Spiral** | Rotates spiral arms shaded along a colour ramp from the centre to the edges. |
| **Game of Life** | Runs a seeded cellular automaton simulation across the device grid. |
| **Reaction Diffusion** | Simulates two interacting chemicals to produce evolving organic patterns. |

Selecting a layer displays its mode-specific controls in the **Layer inspector**, where parameter ranges and defaults adapt to the active mode. All colour controls use **6-bit RGB** values.

## Song Mood

**Song Mood** is Ambience's dedicated audio-reactive mode. It offers eight visual variants — **spectrum bars**, **blobs**, **rings**, **spokes**, **sparks**, a **tide-like ribbon**, **orbiting points**, and **layered terrain** — shaded with a looping three-stop colour palette. Inspector controls tune how the layer responds to frequency bands, beats, vocals, motion speed, and persistence trails.

* **Idle behaviour and trails:** When no audio signal is present, Song Mood can maintain a subtle idle glow. Switching between visual variants immediately clears previous trails so old afterimages do not bleed into the new pattern.
* **Estimated audio bands:** Labels such as bass, drums, and vocals represent real-time spectral estimates rather than isolated audio stems — see [Audio and mapping](audio-and-mapping.md).

## Adaptive

**Adaptive** wraps a standard generative mode so it can respond dynamically to audio mapping:

* **When mapping is inactive:** Adaptive renders its chosen base mode using the layer's saved parameters.
* **When mapping is active:** Live intention values temporarily modulate selected parameters and switch between effects during rendering without overwriting your saved layer settings.

> **Mapping across modes:** **Song Mood** also responds to active mapping automatically by adjusting its speed, sensitivity, and palette hue. Standard generative layers ignore mapping unless wrapped inside an **Adaptive** layer.

## Generated

**Generated** renders custom visual programs built in the **Generative** panel (see [Generative panel and learning](generative-and-learning.md)). You can add any generated candidate directly to your scene as a new layer and inspect or edit its program in the **Layer inspector**.

If you enter invalid program data while editing, Ambience rejects the broken update and keeps rendering the last valid program. Like any other layer type, Generated layers count toward the four-layer scene limit.