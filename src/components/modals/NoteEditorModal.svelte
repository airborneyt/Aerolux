<!-- src/components/modals/NoteEditorModal.svelte -->
<script module>
    let clipboard = null;
</script>

<script>
import { kinetic, availableGradients, currentInstances, seekTo, setNotePattern, undoKinetic, redoKinetic } from '../../stores/kinetic.svelte.js';
import { noteEditor, closeNoteEditor } from '../../stores/kineticUiSignals.svelte.js';
import { editor } from '../../stores/velocity.svelte.js';
import { toHex } from '../../lib/aerolux/palette.js';
import { showToast } from '../../lib/aerolux/toast.js';
import { validatePattern, defaultNotePattern } from '../../lib/aerolux/kinetic/nodes/generators/notePattern.js';
import { buildRows, buildLayout } from '../../lib/aerolux/kinetic/noteRows.js';
import { createRecorder } from '../../lib/aerolux/kinetic/noteRecord.js';
import * as E from '../../lib/aerolux/kinetic/noteEdit.js';
import { createNoteField, resolvePatternTime } from '../../lib/aerolux/kinetic/nodes/generators/noteNode.js';
import { sampleDeviceFrame, getDeviceGrid, localToCanvas } from '../../lib/aerolux/kinetic/sampleDevice.js';
import { kineticPreview } from '../../stores/kineticPreview.svelte.js';
import NoteMirror from '../studio/NoteMirror.svelte';
import PowerToolsPanel from '../studio/PowerToolsPanel.svelte';
import { convertBakeToNote } from '../../stores/kinetic.svelte.js';
import { bakeCacheToPattern } from '../../lib/aerolux/kinetic/bake.js';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { readFile } from '@tauri-apps/plugin-fs';
import { parseClipFile } from '../../lib/aerolux/kinetic/clipImport.js';
import { midiToPattern } from '../../lib/aerolux/kinetic/noteImport.js';

const LABEL_W = 100, RULER_H = 20, EXTRA_PX = 160, EDGE_PX = 6, DRAG_PX = 3;

let pxPerTick = $state(0.5);
let originTick = $state(0);
let rollWidth = $state(0);
let rollEl = $state(null);
let zoomEaseFrame = 0;
let mapDrag = false;
let rowH = $state(18);
let gridMode = $state('auto');
let selected = $state(new Set());
let draft = $state(null);
let boxRect = $state(null);
let pop = $state(null);
let svgEl = $state(null);
let viewSource = $state('graph');
let pressed = $state(new Map());
let stepWorkflow = $state('advance');
let held = new Set();
let chord = null;
let recordArmed = $state(false);
let recView = $state([]);
let deviceFilter = $state(null);
let toolsOpen = $state(false);
let collapsed = $state(new Set());
let muted = $state(new Set());
let solo = $state(new Set());
const rec = createRecorder();
const recPads = new Map();

const instance = $derived.by(() => {
    if (!noteEditor.open) return null;
    const n = currentInstances().find(n => n.instanceId === noteEditor.instanceId) ?? null;
    if (!n) return null;
    if (n.nodeId === 'composite') return n.baked && n.bakedCache ? n : null;
    return n;
});
const bakeMode = $derived(instance?.nodeId === 'composite');
const bakeConversion = $derived(bakeMode ? bakeCacheToPattern(instance.bakedCache, editor.palette) : null);
const validated = $derived(
    bakeMode ? validatePattern(bakeConversion.pattern)
    : instance ? validatePattern(instance.params.pattern) : null
);
const pattern = $derived(validated?.pattern ?? defaultNotePattern());
const rejected = $derived(validated?.errors.length ?? 0);
const view = $derived(draft?.pattern ?? pattern);
const enabledDevices = $derived(kinetic.devices.filter(d => d.enabled));
const activeFilter = $derived(enabledDevices.some(d => d.id === deviceFilter) ? deviceFilter : null);
const rows = $derived(buildRows(kinetic.devices, pattern.notes, activeFilter));
const layout = $derived(buildLayout(rows, kinetic.devices, collapsed));
const rowIndex = $derived(new Map(layout.flatMap((e, i) => (e.type === 'row' ? [[e.row.key, i]] : []))));
const patTime = $derived(resolvePatternTime(kinetic.transport.playheadTick, view));
const audible = key => (solo.size ? solo.has(key) : !muted.has(key));
const liveSel = $derived(new Set(pattern.notes.filter(n => selected.has(n.id) || draft?.ids?.includes(n.id)).map(n => n.id)));

const beat = $derived(Math.max(1, kinetic.transport.timeDiv || 96));
const interval = $derived(E.gridInterval(gridMode, beat, pxPerTick));
const totalW = $derived(Math.max(1, rollWidth - LABEL_W));
const bodyH = $derived(layout.length * rowH);

const gridLines = $derived.by(() => {
    const minor = interval ?? beat;
    const step = minor * pxPerTick >= 4 ? minor : beat * pxPerTick >= 4 ? beat : beat * 4;
    const lines = [];
    const start = Math.floor(originTick / step) * step;
    const end = originTick + totalW / pxPerTick;
    for (let t = Math.max(0, start), count = 0; t <= end && count < 500; t += step, count++) lines.push({ t, tier: t % (beat * 4) === 0 ? 'bar' : t % beat === 0 ? 'beat' : 'minor' });
    return lines;
});

const swatchGrid = $derived.by(() => {
    const grid = [];
    for (let r = 0; r < 8; r++) {
        for (let col = 0; col < 16; col++) {
            const idx = Math.floor(col / 4) * 32 + (7 - r) * 4 + (col % 4);
            const c = editor.palette[idx];
            grid.push({ idx, hex: c ? toHex(c.r, c.g, c.b) : '#000' });
        }
    }
    return grid;
});

function hexFor(c) {
    const p = c?.mode === 'palette' ? editor.palette[c.index] : null;
    return p ? toHex(p.r, p.g, p.b) : null;
}
function colourFor(note) {
    const c = note.colour ?? view.rowDefaults[`${note.x},${note.y}`] ?? instance?.params.defaultColour;
    return hexFor(c) ?? 'var(--color-accent)';
}

