# Launchpad preview and MIDI

The Launchpad Preview panel is in the bottom row of the Velocity screen. It sends the gradient to a connected MIDI device, animates the gradient on the device, and can inject the current gradient into a loaded `.mid` file.

General MIDI documentation for Aerolux is at [MIDI](../midi/index.md).

## Connecting a device

Refresh asks the app for the available MIDI output devices and selects the first device when the list is not empty. The device select shows No MIDI devices found and is disabled when the list is empty.

Connect starts a connection to the selected device. The button label changes to Reconnect after a successful connection. Send and Clear are disabled until a connection exists. The status pill reports connecting, the connected device name, or the connection error.

Connecting sends the current gradient immediately after the connection succeeds. After that, editing the gradient in Velocity resends the static preview automatically while the device remains connected.

## Sending the gradient

Send writes the current gradient colours to the device pads. Clear asks the device layer to clear the pads and reports success or failure with a message.

Static sending covers up to 32 steps in four rows of eight pads. Steps 1 to 8 occupy the first row used by this panel, steps 9 to 16 the second, steps 17 to 24 the third, and steps 25 to 32 the fourth.

## Play animation

Play on Launchpad starts an animated preview on the connected device. The animation builds an eight by eight frame for each tick by taking the gradient in order and advancing the starting step by one each frame, wrapping back to the first step after the last step. The animation frame builder uses the full gradient length, tiles it across all 64 main pads, and wraps after the final step.

Stop ends the animation and resends the static gradient preview.

The speed control has two modes. Manual mode sets the frame interval directly with a slider from 50 ms to 800 ms in steps of 50 ms. The default interval is 200 ms.

BPM mode sets a tempo from 20 to 300 beats per minute and a subdivision. The subdivisions are 1 bar, half note, quarter note and eighth note. The frame interval in milliseconds is calculated from the tempo and the selected subdivision, with 1 bar treated as four quarter notes. Tap records tap times and sets the tempo from the average interval between taps. Only the most recent four taps are kept, covering up to three intervals. A tap that arrives more than 3 seconds after the previous tap restarts the tap list. Changing the mode, slider, tempo or subdivision while the animation is playing restarts the animation at the new speed.

## Ableton lightshow injection

The lower part of the panel is labelled Ableton lightshow injection. Load .mid opens a file picker for mid and midi files and reads the selected file. Export .mid is disabled until a gradient has been injected into the loaded bytes. Inject gradient is disabled until a file has been loaded and parsed.

Loading a file parses the standard MIDI header and track colour events. The panel then detects a gradient from the note on velocities in time order. Detection keeps each distinct velocity value once, in the order in which it first appears. The panel reports how many distinct gradient steps were detected and shows the detected gradient as a colour bar using the current palette. If the MIDI effect was created using a different palette, it will be displayed incorrectly in colours that may differ from what is intended.

Inject gradient replaces the detected velocity values with velocities from the current editor gradient. The first distinct detected velocity maps to the first current step, the second distinct detected velocity maps to the second current step, and so on. When there are more distinct detected velocities than current steps, the mapping wraps around and reuses the current gradient from its first step. When the current gradient has more steps than there are distinct detected velocities, the extra current steps are not used in the injection.

Injection patches velocity bytes in a copy of the file. Note numbers, timing, track layout and file length are unchanged. Every note on event whose velocity matches a detected value is patched, regardless of its note number or channel. Repeated occurrences of the same original velocity therefore all receive the same replacement velocity.

After injection, the panel sends the static gradient preview to the device if one is connected. Export .mid opens a save dialog with a default name built from Aerolux and the current velocity values, then writes the patched bytes. Clear in this section removes the loaded file data, the detected gradient preview and the injected bytes.
