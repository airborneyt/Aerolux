# Output and presets

The Output card is the calculated gradient in its final form. It shows the gradient bar, a chip for each velocity, and a read only text area. Session history and undo history are separate lists described below.

## Output text format

Each step is one line in the form `step, velocity;`. Step numbers start at 0. A four step gradient with velocities 12, 20, 44 and 48 is written as:

```text
0, 12;
1, 20;
2, 44;
3, 48;
```

The same text is used for clipboard copy and for `.txt` export. Text import accepts this format. See [Interface](interface.md) for import limits, including the rejection of files with more than 32 entries.

## Copy

Copy copies the full output text to the clipboard, one line per step. Clicking an individual velocity chip copies only that velocity value. The hint under the text area describes both actions.

## Export .txt

Export .txt opens a save dialog for a text file. The suggested file name is the velocity values joined by spaces. The file content is the output text format shown above.

Exporting also adds an entry to Session history. The entry stores the stops, the calculated result, algorithm, easing, steps, HSL direction, hue shift, tint and envelope at the time of export.

## Save button in the Output card

Save in the Output card header opens an inline name field. The field accepts up to 48 characters. You cannot save a gradient with an empty name, and you will be met with a warning message instead.

Confirming saves a preset with the current stops, steps, algorithm, easing, HSL direction, hue shift, tint and envelope. If a preset with the same velocity sequence already exists, the save still completes and a warning names the existing preset. When the saved preset count reaches 30, the save also shows a count warning suggesting a backup export.

## Session history

Session history is the list in the bottom right card. It is held for the current session and is not saved to or loaded from a project file. Export .txt is the action that adds entries to it.

The list keeps the last 12 entries, newest first. Each entry shows the gradient bar and the time of export. Clicking an entry restores its stops, algorithm, easing, steps, HSL direction, hue shift, tint and envelope into the editor and shows a restored message. Restoring first pushes an undo snapshot, so the restore can itself be undone. Clear empties the session history list.

## Undo and redo

Undo and redo use snapshot stacks held in memory. The undo stack keeps up to 40 snapshots and the redo stack is cleared whenever a new undo snapshot is pushed. A snapshot stores stops, steps, algorithm, easing, HSL direction, hue shift, anti repeat, tint, envelope, selected stop and next stop id. Palette, sort mode and Pick selection are not part of the snapshot.

Most editing actions push a snapshot before they change the gradient, including adding, dragging and deleting stops, reverse, invert, randomise, hue shift reset, complementary Load, preset Load, text import confirmation, Airbot Load and Auto-fix changes. The Gradient editor header buttons show the current availability. The keyboard shortcuts are `Cmd` or `Ctrl`+`Z`, `Cmd` or `Ctrl`+`Y` when you are not typing in a field.

## Presets button and overlay

The Presets button in the page header opens the presets overlay. Opening the overlay returns the view to the main preset list, removes expired deleted presets, and reloads the saved and deleted preset lists.

The left side of the overlay shows the current gradient with its algorithm, easing, step count, hue shift when it is not zero, envelope shape when it is not None, and colour tags. Colour tags are derived from the calculated velocities, including hue and brightness bands and the white and black bands for the grey region.

The right side contains a tag search and the preset list. Tag groups are Colour, Mood, Algorithm, Easing, Direction, Envelope and Length. Colour tags cover red, orange, yellow, green, blue, purple, pink, white and black. Mood tags cover bright, muted, dim, dark, deep and pastel. Length tags run from 2 steps to 32 steps. Tags that do not occur in any saved preset are disabled. Clicking a tag toggles it in the search, and the list is filtered to presets that match the active tags. The sort control offers Newest, Oldest and A to Z.

Each preset card shows the name, gradient bar, metadata pills, colour tags and saved date. Double clicking the name starts inline renaming. Enter or leaving the field commits the rename, Escape cancels it, and an empty name is refused. Load pushes an undo snapshot, replaces the stored stops, algorithm, easing, HSL direction, hue shift, tint, envelope and steps, selects the first stop, and closes the overlay. Anti repeat is not stored in a preset state, so loading a preset leaves the current anti repeat setting unchanged. Delete moves the preset to Recently Deleted instead of erasing it, as described in the next section.

The overlay also has Export and Import controls. Export downloads all saved presets as one JSON file named with a timestamp. Import accepts preset JSON files and plain gradient text files, skips presets whose id already exists, and reports how many presets were imported and skipped.

## Recently deleted and soft delete

Delete in the overlay performs a soft delete. The preset is removed from the main list and stored in a deleted list with the deletion time and origin. The deleted list holds up to 20 presets. When a new soft delete would exceed that limit, the oldest deleted entry is dropped from the deleted list.

Deleted presets expire after 30 days. Opening the overlay purges deleted entries older than that limit. The Recently Deleted view shows the days remaining before expiry for each entry. Restore moves a deleted preset back to the main list and clears its deletion markers. The Delete button inside Recently Deleted erases the preset permanently.

## Preset storage

Exporting presets to JSON is the only supported way to copy the saved set out of the app in batches. You can also choose to export each gradient individually as .txt files.
