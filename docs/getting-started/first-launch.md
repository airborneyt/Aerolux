# First launch

Aerolux opens to the **Home** screen, where you can start a new project, open an existing `.alx` file, or reopen recent work.

Your recent projects list holds up to **200** entries by default (adjustable via the **Max recent projects** setting). Pinning a project locks it to the list so Aerolux will not drop it when pruning older entries to stay under the limit.

## Navigating with the sidebar

The left sidebar switches between **Home**, **Velocity**, **Kinetic**, **Ambience** (once unlocked), **Docs**, and **Settings**. Switching between these views preserves your current work without discarding unsaved changes. If you have unsaved edits when opening another project, creating a new project, or quitting Aerolux, the application prompts you to save first.

You can also jump directly between views using global keyboard shortcuts:

| View | macOS | Windows / Linux |
|---|---|---|
| **Home** | `Cmd+1` | `Ctrl+1` |
| **Velocity** | `Cmd+2` | `Ctrl+2` |
| **Kinetic** | `Cmd+3` | `Ctrl+3` |
| **Settings** | `Cmd+,` | `Ctrl+,` |

See [Keyboard shortcuts](../reference/keyboard-shortcuts.md) for the full shortcut list.

## Creating a project

Select **New Project** on the Home screen, or go to **File > New Project** (`Cmd+N` on macOS, `Ctrl+N` on Windows/Linux). If you have not chosen a **Default editor** in Settings, Aerolux asks whether you want to open the new project in Velocity or Kinetic.

Every new project is initialised with ready-to-use defaults across both editors:

* **Velocity gradient:** Starts with two colour stops—palette index `1` at position `0` and palette index `48` at position `1`—using the default step count, interpolation algorithm, and easing curve configured in Settings.
* **Kinetic graph:** Starts with a single **Output** node on an empty canvas (unless **Add an Output node to new Kinetic graphs** is turned off in Settings).
* **Stage:** Includes one enabled device positioned at the canvas origin (`0, 0`) and marked as primary.
* **Transport:** Defaults to **120 BPM**, **96 ticks per beat**, and a **768-tick** total duration (eight beats), adjustable in Settings.

## Saving your project

* **Save:** Select **File > Save** (`Cmd+S` / `Ctrl+S`) to write changes to your current `.alx` file.
* **Save As:** Select **File > Save As** (`Cmd+Shift+S` / `Ctrl+Shift+S`) to save a copy under a new name or location.

`.alx` project files are stored as structured JSON documents. Whenever you overwrite an existing project, Aerolux automatically creates a sibling `.bak` backup file beforehand. See [Project files](../reference/project-files.md) for details on file structure and restoring backups.

## Configuring Settings

Open **Settings** (`Cmd+,` / `Ctrl+,`) to customise interface appearance, motion, language, UI sound effects, haptics, your default startup editor, Velocity and Kinetic transport defaults, the recent projects cap, and Discord Rich Presence. See the [Settings reference](../reference/settings.md) for every available option.