// mirror ––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––
const mirrorFrames = $derived.by(() => {
    if (viewSource === 'graph' || !instance) return kineticPreview.framesByDevice;
    const heard = { ...pattern, notes: pattern.notes.filter(n => audible(`${n.x},${n.y}`)) };
    const field = createNoteField({ ...instance.params, pattern: heard }, { palette: editor.palette, devices: kinetic.devices, gradients: availableGradients.map });
    const grid = getDeviceGrid();
    const t = kinetic.transport.playheadTick;
    const frames = new Map();
    for (const d of kinetic.devices) if (d.enabled) frames.set(d.id, sampleDeviceFrame(d, grid, field, t));
    return frames;
});

// step input (paused only): pads held together form one chord that shares a start tick.
// the chord commits, as one undo step, when the last held pad is released.
const padKey = (d, sx) => `${d.id}:${sx}`;

function syncPressed() {
    const m = new Map();
    for (const p of [...(chord?.pads.values() ?? []), ...recPads.values()]) {
        m.set(p.deviceId, new Set([...(m.get(p.deviceId) ?? []), p.sysexPad]));
    }
    pressed = m;
}

function cellFor(device, sysexPad) {
    const cell = getDeviceGrid().find(c => c.sysexPad === sysexPad && c.zone !== 'corner' && Number.isInteger(c.x) && Number.isInteger(c.y));
    if (!cell) return null;
    const p = localToCanvas(cell, device);
    return { x: Math.round(p.x), y: Math.round(p.y) };
}

// record-arm: while playing, every pad opens a quantised note that closes when that pad is released;
// the whole gesture commits as one undo step once every pad is up
function finishRecording() {
    if (rec.openCount()) return;
    const notes = rec.drain();
    if (!notes.length) return;
    const res = E.addNotes(pattern, notes);
    if (!commit(res)) return;
    selected = new Set(res.ids);
    if (res.skipped) showToast(`Recorded ${res.ids.length}, skipped ${res.skipped}`, 'info', 2200);
}

function syncRec() {
    recView = rec.openNotes().map(n => ({ ...n }));
    syncPressed();
}

function onPadPress(device, sysexPad) {
    if (!instance) return;
    const key = padKey(device, sysexPad);
    const cell = cellFor(device, sysexPad);
    if (!cell) return;

    if (kinetic.transport.playing) {
        const tick = resolvePatternTime(kinetic.transport.playheadTick, pattern);
        if (!recordArmed || tick == null) return;
        if (rec.press(key, cell, tick, interval, performance.now())) {
            recPads.set(key, { deviceId: device.id, sysexPad });
            syncRec();
        }
        return;
    }

    if (held.has(key)) return;
    chord ??= { start: E.snapTick(kinetic.transport.playheadTick, interval), pads: new Map() };
    held.add(key);
    chord.pads.set(key, { deviceId: device.id, sysexPad, ...cell });
    syncPressed();
}

// a shift-latched pad toggled back off: drop it instead of committing it
function onPadCancel(device, sysexPad) {
    const key = padKey(device, sysexPad);
    if (rec.has(key)) {
        rec.cancel(key);
        recPads.delete(key);
        syncRec();
        finishRecording();
        return;
    }
    held.delete(key);
    chord?.pads.delete(key);
    if (chord && !chord.pads.size) chord = null;
    syncPressed();
}

function onPadRelease(device, sysexPad) {
    const key = padKey(device, sysexPad);
    if (rec.has(key)) {
        rec.release(key, resolvePatternTime(kinetic.transport.playheadTick, pattern) ?? pattern.length, interval);
        recPads.delete(key);
        syncRec();
        finishRecording();
        return;
    }
    if (!held.delete(key) || held.size || !chord) return;
    const c = chord;
    chord = null;
    syncPressed();
    const cells = new Map();
    for (const p of c.pads.values()) cells.set(`${p.x},${p.y}`, { x: p.x, y: p.y });
    const step = interval ?? 1;
    // step-sequencer toggle: a pad already lit at this exact slot turns OFF instead of
    // stacking another note on top of it; only genuinely-new pads turn on.
    const res = E.toggleChordStep(pattern, [...cells.values()], c.start, step);
    if (!commit(res)) return;
    selected = new Set(res.ids);
    const parts = [];
    if (res.added)   parts.push(`${res.added} on`);
    if (res.removed) parts.push(`${res.removed} off`);
    if (res.skipped) parts.push(`${res.skipped} skipped`);
    if (parts.length > 1 || res.skipped) showToast(parts.join(', '), 'info', 1800);
    if (stepWorkflow === 'advance') seekTo(c.start + step);
}

// stopping playback closes any still-open recorded notes
$effect(() => {
    if (kinetic.transport.playing || !rec.openCount()) return;
    rec.releaseAll(resolvePatternTime(kinetic.transport.playheadTick, pattern) ?? pattern.length, interval);
    recPads.clear();
    syncRec();
    finishRecording();
});

function toggleIn(setName, key) {
    const next = new Set(setName === 'muted' ? muted : solo);
    next.has(key) ? next.delete(key) : next.add(key);
    if (setName === 'muted') muted = next; else solo = next;
}
function toggleGroup(id) {
    const next = new Set(collapsed);
    next.has(id) ? next.delete(id) : next.add(id);
    collapsed = next;
}

$effect(() => {
    if (!noteEditor.open) {
        held.clear(); chord = null; recordArmed = false;
        rec.releaseAll(0, 1); rec.drain(); recPads.clear();
        recView = []; pressed = new Map();
    }
});

// commit –––––––––––––––––––––––––––––––––––––––––––––––––––––––––––
function commit(res) {
    if (!res.ok) { showToast(`Can't do that: ${res.reason}`, 'info', 1800); return false; }
    if (bakeMode) {
        const ok = window.confirm(
            'Editing a bake will discard the bake and convert it into a Note node.\n' +
            'Any inputs wired into the original composite will be disconnected.\n\nContinue?'
        );
        if (!ok) return false;
        const out = convertBakeToNote(instance.instanceId, res.pattern);
        if (!out.ok) { showToast(`Convert failed: ${out.reason}`, 'error'); return false; }
        showToast('Bake converted to a Note node', 'success', 2500);
        return true;
    }
    setNotePattern(instance.instanceId, res.pattern);
    return true;
}

