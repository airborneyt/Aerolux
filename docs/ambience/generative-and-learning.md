# Generation and learning

Ambience includes an optional **Generative** panel for creating custom effect programs alongside a local **Learning** system that adapts audio perception and visual mapping to your preferences. Neither feature is required to build standard scenes, run **Song Mood**, or use preset mapping profiles.

## Creating a Generated layer

1. Enable **Generative** in the **Stage** pane.
2. Set your generation constraints and generate a candidate — the **seed** value keeps any result reproducible, while **Regenerate** increments the seed for a fresh variation.
3. Preview the candidate directly inside the panel without starting playback or modifying your active layer stack.
4. Refine its primitives or save the program, then select **Add to stage** to insert it as a new **Generated** layer (subject to the standard four-layer scene limit).

Each generated program combines **one to three primitives** — such as waves, sweeps, pulsing, flow, convergence, or distribution — each with its own spatial arrangement, blending mode, and colour controls. While you can edit the underlying program `.json` directly in the **Layer inspector**, creating effects in the **Generative** panel is the recommended workflow. If an edit produces invalid program data, Ambience rejects the change and continues rendering the last valid program.

## Teaching and training

The local learning system uses your examples to fine-tune how Ambience interprets music or maps audio to visuals:

* **Collecting examples:** Add corrections and preference ratings manually, or turn on optional **automatic capture** to record examples whenever you adjust mappings, override effects, or keep generated programs. All training examples remain stored locally on your computer.
* **Training and validation:** Training requires at least **three** usable examples and fits residual adjustments on top of Ambience's built-in behaviour rather than replacing it from scratch. When **eight or more** examples are available, Ambience holds aside a validation subset to verify that the trained model improves on the baseline — rejecting the update automatically if validation accuracy drops. You can revert to an earlier trained version or reset back to baseline behaviour at any time.
* **Sharing profiles:** Perception profiles and visual mapping profiles are managed independently and can be exported as versioned bundles. Importing a bundle displays a compatibility preview first so existing profile stacks are never overwritten silently.

## Model packs

Model packs are optional calibration files. Before installing any pack, Ambience verifies its exact file size and **SHA-256** hash. Downloading a pack requires an internet connection, though previously installed packs work fully offline.

* **`dsp-mel-1`:** Encoder calibration data used by Ambience's audio perception encoder.
* **`perception-encoder-v1`:** Can be downloaded and stored locally.

Model packs contain static calibration data rather than executable code, and no pack is required for everyday Ambience operation.