# Multi-device canvas

Kinetic evaluates a single shared canvas field and samples it through each enabled **Stage** device. Rather than duplicating effects per controller, you build an effect once in canvas space while each device's placement determines which portion of the canvas appears on its pads.

## How a device samples the canvas

Every device occupies a **10 × 10** footprint. Before sampling the field, Aerolux rotates and translates each device's local pad coordinates into global canvas coordinates. Because generator origins use absolute canvas positions, moving a device shifts what it sees without moving the effect itself — for instance, a default origin of `(4.5, 4.5)` sits dead centre on a device placed at the canvas origin `(0, 0)`.

Overlapping devices sample the underlying field independently rather than blending their outputs together. The Kinetic preview displays all enabled devices in their exact positions and rotations, while disabled devices are omitted from the preview, live hardware output, and MIDI export.

## Making an effect span multiple devices

To run a continuous pattern across several Launchpads, place them side by side in **Stage** and align your generator coordinates to the combined layout:

* **Example layout:** With three adjacent devices placed at X positions `0`, `10`, and `20`, a single **Sweep** travels cleanly across all three grids, while a **Ripple** placed at `(14.5, 4.5)` centres directly on the middle device.
* **Updating layouts:** Whenever you rearrange devices on the Stage, remember to update generator origins to match the new layout.

## Targeting a single device

By default, an **Output** node targets **Canvas**, meaning every enabled device samples that shared field. To send a dedicated pattern to one specific controller instead, set that Output node's target to the named device — that branch routes exclusively to the chosen device while all other enabled devices continue reading from any **Canvas** output.

## Particle modifiers

Particle modifiers seed particles onto a local grid anchored to the **first enabled device** on the Stage. When you add or rearrange devices, existing particle positions stay locked to that first enabled device even though the resulting visual field is still sampled across the whole Stage. If particles appear shifted after reorganising your layout, check the placement of your first enabled device.

## Baking and export

* **Baking:** Samples the total canvas area spanned by all enabled devices. On very large Stage layouts, Aerolux may widen the sample spacing to cap processing load, which can soften fine visual detail.
* **MIDI export:** Generates one Standard MIDI File per enabled device, with each file sampling the shared field from its own placement (unless overridden by a device-specific **Output** node). See [Execution](../kinetic/execution.md) for details.

> **Ambience note:** Ambience maintains its own separate Stage arrangement and spatial strip settings, independent of Kinetic's Stage. See [Ambience](../ambience/interface-and-layers.md).