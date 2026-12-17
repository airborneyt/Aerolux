# Multi-device canvas

The Stage turns a Kinetic field into device images. Understanding the sampling geometry explains most multi-device surprises.

## One field, many devices

A project has one shared canvas. Devices are placed on it. The compiled canvas field is sampled once per enabled device, at the canvas positions corresponding to that device's pads.

Local device space runs x from 0 to 9 left to right and y from 0 to 9 top to bottom for pad centres in the Launchpad layout. Conversion to canvas rotates clockwise by the device rotation, then translates by the device position. The device centre in local terms is 4.5, 4.5, which is why so many generator defaults use 4.5, 4.5 as an origin: it is the centre of a single unrotated device at the canvas origin.

If two devices overlap, they sample overlapping canvas regions independently. Nothing blends between devices on the canvas target. Overlap looks wrong only because you are probably seeing the same effect twice.

## Preview tiles

The Kinetic preview tiles enabled devices according to their rotated footprints. It fits the whole arrangement into the preview area, clamped between reasonable tile sizes, labels each tile with the instance name, adds a rotation indicator when a device is rotated, and marks the primary device. Tiles are not interactive. To change a device, open the Stage.

Disabled devices do not appear in the multi-device preview. Disabled also means not sampled for live output or export.

## Effects that span devices

Author spanning effects in canvas coordinates, not device coordinates.

- A Sweep travelling along positive x crosses devices placed left to right in x if its band pattern extends over their combined width.
- A Ripple centred at 14.5, 4.5 sits at the centre of the second device in a row of three placed at x offsets 0, 10 and 20 with no gap.
- A Circle at 9.5, 4.5 straddles the boundary between the first and second device in that row.

## Device-specific Output targets

By default every device samples the canvas field. An Output node can instead target one Stage device by name. That device then samples the dedicated field for its target, bypassing shared canvas sampling for that branch. Other devices continue with the canvas field if a canvas Output exists.

Use device targets when one Launchpad must show something different, for example a drum pattern on a side device while the main pair shows the synths.

Inside composites, device-targeted Outputs are collected separately and merged over the top-level field for that device, with nested fields sampled first in the merged result.

## Particle seeding across devices

Particle modifiers seed from a 0 to resolution grid in local terms, then stamp those particles into canvas space through the first enabled device's placement. On a single device this is transparent. On a multi-device Stage, understand that particle seeding is anchored to that first enabled device's transform, while sampling afterwards still happens per device. Effects that look correct on one device can therefore appear offset or stretched when the stage grows, particularly with rotated or widely separated devices.

If particle effects misbehave after adding devices, check which device is first and enabled, and consider whether the effect should be authored for one device region rather than assumed to scale automatically.

## Baking and multi-device limits

Baking a composite samples the canvas bounds covered by the enabled Stage devices, including rotation. Baking with no devices in context falls back to the single square grid. Very large or widely scattered stages coarsen the bake sample step automatically to cap work per frame, so check fine detail after baking a large stage.

MIDI export is per device. Each enabled device samples the same canvas field through its own placement, unless it has a dedicated Output target, and writes its own file. Exporting a three device stage therefore produces three files, one per Launchpad, ready to be loaded into three devices or one device at a time in an external player.

## Ambience spatial difference

Ambience has its own multi-device Stage arrangement inside the Ambience Stage pane, off by default via the spatial strip toggle. When spatial is on and more than one device is claimed, devices can be placed, rotated, layered and given model/firmware/port I/O overrides using the same placement and rotation conventions as Kinetic Stage. Without placements, devices default to the historical horizontal strip in lease order. See [Ambience](../ambience/index.md).
