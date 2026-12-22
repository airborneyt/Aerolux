# Airbot

**Airbot** is Aerolux's optional AI assistant. This section covers how Airbot works inside Kinetic and how to configure its model providers — for Velocity's gradient tools, see [Airbot in Velocity](../velocity/airbot-in-velocity.md).

In Kinetic, Airbot shares conversation history, offline documentation search, and a read-only snapshot of your workspace across its active modes. While documentation search works completely offline, generating replies requires either a local model or a configured external provider. See [Documentation knowledge, live context, history and actions](knowledge-context-and-actions.md) for details.

Airbot always operates on a separate copy of your node graph. Generated changes never modify your live project until you review and load them, and loading a result counts as a single undoable Kinetic action.

## Modes in the interface

Modes determine what Airbot can inspect or modify. Two modes are active in the shipped interface, alongside two additional modes implemented in code:

| Mode | Panel label | Button label | Behaviour |
| --- | --- | --- | --- |
| **Advise** | Advise | Ask | Read-only mode for answering questions about your graph and Aerolux features. |
| **Fix** | Fix | Repair | Proposes repairs for broken graphs. Local runs check hardware eligibility first. |

See [Effort levels](effort-levels/index.md) for a full comparison, or read the individual guides for [Advise](effort-levels/advise.md) and [Fix](effort-levels/fix.md).

## Reviewing a run

Before starting a run, Airbot captures a snapshot of your current graph. In **Fix** mode, Airbot edits a copy of that graph and validates the result before presenting it. Once the run completes, review the summary, proposed changes, and validation status, then load the result if it matches what you want.

If you edit your live graph while Airbot is running, Aerolux rejects the outdated result when it finishes so you can run it again safely against the updated graph.

## Documentation and suggested actions

Airbot can open relevant manual pages directly in its offline viewer and suggest quick actions, such as jumping to a **Settings** section or switching to **Fix** mode. Airbot never executes a suggested action until you click it. If the bundled documentation does not cover a specific node or feature, Airbot states that limitation rather than guessing — see [Documentation knowledge, live context, history and actions](knowledge-context-and-actions.md).

## Models and providers

Airbot runs against one of two model backends, configured in the **Airbot** section of **Settings** (see [Configuration](configuration.md)):

* **Local:** Runs a `llama.cpp` server directly on your computer using a model downloaded through Aerolux. No data leaves your machine. See [Models and providers](models-and-providers.md).
* **External:** Connects to an OpenAI-compatible API endpoint that you configure. Prompts and tool outputs are sent to that external service — **Settings** displays a warning when you switch to an external provider, as that provider governs Airbot's capability, privacy, and reliability.

## Panel, detached window, and orb

The Kinetic Airbot panel sits along the bottom of the Kinetic workspace. You can collapse it into a draggable pill and click it again to expand. Inside, the panel displays the active mode, prompt box, run button, local server controls, and activity log.

* **Detached window:** Select the **Detach** button to pop Airbot out into a separate window. Execution still runs inside the main Kinetic window while the detached window mirrors state and sends commands back. A status bar in the main workspace lets you redock the panel at any time (closing the detached window also restores the docked panel).
* **Floating orb:** Inside a detached window, you can minimise Airbot further into an always-on-top draggable **orb pill**. Its status indicator shows whether Airbot is offline, idle, working, stopped, in an error state, or waiting for you to review a finished result. Click the chevron button on the pill to restore the full window.

## Stopping a run

While Airbot is working, the run button changes to **Stop**. Selecting **Stop** triggers an abort signal that halts new model turns and tool calls and marks the run as cancelled — cancelled **Fix** runs produce no loadable changes.

> **In-flight requests:** Clicking **Stop** immediately halts the interface and cancels subsequent steps, though a native model request already in progress may finish running in the background before its output is discarded.

## Airbot in Velocity

Velocity includes two dedicated Airbot panels: a **generative panel** that builds gradients from text prompts or attached images, and an **automation panel** that edits your open gradient or produces batches of variations. Both panels share the provider configured in **Settings**, but run through grammar-constrained paths rather than Kinetic's tool loop — see [Airbot in Velocity](../velocity/airbot-in-velocity.md).

## Where to go next

* [Documentation knowledge, live context, history and actions](knowledge-context-and-actions.md): How offline documentation grounding, live workspace context, history, and confirmed actions work.
* [Configuration](configuration.md): Provider setup, sampling controls, and connection testing.
* [Models and providers](models-and-providers.md): Local model downloads, hardware eligibility checks, external endpoints, and API key storage.
* [Effort levels](effort-levels/index.md): Permissions, available tools, and step budgets for each mode.