# Composite node

`composite` is an internal utility subgraph node that encapsulates a grouped selection of Kinetic nodes and exposes their combined result to the parent graph as a single node. Aerolux creates composites automatically when grouping nodes; they cannot be added from the node menu.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Bake cache** | Action | — | Runtime bake state | Caches sampled frames for playback; not persisted with the project file. |

## Behaviour

A **Composite** accepts up to two external fields via **Group Input** and **Group Input B** and returns its subgraph result through an internal **Output** node targeting `group`. Composites can nest inside other composites. Baking caches sampled frames using the external inputs present at bake time; changing the internal graph or upstream inputs requires re-baking.

## Example

Select a **Sweep**, a **Transform** chain, and a **Blend** utility, group them into a **Composite**, and bake playback if frame evaluation becomes heavy during real-time scrubbing.

## Notes

* **Creation & menu availability:** Generated automatically by grouping; omitted from the standard node menu.
* **Non-persistent bake:** Cached frames are not saved in the project and freeze external inputs captured at bake time.
* **Graph & execution rules:** See [Graphs and connections](../../graphs-and-connections.md) and [Execution](../../execution.md) for nesting, bypass, and evaluation semantics.

Return to [Utility](index.md).