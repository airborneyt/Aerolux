# Ambience interface and layers

The Ambience workspace is divided into four areas:

* **Stage pane:** Connects Launchpad hardware, arranges multi-device layouts, and starts or stops live playback.
* **Scene editor:** Displays the active layer stack.
* **Layer inspector:** Shows mode-specific parameters and compositing controls for whichever layer is selected in the scene editor.
* **Music intelligence rail:** Sits along the bottom of the screen, housing live audio analysis, mapping profiles, personalisation learning, and model tools.

## Building a scene from layers

Each layer runs a single effect generator with its own mode parameters, opacity, blend mode, and enabled state. A scene holds up to **four layers**, stacked so the top row draws over the layers beneath it.

* **Layer controls:** Enable, disable, reorder, duplicate, or delete layers directly in the stack. Duplicating a layer inserts the copy immediately above the original, while disabling a layer keeps its settings in the stack without rendering it.
* **Error isolation:** If an individual layer encounters a render error, Ambience skips that layer and reports the error while keeping the remaining layers running smoothly.
* **Starter scenes:** When you first open Ambience, it creates a default **Flowing Gradient** layer so the canvas is active right away. You can also load built-in starter scenes from the scene picker (after confirming that you want to replace your current stack).

## Blending layers

Ambience composites layers from the bottom of the stack upwards over transparent black:

* **Opacity:** Scales each layer's alpha transparency, letting transparent regions reveal lower layers.
* **Blend modes:** Choose **Normal**, **Add**, **Multiply**, **Screen**, or **Max** to control how a layer's pixels combine with the layers below.

In standard mode, Ambience renders a **10 × 10** grid per device, blends colours in linear light, and transmits full **6-bit RGB** values directly to your hardware without snapping colours to the Launchpad palette.

## Connecting and starting devices

The **Stage** pane lists available operating-system MIDI output ports:

1. Attach a device in the Stage pane to inspect its status.
2. Select **Start scene** to claim available attached devices and begin live output.

Ambience never silently steals a MIDI port already claimed by another part of Aerolux (such as Kinetic or Velocity's Launchpad Preview). If another feature owns a device, select **Take over** and confirm — note that you must stop Ambience before taking over additional devices.

Each connected output runs on its own dedicated worker thread, transmitting only changed pad values and dropping stale frames if a device responds more slowly than the renderer. Check the device health indicator in the Stage pane to monitor connection status.

* **Spatial layout:** Enable the optional spatial layout controls in the Stage pane to position and rotate multiple devices across a shared scene canvas. When spatial layout is turned off — or when only one device is attached — Ambience sends the same **10 × 10** frame to every connected device.

>> **Note:** The Stage referred to here talks about Stage within Ambience, not Stage within Kinetic. See [Stage](../stage/index.md).

## Audio listening

Whenever your scene includes at least one audio-reactive layer, **Listening** controls appear in the interface. Select an audio input device and choose **Listen** to start live capture.

Audio capture stays active even if you navigate away from the Ambience page. To release the audio input, select **Stop listening** or remove the last audio-reactive layer from your scene — see [Audio and mapping](audio-and-mapping.md).

## Saving and opening scenes

Ambience automatically saves your active working scene to its local settings as you make edits.

* **Save scene:** Exports your current scene to a named `.json` file for backup or sharing (separate from `.alx` lightshow projects).
* **Open scene:** Loads a `.json` scene file, replacing your active layer stack after confirmation.

Each scene file records a format and mode version. Ambience rejects files saved by unsupported newer versions; for compatible files, any unrecognised parameter keys are skipped and out-of-range values revert to their defaults, with a load report summarising everything that was ignored or reset.