# Settings

Aerolux stores application-wide configuration — covering user interface preferences, audio and haptics, Airbot, Launchpad hardware control, and project defaults — in its application settings file. Open **Settings** from any workspace using `Cmd`/`Ctrl`+`,`.

## General settings

### Appearance, motion, and language

| Setting | Default | Valid values | Notes |
| --- | --- | --- | --- |
| **Theme — Mode** | — | Dark, Light, System | **System** follows your operating system appearance. |
| **Theme — Accent colour** | — | Optional colour | Customises the interface highlight colour. |
| **Theme — Transparency** | — | On / Off | Uses a translucent UI surface when enabled, or a solid surface when disabled. |
| **Motion — Tier** | — | Full motion, Reduced motion, No motion | Controls UI animation intensity; **Reduced** and **No motion** respect OS accessibility preferences. |
| **Language — Preference** | System | System or specific language | Follows the OS locale unless overridden. |

### Sound and haptics

| Setting | Default | Range / values | Notes |
| --- | --- | --- | --- |
| **Sound — Enabled** | — | On / Off | Master toggle for application sounds. |
| **Sound — Master** | `1.0` | `0.0` to `1.0` | Overall output volume. |
| **Sound — OST** | `0.5` | `0.0` to `1.0` | Original soundtrack player volume. |
| **Sound — SFX** | `1.0` | `0.0` to `1.0` | Interface sound effects volume. |
| **Haptics — Enabled** | — | On / Off | Enables or disables haptic feedback on supported connected hardware. |

### Project, Velocity, and Kinetic defaults

| Setting | Default | Range / valid values | Notes |
| --- | --- | --- | --- |
| **Default editor** | Ask each time (unset) | Velocity, Kinetic, Ask each time | Selects which workspace opens when creating a new project. |
| **Velocity — Steps** | `16` | `2` to `32` | Default step count for newly created gradients. |
| **Velocity — Algorithm** | RGB nearest | RGB nearest, Perceptual, HSL path, Vivid, Stepped | Default gradient colour-blending algorithm. |
| **Velocity — Easing** | Linear | Linear, Ease in, Ease out, S-curve, Cubic in, Cubic out, Sine in, Sine out, Sine both, Expo in, Expo out, Bounce, Elastic | Default easing curve applied across gradient steps. |
| **Kinetic — BPM** | `120` | — | Default project tempo in beats per minute. |
| **Kinetic — TimeDiv** | `96` | — | Default timing resolution in ticks per beat. |
| **Kinetic — Duration** | `768` | — | Default project length in ticks (`8` beats at `96` TimeDiv). |
| **Maximum recent projects** | `200` | Integer | Cap on unpinned entries in the recent projects list; pinned projects are always retained. |
| **Discord Rich Presence** | — | On / Off | Controls whether Aerolux broadcasts active project status to Discord. |

## Launchpad settings

Configure how Aerolux identifies, communicates with, and tests connected Launchpad hardware.

### Device and protocol overrides

| Control | Default | Options / behaviour | Notes |
| --- | --- | --- | --- |
| **Model override** | Auto | Auto, or a specific Launchpad model | **Auto** identifies hardware via Universal Device Inquiry; reports `unknown` if the device family cannot be resolved. |
| **Firmware override** | Auto | Auto, Stock, Performance CFW, CoreFW | **Auto** inspects the inquiry reply marker: `00 09 09 09` selects **CoreFW**, `00 63 66 79` selects mat1jaczyyy's Pro Mk1 **Performance CFW**, and all others default to **Stock** Novation firmware. |
| **Endpoint override** | — | OS MIDI port list | Pins Aerolux to a specific input or output port when multiple connected Launchpads share identical OS port names. |

### Hardware utilities and diagnostics

* **Refresh:** Re-scans operating system MIDI ports to detect newly connected or power-cycled Launchpad units.
* **Output test:** Transmits a test frame to verify that the connected unit receives and renders SysEx lighting messages.
* **Clear LEDs:** Sends a clear command to extinguish all active Launchpad pad and button LEDs.
* **Diagnostics:** Displays detected device identification, model, firmware, protocol confidence, inquiry family/member/version bytes, RGB colour depth, LED count, FastLED availability, and active warnings.

### Programmer Mode

Use the **Programmer Mode** control to switch supported devices into or out of Programmer Mode for full-surface SysEx lighting:

| Hardware generation | Programmer Mode requirement | Notes |
| --- | --- | --- |
| **Pro Mk3** | Required | Enter via the explicit button in Settings, or on hardware by holding **Setup** and pressing the orange pad. |
| **Launchpad X** / **Mini Mk3** | Programmer Mode or Lighting Custom Mode | Sending LED SysEx in Lighting Custom Mode activates Ghost mode on the unit. |
| **Mk1** / **Mk2** | Not required | Accepts full-surface LED updates without switching modes. |

## Notes

* **Project-level overrides:** **Velocity** and **Kinetic** transport defaults apply only to newly created projects; existing `.alx` files store their own gradient and graph parameters (see [Project files](project-files.md)).
* **Live port persistence:** Hardware port selections are not stored inside `.alx` project files and must be confirmed in **Launchpad settings** or [Stage](../stage/index.md) after reopening a project.

Return to [Reference index](index.md).