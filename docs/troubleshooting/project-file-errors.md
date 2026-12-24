# Project file will not open

Aerolux `.alx` project files are JSON documents that must contain valid **Velocity** and **Kinetic** sections to open. Partial loads are not supported—if either section fails, the file is rejected.

## Error messages and causes

| Message pattern | Cause | Resolution |
| --- | --- | --- |
| `is not a valid Aerolux project file (malformed JSON)` | Unparseable JSON, truncation during write, or zero/tiny file size. | Inspect file size first; if a sibling `.bak` copy exists, restore or copy it to an `.alx` filename and retry. |
| `does not look like an Aerolux project file` | Valid JSON, but the top-level `aerolux` flag is missing or `false`. | Confirm you selected an `.alx` show file rather than a preset JSON, mapping file, Ambience scene, or renamed export. |
| `Project file is missing valid Velocity data` | Absent or malformed `velocity` section (missing stop structure or numeric step count). | Avoid manual editing unless required; compare against a fresh `.alx` file (stops need at least two entries; steps must be numeric). |
| `Project file is missing valid Kinetic data` | Absent `kinetic` section, or `rootInstances`, `rootWires`, or `devices` are not arrays. | Compare against a fresh `.alx` file or the schema in [Project files](../reference/project-files.md) before repairing. |

## Backup and crash recovery

### Backup files (`.bak`)

When overwriting an existing `.alx` file, Aerolux best-effort copies the prior file to `<path>.bak`. Because **Open Project** filters for `.alx`, `.bak` files do not appear by default:

* Show all files in the OS file dialog, or copy/rename the `.bak` file to a new `.alx` name in your file manager before opening.
* A missing `.bak` file usually indicates a first-time save or a failed best-effort copy—it does not mean the save itself failed.

### Crash recovery

Aerolux writes autosave snapshots `3` seconds after edits while a project is dirty, and clears the snapshot on a successful manual save. After an unclean exit:

1. Check the recovery prompt's timing text before acting (restored data may be newer than the last manual save but is not yet written to disk).
2. Restore the snapshot—**Restore** forces a **Save As** flow.
3. Save explicitly to a chosen `.alx` path.

## Migrations and post-load differences

* **Version field:** Project files write version `1`, and the loader does not currently branch on it. Current migrations convert legacy **Text** node behaviour-row values to layout wrap and fall back invalid **Velocity** fields to defaults.
* **Bake caches:** Composite bake caches are never persisted in `.alx` files; re-bake heavy composites after reopening if playback depends on cached frames.
* **Gradient step counts:** **Velocity** steps load across the full `2` to `32` range. Files saved by older builds (before the clamp above `16` was lifted) may still reflect legacy step limits.
* **Custom palettes:** Embedded custom palettes travel inside the `.alx` file. Files saved with the default palette expect the default palette on load unless overridden by a default palette in [Settings](../reference/settings.md).

## Notes

* **Schema reference:** See [Project files](../reference/project-files.md) for saved vs. non-saved fields and atomic `.tmp`/`.bak` write mechanics.

Return to [Troubleshooting](index.md).