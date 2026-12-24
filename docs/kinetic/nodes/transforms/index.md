# Transform nodes

**Transforms** remap where the input field is sampled, altering position, orientation, and symmetry without modifying the underlying pattern.

## How transforms work

* **Spatial sampling:** Each node remaps sample coordinates relative to a pivot or axis before reading the upstream input.
* **Instance controls:** **Bypass**, **Active range**, automation lanes (where supported by the node), and connection rules follow [Graphs and connections](../../graphs-and-connections.md).

## Nodes

| Node | Node ID | Behaviour |
| --- | --- | --- |
| [Rotate](rotate.md) | `rotate` | Rotates the input field around a pivot point. |
| [Shift](shift.md) | `shift` | Translates the input field horizontally or vertically across the canvas. |
| [Scale](scale.md) | `scale` | Scales the input field up or down around a pivot point. |
| [Mirror](mirror.md) | `mirror` | Reflects the input across an axis or folds it into radial symmetry around a pivot. |
| [Flip](flip.md) | `flip` | Flips the input horizontally, vertically, or on both axes around a pivot. |