# Device does not connect or does not light up

Diagnose Launchpad connection, lighting, mapping, and dropout issues by symptom. Aerolux exposes operating system MIDI ports without a dedicated "port busy" error; busy or exclusively held ports usually surface as backend text appended to `Could not connect` in **Kinetic** **Stage** or as status text in **Velocity**.

## Symptoms at a glance

| Symptom | Primary cause | Quick fix |
| --- | --- | --- |
| **Nothing listed** | Cable/port fault, held MIDI port, stale snapshot, or missing OS/MIDI permission. | Swap cable/port, close other apps, verify OS MIDI setup, and refresh/reopen ports. |
| **Listed, connection fails** | Stale port snapshot or Stage device state mismatch. | Replug, cycle port selection to `None` and back, and test in **Velocity** preview. |
| **Connected, dark hardware** | Disabled device, stale address list after Logo/Mode change, palette snapping, or contention. | Enable device, reconnect port, test **SysEx** display mode, and release other workspaces. |
| **Connected, wrong output** | Graph issue, rotated/offset footprint, or embedded custom palette. | Compare against **Kinetic** preview tiles, check **Stage** placement/rotation, and verify palette mode. |
| **Drops during playback** | Marginal cable/hub/power or excessive live push rate. | Lower live output rate (for example from unlimited/`240` fps to `60` fps) and reconnect. |

## Nothing is listed

* **Cable and port integrity:** Inspect the USB cable and port. High-rate **Launchpad Pro** SysEx traffic quickly exposes marginal cables.
* **Port contention and refresh:** Quit other applications holding the hardware, then refresh the list—reopen **Stage** in **Kinetic**, or click **Refresh** in **Velocity**'s **Launchpad Preview** panel.
* **OS visibility:** Confirm the Launchpad appears in your operating system MIDI setup outside Aerolux.
* **macOS permissions:** Grant any accessory or MIDI permissions Aerolux requests in system prompts.

## A port is listed but connection fails

**Kinetic** **Stage** formats failures as `Could not connect` plus backend detail (commonly `Device not connected`, `Output port not found`, `Input port not found`, or raw OS MIDI errors). Work through these checks in order:

1. **Replug and reselect:** Port lists are snapshots and go stale; reconnect the hardware and pick the port again.
2. **Force a port cycle:** Select no port, then reselect the target port to force disconnect/reconnect.
3. **Cross-check in Velocity:** Test the same unit in **Velocity**'s **Launchpad Preview** panel. If **Velocity** connects and **Kinetic** does not, isolate **Stage** device state rather than cabling.
4. **Swap hardware path:** Test a second USB cable or host port.

## Connected, but hardware is dark while preview works

Preview sampling and hardware output are decoupled. Verify:

* **Device state and wiring:** Ensure the **Stage** device is enabled and bound to a port; disabled devices receive no output.
* **Logo or Mode reconnect:** Reconnect the port after changing **Logo** or **Mode** preferences.
* **Display mode and snapping:** Palette mode quantises colours and can snap very dark values to near-black entries. Switch the **Stage** device to **SysEx** display mode during diagnosis to rule out snapping.
* **Workspace contention:** **Velocity**, **Kinetic**, and **Ambience** do not arbitrate shared outputs automatically outside **Ambience**'s claiming flow. Disconnect competing paths before retesting.

## Connected, but hardware shows the wrong thing

* **Preview as baseline:** Treat **Kinetic** preview tiles as the reference; if preview is wrong, resolve the graph first via [Preview is dark](preview-is-dark.md).
* **Footprint and rotation:** Each **Stage** device samples the canvas region under its placement. Rotation or offset legitimately shifts the captured slice.
* **Palettes:** Check palette mode and custom palettes; an embedded custom palette redefines index-to-colour mappings.

## Device disconnects during a show

Aerolux polls for physical disconnection every `750` ms and flags devices disconnected on send failures, naming the device in a toast while parking the sender thread briefly to allow reconnection.

* **Recover:** Reconnect the port in **Stage**.
* **Stabilise under load:** Repeated dropouts typically indicate cable, hub, power, or rate saturation. Lower the live output rate in **Stage** (for example from unlimited or `240` fps to `60` fps) and retest before replacing hardware.

## Notes

* **Independent connections:** **Velocity** and **Kinetic** manage separate device sessions; success in one does not guarantee the other.
* **Diagnostics:** Use **Settings > Launchpad settings** (`Diagnostics`, `Output test`, `Refresh`, `Clear LEDs`) to verify firmware/model detection and SysEx response; see [Settings](../reference/settings.md).

Return to [Troubleshooting](index.md).