# MIDI output

Aerolux provides two live hardware output paths — **Kinetic live push** and **Velocity's Launchpad Preview** — alongside MIDI File export. Both live paths use the same Launchpad Pro grid layout and 128-entry colour palette, though each manages hardware connections differently.

## Launchpad Pro grid layout

Aerolux maps the Launchpad Pro onto a **10 × 10** internal coordinate space with `x` running `0` to `9` (left to right) and `y` running `0` to `9` (bottom to top). The main pad grid spans `x = 1..8` and `y = 1..8`, while edge buttons and status LEDs occupy the perimeter:

| Region | Coordinates | SysEx pad addresses | Export MIDI notes |
| --- | --- | --- | --- |
| **Top edge row** | `y = 9`, `x = 1..8` | `91` to `98` | `28` to `35` |
| **Right edge column** | `x = 9`, `y = 1..8` | `19, 29, 39, 49, 59, 69, 79, 89` | `107` down to `100` |
| **Left edge column** | `x = 0`, `y = 1..8` | `10, 20, 30, 40, 50, 60, 70, 80` | `115` down to `108` |
| **Bottom edge row** | `y = 0`, `x = 1..8` | `1` to `8` | `116` to `123` |
| **Setup light** | Top-left corner (`x = 0, y = 9`) | `90` | `26` |
| **Logo / Mode light** | Shared physical LED | `99` | `27` |

* **Main grid Drum Rack layout:** Export notes follow the Launchpad Pro Drum Rack convention. The bottom playable row (`y = 1`) maps to notes `36, 37, 38, 39, 68, 69, 70, 71`, with each higher row incrementing by `4` (keeping the left four columns in the `36–67` block and the right four columns in the `68–99` block). Aerolux uses this table consistently across MIDI export, **Clip Import**, and **Note** pattern positioning.
* **Merged bottom row (Pro Mk3):** The Launchpad Pro Mk3's second physical bottom row (`SysEx` pads `101` to `108`) mirrors the primary bottom row rather than appearing as an eleventh row — Aerolux's device layer writes the merged bottom row to both physical rows, and older Mk3 files using export notes `12` to `19` still import onto `y = 0`.
* **Virtual bottom corners:** The two bottom corners (`x = 0, y = 0` and `x = 9, y = 0`) are non-addressable placeholders that keep the internal model a clean 10 × 10 square; they have no physical LEDs or export notes and are omitted from hardware output.

### Logo and Mode lights

On hardware, Logo and Mode share a single physical LED (`SysEx` pad `99`, export note `27`). Aerolux displays both cells separately in preview space — **Logo** at the top-right corner and **Mode** below the grid — and uses each Stage device's **Logo or Mode** preference to decide which cell drives the physical LED (ignoring the other). Reconnect the device port after changing this preference so Aerolux refreshes its hardware address mapping.

## Kinetic live output

Kinetic drives hardware directly from active port connections configured in **Stage**:

1. Aerolux drives a device once it is enabled, connected to a port, and assigned a live output index by the backend.
2. The shared **Canvas** field (or a device-targeted branch) is sampled at pad positions transformed through the device's Stage placement.
3. Device brightness is applied and colour channels are clamped to `0..63`.
4. In **Palette** display mode, Aerolux sends the full 128-entry palette to the Rust backend once and snaps every colour to the nearest active entry (`1` to `127`, skipping index `0`), caching matched RGB triples. In **SysEx** display mode, quantisation is disabled and raw 6-bit RGB values are transmitted directly.
5. Each device's frame is diffed strictly against its previous frame — only changed pads are sent, packed into SysEx messages of up to **24 pads** each.

The live output driver runs on a dedicated timer independent of the browser render loop at the frame rate chosen in **Stage** (defaulting to **60 FPS** on startup; **Unlimited** uses a `1 ms` interval intended only for brief tests).

* **Unexpected disconnects:** Aerolux polls port availability every **750 ms** and watches for transmission errors. If a controller disconnects, Aerolux marks it disconnected and displays a reconnection prompt in Stage.
* **Manual disconnects:** Disconnecting a port manually from Stage sends an all-zero clear frame, waits **50 ms**, and closes the port so the hardware is left completely dark.

## Velocity Launchpad Preview output

Velocity manages its own standalone single-device connection inside the **Launchpad Preview** panel:

* **Refresh & Connect:** **Refresh** scans available MIDI output ports and auto-selects the first device found; **Connect** opens the port and transmits the current gradient immediately.
* **Live updates & controls:** While connected, gradient edits resend automatically. Use **Send** to retransmit manually or **Clear** to turn off the preview pads.
* **Static mapping:** Maps up to **32 gradient steps** across four rows of eight pads — steps `1–8` to SysEx pads `51–58`, steps `9–16` to `41–48`, steps `17–24` to `31–38`, and steps `25–32` to `21–28`. Unused pads in those rows are set to black so shortening a gradient leaves no stale lights behind.
* **Play animation:** Cycles the gradient across the full 8 × 8 grid by advancing the step offset each frame. Set speed manually in milliseconds (`50` to `800 ms`, default `200 ms`) or sync to BPM (`20` to `300 BPM` with bar, half, quarter, or eighth-note subdivisions). Adjusting speed mid-playback restarts the cycle, and **Stop** restores the static gradient.

Velocity also supports rewriting `.mid` files directly via Ableton injection — see [Velocity MIDI preview](../velocity/midi-preview.md).

## MIDI file export from Kinetic

When exporting a show, Aerolux samples the compiled graph every **4 ticks** per enabled device, quantises colours to palette indices (`0` = off), and writes MIDI note events only when a pad's palette index changes.

* **Suggested filenames:** Generated from the lowercase Stage device name (with spaces replaced by underscores) followed by the last six characters of the device ID and `.mid`, confirmed via a save dialog for each device.
* **Stateful timing:** Stateful fields advance during export at the canonical transport rate (`BPM × TimeDiv ÷ 60`), seeding state at tick `0` before stepping forward at each exported tick interval — see [Execution](../kinetic/execution.md).

## Importing MIDI into Kinetic

**Clip Import** loads `.mid` files, mapping note numbers to canvas coordinates via the Launchpad Pro grid layout above and reading note velocities as palette indices (`Note On` with velocity `0` turns a pad off).

* **Playback controls:** **Transpose** shifts incoming note numbers prior to grid lookup, **Time Stretch** scales event tick timing, and **Repetitions** / **Loop indefinitely** follow standard repeating generator rules (applying a fade on the final pass when finite looping is set).
* **Layout caveat:** Files authored for a non-Drum Rack pad layout will appear scrambled because Aerolux always interprets note numbers using the Launchpad Pro Drum Rack mapping.