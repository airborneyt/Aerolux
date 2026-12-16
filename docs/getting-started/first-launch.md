# First launch

Aerolux opens on the Home page. Home shows two large actions for a new project and opening a project and a list of recent projects below that. Recent projects are kept in the application store and capped by the Max recent projects setting, which defaults to 200. Pinned recents are kept even when older entries are pushed out by that cap. The Home page also shows you informative quick-tips on the right.

## The sidebar

The left sidebar switches between the main pages:

- Home
- Velocity
- Kinetic
- Ambience
- Library
- Settings

The native application menu also has shortcuts for these pages on macOS, Windows and Linux. Home is `Cmd` or `Ctrl`+`1`, Velocity is `Cmd` or `Ctrl`+`2`, Kinetic is `Cmd` or `Ctrl`+`3`, and Settings is `Cmd` or `Ctrl`+`,` (comma).

## Creating your first project

Choose New Project on Home, or use File, New Project (`Cmd` or `Ctrl`+`N`). Aerolux asks whether the new project should start in Velocity or Kinetic, unless you have set a default editor in Settings. Settings, Default editor, can be left unset so that you are asked each time, or set to Velocity or Kinetic.

A new project contains:

- A Velocity gradient with two stops, palette colour 1 at position 0 and palette colour 48 at position 1, 16 steps, the RGB nearest algorithm and linear easing, unless your Settings defaults for Velocity steps, algorithm and easing say otherwise.
- An empty Kinetic graph.
- One canvas Output node at a default position, unless you turn off Add an Output node to new Kinetic graphs in Settings.
- One Stage device at the canvas origin, named with the first LP instance name, enabled and set as primary.
- Kinetic transport defaults from Settings: 120 BPM, 96 ticks per beat and a 768 tick duration unless you changed them.

Switching pages never discards unsaved work by itself. If you try to open, create or quit with unsaved changes, Aerolux asks whether to save first.

## Saving

Use File, Save (`Cmd` or `Ctrl`+`S`) to save to the current .alx path, and File, Save As (`Cmd` or `Ctrl`+`Shift`+`S`) to choose a new path. The file dialog filters for .alx project files and suggests the last project folder you used, if one is remembered in Settings.

Before overwriting an existing file, Aerolux copies the old file to a sibling file with .bak appended. Project files are plain JSON text with an aerolux flag at the top level. See [Project files](../reference/project-files.md).

## Settings worth a first look

Open Settings before you build anything large and check:

- Theme mode, accent colour and transparency.
- Motion tier, if animation in the interface bothers you. The options are full motion, reduced motion and no motion.
- Language, which defaults to following your system language.
- Sound toggles and volume sliders for interface sounds, the original soundtrack player and sound effects.
- Activity, which controls Discord Rich Presence.
- Default editor, Velocity defaults and Kinetic transport defaults described above.

Everything in Settings is stored in the application settings file and survives restarts. Reset all settings in Settings restores the defaults listed in [Settings reference](../reference/settings.md).
