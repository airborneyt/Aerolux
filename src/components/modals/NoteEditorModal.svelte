<script module>
    let clipboard = null;
</script>

<script>
import {
    kinetic, availableGradients, currentInstances, seekTo, setNotePattern,
    undoKinetic, redoKinetic, kineticUndoState,
} from '../../stores/kinetic.svelte.js';
import { noteEditor, closeNoteEditor } from '../../stores/kineticUiSignals.svelte.js';
import { editor } from '../../stores/velocity.svelte.js';
import { toHex } from '../../lib/aerolux/velocity/palette.js';
import { showToast } from '../../lib/aerolux/toast.js';
import { validatePattern, defaultNotePattern } from '../../lib/aerolux/kinetic/nodes/generators/notePattern.js';
import { buildRows, buildLayout } from '../../lib/aerolux/kinetic/noteRows.js';
import { createRecorder } from '../../lib/aerolux/kinetic/noteRecord.js';
import * as E from '../../lib/aerolux/kinetic/noteEdit.js';
import { createNoteField, resolvePatternTime } from '../../lib/aerolux/kinetic/nodes/generators/noteNode.js';
import { sampleDeviceFrame, getDeviceGrid, localToCanvas } from '../../lib/aerolux/kinetic/sampleDevice.js';
import { cellByExportNote } from '../../lib/aerolux/midi-layout.js';
import { kineticPreview } from '../../stores/kineticPreview.svelte.js';
import NoteMirror from '../studio/NoteMirror.svelte';
import PowerToolsPanel from '../studio/PowerToolsPanel.svelte';
import Segmented from '../studio/controls/Segmented.svelte';
import { t, formatNumber, formatPercent } from '../../stores/locale.svelte.js';

const LABEL_W = 96, RULER_H = 22, EXTRA_PX = 160, EDGE_PX = 6, DRAG_PX = 3;
const MIRROR_MIN_PCT = 14, MIRROR_MAX_PCT = 56;
const SIDE_MIN = 240, SIDE_MAX = 420;
const ZOOM_MIN = 0.02, ZOOM_MAX = 32, ZOOM_STEP = 1.4, ZOOM_BASE = 0.5;

const SOURCE_OPTIONS = $derived([
    { value: 'graph', label: t('modals.note.sourceFullGraph'), title: t('modals.note.sourceFullGraphTitle') },
    { value: 'note',  label: t('modals.note.sourceThisNote'),  title: t('modals.note.sourceThisNoteTitle') },
]);
const STEP_OPTIONS = $derived([
    { value: 'advance', label: t('modals.note.stepAdvance'), title: t('modals.note.stepAdvanceTitle') },
    { value: 'arrows',  label: t('modals.note.stepArrows'),  title: t('modals.note.stepArrowsTitle') },
]);
const SNAP_LABEL_KEYS = {
    auto: 'modals.note.snapAuto',
    none: 'modals.note.snapOff',
    tick: 'modals.note.snapTick',
    sixteenth: 'modals.note.snapSixteenth',
    eighth: 'modals.note.snapEighth',
    quarter: 'modals.note.snapQuarter',
    half: 'modals.note.snapHalf',
    beat: 'modals.note.snapBeat',
    bar: 'modals.note.snapBar',
};
function snapLabel(id, fallback) {
    const key = SNAP_LABEL_KEYS[id];
    return key ? t(key) : fallback;
}
const SNAP_OPTIONS = E.GRID_OPTIONS;


let pxPerTick = $state(0.5);
let originTick = $state(0);
let rollWidth = $state(0);
let rollEl = $state(null);
let zoomEaseFrame = 0;
let zoomGoal = 0;
let mapDrag = false;
let rowH = $state(18);
let gridMode = $state('auto');
let selected = $state(new Set());
let draft = $state(null);
let boxRect = $state(null);
let pop = $state(null);
let svgEl = $state(null);
let overlayEl = $state(null);
let modalEl = $state(null);
let viewSource = $state('graph');
let pressed = $state(new Map());
let stepWorkflow = $state('advance');
let recordArmed = $state(false);
let recView = $state([]);
let deviceFilter = $state(null);
let collapsed = $state(new Set());

let mirrorMode = $state('expanded');
let mirrorHeightPct = $state(26);
let sideWidth = $state(300);

let held = new Set();
let chord = null;
const rec = createRecorder();
const recPads = new Map();


const instance = $derived(
    noteEditor.open ? currentInstances().find(n => n.instanceId === noteEditor.instanceId) ?? null : null
);
const validated = $derived(instance ? validatePattern(instance.params.pattern) : null);
const pattern = $derived(validated?.pattern ?? defaultNotePattern());
const rejected = $derived(validated?.errors.length ?? 0);
const view = $derived(draft?.pattern ?? pattern);
const enabledDevices = $derived(kinetic.devices.filter(d => d.enabled));
const activeFilter = $derived(enabledDevices.some(d => d.id === deviceFilter) ? deviceFilter : null);
const rows = $derived(buildRows(kinetic.devices, pattern.notes, activeFilter));
const layout = $derived(buildLayout(rows, kinetic.devices, collapsed));
const rowList = $derived(layout.flatMap(e => (e.type === 'row' ? [e.row] : [])));
const rowIndex = $derived(new Map(layout.flatMap((e, i) => (e.type === 'row' ? [[e.row.key, i]] : []))));
const patTime = $derived(resolvePatternTime(kinetic.transport.playheadTick, view));
const liveSel = $derived(new Set(pattern.notes.filter(n => selected.has(n.id) || draft?.ids?.includes(n.id)).map(n => n.id)));

const beat = $derived(Math.max(1, kinetic.transport.timeDiv || 96));
const interval = $derived(E.gridInterval(gridMode, beat, pxPerTick));
const totalW = $derived(Math.max(1, rollWidth - LABEL_W));
const bodyH = $derived(layout.length * rowH);
const maxNoteTick = $derived(Math.max(view.length, ...view.notes.map(n => n.startTick + n.durationTicks)));
const visibleTicks = $derived(totalW / pxPerTick);
const zoomPct = $derived(Math.round((pxPerTick / ZOOM_BASE) * 100));
const showMinimap = $derived(maxNoteTick > visibleTicks || originTick > 0);
const mapWidth = $derived(Math.min(1, Math.max(0.04, visibleTicks / Math.max(1, maxNoteTick))));
const mapLeft = $derived(Math.min(100 - mapWidth * 100, Math.max(0, (originTick / Math.max(1, maxNoteTick)) * 100)));
const mapScroll = $derived(Math.max(0, maxNoteTick - visibleTicks));
const mapPercent = $derived(mapScroll > 0 ? Math.round(Math.min(1, Math.max(0, originTick / mapScroll)) * 100) : 0);

