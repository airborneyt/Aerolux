// src/lib/aerolux/kinetic/nodes/generators/notePattern.js
// note pattern validator

export const NOTE_PATTERN_VERSION = 1;

export function defaultNotePattern() {
    return { version: NOTE_PATTERN_VERSION, length: 768, loop: true, rowDefaults: {}, notes: [] };
}

export function cellKey(x, y) { return `${x},${y}`; }

const isInt = v => typeof v === 'number' && Number.isInteger(v);
const isNum = v => typeof v === 'number' && Number.isFinite(v);

/** @returns {string|null} reason, or null when valid */
export function validateColour(c) {
    if (!c || typeof c !== 'object') return 'colour is not an object';
    if (c.mode === 'palette') {
        return isInt(c.index) && c.index >= 0 && c.index <= 127 ? null : 'palette index must be an integer 0-127';
    }
    if (c.mode === 'gradient') {
        if (typeof c.gradientId !== 'string' || !c.gradientId) return 'gradientId must be a non-empty string';
        if (c.cycleMode != null && c.cycleMode !== 'synced' && c.cycleMode !== 'perTrigger') return 'invalid cycleMode';
        if (c.cycleTicks != null && !(isNum(c.cycleTicks) && c.cycleTicks > 0)) return 'cycleTicks must be > 0';
        if (c.holdMode != null && c.holdMode !== 'linked' && c.holdMode !== 'full') return 'invalid holdMode';
        return null;
    }
    return 'colour mode must be "palette" or "gradient"';
}

// validates one note against a pattern length (does not check overlap/dup ids)
export function validateNote(n, length) {
    if (!n || typeof n !== 'object') return 'note is not an object';
    if (typeof n.id !== 'string' || !n.id) return 'missing note id';
    if (!isInt(n.x) || !isInt(n.y)) return 'x and y must be integers';
    if (!isInt(n.startTick) && !isNum(n.startTick)) return 'startTick must be a number';
    if (n.startTick < 0) return 'startTick must be >= 0';
    if (!isNum(n.durationTicks) || n.durationTicks <= 0) return 'durationTicks must be > 0';
    if (n.startTick >= length) return 'startTick must be < pattern length';
    if (n.startTick + n.durationTicks > length) return 'note extends beyond pattern length';
    if (!isNum(n.velocity) || n.velocity < 0 || n.velocity > 1) return 'velocity must be within 0..1';
    if (n.colour != null) { const r = validateColour(n.colour); if (r) return `colour: ${r}`; }
    if (n.holdUntilNext != null && typeof n.holdUntilNext !== 'boolean') return 'holdUntilNext must be a boolean';
    if (n.blendTicks != null && !(isNum(n.blendTicks) && n.blendTicks >= 0)) return 'blendTicks must be >= 0';
    if (n.blendMode != null && !['normal', 'add', 'subtract', 'multiply', 'divide', 'max'].includes(n.blendMode)) return 'invalid blendMode';
    return null;
}

export function notesOverlap(a, b) {
    return a.startTick < b.startTick + b.durationTicks && b.startTick < a.startTick + a.durationTicks;
}

/**
    editor helper: would `candidate` collide with any other note in its lane?
    `ignoreId` excludes the note being moved/resized.
*/
export function wouldOverlap(notes, candidate, ignoreId = null) {
    return notes.some(n => n.id !== ignoreId && n.x === candidate.x && n.y === candidate.y && notesOverlap(n, candidate));
}

/**
    validates a whole pattern. never throws.
    fatal problems (bad version/length/loop/notes container) => ok:false, pattern:null.
    per-note problems reject just that note; `pattern` holds only accepted notes
    (earlier note wins an overlap). ok is true only when nothing was rejected.

@returns {{ok:boolean, errors:Array<{noteId?:string,key?:string,reason:string}>, pattern:object|null}}
*/
export function validatePattern(p) {
    const errors = [];
    if (!p || typeof p !== 'object') return { ok: false, errors: [{ reason: 'pattern is not an object' }], pattern: null };
    if (p.version !== NOTE_PATTERN_VERSION) errors.push({ reason: `unsupported pattern version ${p.version}` });
    if (!isInt(p.length) || p.length <= 0) errors.push({ reason: 'length must be a positive integer' });
    if (typeof p.loop !== 'boolean') errors.push({ reason: 'loop must be a boolean' });
    if (!Array.isArray(p.notes)) errors.push({ reason: 'notes must be an array' });
    if (errors.length) return { ok: false, errors, pattern: null };

    const rowDefaults = {};
    const rd = p.rowDefaults;
    if (rd != null && (typeof rd !== 'object' || Array.isArray(rd))) {
        errors.push({ reason: 'rowDefaults must be an object' });
    } else {
        for (const [key, colour] of Object.entries(rd ?? {})) {
            const keyOk = /^-?\d+,-?\d+$/.test(key);
            const r = keyOk ? validateColour(colour) : 'invalid row key';
            if (r) errors.push({ key, reason: `rowDefaults: ${r}` });
            else rowDefaults[key] = colour;
        }
    }

    const seen = new Set();
    const accepted = [];
    const lanes = new Map();
    for (const n of p.notes) {
        let reason = validateNote(n, p.length);
        if (!reason && seen.has(n.id)) reason = 'duplicate note id';
        if (!reason) {
            const key = cellKey(n.x, n.y);
            const lane = lanes.get(key) ?? [];
            if (lane.some(o => notesOverlap(o, n))) reason = 'overlaps another note in the same cell';
            else { lane.push(n); lanes.set(key, lane); }
        }
        if (reason) { errors.push({ noteId: n?.id, reason }); continue; }
        seen.add(n.id);
        accepted.push(n);
    }

    return {
        ok: errors.length === 0,
        errors,
        pattern: { version: p.version, length: p.length, loop: p.loop, rowDefaults, notes: accepted },
    };
}