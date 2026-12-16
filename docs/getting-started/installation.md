# Installation

Aerolux is a desktop application. Aerolux is built for macOS, Windows and Linux, on both x86 and ARM platforms.

## Platforms

| Platform | Builds produced by the release workflow |
|---|---|
| macOS | Apple silicon (aarch64) and Intel (x86_64) builds |
| Windows | NSIS installer build |
| Linux | Ubuntu and ARM builds |

Aerolux is alpha software. Expect rough edges, and keep backups of important project files.

## Installing

Download the build for your platform from the Aerolux release, then install it in the usual way for that platform: open the .dmg on macOS and move or install the application, run the NSIS installer on Windows, or install the Linux package produced for Ubuntu based systems.

The Aerolux window opens at 1920 by 1080 by default and cannot be resized below 1440 by 900. If your screen is smaller than that, Aerolux may still run, but parts of the interface will be cramped or clipped. A larger display is strongly recommended, especially for Kinetic with its node menu, canvas and inspector visible at once.

## Hardware you need

Nothing is required to install or to learn Aerolux. For live output you need a Novation Launchpad Pro connected by USB MIDI. Only the Launchpad Pro has been tested with Aerolux hardware output. Other MIDI grid controllers can be selected as output ports, but Aerolux sends Launchpad Pro SysEx, which other devices may ignore.

Airbot's local model is optional and much larger than the application. It is downloaded separately from inside Aerolux, only if you choose to set it up, and it checks your hardware before it will run well. See [Airbot configuration](../airbot/configuration.md).

## Updating

Aerolux features auto-updates and can prompt you when a new one is available. You can check for updates from the Help menu, and from Settings. You can also choose to skip a version.