const gridLines = $derived.by(() => {
    const minor = interval ?? beat;
    const step = minor * pxPerTick >= 4 ? minor : beat * pxPerTick >= 4 ? beat : beat * 4;
    const lines = [];
    const start = Math.floor(originTick / step) * step;
    const end = originTick + totalW / pxPerTick;
    for (let t = Math.max(0, start), count = 0; t <= end && count < 500; t += step, count++) {
        lines.push({ t, tier: t % (beat * 4) === 0 ? 'bar' : t % beat === 0 ? 'beat' : 'minor' });
    }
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

const inputStatus = $derived(
    kinetic.transport.playing
        ? (recordArmed ? t('modals.note.statusRecording') : t('modals.note.statusPlaying'))
        : (recordArmed ? t('modals.note.statusArmed') : t('modals.note.statusPaused'))
);

function hexFor(c) {
    const p = c?.mode === 'palette' ? editor.palette[c.index] : null;
    return p ? toHex(p.r, p.g, p.b) : null;
}
function colourFor(note) {
    const c = note.colour ?? view.rowDefaults[`${note.x},${note.y}`] ?? instance?.params.defaultColour;
    return hexFor(c) ?? 'var(--color-accent)';
}

const mirrorFrames = $derived.by(() => {
    if (viewSource === 'graph' || !instance) return kineticPreview.framesByDevice;
    const field = createNoteField(
        { ...instance.params, pattern },
        { palette: editor.palette, devices: kinetic.devices, gradients: availableGradients.map },
    );
    const grid = getDeviceGrid();
    const t = kinetic.transport.playheadTick;
    const frames = new Map();
    for (const d of kinetic.devices) if (d.enabled) frames.set(d.id, sampleDeviceFrame(d, grid, field, t));
    return frames;
});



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

function syncRec() {
    recView = rec.openNotes().map(n => ({ ...n }));
    syncPressed();
}

function finishRecording() {
    if (rec.openCount()) return;
    const notes = rec.drain();
    if (!notes.length) return;
    const res = E.addNotes(pattern, notes);
    if (!commit(res)) return;
    selected = new Set(res.ids);
    if (res.skipped) showToast(t('modals.note.recordedSkipped', { recorded: formatNumber(res.ids.length), skipped: formatNumber(res.skipped) }), 'info', 2200);
}

function onPadPress(device, sysexPad, velocity = 1) {
    if (!instance) return;
    const key = padKey(device, sysexPad);
    const cell = cellFor(device, sysexPad);
    if (!cell) return;

    if (kinetic.transport.playing) {
        const tick = resolvePatternTime(kinetic.transport.playheadTick, pattern);
        if (!recordArmed || tick == null) return;
        if (rec.press(key, cell, tick, interval, performance.now(), velocity)) {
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
    const res = E.toggleChordStep(pattern, [...cells.values()], c.start, step);
    if (!commit(res)) return;
    selected = new Set(res.ids);
    const partCount = (res.added ? 1 : 0) + (res.removed ? 1 : 0) + (res.skipped ? 1 : 0);
    if (partCount > 1 || res.skipped) {
        const toastKey = res.added && res.removed && res.skipped ? 'modals.note.chordAddedRemovedSkipped'
            : res.added && res.removed ? 'modals.note.chordAddedRemoved'
            : res.added && res.skipped ? 'modals.note.chordAddedSkipped'
            : res.removed && res.skipped ? 'modals.note.chordRemovedSkipped'
            : 'modals.note.chordSkipped';
        showToast(t(toastKey, { added: formatNumber(res.added ?? 0), removed: formatNumber(res.removed ?? 0), skipped: formatNumber(res.skipped ?? 0) }), 'info', 1800);
    }
    if (stepWorkflow === 'advance') seekTo(c.start + step);
}

// Hardware Launchpad pads arrive as MIDI note numbers. Translate the
// note to this editor's sysex pad cell through the device Logo/Mode
// resolution, then reuse the exact virtual pad handlers above. That
// gives hardware the same paused chord entry, the same armed live
// recording while playing, the same grid snapping and the same
// device placement mapping as the on-screen pads. Hardware input is
// connected by choosing a port for the device in Stage.
$effect(() => {
    if (!noteEditor.open) return;
    let unlistenPad = null;
    let unlistenGone = null;
    let cancelled = false;

    const releaseDevicePads = (deviceId) => {
        const device = kinetic.devices.find(d => d.id === deviceId);
        if (!device) return;
        for (const p of [...recPads.values()].filter(p => p.deviceId === deviceId)) {
            onPadRelease(device, p.sysexPad);
        }
        for (const p of [...(chord?.pads.values() ?? [])].filter(p => p.deviceId === deviceId)) {
            onPadRelease(device, p.sysexPad);
        }
    };

    (async () => {
        const { listen } = await import('@tauri-apps/api/event');
        if (cancelled) return;
        unlistenPad = await listen('kinetic:pad-input', (event) => {
            const payload = event?.payload ?? {};
            const device = kinetic.devices.find(d => d.id === payload.key);
            if (!device?.enabled) return;
            if (activeFilter && device.id !== activeFilter) return;
            const cell = cellByExportNote(getDeviceGrid(), payload.pad, device.logoOrMode);
            if (!cell || cell.sysexPad == null) return;
            if (payload.pressed) {
                const velocity = typeof payload.velocity === 'number' ? payload.velocity / 127 : 1;
                onPadPress(device, cell.sysexPad, velocity);
            }
            else onPadRelease(device, cell.sysexPad);
        });
        if (cancelled) { unlistenPad?.(); unlistenPad = null; return; }
        // A device unplugged mid-hold never sends a release. Close its
        // held or recording pads so notes cannot stick open.
        unlistenGone = await listen('kinetic:device-disconnected', (event) => {
            releaseDevicePads(event?.payload);
        });
        if (cancelled) { unlistenGone?.(); unlistenGone = null; }
    })();

    return () => {
        cancelled = true;
        unlistenPad?.();
        unlistenGone?.();
    };
});

$effect(() => {
    if (kinetic.transport.playing || !rec.openCount()) return;
    rec.releaseAll(resolvePatternTime(kinetic.transport.playheadTick, pattern) ?? pattern.length, interval);
    recPads.clear();
    syncRec();
    finishRecording();
});

$effect(() => {
    if (!noteEditor.open) {
        held.clear();
        chord = null;
        recordArmed = false;
        rec.releaseAll(0, 1);
        rec.drain();
        recPads.clear();
        recView = [];
        pressed = new Map();
    }
});


function commit(res) {
    if (!res.ok) { showToast(t('modals.note.cantDoThat', { reason: res.reason }), 'info', 1800); return false; }
    setNotePattern(instance.instanceId, res.pattern);
    return true;
}

function onToolResult(res) {
    if (!res.ok) { showToast(t('modals.note.toolFailed', { label: res.label, reason: res.reason }), 'info', 2500); return; }
    if (!commit({ ok: true, pattern: res.pattern })) return;
    selected = new Set(res.ids ?? []);
    showToast(res.skipped
        ? t('modals.note.toolAppliedWithSkipped', { label: res.label, count: res.affected ?? 0, skipped: formatNumber(res.skipped) })
        : t('modals.note.toolApplied', { label: res.label, count: res.affected ?? 0 }), 'success', 2600);
}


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

function onDragUp() {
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
    if (e.button !== 0 || e.detail > 1) return;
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
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        pxPerTick = nextScale;
        originTick = nextOrigin;
        return;
    }
    const fromScale = pxPerTick, fromOrigin = originTick, start = performance.now(), duration = 90;
    const step = now => {
        const t = Math.min(1, (now - start) / duration), eased = 1 - Math.pow(1 - t, 3);
        pxPerTick = fromScale + (nextScale - fromScale) * eased;
        originTick = fromOrigin + (nextOrigin - fromOrigin) * eased;
        zoomEaseFrame = t < 1 ? requestAnimationFrame(step) : 0;
    };
    zoomEaseFrame = requestAnimationFrame(step);
}

// direct panning always wins over an in-flight zoom ease
function cancelZoomEase() {
    if (!zoomEaseFrame) return;
    cancelAnimationFrame(zoomEaseFrame);
    zoomEaseFrame = 0;
    zoomGoal = pxPerTick;
}


function zoomAt(nextScale, anchorX) {
    const scale = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, nextScale));
    if (scale === pxPerTick) return;
    const tick = originTick + anchorX / pxPerTick;
    animateRollZoom(scale, tick - anchorX / scale);
}

function zoomBy(factor) {
    // Accumulate on the committed goal, not mid-animation state.
    const from = zoomGoal || pxPerTick;
    zoomGoal = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, from * factor));
    zoomAt(zoomGoal, totalW / 2);
}

