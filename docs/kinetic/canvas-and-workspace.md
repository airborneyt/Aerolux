# Canvas and workspace

Kinetic arranges its workspace around a **node menu** on the top left, a **node graph** on the bottom left, an **automation editor** on the bottom right, and an **inspector** on the right, with the **preview** and **transport** docked below the **viewport**, which takes up the centre stage. Drag any divider to resize panes; double-click a divider to restore its default size, or hold `Shift` while dragging to move past snap points.

## Working on the node graph

The node graph is unbounded. Node coordinates persist in saved projects, whereas pan and zoom reset to the default view on load (`pan 60, 40`, `zoom 1`). Moving nodes snaps them to a **20-unit** grid; hold `Shift` to bypass snapping.

* **Navigation:** Drag empty node graph space to pan, and scroll the mouse wheel to zoom around the pointer (`0.25` to `3`). Press `Home` or `.` (full stop) to reset the view. When the graph extends outside the viewport, a minimap appears — click or drag inside it to jump across the graph.
* **Selection and nudging:** Click a node to select it; `Shift`-drag empty space for a marquee selection; `Shift`-click, `Cmd`-click, or `Ctrl`-click to toggle individual nodes. Arrow keys nudge selected nodes by `4` units (`Shift` + arrow moves by `20`). Press `Esc` to dismiss menus or selections before stepping out of the active composite level.

## Adding nodes and wiring connections

Add nodes from the left menu by clicking (places at the default position) or dragging onto the node graph. Library search supports keyboard-driven entry: type to filter across both expanded and collapsed categories, use `Up`/`Down` to highlight a match, and press `Enter` to insert. Double-clicking at an empty point in the node graph opens the same search flow anchored at the pointer.

* **Wires:** Drag from an output port to an input port. Most nodes take a single input, while **Blend**, **Mask**, **Math**, **Logic**, and **Selection** also expose **Input B**. Connecting to an occupied input replaces its existing wire; one output can feed multiple inputs. Double-click a wire to remove it.
* **Cycle protection:** Self-connections and wires that introduce feedback loops are rejected with a warning. You will not be able to route the output of a node into its own input.
* **Special double-click actions:** Double-clicking a **Note** or **Spline** node opens its editor; double-clicking a composite opens its nested graph; the **Airbot** node opens the Airbot panel. Generators/shapes have no inputs, and **Output** has no output.

## Using the inspector

Selecting a node reveals its type, optional custom label, **Live** or **Bypassed** toggle, parameters, **Active** range, and node-specific editors. Renaming updates only the label, never the node type. Animatable parameters can be keyed at the current playhead tick — see [Graphs and connections](graphs-and-connections.md) for bypass, automation, and grouping rules.

On an **Output** node, **Target** chooses between **Canvas** (samples the shared field through every enabled Stage device placement) and a specific named Stage device.

## Controlling time

The transport governs the playhead in ticks (it does not play or analyse audio). Outside text fields, `Space` toggles play/pause. Controls include stop, loop, beat stepping, tick scrubbing, **BPM**, ticks per beat (**TimeDiv**), duration, and **Tap tempo** (`2–4` taps; resets after `3` seconds of inactivity).

Defaults are **120 BPM**, **96** ticks per beat, and **768 ticks** duration. Changes in **Settings** apply to new projects, while transport edits inside an open project stay scoped to that project. The preview evaluates at the playhead even when paused, and scrubbing backwards resets stateful fields — see [Execution](execution.md).

## Preview and undo

The device preview renders enabled Stage devices at their arranged positions and rotations without requiring hardware. **Palette** display mode shows the snapped palette colours used by live output; **SysEx** display mode shows unsnapped 6-bit RGB. The preview header indicates play/pause state and includes **Reset preview**, which restarts stateful simulations at the current playhead without disturbing live hardware output. Note that the **Mirror** node's inspector preview illustrates sampling geometry rather than a device display.

Undo stacks are separate between Kinetic and Velocity. Kinetic retains up to **40** graph undo steps, including undoing a project load or an applied Airbot result.