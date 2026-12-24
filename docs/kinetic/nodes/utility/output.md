# Output node

`output` is a utility sink node that terminates a graph branch and routes its input field to the Kinetic preview, live output, or MIDI export. A graph without an enabled **Output** produces no result.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Target** (`target`) | Choice | Canvas (all devices) | Canvas or a Stage device | Destination scope; falls back to Canvas if a saved device no longer exists. |

## Behaviour

**Canvas** samples the incoming field across every enabled **Stage** device, whereas a device target restricts delivery to that single device. An unwired **Output** emits an unlit field, and a bypassed **Output** is ignored during evaluation.

## Example

Connect the final node in a multi-device **Blend** or **Transform** chain to **Output** with **Target = Canvas (all devices)** for full-stage coverage, or select a specific **Stage** device for a targeted branch.

## Notes

* **Missing or disabled sink:** Graphs lacking an active **Output** produce no rendered, live, or exported result.
* **Stale target fallback:** Saved references to deleted or missing devices automatically revert to Canvas.
* **Stage placement:** See [Stage](../../../stage/index.md) for device enablement and sampling rules.

Return to [Utility](index.md).