function onWheel(e) {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const rect = svgEl?.getBoundingClientRect();
    if (!rect) return;
    zoomGoal = 0;
    const delta = Math.max(-120, Math.min(120, e.deltaY));
    zoomAt(pxPerTick * Math.exp(-delta * 0.0022), e.clientX - rect.left);
}

function fitRoll() {
    if (!rollEl) return;
    cancelZoomEase();
    const available = Math.max(1, rollEl.clientWidth - LABEL_W - 24);
    pxPerTick = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, available / Math.max(1, maxNoteTick)));
    zoomGoal = pxPerTick;
    originTick = 0;
    rollEl.scrollLeft = 0;
}

function onRollPanDown(e) {
    const blank = e.target.classList?.contains('ne-ruler') || e.target.classList?.contains('ne-canvas') || e.target.classList?.contains('ne-row');
    if (!(e.altKey || e.button === 1) || !blank) return;
    e.preventDefault();
    e.stopPropagation();
    cancelZoomEase();
    const startX = e.clientX, startOrigin = originTick;
    e.currentTarget.setPointerCapture(e.pointerId);
    const move = ev => { originTick = startOrigin - (ev.clientX - startX) / pxPerTick; };
    const up = () => {
        e.currentTarget.removeEventListener('pointermove', move);
        e.currentTarget.removeEventListener('pointerup', up);
    };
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
    cancelZoomEase();
    const rect = e.currentTarget.getBoundingClientRect();
    const q = Math.max(0, Math.min(1, (e.clientX - rect.left - 6) / Math.max(1, rect.width - 12)));
    const span = totalW / pxPerTick;
    originTick = Math.max(0, Math.min(Math.max(0, maxNoteTick - span), q * maxNoteTick - span / 2));
}

function panByKey(dir) {
    cancelZoomEase();
    const span = totalW / pxPerTick;
    const maxOrigin = Math.max(0, maxNoteTick - span);
    if (dir === 'start') originTick = 0;
    else if (dir === 'end') originTick = maxOrigin;
    else {
        const step = Math.max(beat, span * 0.12);
        originTick = Math.max(0, Math.min(maxOrigin, originTick + dir * step));
    }
}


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

function openNoteMenu(e, note) {
    e.preventDefault();
    e.stopPropagation();
    const ids = selected.has(note.id) && selected.size > 1 ? [...selected] : [note.id];
    if (!selected.has(note.id)) selected = new Set([note.id]);
    pop = { x: e.clientX, y: e.clientY, target: { type: 'note', ids } };
}


function toggleMirror() {
    mirrorMode = mirrorMode === 'expanded' ? 'mini' : 'expanded';
}

function toggleGroup(id) {
    const next = new Set(collapsed);
    next.has(id) ? next.delete(id) : next.add(id);
    collapsed = next;
}

function startResizeMirror(e) {
    e.preventDefault();
    const colH = e.currentTarget.closest('.ne-col')?.clientHeight ?? 800;
    const startY = e.clientY, startPct = mirrorHeightPct;
    const move = ev => {
        mirrorHeightPct = Math.max(MIRROR_MIN_PCT, Math.min(MIRROR_MAX_PCT, startPct + ((ev.clientY - startY) / colH) * 100));
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
}

function startResizeSide(e) {
    e.preventDefault();
    const startX = e.clientX, startW = sideWidth;
    const move = ev => {
        sideWidth = Math.max(SIDE_MIN, Math.min(SIDE_MAX, startW - (ev.clientX - startX)));
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
}


function isTyping(e) {
    const t = e.target;
    return t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
}

// Returns false when nothing is selected, so the arrow falls through to the playhead.
function nudgeSelection(dTick, dRow) {
    const ids = [...liveSel];
    if (!ids.length) return false;
    const first = pattern.notes.find(n => n.id === ids[0]);
    let dx = 0, dy = 0;
    if (dRow && first) {
        const idx = rowList.findIndex(r => r.x === first.x && r.y === first.y);
        if (idx < 0) return true;
        const target = rowList[idx + dRow];
        if (!target) return true;
        dx = target.x - first.x;
        dy = target.y - first.y;
    }
    const res = E.moveNotes(pattern, ids, { dTick, dx, dy });
    if (!res.ok) { showToast(t('modals.note.cantMove', { reason: res.reason }), 'info', 1600); return true; }
    if (commit(res)) selected = new Set(res.ids);
    return true;
}

function onKey(e) {
    if (!noteEditor.open || !instance) return;

    // the dialog is modal, so Tab must not reach the graph behind it
    if (e.key === 'Tab') { trapTab(e); return; }

    if (isTyping(e)) {
        if (e.key === 'Escape') e.target.blur();
        return;
    }
    if (e.code === 'Space') return;

    e.stopPropagation(); // keep Kinetic's graph shortcuts from firing underneath

    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    const ids = [...liveSel];

    if (e.target instanceof Element && e.target.closest('.ne-minimap')) {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            panByKey(e.key === 'ArrowRight' ? 1 : -1);
            return;
        }
        if (e.key === 'Home' || e.key === 'End') {
            e.preventDefault();
            panByKey(e.key === 'Home' ? 'start' : 'end');
            return;
        }
    }

    if (e.key === 'Escape') {
        if (pop) pop = null;
        else if (selected.size) selected = new Set();
        else closeNoteEditor();
        return;
    }
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redoKinetic() : undoKinetic(); return; }
    if (mod && k === 'y') { e.preventDefault(); redoKinetic(); return; }
    if (mod && k === 'a') { e.preventDefault(); selected = new Set(pattern.notes.map(n => n.id)); return; }
    if (mod && k === 'c') {
        e.preventDefault();
        if (ids.length) { clipboard = E.copyNotes(pattern, ids); showToast(t('modals.note.copied', { count: formatNumber(ids.length) }), 'info', 1200); }
        return;
    }
    if (mod && k === 'v') {
        e.preventDefault();
        if (!clipboard) return;
        const res = E.pasteNotes(pattern, clipboard, Math.round(kinetic.transport.playheadTick));
        if (commit(res)) {
            selected = new Set(res.ids);
            if (res.skipped) showToast(t('modals.note.pastedSkipped', { pasted: formatNumber(res.ids.length), skipped: formatNumber(res.skipped) }), 'info', 2500);
        }
        return;
    }
    if (mod && k === 'd') {
        e.preventDefault();
        if (!ids.length) return;
        const sel = pattern.notes.filter(n => ids.includes(n.id));
        const span = Math.max(...sel.map(n => n.startTick + n.durationTicks)) - Math.min(...sel.map(n => n.startTick));
        const res = E.moveNotes(pattern, ids, { dTick: span }, true);
        if (commit(res)) selected = new Set(res.ids);
        return;
    }
    if (mod && (k === '=' || k === '+')) { e.preventDefault(); zoomBy(ZOOM_STEP); return; }
    if (mod && (k === '-' || k === '_')) { e.preventDefault(); zoomBy(1 / ZOOM_STEP); return; }
    if (mod && k === '0') { e.preventDefault(); fitRoll(); return; }
    if (mod) return;

    if (e.key === 'Delete' || e.key === 'Backspace') {
        if (ids.length && commit(E.deleteNotes(pattern, ids))) selected = new Set();
        return;
    }
    if (k === 'm') { toggleMirror(); return; }

    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const dir = e.key === 'ArrowLeft' ? -1 : 1;
        const step = interval ?? 1;
        if (nudgeSelection(dir * step, 0)) return;
        if (stepWorkflow === 'arrows' && !kinetic.transport.playing) {
            seekTo(E.snapTick(kinetic.transport.playheadTick, interval) + dir * step);
        }
        return;
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        nudgeSelection(0, e.key === 'ArrowUp' ? -1 : 1);
    }
}

