// src/lib/aerolux/kinetic/noteEdit.js
// immutable pattern operations. every op returns {ok, pattern, ...} or {ok:false, reason}
import { notesOverlap } from './nodes/generators/notePattern.js';

export const GRID_OPTIONS = [
    { id: 'auto', label: 'Auto' }, { id: 'none', label: 'Off' }, { id: 'tick', label: 'Tick (1)' },
    { id: 'sixteenth', label: '1/16 beat' }, { id: 'eighth', label: '1/8 beat' }, { id: 'quarter', label: '1/4 beat' },
    { id: 'half', label: '1/2 beat' }, { id: 'beat', label: 'Beat' }, { id: 'bar', label: 'Bar (4 beats)' },
];

// grid step in ticks, or null when the grid is off
export function gridInterval(mode, beat, pxPerTick) {
    const b = Math.max(1, beat);
    const r = v => Math.max(1, Math.round(v));
    switch (mode) {
        case 'none': return null;
        case 'auto': {
            const target = Math.sqrt(12 * 40);
            let best = 1, diff = Infinity;
            for (const s of [1, b / 16, b / 8, b / 4, b / 2, b, b * 4, b * 16].map(r)) {
                const d = Math.abs(Math.log(s * pxPerTick / target));
                if (d < diff) { diff = d; best = s; }
            }
            return best;
        }
        case 'sixteenth': return r(b / 16);
        case 'eighth': return r(b / 8);
        case 'quarter': return r(b / 4);
        case 'half': return r(b / 2);
        case 'beat': return b;
        case 'bar': return b * 4;
        default: return 1;
    }
}

export function snapTick(t, interval, bypass = false) {
    const i = interval ?? 1;
    return Math.max(0, Math.round(bypass ? t : Math.round(t / i) * i));
}

export function newNoteId() {
    const c = globalThis.crypto;
    return `n_${c?.randomUUID ? c.randomUUID().slice(0, 12) : Math.random().toString(36).slice(2, 14)}`;
}

const fail = reason => ({ ok: false, reason });
const cloneColour = c => (c ? { ...c } : null);
const withNotes = (p, notes) => ({ ...p, notes });

// clamps a candidate's duration against the pattern end and the next note in its lane
function fit(notes, c, length, ignore = new Set()) {
    if (!Number.isInteger(c.x) || !Number.isInteger(c.y)) return fail('cell must be an integer');
    const start = Math.round(c.startTick);
    if (start < 0 || start >= length) return fail('outside the pattern');
    let end = Math.min(length, start + Math.max(1, Math.round(c.durationTicks)));
    for (const o of notes) {
        if (o.x !== c.x || o.y !== c.y || ignore.has(o.id)) continue;
        if (o.startTick <= start && start < o.startTick + o.durationTicks) return fail('cell occupied');
        if (o.startTick > start) end = Math.min(end, o.startTick);
    }
    return end > start ? { ok: true, startTick: start, durationTicks: end - start } : fail('no room');
}

export function addNote(pattern, { x, y, startTick, durationTicks, colour = null, velocity = 1 }) {
    const f = fit(pattern.notes, { x, y, startTick, durationTicks }, pattern.length);
    if (!f.ok) return f;
    const note = {
        id: newNoteId(), x, y, startTick: f.startTick, durationTicks: f.durationTicks,
        colour: cloneColour(colour), velocity: Math.max(0, Math.min(1, velocity)),
    };
    return { ok: true, pattern: withNotes(pattern, [...pattern.notes, note]), note };
}

export function resizeNote(pattern, id, durationTicks) {
    const n = pattern.notes.find(o => o.id === id);
    if (!n) return fail('note not found');
    const f = fit(pattern.notes, { ...n, durationTicks }, pattern.length, new Set([id]));
    if (!f.ok) return f;
    return { ok: true, pattern: withNotes(pattern, pattern.notes.map(o => (o.id === id ? { ...o, durationTicks: f.durationTicks } : o))) };
}

/** translates (or, with dupe, copies) notes; all-or-nothing */
export function moveNotes(pattern, ids, { dTick = 0, dx = 0, dy = 0 } = {}, dupe = false) {
    const set = new Set(ids);
    const src = pattern.notes.filter(n => set.has(n.id));
    if (!src.length) return fail('nothing selected');
    const moved = src.map(n => ({
        ...n, id: dupe ? newNoteId() : n.id, colour: cloneColour(n.colour),
        x: n.x + dx, y: n.y + dy, startTick: n.startTick + dTick,
    }));
    for (const m of moved) {
        if (m.startTick < 0 || m.startTick >= pattern.length || m.startTick + m.durationTicks > pattern.length) return fail('outside the pattern');
    }
    const staying = dupe ? pattern.notes : pattern.notes.filter(n => !set.has(n.id));
    const others = [...staying, ...moved];
    for (const m of moved) {
        if (others.some(o => o !== m && o.x === m.x && o.y === m.y && notesOverlap(o, m))) return fail('would overlap another note');
    }
    const notes = dupe ? [...pattern.notes, ...moved] : pattern.notes.map(n => moved.find(m => m.id === n.id) ?? n);
    return { ok: true, pattern: withNotes(pattern, notes), ids: moved.map(m => m.id) };
}

