# Connecting a device

Kinetic and Velocity manage their MIDI hardware connections independently. While you can preview any project on screen without connected hardware, sending live lighting or recording pad presses requires selecting a MIDI port. Aerolux communicates using Novation Launchpad protocols; check [Compatibility](../compatibility/index.md) before connecting a different MIDI controller.

## Before you begin

Plug your Launchpad into your computer and confirm that your operating system recognises it as a MIDI device. Aerolux relies on your system's native MIDI drivers and does not install drivers of its own. Because Aerolux lists every MIDI port detected by your system, selecting a non-Launchpad port may produce no visible lighting.

## Connecting in Kinetic

1. Open **Stage** from the Kinetic header.
2. Select your device's **MIDI output port** from the dropdown menu. This single connection handles both outgoing pad lighting and incoming pad presses, and the device must be enabled in Stage to receive live output.

In Stage, you can also adjust each device's canvas position, rotation, overall brightness, and Logo/Mode LED behaviour.

* **Live output rate:** Choose between **24**, **30**, **60**, **120**, **240** frames per second, or **Unlimited** (60 fps by default). Selecting **Unlimited** polls the driver at a 1-millisecond interval, which increases CPU usage and MIDI bandwidth.
* **Reconnecting:** If your Launchpad disconnects or stops responding, re-select its MIDI port in Stage. (The on-screen Kinetic preview continues running regardless of whether a port is connected.)

## Connecting in Velocity

1. Open the **Launchpad Preview** panel in Velocity.
2. Click **Refresh** to scan for available MIDI ports, choose your device from the list, and click **Connect**.

Once connected, Velocity immediately pushes your active gradient to the Launchpad and updates the hardware in real time as you edit:

* **Send:** Re-transmits the current gradient to the Launchpad.
* **Clear:** Turns off all preview LEDs on the hardware.
* **Display modes:** Static preview displays up to **32 gradient steps** across four rows of pads, while animated playback cycles the gradient across the pad grid. See [Velocity MIDI preview](../velocity/midi-preview.md).

> **Separate connections:** Velocity's hardware connection is independent of Kinetic's Stage connection. Connecting a device in one editor does not connect it in the other.

## Recording pad input in the Note editor

Hardware pad presses only register inside the **Note** node editor—pressing pads while viewing the main Kinetic canvas will not trigger or control your graph.

1. Open the editor for a **Note** node and ensure the matching Stage device is connected.
2. Set the **device filter** to choose which connected Stage devices can send input to that node.
3. Enter notes using either input mode:
   * **Step entry (transport paused):** Pressing pads adds or removes a chord at the snapped playhead position using full note velocity.
   * **Live recording (during playback):** Arm **Rec** to capture held notes in real time, preserving your hardware strike velocity.

Incoming notes take their colour from the row default or the Note node's **Default colour** setting. See [MIDI input](../midi/input.md) for full recording rules.

## Troubleshooting connection issues

If your Launchpad does not light up or respond:

1. **Verify port visibility:** Check that the Launchpad appears in Aerolux's MIDI port dropdown. If it is missing, inspect your USB cable and close any DAW or MIDI utility that might be holding exclusive access to the port.
2. **Confirm editor state:** In Kinetic, verify that the Stage device is enabled and assigned to the right port. In Velocity, click **Refresh** in the Launchpad Preview panel and reconnect.
3. **Test with a lit pattern:** If the on-screen Kinetic preview is also dark, the issue is in your graph rather than your hardware—check for an unwired **Output** node, an inactive node range, or an effect sitting outside your Stage device's footprint. See [Preview is dark](../troubleshooting/preview-is-dark.md).
4. **Reconnect after dropouts:** If a cable comes loose mid-session, re-select the port in whichever editor you are using.