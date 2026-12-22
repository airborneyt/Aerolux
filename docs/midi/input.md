# MIDI input

Whenever you assign a port to a Stage device, Kinetic opens a matching **MIDI input** alongside its output. Aerolux listens for incoming MIDI Note On and Note Off messages and translates them into pad press and release events tagged with the specific Stage device that triggered them.

## Using pad input in the Note editor

Hardware pads route into the **Note** node editor through the exact same handlers as the on-screen virtual grid. To play or record from your Launchpad, open a **Note** node's editor and verify that the controller's port is connected in **Stage**.

Each incoming press goes through a multi-step coordinate translation:

1. Aerolux reads the MIDI note number using the **Launchpad Pro Drum Rack** layout and resolves it to a local grid cell using that device's **Logo or Mode** preference.
2. The cell is transformed through the device's **Stage placement and rotation** into global canvas coordinates.
3. The editor registers the hit as a pad press from that specific device — meaning two Launchpads positioned separately on the Stage write notes into their respective canvas regions even when you press the same physical pads.

Input behaviour mirrors the on-screen virtual pads and adapts to your transport state:

* **Paused (step entry):** Pressing and holding pads accumulates a chord anchored at the snapped playhead tick. Releasing all held pads toggles that chord step — adding notes where none start at that tick and removing existing ones. When the **Advance step** workflow is active, the playhead automatically steps forward by one grid interval.
* **Playing with Rec armed (live recording):** Pressing a pad starts a note at the snapped pattern time, grouping presses arriving within **80 ms** into a chord. Releasing a pad closes the note at the snapped release time, enforcing a minimum length of one grid interval while clamping to the pattern boundary and any following note in the same lane. Once all pads are released, Aerolux writes and selects the recorded notes and reports any notes that had to be skipped.

### Filtering, velocity, and disconnect safety

* **Device filtering:** If you filter the Note editor to a single Stage device, pads from other controllers are ignored; otherwise, Aerolux tracks and attributes presses independently per connected device.
* **Velocity and colour:** Live-recorded notes scale MIDI input velocity into a `0` to `1` intensity range so harder hits play back brighter, whereas paused step-entry chords (like mouse-drawn notes) are written at full velocity (`1`). Note colour always follows the lane's row default or the Note node's **Default colour** rather than being captured from the pad.
* **Disconnect protection:** If you unplug a Launchpad while holding pads, pause playback, or close the editor, Aerolux automatically releases any open held or recording notes for that device so notes never stick.

## Where input does not apply

* **Outside the Note editor:** Pad presses have no effect on the main canvas view — they do not trigger nodes, adjust parameters, or write notes into closed Note nodes. To record a live performance, open the Note editor, arm **Rec**, press `Space` to start playback, and play your pads.
* **Port selection:** Because Stage populates its device list from MIDI output ports and opens the paired input automatically, standard bidirectional USB Launchpads work out of the box, whereas input-only MIDI devices may not appear in Stage.
* **Other workspaces:** Velocity's Launchpad Preview panel and Ambience are output-only for MIDI and ignore pad presses (Ambience's audio input analyses sound signals rather than MIDI pads — see [Audio and mapping](../ambience/audio-and-mapping.md)).