export function deleteNotes(pattern, ids) {
    const set = new Set(ids);
    return { ok: true, pattern: withNotes(pattern, pattern.notes.filter(n => !set.has(n.id))) };
}

export function setNoteColour(pattern, ids, colour) {
    const set = new Set(ids);
    return { ok: true, pattern: withNotes(pattern, pattern.notes.map(n => (set.has(n.id) ? { ...n, colour: cloneColour(colour) } : n))) };
}

export function setRowDefault(pattern, key, colour) {
    const rowDefaults = { ...pattern.rowDefaults };
    if (colour) rowDefaults[key] = { ...colour }; else delete rowDefaults[key];
    return { ok: true, pattern: { ...pattern, rowDefaults } };
}

export function setLoop(pattern, loop) {
    return { ok: true, pattern: { ...pattern, loop: !!loop } };
}

export const minPatternLength = pattern => pattern.notes.reduce((m, n) => Math.max(m, n.startTick + 1), 1);

// shortens/extends; notes running past the new end are clamped
export function setLength(pattern, length) {
    const len = Math.round(length);
    if (!(len >= minPatternLength(pattern))) return fail('a note starts after the new length');
    const notes = pattern.notes.map(n => (n.startTick + n.durationTicks > len ? { ...n, durationTicks: len - n.startTick } : n));
    return { ok: true, pattern: { ...pattern, length: len, notes } };
}

export function copyNotes(pattern, ids) {
    const set = new Set(ids);
    return pattern.notes.filter(n => set.has(n.id)).map(({ x, y, startTick, durationTicks, colour, velocity }) => ({
        x, y, startTick, durationTicks, colour: cloneColour(colour), velocity,
    }));
}

// pastes with the earliest note landing on anchorTick; invalid placements are skipped
export function pasteNotes(pattern, clip, anchorTick) {
    const sorted = [...clip].sort((a, b) => a.startTick - b.startTick);
    if (!sorted.length) return fail('clipboard is empty');
    const base = sorted[0].startTick;
    let p = pattern, skipped = 0;
    const ids = [];
    for (const c of sorted) {
        const r = addNote(p, { ...c, startTick: anchorTick + (c.startTick - base) });
        if (r.ok) { p = r.pattern; ids.push(r.note.id); } else skipped++;
    }
    return ids.length ? { ok: true, pattern: p, ids, skipped } : fail('no room to paste');
}

// commits a chord: every cell gets the same start; cells with no valid interval are skipped
export function addChord(pattern, cells, startTick, durationTicks) {
    let p = pattern, skipped = 0, reason = null;
    const ids = [];
    for (const c of cells) {
        const r = addNote(p, { x: c.x, y: c.y, startTick, durationTicks });
        if (r.ok) { p = r.pattern; ids.push(r.note.id); } else { skipped++; reason ??= r.reason; }
    }
    return ids.length ? { ok: true, pattern: p, ids, skipped } : fail(reason ?? 'nothing to add');
}

/**
 * step-sequencer toggle: commits a chord the same way addChord does, except a cell
 * that already has a note starting exactly at 'startTick' is treated as "already on"
 * and gets removed
 */
export function toggleChordStep(pattern, cells, startTick, durationTicks) {
    let p = pattern, added = 0, removed = 0, skipped = 0, reason = null;
    const addedIds = [], removedIds = [];
    for (const c of cells) {
        const existing = p.notes.find(n => n.x === c.x && n.y === c.y && n.startTick === startTick);
        if (existing) {
            p = deleteNotes(p, [existing.id]).pattern;
            removedIds.push(existing.id);
            removed++;
            continue;
        }
        const r = addNote(p, { x: c.x, y: c.y, startTick, durationTicks });
        if (r.ok) { p = r.pattern; addedIds.push(r.note.id); added++; }
        else { skipped++; reason ??= r.reason; }
    }
    if (!added && !removed) return fail(reason ?? 'nothing to toggle');
    return { ok: true, pattern: p, ids: addedIds, removedIds, added, removed, skipped };
}

// adds notes that each carry their own duration; invalid ones are skipped
export function addNotes(pattern, specs) {
    let p = pattern, skipped = 0, reason = null;
    const ids = [];
    for (const s of specs) {
        const r = addNote(p, s);
        if (r.ok) { p = r.pattern; ids.push(r.note.id); } else { skipped++; reason ??= r.reason; }
    }
    return ids.length ? { ok: true, pattern: p, ids, skipped } : fail(reason ?? 'nothing to add');
}

// legato helpers

export function setHoldUntilNext(pattern, ids, value) {
    const set = new Set(ids);
    return { ok: true, pattern: withNotes(pattern, pattern.notes.map(n => (set.has(n.id) ? { ...n, holdUntilNext: !!value } : n))) };
}

export function setLegatoBlend(pattern, ids, { blendTicks, blendMode } = {}) {
    const set = new Set(ids);
    return {
        ok: true,
        pattern: withNotes(pattern, pattern.notes.map(n => set.has(n.id)
            ? { ...n, ...(blendTicks != null ? { blendTicks } : {}), ...(blendMode != null ? { blendMode } : {}) }
            : n)),
    };
}