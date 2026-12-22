# Devices and placement

Open **Stage** from the Kinetic header to arrange your Launchpads on the shared canvas and configure their output settings. The placement board represents canvas coordinates, with each device spanning a **10 × 10** footprint.

## Adding and moving devices

Select **Add device** to place another Launchpad on the board — Aerolux automatically positions new devices beside existing ones, wrapping onto a new row when needed.

* **Repositioning:** Drag any device across the board to move it. Movement snaps to whole canvas units by default; hold `Shift` while dragging to move freely.
* **Coordinates:** Devices can sit at negative canvas coordinates, though a device only displays effects that overlap its own **10 × 10** footprint.
* **Minimum count:** At least one device must remain on the Stage, so Aerolux prevents deleting the final device. Keep devices positioned near your active effects unless you intentionally want a device offset from the main canvas area.

## Rotation and layer order

* **Rotation (`0°` to `359°`):** Rotates how the device's pad grid maps onto the canvas and how its tile renders in the Kinetic preview. Rotation affects only the device's sampling grid — generator origins stay fixed in canvas coordinates.
* **Layer order:** Controls which overlapping device draws on top in the Stage placement board and Kinetic preview. Layer order is visual only; overlapping devices still sample the exact same underlying canvas field.

## Device settings

Select a device in Stage to configure its individual properties:

* **Name:** Identifies the device in the Kinetic preview and inside **Output** node target menus.
* **Enabled:** Includes or excludes the device from the on-screen preview, live hardware output, and MIDI export.
* **Primary:** Marks one device as the reference placement used by features that require a single target device (indicated by a badge in the preview).
* **Logo or Mode light:** Because the physical Launchpad Pro combines its Logo and Mode lights into a single LED, this setting chooses which of the two preview cells Aerolux transmits to that LED. Reconnect the device's MIDI port after changing this setting so its hardware address mapping refreshes.
* **Display mode:** **Palette** mode (the default) snaps colours to the nearest Launchpad palette index, whereas **SysEx** mode sends unsnapped 6-bit RGB values directly to hardware. Exported MIDI files always encode palette indices — see [MIDI output](../midi/output.md).

## Connecting a MIDI port

Use the **MIDI port** dropdown to select an operating-system MIDI output port for the device. Choosing a port enables live hardware lighting and automatically attempts to open the matching input port for pad recording; choosing no port disconnects the device.

MIDI port assignments belong to your active session and are not stored inside `.alx` project files. If a cable disconnects during a session, live output stops and Aerolux notifies you — reopen **Stage** and re-select the port to restore the connection. See [Connecting a device](../getting-started/connecting-a-device.md) for initial setup.

## Removing a device

Deleting a device removes its Stage placement and closes its active MIDI connection. Any **Output** node that specifically targeted the deleted device falls back to **Canvas** on the next graph compile. Because Stage does not maintain a separate removal undo stack, save your `.alx` project before making major layout changes you might want to revert.