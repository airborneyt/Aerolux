# Solar Sky and location

**Solar Sky** colours the Ambience canvas based on the sun's real-time elevation at a chosen geographic latitude and longitude. A sky palette maps the sun's angle to paired **zenith** (top) and **horizon** (bottom) colours, blending smoothly down the height of the grid.

## Setting a location

Solar Sky defaults to **Tokyo** (`35.6762° N, 139.6503° E`). To set a different location:

1. Type a latitude (`-90` to `90`) and longitude (`-180` to `180`) as decimal numbers — optionally followed by `N`, `S`, `E`, or `W` — or paste a combined coordinate pair directly into the field.
2. Press `Enter` or click outside the field to apply valid coordinates, or press `Esc` to restore the previous value.

* **UTC calculation:** Solar elevation is computed locally in **UTC** with no time-zone or daylight-saving settings.
* **Offset hours:** Applies a small presentation shift.
* **Compressed minutes:** Accelerates the simulated clock for quick previews or demonstrations; set to `0` to follow real time.

## Night and seasonal settings

* **Night threshold:** Defines when night begins using **sunset**, **civil**, **nautical**, or **astronomical** twilight angles.
* **Night mode:** Chooses how the layer behaves after dark — switching off completely, dimming, or rendering custom night colours.
* **Seasonal and brightness controls:** **Seasonal strength**, **warmth**, **saturation**, and **brightness** adjust how the sky palette shifts across the year, while the layer's master **Brightness** slider scales final output intensity.

## Editing the sky palette

The default sky palette defines keyframes across several sun elevation angles, with each keyframe specifying both a zenith colour and a horizon colour. During playback, Solar Sky interpolates between elevation keyframes first and then blends vertically between horizon and zenith.

Open the **palette editor** inside the Solar Sky inspector to customise the sky:

* **Editing keyframes:** Add, drag, or delete elevation keyframes and adjust their zenith and horizon swatches (at least **two** keyframes must remain).
* **Committing edits:** Select **Apply** to save your changes to the layer, or **Revert** to discard them.
* **Sharing palettes:** Import and export custom sky palettes as versioned `.json` files — Aerolux validates files before loading and rejects invalid palettes outright rather than applying partial data.

## Day strip

The **day strip** previews how sky colours transition across the full 24-hour UTC day using your current coordinates, hour offset, and time-compression settings. Because the strip is strictly an on-screen preview, it never connects to or claims a Launchpad device.