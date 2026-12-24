// src/lib/aerolux/kinetic/noteRecord.js
import { snapTick } from './noteEdit.js';

export const CHORD_WINDOW_MS = 80;

export function createRecorder({ windowMs = CHORD_WINDOW_MS } = {}) {
    const open = new Map();
    let finished = [];
    let chordStart = null, chordAt = -Infinity;

    const close = (key, tick, interval) => {
        const n = open.get(key);
        if (!n) return;
        open.delete(key);
        const end = Math.max(n.startTick + (interval ?? 1), snapTick(tick, interval));
        finished.push({ x: n.x, y: n.y, startTick: n.startTick, durationTicks: end - n.startTick, velocity: n.velocity ?? 1 });
    };

    return {
        // pads pressed within windowMs of a chord's first press share its quantised start
        press(key, cell, tick, interval, now, velocity = 1) {
            if (open.has(key)) return null;
            if (chordStart == null || now - chordAt > windowMs) { chordStart = snapTick(tick, interval); chordAt = now; }
            const v = Number(velocity);
            const n = { x: cell.x, y: cell.y, startTick: chordStart, velocity: Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1 };
            open.set(key, n);
            return n;
        },
        release(key, tick, interval) { close(key, tick, interval); },
        releaseAll(tick, interval) { for (const key of [...open.keys()]) close(key, tick, interval); },
        cancel(key) { open.delete(key); },
        has: key => open.has(key),
        openNotes: () => [...open.values()],
        openCount: () => open.size,
        // completed notes, once every pad in the gesture is up
        drain() {
            if (open.size) return [];
            const out = finished;
            finished = [];
            chordStart = null;
            return out;
        },
    };
}