# Text node

`text` is a stateless generator node that renders words onto the canvas using a built-in `5×7` pixel font. It requires no upstream input and suits titles, countdowns, artist names, and on-screen cues.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Text** (`text`) | Text | `AEROLUX` | Up to `128` characters | Use `\|` or a newline with **Line breaks**. |
| **Font** (`font`) | Choice | Sans serif | Sans serif, Serif, Monospace, Bold | Built-in bitmap style. |
| **Layout** (`layout`) | Choice | Single line | Single line, Wrap to rows, Line breaks | Controls line wrapping and breaks. |
| **Behaviour** (`behaviour`) | Choice | Static | Static, Scroll, Bounce, Flash letters, Flash words, Typewriter, Line reveal, Pulse, Wave | Animation mode. |
| **Direction** (`direction`) | Choice | Left | Left, Right, Up, Down | **Scroll**, **Bounce**, **Line reveal**, or **Wave** only. |
| **Size** (`size`) | Number | `0.22` | `0.05` to `2.5` | Base glyph scale. |
| **Width** (`width`) | Number | `1` | `0.2` to `4` | Horizontal scale factor. |
| **Height** (`height`) | Number | `1` | `0.2` to `4` | Vertical scale factor. |
| **Letter spacing** (`letterSpacing`) | Number | `1` | `-0.5` to `3` | Spacing multiplier between characters. |
| **Italic** (`italic`) | Toggle | Off | On / Off | Slants glyph rows. |
| **Rows** (`rows`) | Integer | `2` | `1` to `7` | **Wrap to rows** only. |
| **Motion speed** (`speed`) | Number | `2` | `0.05` to `12` u/s | **Scroll** or **Bounce** only. |
| **Rate** (`flashRate`) | Number | `2` | `0.1` to `12` Hz | **Flash letters**, **Flash words**, **Pulse**, or **Wave** only. |
| **Reveal speed** (`revealRate`) | Number | `12` | `0.5` to `60` chars/s | **Typewriter** or **Line reveal** only. |
| **Line pause** (`linePause`) | Number | `0.35` | `0` to `5` s | **Typewriter** or **Line reveal** only; blank pause between lines. |
| **Loop pause** (`loopPause`) | Number | `0.35` | `0` to `5` s | **Scroll** or **Bounce** only; blank pause before repeating. |
| **Origin X** (`originX`) | Number | `4.5` | `-40` to `40` | Horizontal anchor in canvas units. |
| **Origin Y** (`originY`) | Number | `4.5` | `-40` to `40` | Vertical anchor in canvas units. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | Any value in control range | Applied to lit pixels. |
| **Loop indefinitely** (`infinite`) | Toggle | On | On / Off | Overrides finite **Repetitions** when enabled. |
| **Repetitions** (`repetitions`) | Integer | `3` | `1` to `100` | Active only when **Loop indefinitely** is Off. |

## Behaviour

**Text** rasterises glyphs from a `5×7` bitmap font with configurable style (**Font**), slant (**Italic**), **Size**, **Width**, **Height**, and **Letter spacing**. **Layout** selects single-line output, automatic row wrapping, or explicit line breaks (via newline or `|`).

* **Motion modes:** **Scroll** and **Bounce** use **Motion speed**, **Direction**, and **Loop pause**.
* **Cadence modes:** **Flash letters**, **Flash words**, **Pulse**, and **Wave** use **Rate** (**Direction** also applies to **Wave**).
* **Reveal modes:** **Typewriter** and **Line reveal** use **Reveal speed** and **Line pause** (**Direction** applies to **Line reveal**).
* **Cycle bounds:** **Loop indefinitely** and **Repetitions** bound cycle count; when finite, the final cycle fades out.

## Example

Set **Text** to `Kinetic` with **Behaviour** set to **Typewriter** and wire directly into an **Output** node. For a rolling credit cue, switch **Behaviour** to **Scroll** and **Direction** to **Left** so it loops across the device.

## Notes

* **Character set:** Normalises input to uppercase and renders `A–Z`, `0–9`, space, `.`, `-`, `!`, and `?`; unsupported characters fall back to `?`.
* **Line cap:** **Wrap to rows** and **Line breaks** display at most `7` lines.
* **Bitmap stepping:** Because the source is a fixed pixel font, large **Size** values step in discrete pixel increments rather than anti-aliased vector curves.

Return to [Generators](index.md).