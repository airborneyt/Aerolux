# Devices

Aerolux manages hardware connections independently across three areas: **Kinetic's Stage**, **Velocity's Launchpad Preview**, and **Ambience**. Although all three share Launchpad Pro SysEx conventions, they do not share active connection states.

## Kinetic Stage devices

**Stage** stores your project's device list, allowing each device entry to bind to one selected MIDI output port. When a device connects, it is given a session-only live output index — project files preserve device placements and preferences, but clear live port assignments whenever a project loads.

### Connection lifecycle

1. **Select a port:** Choose an output port in **Stage**. Aerolux opens the output port and attempts to open the matching input port with the same name.
2. **Resolve addresses:** At connect time, Aerolux builds the hardware pad address table from the grid layout and the device's **Logo or Mode** preference.
3. **Start live output:** Enabled devices with available backend capacity receive their own dedicated sender thread in Rust.
4. **Disconnect:** Selecting no port sends an all-zero clear frame before closing the connection so your Launchpad does not freeze on its final frame.
5. **Unexpected unplugs:** Aerolux detects physical disconnects via polling and send failures, displaying a toast naming the affected device and marking its Stage row disconnected.

### Common error messages

* **`Could not connect: <error>`:** Prefixes backend or operating-system MIDI errors such as `Device not connected`, `Output port not found`, or `Input port not found`. Aerolux does not display a separate "port busy" message — if another application already claims the Launchpad, the operating system's error text appears inside this message.
* **Device disconnected toast:** Appears when an actively connected MIDI port disappears from the system.

## Velocity Launchpad Preview device

Velocity connects to one Launchpad at a time inside its own **Launchpad Preview** panel, completely independent of Kinetic's Stage list. While you can connect a Launchpad in Velocity, Kinetic, or Ambience, the three workspaces do not automatically coordinate port ownership — connection errors in Velocity appear directly as panel status text (`MIDI unavailable: <error>`, `Failed: <error>`, or `No MIDI devices found`).

## Ambience devices

Ambience attaches named MIDI output ports inside its **Stage** pane and manages them through an **ownership arbiter**:

* If another Aerolux feature already claims a port, Ambience displays an in-use state and requires you to confirm an explicit **Take over** action (which is blocked while an Ambience scene is actively running). See [Ambience](../ambience/index.md).

## Port names and multiple devices

Aerolux identifies MIDI ports by their operating-system port names. Depending on your OS, two identical Launchpads may appear with identical names or OS-generated suffixes. Never rely on port names alone when setting up multi-device rigs.

For multi-device Kinetic shows, connect one Stage device at a time, verify which physical Launchpad lights up, and rename each Stage instance to match your physical hardware labels before running a show.

## Bluetooth and virtual ports

Aerolux lists every MIDI output port exposed by your operating system, including virtual and Bluetooth ports, while continuing to transmit Launchpad Pro SysEx payloads:

* **Virtual ports:** Reliable for routing Aerolux's live output into a DAW or MIDI recorder for capture.
* **Bluetooth MIDI:** Introduces latency and packet dropouts that become noticeable during rapid palette strobing. Direct **wired USB** remains the tested, recommended connection method.

## Troubleshooting connection issues

If a Launchpad fails to connect or light up, work through these checks in order:

1. **Verify port visibility:** Confirm the Launchpad appears in the port dropdown. If it is missing, check your USB cable, close other MIDI applications that may hold exclusive port access, and verify operating-system MIDI permissions.
2. **Check Kinetic Stage state:** Confirm the Stage device is enabled and has a port actively selected (not merely listed).
3. **Refresh Velocity explicitly:** In Velocity, select **Refresh**, pick your device, and select **Connect** — connections made in Kinetic do not carry over automatically.
4. **Test with a static pattern:** In Kinetic, an unwired **Output** node or a playhead sitting outside an active range leaves the pads dark just like a failed connection.
5. **Swap cables or USB ports:** High-refresh-rate Launchpad Pro SysEx streams quickly expose marginal USB cables or unpowered hubs — test another cable or direct port before altering project settings.