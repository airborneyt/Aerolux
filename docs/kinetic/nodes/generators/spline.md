# Spline node

`spline` is a stateless generator node that renders a curve through editable control points on the canvas. It serves as Kinetic's primary freehand tool for strokes, sweeps, outlines, and paths that primitive shapes cannot represent.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Curve** (`spline`) | Spline curve | Linear curve through two points | Any valid spline payload | Edited in the spline editor. |
| **Colour** (`colour`) | Colour or gradient | Palette colour `1` | Any value in control range | Applied along the stroke. |
| **Colour mode** (`colourMode`) | Choice | Flat / per-point | Flat / per-point, Gradient along path | Controls colour distribution along the curve. |
| **Width ×** (`widthMultiplier`) | Number | `1` | `0.05` to `8` | Animatable via automation lane. |
| **Dash length** (`dashLength`) | Number | `0` | `0` to `20` | `0` draws a solid stroke. |
| **Gap length** (`gapLength`) | Number | `0` | `0` to `20` | Spacing between dashes. |
| **Dash phase** (`dashPhase`) | Number | `0` | `-100` to `100` | Animatable via automation lane. |
| **Direction** (`direction`) | Choice | Start → End | Start → End, End → Start | Sets traversal order. |
| **Reveal mode** (`progressMode`) | Choice | Manual progress | Manual progress, Auto-reveal at speed, Sequential (points spawn, gradient plays per-point) | Controls progressive stroke illumination. |
| **Spawn interval** (`spawnInterval`) | Number | `24` | `1` to `480` ticks | **Sequential** only; ticks between point spawns. |
| **Button turns off** (`turnOffMode`) | Choice | When gradient finishes | After an interval, When gradient finishes, Remain on | **Sequential** only; controls point extinguishing. |
| **On duration** (`turnOffTicks`) | Number | `24` | `1` to `480` ticks | **Sequential** + **After an interval** only. |
| **Progress** (`progress`) | Number | `1` | `0` to `1` | **Manual progress** only; animatable. |
| **Reveal speed** (`revealSpeed`) | Number | `1` | `0.01` to `20` units/tick | **Auto-reveal at speed** only; animatable. |
| **Clumping** (`clumpSize`) | Integer | `1` | `1` to `32` | **Sequential** only; points spawned per step (`1` = one at a time). |
| **Tension** (`tension`) | Number | `0` | `-1` to `1` | Cardinal curves only; animatable. |

## Behaviour

The spline editor defines the underlying geometry: curve type, open or closed topology, per-point width and colour, handles, resolution, and feathering. Node parameters govern presentation and animation:

* **Stroke styling:** **Width ×** scales stroke thickness; **Dash length**, **Gap length**, and **Dash phase** segment and offset the pattern; **Direction** flips forward traversal between `Start → End` and `End → Start`.
* **Reveal modes:** **Manual progress** samples the fraction set by **Progress**; **Auto-reveal at speed** advances along arc length at **Reveal speed** units per tick; **Sequential** spawns control points every **Spawn interval** ticks (grouped by **Clumping**) and triggers each point's colour gradient on spawn.
* **Sequential release:** **Button turns off** decides whether spawned points remain lit, extinguish after **On duration** ticks, or stay active until their gradient completes.
* **Automation:** **Width ×**, **Dash phase**, **Progress**, **Reveal speed**, and **Tension** (Cardinal curves only) support automation lanes.

## Example

Author a closed spline loop, set **Dash length** and **Gap length** to break it up, and automate **Dash phase** so dashes march around the contour. For a travelling chase along a path, switch **Reveal mode** to **Sequential** with a gradient and **Clumping** set to `1`.

## Notes

* **Minimum geometry:** Requires at least two valid control points; invalid points drop on load, and fewer than two usable points produce no output.
* **Arc-length sampling:** **Progress** and reveal positions track arc length rather than control-point index.
* **Transport timing:** **Sequential** spawning runs in ticks, so changing tempo or time division shifts spawn cadence.

Return to [Generators](index.md).