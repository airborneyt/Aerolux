# Draw patterns with Note and Spline

**Note** places timed canvas notes along a tick timeline; **Spline** draws a stroke through editable control points. Both nodes emit fields that wire into transforms, colour nodes, masks, and **Output** like any other generator.

## Draw a Note pattern

1. Add a **Note** node and double-click it to open the pattern editor.
2. Author notes across canvas coordinates (horizontal and vertical axes) and ticks (timeline). Each note carries a position, start tick, duration, velocity, and optional per-note colour.
3. Manage lanes and overlaps: notes at the same position share a lane and may hold until — or blend into—the next note in that lane. Overlapping notes within one lane are rejected by both the editor and validation.

### Defaults and colour fallback

* **Initial pattern:** Starts empty, `768` ticks long, and looping. Non-looping patterns render unlit outside their defined length.
* **Colour resolution:** Individual note colour → row default → node **Default colour**.

### Hardware capture and transforms

* **Stage pad input:** With a **Stage** device connected, hardware pads enter chord steps while transport is paused; arming **Rec** during playback records held notes. Placement and rotation map captured pads onto canvas coordinates. Hardware input applies strictly inside the **Note** editor.
* **Moving and repeating:** Route **Note** into **Shift** and animate **X Shift** to translate the pattern; insert **Loop** before downstream nodes to repeat a stateless pattern.

## Draw a Spline

1. Add a **Spline** node and open its editor.
2. Place at least two valid control points and tune their widths, colours, and handles.
3. Set curve type and node parameters for stroke width, dashes, direction, and reveal mode.

### Reveal modes and arc-length timing

| Mode / control | Behaviour | Typical use |
| --- | --- | --- |
| **Manual progress** | Renders a fraction of the stroke from `0` to `1`. | Animate **Progress** from `0` to `1` for a draw-on reveal. |
| **Auto-reveal** | Advances along the curve at a configured speed. | Continuous self-drawing strokes. |
| **Sequential** | Spawns points over time; can trigger a gradient per point. | Configure **Spawn interval** and **Clumping** for chases. |

Progress tracks arc length rather than control-point index, so longer segments take proportionally longer to reveal than shorter spans.

## Convert or export

* **Composite-to-Note conversion:** A baked [Composite](../nodes/utility/composite.md) can convert to a **Note** pattern. Conversion snaps colours to the palette, skips off-colour notes, and caps output at `5000` notes.
* **MIDI export:** Export samples the evaluated graph directly, so **Note** and **Spline** fields export without prior conversion. See [Execution](../execution.md).

## Notes

* **Non-looping dark tails:** Confirm whether **Loop** is enabled if a **Note** pattern drops out after its initial span.
* **Graph rules:** Bypass, active-range, and connection semantics follow [Graphs and connections](../../graphs-and-connections.md).

Return to [Kinetic guides](index.md).