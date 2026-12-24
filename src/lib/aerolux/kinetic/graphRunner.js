// src/lib/aerolux/kinetic/graphRunner.js
// MAIN ENGINE FILE
// shared compile + advance core

import { compileGraph } from './compileGraph.js';
import { resolveField } from './nodeRegistry.js';
import { createSimClock } from './simClock.js';

/**
 * creates one runner instance
 * @param {number} [simRateHz] fixed-step rate for stateful fields
 * @returns {{ tick, invalidate }}
 */
export function createGraphRunner(simRateHz = 60) {
    let cachedCompile = null;
    let cachedKey = null;
    const simClock = createSimClock(simRateHz);
    let lastCurrentTick = null;
    let resetAnchorTick = null;

    return {
        /**
         * recompiles if `cacheKey` changed since the last call
         * @param {Array} instances
         * @param {Array} wires
         * @param {string|number} cacheKey
         * @param {Object} context {palette, devices, gradients, currentTick, ...}
         * @param {number} dtSeconds seconds elapsed since last tick call
         * @returns {{ outputs: Record<string,*>, statefulFields: Array }}
         */
        tick(instances, wires, cacheKey, context, dtSeconds) {
            const currentTick = Number(context?.currentTick ?? 0);
            if (cacheKey !== cachedKey) {
                cachedCompile = compileGraph(instances, wires, context, resolveField);
                cachedKey = cacheKey;
                simClock.reset(); // fields were rebuilt; stale accumulator would misalign the next step
                lastCurrentTick = resetAnchorTick;
                resetAnchorTick = null;
            }

            // stateful fields are accumulated simulations so they cannot follow a scrubbed playhead backwards
            if (lastCurrentTick != null && currentTick < lastCurrentTick) {
                cachedCompile = compileGraph(instances, wires, context, resolveField);
                simClock.reset();
                lastCurrentTick = 0;
            }

            if (cachedCompile.statefulFields.length && currentTick > (lastCurrentTick ?? 0)) {
                const ticksPerSecond = context?.ticksPerSecond ?? 0;
                const elapsedSeconds = ticksPerSecond > 0
                    ? (currentTick - (lastCurrentTick ?? 0)) / ticksPerSecond
                    : Math.max(0, dtSeconds || 0);
                // simClock.tick only reads context fields (ticksPerSecond/currentTick/_physicsStep); pass context as-is when ticksPerSecond already matches, spread only when it differs
                const clockContext = context?.ticksPerSecond === ticksPerSecond ? context : { ...context, ticksPerSecond };
                simClock.tick(elapsedSeconds, cachedCompile.statefulFields, clockContext);
            }
            lastCurrentTick = currentTick;

            return cachedCompile;
        },

        /** forces the next tick() to recompile from scratch even if cacheKey is unchanged. */
        invalidate() {
            cachedCompile = null;
            cachedKey = null;
            lastCurrentTick = null;
            resetAnchorTick = null;
        },

        /**
         * clears cached compile and simulation state.
         * supply `anchorTick` to seed fresh state at that playhead tick without catching up from zero.
         */
        reset(anchorTick = null) {
            cachedCompile = null;
            cachedKey = null;
            simClock.reset();
            lastCurrentTick = null;
            resetAnchorTick = Number.isFinite(anchorTick) ? anchorTick : null;
        },
    };
}

/* samples a field correctly regardless of kind every call site that samples a compiled output must go through this rather than calling field.sample() directly */
export function sampleField(field, x, y, t) {
    if (!field) return null;
    return field.kind === 'stateful' ? field.sample(x, y) : field.sample(x, y, t);
}
