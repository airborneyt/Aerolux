# Other MIDI controllers

While Aerolux's node graph and canvas design are hardware-agnostic, its live hardware output is built specifically around the Launchpad Pro. This page outlines what to expect when connecting other Launchpad models, third-party grid controllers, or virtual MIDI ports.

## The short answer

Only the **Novation Launchpad Pro** has been tested and verified. Most other controllers might ignore those packets, stay dark, or behave unpredictably when receiving unfamiliar SysEx data. Aerolux does not currently translate its canvas into generic MIDI note colours, generic RGB pad protocols, or model-specific formats for other controllers.

## Other Launchpad models

Different Launchpad generations vary widely in grid dimensions, edge LEDs, SysEx headers, palette tables, and MIDI note layouts:

* Smaller Launchpad models lack the surrounding edge cells that Aerolux includes in its 10 × 10 grid model.
* Other generations may ignore Mk3-style programming messages or map pad addresses to different physical locations.

Treat other Launchpad models as unsupported until tested, even if their port names look familiar. If you want to experiment with another model out of curiosity, test a single unit on its own with no other MIDI software open, and do not rely on it for live performances.

## Non-Novation grid controllers

Third-party grid controllers — such as the **203 Systems Mystrix** or **DJ TechTools Midi Fighter** families — share the general grid concept that Kinetic's canvas models, but Aerolux does not include device profiles for them. Automatic pad mapping, colour format translation, and custom SysEx dialects are unavailable.

The most portable way to bridge Aerolux with external hardware is through an **exported MIDI file**, keeping in mind that note numbers and velocities encode Launchpad Pro pad positions and palette indices. Another controller or DAW can still play the `.mid` file, though pad locations and colours will follow whatever mapping that receiving system defines.

## Virtual and DAW ports

Virtual MIDI ports work reliably for routing and capturing Aerolux's output:

* **DAWs and MIDI routers:** You can send live output through a virtual port into a DAW, recorder, or MIDI translation utility to archive performances or handle custom hardware mapping externally. Once routed out of Aerolux, timing stability and latency depend on the receiving software.
* **Bluetooth MIDI:** Wireless MIDI ports appear alongside standard ports and can pass data, though packet dropouts often become noticeable during fast strobing effects. A direct wired USB connection remains the recommended and tested path.