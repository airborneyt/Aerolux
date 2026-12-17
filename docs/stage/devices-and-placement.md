# Devices and placement

Open the Stage from the Kinetic header. The modal shows a placement board on the left and the device list with controls on the right. The board uses 16 pixels per canvas unit, so one device footprint of 10 by 10 units is drawn 160 by 160 pixels.

## Adding devices

Use Add device in the Stage. The new device is auto-placed to the right of existing devices when it fits within a maximum row width of 44 canvas units, otherwise it wraps to a new row below. Automatic placement accounts for the rotated footprint of existing devices, so rotated devices do not leave obvious holes in a row.

New devices have rotation 0. If you add a device already rotated in your intended rig, rotate it after placement.

You cannot remove the last device. Remove is disabled when only one device remains.

## Moving devices

Drag a device on the placement board. Movement snaps to whole canvas units. Hold Shift to move freely without snapping. Note that devices can be placed at negative coordinates or far from the origin, and effects only appear where a device footprint actually covers the canvas, so stay near the action unless you mean to park a device off-canvas. Devices that are placed off-canvas are considered out-of-bounds and will not display anything.

The board itself does not pan or zoom, but scrolls if the arrangement outgrows the modal. Keep arrangements reasonably compact, both for preview readability and for your own orientation in Kinetic, where generator origins are absolute canvas coordinates.

## Rotation

Each device has a rotation control, a number field and a slider from 0 to 359 degrees in steps of 1. Rotation is clockwise when viewed from above, in canvas terms where x increases to the right and y increases downwards.

Rotation affects:

- How local pad positions map into canvas coordinates during sampling.
- The rotated footprint used for automatic placement and preview bounds.
- The orientation of the device tile in the Kinetic preview.

Generator origins such as the default 4.5, 4.5 are canvas coordinates. They do not follow a device when the device moves or rotates. After rearranging devices in the Stage, check effects that rely on centred origins.

## Layers

Layer is a z-order for overlapping placements. Devices added later start on a higher layer. In the device list you can bring a device forward, send it backward, or move it to the front or back outright. Layer order also determines tiling order in the preview when footprints overlap.

Layer does not change sampling maths. Two devices over the same canvas region both sample the same field. Layer only changes which tile is drawn on top in previews and placement.

## Device settings

For each device you can set:

- Instance name, up to 32 characters. This name is used in the preview, Output target selector, export file name suggestions, and disconnect notifications.
- Enabled. Disabled devices are not sampled in preview, live output or MIDI export.
- Primary. One device is primary. The primary is marked with a star in the preview and used as a reference where a fallback device is needed, notably particle seeding stamps.
- Logo or Mode preference. The physical Launchpad Pro has a combined Logo and Mode light area. In Aerolux preview, Logo and Mode can be shown as separate lights, but real SysEx output and MIDI export use one shared address and note. This setting chooses which preview light is the real one. See [MIDI output](../midi/output.md).
- Display mode, Palette or SysEx. Palette, the default, snaps colours to the nearest usable Launchpad palette entry before sending. SysEx sends the full 6-bit RGB values unquantised. See [MIDI output](../midi/output.md).

## Ports

Each device row has a MIDI port selector populated from operating system MIDI outputs. Aerolux refreshes the port list when Stage opens.

Choosing a port connects it as the device's live output, with an input connection attempted for pad events. Choosing no port disconnects live output. Connection failures show the underlying backend error, prefixed by Could not connect. Common backend errors are Device not connected, Output port not found and Input port not found, plus raw operating system MIDI errors from the MIDI library. If you encounter a unique error that you suspect might be a fault of Aerolux, report it to Airborne.

If the operating system reports a port disconnected while Stage is closed, live output for that device stops and a notification names the device. Reopen Stage and reconnect the port.

## Removing devices

Removing a device deletes it from the project device list. Its placements, port connection and live output index are gone with it. Output nodes that targeted the removed device by ID fall back to canvas target on next compile, rather than failing. Export skips disabled devices and does not export removed ones.

There is no undo specifically for Stage device removal beyond Kinetic's general undo behaviour for graph edits. Save before a large Stage rearrangement if the arrangement matters.
