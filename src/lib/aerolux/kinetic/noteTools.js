// src/lib/aerolux/kinetic/noteTools.js
// Power Tools: one-shot bulk pattern edits
// spatial/colour math mirrors the equivalent live nodes (colour/hueShift.js,
// transforms/rotate.js|scale.js|shift.js, temporal/clockScale.js|timeRemap.js)
import { rgb63ToHsl, hslToRgb63 } from './colourMath.js';
import { notesOverlap, validateColour } from './nodes/generators/notePattern.js';
import { newNoteId } from './noteEdit.js';

const fail = reason => ({ ok: false, reason });
const clamp01 = v => Math.max(0, Math.min(1, v));
const round = v => Math.round(v);

function targetIds(pattern, ids) {
    return ids?.length ? ids : pattern.notes.map(n => n.id);
}

function selectionCentre(notes) {
    if (!notes.length) return { x: 0, y: 0 };
    return {
        x: notes.reduce((s, n) => s + n.x, 0) / notes.length,
        y: notes.reduce((s, n) => s + n.y, 0) / notes.length,
    };
}

// applies `mapFn(note) -> patch|null|'skip'` to the targeted notes
function applyBulk(pattern, ids, mapFn) {
    const set = new Set(targetIds(pattern, ids));
    if (!set.size) return fail('nothing to affect');

    const untouched = pattern.notes.filter(n => !set.has(n.id));
    const kept = [];
    let affected = 0, skipped = 0;

    for (const n of pattern.notes) {
        if (!set.has(n.id)) continue;
        const patch = mapFn(n);
        if (patch === 'skip') { kept.push(n); skipped++; continue; }
        if (!patch) { kept.push(n); skipped++; continue; }

        const candidate = { ...n, ...patch };
        const start = round(candidate.startTick), dur = round(candidate.durationTicks);
        const x = round(candidate.x), y = round(candidate.y);
        const inBounds = start >= 0 && dur > 0 && start + dur <= pattern.length;
        const clashes = inBounds && [...untouched, ...kept].some(o =>
            o.id !== n.id && o.x === x && o.y === y && notesOverlap(o, { startTick: start, durationTicks: dur })
        );
        if (!inBounds || clashes) { kept.push(n); skipped++; continue; }

        kept.push({ ...candidate, x, y, startTick: start, durationTicks: dur });
        affected++;
    }

    if (!affected) return fail('every note was skipped');
    return { ok: true, pattern: { ...pattern, notes: [...untouched, ...kept] }, affected, skipped };
}

// colour –––––––––––––––––––––––––––––––––––––––––––––––––––––––––––

/**
    assigns a gradient colour to the targeted notes.
    'synced' just tags each note with the gradient colour
    'individual' replaces each origin note with a run of new notes
*/
export function assignGradient(pattern, ids, { gradientId, cycleMode = 'synced', cycleTicks = 96, stepTicks, gradients }) {
    if (cycleMode === 'individual') {
        if (!gradientId) return fail('gradientId required (initialise a gradient first)');
    } else {
        const colour = { mode: 'gradient', gradientId, cycleMode, cycleTicks };
        const err = validateColour(colour);
        if (err) return fail(err);
        return applyBulk(pattern, ids, () => ({ colour: { ...colour } }));
    }

    const grad = gradients?.get(gradientId);
    if (!grad?.length) return fail('gradient has no data to expand');

    const targets = new Set(targetIds(pattern, ids));
    const untouched = pattern.notes.filter(n => !targets.has(n.id));
    const kept = [...untouched];
    let affected = 0, skipped = 0;

    for (const n of pattern.notes) {
        if (!targets.has(n.id)) continue;
        // each origin note cycles through the gradient over its own duration
        const perStep = Math.max(1, Math.round(stepTicks ?? n.durationTicks));
        const run = [];
        let ok = true;
        for (let i = 0; i < grad.length; i++) {
            const start = n.startTick + i * perStep;
            const end = Math.min(pattern.length, start + perStep);
            if (start >= pattern.length || end <= start) break;
            const candidate = { x: n.x, y: n.y, startTick: start, durationTicks: end - start };
            const clashes = [...kept, ...run].some(o => o.id !== n.id && o.x === n.x && o.y === n.y && notesOverlap(o, candidate));
            if (clashes) { ok = false; break; }
            run.push({
                id: i === 0 ? n.id : newNoteId(), ...candidate,
                colour: { mode: 'palette', index: grad[i].velocity }, velocity: n.velocity,
            });
        }
        if (!ok || !run.length) { kept.push(n); skipped++; continue; }
        kept.push(...run);
        affected++;
    }

    if (!affected) return fail('every note was skipped');
    return { ok: true, pattern: { ...pattern, notes: kept }, affected, skipped };
}

