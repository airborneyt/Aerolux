// src/lib/aerolux/kinetic/nodes/generators/noteNode.js
// a merge of ableton's piano roll and apollo studio's pattern editor

import { nullField } from '../../field.js';
import { resolveColourOrGradient, clamp63 } from '../../sharedHelpers.js';
import { validatePattern, cellKey } from './notePattern.js';

// mathematical-modulo pattern time, or null when outside a non-looping pattern
export function resolvePatternTime(t, pattern) {
    if (!pattern.loop) return (t < 0 || t >= pattern.length) ? null : t;
    return ((t % pattern.length) + pattern.length) % pattern.length;
}

// last note in a startTick-sorted lane with startTick <= tt, if tt is before its end
export function findActiveNote(lane, tt) {
    let lo = 0, hi = lane.length - 1, found = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (lane[mid].startTick <= tt) { found = mid; lo = mid + 1; } else hi = mid - 1;
    }
    if (found === -1) return null;
    const n = lane[found];
    return tt < n.startTick + n.durationTicks ? n : null;
}

function applyBrightness(rgb, v) {
    if (v <= 0) return null;
    return [clamp63(rgb[0] * v), clamp63(rgb[1] * v), clamp63(rgb[2] * v)];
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

    // one resolver per distinct colour object
    const resolvers = new Map();
    const resolverFor = (colour) => {
        let r = resolvers.get(colour);
        if (!r) { r = resolveColourOrGradient(colour, context); resolvers.set(colour, r); }
        return r;
    };

    return {
        kind: 'stateless',
        sample(x, y, t) {
            const key = cellKey(Math.round(x), Math.round(y));
            const lane = lanes.get(key);
            if (!lane) return null;
            const tt = resolvePatternTime(t, pattern);
            if (tt == null) return null;
            const note = findActiveNote(lane, tt);
            if (!note) return null;
            const colour = note.colour ?? pattern.rowDefaults[key] ?? params.defaultColour;
            const rgb = resolverFor(colour)(tt, note.startTick);
            return applyBrightness(rgb, note.velocity);
        },
    };
}