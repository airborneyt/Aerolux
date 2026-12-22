# Ambience

**Ambience** runs continuous, live lighting scenes across your connected Launchpad hardware. Each scene composites up to **four layers**, with each layer running either a generative or an audio-reactive mode. You can connect an audio input to drive reactive visuals, or run Ambience entirely without audio. Ambience scenes are saved in their own `.json` files, separate from `.alx` lightshow projects.

## Pages in this section

* [Interface and layers](interface-and-layers.md): Arrange scenes, adjust layer settings, manage device connections, and save or load scene files.
* [Modes](modes.md): Explore available layer modes and how each responds to audio or mapping.
* [Audio and mapping](audio-and-mapping.md): Connect an audio input, inspect live analysis, and configure mapping profiles.
* [Generative panel and learning](generative-and-learning.md): Build Generated layers, teach corrections, and manage optional model packs.
* [Solar and location](solar-location.md): Configure the **Solar Sky** mode, geographic location, and sky palette.

## How Ambience differs from Kinetic

Ambience renders a continuous live scene for as long as it is running — it does not use Kinetic's node graph or timeline, nor does it export MIDI Files. Instead, Ambience composites layers in full **6-bit RGB** colour without snapping values to the Launchpad palette. When you need timeline sequencing, node-based effects, or MIDI export, use [Kinetic](../kinetic/index.md).

## Audio and privacy

All audio analysis happens locally on your computer:

* **No recordings or uploads:** Ambience holds only a short audio buffer in memory during live analysis — it never saves audio recordings or uploads audio or training data.
* **Local profile storage:** Personalisation profiles and audio mapping profiles are stored as local files on your machine.
* **Estimated audio labels:** Labels such as **Bass**, **Drums**, and **Vocals** represent real-time frequency and spectral estimates rather than isolated audio stems — see [Audio and mapping](audio-and-mapping.md).