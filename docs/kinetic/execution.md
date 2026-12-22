# Execution

This page explains how a Kinetic graph becomes light — covering compilation, transport timing, stateless and stateful fields, the simulation clock, baking, live hardware output, MIDI export, and **Send to Live**. While this does not teach you how to make lights in Kinetic, it is here for further reading if you are interested.

## Fields

Every node resolves to a **field** in one of two forms:

* **Stateless fields:** Evaluate `sample(x, y, tick)` directly to return a 6-bit RGB colour or nothing. Because repeated calls with the same inputs return the same result, they scrub backwards cleanly.
* **Stateful fields:** Maintain internal state (such as a particle pool or cellular grid) and require `advance(dt, context)` before sampling. They cannot rewind; their current state *is* their history.

Generators, shapes, transforms, colour, temporal, and utility nodes are stateless. Simulations are stateful. Most modifiers are stateful particle nodes — except **Turbulence** and **Shiver**, which are stateless warps — and **Trail** is a stateful simulation despite only retaining its input.

Internal engine colours use **6-bit RGB** triples (`0` to `63` per channel). Snapping to the nearest usable Launchpad palette entry occurs at hardware output (in **Palette** mode) and during MIDI export. Nodes that explicitly quantise colour (such as **Posterise** and **Quantise**) still operate on continuous `0–63` channels.

Canvas coordinates run with `x` increasing right and `y` increasing down. A single Launchpad grid occupies a local **10 × 10** footprint sampled at pad centres through Stage placement rather than integer canvas coordinates alone — which is why generator origins default to `(4.5, 4.5)`, the centre of one grid prior to placement offsets (the leftmost and topmost side buttons are considered column 0 and row 0 respectively).

## Compilation

Compilation walks backwards from enabled **Output** nodes:

1. Resolve each enabled **Output**'s target: **Canvas**, a composite group, or a specific device ID.
2. Recursively build upstream fields, memoising each node once per compile so shared branches build once.
3. Apply bypass rules: a bypassed processing node passes through its main input field; a bypassed **Output** is skipped.
4. Wrap each field in its **Active** range gate.
5. Collect stateful fields created during the walk so the runner knows which instances to advance.

Composites compile recursively: their internal group target becomes the composite field in the parent graph, while device-targeted outputs inside composites merge into the top-level outputs for those devices.

The runner caches compiled graphs until the graph version or composite path changes. Most edits invalidate the cache and recompile; scrubbing backwards also recompiles and resets the simulation clock because stateful fields cannot rewind.

## Transport and ticks

Kinetic measures time in **ticks**:

* **BPM:** Beats per minute.
* **TimeDiv:** Ticks per beat in the transport (defaults to `96`, matching standard MIDI ticks per quarter note at the default `120 BPM`).
* **Tick rate:** Computed as `TimeDiv × BPM ÷ 60` (`192` ticks/s at defaults). A default `768`-tick project equals eight beats, or four seconds at `120 BPM`.
* **Duration:** Total project length in ticks (clamped on seek; minimum `16` ticks in the store).

During playback, elapsed real time advances the playhead via the tick rate. With **Loop** enabled, reaching the end wraps and carries the overshoot remainder into the next cycle; with **Loop** off, playback stops at the end.

Motion units vary by node: generators and modifiers that measure motion in seconds (such as **Flower** growth/rotation, **Rainfall** fall speed, **Text** scrolling, and particle lifespans) derive their rate from transport ticks per second, so changing **BPM** or **TimeDiv** alters apparent speed. Per-tick motion (such as **Sweep** and **Ripple** speed) is not directly scaled by **BPM**.

## Simulation clock

Preview and live hardware output each run an independent graph runner with a fixed-step simulation clock at **60 steps/s**, separate from **BPM**. Each frame accumulates simulation time and advances stateful fields in fixed steps, capping catch-up at **16 steps/frame** and discarding excess elapsed time under heavy load. This allows simulations to degrade gracefully rather than spiral out of control.

Because preview and live output own separate runners, their stateful simulation states can diverge at the same tick even under identical rules:

* Pausing stops preview advancement, while scrubbing still samples stateless fields at the playhead.
* Live output advances stateful fields using real elapsed time while playing.
* Scrubbing forward steps simulations forward; scrubbing backward recompiles and resets them to their initial seeded state before subsequent forward playback advances from there.

## Sampling through Stage devices

Compilation outputs fields keyed by target. For **Canvas**, each enabled device samples its pads:

