# Wind node

`wind` is a stateful particle modifier node that applies directional force to particles seeded from lit input cells, with **Gustiness** introducing variation across time and position.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Strength** (`strength`) | Number | `15` | `0` to `100` | Force/acceleration magnitude applied to the pooled group. |
| **Direction** (`directionDeg`) | Knob (number) | `0` | `-180°` to `180°` | Travel angle in canvas space. |
| **Gustiness** (`gust`) | Number | `0.3` | `0` to `1` | `0` = steady wind; higher values vary force over time and space. |
| **Channel** (`channel`) | Integer | `0` | `0` to `15` | Pool identifier shared with matching **Scope** modifiers. |
| **Scope** (`scope`) | Choice | Same type only | Same type only, Global (any type) | Restricts pooling to matching node types or all global-scope modifiers on the channel. |
| **Seed resolution** (`resolution`) | Integer | `9` | `3` to `20` | Sampling grid density (`0` to value inclusive per axis). |
| **Max particles** (`maxParticles`) | Integer | `125` | `4` to `250` | Requested pool cap (subject to shared/device limits). |
| **Effect starts at** (`startTick`) | Integer | `0` | `0` to `1920` ticks | Input passes through unchanged before this tick. |
| **Edge behaviour** (`edgeMode`) | Choice | None (unbounded) | None (unbounded), Clamp (settle at wall), Bounce | Boundary handling for simulated particles. |
| **Bounce energy** (`restitution`) | Number | `0.6` | `0` to `1` | Normal velocity retention on **Bounce**. |
| **Wall min X** (`wallMinX`) | Number | `0` | `-50` to `50` | Active for **Clamp** and **Bounce**. |
| **Wall max X** (`wallMaxX`) | Number | `9` | `-50` to `50` | Active for **Clamp** and **Bounce**. |
| **Wall min Y** (`wallMinY`) | Number | `0` | `-50` to `50` | Active for **Clamp** and **Bounce**. |
| **Wall max Y** (`wallMaxY`) | Number | `9` | `-50` to `50` | Active for **Clamp** and **Bounce**. |

## Behaviour

**Strength** sets acceleration magnitude and **Direction** defines its angle. **Gustiness** modulates force across time and position (`0` yields steady flow). Pooled particles respond to the combined forces of modifiers sharing the same **Channel** and compatible **Scope** per [Modifiers](index.md).

## Example

Route a **Rainfall** stream into **Wind** with low **Strength** and `Gustiness = 0.7` (angled sideways) so drops drift as they fall, or feed a **Note** row to blow notes across the **Stage**.

## Notes

* **Pool compatibility:** Shares a pool only with modifiers on the same **Channel** with compatible **Scope**.
* **Wall bounds:** Uses **Wall min/max X/Y** when **Edge behaviour** is **Clamp** or **Bounce**.

Return to [Modifiers](index.md).