# Group Input B node

`groupInputB` is an internal utility boundary that carries a **Composite** node's secondary external field into its subgraph. Aerolux creates it automatically when a grouped node's **Input B** connection crosses the group boundary; it cannot be added from the node menu.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| — | — | — | — | No user-configurable parameters. |

## Behaviour

**Group Input B** passes the secondary external field directly into the composite subgraph so internal nodes can sample or combine it. A composite exposes at most two external inputs: its primary field (**Group Input**) and its secondary field (**Group Input B**).

## Example

Wire **Group Input B** into the lower port of an internal **Blend** or **Mask** node inside a composite so the grouped effect can modulate against a second external canvas field.

## Notes

* **Automatic creation & menu availability:** Generated only during grouping; absent from the standard node menu.
* **Input cap:** Composites are limited to two external inputs (**Group Input** and **Group Input B**); see [Composite](composite.md).
* **Graph rules:** See [Graphs and connections](../../graphs-and-connections.md) for boundary wiring and bypass behaviour.

Return to [Utility](index.md).