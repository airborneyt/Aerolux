# Output and presets

The **Output** card displays your finished gradient after every calculation step has been applied. Each step resolves to a velocity value — a Launchpad palette index — formatted as plain text that you can copy, export, or re-import later.

## Copying and exporting

Each line follows the syntax `step, velocity;`, with step numbering starting at `0`:

```text
0, 1;
1, 16;
2, 40;
3, 64;
```

* **Copy:** Copies the entire velocity list to your clipboard.
* **Velocity chips:** Click any individual velocity chip to copy that single value on its own.
* **Export .txt:** Saves the list to a text file and logs the gradient in **Session history**. (The **Import** tool accepts this exact format — see [Interface](interface.md) for validation limits.)

## Saving and managing presets

Select **Save** in the **Output** card, enter a name, and confirm to store the gradient for reuse across projects.

* **What is saved:** Colour stops, step count, algorithm, easing curve, HSL direction, hue shift, tint, and brightness envelope.
* **What is excluded:** The **Anti-repeat** toggle state.
* **Duplicate warning:** Aerolux permits saving a gradient whose velocity sequence matches an existing preset, but displays a warning first.

Open **Presets** in the page header to browse, filter, and load saved gradients:

* **Filter and sort:** Narrow results by colour, mood, algorithm, easing, HSL direction, envelope, or step length, and sort by newest, oldest, or name.
* **Loading:** Replaces your current gradient settings in a single undoable step.
* **Deleting and restoring:** Deleting a preset moves it to **Recently Deleted**, where you can restore it within **30 days**. **Recently Deleted** holds up to **20** presets — older entries are purged automatically once that limit is exceeded, or you can delete items from **Recently Deleted** to remove them permanently.
* **Backup and sharing:** Export your entire preset library as a `.json` file, or import both preset `.json` files and plain gradient `.txt` files (duplicate preset IDs are skipped automatically during import).

## Session history and undo

* **Session history:** Tracks the **12** most recent `.txt` exports from your current session and clears automatically when you close Aerolux. Select any entry to restore that gradient (undoable).
* **Undo and redo:** Reverses or reapplies gradient edits made during the active session — including loading a preset or restoring from Session history — using the toolbar buttons or `Cmd+Z` / `Ctrl+Z` and `Cmd+Y` / `Ctrl+Y` (when no text field is focused). Undo history does not track palette edits, palette sorting, or **Pick** mode selections.