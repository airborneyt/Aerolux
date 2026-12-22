# Documentation knowledge, live context, history, and actions

In Kinetic, Airbot acts as a single assistant across every mode rather than splitting into separate help, troubleshooting, and editing tools. Both **Advise** and **Fix** share the same offline documentation search, live workspace snapshot, conversation history, and confirmed-action pipeline. While documentation lookup and state inspection run offline on your machine, Airbot still requires a configured local or external model provider to generate natural-language replies.

## Bundled documentation knowledge

This documentation is the source for Airbot's built-in knowledge. It contains:

* **Page metadata:** Page title, category, section, and relative file path.
* **Node metadata:** Node ID, display name, category, kind, aliases, and generated section IDs.
* **Section passages:** Content split at headings, complete with heading paths and section anchors.

Documentation search runs locally without internet access, vector embeddings, or external services. Results appear as numbered excerpts with clickable references.

## Tools available across all modes

Every Airbot effort level — including **Advise** — has access to three read-only and proposal tools:

* **`search_documentation`:** Queries the offline manual and returns ranked excerpts with file paths and section headings (optionally filtered by category, such as Kinetic Nodes, Velocity, or troubleshooting).
* **`get_app_context`:** Retrieves a compact, read-only snapshot of your current workspace state.
* **`propose_action`:** Suggests a single allow-listed navigation action for you to confirm, without executing anything automatically.

Mode policies still enforce strict boundaries — **Advise** cannot modify your node graph.

## Live application context

Before each run starts, Airbot captures a read-only snapshot of your workspace. This snapshot includes the Aerolux and documentation versions, active page, provider and capability summary, Kinetic graph size and reference summary, current selection, transport state, Stage devices, palette and gradient counts, Settings summaries, Velocity defaults and active state, Launchpad connection status, and current validation findings.

Aerolux injects this snapshot into the prompt alongside relevant documentation excerpts and recent conversation turns, and the model can call `get_app_context` during a run to request a fresh snapshot. Context inspection never modifies your graph or settings. To stay within prompt limits, large graphs are summarised in the prompt while remaining accessible in full to read tools.

## Controlled actions

Airbot can propose three navigation actions during a conversation:

* **`open_docs`:** Opens a bundled manual page in the in-app viewer, optionally scrolling directly to a specific heading.
* **`open_settings`:** Navigates to the relevant section in **Settings**.
* **`open_fix_mode`:** Switches Airbot to **Fix** mode so you can review and repair validation issues.

Every action is a suggestion only — it renders as a button with a short explanation and does nothing until you click it. Action proposals cannot run code, access a shell, or modify your graph. Duplicate proposals within the same run are collapsed, and clicking an already completed action will not trigger it twice. If you reload a saved conversation, older action buttons remain clickable, but Aerolux will re-validate each action before running it.

## In-app documentation viewer

Clicking any documentation reference opens an offline viewer directly over the Airbot panel or detached window. The viewer renders the referenced documentation locally — displaying headings, paragraphs, lists, tables, code blocks, and blockquotes as safe text. Each page displays its category and relative path, scrolling automatically to the referenced heading when specified. Press `Esc` or select the close button to return to your conversation.

## Conversation history

Airbot maintains a single conversation history shared between the docked panel and the detached window. Each user prompt and assistant reply is saved locally, with assistant entries also retaining their run status, insufficient-information flag, documentation references, findings, and proposed actions.

History persists under the local storage key `aerolux.airbot.conversation.v1`, which sanitises entries on load, trims oversized payloads, and retains the **40** most recent turns so follow-up questions keep context. You can clear the history at any time from the detached chat window without affecting your project graph.

## Offline and version boundaries

Documentation search, the in-app viewer, action validation, live context collection (aside from native Launchpad hardware queries), and conversation storage all run locally on your machine. Generating natural-language replies still requires a local or external model provider — when using an external provider, your question, matched documentation excerpts, live workspace snapshot, and recent conversation history are sent to that endpoint.

Airbot cannot browse the web, read files on disk at runtime, or execute code, and its knowledge covers only the current Aerolux version. Because live context is captured when a run starts, edits you make to your graph, settings, or hardware while Airbot is working will not appear until you start a new run or trigger a fresh context check.

## Related pages

* [Airbot](index.md)
* [Configuration](configuration.md)
* [Advise](effort-levels/advise.md)
* [Fix](effort-levels/fix.md)
* [Models and providers](models-and-providers.md)