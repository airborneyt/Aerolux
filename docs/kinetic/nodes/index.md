# Kinetic nodes

Kinetic's node library provides the building blocks for lightshow graphs. Add nodes from the left **Node menu** or by double-clicking empty canvas space to open search. **Generators** and **Shapes** create fields; **Transforms**, **Colour**, **Temporal**, and **Utility** nodes process them; **Simulations** and particle **Modifiers** retain state across frames; and **Output** routes results to the canvas or a specific Stage device.

Grouping nodes also creates internal composite boundary nodes. They are grouped under **Utility** for reference, even though you cannot insert them directly from the node menu.

| Category | Node count |
| --- | --- |
| [Generators](generators/index.md) | 13 direct nodes, plus 10 shapes in [Shapes](generators/shapes/index.md) |
| [Transforms](transforms/index.md) | 5 |
| [Colour](colour/index.md) | 8 |
| [Temporal](temporal/index.md) | 5 |
| [Utility](utility/index.md) | 9 |
| [Simulations](simulations/index.md) | 7 |
| [Modifiers](modifiers/index.md) | 10 |
| [Airbot](airbot/index.md) | 1 |

See [Canvas and workspace](../canvas-and-workspace.md), [Graphs and connections](../graphs-and-connections.md), and [Execution](../execution.md) for workspace controls, wiring rules, and evaluation behaviour.