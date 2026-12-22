# Advise

**Advise** is the default mode in the Kinetic Airbot panel (labelled **Ask** on the run button).

Advise explains and critiques your current Kinetic graph and answers questions about Aerolux documentation, settings, and troubleshooting. Because Advise is strictly read-only, it never modifies your graph — it stays enabled for both local and external providers without requiring a hardware eligibility check. Advise draws from the shared offline manual and live workspace snapshot detailed in [Documentation knowledge, live context, history, and actions](../knowledge-context-and-actions.md).

## How Advise runs

Advise executes through one of two paths depending on your connected model's capabilities. Both paths receive your recent conversation history, a live workspace snapshot, and matched documentation excerpts.

### Tool path

When your connected model supports tool calling and meets the minimum context window requirement, Advise runs a multi-turn tool loop using a read-only system prompt. During the loop, the model can inspect your graph, active selection, palette, and transport state, as well as run the graph validator. Once finished, it responds with a concise plain-text explanation grounded in those tool results.

* **Step budget:** Up to **6 turns**, **8 evaluations**, and **16 tool calls**.

### One-shot path

If tool calling is unavailable or the context window check fails, Advise falls back to a single model turn without tools. Aerolux builds the prompt from your question, your currently selected node (or a note that nothing is selected), a reference summary of the graph, recent conversation history, the live workspace snapshot, and matched documentation excerpts. Citations in the reply resolve into clickable documentation links.

This fallback occurs only with a **Local** model that fails the tool-calling probe — **External** endpoints that fail the probe are rejected during connection setup before a run can start. See [Models and providers](../models-and-providers.md).

## Tools available in Advise

Advise grants access exclusively to read-only inspection and proposal tools:

* **`get_current_graph`:** Reads the active graph level along with node references.
* **`get_selection`:** Reads currently selected nodes or wires.
* **`get_palette`:** Reads the palette entries available to the graph.
* **`get_transport`:** Reads transport playback rate and tick range settings.
* **`list_nodes`:** Lists available node types and their port shapes.
* **`get_node_schema`:** Reads parameter definitions for a specific node type.
* **`run_validator`:** Checks the graph for validation issues.
* **`search_documentation`:** Queries the offline manual and gathers ranked excerpts and references.
* **`get_app_context`:** Reads a compact snapshot of live application state.
* **`propose_action`:** Suggests a single allow-listed navigation action for you to confirm.

No graph-editing tools are exposed to the model in Advise mode. If a model attempts to invoke an editing tool anyway, Aerolux's tool policy blocks the call and notifies the model that Advise is read-only.

## Output

After a run completes, the Airbot panel displays:

* **Answer text:** The model's explanation or critique.
* **Validator findings:** Graph issues computed directly by Aerolux, shown separately from the model's reply.
* **Documentation references:** Clickable links that open the referenced pages in the offline viewer. If the bundled manual has no confident match or your question names an undocumented node, Advise displays an insufficient-information or unsupported-node notice instead of guessing.
* **Suggested actions:** Optional buttons for tasks such as opening a documentation page, jumping to a Settings section, or switching to **Fix** mode (nothing runs until you click a button).

Advise confirms whether your graph stayed unchanged throughout the run and never outputs loadable edits — there is nothing to apply and nothing to undo.

## Limits and stopping

The tool path stops automatically if it hits its turn, evaluation, or tool-call ceiling. Selecting **Stop** cancels execution between turns and before pending tool calls, though an in-flight native model request may still finish in the background before its output is discarded.

Although Advise inherits mutation ceilings from the shared base budget in code, those limits are never reached because all mutating tools remain disabled.

## Related pages

* [Effort levels](index.md)
* [Documentation knowledge, live context, history, and actions](../knowledge-context-and-actions.md)
* [Configuration](../configuration.md)
* [Models and providers](../models-and-providers.md)
* [Introduction](../../introduction.md)
* [Kinetic documentation](../../kinetic/index.md)