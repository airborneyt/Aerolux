# Stage

**Stage** manages your Launchpad hardware layout within Kinetic. It arranges one or more devices across Kinetic's shared canvas, controlling each device's position, rotation, layer order, brightness, enabled state, and MIDI output connection. Every device reads the visual field directly beneath its canvas footprint.

>> **Note:** This section talks about Stage within Kinetic, not Stage within Ambience. See [Ambience](../ambience/interface-and-layers.md).

## Pages in this section

* [Devices and placement](devices-and-placement.md): Add devices, set their canvas coordinates, and configure hardware output.
* [Multi-device canvas](multi-device-canvas.md): See how multiple devices sample a shared field and how the preview handles overlapping grids.

## Canvas placement

Each placed device spans a **10 × 10** footprint in canvas coordinates, with its position and rotation determining which field samples map onto its pads. Because generator origins sit in fixed canvas coordinates, moving a device across the Stage shifts which part of an effect it captures without moving the generator itself.

Every new project begins with one enabled device placed at the canvas origin (`0, 0`) and marked as **primary**. Aerolux uses this primary device whenever a feature needs a single reference placement — see [Devices and placement](devices-and-placement.md).