// src/lib/aerolux/kinetic/noteImport.js
import { getDeviceGrid, localToCanvas } from './sampleDevice.js';
import { newNoteId } from './noteEdit.js';
import { NOTE_PATTERN_VERSION } from './nodes/generators/notePattern.js';
import { ZONE, LEGACY_EXTRA_ROW_NOTES } from '../midi-layout.js';

const ORIGIN_DEVICE = { position: { x: 0, y: 0 }, rotation: 0 };

function noteToCellMap() {
    const map = new Map();
    for (const c of getDeviceGrid()) {
        if (c.exportNote == null || c.zone === ZONE.CORNER || c.zone === ZONE.MODE) continue;
        if (!Number.isInteger(c.x) || !Number.isInteger(c.y)) continue;
        const p = localToCanvas(c, ORIGIN_DEVICE);
        const pos = { x: Math.round(p.x), y: Math.round(p.y) };
        map.set(c.exportNote, pos);
        if (c.zone === ZONE.BOTTOM) map.set(LEGACY_EXTRA_ROW_NOTES[c.x - 1], pos);
    }
    return map;
}

export function midiToPattern(clip, { timeDiv = 96, timeStretch = 1, transpose = 0 } = {}) {
    const cells = noteToCellMap();
    const ratio = (timeDiv / (clip.timeDiv || 96)) * (timeStretch || 1);
    const events = [...clip.noteOns].sort((a, b) => a.absTime - b.absTime); // multi-track merge
    const lastTick = events.length ? events[events.length - 1].absTime : 0;

    const open = new Map(); // noteNum -> {cell,start,vel}
    const spans = [];
    let dropped = 0;
    const close = (o, end) => {
        const s = Math.round(o.start * ratio), e = Math.round(end * ratio);
        if (e > s) spans.push({ ...o.cell, start: s, end: e, vel: o.vel });
    };

    for (const ev of events) {
        const cell = cells.get(ev.noteNum + transpose);
        if (!cell) { dropped++; continue; }
        const cur = open.get(ev.noteNum);
        if (ev.velocity === 0) {
            if (cur) { close(cur, ev.absTime); open.delete(ev.noteNum); }
            continue;
        }
        if (cur) {
            // extend the run while colour matches; close and start a new note when the palette colour changes
            if (cur.vel === ev.velocity) continue;
            close(cur, ev.absTime);
            open.delete(ev.noteNum);
        }
        open.set(ev.noteNum, { cell, start: ev.absTime, vel: ev.velocity });
    }
    for (const o of open.values()) close(o, Math.max(lastTick, o.start + 1));

    const bar = Math.max(1, timeDiv * 4);
    const maxEnd = spans.reduce((m, s) => Math.max(m, s.end), 1);
    const length = Math.ceil(maxEnd / bar) * bar;

    const notes = spans.map(s => ({
        id: newNoteId(), x: s.x, y: s.y, startTick: s.start,
        durationTicks: Math.min(s.end, length) - s.start,
        colour: { mode: 'palette', index: s.vel }, velocity: 1,
    }));
    return { pattern: { version: NOTE_PATTERN_VERSION, length, loop: false, rowDefaults: {}, notes }, dropped };
}