function onToolResult(res) {
    if (!res.ok) { showToast(`${res.label}: ${res.reason}`, 'info', 2500); return; }
    if (!commit({ ok: true, pattern: res.pattern })) return;
    selected = new Set(res.ids?.length ? res.ids : res.pattern.notes.map(n => n.id));
    const skippedMsg = res.skipped ? `, ${res.skipped} skipped` : '';
    showToast(`${res.label}: ${res.affected} note${res.affected === 1 ? '' : 's'} affected${skippedMsg}`, 'success', 3000);
}

// pointer helpers ––––––––––––––––––––––––––––––––––––––––––––––––––
function point(e) {
    const r = svgEl.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
}
const rowAt = y => Math.max(0, Math.min(layout.length - 1, Math.floor(y / rowH)));
const bypass = e => e.metaKey || e.ctrlKey;

let drag = null;
function startDrag(d) {
    drag = d;
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', onDragUp);
}

function onDragMove(e) {
    if (!drag) return;
    const p = point(e);
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < DRAG_PX) return;
    drag.moved = true;

    if (drag.kind === 'move') {
        const start = E.snapTick(drag.origStart + (e.clientX - drag.sx) / pxPerTick, interval, bypass(e));
        const to = Math.max(0, Math.min(layout.length - 1, drag.rowIdx + Math.round((e.clientY - drag.sy) / rowH)));
        const from = layout[drag.rowIdx]?.row, target = layout[to]?.row;
        if (!from || !target) return;
        const res = E.moveNotes(drag.base, drag.ids, {
            dTick: start - drag.origStart, dx: target.x - from.x, dy: target.y - from.y,
        }, drag.dupe);
        if (res.ok) draft = { pattern: res.pattern, ids: res.ids };
    } else if (drag.kind === 'resize') {
        const end = E.snapTick(originTick + p.x / pxPerTick, interval, bypass(e));
        const res = E.resizeNote(drag.base, drag.ids[0], end - drag.origStart);
        if (res.ok) draft = { pattern: res.pattern, ids: drag.ids };
    } else if (drag.kind === 'draw') {
        const step = interval ?? 1;
        const end = Math.max(drag.start + step, E.snapTick(originTick + p.x / pxPerTick, interval, bypass(e)));
        const res = E.addNote(drag.base, { x: drag.row.x, y: drag.row.y, startTick: drag.start, durationTicks: end - drag.start });
        if (res.ok) draft = { pattern: res.pattern, ids: [res.note.id] };
    } else if (drag.kind === 'length') {
        const res = E.setLength(drag.base, Math.max(E.minPatternLength(drag.base), E.snapTick(originTick + p.x / pxPerTick, interval, bypass(e))));
        if (res.ok) draft = { pattern: res.pattern, ids: null };
    } else if (drag.kind === 'box') {
        boxRect = { x0: drag.p0.x, y0: drag.p0.y, x1: p.x, y1: p.y };
    }
}

function onDragUp(e) {
    window.removeEventListener('pointermove', onDragMove);
    window.removeEventListener('pointerup', onDragUp);
    const d = drag;
    drag = null;
    if (!d) return;

    if (d.kind === 'box') {
        if (boxRect) {
            const x0 = Math.min(boxRect.x0, boxRect.x1), x1 = Math.max(boxRect.x0, boxRect.x1);
            const y0 = Math.min(boxRect.y0, boxRect.y1), y1 = Math.max(boxRect.y0, boxRect.y1);
            const next = new Set(selected);
            for (const n of pattern.notes) {
                const i = rowIndex.get(`${n.x},${n.y}`);
                if (i == null) continue;
                const nx = (n.startTick - originTick) * pxPerTick, nw = n.durationTicks * pxPerTick, ny = i * rowH;
                if (nx < x1 && nx + nw > x0 && ny < y1 && ny + rowH > y0) next.add(n.id);
            }
            selected = next;
        }
        boxRect = null;
        return;
    }

    if (d.kind === 'draw' && !d.moved) {
        const res = E.addNote(d.base, { x: d.row.x, y: d.row.y, startTick: d.start, durationTicks: interval ?? 1 });
        if (res.ok) draft = { pattern: res.pattern, ids: [res.note.id] };
    }

    if (draft) {
        const ids = draft.ids;
        if (commit({ ok: true, pattern: draft.pattern }) && ids) selected = new Set(ids);
    }
    draft = null;
}

function onNoteDown(e, note) {
    e.stopPropagation();
    if (e.button !== 0) return;
    if (e.detail > 1) return;
    if (e.shiftKey || e.metaKey || e.ctrlKey) { toggleSel(note.id); return; }
    const p = point(e);
    const w = note.durationTicks * pxPerTick;
    const resize = w > EDGE_PX * 2 && p.x >= (note.startTick - originTick) * pxPerTick + w - EDGE_PX;
    const ids = !resize && selected.has(note.id) ? [...selected] : [note.id];
    if (!selected.has(note.id) || resize) selected = new Set([note.id]);
    startDrag({
        kind: resize ? 'resize' : 'move', base: pattern, ids, sx: e.clientX, sy: e.clientY, moved: false,
        origStart: note.startTick, rowIdx: rowIndex.get(`${note.x},${note.y}`) ?? 0, dupe: e.altKey && !resize,
    });
}

function onSvgDown(e) {
    if (e.button !== 0 || !layout.length) return;
    pop = null;
    const p = point(e);
    if (e.shiftKey) { startDrag({ kind: 'box', p0: p, sx: e.clientX, sy: e.clientY, moved: false }); return; }
    selected = new Set();
    const tick = originTick + p.x / pxPerTick;
    if (tick >= view.length) return;
    const entry = layout[rowAt(p.y)];
    if (entry?.type !== 'row') return;
    startDrag({
        kind: 'draw', base: pattern, row: entry.row, sx: e.clientX, sy: e.clientY, moved: false,
        start: interval ? Math.floor(tick / interval) * interval : Math.floor(tick),
    });
}

function onLengthDown(e) {
    e.stopPropagation();
    if (e.button === 0) startDrag({ kind: 'length', base: pattern, sx: e.clientX, sy: e.clientY, moved: false });
}

function toggleSel(id) {
    const next = new Set(selected);
    next.has(id) ? next.delete(id) : next.add(id);
    selected = next;
}