function trapTab(e) {
    if (!overlayEl) return;
    const focusables = [...overlayEl.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )].filter(el => el.getClientRects().length);
    if (!focusables.length) return;
    const first = focusables[0], last = focusables[focusables.length - 1];
    const active = document.activeElement;
    const inside = overlayEl.contains(active);
    if (e.shiftKey) {
        if (!inside || active === first || active === modalEl) { e.preventDefault(); last.focus(); }
    } else if (!inside || active === last) {
        e.preventDefault();
        first.focus();
    }
}

$effect(() => {
    if (!noteEditor.open) return;
    const previous = document.activeElement;
    window.addEventListener('keydown', onKey, true);
    const frame = requestAnimationFrame(() => modalEl?.focus());
    return () => {
        window.removeEventListener('keydown', onKey, true);
        cancelAnimationFrame(frame);
        if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
});
</script>

{#snippet cardHead(title, meta, buttonLabel, buttonTitle, expandedNow)}
    <div class="ne-card-head">
        <span class="ne-card-title">{title}</span>
        {#if meta}<span class="ne-card-meta">{meta}</span>{/if}
        <button
            class="al-btn al-btn-sm al-btn-ghost ne-head-btn"
            aria-expanded={expandedNow}
            title={buttonTitle}
            onclick={toggleMirror}
        >{buttonLabel}</button>
    </div>
{/snippet}

{#if noteEditor.open && instance}
<div class="ne-overlay" bind:this={overlayEl}>
    <div class="ne-modal" role="dialog" aria-modal="true" aria-label={t('modals.note.dialogLabel')} tabindex="-1" bind:this={modalEl} onclick={e => e.stopPropagation()}>

        <header class="ne-header">
            <div class="ne-title-group">
                <svg class="ne-title-icon" viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M6 11.8V3.2l6 1.2v6.4" />
                    <ellipse cx="4.2" cy="11.8" rx="1.9" ry="1.6" />
                    <ellipse cx="10.2" cy="10.6" rx="1.9" ry="1.6" />
                </svg>
                <h2 class="ne-title">{instance.label || t('modals.note.titleFallback')}</h2>
                <span class="ne-meta">{t('modals.note.meta', { notes: formatNumber(view.notes.length), selected: formatNumber(liveSel.size), ticks: formatNumber(view.length) })}</span>
                {#if rejected}<span class="ne-warn">{t('modals.note.invalidIgnored', { count: formatNumber(rejected) })}</span>{/if}
            </div>
            <div class="ne-header-actions">
                <button class="al-icon-btn" aria-label={t('modals.note.closeEditor')} title={t('modals.note.closeTitle')} onclick={closeNoteEditor}>✕</button>
            </div>
        </header>

        <div class="ne-main">
            <div class="ne-col">

                {#if mirrorMode === 'expanded'}
                    <section class="ne-band" style="height:{mirrorHeightPct}%">
                        {@render cardHead(t('modals.note.stage'), t('modals.stage.deviceCount', { count: enabledDevices.length }), t('modals.note.minimise'), t('modals.note.minimiseTitle'), true)}
                        <div class="ne-band-stage">
                            <NoteMirror
                                frames={mirrorFrames}
                                {pressed}
                                activeDeviceId={activeFilter}
                                onPress={onPadPress}
                                onRelease={onPadRelease}
                                onCancel={onPadCancel}
                            />
                        </div>
                        <div
                            class="ne-resize ne-resize-h"
                            role="separator"
                            aria-orientation="horizontal"
                            aria-label={t('modals.note.resizeMirror')}
                            onpointerdown={startResizeMirror}
                        ></div>
                    </section>
                {/if}

                <div class="ne-toolbar">
                    <div class="ne-tb-group" role="group" aria-label={t('modals.note.input')}>
                        <span class="ne-tb-label">{t('modals.note.input')}</span>
                        <Segmented size="sm" ariaLabel={t('modals.note.mirrorSource')} value={viewSource} options={SOURCE_OPTIONS} onchange={v => (viewSource = v)} />
                        <Segmented size="sm" ariaLabel={t('modals.note.stepMode')} value={stepWorkflow} options={STEP_OPTIONS} onchange={v => (stepWorkflow = v)} />
                        <button
                            class="ne-rec {recordArmed ? 'on' : ''}"
                            aria-pressed={recordArmed}
                            title={t('modals.note.recordTitle')}
                            onclick={() => (recordArmed = !recordArmed)}
                        ><span class="ne-rec-dot" aria-hidden="true"></span>{t('modals.note.recordButton')}</button>
                    </div>

                    <span class="ne-tb-sep" aria-hidden="true"></span>

                    <div class="ne-tb-group ne-tb-view" role="group" aria-label={t('modals.note.view')}>
                        <span class="ne-tb-label">{t('modals.note.view')}</span>
                        {#if enabledDevices.length > 1}
                            <select class="al-select ne-select" bind:value={deviceFilter} aria-label={t('modals.note.filterRowsByDevice')}>
                                <option value={null}>{t('modals.note.allDevices')}</option>
                                {#each enabledDevices as d (d.id)}
                                    <option value={d.id}>{d.instanceNo}</option>
                                {/each}
                            </select>
                        {/if}
                        <select class="al-select ne-select" bind:value={gridMode} aria-label={t('modals.note.snapGrid')}>
                            {#each SNAP_OPTIONS as o (o.id)}
                                <option value={o.id}>{snapLabel(o.id, o.label)}</option>
                            {/each}
                        </select>
                        <label class="ne-range" title={t('modals.note.rowHeight')}>
                            <span>{t('modals.note.row')}</span>
                            <input type="range" min="16" max="40" step="1" bind:value={rowH} aria-label={t('modals.note.rowHeight')} />
                        </label>
                        <label class="ne-check">
                            <input type="checkbox" checked={view.loop} onchange={e => commit(E.setLoop(pattern, e.currentTarget.checked))} />
                            <span>{t('modals.note.loop')}</span>
                        </label>
                    </div>
                </div>

                <div class="ne-body">
                    <div class="ne-roll" bind:this={rollEl} bind:clientWidth={rollWidth} onwheel={onWheel} onpointerdown={onRollPanDown}>
                        <div class="ne-labels" style="width:{LABEL_W}px">
                            <div class="ne-corner" style="height:{RULER_H}px"></div>
                            {#each layout as entry (entry.id)}
                                {#if entry.type === 'header'}
                                    <button
                                        class="ne-label ne-section-row"
                                        style="height:{rowH}px"
                                        aria-expanded={!entry.collapsed}
                                        onclick={() => toggleGroup(entry.groupId)}
                                    >
                                        <span class="ne-chev" aria-hidden="true">{entry.collapsed ? '▶' : '▼'}</span>
                                        {entry.label}
                                        <span class="ne-count">{entry.count}</span>
                                    </button>
                                {:else}
                                    {@const row = entry.row}
                                    {@const dot = hexFor(view.rowDefaults[row.key])}
                                    <div
                                        class="ne-label {row.orphan ? 'orphan' : ''}"
                                        style="height:{rowH}px"
                                        oncontextmenu={e => openRowMenu(e, row)}
                                        title={row.orphan ? t('modals.note.rowOrphanTitle') : row.deviceIds.length > 1 ? t('modals.note.rowSharedTitle') : t('modals.note.rowColourTitle')}
                                    >
                                        {#if dot}<span class="ne-dot" style="background:{dot}"></span>{/if}
                                        <span class="ne-coord">{row.x},{row.y}{#if row.deviceIds.length > 1}<span class="ne-count">×{row.deviceIds.length}</span>{/if}{#if row.orphan}<span class="ne-count">!</span>{/if}</span>
                                    </div>
                                {/if}
                            {/each}
                        </div>

                        <div class="ne-canvas" style="width:{totalW}px">
                            <div class="ne-ruler" style="height:{RULER_H}px" onpointerdown={onRulerDown}>
                                {#each gridLines.filter(g => g.tier === 'bar') as g (g.t)}
                                    <span class="ne-tick" style="left:{(g.t - originTick) * pxPerTick}px">{g.t}</span>
                                {/each}
                            </div>
                            <svg bind:this={svgEl} width={totalW} height={bodyH} onpointerdown={onSvgDown} oncontextmenu={e => e.preventDefault()}>
                                {#each layout as entry, i (entry.id)}
                                    <rect
                                        x="0" y={i * rowH} width={totalW} height={rowH}
                                        class="ne-row {i % 2 ? 'alt' : ''} {entry.type === 'header' ? 'group' : ''} {entry.type === 'row' && entry.row.orphan ? 'orphan' : ''}"
                                    />
                                {/each}
                                <rect x={(view.length - originTick) * pxPerTick} y="0" width={EXTRA_PX} height={bodyH} class="ne-past" />
                                {#each gridLines as g (g.t)}
                                    <line x1={(g.t - originTick) * pxPerTick} x2={(g.t - originTick) * pxPerTick} y1="0" y2={bodyH} class="ne-grid {g.tier}" />
                                {/each}
                                {#each view.notes as note (note.id)}
                                    {@const i = rowIndex.get(`${note.x},${note.y}`)}
                                    {#if i != null}
                                        <rect
                                            class="ne-note {liveSel.has(note.id) ? 'selected' : ''}"
                                            x={(note.startTick - originTick) * pxPerTick} y={i * rowH + 1}
                                            width={Math.max(2, note.durationTicks * pxPerTick - 1)} height={rowH - 2} rx="2"
                                            fill={colourFor(note)}
                                            opacity={0.3 + 0.7 * note.velocity}
                                            onpointerdown={e => onNoteDown(e, note)}
                                            ondblclick={e => openNoteMenu(e, note)}
                                            oncontextmenu={e => openNoteMenu(e, note)}
                                        />
                                    {/if}
                                {/each}
                                {#each recView as n}
                                    {@const i = rowIndex.get(`${n.x},${n.y}`)}
                                    {#if i != null}
                                        <rect
                                            class="ne-rec-note"
                                            x={(n.startTick - originTick) * pxPerTick} y={i * rowH + 1} height={rowH - 2} rx="2"
                                            width={Math.max(interval ?? 1, (patTime ?? n.startTick) - n.startTick) * pxPerTick}
                                        />
                                    {/if}
                                {/each}
                                {#if boxRect}
                                    <rect
                                        class="ne-box"
                                        x={Math.min(boxRect.x0, boxRect.x1)} y={Math.min(boxRect.y0, boxRect.y1)}
                                        width={Math.abs(boxRect.x1 - boxRect.x0)} height={Math.abs(boxRect.y1 - boxRect.y0)}
                                    />
                                {/if}
                                {#if patTime != null}
                                    <line x1={(patTime - originTick) * pxPerTick} x2={(patTime - originTick) * pxPerTick} y1="0" y2={bodyH} class="ne-playhead" />
                                {/if}
                                <line x1={(view.length - originTick) * pxPerTick} x2={(view.length - originTick) * pxPerTick} y1="0" y2={bodyH} class="ne-length" />
                                <rect class="ne-length-handle" x={(view.length - originTick) * pxPerTick - 4} y="0" width="8" height={bodyH} onpointerdown={onLengthDown} />
                            </svg>
                        </div>
                    </div>
                </div>

                <footer class="ne-footer">
                    <span class="ne-status {recordArmed ? 'armed' : ''}">{inputStatus}</span>
                    {#if !enabledDevices.some(d => d.inputPort)}
                        <span class="ne-legend">{t('modals.note.hardwareInputHint')}</span>
                    {/if}
                    <span class="ne-legend">{t('modals.note.legend')}</span>
                    {#if showMinimap}
                        <div
                            class="ne-minimap"
                            role="slider"
                            tabindex="0"
                            aria-label={t('modals.note.timelinePosition')}
                            aria-valuemin="0"
                            aria-valuemax="100"
                            aria-valuenow={mapPercent}
                            aria-valuetext={t('modals.note.timelineTicks', { from: formatNumber(Math.round(Math.max(0, originTick))), to: formatNumber(Math.round(Math.max(0, originTick) + visibleTicks)) })}
                            onpointerdown={onMapDown}
                            onpointermove={e => { if (mapDrag) navigateMap(e); }}
                            onpointerup={e => { mapDrag = false; if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); }}
                            onpointercancel={() => (mapDrag = false)}
                        >
                            <span class="ne-minimap-track"></span>
                            {#each view.notes as note (note.id)}
                                <i class="ne-minimap-note" style="left:{(note.startTick / Math.max(1, maxNoteTick)) * 100}%; width:{Math.max(1, (note.durationTicks / Math.max(1, maxNoteTick)) * 100)}%"></i>
                            {/each}
                            <span class="ne-minimap-view" style="left:{mapLeft}%; width:{mapWidth * 100}%"></span>
                        </div>
                    {/if}
                    <div class="ne-zoom" role="group" aria-label={t('modals.note.zoom')}>
                        <button class="ne-zoom-btn" onclick={() => zoomBy(1 / ZOOM_STEP)} disabled={pxPerTick <= ZOOM_MIN} aria-label={t('modals.note.zoomOut')} title={t('modals.note.zoomOutTitle')}>−</button>
                        <span class="ne-zoom-pct">{formatPercent(zoomPct / 100)}</span>
                        <button class="ne-zoom-btn" onclick={() => zoomBy(ZOOM_STEP)} disabled={pxPerTick >= ZOOM_MAX} aria-label={t('modals.note.zoomIn')} title={t('modals.note.zoomInTitle')}>+</button>
                        <span class="ne-zoom-sep" aria-hidden="true"></span>
                        <button class="ne-zoom-btn ne-zoom-fit" onclick={fitRoll} aria-label={t('modals.note.fitToWidth')} title={t('modals.note.fitTitle')}>{t('modals.note.fit')}</button>
                    </div>
                </footer>
            </div>

            <div
                class="ne-split"
                role="separator"
                aria-orientation="vertical"
                aria-label={t('modals.note.resizeToolsPanel')}
                onpointerdown={startResizeSide}
            ></div>

            <aside class="ne-side" style="width:{sideWidth}px">
                {#if mirrorMode === 'mini'}
                    <section class="ne-mini">
                        {@render cardHead(t('modals.note.stage'), null, t('modals.note.expand'), t('modals.note.expandTitle'), false)}
                        <div class="ne-mini-stage">
                            <NoteMirror
                                frames={mirrorFrames}
                                {pressed}
                                activeDeviceId={activeFilter}
                                compact
                                onPress={onPadPress}
                                onRelease={onPadRelease}
                                onCancel={onPadCancel}
                            />
                        </div>
                    </section>
                {/if}
                <div class="ne-tools-wrap">
                    <PowerToolsPanel pattern={view} selectedIds={[...liveSel]} apply={onToolResult} />
                </div>
            </aside>
        </div>
    </div>

    {#if pop}
        <div class="ne-pop-catcher" onpointerdown={() => (pop = null)} role="presentation"></div>
        <div class="ne-pop" role="group" aria-label={t('modals.note.colourPicker')} style="left:{Math.max(8, Math.min(pop.x, innerWidth - 270))}px; top:{Math.max(8, Math.min(pop.y, innerHeight - 230))}px">
            <p class="ne-pop-title">
                {pop.target.type === 'row' ? t('modals.note.rowDefault', { row: pop.target.key }) : pop.target.ids.length > 1 ? t('modals.note.noteColourCount', { count: pop.target.ids.length }) : t('modals.note.noteColour')}
            </p>
            <div class="al-swatch-grid">
                {#each swatchGrid as s (s.idx)}
                    <button
                        class="al-swatch {s.idx === 0 ? 'reserved' : ''} {popCurrent?.mode === 'palette' && popCurrent.index === s.idx ? 'current' : ''}"
                        style={s.idx === 0 ? '' : `background:${s.hex}`}
                        disabled={s.idx === 0}
                        onclick={() => applyColour({ mode: 'palette', index: s.idx })}
                        aria-label={t('modals.note.paletteIndex', { index: s.idx })}
                        aria-pressed={popCurrent?.mode === 'palette' && popCurrent.index === s.idx}
                        title={s.idx === 0 ? t('modals.note.indexReserved') : t('modals.note.indexLabel', { index: s.idx })}
                    ></button>
                {/each}
            </div>
            <button class="al-btn al-btn-sm ne-pop-clear" onclick={() => applyColour(null)}>
                {pop.target.type === 'row' ? t('modals.note.clearRowDefault') : t('modals.note.useRowDefault')}
            </button>
        </div>
    {/if}
</div>
{/if}

<style>
.ne-overlay {
    position:        fixed;
    inset:           0;
    z-index:         2300;
    display:         flex;
    align-items:     center;
    justify-content: center;
    background:      var(--color-glass-overlay);
    backdrop-filter:         blur(10px) saturate(1.2);
    -webkit-backdrop-filter: blur(10px) saturate(1.2);
    animation:       al-overlay-in var(--duration-enter) var(--ease-out) both;
    user-select:     none;
    -webkit-user-select: none;
}

.ne-modal {
    width:          98vw;
    height:         96.5vh;
    display:        flex;
    flex-direction: column;
    overflow:       hidden;
    background:     var(--color-glass-modal);
    border:         1px solid var(--color-border-bright);
    border-radius:  var(--radius-xl);
    box-shadow:     var(--shadow-modal);
    backdrop-filter:         blur(20px) saturate(1.4);
    -webkit-backdrop-filter: blur(20px) saturate(1.4);
    animation:      al-modal-in var(--duration-enter) var(--ease-spring) both;
}
.ne-modal:focus { outline: none; }


.ne-header {
    display:         flex;
    align-items:     center;
    justify-content: space-between;
    gap:             12px;
    min-height:      46px;
    padding:         0 var(--space-3) 0 var(--space-4);
    flex-shrink:     0;
    border-bottom:   1px solid var(--color-border);
    background:      var(--color-surface-0);
}
.ne-title-group { display: flex; align-items: center; gap: 9px; min-width: 0; }
.ne-title-icon {
    width:         16px;
    height:        16px;
    flex:          0 0 auto;
    fill:          none;
    stroke:        var(--color-accent);
    stroke-width:  1.4;
    stroke-linecap: round;
}
.ne-title-icon ellipse { fill: var(--color-accent); stroke: none; }
.ne-title {
    font-size:   var(--font-size-md);
    font-weight: var(--font-weight-semibold);
    letter-spacing: -0.005em;
    white-space: nowrap;
    overflow:    hidden;
    text-overflow: ellipsis;
}
.ne-meta { font-size: var(--font-size-xs); color: var(--color-text-secondary); white-space: nowrap; font-variant-numeric: tabular-nums; }
.ne-warn {
    font-size:     var(--font-size-2xs);
    padding:       2px 8px;
    border-radius: var(--radius-full);
    background:    var(--color-warning-subtle);
    border:        1px solid var(--color-warning-border);
    color:         var(--color-warning);
    white-space:   nowrap;
}
.ne-header-actions { display: flex; align-items: center; gap: 6px; }
.ne-sep { width: 1px; height: 18px; background: var(--color-border-bright); margin: 0 4px; }

.ne-main {
    flex:       1;
    min-height: 0;
    display:    flex;
}

.ne-col {
    flex:           1;
    min-width:      0;
    min-height:     0;
    display:        flex;
    flex-direction: column;
    container-type: inline-size;
}

.ne-band {
    position:       relative;
    flex-shrink:    0;
    display:        flex;
    flex-direction: column;
    min-height:     120px;
    border-bottom:  1px solid var(--color-border);
    background:     var(--color-bg-solid);
}
.ne-band-stage { flex: 1; min-height: 0; display: flex; }

.ne-card-head {
    display:       flex;
    align-items:   center;
    gap:           10px;
    height:        34px;
    padding:       0 8px 0 12px;
    flex-shrink:   0;
    border-bottom: 1px solid var(--color-border);
    background:    var(--color-glass-header);
}
.ne-card-title {
    font-size:      var(--font-size-2xs);
    font-weight:    var(--font-weight-semibold);
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color:          var(--color-text-secondary);
}
.ne-card-meta { font-size: var(--font-size-2xs); color: var(--color-text-secondary); }
.ne-head-btn  { margin-left: auto; color: var(--color-text-secondary); }
.ne-head-btn:hover:not(:disabled) { color: var(--color-text); }

.ne-resize {
    position:   absolute;
    left:       0;
    right:      0;
    z-index:    5;
    cursor:     ns-resize;
    background: transparent;
    transition: background var(--duration-fast) var(--ease-smooth);
}
.ne-resize-h { bottom: -4px; height: 8px; }
.ne-resize:hover, .ne-resize:active { background: var(--color-accent-subtle); }

.ne-toolbar {
    display:         flex;
    align-items:     center;
    gap:             10px;
    min-height:      44px;
    padding:         6px 10px;
    flex-shrink:     0;
    border-bottom:   1px solid var(--color-border);
    background:      var(--color-glass-header);
    overflow:        visible;
    flex-wrap:       wrap;
    row-gap:         6px;
}
.ne-tb-group { display: flex; align-items: center; gap: 8px; min-width: 0; flex-shrink: 0; }
.ne-tb-view { margin-left: auto; flex-shrink: 1; }
.ne-tb-sep {
    width:        1px;
    height:       22px;
    flex-shrink:  0;
    background:   var(--color-border);
}
.ne-tb-label {
    font-size:      var(--font-size-2xs);
    font-weight:    var(--font-weight-semibold);
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color:          var(--color-text-secondary);
    white-space:    nowrap;
}

.ne-rec {
    display:       inline-flex;
    align-items:   center;
    gap:           6px;
    height:        30px;
    padding:       0 12px;
    border:        1px solid var(--color-border-bright);
    border-radius: var(--radius-full);
    background:    var(--color-surface-1);
    color:         var(--color-text-secondary);
    font:          inherit;
    font-size:     var(--font-size-xs);
    font-weight:   var(--font-weight-medium);
    cursor:        pointer;
    transition:    background var(--duration-fast) var(--ease-smooth), border-color var(--duration-fast) var(--ease-smooth), color var(--duration-fast) var(--ease-smooth);
}
.ne-rec:hover { background: var(--color-surface-2); color: var(--color-text); }
.ne-rec:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 1px; }
.ne-rec-dot {
    width:         7px;
    height:        7px;
    border-radius: 50%;
    background:    var(--color-danger);
    opacity:       0.55;
}
.ne-rec.on {
    background:   var(--color-danger-subtle);
    border-color: var(--color-danger-border);
    color:        var(--color-danger);
}
.ne-rec.on .ne-rec-dot { opacity: 1; box-shadow: var(--glow-danger); }

.ne-select { width: auto; height: 30px; min-width: 110px; font-size: var(--font-size-sm); }

.ne-range {
    display:     flex;
    align-items: center;
    gap:         6px;
    font-size:   var(--font-size-xs);
    color:       var(--color-text-secondary);
}
.ne-range input { width: 84px; }

.ne-check {
    display:     flex;
    align-items: center;
    gap:         6px;
    font-size:   var(--font-size-xs);
    color:       var(--color-text-secondary);
    cursor:      pointer;
}
.ne-check input { accent-color: var(--color-accent); }

.ne-body {
    flex:       1;
    min-height: 0;
    display:    flex;
    padding:    var(--space-3);
}
.ne-roll {
    position:      relative;
    flex:          1;
    min-width:     0;
    display:       flex;
    overflow:      auto;
    background:    var(--color-bg-solid);
    border:        1px solid var(--color-border);
    border-radius: var(--radius-lg);
    box-shadow:    inset 0 1px 2px rgba(0, 0, 0, 0.12);
}

.ne-labels {
    position:      sticky;
    left:          0;
    z-index:       3;
    flex-shrink:   0;
    background:    var(--color-bg-solid);
    border-right:  1px solid var(--color-border);
}
.ne-corner { position: sticky; top: 0; z-index: 4; background: var(--color-bg-solid); }
.ne-label {
    display:     flex;
    align-items: center;
    gap:         4px;
    width:       100%;
    padding:     0 8px;
    font-size:   var(--font-size-2xs);
    line-height: 1;
    font-variant-numeric: tabular-nums;
    color:       var(--color-text-secondary);
    border:      0;
    background:  transparent;
    text-align:  left;
    overflow:    hidden;
}
.ne-label.orphan { color: var(--color-warning); }
.ne-coord { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ne-count { color: var(--color-text-secondary); margin-left: 3px; }
.ne-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }

button.ne-section-row {
    background:  var(--color-surface-1);
    color:       var(--color-text);
    font-weight: var(--font-weight-semibold);
    cursor:      pointer;
}
button.ne-section-row:hover { background: var(--color-surface-2); }
button.ne-section-row:focus-visible { outline: 2px solid var(--color-accent); outline-offset: -2px; }
.ne-chev { width: 10px; font-size: var(--font-size-2xs); color: var(--color-text-secondary); }

.ne-canvas { position: relative; flex-shrink: 0; }
.ne-ruler {
    position:      sticky;
    top:           0;
    z-index:       2;
    background:    var(--color-bg-solid);
    border-bottom: 1px solid var(--color-border);
    cursor:        pointer;
}
.ne-tick {
    position:       absolute;
    top:            5px;
    padding-left:   3px;
    font-size:      var(--font-size-2xs);
    font-variant-numeric: tabular-nums;
    color:          var(--color-text-secondary);
    pointer-events: none;
}

svg { display: block; cursor: crosshair; }
.ne-row { fill: transparent; }
.ne-row.alt { fill: rgba(255, 255, 255, 0.02); }
.ne-row.group { fill: var(--color-surface-1); }
.ne-row.orphan { fill: var(--color-warning-subtle); }
.ne-past { fill: rgba(0, 0, 0, 0.28); pointer-events: none; }
:global(.light) .ne-past { fill: rgba(26, 23, 19, 0.05); }
.ne-grid { stroke: var(--color-border); pointer-events: none; }
.ne-grid.beat { stroke: var(--color-border-input); }
.ne-grid.bar { stroke: var(--color-border-bright); }
.ne-note { stroke: rgba(0, 0, 0, 0.4); cursor: grab; }
.ne-note.selected { stroke: var(--color-text); stroke-width: 2; }
.ne-rec-note { fill: var(--color-danger); opacity: 0.7; stroke: #fff; pointer-events: none; }
.ne-box {
    fill:             var(--color-accent-subtle);
    stroke:           var(--color-accent);
    stroke-dasharray: 4 3;
    pointer-events:   none;
}
.ne-playhead { stroke: var(--color-accent); pointer-events: none; }
.ne-length { stroke: var(--color-warning); stroke-width: 2; stroke-dasharray: 4 3; pointer-events: none; }
.ne-length-handle { fill: transparent; cursor: ew-resize; }

.ne-footer {
    display:       flex;
    align-items:   center;
    gap:           12px;
    height:        34px;
    padding:       0 12px;
    flex-shrink:   0;
    border-top:    1px solid var(--color-border);
    background:    var(--color-glass-header);
    font-size:     var(--font-size-2xs);
    color:         var(--color-text-dim);
}
.ne-status { color: var(--color-text-secondary); white-space: nowrap; }
.ne-status.armed { color: var(--color-danger); }
.ne-legend {
    flex:           1 1 auto;
    min-width:     0;
    overflow:      hidden;
    text-overflow: ellipsis;
    white-space:   nowrap;
    text-align:    right;
    color:         var(--color-text-secondary);
}
.ne-minimap {
    position:     relative;
    width:        180px;
    height:       18px;
    flex-shrink:  0;
    cursor:       grab;
    touch-action: none;
}
.ne-minimap:focus-visible {
    outline:        2px solid var(--color-accent);
    outline-offset: 2px;
    border-radius:  var(--radius-xs);
}
.ne-minimap::before {
    content:  '';
    position: absolute;
    inset:    -6px 0;
}
.ne-minimap:active { cursor: grabbing; }
.ne-minimap-track {
    position:   absolute;
    left:       0;
    right:      0;
    top:        8px;
    height:     1px;
    background: var(--color-border-bright);
}
.ne-minimap-note {
    position:   absolute;
    top:        5px;
    height:     8px;
    min-width:  2px;
    background: var(--color-accent);
    opacity:    0.7;
}
.ne-minimap-view {
    position:       absolute;
    top:            1px;
    bottom:         1px;
    border:         1px solid var(--color-text-secondary);
    background:     var(--color-surface-2);
    border-radius:  var(--radius-xs);
    pointer-events: none;
}

.ne-zoom {
    display:       flex;
    align-items:   center;
    gap:           1px;
    flex-shrink:   0;
    padding:       2px;
    border:        1px solid var(--color-border);
    border-radius: var(--radius-full);
    background:    var(--color-surface-1);
}
.ne-zoom-btn {
    display:       grid;
    place-items:   center;
    width:         24px;
    height:        24px;
    padding:       0;
    border:        0;
    border-radius: var(--radius-full);
    background:    transparent;
    color:         var(--color-text-secondary);
    font:          inherit;
    font-size:     var(--font-size-md);
    line-height:   1;
    cursor:        pointer;
    transition:    background var(--duration-fast) var(--ease-smooth), color var(--duration-fast) var(--ease-smooth);
}
@media (hover: hover) {
    .ne-zoom-btn:not(:disabled):hover { background: var(--color-surface-3); color: var(--color-text); }
}
.ne-zoom-btn:not(:disabled):active { background: var(--color-surface-2); }
.ne-zoom-btn:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 1px; }
.ne-zoom-btn:disabled { opacity: 0.3; cursor: default; }
.ne-zoom-pct {
    min-width:            42px;
    text-align:           center;
    font-size:            var(--font-size-xs);
    font-variant-numeric: tabular-nums;
    color:                var(--color-text-secondary);
    white-space:          nowrap;
}
.ne-zoom-sep {
    width:      1px;
    height:     12px;
    margin:     0 2px;
    background: var(--color-border);
}
.ne-zoom-fit { width: auto; padding: 0 8px; font-size: var(--font-size-2xs); }

.ne-split {
    position:    relative;
    width:       8px;
    margin:      0 -4px;
    flex-shrink: 0;
    z-index:     6;
    cursor:      ew-resize;
}
.ne-split::after {
    content:    '';
    position:   absolute;
    top:        0;
    bottom:     0;
    left:       3px;
    width:      1px;
    background: var(--color-border);
    transition: background var(--duration-fast) var(--ease-smooth), width var(--duration-fast) var(--ease-smooth);
}
.ne-split:hover::after { background: var(--color-accent-border); width: 2px; left: 3px; }

.ne-side {
    flex-shrink:    0;
    min-height:     0;
    display:        flex;
    flex-direction: column;
    background:     var(--color-glass-header);
}
.ne-mini {
    flex-shrink:   0;
    display:       flex;
    flex-direction: column;
    border-bottom: 1px solid var(--color-border);
    background:    var(--color-bg-solid);
    animation:     al-fade-in var(--duration-base) var(--ease-out) both;
}
.ne-mini-stage {
    height:  clamp(170px, 24vh, 230px);
    display: flex;
}
.ne-tools-wrap {
    flex:       1;
    min-height: 0;
    display:    flex;
    flex-direction: column;
}

.ne-pop-catcher { position: fixed; inset: 0; z-index: 2400; }
.ne-pop {
    position:      fixed;
    z-index:       2401;
    width:         262px;
    padding:       10px;
    background:    var(--color-glass-modal);
    border:        1px solid var(--color-border-bright);
    border-radius: var(--radius-md);
    box-shadow:    var(--shadow-modal);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    animation:     al-fade-in var(--duration-base) var(--ease-out) both;
}
.ne-pop-title {
    margin-bottom: 8px;
    font-size:     var(--font-size-2xs);
    font-weight:   var(--font-weight-semibold);
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color:         var(--color-text-secondary);
}
.ne-pop-clear { margin-top: 8px; width: 100%; }

@container (max-width: 760px) {
    .ne-tb-view { margin-left: 0; }
    .ne-tb-sep { display: none; }
    .ne-legend { display: none; }
    .ne-zoom { margin-left: auto; }
}
</style>