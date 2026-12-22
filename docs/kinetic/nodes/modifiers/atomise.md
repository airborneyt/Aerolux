# Atomise node

`atomise` turns lit input cells into particles that burst outward and fade. The Seed makes their directions repeatable.

## Controls

| Parameter | Type | Default | Valid values or range | Notes |
|---|---|---|---|---|
| Kick strength (`kickStrength`) | Number | 4 | 0 to 40 | |
| Spread (`spread`) | Number | 1 | 0 to 1 | 0 = every atom moves at the same speed, 1 = fully varied. |
| Lifespan (`lifespan`) | Number | 1.2 | 0.1 to 10 s | |
| Seed (`seed`) | Integer | 0 | 0 to 9999 | |
| Channel (`channel`) | Integer | 0 | 0 to 15 | Nodes sharing a channel and scope affect each other. |
| Scope (`scope`) | Choice | Same type only | Same type only; Global (any type) | "Same type only": this node only interacts with other nodes of the same kind on this channel. "Global": interacts with every global-scope modifier on this channel, regardless of type. |
| Seed resolution (`resolution`) | Integer | 9 | 3 to 20 | Grid density used to detect lit pixels from the input and turn them into particles. |
| Max particles (`maxParticles`) | Integer | 125 | 4 to 250 | Shared pool cap for this channel+scope group. |
| Effect starts at (`startTick`) | Integer | 0 | 0 to 1920 ticks | Before this tick, the input passes through completely unaffected. From this tick on, any new input gets affected. |
| Edge behaviour (`edgeMode`) | Choice | None (unbounded) | None (unbounded); Clamp (settle at wall); Bounce | |
| Bounce energy (`restitution`) | Number | 0.6 | 0 to 1 | |
| Wall min X (`wallMinX`) | Number | 0 | -50 to 50 | Only used when Edge behaviour is Clamp/Bounce. |
| Wall max X (`wallMaxX`) | Number | 9 | -50 to 50 | |
| Wall min Y (`wallMinY`) | Number | 0 | -50 to 50 | |
| Wall max Y (`wallMaxY`) | Number | 9 | -50 to 50 | |
## Behaviour

Kick strength sets the initial impulse. Spread varies its magnitude, and Lifespan sets how long each particle remains. Lit input cells continue to seed particles while the input remains present, subject to the shared pool limit. See [Modifiers](index.md) for how Channel and Scope affect particle sharing.

## Example

Feed a solid Circle into Atomise with Kick strength 3 and Lifespan 0.8 seconds. The disc continuously breaks into drifting dust while the circle is present.

## Notes

Atomise impulses are seeded from position and Seed. Changing Seed gives a different repeatable burst pattern. If the shared pool cap is reached, new particles can be blocked or older invisible particles evicted by the particle system.

Return to [Modifiers](index.md).
