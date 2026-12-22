# Airbot effort levels

Effort levels define what Kinetic Airbot is permitted to inspect or modify on a node graph.

| Mode | Role |
| --- | --- |
| **Advise** | Answers questions and critiques the graph without modifying it. |
| **Fix** | Proposes repairs for you to review and apply manually. |

## How runs work

Every Kinetic Airbot run starts by capturing a snapshot of your workspace and operating on a separate shadow copy of the graph. Your live project never changes until you review and load or apply a finished result — before committing changes, Aerolux validates the result and confirms that the live graph has not been edited since the run began. Loading a result counts as a single undoable Kinetic action.

Mode policies restrict which tools the model can invoke, validate tool arguments, and enforce step budgets:

* **Advise** cannot call any graph-editing tools.
* **Stopping a run:** Selecting **Stop** cancels execution between model turns and pending tool calls (an in-flight native request may still finish in the background before its output is discarded).

Tool-assisted Kinetic runs require a tool-capable model with a context window of at least **16,384 tokens** (when reported by the provider). If tool calling is unavailable, **Advise** falls back to a plain-text response without graph inspection tools — see [Models and providers](../models-and-providers.md).

## Modes

* [Advise](advise.md): Read-only questions and graph critique.
* [Fix](fix.md): Deterministic fault repairs followed, when needed, by model-proposed corrections.
* [Ideate](ideate.md): Candidate variation generation (not selectable in the current interface).
* [Autonomous](autonomous.md): Full graph authoring and branching (not selectable in the current interface).