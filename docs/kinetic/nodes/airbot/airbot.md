# Airbot node

`airbot` is a special stateless utility node that opens the **Airbot** assistant panel directly from the graph canvas to inspect or ask questions about your current project. It produces no visual light and always evaluates to an unlit field.

## Controls

This node exposes no inspector parameters.

## Behaviour

The **Airbot** node has no inputs, no light output, and no inspector-configurable controls. Double-clicking or activating the node opens the Airbot panel anchored to that node's context.

* In **Advise** mode, Airbot answers questions about your graph without altering any nodes or wires.
* Graph-editing actions (such as painting new branches or applying fixes) are controlled directly through the Airbot panel's modes rather than node parameters.

To edit Airbot parameters, see [Configuration](../../../airbot/configuration.md).

## Example

Drop an **Airbot** node next to an unfamiliar or complex section of your graph, double-click it to open the panel, and ask what the subgraph does or why a downstream branch is dark. Keep Airbot in **Advise** mode whenever you want diagnostics or explanations without modifying the graph.

## Notes

You are unable to wire the **Airbot** node into a lighting chain — it acts purely as an on-canvas entry point to the assistant, and its field always remains unlit.

Return to [Airbot](index.md).