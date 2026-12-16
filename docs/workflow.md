# Workflow

Aerolux projects hold two things at once: a Velocity gradient and a Kinetic graph. Most users move between them in a fairly consistent order, even though nothing forces that order. This page describes the common path from an empty project to a finished, playable lightshow.

## 1. Start a project

From Home, choose New Project and then either Velocity or Kinetic, or use File, New Project in the application menu. You can also open an existing .alx file from Home, from the recent projects list, or with `Cmd` or `Ctrl`+`O`.

A new project starts with a default two stop Velocity gradient and an empty Kinetic graph with one canvas Output node, unless you turn that default Output node off in Settings. Both editors always exist in a project file. Opening a project requires both the Velocity and Kinetic sections to be present and valid, so a .alx file made by another tool will be rejected.

Save early with `Cmd` or `Ctrl`+`S`. Aerolux writes a backup copy to the same path with .bak appended before overwriting an existing file. That backup is a safety copy on disk. There is no in-app restore button for it yet, so keep it in mind if a save goes wrong.

## 2. Build colours in Velocity

Open Velocity and build the gradient first if your show depends on a particular colour story. Place stops on the gradient track, pick colours from the 127 entry Launchpad palette, choose an algorithm and easing, and set the number of steps. The gradient you build is registered live as the current gradient, which Kinetic nodes can use in Gradient mode.

Save gradients you want to reuse as presets from the Output card. Presets are stored in the application preset store and can be used across projects on the same machine. Exporting presets to a JSON file is useful for moving them to another machine.

## 3. Build effects in Kinetic

Open Kinetic and add nodes from the node menu on the left panel, by dragging them onto the canvas, clicking on them, or by double-clicking an empty space on the graph to search for a node at that position. Connect nodes from left to right: generators and shapes on the left, processing nodes in the middle, Output on the right.

A minimal first graph is a generator, such as Sweep, wired into Output. From there, insert processing nodes between them. Transforms move or rotate the pattern. Colour nodes recolour it. Temporal nodes retime stateless patterns. Simulations and particle modifiers add state and motion. Utility nodes combine fields.

Use the transport bar to play, pause, scrub and loop. The transport works in ticks. At the defaults of 120 BPM and 96 ticks per beat, one beat is 96 ticks and a 768 tick project is eight beats long.

## 4. Place devices on Stage

If your show only uses one Launchpad, the Stage needs little attention: the default device sits at the canvas origin. If you use more than one device, open the Stage from the Kinetic header and position, rotate and name each device. The canvas is shared, so an effect authored across a wide area will be split across devices by their placements. More on exporting multi-device effects later.

Set one device as primary. The primary device is used as the reference in the Output target selector and in several fallbacks, including where particle modifiers stamp newly seeded particles.

## 5. Refine with automation and ranges

Once a graph works statically, add time variation. Parameters marked `Animatable` in the inspector can be keyframed at the playhead. Automation lanes interpolate with Hold, Linear, Ease In, Ease Out or Ease In/Out, and rate-like parameters such as sweep speed are integrated over time.

Individual nodes can also be gated to an Active range of ticks, bypassed without removing them, and grouped into composites when a section gets large. Grouping is worth doing before a section becomes hard to read: composites nest, and you can open them from the breadcrumb or by double-clicking the composite node.

## 6. Preview and connect hardware

The Kinetic preview shows exactly what the Output field produces on each Stage device, including devices with no hardware connected. Connect a Launchpad in the Stage by choosing its output port. Live output then follows the same sampling as the preview, at a refresh rate you choose in Stage from 24 to 240 frames per second, or unlimited.

Velocity has its own Launchpad Preview panel for checking a gradient on hardware. These two preview modes are not interlinked!

## 7. Export

Export from Kinetic produces one standard MIDI file per enabled Stage device. Each file contains note on and note off events on MIDI channel 0, where the velocity is a Launchpad palette index from 0 to 127 and 0 means off.

If you use Ableton Live with the Aerolux bridge, Send to Live creates or updates a clip per device instead of writing files. That path needs the bridge connected and at least one enabled device.

Imported MIDI fits the workflow in reverse. Clip Import plays an existing .mid file inside Kinetic, mapped through the Launchpad Pro grid. The Note node is the in-graph equivalent for patterns you draw yourself. You can also import MIDI files within the Note node, and open Clip Import nodes as a Note node.

## 8. Optional: Airbot

Airbot fits at the edges of this workflow rather than in the middle of it. Use Advise to understand a graph you inherited or no longer remember. Use Fix when a graph has validation problems and you want a proposed repair to inspect before loading it. In Velocity, Airbot generation is a starting point for a gradient, after which the normal Velocity tools take over. Airbot is built to run locally with external model support available. You are always in charge of your data while using the local model.

## 8. Ambience

Ambience is a separate idle-lighting page. It is merely meant to be used as idle lighting for your devices when they are not in use. You are not able to export any MIDI files from Ambience.