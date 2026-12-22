# FAQ

## Is Aerolux a Novation product?

No. Aerolux is developed independently by Airborne and is not affiliated with Novation.

## Which Launchpad models are supported?

Aerolux is built and tested for the **Launchpad Pro**. Other Launchpad models and MIDI grid controllers may appear in your port lists, but full compatibility is not confirmed, as Aerolux formats all outgoing messages around Launchpad protocols. See [Compatibility](compatibility/index.md) for details.

## Do I need a Launchpad to use Aerolux?

No. Kinetic includes a live on-screen preview, and Velocity calculates and displays gradients without connected hardware. You only need a physical device when recording pad input or viewing live hardware output.

## What is the difference between Velocity and Kinetic?

**Velocity** builds stepped sequences of Launchpad palette colours from gradient stops. **Kinetic** builds animated visual effects by wiring nodes together on a canvas. Any Kinetic node with a gradient colour mode can draw colours directly from your current Velocity gradient.

## What does Stage do?

**Stage** arranges one or more Launchpad devices on Kinetic's shared canvas. Each placed device samples the visual field directly beneath its own grid footprint. See [Stage](stage/index.md).

## Can I play Launchpad pads to control Kinetic?

Hardware pad input works inside the **Note** node editor, rather than triggering nodes from the main canvas:

* **While paused:** Pressing pads enters chord steps at the current playhead position.
* **During playback:** Arm **Rec** to record held notes in real time.

See [MIDI input](midi/input.md) for setup instructions.

## Why do on-screen preview colours differ from hardware colours?

In **Palette** display mode, Kinetic snaps 6-bit RGB values to the nearest usable Launchpad palette entry before sending them to hardware. **SysEx** display mode sends unsnapped 6-bit RGB values directly to supported devices. Regardless of your preview mode, exported MIDI files always encode palette indices. See [MIDI output](midi/output.md).

## Why did a wire disappear when I connected a new one?

Each input port on a node accepts only one wire at a time. Connecting a second source to an occupied input automatically replaces the existing wire. Output ports, however, can connect to multiple inputs simultaneously.

## Why is part of my graph dark?

If a section of your preview or hardware output stays unlit, check for the following:

* A loop (wire cycle) in your node connections.
* A bypassed generator node or an unconnected input port.
* A node whose **Active** range does not cover the current playhead position.
* An effect positioned outside the footprint of all enabled Stage devices.

See [Preview is dark](troubleshooting/preview-is-dark.md) for step-by-step checks.

## How do I save my work?

Select **File > Save** or press `Cmd+S` (macOS) or `Ctrl+S` (Windows/Linux). An `.alx` project file stores your Velocity, Kinetic, and Stage states together, while Velocity presets are saved separately. See [Project files](reference/project-files.md).

## Does a project remember its MIDI port connections?

No. MIDI port assignments are session-specific and clear whenever you save or load a project. Re-select your MIDI ports in **Stage** after opening an `.alx` file.

## Can Kinetic export MIDI?

Yes. Kinetic exports one Standard MIDI File per enabled Stage device, encoding Launchpad palette indices as note velocities. Any external software playing those files must map note velocities to Launchpad palette colours to display the lightshow accurately. If the Aerolux bridge is connected, you can also use **Send to Live** to push clips directly to Ableton Live. See [MIDI output](midi/output.md).

## Can I import an existing MIDI lightshow?

Yes. **Clip Import** loads Standard MIDI Files onto the canvas, and the **Note** node can import MIDI files into an editable step pattern. Aerolux reads incoming note numbers using the Launchpad Pro Drum Rack layout and interprets note velocities as palette indices. See [MIDI input](midi/input.md).

## Is Airbot required to use Aerolux?

No. Both Velocity and Kinetic work fully without Airbot. If you choose to enable it, Airbot can run using a local model or an external OpenAI-compatible provider. See [Airbot](airbot/index.md) for provider setup and data handling details.

## Does Airbot edit my Kinetic graph automatically?

No. In Kinetic, Airbot works on a separate copy of your graph:

* **Advise** is read-only and answers questions without modifying anything.
* **Fix** proposes graph repairs for you to review before loading them into your project (and any loaded changes can be undone).

Velocity's Airbot panels work slightly differently: the generative panel produces a candidate gradient for you to load, whereas the editing panel applies structured changes directly to your open gradient, which you can undo at any time.

## Why won't Airbot connect to my endpoint?

Endpoint requirements depend on the specific Airbot task and your provider's capabilities. Check [Models and providers](airbot/models-and-providers.md) for verified requirements and troubleshooting steps.

## Does Ambience record or upload audio?

No. Ambience analyses system audio locally on your machine. It never records audio files or uploads audio, analysis data, or training data, and all personalisation profiles stay stored locally. See [Ambience](ambience/index.md).