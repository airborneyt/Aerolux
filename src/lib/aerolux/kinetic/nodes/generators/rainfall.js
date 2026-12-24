// src/lib/aerolux/kinetic/nodes/generators/rainfall.js
// a falling line per active lane

import { resolveColourOrGradient, resolveCycleMode, resolveCycleOpts } from "../../sharedHelpers";
import { kinetic } from "../../../../../stores/kinetic.svelte";
import { colourCycleField } from "../../field";

// another hashToUnit 💔
function hashToUnit(x, y, seed) {
    const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
    return s - Math.floor(s);
}


export function createRainfallField(params, context) {
    const {
        fallSpeed = 6,
        dropLength = 1.5,
        density = 0.3,
        directionDeg = 90,
        loopLength = 20,
        seed = 0,
    } = params;

    const rad = directionDeg * Math.PI / 180;
    const dirX = Math.cos(rad);
    const dirY = Math.sin(rad);
    const perpX = -dirY;
    const perpY = dirX;
    const baseLoop = Math.max(loopLength, dropLength + 0.01);
    const clampedDensity = Math.max(0, Math.min(1, density));

    const shapeField = {
        kind: "stateless",
        sample(x, y, t) {
            const lane = Math.round(x * perpX + y * perpY);
            const phase = hashToUnit(lane, 1, seed);
            if (clampedDensity <= 0) { return null; }

            const cycleLength = Math.max(dropLength / clampedDensity, dropLength);
            const tSec = t / kinetic.transport.timeDiv;
            const along = x * dirX + y * dirY;
            const travel = fallSpeed * tSec;
            let wrapped;
            if (params.infinite === false) {
                const count = Math.max(1, Math.round(params.repetitions ?? 3));
                const initial = (((along + phase * baseLoop) % cycleLength) + cycleLength) % cycleLength;
                const drainStart = (count - 1) * cycleLength;
                wrapped = travel < drainStart
                    ? (((initial - travel) % cycleLength) + cycleLength) % cycleLength
                    : initial - (travel - drainStart);
                if (wrapped < 0 || wrapped > dropLength) return null;
            } else {
                const position = along - travel + phase * baseLoop;
                wrapped = ((position % cycleLength) + cycleLength) % cycleLength;
            }
            return wrapped <= dropLength ? 1 : null;
        },
    };

    const resolveColour = resolveColourOrGradient(params.colour, context);
    const cycleMode = resolveCycleMode(params.colour);
    return colourCycleField(shapeField, resolveColour, cycleMode, {...resolveCycleOpts(params.colour),});
}
