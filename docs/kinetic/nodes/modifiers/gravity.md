# Gravity node

`gravity` is a stateful particle modifier node that applies constant directional acceleration to particles seeded from lit input cells. **Direction** controls whether particles fall, rise, or drift sideways.

## Controls

| Parameter | Type | Default | Range / valid values | Notes |
| --- | --- | --- | --- | --- |
| **Strength** (`accel`) | Number | `20` | `0` to `100` | Acceleration magnitude applied to the pooled group. |
| **Direction** (`directionDeg`) | Knob (number) | `90` | `-180°` to `180°` | `90°` = straight down in canvas space. |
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

**Strength** sets acceleration magnitude and **Direction** sets its angle in degrees (`90°` = downward). Particles inherit their origin cell's colour while anchored, then retain their last sampled colour once detached or darkened. Pooling follows the **Channel** and **Scope** rules in [Modifiers](index.md).

## Example

Route a **Note** pattern into **Gravity** (`Direction = 90°`, `Edge behaviour = Clamp (settle at wall)`) so notes drop down and rest along the bottom wall rather than leaving the stage.

## Notes

* **Pool compatibility:** Shares a pool only with modifiers on the same **Channel** with compatible **Scope**.
* **Unbounded mode:** **Edge behaviour** has no effect when set to **None (unbounded)**.
* **Wall bounds:** Uses **Wall min/max X/Y** when **Edge behaviour** is **Clamp** or **Bounce**.

Return to [Modifiers](index.md).