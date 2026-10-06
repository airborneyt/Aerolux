// src/lib/aerolux/kinetic/noteImport.js
// MIDI clip -> note pattern. replaces clipImport's field adapter: a clip is
// just a pattern authored elsewhere.
import { getDeviceGrid, localToCanvas } from './sampleDevice.js';
import { newNoteId } from './noteEdit.js';
import { NOTE_PATTERN_VERSION } from './nodes/generators/notePattern.js';
import { ZONE } from '../midi-layout.js';

const ORIGIN_DEVICE = { position: { x: 0, y: 0 }, rotation: 0 };

// exportNote -> canvas cell for a device at the origin, unrotated (the same
// assumption clipImport always made). mode is skipped so note 27 -> logo.
function noteToCellMap() {
    const map = new Map();
    for (const c of getDeviceGrid()) {
        if (c.exportNote == null || c.zone === ZONE.CORNER || c.zone === ZONE.MODE) continue;
        if (!Number.isInteger(c.x) || !Number.isInteger(c.y)) continue;
        const p = localToCanvas(c, ORIGIN_DEVICE);
        map.set(c.exportNote, { x: Math.round(p.x), y: Math.round(p.y) });
    }
    return map;
}

/**
 * @param {{noteOns:Array<{absTime,noteNum,velocity}>, timeDiv:number}} clip  from parseClipFile
 * @param {{timeDiv?:number, timeStretch?:number, transpose?:number}} [opts]
 *   timeDiv = target PPQ. pass clip.timeDiv for 1:1 ticks (legacy behaviour).
 * @returns {{pattern:object, dropped:number}}  dropped = events with no addressable cell
 */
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
        if (cur) { close(cur, ev.absTime); open.delete(ev.noteNum); } // off, or retrigger
        if (ev.velocity > 0) open.set(ev.noteNum, { cell, start: ev.absTime, vel: ev.velocity });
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