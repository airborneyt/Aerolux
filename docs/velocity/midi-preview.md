# Launchpad preview and MIDI

The **Launchpad Preview** panel sends your active Velocity gradient to a connected MIDI device. Beyond static hardware previews, it can animate the gradient across the main pad grid or rewrite note velocities inside an existing MIDI file.

This panel manages its MIDI connection independently of Kinetic Stage — connecting a device here does not connect it elsewhere in Aerolux. See the [MIDI guide](../midi/index.md) for general port and file behaviour.

## Connecting and sending

1. Select **Refresh** to scan for available MIDI output ports.
2. Choose your device from the dropdown and select **Connect**.

Once connected, Aerolux immediately pushes the active gradient to your hardware and updates the pads automatically as you edit. Use **Send** to re-transmit the gradient manually, or **Clear** to turn off all preview pads.

In static preview mode, Velocity displays up to **32 steps** laid out across four rows of eight pads. Because this panel communicates using the Launchpad Pro lighting protocol, non-Launchpad hardware may not respond properly — see [Launchpad hardware support](../midi/launchpad-hardware.md).

## Animating the gradient

Select **Play on Launchpad** to tile your gradient across the 8 × 8 main pad grid and shift its starting step forward on every frame. Select **Stop** to halt playback and return to the four-row static layout.

You can control animation speed in two ways (adjusting the rate mid-playback restarts the animation at the new speed):

* **Manual mode:** Sets a fixed frame interval between **50 and 800 milliseconds**.
* **BPM mode:** Locks frame timing to a tempo between **20 and 300 BPM** using a **bar**, **half-note**, **quarter-note**, or **eighth-note** subdivision. Select **Tap** repeatedly to calculate a tempo from your last four taps.

## Replacing velocities in a MIDI file

The **Ableton lightshow injection** section lets you recolour an existing `.mid` or `.midi` file using your current Velocity gradient:

1. Load a `.mid` or `.midi` file. Aerolux scans the file for distinct `note-on` velocities in the order they first appear and displays them as a preview bar using your active palette. (If the file was created with a different palette, the preview colours may differ from the original lightshow.)
2. Select **Inject gradient** to replace those detected velocities with your current Velocity steps. The first detected velocity maps to step `1`, the second to step `2`, and so on. If the file contains more unique velocities than your gradient has steps, the mapping wraps back to step `1`; if it contains fewer, the remaining gradient steps are unused.
3. Select **Export .mid** to save the updated MIDI file, or **Clear** to unload the file and reset the previews.

Velocity injection rewrites velocity bytes only — note numbers, timing, track structure, and total file length stay untouched, and every matching `note-on` event is updated regardless of MIDI channel or note number. Loading a MIDI file does not alter or merge into your editor palette, so any external software playing the exported file must use the same palette mapping to display the intended colours. See [MIDI basics](../midi/midi-basics.md) for how palette indices work inside MIDI files.