# Preview is dark

A dark Kinetic preview occurs when no enabled **Output** node produces a field or when the field sampled across every enabled **Stage** device is unlit at the current playhead. Work backwards from **Output** to isolate the break.

## Quick diagnostic matrix

| Symptom | Most likely cause | First check |
| --- | --- | --- |
| **Entire preview black** | Missing, bypassed, or out-of-range **Output** node. | Confirm at least one **Output** is active, wired, and inside its **Active range**. |
| **Branch dark, wires intact** | Bypassed generator, unwired input, or **Mask** with one dark input. | Inspect upstream nodes for **Bypass** and verify both **Mask** ports are lit. |
| **Dark after rewiring** | Wire cycle or silent wire replacement. | Remove feedback loops; confirm the generator is still wired into the chain. |
| **Goes dark mid-playback** | Finite loop/span, **Active range**, or **Clock Scale** = `0`. | Scrub to tick `0`, inspect node tick gates, and verify transport **Duration**. |
| **Dark on one device** | Canvas origin/pivot offset or footprint mismatch. | Compare generator coordinates and **Shift**/**Scale**/**Rotate** pivots against **Stage** placement. |

## Step-by-step troubleshooting

1. **Verify Output state:** Inspector & Stage.
Confirm at least one **Output** node exists, is not bypassed, has its main input wired, and targets **Canvas (all devices)** or a valid **Stage** device (stale device references fall back to Canvas rather than blacking out). Check that the playhead sits inside any **Active range** on **Output**.
    *Verification:* At least one **Output** shows an active live state with a non-empty incoming wire and matching playhead window.

2. **Audit bypasses and utility input rules:** Trace backwards.
Walk upstream from **Output** and check node states: bypassed processing nodes pass their main input through, whereas a bypassed generator emits nothing. Confirm processing nodes have required inputs (generators and shapes start chains; **Trail** and **Flow Field** require input). For **Mask**, verify both inputs are lit; for **Blend**, **Math**, **Logic**, and **Selection**, confirm at least one input is lit and the operation does not zero all channels.
    *Verification:* Every active branch has an unbypassed source and satisfied input/mask requirements.

3. **Eliminate wire cycles and replacements:** Graph wiring.
Check for circular connections — while the editor permits cycles, it renders cyclic branches unlit without a compile hang or visible warning. Also verify no generator was silently displaced, because wiring a second source into an occupied input replaces the first wire.
    *Verification:* Every wire flows strictly acyclic from source to sink and the intended generator remains connected.

4. **Check timing windows and temporal nodes:** Transport & Inspector.
Scrub to tick `0` and verify transport **Duration** covers the pattern. Check for finite **Loop** spans, non-looping **Note** patterns (or empty note lists), finite **Clip Import** repetitions, **Active range** gates, **Delay** clamping to tick `0`, **Clock Scale** set to `0`, or **Spline Manual** progress at `0`.
    *Verification:* Scrubbing across the active tick span reveals non-zero field activity in the graph.

5. **Align canvas coordinates and Stage footprints:** Stage & Transform.
Verify generator origins and **Shift**, **Scale**, or **Rotate** pivots against enabled **Stage** footprints (some pivots default to `(0, 0)` rather than device centre). Unsampled regions outside every enabled device footprint remain dark in preview, live output, and export. Stage devices in negative canvas space are not sampled, and therefore will not display anything.
    *Verification:* Active geometry overlaps at least one enabled **Stage** bounding region in the preview.

6. **Isolate with a minimal chain:** Fallback test.
Disconnect upstream branches except one generator wired to **Output**, then reconnect nodes one at a time until darkness returns. If a stateful simulation looks newborn after seeking backwards, play forward from tick `0` (or an earlier seek point) to rebuild state, or bake into a [Composite](../kinetic/nodes/utility/composite.md) if developed state must survive seeks.
    *Verification:* The baseline generator-to-**Output** chain lights cleanly, and the first reattached node that blacks out is identified.

## Notes

* **Multiple Output nodes:** Disabled **Output** instances are ignored silently; confirm the expected output is enabled.
* **Stateful scrubbing:** Backward seeks reset stateful fields to their seeded initial state—this is expected behaviour, not a broken graph.
* **Hardware check:** If preview renders normally while physical pads stay dark, switch to [Device does not connect or does not light up](device-not-connecting.md).

Return to [Troubleshooting](index.md).