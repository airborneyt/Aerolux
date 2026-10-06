// src/lib/aerolux/kinetic/nodes/generators/noteNode.js
// a merge of ableton's piano roll and apollo studio's pattern editor

import { nullField } from '../../field.js';
import { resolveColourOrGradient, clamp63 } from '../../sharedHelpers.js';
import { validatePattern, cellKey } from './notePattern.js';
import { blendChannel } from '../utility/blend.js';

// mathematical-modulo pattern time, or null when outside a non-looping pattern
export function resolvePatternTime(t, pattern) {
    if (!pattern.loop) return (t < 0 || t >= pattern.length) ? null : t;
    return ((t % pattern.length) + pattern.length) % pattern.length;
}

function applyBrightness(rgb, v) {
    if (v <= 0) return null;
    return [clamp63(rgb[0] * v), clamp63(rgb[1] * v), clamp63(rgb[2] * v)];
}

function blendRGB(mode, a, b, opacity) {
    return [
        clamp63(blendChannel(mode, a[0], b[0], opacity)),
        clamp63(blendChannel(mode, a[1], b[1], opacity)),
        clamp63(blendChannel(mode, a[2], b[2], opacity)),
    ];
}

function findActiveIndex(lane, tt) {
    let lo = 0, hi = lane.length - 1, found = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (lane[mid].startTick <= tt) { found = mid; lo = mid + 1; } else hi = mid - 1;
    }
    if (found === -1) return -1;
    const n = lane[found];
    if (tt < n.startTick + n.durationTicks) return found;
    if (!n.holdUntilNext) return -1;
    const next = lane[found + 1];
    return tt < (next ? next.startTick : Infinity) ? found : -1;
}

export function findActiveNote(lane, tt) {
    let lo = 0, hi = lane.length - 1, found = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (lane[mid].startTick <= tt) { found = mid; lo = mid + 1; } else hi = mid - 1;
    }
    if (found === -1) return null;
    const n = lane[found];
    if (tt < n.startTick + n.durationTicks) return n;

    if (!n.holdUntilNext) return null;
    const next = lane[found + 1];
    const holdEnd = next ? next.startTick : Infinity;
    return tt < holdEnd ? n : null;
}

export function createNoteField(params, context) {
    const { pattern: sanitized } = validatePattern(params?.pattern);
    if (!sanitized || !sanitized.notes.length) return nullField;
    const pattern = sanitized;

    const lanes = new Map();
    for (const n of pattern.notes) {
        const key = cellKey(n.x, n.y);
        if (!lanes.has(key)) lanes.set(key, []);
        lanes.get(key).push(n);
    }
    for (const lane of lanes.values()) lane.sort((a, b) => a.startTick - b.startTick);

    const resolvers = new Map();
    const resolverFor = (colour) => {
        let r = resolvers.get(colour);
        if (!r) { r = resolveColourOrGradient(colour, context); resolvers.set(colour, r); }
        return r;
    };

    function noteColourAt(note, key, tt, triggerTickOverride) {
        const colour = note.colour ?? pattern.rowDefaults[key] ?? params.defaultColour;
        const rgb = resolverFor(colour)(tt, triggerTickOverride ?? note.startTick);
        return applyBrightness(rgb, note.velocity);
    }

    return {
        kind: 'stateless',
        sample(x, y, t) {
            const key = cellKey(Math.round(x), Math.round(y));
            const lane = lanes.get(key);
            if (!lane) return null;
            const tt = resolvePatternTime(t, pattern);
            if (tt == null) return null;

            const idx = findActiveIndex(lane, tt);
            if (idx === -1) return null;
            const note = lane[idx];

            const colourA = noteColourAt(note, key, tt);
            if (!colourA) return null;

            const blendTicks = note.blendTicks ?? 0;
            const next = lane[idx + 1];
            if (note.holdUntilNext && blendTicks > 0 && next) {
                const blendStart = next.startTick - blendTicks;
                if (tt >= blendStart) {
                    const colourB = noteColourAt(next, key, tt, next.startTick);
                    if (colourB) {
                        const frac = Math.max(0, Math.min(1, (tt - blendStart) / blendTicks));
                        return blendRGB(note.blendMode ?? 'normal', colourA, colourB, frac);
                    }
                }
            }
            return colourA;
        },
    };
}