export function assignFlatColour(pattern, ids, paletteIndex) {
    const colour = { mode: 'palette', index: paletteIndex };
    const err = validateColour(colour);
    if (err) return fail(err);
    return applyBulk(pattern, ids, () => ({ colour: { ...colour } }));
}

// bulk row-default setter; `rowKeys` defaults to every row touched by the selection
export function setRowDefaults(pattern, ids, rowKeys, colour) {
    if (colour) { const err = validateColour(colour); if (err) return fail(err); }
    const notes = pattern.notes.filter(n => targetIds(pattern, ids).includes(n.id));
    const keys = rowKeys?.length ? rowKeys : [...new Set(notes.map(n => `${n.x},${n.y}`))];
    if (!keys.length) return fail('no rows to set');
    const rowDefaults = { ...pattern.rowDefaults };
    for (const k of keys) { if (colour) rowDefaults[k] = { ...colour }; else delete rowDefaults[k]; }
    return { ok: true, pattern: { ...pattern, rowDefaults }, affected: keys.length, skipped: 0 };
}

// transforms –––––––––––––––––––––––––––––––––––––––––––––––––––––––

export function hueShift(pattern, ids, degrees, palette) {
    return applyBulk(pattern, ids, n => {
        if (n.colour?.mode !== 'palette') return 'skip';
        const idx = n.colour.index;
        const c = palette?.[idx];
        if (!c) return 'skip';
        const { h, s, l } = rgb63ToHsl(c.r, c.g, c.b);
        const newH = ((h + degrees / 360) % 1 + 1) % 1;
        const [r, g, b] = hslToRgb63(newH, s, l);
        const nearest = nearestPaletteIndex([r, g, b], palette);
        return nearest == null ? 'skip' : { colour: { mode: 'palette', index: nearest } };
    });
}

function nearestPaletteIndex(rgb, palette) {
    if (!palette?.length) return null;
    let best = null, bestDist = Infinity;
    for (const e of palette) {
        if (e.i === 0) continue;
        const d = (e.r - rgb[0]) ** 2 + (e.g - rgb[1]) ** 2 + (e.b - rgb[2]) ** 2;
        if (d < bestDist) { bestDist = d; best = e.i; }
    }
    return best;
}

function resolvePivot(mode, notes, pattern, custom) {
    if (mode === 'pattern') return { x: pattern.length ? 4.5 : 4.5, y: 4.5 };
    if (mode === 'custom' && custom) return custom;
    return selectionCentre(notes);
}

export function rotateNotes(pattern, ids, { degrees, pivotMode = 'selection', pivot: customPivot } = {}) {
    const notes = pattern.notes.filter(n => targetIds(pattern, ids).includes(n.id));
    const pivot = resolvePivot(pivotMode, notes, pattern, customPivot);
    const rad = degrees * Math.PI / 180;
    return applyBulk(pattern, ids, n => {
        const cx = n.x - pivot.x, cy = n.y - pivot.y;
        return {
            x: cx * Math.cos(rad) - cy * Math.sin(rad) + pivot.x,
            y: cx * Math.sin(rad) + cy * Math.cos(rad) + pivot.y,
        };
    });
}

export function mirrorNotes(pattern, ids, { axis = 'horizontal', pivotMode = 'selection', pivot: customPivot } = {}) {
    const notes = pattern.notes.filter(n => targetIds(pattern, ids).includes(n.id));
    if (!notes.length) return fail('nothing to affect');
    const pivot = resolvePivot(pivotMode, notes, pattern, customPivot);
    return applyBulk(pattern, ids, n =>
        axis === 'vertical' ? { y: 2 * pivot.y - n.y } : { x: 2 * pivot.x - n.x }
    );
}

export function scaleNotes(pattern, ids, { scale, pivotMode = 'selection', pivot: customPivot } = {}) {
    if (scale === 0) return fail('scale cannot be 0');
    const notes = pattern.notes.filter(n => targetIds(pattern, ids).includes(n.id));
    const pivot = resolvePivot(pivotMode, notes, pattern, customPivot);
    return applyBulk(pattern, ids, n => ({
        x: (n.x - pivot.x) * scale + pivot.x,
        y: (n.y - pivot.y) * scale + pivot.y,
    }));
}

export function shiftNotes(pattern, ids, { dx = 0, dy = 0 } = {}) {
    return applyBulk(pattern, ids, n => ({ x: n.x + dx, y: n.y + dy }));
}

export function transpose(pattern, ids, rows) {
    return shiftNotes(pattern, ids, { dx: 0, dy: rows });
}

export function setNoteLength(pattern, ids, durationTicks) {
    if (!(durationTicks > 0)) return fail('duration must be > 0');
    return applyBulk(pattern, ids, () => ({ durationTicks }));
}

export function nudgeLength(pattern, ids, deltaTicks) {
    return applyBulk(pattern, ids, n => ({ durationTicks: Math.max(1, n.durationTicks + deltaTicks) }));
}

