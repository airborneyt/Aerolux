# Group Input node

`groupInput` is an internal utility boundary that carries a **Composite** node's primary external field into its subgraph. Aerolux creates it automatically when grouping nodes whose incoming wire crosses the group boundary; it cannot be added from the node menu.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| — | — | — | — | No user-configurable parameters. |

## Behaviour

**Group Input** forwards the composite's primary external field to any connected internal nodes. If the parent **Composite** has no connected main input, **Group Input** emits an unlit field.

## Example

Wire **Group Input** into the primary port of an internal **Transform** or **Blend** node inside a composite so the grouped subgraph operates on the incoming canvas field.

## Notes

* **Automatic creation & menu availability:** Generated only during grouping; absent from the standard node menu.
* **Unconnected fallback:** Returns an unlit field when no main input is wired to the **Composite**; see [Composite](composite.md).
* **Graph rules:** See [Graphs and connections](../../graphs-and-connections.md) for boundary wiring and bypass behaviour.

Return to [Utility](index.md).