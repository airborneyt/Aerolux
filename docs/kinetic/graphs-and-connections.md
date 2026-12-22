# Graphs and connections

A Kinetic graph consists of node instances linked by wires. Evaluation starts at enabled **Output** nodes and traces upstream — any node unreachable from an enabled **Output** has no effect on preview, live hardware output, or MIDI export.

## Ports and wires

Each node exposes typed input and output ports that carry fields. Generators have no inputs. Most processing nodes take a single input, while **Blend**, **Mask**, **Math**, **Logic**, and **Selection** also support **Input B**. Wiring into an occupied input replaces its previous connection, and a single output can fan out to multiple inputs.

* **Cycles:** The graph allows cyclic wiring, but compilation breaks cyclic branches into an unlit field without halting the rest of the graph. If a branch goes dark after rewiring, check for a feedback loop or a wire that replaced an earlier feed.
* **Unwired inputs:** Normally return an unlit field. **Blend**, **Math**, **Logic**, and **Selection** pass through whichever single input is lit; **Mask** requires both mask and base inputs to be lit at a coordinate to render.
* **Simulations and temporal nodes:** Some simulations generate their own state without an input, whereas **Trail** and **Flow Field** need an upstream input to produce visible output. Temporal nodes pass stateful inputs through unchanged and retime only stateless fields.

## Bypass and Active range

**Bypass** retains a node in the graph while altering how it compiles:

* Processing nodes pass their main input through.
* Generators have no input to pass through, so their branch becomes unlit.
* **Output** nodes are skipped.
* Composites pass through their main input without advancing internal stateful fields.

Outside text fields, press `0` with a node selected to toggle bypass.

An **Active** range restricts a node to a start and end tick (unset ranges remain active across the full project). Outside that window, stateless nodes return no field, while stateful nodes halt advancement but can still be sampled at their current state — useful for switching sections without rewiring.

## Automating parameters

Animatable parameters accept keyframes at project ticks with **Hold**, **Linear**, **Ease In**, **Ease Out**, or **Ease In/Out** interpolation, holding the nearest boundary value before the first key and after the last. Once a lane exists, the inspector displays the evaluated value at the playhead rather than letting a static control overwrite the lane.

* **Direct vs. integrated evaluation:** Most lanes evaluate at the current tick, whereas rate parameters (such as **Sweep** or **Ripple** speed) integrate over time so changing a rate shifts motion from its current position.
* **Build-time evaluation:** **Gamma** and **Posterise** resolve parameters when their fields build rather than on every sample — check their individual node references for exact behaviour.

## Grouping nodes into composites

Selecting nodes and grouping them builds a **Composite** containing a nested graph. Up to two distinct upstream sources can cross the boundary into **Group Input** and **Group Input B**, and the selection outputs one result via an internal **Output** targeting `group`. External wires re-route to the composite, and ungrouping restores the inner nodes and boundary links.

* **Nesting and navigation:** Double-click a composite to enter it; use the breadcrumb bar to switch levels, or press `Esc` to step back up. Bake caches accelerate heavy subgraphs but clear on save or invalidating edits — see [Execution](execution.md).
* **Copy, paste, and duplicate:** Clipboard actions operate on the active level, offsetting pasted selections by `(32, 32)` while preserving internal wires. Duplicating a composite clones its nested graph as well.

## Output targets

An **Output** node targets either **Canvas** (sampled across every enabled Stage device) or a named Stage device (sampled for that device alone). Inside a composite, an **Output** targeting `group` defines the composite result. Missing device targets in a saved project fall back to **Canvas**.

Multiple **Output** nodes can feed the same target; device-specific outputs inside composites merge with top-level device outputs during compilation.

## Validation and unused nodes

Unconnected nodes do not affect playback. Airbot's validator flags advisory issues — such as orphan nodes, missing top-level **Output** nodes, duplicate targets, or excessive graph complexity — without blocking compilation or live output.