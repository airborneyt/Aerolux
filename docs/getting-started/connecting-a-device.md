# Connecting a device

Aerolux talks to a Launchpad over USB MIDI. Kinetic and Velocity connect to hardware separately, and each can be used without the other.

## Before you connect

Connect the Launchpad Pro by USB and make sure your operating system can see it as a MIDI device. Aerolux does not install drivers. If the device does not appear in Aerolux port lists, check the cable, the USB port, and whether another application is holding the device exclusively.

Aerolux sends Launchpad Pro programming SysEx messages. The device should be ready to receive SysEx on its MIDI port. Aerolux does not currently filter the port list to Launchpads only: any MIDI output port offered by the operating system can be selected in either editor. Selecting a non-Launchpad port will usually do nothing visible.

## Connecting in Kinetic

Open the Stage from the Kinetic header. The Stage lists the devices that belong to the project. A project always has at least one Stage device, and a new project starts with one enabled primary device at the canvas origin.

For each Stage device, choose a MIDI output port from the device selector. Aerolux connects that port as both the input and output side of the Stage device record. Choosing no port disconnects live output for that device. The preview on the Kinetic page keeps working whether or not a port is connected.

Each Stage device also has its own rotation, layer, enabled state and a Logo or Mode light preference. See [Stage](../stage/index.md) for placement details.

### Live output rate

The Stage includes a live output refresh rate selector. The available rates are 24, 30, 60, 120 and 240 frames per second, plus an unlimited option, and 60 is the default when Aerolux starts. The unlimited option uses a 1 millisecond driver interval, which is wasteful on most machines, and might bring about performance losses; only choose unlimited when you have performance to spare.

Live output only drives enabled Stage devices that have a port connected. If a device is disconnected by the operating system while Aerolux is running, Aerolux notices through periodic port checks and send failures, marks the device disconnected, and shows a notification. Reconnecting the port in the Stage restores output.

## Connecting in Velocity

Velocity has a Launchpad Preview panel. Use Refresh to list MIDI devices, choose one, and press Connect. A successful connection sends the current gradient to the device immediately, and later gradient changes are sent automatically while connected. Send re-sends the current gradient on demand, and Clear turns the preview pads off.

Velocity maps up to 32 gradient steps to hardware pads, eight steps per row across four rows. The Play animation mode cycles the full gradient across an 8 by 8 pad frame. See [Velocity MIDI preview](../velocity/midi-preview.md).

## MIDI input

Kinetic connects a MIDI input alongside output when you choose a port for a Stage device. Pad presses are used in one place: the Note node editor. Open a Note node's editor, connect the Launchpad port for its device in Stage, then press pads on the hardware. While paused, held pads write a chord whose notes toggle at the snapped playhead when you release them. While playing with Rec armed, held pads record notes at the playhead for as long as they are held. This is the same behaviour as pressing the on-screen pads in the editor, including device placement, rotation and device filtering.

Hardware input does not drive the rest of the graph outside the Note editor. Pressing pads with no Note editor open, or while playing without Rec armed, does not insert notes. Input ports are listed when the Stage opens, but the Stage device selector is populated from output ports and a chosen port is connected as both input and output, so a bidirectional Launchpad connection is the expected setup. You cannot choose one device for input and another for output.

## If a device does not light up

Check, in order:

1. The correct output port is selected in the Stage for Kinetic, or connected in the Velocity Launchpad Preview panel for Velocity. (These two connections are not interlinked!)
2. The Stage device is enabled.
3. The graph has an enabled Output node, and that Output targets the canvas or the device you are testing.
4. The transport is playing, or the playhead is at a tick where your pattern is lit. Kinetic previews the playhead position even while paused.
5. Another application is not already using the Launchpad in a mode that blocks programming SysEx.

See [Troubleshooting](../troubleshooting/index.md) for more specific failures.
