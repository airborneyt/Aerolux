# Clip Import node

`clipImport` is a stateless generator node that plays a Standard MIDI File back as a Kinetic field. Each note illuminates its mapped Launchpad pad using the note's velocity as a palette index — making it the primary way to bring piano-roll or DAW-authored lightshows into a Kinetic graph.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **File** (`clipData`) | File | No file loaded | Any valid `.mid` file | Parsed on load. |
| **Speed** (`timeStretch`) | Number | `1` | `0.1×` to `4×` | Animatable via automation lane. |
| **Transpose** (`transpose`) | Integer | `0` | `-64` to `64` | Animatable via automation lane. |
| **Loop indefinitely** (`infinite`) | Toggle | Off | On / Off | Overrides finite **Repetitions** when enabled. |
| **Repetitions** (`repetitions`) | Integer | `1` | `1` to `100` | Active only when **Loop indefinitely** is Off. |

## Behaviour

Aerolux parses the MIDI file on load. Both **Note Off** events and **Note On** events with velocity `0` turn a pad off. During evaluation, the node applies **Speed** and **Transpose**, checks the most recent event for that pad's note at the current tick, and outputs the palette colour for that velocity (or nothing when off). By default, playback runs for the configured **Repetitions** count and fades out on the final pass. **Speed** and **Transpose** support automation lanes.

## Example

Load a `.mid` show into **Clip Import**, keep **Loop indefinitely** off with **Repetitions** set to `1`, and wire the output into an **Output** node. Insert a **Hue Shift** node in between to recolour the entire imported sequence without modifying the source file.

## Notes

* **Supported formats:** Accepts Standard MIDI Files in **Format 0** or **Format 1** only; other formats fail with an error.
* **Grid mapping:** Note numbers map through Aerolux's Launchpad Pro layout, so clips authored for another grid mapping will appear shifted or scrambled.
* **Tempo reference:** Uses the file's first tempo event to convert ticks to seconds.
* **Empty state:** Produces no output until a file is loaded.

Return to [Generators](index.md).