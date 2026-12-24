# Troubleshooting

Diagnose issues starting from the observed symptom rather than a guessed cause. Preview rendering, live hardware output, project file handling, and Airbot failures frequently use similar terms (such as *dark*, *disconnected*, or *invalid*) for unrelated underlying reasons.

## Guides in this section

| Symptom / topic | File | Scope |
| --- | --- | --- |
| [Device does not connect or does not light up](device-not-connecting.md) | `device-not-connecting.md` | USB/MIDI port selection, firmware/model overrides, Programmer Mode, and live push failures. |
| [Preview is dark](preview-is-dark.md) | `preview-is-dark.md` | Missing or bypassed **Output** nodes, unlit fields, active-range gates, and canvas sampling mismatches. |
| [Project file will not open](project-file-errors.md) | `project-file-errors.md` | `.alx` JSON structure, section validation errors, and `.bak` recovery steps. |
| [Airbot problems](airbot-problems.md) | `airbot-problems.md` | Effort level limits, shadow graph validation errors, and blocked graph mutations. |
| [Ambience problems](ambience-problems.md) | `ambience-problems.md` | Scene layer stacks, audio-reactive mapping, and Adaptive layer modulation issues. |
| [Performance and timing problems](performance-and-timing.md) | `performance-and-timing.md` | Playback frame drops, stateful field resets, composite baking, and **BPM**/**TimeDiv** sync. |

## General checks before reading further

1. **Isolate Kinetic preview from hardware output:** Confirm whether the issue appears in the Kinetic preview. If preview renders normally while hardware remains dark, the graph is likely valid and the fault lies in the Stage/MIDI connection path.
2. **Test Velocity's Launchpad Preview separately:** **Velocity** and **Kinetic** maintain independent device connections; a working connection in one workspace does not confirm a working connection in the other.
3. **Save a copy before making destructive edits:** Use **File > Save As** (`Cmd`/`Ctrl`+`Shift`+`S`) to save under a new name before experimenting. Aerolux `.bak` backups are written only when saving overwrites an existing `.alx` file (see [Project files](../reference/project-files.md)).
4. **Capture the full error message:** Note the exact error string shown in the interface—Aerolux typically appends the underlying backend error after a readable prefix, and that trailing detail identifies the root cause.

## Notes

* **Hardware diagnostics:** Use **Settings > Launchpad settings > Diagnostics** and **Output test** to verify device identification and SysEx responsiveness (see [Settings](../reference/settings.md)).