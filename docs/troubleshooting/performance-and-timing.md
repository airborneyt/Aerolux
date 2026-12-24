# Performance and timing problems

Diagnose frame drops, live output lag, timing drift across preview/export/bake, scrubbing resets, automation jumps, and GPU contention during Airbot generation.

## Symptoms at a glance

| Symptom | Primary cause | Quick fix |
| --- | --- | --- |
| **Kinetic preview stutters** | Heavy stateful grids/particle pools or system memory/CPU pressure. | Lower **Resolution**, particle count, steps/sec, or iterations/step; bake settled subgraphs into a **Composite**. |
| **Live output lags or drops frames** | Excessive **Stage** live rate, hue-churn cache misses, or USB/cable saturation. | Set live rate to `60` fps (startup default) and check USB cable/hub/port sharing. |
| **Preview, export, and bake differ** | Sampling intervals (`1` frame vs. `4` ticks), catch-up caps, or legacy project conversion. | Account for `4`-tick export/bake sampling and check projects saved in older builds. |
| **Scrubbing changes the show** | Backward scrubbing resets stateful simulations to their seeded state. | Play forward from the start/seek point, or bake the section into a **Composite** for scrubbing. |
| **Automation snaps or looks steppy** | Direct vs. integrated parameter evaluation, or build-time parameters (**Gamma**, **Posterise**). | Check the node's parameter behaviour on its reference page before automating. |
| **Velocity panels slow during Airbot** | Local `llama.cpp` GPU load, sequential batch runs, or external network latency. | Click **Stop** in the Airbot panel (rather than closing Aerolux) to free GPU resources. |

## Kinetic preview stutters

Stateful graphs are the primary cause of preview frame drops. Simulations advance at a fixed `60` steps per second with a maximum of `16` catch-up steps per frame (excess elapsed time after a stall is discarded).

### High-cost node patterns

* **Reaction-Diffusion:** High **Iterations/step** at **Resolution** `20` updates a `21 × 21` board multiple times per simulation step.
* **Flocking and Attractor:** Large particle pools write buffer deposits on every step.
* **Particle collision:** Evaluates pairwise checks within its pool, scaling quadratically ($O(n^2)$) as pool size increases.
* **Trail, Diffusion, and Flow Field:** Sample upstream inputs across grids on every step.

### Resolution steps

1. **Reduce simulation load:** Lower **Resolution**, particle count, steps per second, or iterations per step first.
2. **Bake settled subgraphs:** Group finished sections into a [Composite](../kinetic/nodes/utility/composite.md) and bake them to cache sampled frames. Bake caches are held in memory only and are not saved in `.alx` project files, so reopened projects start unbaked.
3. **Separate UI lag from graph cost:** Panel dragging and general UI sluggishness indicate system-level load rather than graph evaluation—close other heavy applications before trimming nodes.

## Live output lags or drops frames

* **Cap the Stage live rate:** Lower the **Stage** live rate from **Unlimited** to `60` fps. **Unlimited** polls at a `1` ms interval and queues only the latest frame per device, but still consumes significant CPU and USB bandwidth. `60` fps is the startup default and matches the simulation clock—higher rates mostly resample unchanged simulation states.
* **Account for palette snapping cache:** Palette snapping is cached in the Rust backend per RGB triple. Rapid colour churn from hue automation lowers cache hit rates, though it remains much cheaper than raw SysEx transport.
* **Inspect USB hardware before the graph:** Long SysEx messages are chunked at `24` pads, making a full device frame compact. If output stutters at `60` fps, test the USB cable, hub, and port sharing before simplifying the graph.

## Stateful timing between preview, export and bake

All evaluation paths share a single transport conversion formula:

$$\text{Ticks per second} = \frac{\text{BPM} \times \text{TimeDiv}}{60}$$

* **Preview and live output:** Advance stateful fields on a fixed `60` Hz simulation clock driven by elapsed time derived from playhead tick deltas at that rate.
* **MIDI export:** Advances stateful fields by each exported tick step at the same rate (tick `0` advances by zero to seed initial state, matching preview startup).
* **Baking and Airbot previews:** Advance by the tick delta between cached or preview frames using the same rate.

Remaining discrepancies stem from sampling granularity rather than tempo math: preview samples every rendered frame, MIDI export and composite baking sample every `4` ticks, and the simulation clock discards catch-up work beyond `16` steps after a stall. Projects saved by older builds that relied on the legacy `TimeDiv`-only conversion may still bake or export differently.

## Scrubbing changes the show

Backward scrubbing resets [stateful fields](../reference/terminology.md) to their seeded initial state. A simulation evolved up to tick `600` cannot be rewound to tick `200` and evaluated mid-development. Play forward from the start (or from an earlier seek point) to rebuild state, or bake the section into a **Composite** if developed state must survive timeline scrubbing (remembering that bake caches do not persist in `.alx` files).

## Automation snaps instead of moving smoothly

* **Integrated vs. direct parameters:** Rate-like controls (such as **Sweep** speed) integrate automation smoothly across ticks, whereas direct controls (such as **Hue Shift** degrees) sample the automation lane directly at the current tick. Check the individual node reference page to confirm whether a parameter is integrated or direct.
* **Build-time parameters:** **Gamma** and **Posterise** resolve their values when fields are constructed, so automating them can appear stepped or inert compared with standard colour nodes.

## Velocity panels are slow during Airbot generation

Local Airbot runs a `llama.cpp` server on your GPU; while the interface stays responsive, throughput depends on hardware capability and system load, and multi-variation batch runs execute sequentially by design. External endpoints add network round-trip latency per turn.

* **Reclaim GPU headroom:** Click **Stop** inside the Airbot panel rather than closing Aerolux when you need GPU capacity back immediately for **Kinetic** live output.
* **Cooperative cancellation:** Stopping halts between model turns; an in-flight native backend request may finish once without committing changes.

## Notes

* **Related guides:** See [Device does not connect or does not light up](device-not-connecting.md) for USB dropout recovery and [Airbot problems](airbot-problems.md) for local GPU server tuning.

Return to [Troubleshooting](index.md).