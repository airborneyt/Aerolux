// src/lib/aerolux/kinetic/simClock.js
// MAIN ENGINE FILE
// fixed-rate steps decoupled from bpm/timeDiv, so step count does not scale with tempo. colour is constant between a field's steps

const DEFAULT_SIM_RATE_HZ = 60;
const MAX_CATCHUP_STEPS = 16;

/* Canonical transport conversion used by preview, live push, baking,
   MIDI export and Send to Live. One testable place for the rule:
   ticks per second = bpm * ticksPerBeat / 60. */
export function ticksPerSecondForTransport(transport = {}) {
    const bpm = Number(transport?.bpm ?? 120);
    const timeDiv = Number(transport?.timeDiv ?? 96);
    const tps = (bpm * timeDiv) / 60;
    return Number.isFinite(tps) && tps > 0 ? tps : (120 * 96) / 60;
}

/* fixed-step accumulator: same pattern as a game-loop physics step. feed it real elapsed wall-clock seconds (e.g. a requestAnimationFrame delta) instead of MIDI ticks */
export function createSimClock(rateHz = DEFAULT_SIM_RATE_HZ) {
    const dt = 1 / rateHz;
    let accumulator = 0;
    let elapsed = 0;
    let physicsStep = 0;

    return {
        rateHz,
        dt,

        /* advances every given stateful field by however many fixed steps have accumulated since the last call */
        tick(elapsedSeconds, statefulFields, context) {
            accumulator += elapsedSeconds;
            let steps = 0;
            while (accumulator >= dt && steps < MAX_CATCHUP_STEPS) {
                elapsed += dt;
                const stepContext = {
                    ...context,
                    currentTick: context?.ticksPerSecond ? elapsed * context.ticksPerSecond : context?.currentTick,
                    _physicsStep: physicsStep++,
                };
                for (const field of statefulFields) field.advance(dt, stepContext);
                accumulator -= dt;
                steps++;
            }
            if (accumulator >= dt) accumulator = 0;
            return steps;
        },

        reset() { accumulator = 0; elapsed = 0; },
    };
}
