# Installation

Aerolux is a desktop application available for macOS, Windows, and Linux.

## Supported platforms

| Platform | Available build |
|---|---|
| **macOS** | Apple silicon (`aarch64`) and Intel (`x86_64`) `.dmg` disk images |
| **Windows** | NSIS installer (`.exe`) |
| **Linux** | Ubuntu (`x86_64`) and ARM packages |

## Installing Aerolux

1. Download the release build matching your operating system.
2. Run the installer for your platform:
   * **macOS:** Open the `.dmg` file and drag **Aerolux** into your **Applications** folder.
   * **Windows:** Run the NSIS installer and follow the on-screen prompts.
   * **Linux:** Install the supplied package for Ubuntu-based distributions.

### Display requirements

Aerolux launches at **1920 × 1080** pixels and enforces a minimum window size of **1440 × 900** pixels. On displays smaller than 1440 × 900, panels and controls may appear clipped or crowded.

## Hardware and optional AI model

* **Launchpad hardware:** You do not need a Launchpad connected to install Aerolux or use its on-screen previews. Live hardware output is tested specifically with the **Launchpad Pro**; other MIDI controllers may appear in port lists, though full compatibility is not confirmed. See [Compatibility](../compatibility/index.md) for details.
* **Airbot local model:** Airbot's local AI model is entirely optional and is not bundled with the installer. You can download it separately from inside Aerolux — see [Models and providers](../airbot/models-and-providers.md) for system requirements and setup instructions.

## Updating Aerolux

Aerolux notifies you automatically when a new release is available, and gives you the option to skip a version. You can also check for updates manually at any time from the **Help** menu or **Settings**.