// extends each targeted note to meet the next note in its own lane (or pattern end)
export function legato(pattern, ids) {
    const targets = new Set(targetIds(pattern, ids));
    const byLane = new Map();
    for (const n of pattern.notes) {
        const key = `${n.x},${n.y}`;
        (byLane.get(key) ?? byLane.set(key, []).get(key)).push(n);
    }
    for (const lane of byLane.values()) lane.sort((a, b) => a.startTick - b.startTick);

    return applyBulk(pattern, ids, n => {
        if (!targets.has(n.id)) return 'skip';
        const lane = byLane.get(`${n.x},${n.y}`) ?? [];
        const next = lane.find(o => o.startTick > n.startTick);
        const end = next ? next.startTick : pattern.length;
        return end > n.startTick ? { durationTicks: end - n.startTick } : 'skip';
    });
}

export function setHoldUntilNext(pattern, ids, value) {
    return applyBulk(pattern, ids, () => ({ holdUntilNext: !!value }));
}

export function setLegatoBlend(pattern, ids, opts) {
    return applyBulk(pattern, ids, () => ({
        ...(opts.blendTicks != null ? { blendTicks: opts.blendTicks } : {}),
        ...(opts.blendMode != null ? { blendMode: opts.blendMode } : {}),
    }));
}

function clockAnchor(mode, notes) {
    if (mode === 'zero') return 0;
    if (mode === 'centre') {
        const start = Math.min(...notes.map(n => n.startTick));
        const end = Math.max(...notes.map(n => n.startTick + n.durationTicks));
        return (start + end) / 2;
    }
    return Math.min(...notes.map(n => n.startTick)); // 'earliest', default
}

export function clockScale(pattern, ids, { factor, anchorMode = 'earliest' } = {}) {
    if (!(factor > 0)) return fail('factor must be > 0');
    const notes = pattern.notes.filter(n => targetIds(pattern, ids).includes(n.id));
    if (!notes.length) return fail('nothing to affect');
    const anchor = clockAnchor(anchorMode, notes);
    return applyBulk(pattern, ids, n => ({
        startTick: anchor + (n.startTick - anchor) * factor,
        durationTicks: n.durationTicks * factor,
    }));
}

function easeCurve(type, p, pinchAmount) {
    switch (type) {
        case 'easeIn': return p * p;
        case 'easeOut': return 1 - (1 - p) * (1 - p);
        case 'easeInOut': return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        case 'pinch': return p + pinchAmount * Math.sin(2 * Math.PI * p) * 0.15;
        default: return p;
    }
}

export function timeRemap(pattern, ids, { curveType = 'linear', pinchAmount = 0.5, span = 'pattern' } = {}) {
    const notes = pattern.notes.filter(n => targetIds(pattern, ids).includes(n.id));
    if (!notes.length) return fail('nothing to affect');
    const winStart = span === 'selection' ? Math.min(...notes.map(n => n.startTick)) : 0;
    const winEnd = span === 'selection' ? Math.max(...notes.map(n => n.startTick + n.durationTicks)) : pattern.length;
    const winLen = winEnd - winStart || 1;
    const remap = t => winStart + easeCurve(curveType, Math.max(0, Math.min(1, (t - winStart) / winLen)), pinchAmount) * winLen;

    return applyBulk(pattern, ids, n => {
        const newStart = remap(n.startTick);
        const newEnd = remap(n.startTick + n.durationTicks);
        return { startTick: newStart, durationTicks: newEnd - newStart };
    });
}

// other bulk tools –––––––––––––––––––––––––––––––––––––––––––––––––

export function humanizeVelocity(pattern, ids, range) {
    return applyBulk(pattern, ids, n => ({ velocity: clamp01(n.velocity + (Math.random() * 2 - 1) * range) }));
}

export function distributeEvenly(pattern, ids) {
    const notes = pattern.notes.filter(n => targetIds(pattern, ids).includes(n.id)).sort((a, b) => a.startTick - b.startTick);
    if (notes.length < 3) return fail('need at least 3 notes');
    const first = notes[0].startTick, last = notes[notes.length - 1].startTick;
    const step = (last - first) / (notes.length - 1);
    const newStart = new Map(notes.map((n, i) => [n.id, Math.round(first + step * i)]));
    return applyBulk(pattern, ids, n => ({ startTick: newStart.get(n.id) }));
}

export function reverseInTime(pattern, ids) {
    const notes = pattern.notes.filter(n => targetIds(pattern, ids).includes(n.id));
    if (!notes.length) return fail('nothing to affect');
    const spanStart = Math.min(...notes.map(n => n.startTick));
    const spanEnd = Math.max(...notes.map(n => n.startTick + n.durationTicks));
    return applyBulk(pattern, ids, n => ({ startTick: spanEnd - ((n.startTick + n.durationTicks) - spanStart) }));
}