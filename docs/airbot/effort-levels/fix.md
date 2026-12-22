# Fix

**Advise** is the other available mode in the Kinetic Airbot panel (labelled **Repair** on the run button). Local runs require a hardware eligibility check, whereas external provider runs skip the hardware gate and rely on endpoint capability checks instead.

Enter a problem description in the goal box — or leave it blank to run a general graph check. Fix builds all proposed repairs on a separate shadow copy of your graph; nothing touches your live project until you review and select **Apply fix**.

## Hardware gate for local runs

When using the **Local** provider, Fix stays disabled until your machine passes three checks or you confirm a manual override:

* **Usable memory:** At least **6 GB** available.
* **Free disk space:** Enough space for the estimated **3.5 GB** model file plus a **1 GB** buffer.
* **Inference speed:** At least **8 tokens per second** measured against the connected local model (until speed is measured, the gate remains closed and the panel offers a speed test).

If your computer fails a check, the panel lists the reasons beside the mode selector. Selecting the override prompts for confirmation and warns that Fix may run slowly or produce unreliable results on that hardware. (**Advise** has no hardware gate — see [Models and providers](../models-and-providers.md) for details on how memory and speed are calculated.)

## How Fix runs

Fix executes in two stages on a shadow copy of your live graph.

### Stage 1: Deterministic repairs

First, Fix inspects every graph level in code — without invoking an AI model — and plans automatic repairs for structural faults it recognises:

* Removes wires whose endpoints are missing or whose ports do not match the target node.
* Removes nodes with unknown types.
* Removes **Output** nodes targeting an unknown device.
* Removes duplicate enabled **Output** nodes pointing to the same target.
* Removes device-specific **Output** nodes that conflict with an enabled **Canvas** output (**Canvas** takes priority).
* Resets stored parameter values that violate their parameter rules back to valid defaults.
* Clamps rate parameters into the valid range implied by your current transport settings.
* Wires a lone unwired source node into an enabled **Output** node that lacks an input feed.
* Removes unconnected orphan nodes that require an input.

Fix applies each planned operation to the shadow graph and logs a plain-text description of the repair, skipping intermediate per-step checks and validating the full shadow graph once all deterministic edits finish.

### Stage 2: Model correction

If validation errors remain after Stage 1 — or if you entered a problem description in the goal box — Fix passes the remaining errors and your description to the connected model. This stage requires a model that passes Aerolux's tool-calling and context window checks; otherwise, Fix keeps only the Stage 1 result, marks the run unresolved if errors persist, and notes that resolving a described problem requires a tool-capable model.

During correction, the model has access to read tools (excluding `run_validator`) and graph-editing tools. Because Fix runs authoritative validation in code, `run_validator` is withheld so the model does not rely on a separate validator check, and the system prompt restricts edits strictly to the listed faults or your described issue without adding unrelated nodes.

* **Without a described problem:** The loop stops immediately once the shadow graph validates cleanly.
* **With a described problem:** The loop continues until the model replies without tool calls or hits a step budget ceiling.

## Outcomes

Once a run finishes, Fix reports one of five states:

* **No faults:** No validation errors were found and no problem was described.
* **Ready:** The shadow graph validates cleanly. The panel displays the repair log, a diff against your live graph, and the validation status, enabling **Apply fix**.
* **Unresolved:** Validation errors remain, so **Apply fix** stays disabled and the remaining faults are listed. Edit the graph manually or describe the remaining issue and run Fix again.
* **No change:** Your described problem yielded no graph edits and no validation errors. The panel notes that no changes were made alongside any summary from the model.
* **Cancelled:** You stopped the run manually; no fix is produced.

## Applying a fix

Before applying a repair, read both the repair list and the diff — the diff is the authoritative record of every change that will be written to your project.

When you select **Apply fix**, Aerolux revalidates the proposed graph and checks the graph fingerprint captured when the run began. If you modified the live graph while Fix was running — or if the active graph level no longer exists — Aerolux rejects the apply so you can run Fix again safely. A successful apply writes the shadow graph into the live level as a single Kinetic batch that you can revert with one undo step.

## Tools available in Fix

* **Read tools:** `get_current_graph`, `get_selection`, `get_palette`, `get_transport`, `list_nodes`, `get_node_schema`.
* **Mutating tools:** `add_node`, `set_param`, `add_wire`, `set_time_range`, `add_auto_point`, `remove_wire`, `remove_node`.

Cross-editor tools are not available in Fix mode.

## Budgets

Fix enforces step and mutation limits to keep runs bounded:

* **Described problem:** Up to **4 turns**, **5 evaluations**, and **24 tool calls** (stops after **3** turns with no progress).
* **Error correction only:** Up to **2 turns**, **2 evaluations**, and **6 tool calls** (stops after **1** turn with no progress).
* **Mutation ceilings:** Up to **32** nodes added, **16** nodes removed, **64** wires added, **32** wires removed, and **128** parameter edits. Hitting any ceiling halts the run immediately.

## Related pages

* [Effort levels](index.md)
* [Configuration](../configuration.md)
* [Models and providers](../models-and-providers.md)
* [Introduction](../../introduction.md)
* [Kinetic documentation](../../kinetic/index.md)