1. Start from local device coordinates `(x, y)` in `0..9`.
2. Flip `y` around the device centre, rotate clockwise by the device rotation, and add the device position.
3. Sample the field at that canvas coordinate and current tick.
4. Apply device brightness, round, and clamp to `0..63`.

Disabled devices sample nothing. Overlapping **Canvas** placements sample overlapping regions of the same field without automatic inter-device blending. A device-targeted **Output** supplies that device's dedicated field instead of **Canvas**, and MIDI export prefers a device's dedicated field when present.

## Baking composites

Baking caches a composite subgraph as a tick-indexed map of sampled frames on a fixed grid so later evaluations read the nearest earlier cached tick and grid cell without re-running the subgraph.

* **Grouping & scope:** Baking groups the selection first (subject to the two-input, one-output grouping limits) and captures external upstream inputs as they exist at bake time; later changes to external generators do not update baked internals until you rebake.
* **Grid & step:** Bounds come from the rotated footprint of enabled devices (or all devices if none are enabled), sampled on integer canvas points every **4 ticks**. Very large stages coarsen grid spacing automatically to cap work at **16,384** grid points per frame; without device context, baking falls back to a `0` to resolution square (default `40`).
* **Stateful stepping:** Stateful nodes inside a bake advance by the tick delta at the canonical `BPM × TimeDiv ÷ 60` rate, with tick `0` advancing by zero to seed state.
* **Invalidation & persistence:** Editing inside an open composite invalidates bake caches up to the root. Caches are stripped before saving and before undo snapshots, so loaded projects start unbaked.
* **Note conversion:** Baked composites can convert to a **Note** pattern (palette-snapped, dropping index `0`, capped at `5,000` notes with a truncation flag).

Bake when dragging, scrubbing, or live output stutters from simulation overhead; if preview is already smooth, baking is usually unnecessary. Aerolux has been made with performance in mind, so you can expect to have smooth previews and lightshows without baking.

## Live hardware output

Live output shares compiled fields and Stage sampling with preview, then transmits Launchpad Pro SysEx:

* **Eligibility & addresses:** Only enabled devices with a connected output port and live output index are driven. Hardware addresses resolve at connect time from the grid layout and **Logo or Mode** preference; changing that preference updates the UI cache immediately, but you must reconnect before the hardware address list updates.
* **Display modes:** **Palette** mode (default) snaps colours in Rust to the nearest usable entry (`1–127`, skipping index `0`) in the 128-colour palette sent to the backend. **SysEx** mode disables quantisation and sends raw 6-bit RGB.
* **Chunking & cadence:** SysEx messages cap at **24 pads** per packet with multi-layer diffing. A standalone timer (not `requestAnimationFrame`) drives output at `24`, `30`, `60`, `120`, `240` FPS, or Unlimited (`1 ms` interval); startup defaults to **60 FPS** and is not saved in projects.
* **Disconnects:** Manual disconnect from Stage sends an all-zero clear frame, waits briefly, and closes the port so LEDs stay dark.

Hardware pad input is captured by the Rust backend for the **Note** node editor — paused presses write chord steps at the snapped playhead, and armed recording captures held note durations — while having no effect outside the editor. See [MIDI input](../midi/input.md).

## MIDI export

Exporting MIDI from the Kinetic header compiles the graph once and samples each enabled Stage device every **4 ticks**:

* Snaps each sampled colour to the nearest usable palette index (`0` = off).
* Delta-encodes note events only when a pad's index changes, appending a final Note Off for pads still lit at the end.
* Writes Standard MIDI Files (Format 0, one track, division = **TimeDiv**, initial tempo meta-event from **BPM**, events on channel `0`).
* Uses Launchpad Pro Drum Rack export note numbers (with **Logo / Mode** sharing note `27` per device setting and virtual corners omitted).
* Prompts sequentially to save one `.mid` file per enabled device, naming suggestions from the device instance name plus the last six characters of its ID.

Stateful fields advance once per exported tick step across devices (tick `0` advances by zero to seed state) at the canonical `BPM × TimeDiv ÷ 60` rate so exported simulation timing matches preview.

## Send to Live

**Send to Live** uses the Aerolux bridge (typically to Ableton Live via the companion device) rather than writing files, requiring a connected bridge and at least one enabled device. For each device, it creates or updates the linked clip with beat length derived from total duration divided by **TimeDiv**. The bridge transport can also drive **BPM**, play state, looping, and seek position in Aerolux at one tick per beat times the bridge beat position.