function onRulerDown(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    const scrub = ev => seekTo(originTick + (ev.clientX - rect.left) / pxPerTick);
    scrub(e);
    const up = () => { window.removeEventListener('pointermove', scrub); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', scrub);
    window.addEventListener('pointerup', up);
}

function animateRollZoom(nextScale, nextOrigin) {
    cancelAnimationFrame(zoomEaseFrame);
    const fromScale = pxPerTick, fromOrigin = originTick, start = performance.now(), duration = 90;
    const step = now => {
        const t = Math.min(1, (now - start) / duration), eased = 1 - Math.pow(1 - t, 3);
        pxPerTick = fromScale + (nextScale - fromScale) * eased;
        originTick = fromOrigin + (nextOrigin - fromOrigin) * eased;
        if (t < 1) zoomEaseFrame = requestAnimationFrame(step); else zoomEaseFrame = 0;
    };
    zoomEaseFrame = requestAnimationFrame(step);
}

function onWheel(e) {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const rect = svgEl?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const tickAtCursor = originTick + x / pxPerTick;
    const delta = Math.max(-120, Math.min(120, e.deltaY));
    const factor = Math.exp(-delta * 0.0022);
    const next = Math.max(0.02, Math.min(32, pxPerTick * factor));
    animateRollZoom(next, tickAtCursor - x / next);
}

function fitRoll() {
    if (!rollEl) return;
    const maxTick = Math.max(view.length, ...view.notes.map(n => n.startTick + n.durationTicks));
    const available = Math.max(1, rollEl.clientWidth - LABEL_W - 24);
    pxPerTick = Math.max(0.02, Math.min(32, available / Math.max(1, maxTick)));
    originTick = 0;
    rollEl.scrollLeft = 0;
}

function onRollPanDown(e) {
    const blank = e.target.classList?.contains('ne-ruler') || e.target.classList?.contains('ne-canvas') || e.target.classList?.contains('ne-row');
    if (!(e.altKey || e.button === 1) || !blank) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX, startOrigin = originTick;
    e.currentTarget.setPointerCapture(e.pointerId);
    const move = ev => { originTick = startOrigin - (ev.clientX - startX) / pxPerTick; };
    const up = ev => { e.currentTarget.removeEventListener('pointermove', move); e.currentTarget.removeEventListener('pointerup', up); };
    e.currentTarget.addEventListener('pointermove', move);
    e.currentTarget.addEventListener('pointerup', up, { once: true });
}

function onMapDown(e) {
    mapDrag = true;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    navigateMap(e);
}
function navigateMap(e) {
    if (!rollEl) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const q = Math.max(0, Math.min(1, (e.clientX - rect.left - 6) / Math.max(1, rect.width - 12)));
    const maxTick = Math.max(view.length, ...view.notes.map(n => n.startTick + n.durationTicks));
    originTick = q * maxTick - totalW / pxPerTick / 2;
}

// colour popover –––––––––––––––––––––––––––––––––––––––––––––––––––
const popCurrent = $derived.by(() => {
    if (!pop) return null;
    if (pop.target.type === 'row') return view.rowDefaults[pop.target.key] ?? null;
    return pattern.notes.find(n => n.id === pop.target.ids[0])?.colour ?? null;
});

function applyColour(colour) {
    const t = pop.target;
    commit(t.type === 'row' ? E.setRowDefault(pattern, t.key, colour) : E.setNoteColour(pattern, t.ids, colour));
    pop = null;
}

function openRowMenu(e, row) {
    e.preventDefault();
    pop = { x: e.clientX, y: e.clientY, target: { type: 'row', key: row.key } };
}

// double-click OR right-click opens a note's colour popover (same two
// entry points a row's default colour already used right-click for; now
// both accept either gesture, for discoverability and consistency).
// picking colour for a multi-selected note re-colours the whole selection.
function openNoteMenu(e, note) {
    e.preventDefault();
    e.stopPropagation();
    const ids = selected.has(note.id) && selected.size > 1 ? [...selected] : [note.id];
    if (!selected.has(note.id)) selected = new Set([note.id]);
    pop = { x: e.clientX, y: e.clientY, target: { type: 'note', ids } };
}

// keyboard ––––––––––––––––––––––––––––––––––––––––––––––––––––––––––
function selectionIds() { return [...liveSel]; }

function onKey(e) {
    if (e.key === 'Escape') {
        if (pop) pop = null; else if (selected.size) selected = new Set(); else closeNoteEditor();
        e.stopPropagation();
        return;
    }
    if (e.code === 'Space') return;
    e.stopPropagation();
    if (!instance) return;
    const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
    const ids = selectionIds();

    if (e.key === 'Delete' || e.key === 'Backspace') {
        if (ids.length && commit(E.deleteNotes(pattern, ids))) selected = new Set();
    } else if (mod && k === 'a') {
        e.preventDefault();
        selected = new Set(pattern.notes.map(n => n.id));
    } else if (mod && k === 'c') {
        e.preventDefault();
        if (ids.length) { clipboard = E.copyNotes(pattern, ids); showToast(`Copied ${ids.length}`, 'info', 1200); }
    } else if (mod && k === 'v') {
        e.preventDefault();
        if (!clipboard) return;
        const res = E.pasteNotes(pattern, clipboard, Math.round(kinetic.transport.playheadTick));
        if (commit(res)) {
            selected = new Set(res.ids);
            if (res.skipped) showToast(`Pasted ${res.ids.length}, skipped ${res.skipped}`, 'info', 2500);
        }
    } else if (mod && k === 'd') {
        e.preventDefault();
        if (!ids.length) return;
        const sel = pattern.notes.filter(n => ids.includes(n.id));
        const span = Math.max(...sel.map(n => n.startTick + n.durationTicks)) - Math.min(...sel.map(n => n.startTick));
        const res = E.moveNotes(pattern, ids, { dTick: span }, true);
        if (commit(res)) selected = new Set(res.ids);
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && stepWorkflow === 'arrows' && !kinetic.transport.playing) {
        e.preventDefault();
        const step = interval ?? 1;
        seekTo(E.snapTick(kinetic.transport.playheadTick, interval) + (e.key === 'ArrowLeft' ? -step : step));
    } else if (mod && k === 'z') {
        e.preventDefault();
        e.shiftKey ? redoKinetic() : undoKinetic();
    } else if (mod && k === 'y') {
        e.preventDefault();
        redoKinetic();
    }
}

$effect(() => {
    if (!noteEditor.open) return;
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
});

// panel resizing
let mirrorHeightPct = $state(34);
let toolsWidth = $state(260);

function startResizeMirror(e) {
    e.preventDefault();
    const startY = e.clientY, startPct = mirrorHeightPct;
    const modalH = e.currentTarget.closest('.ne-modal')?.clientHeight ?? 800;
    const move = ev => { mirrorHeightPct = Math.max(15, Math.min(60, startPct + ((ev.clientY - startY) / modalH) * 100)); };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
}
function startResizeTools(e) {
    e.preventDefault();
    const startX = e.clientX, startW = toolsWidth;
    const move = ev => { toolsWidth = Math.max(200, Math.min(420, startW - (ev.clientX - startX))); };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
}

// note holds and legatos
function applyHoldUntilNext(value) {
    if (pop?.target?.type !== 'note') return;
    commit(E.setHoldUntilNext(pattern, pop.target.ids, value));
}

const popCurrentHold = $derived.by(() => {
    if (!pop || pop.target.type !== 'note') return false;
    return !!pattern.notes.find(n => n.id === pop.target.ids[0])?.holdUntilNext;
});

const legatoSpans = $derived.by(() => {
    const byLane = new Map();
    for (const n of view.notes) {
        const key = `${n.x},${n.y}`;
        (byLane.get(key) ?? byLane.set(key, []).get(key)).push(n);
    }
    const spans = [];
    for (const lane of byLane.values()) {
        lane.sort((a, b) => a.startTick - b.startTick);
        for (let i = 0; i < lane.length; i++) {
            const n = lane[i];
            if (!n.holdUntilNext) continue;
            const start = n.startTick + n.durationTicks;
            const end = i + 1 < lane.length ? lane[i + 1].startTick : view.length;
            if (end > start) spans.push({ note: n, start, end });
        }
    }
    return spans;
});

// imports
async function importMidi() {
    const path = await openDialog({ multiple: false, filters: [{ name: 'MIDI', extensions: ['mid', 'midi'] }] });
    if (!path) return;
    try {
        const clip = parseClipFile(await readFile(path));
        const { pattern: imported, dropped } = midiToPattern(clip, { timeDiv: kinetic.transport.timeDiv });
        if (!imported.notes.length) { showToast('No importable notes in that file', 'info', 2500); return; }

        let res;
        if (!pattern.notes.length) {
            res = { ok: true, pattern: imported, ids: imported.notes.map(n => n.id) };
        } else { // merge into the existing pattern at tick 0; clashes are skipped
            const grown = E.setLength(pattern, Math.max(pattern.length, imported.length));
            res = grown.ok ? E.addNotes(grown.pattern, imported.notes) : grown;
        }
        if (!commit(res)) return;
        selected = new Set(res.ids ?? []);
        fitRoll();
        const skipped = (res.skipped ?? 0) + dropped;
        showToast(`Imported ${imported.notes.length - (res.skipped ?? 0)} notes${skipped ? `, ${skipped} skipped` : ''}`, 'success', 3000);
    } catch (err) {
        showToast('Import failed: ' + err.message, 'error');
    }
}

</script>

{#if noteEditor.open && instance}
<div class="ne-overlay">
    <div class="ne-modal" onclick={e => e.stopPropagation()}>
        <div class="ne-header">
            <h2 class="ne-title">♪ {instance.label || 'Note'}</h2>
            <span class="al-dim">{view.notes.length} notes · {liveSel.size} selected · {view.length} ticks</span>
            {#if rejected}<span class="al-amber" style="font-size:11px">{rejected} invalid item{rejected === 1 ? '' : 's'} ignored</span>{/if}
            <button class="al-icon-btn" style="margin-left:auto" onclick={closeNoteEditor}>✕</button>
        </div>

        {#if bakeMode}
            <div class="ne-bake-banner">
                Viewing a bake (read-only). Your first edit discards it and converts this to a Note node.
                {#if bakeConversion?.truncated}<strong>Only the first 5000 notes are shown.</strong>{/if}
            </div>
        {/if}

        <div class="ne-mirror" style="flex-basis:{mirrorHeightPct}%">
            <NoteMirror frames={mirrorFrames} {pressed} activeDeviceId={activeFilter} onPress={onPadPress} onRelease={onPadRelease} onCancel={onPadCancel} />
            <div class="ne-mirror-bar">
                <button class="al-btn al-btn-sm {viewSource === 'graph' ? 'al-btn-blue' : ''}" onclick={() => (viewSource = 'graph')}>Full graph</button>
                <button class="al-btn al-btn-sm {viewSource === 'note' ? 'al-btn-blue' : ''}" onclick={() => (viewSource = 'note')}>Note only</button>
                <span class="al-dim" style="font-size:10px">|</span>
                <button class="al-btn al-btn-sm {stepWorkflow === 'advance' ? 'al-btn-blue' : ''}" onclick={() => (stepWorkflow = 'advance')} title="Playhead advances one step after each chord">Advance</button>
                <button class="al-btn al-btn-sm {stepWorkflow === 'arrows' ? 'al-btn-blue' : ''}" onclick={() => (stepWorkflow = 'arrows')} title="Playhead only moves with the Left/Right arrow keys">Arrow keys</button>
                <button class="al-btn al-btn-sm {recordArmed ? 'al-btn-danger' : ''}" onclick={() => (recordArmed = !recordArmed)} title="Record pads while the transport plays (Space)">● Rec</button>
                <span class="al-dim" style="font-size:10px">{kinetic.transport.playing ? (recordArmed ? 'Recording: hold pads' : 'Arm ● to record, or pause to step-input') : recordArmed ? 'Armed: press Space to play' : 'Hold pads (or ⇧-click to latch) for a chord'}</span>
            </div>
            <div class="ne-resize-handle ne-resize-h" onpointerdown={startResizeMirror}></div>
        </div>

        <div class="ne-toolbar">
            <span class="al-dim" style="font-size:10px">Snap</span>
            <select class="al-select" style="width:110px;height:24px;font-size:11px" bind:value={gridMode}>
                {#each E.GRID_OPTIONS as o}<option value={o.id}>{o.label}</option>{/each}
            </select>
            <span class="al-dim" style="font-size:10px">Row height</span>
            <input type="range" min="10" max="40" step="1" bind:value={rowH} style="width:90px;flex:none" />
            <label class="al-checkbox-label" style="font-size:11px">
                <input type="checkbox" checked={view.loop} onchange={e => commit(E.setLoop(pattern, e.target.checked))} />
                Loop
            </label>
            {#if !pattern.notes.length}
                <span class="al-dim" style="font-size:10px">Draw notes on the note roll, or press pads on the Virtual Launchpad(s).</span>
            {/if}
            <button class="al-btn al-btn-sm" onclick={fitRoll}>⤢ Fit</button>
            <button class="al-btn al-btn-sm" onclick={importMidi}>⬆ Import .mid</button>
            <button class="al-btn al-btn-sm {toolsOpen ? 'al-btn-blue' : ''}" onclick={() => (toolsOpen = !toolsOpen)}>Power Tools</button>
            {#if enabledDevices.length > 1}
                <span class="ne-pills">
                    <button class="ne-pill {activeFilter === null ? 'active' : ''}" onclick={() => (deviceFilter = null)}>All devices</button>
                    {#each enabledDevices as d (d.id)}
                        <button class="ne-pill {activeFilter === d.id ? 'active' : ''}" onclick={() => (deviceFilter = d.id)}>{d.instanceNo}</button>
                    {/each}
                </span>
            {/if}
            {#if muted.size || solo.size}
                <button class="al-btn al-btn-sm al-btn-ghost" onclick={() => { muted = new Set(); solo = new Set(); }}>Clear M/S</button>
            {/if}
            <span class="al-dim" style="margin-left:auto;font-size:10px">Drag draw · ⇧ box · ⌥ drag pan / duplicate · wheel zoom · right-click row colour</span>
        </div>

        <div class="ne-body" bind:this={rollEl} bind:clientWidth={rollWidth}>
        <div class="ne-roll" onwheel={onWheel} onpointerdown={onRollPanDown}>
            <div class="ne-labels" style="width:{LABEL_W}px">
                <div class="ne-corner" style="height:{RULER_H}px"></div>
                {#each layout as entry (entry.id)}
                    {#if entry.type === 'header'}
                        <div class="ne-label ne-group" style="height:{rowH}px" onclick={() => toggleGroup(entry.groupId)}>
                            {entry.collapsed ? '▸' : '▾'} {entry.label}<span class="ne-shared">{entry.count}</span>
                        </div>
                    {:else}
                        {@const row = entry.row}
                        {@const dot = hexFor(view.rowDefaults[row.key])}
                        <div class="ne-label {row.orphan ? 'orphan' : ''}" style="height:{rowH}px" oncontextmenu={e => openRowMenu(e, row)}
                            title={row.orphan ? 'No enabled device addresses this cell' : row.deviceIds.length > 1 ? 'Shared by multiple devices' : ''}>
                            {#if dot}<span class="ne-dot" style="background:{dot}"></span>{/if}
                            <span class="ne-coord">{row.x},{row.y}{#if row.deviceIds.length > 1}<span class="ne-shared">×{row.deviceIds.length}</span>{/if}{#if row.orphan}<span class="ne-shared">!</span>{/if}</span>
                            <button class="ne-ms {muted.has(row.key) ? 'on' : ''}" onclick={() => toggleIn('muted', row.key)} title="Mute row (editor only)">M</button>
                            <button class="ne-ms {solo.has(row.key) ? 'on solo' : ''}" onclick={() => toggleIn('solo', row.key)} title="Solo row (editor only)">S</button>
                        </div>
                    {/if}
                {/each}
            </div>

            <div class="ne-canvas" style="width:{totalW}px">
                <div class="ne-ruler" style="height:{RULER_H}px" onpointerdown={onRulerDown}>
                    {#each gridLines.filter(g => g.tier === 'bar') as g}
                        <span class="ne-tick" style="left:{(g.t - originTick) * pxPerTick}px">{g.t}</span>
                    {/each}
                </div>
                <svg bind:this={svgEl} width={totalW} height={bodyH} onpointerdown={onSvgDown} oncontextmenu={e => e.preventDefault()}>
                    {#each layout as entry, i (entry.id)}
                        <rect x="0" y={i * rowH} width={totalW} height={rowH}
                            class="ne-row {i % 2 ? 'alt' : ''} {entry.type === 'header' ? 'group' : ''} {entry.type === 'row' && entry.row.orphan ? 'orphan' : ''}" />
                    {/each}
                    {#each legatoSpans as sp}
                        {@const i = rowIndex.get(`${sp.note.x},${sp.note.y}`)}
                        {#if i != null}
                            <rect class="ne-legato" x={(sp.start - originTick) * pxPerTick} y={i * rowH + 4}
                                width={Math.max(1, (sp.end - sp.start) * pxPerTick)} height={rowH - 8} rx="1"
                                fill={colourFor(sp.note)} />
                        {/if}
                    {/each}
                    <rect x={(view.length - originTick) * pxPerTick} y="0" width={EXTRA_PX} height={bodyH} class="ne-past" />
                    {#each gridLines as g}
                        <line x1={(g.t - originTick) * pxPerTick} x2={(g.t - originTick) * pxPerTick} y1="0" y2={bodyH} class="ne-grid {g.tier}" />
                    {/each}
                    {#each view.notes as note (note.id)}
                        {@const i = rowIndex.get(`${note.x},${note.y}`)}
                        {#if i != null}
                            <rect class="ne-note {liveSel.has(note.id) ? 'selected' : ''}" x={(note.startTick - originTick) * pxPerTick} y={i * rowH + 1}
                                width={Math.max(2, note.durationTicks * pxPerTick - 1)} height={rowH - 2} rx="2"
                                fill={colourFor(note)} opacity={(0.25 + 0.75 * note.velocity) * (audible(`${note.x},${note.y}`) ? 1 : 0.2)}
                                onpointerdown={e => onNoteDown(e, note)}
                                ondblclick={e => openNoteMenu(e, note)}
                                oncontextmenu={e => openNoteMenu(e, note)} />
                        {/if}
                    {/each}
                    {#each recView as n}
                        {@const i = rowIndex.get(`${n.x},${n.y}`)}
                        {#if i != null}
                            <rect class="ne-rec" x={(n.startTick - originTick) * pxPerTick} y={i * rowH + 1} height={rowH - 2} rx="2"
                                width={Math.max(interval ?? 1, (patTime ?? n.startTick) - n.startTick) * pxPerTick} />
                        {/if}
                    {/each}
                    {#if boxRect}
                        <rect class="ne-box" x={Math.min(boxRect.x0, boxRect.x1)} y={Math.min(boxRect.y0, boxRect.y1)}
                            width={Math.abs(boxRect.x1 - boxRect.x0)} height={Math.abs(boxRect.y1 - boxRect.y0)} />
                    {/if}
                    {#if patTime != null}
                        <line x1={(patTime - originTick) * pxPerTick} x2={(patTime - originTick) * pxPerTick} y1="0" y2={bodyH} class="ne-playhead" />
                    {/if}
                    <line x1={(view.length - originTick) * pxPerTick} x2={(view.length - originTick) * pxPerTick} y1="0" y2={bodyH} class="ne-length" />
                    <rect class="ne-length-handle" x={(view.length - originTick) * pxPerTick - 4} y="0" width="8" height={bodyH} onpointerdown={onLengthDown} />
                </svg>
            </div>
            {#if true}
                {@const maxNoteTick = Math.max(view.length, ...view.notes.map(n => n.startTick + n.durationTicks))}
                {@const visibleTicks = totalW / pxPerTick}
                {#if originTick > 0 || originTick + visibleTicks < maxNoteTick || view.notes.some(n => (n.startTick - originTick) * pxPerTick < 0 || (n.startTick - originTick) * pxPerTick > totalW)}
                    {@const mapSpan = Math.max(1, maxNoteTick)}
                    {@const mapWidth = Math.min(1, Math.max(0.04, visibleTicks / mapSpan))}
                    {@const mapLeft = Math.min(100 - mapWidth * 100, Math.max(0, originTick / mapSpan * 100))}
                    <div class="ne-minimap" role="presentation" onpointerdown={onMapDown} onpointermove={e => { if (mapDrag) navigateMap(e); }} onpointerup={e => { mapDrag = false; if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); }} onpointercancel={() => mapDrag = false}>
                        <span class="ne-minimap-track"></span>
                        {#each view.notes as note (note.id)}
                            <i class="ne-minimap-note" style="left:{note.startTick / mapSpan * 100}%;width:{Math.max(1, note.durationTicks / mapSpan * 100)}%"></i>
                        {/each}
                        <span class="ne-minimap-view" style="left:{mapLeft}%;width:{mapWidth * 100}%"></span>
                    </div>
                {/if}
            {/if}
        </div>
        {#if toolsOpen}
            <div class="ne-resize-handle ne-resize-v" onpointerdown={startResizeTools}></div>
            <div class="ne-tools" style="width:{toolsWidth}px">
                <PowerToolsPanel pattern={view} selectedIds={[...liveSel]} apply={onToolResult} />
            </div>
        {/if}
        </div>
    </div>
</div>

{#if pop}
    <div class="ne-pop-catcher" onpointerdown={() => (pop = null)}></div>
    <div class="ne-pop" style="left:{Math.min(pop.x, innerWidth - 270)}px; top:{Math.min(pop.y, innerHeight - 220)}px">
        <p class="al-label" style="margin-bottom:6px">{pop.target.type === 'row' ? `Row ${pop.target.key} default colour` : `Note colour${pop.target.ids.length > 1 ? ` (${pop.target.ids.length})` : ''}`}</p>
        <div class="ne-swatches">
            {#each swatchGrid as s}
                <button class="ne-swatch {popCurrent?.mode === 'palette' && popCurrent.index === s.idx ? 'current' : ''}"
                    style="background:{s.hex}" disabled={s.idx === 0}
                    onclick={() => applyColour({ mode: 'palette', index: s.idx })} title="Index {s.idx}"></button>
            {/each}
        </div>
        <button class="al-btn al-btn-sm" style="margin-top:8px;width:100%" onclick={() => applyColour(null)}>
            {pop.target.type === 'row' ? 'Clear row default' : 'Use row default'}
        </button>
    </div>
    {#if pop.target.type === 'note'}
        {@const n0 = pattern.notes.find(n => n.id === pop.target.ids[0])}
        <label class="al-checkbox-label" style="margin-top:8px">
            <input type="checkbox" checked={!!n0?.holdUntilNext} onchange={e => applyHoldUntilNext(e.target.checked)} />
            Hold until next note (legato)
        </label>
        {#if n0?.holdUntilNext}
            <p class="al-label" style="margin-top:6px">Crossfade into next</p>
            <div class="pt-row">
                <input type="number" class="al-num-input" value={n0.blendTicks ?? 0} min="0" style="width:56px"
                    onchange={e => commit(E.setLegatoBlend(pattern, pop.target.ids, { blendTicks: Math.max(0, parseFloat(e.target.value)) }))} />
                <span class="al-dim" style="font-size:10px">ticks</span>
            </div>
            <select class="al-select" style="margin-top:4px" value={n0.blendMode ?? 'normal'}
                onchange={e => commit(E.setLegatoBlend(pattern, pop.target.ids, { blendMode: e.target.value }))}>
                <option value="normal">Normal</option>
                <option value="add">Add</option>
                <option value="subtract">Subtract</option>
                <option value="multiply">Multiply</option>
                <option value="divide">Divide</option>
                <option value="max">Max (brightest)</option>
            </select>
        {/if}
    {/if}
{/if}
{/if}

<style>
.ne-overlay {
    position: fixed; inset: 0; z-index: 2300; display: flex; align-items: center; justify-content: center;
    background: var(--color-glass-overlay); backdrop-filter: blur(10px);
}
.ne-modal {
    width: 96vw; height: 92vh; display: flex; flex-direction: column; overflow: hidden;
    background: var(--color-glass-modal); border: 1px solid var(--color-border-bright);
    border-radius: var(--radius-xl); box-shadow: var(--shadow-modal);
}
.ne-header { display: flex; align-items: center; gap: 12px; padding: 10px 16px; border-bottom: 1px solid var(--color-border); flex-shrink: 0; }
.ne-title { font-size: var(--font-size-lg); font-weight: var(--font-weight-semibold); }
.ne-mirror { flex: 0 0 auto; position: relative; display: flex; min-height: 0; border-bottom: 1px solid var(--color-border); }
.ne-mirror-bar { position: absolute; top: 8px; left: 12px; display: flex; align-items: center; gap: 6px; z-index: 5; }
.ne-toolbar { display: flex; align-items: center; gap: 10px; padding: 4px 12px; height: 32px; flex-shrink: 0; border-bottom: 1px solid var(--color-border); }
.ne-body { flex: 1; display: flex; min-height: 0; min-width: 0; position: relative; }
.ne-roll { flex: 1; display: flex; overflow: auto; min-height: 0; min-width: 0; position: relative; }
.ne-tools  { flex-shrink: 0; overflow: hidden; }
.ne-labels { position: sticky; left: 0; z-index: 3; flex-shrink: 0; background: var(--color-bg-solid); border-right: 1px solid var(--color-border); }
.ne-corner { position: sticky; top: 0; z-index: 4; background: var(--color-bg-solid); }
.ne-label { display: flex; align-items: center; gap: 4px; padding: 0 8px; font: 10px 'Geist Mono', monospace; color: var(--color-text-secondary); }
.ne-label.orphan { color: var(--color-warning); }
.ne-shared { color: var(--color-text-dim); margin-left: 3px; }
.ne-coord { flex: 1; white-space: nowrap; }
.ne-group { cursor: pointer; font-weight: 600; color: var(--color-text); background: var(--color-surface-1); }
.ne-row.group { fill: var(--color-surface-1); }
.ne-ms { width: 13px; height: 13px; padding: 0; border: 1px solid var(--color-border); border-radius: 3px; background: transparent; color: var(--color-text-dim); font: 8px 'Geist Mono', monospace; line-height: 1; cursor: pointer; flex-shrink: 0; }
.ne-ms.on { background: var(--color-warning-subtle); border-color: var(--color-warning-border); color: var(--color-warning); }
.ne-ms.solo.on { background: var(--color-accent-subtle); border-color: var(--color-accent-border); color: var(--color-accent-text); }
.ne-rec { fill: var(--color-danger); opacity: 0.7; stroke: #fff; pointer-events: none; }
.ne-pills { display: flex; gap: 4px; }
.ne-pill { padding: 2px 9px; border: 1px solid var(--color-border-bright); border-radius: var(--radius-full); background: var(--color-glass-header); color: var(--color-text-secondary); font: inherit; font-size: 11px; cursor: pointer; }
.ne-pill.active { background: var(--color-accent-subtle); border-color: var(--color-accent-border); color: var(--color-accent-text); }
.ne-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
.ne-canvas { position: relative; flex-shrink: 0; }
.ne-ruler { position: sticky; top: 0; z-index: 2; background: var(--color-bg-solid); border-bottom: 1px solid var(--color-border); cursor: pointer; }
.ne-tick { position: absolute; top: 4px; padding-left: 3px; font: 9px 'Geist Mono', monospace; color: var(--color-text); pointer-events: none; }
svg { display: block; cursor: crosshair; }
.ne-row { fill: transparent; }
.ne-row.alt { fill: rgba(255,255,255,0.02); }
.ne-row.orphan { fill: var(--color-warning-subtle); }
.ne-past { fill: rgba(0,0,0,0.35); pointer-events: none; }
.ne-grid { stroke: var(--color-border); pointer-events: none; }
.ne-grid.beat { stroke: var(--color-border-input); }
.ne-grid.bar { stroke: var(--color-border-bright); }
.ne-note { stroke: rgba(0,0,0,0.4); cursor: grab; }
.ne-note.selected { stroke: #fff; stroke-width: 2; }
.ne-legato { opacity: 0.28; stroke: rgba(255,255,255,0.3); stroke-width: 1; stroke-dasharray: 3 2; pointer-events: none; }
.ne-box { fill: var(--color-accent-subtle); stroke: var(--color-accent); stroke-dasharray: 4 3; pointer-events: none; }
.ne-playhead { stroke: var(--color-accent); pointer-events: none; }
.ne-length { stroke: var(--color-warning); stroke-width: 2; stroke-dasharray: 4 3; pointer-events: none; }
.ne-length-handle { fill: transparent; cursor: ew-resize; }
.ne-minimap { position: absolute; z-index: 8; right: 12px; bottom: 12px; width: min(190px, 32%); height: 36px; overflow: hidden; border: 1px solid var(--color-border-bright); background: var(--color-glass-header); box-shadow: var(--shadow-card); cursor: grab; touch-action: none; }
.ne-minimap:active { cursor: grabbing; }
.ne-minimap-track { position: absolute; left: 6px; right: 6px; top: 17px; height: 1px; background: var(--color-border-bright); }
.ne-minimap-note { position: absolute; top: 13px; height: 9px; min-width: 2px; background: var(--color-accent); opacity: .72; }
.ne-minimap-view { position: absolute; top: 5px; bottom: 5px; border: 1px solid var(--color-text-secondary); background: var(--color-surface-2); pointer-events: none; }
.ne-pop-catcher { position: fixed; inset: 0; z-index: 2400; }
.ne-pop {
    position: fixed; z-index: 2401; width: 262px; padding: 10px;
    background: var(--color-glass-modal); border: 1px solid var(--color-border-bright);
    border-radius: var(--radius-md); box-shadow: var(--shadow-modal); backdrop-filter: blur(14px);
}
.ne-swatches { display: grid; grid-template-columns: repeat(16, 1fr); gap: 1.5px; }
.ne-swatch { aspect-ratio: 1; border: none; padding: 0; border-radius: 1.5px; cursor: pointer; }
.ne-swatch:hover:not(:disabled) { box-shadow: 0 0 0 1.5px rgba(255,255,255,0.7); position: relative; z-index: 1; }
.ne-swatch.current { box-shadow: 0 0 0 2px #fff; position: relative; z-index: 2; }
.ne-swatch:disabled { opacity: 0.15; cursor: not-allowed; }
.ne-resize-handle { flex-shrink: 0; background: transparent; position: relative; z-index: 6; transition: background var(--duration-fast) var(--ease-smooth); }
.ne-resize-h { position: absolute; left: 0; right: 0; bottom: -3px; height: 6px; cursor: ns-resize; }
.ne-resize-v { width: 6px; cursor: ew-resize; margin-left: -3px; }
.ne-resize-handle:hover, .ne-resize-handle:active { background: var(--color-accent-subtle); }
.ne-bake-banner { padding:4px 16px; font-size:11px; color:var(--color-warning); background:var(--color-warning-subtle); border-bottom:1px solid var(--color-warning-border); flex-shrink:0; }
</style>
