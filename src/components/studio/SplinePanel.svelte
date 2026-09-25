<!-- src/components/studio/SplinePanel.svelte -->
<!--
    automation editor.

      - click a breakpoint to select it, shift/cmd+click to
        multi-select, drag-box select on empty canvas, escape clears.
      - drag a breakpoint (or the whole multi-selection at once) to move it
        in time and value together; shift constrains to whichever axis has
        moved further since the drag started; alt duplicates the dragged
        point(s) first, then drags the clones, leaving the originals in
        place; ctrl/cmd bypasses snapping for that drag.
      - right-click a breakpoint (or the whole selection, if it's part of
        one) deletes it. delete/backspace does the same from the keyboard.
      - double-click empty canvas adds a breakpoint there (only when a
        curve is active).
      - exact breakpoint tick/value/interpolation are editable directly; multiple
        selected shows count + ranges plus nudge/quantise/duplicate/delete.
      - registers as the curve-reveal handler (kineticUiSignals.svelte.js)
        so NodeInspector.svelte's per-param animate control can jump here
-->
<script>
import { onMount, onDestroy } from 'svelte';
import {
    kinetic, currentInstances, addAutoPoint, updateAutoPoint, updateAutoPoints, removeAutoPoints, duplicateAutoPoints, pushKineticUndo,
} from '../../stores/kinetic.svelte.js';
import { NODE_DEFS } from '../../lib/aerolux/kinetic/nodeRegistry.js';
import { INTERP_TYPES, INTERP_LABELS, sampleAutomationLane } from '../../lib/aerolux/kinetic/automation.js';
import { registerCurveRevealHandler, unregisterCurveRevealHandler } from '../../stores/kineticUiSignals.svelte.js';
import { focusKineticSurface, registerKineticKeyboardActions } from '../../stores/kineticKeyboard.svelte.js';

const RULER_H = 20, VALUE_AXIS_W = 42;
let canvasWrapH = $state(0);
let canvasWrapW = $state(0);
const LANE_H = $derived(Math.max(0, canvasWrapH - RULER_H));

let pxPerTick = $state(0.5);
let pxPerValue = $state(0);
let originTick = $state(0);
let originValue = $state(0);
let zoomEaseFrame = 0;
let zoomTargetTick = null;
let zoomTargetValue = null;
function tickToPx(t) { return VALUE_AXIS_W + (t - originTick) * pxPerTick; }
function pxToTick(px) { return originTick + (px - VALUE_AXIS_W) / pxPerTick; }
function valueToY(value, pDesc) {
    const min = pDesc.min ?? 0, max = pDesc.max ?? 1;
    const range = (max - min) || 1;
    const scale = pxPerValue || LANE_H / range;
    const base = pxPerValue ? originValue : max;
    return LANE_H / 2 - (value - base) * scale;
}
function yToValue(y, pDesc) {
    const min = pDesc.min ?? 0, max = pDesc.max ?? 1;
    const scale = pxPerValue || LANE_H / ((max - min) || 1);
    const base = pxPerValue ? originValue : max;
    return base + (LANE_H / 2 - y) / scale;
}
const totalW = $derived(Math.max(1, canvasWrapW));

function animatableParams(def) {
    return Object.entries(def?.params ?? {})
        .filter(([, p]) => ['knob', 'float', 'int'].includes(p.type) && p.animatable === true);
}

// param list (left column) –––––––––––––––––––––––––––––––––––––––––
let query = $state('');
let onlyAnimated = $state(false);

const rows = $derived.by(() => {
    const list = [];
    for (const instance of currentInstances()) {
        const def = NODE_DEFS[instance.nodeId];
        for (const [paramKey, pDesc] of animatableParams(def)) {
            list.push({ instance, def, paramKey, pDesc });
        }
    }
    return list;
});

const filteredRows = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(r => {
        if (onlyAnimated && !(r.instance.automation?.[r.paramKey]?.length)) return false;
        if (!q) return true;
        return `${r.def?.label ?? ''} ${r.pDesc.label}`.toLowerCase().includes(q);
    });
});
// curve browser grouping –––––––––––––––––––––––––––––––––––––––––––
const groupedRows = $derived.by(() => {
    const groups = new Map(); // instanceId -> { instance, def, rows: [] }
    for (const row of filteredRows) {
        const id = row.instance.instanceId;
        if (!groups.has(id)) groups.set(id, { instance: row.instance, def: row.def, rows: [] });
        groups.get(id).rows.push(row);
    }
    return [...groups.values()];
});

let collapsedGroups = $state(new Set());
function toggleGroup(instanceId) {
    const next = new Set(collapsedGroups);
    next.has(instanceId) ? next.delete(instanceId) : next.add(instanceId);
    collapsedGroups = next;
}

function rowKey(instanceId, paramKey) { return `${instanceId}:${paramKey}`; }

let checked = $state(new Set());
let active  = $state(null); // { instanceId, paramKey }
let selectedTicks = $state(new Set()); // breakpoint selection

function toggleChecked(row) {
    const key = rowKey(row.instance.instanceId, row.paramKey);
    const next = new Set(checked);
    if (next.has(key)) {
        next.delete(key);
        if (active && rowKey(active.instanceId, active.paramKey) === key) active = null;
    } else {
        next.add(key);
        active = { instanceId: row.instance.instanceId, paramKey: row.paramKey };
    }
    checked = next;
    selectedTicks = new Set();
}

function selectActive(row) {
    active = { instanceId: row.instance.instanceId, paramKey: row.paramKey };
    const key = rowKey(row.instance.instanceId, row.paramKey);
    if (!checked.has(key)) checked = new Set([...checked, key]);
    selectedTicks = new Set();
}

const visibleRows = $derived(rows.filter(r => checked.has(rowKey(r.instance.instanceId, r.paramKey))));
const activeRow = $derived(
    active ? rows.find(r => r.instance.instanceId === active.instanceId && r.paramKey === active.paramKey) ?? null : null
);
const activeLane = $derived(activeRow ? (activeRow.instance.automation?.[activeRow.paramKey] ?? []) : []);
const selectedPoints = $derived(
    activeLane.filter(p => selectedTicks.has(p.tick)).sort((a, b) => a.tick - b.tick)
);

// curve reveal –––––––––––––––––––––––––––––––––––––––––––––––––––––
onMount(() => {
    const handler = ({ instanceId, paramKey }) => {
        const key = rowKey(instanceId, paramKey);
        if (!checked.has(key)) checked = new Set([...checked, key]);
        active = { instanceId, paramKey };
        selectedTicks = new Set();
    };
    registerCurveRevealHandler(handler);
    return () => unregisterCurveRevealHandler(handler);
});

// snapping –––––––––––––––––––––––––––––––––––––––––––––––––––––––––
const GRID_OPTIONS = [
    { id: 'auto',      label: 'Auto' },
    { id: 'none',      label: 'Off' },
    { id: 'tick',      label: 'Tick (1)' },
    { id: 'sixteenth', label: '1/16 beat' },
    { id: 'eighth',    label: '1/8 beat' },
    { id: 'quarter',   label: '1/4 beat' },
    { id: 'half',      label: '1/2 beat' },
    { id: 'beat',      label: 'Beat' },
    { id: 'bar',       label: 'Bar (4 beats)' },
];
let gridMode = $state('auto');
const MIN_GRID_PX = 12, MAX_GRID_PX = 40; // comfortable on-screen spacing band for 'auto'

function fixedGridInterval(mode) {
    const beat = Math.max(1, kinetic.transport.timeDiv || 96);
    switch (mode) {
        case 'sixteenth': return Math.max(1, Math.round(beat / 16));
        case 'eighth':    return Math.max(1, Math.round(beat / 8));
        case 'quarter':   return Math.max(1, Math.round(beat / 4));
        case 'half':      return Math.max(1, Math.round(beat / 2));
        case 'beat':      return beat;
        case 'bar':       return beat * 4;
        default:          return 1; // 'tick'
    }
}

// candidate steps for 'auto' (smallest to largest) chooses the finest one that is still within MIN_GRID_PX
function autoGridInterval() {
    const beat = Math.max(1, kinetic.transport.timeDiv || 96);
    const candidates = [1, beat / 16, beat / 8, beat / 4, beat / 2, beat, beat * 4, beat * 16].map(v => Math.max(1, Math.round(v)));
    const target = Math.sqrt(MIN_GRID_PX * MAX_GRID_PX); // geometric mean of the comfort band
    let best = candidates[0], bestDiff = Infinity;
    for (const step of candidates) {
        const diff = Math.abs(Math.log((step * pxPerTick) / target));
        if (diff < bestDiff) { bestDiff = diff; best = step; }
    }
    return best;
}
function activeGridInterval() {
    // null = no grid at all ('none')
    if (gridMode === 'none') return null;
    if (gridMode === 'auto') return autoGridInterval();
    return fixedGridInterval(gridMode);
}

function snapInterval() {
    return activeGridInterval() ?? 1; // dragging still lands on a whole tick even with the grid display off
}
function snapTick(tick, bypass = false) {
    const t = bypass ? tick : Math.round(tick / snapInterval()) * snapInterval();
    return Math.max(0, Math.round(t));
}

// grid + value axis ––––––––––––––––––––––––––––––––––––––––––––––––
const valueAxisLines = $derived.by(() => {
    if (!activeRow) return [];
    const min = activeRow.pDesc.min ?? 0, max = activeRow.pDesc.max ?? 1;
    const range = max - min || 1;
    const step = pxPerValue > 0 ? range / 5 : range / 2;
    const base = pxPerValue > 0 ? originValue : max;
    const values = new Set([min, max, (min + max) / 2]);
    for (let i = -30; i <= 30; i++) {
        const value = base + i * step;
        const y = valueToY(value, activeRow.pDesc);
        if (y >= 0 && y <= LANE_H && value >= min && value <= max) values.add(value);
    }
    return [...values].map(v => ({ value: v, label: Number(v.toFixed(3)).toString(), y: valueToY(v, activeRow.pDesc) }))
        .filter(v => v.y >= 0 && v.y <= LANE_H);
});
const playheadX = $derived(tickToPx(kinetic.transport.playheadTick));
const visibleGridLines = $derived.by(() => {
    const minor = activeGridInterval();
    if (minor == null || !canvasWrapW) return [];
    const left = Math.floor(pxToTick(VALUE_AXIS_W) / minor) * minor;
    const right = pxToTick(canvasWrapW) + minor;
    const beat = Math.max(1, kinetic.transport.timeDiv || 96), bar = beat * 4;
    const lines = [];
    for (let t = left, count = 0; t <= right && count < 500; t += minor, count++) {
        lines.push({ tick: t, tier: t % bar === 0 ? 'bar' : t % beat === 0 ? 'beat' : 'minor' });
    }
    return lines;
});
const gridLines = $derived(visibleGridLines);
const splineNeedsMinimap = $derived(
    originTick > 0 || originTick + Math.max(0, canvasWrapW - VALUE_AXIS_W) / pxPerTick < kinetic.transport.totalDuration ||
    (activeLane.some(p => tickToPx(p.tick) < VALUE_AXIS_W || tickToPx(p.tick) > canvasWrapW))
);

let splineMapDrag = false;
function splineMapNavigate(e) {
    if (!canvasWrapEl || !activeRow) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const inset = 6;
    const q = Math.max(0, Math.min(1, (e.clientX - rect.left - inset) / Math.max(1, rect.width - inset * 2)));
    const minT = Math.min(0, ...activeLane.map(p => p.tick));
    const maxT = Math.max(kinetic.transport.totalDuration, ...activeLane.map(p => p.tick));
    originTick = minT + q * (maxT - minT) - (canvasWrapW - VALUE_AXIS_W) / pxPerTick / 2;
}

// eased curve path –––––––––––––––––––––––––––––––––––––––––––––––––
function lanePath(lane, pDesc) {
    if (!lane?.length) return '';
    const endPx = totalW;
    if (lane.length === 1) {
        const y = valueToY(lane[0].value, pDesc);
        return `M ${VALUE_AXIS_W} ${y} L ${endPx} ${y}`;
    }
    const rawMinPx = tickToPx(lane[0].tick), rawMaxPx = tickToPx(lane[lane.length - 1].tick);
    const minPx = Math.max(VALUE_AXIS_W, rawMinPx), maxPx = Math.min(endPx, rawMaxPx);
    if (maxPx < minPx) {
        const value = rawMinPx > endPx ? lane[0].value : lane[lane.length - 1].value;
        const y = valueToY(value, pDesc);
        return `M ${VALUE_AXIS_W} ${y} L ${endPx} ${y}`;
    }
    const stepPx = 4; // sample every 4 canvas px
    let d = '';
    for (let px = minPx; px <= maxPx; px += stepPx) {
        const v = sampleAutomationLane(lane, pxToTick(px), lane[0].value);
        d += `${px === minPx ? 'M' : 'L'} ${px} ${valueToY(v, pDesc)} `;
    }
    const firstY = valueToY(lane[0].value, pDesc), lastY = valueToY(lane[lane.length - 1].value, pDesc);
    const pre  = minPx > VALUE_AXIS_W ? `M ${VALUE_AXIS_W} ${firstY} L ${minPx} ${firstY} ` : '';
    const post = maxPx < endPx ? `M ${maxPx} ${lastY} L ${endPx} ${lastY} ` : '';
    return pre + d + post;
}

function previewLane(lane, instanceId, paramKey) {
    if (pointDrag?.instanceId !== instanceId || pointDrag.paramKey !== paramKey || !pointDrag.pendingPatches?.length) return lane;
    const patches = new Map(pointDrag.pendingPatches.map(p => [p.originalTick, p]));
    return lane
        .map(point => {
            const patch = patches.get(point.tick);
            return patch ? { ...point, tick: patch.tick, value: patch.value } : point;
        })
        .sort((a, b) => a.tick - b.tick);
}

// refs –––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––
let canvasEl    = $state(null);
let canvasWrapEl = $state(null);

// box select –––––––––––––––––––––––––––––––––––––––––––––––––––––––
let boxSelect = $state(null); // {startX,startY,endX,endY,additive} in canvas-local px, or null

function onCanvasPointerDown(e) {
    if (!canvasEl || (e.button !== 0 && e.button !== 1)) return;
    if (e.target !== canvasEl && !e.target.classList?.contains('sp-canvas-bg')) return;
    if (e.altKey || e.button === 1) {
        panDrag = { x: e.clientX, y: e.clientY, originTick, originValue };
        window.addEventListener('pointermove', onPanMove);
        window.addEventListener('pointerup', onPanUp);
        e.preventDefault();
        return;
    }
    const rect = canvasEl.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    boxSelect = { startX: x, startY: y, endX: x, endY: y, additive: e.shiftKey || e.metaKey || e.ctrlKey };
    window.addEventListener('pointermove', onBoxSelectMove);
    window.addEventListener('pointerup', onBoxSelectUp);
}
let panDrag = null;
function onPanMove(e) {
    if (!panDrag) return;
    const dx = e.clientX - panDrag.x, dy = e.clientY - panDrag.y;
    originTick = panDrag.originTick - dx / pxPerTick;
    if (activeRow && pxPerValue > 0) originValue = panDrag.originValue + dy / pxPerValue;
}
function onPanUp() {
    panDrag = null;
    window.removeEventListener('pointermove', onPanMove);
    window.removeEventListener('pointerup', onPanUp);
}
function onBoxSelectMove(e) {
    if (!boxSelect || !canvasEl) return;
    const rect = canvasEl.getBoundingClientRect();
    boxSelect = { ...boxSelect, endX: e.clientX - rect.left, endY: e.clientY - rect.top };
}
function onBoxSelectUp() {
    if (boxSelect && activeRow) {
        const x0 = Math.min(boxSelect.startX, boxSelect.endX), x1 = Math.max(boxSelect.startX, boxSelect.endX);
        const y0 = Math.min(boxSelect.startY, boxSelect.endY), y1 = Math.max(boxSelect.startY, boxSelect.endY);
        const moved = (x1 - x0) > 2 || (y1 - y0) > 2;
        if (moved) {
            const hit = activeLane
                .filter(p => {
                    const px = tickToPx(p.tick), py = valueToY(p.value, activeRow.pDesc);
                    return px >= x0 && px <= x1 && py >= y0 && py <= y1;
                })
                .map(p => p.tick);
            selectedTicks = boxSelect.additive ? new Set([...selectedTicks, ...hit]) : new Set(hit);
        } else if (!boxSelect.additive) {
            selectedTicks = new Set(); // plain click on empty canvas: clear selection
        }
    }
    boxSelect = null;
    window.removeEventListener('pointermove', onBoxSelectMove);
    window.removeEventListener('pointerup', onBoxSelectUp);
}

function onCanvasDblClick(e) {
    if (!activeRow || !canvasEl) return;
    const rect = canvasEl.getBoundingClientRect();
    const tick = snapTick(Math.round(pxToTick(e.clientX - rect.left)), e.metaKey || e.ctrlKey);
    const value = yToValue(e.clientY - rect.top, activeRow.pDesc);
    addAutoPoint(activeRow.instance.instanceId, activeRow.paramKey, tick, value);
    selectedTicks = new Set([tick]);
}

function onCanvasWheel(e) {
    if (!canvasEl) return;
    e.preventDefault();
    const rect = canvasEl.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const tickAtCursor = pxToTick(mx);
    const valueAtCursor = activeRow ? yToValue(my, activeRow.pDesc) : 0;
    const delta = Math.max(-120, Math.min(120, e.deltaY));
    const factor = Math.exp(-delta * 0.0022);
    if (e.shiftKey && activeRow) {
        const range = (activeRow.pDesc.max ?? 1) - (activeRow.pDesc.min ?? 0) || 1;
        const current = pxPerValue || LANE_H / range;
        const next = Math.max(0.02, Math.min(20000, current * factor));
        zoomTargetValue = valueAtCursor - (LANE_H / 2 - my) / next;
        zoomTargetTick = originTick;
        animateZoom(pxPerTick, next);
    } else {
        const next = Math.max(0.005, Math.min(240, pxPerTick * factor));
        zoomTargetTick = tickAtCursor - (mx - VALUE_AXIS_W) / next;
        zoomTargetValue = originValue;
        animateZoom(next, pxPerValue);
    }
}

function animateZoom(nextTickScale, nextValueScale) {
    cancelAnimationFrame(zoomEaseFrame);
    const startTickScale = pxPerTick, startValueScale = pxPerValue;
    const startTickOrigin = originTick, startValueOrigin = originValue;
    const endTickOrigin = zoomTargetTick ?? originTick, endValueOrigin = zoomTargetValue ?? originValue;
    const start = performance.now(), duration = 90;
    const ease = t => 1 - Math.pow(1 - t, 3);
    const step = now => {
        const t = Math.min(1, (now - start) / duration), p = ease(t);
        pxPerTick = startTickScale + (nextTickScale - startTickScale) * p;
        pxPerValue = startValueScale + (nextValueScale - startValueScale) * p;
        originTick = startTickOrigin + (endTickOrigin - startTickOrigin) * p;
        originValue = startValueOrigin + (endValueOrigin - startValueOrigin) * p;
        if (t < 1) zoomEaseFrame = requestAnimationFrame(step);
        else zoomEaseFrame = 0;
    };
    zoomEaseFrame = requestAnimationFrame(step);
}

function zoomToFit() {
    if (!activeRow || !canvasWrapEl) return;
    const points = activeLane.length ? activeLane : [{ tick: 0 }, { tick: kinetic.transport.totalDuration }];
    const minT = Math.min(0, ...points.map(p => p.tick));
    const maxT = Math.max(kinetic.transport.totalDuration, ...points.map(p => p.tick));
    const span = Math.max(1, maxT - minT);
    const containerW = Math.max(1, canvasWrapEl.clientWidth - VALUE_AXIS_W - 24);
    pxPerTick = Math.max(0.005, Math.min(240, containerW / span));
    originTick = minT - 12 / pxPerTick;
    const minV = activeLane.length ? Math.min(...activeLane.map(p => p.value)) : (activeRow.pDesc.min ?? 0);
    const maxV = activeLane.length ? Math.max(...activeLane.map(p => p.value)) : (activeRow.pDesc.max ?? 1);
    const paramMin = activeRow.pDesc.min ?? 0, paramMax = activeRow.pDesc.max ?? 1;
    const valueSpan = Math.max((paramMax - paramMin) * 0.15, maxV - minV, 0.001);
    pxPerValue = Math.min((LANE_H - 32) / valueSpan, LANE_H / ((paramMax - paramMin) || 1));
    originValue = (minV + maxV) / 2;
    if (canvasWrapEl) { canvasWrapEl.scrollLeft = 0; canvasWrapEl.scrollTop = 0; }
}

// breakpoint selection + drag ––––––––––––––––––––––––––––––––––––––
function toggleSelect(tick) {
    const next = new Set(selectedTicks);
    next.has(tick) ? next.delete(tick) : next.add(tick);
    selectedTicks = next;
}

let pointDrag = $state(null);

function startPointDrag(e, row, point) {
    e.stopPropagation();
    if (e.button !== 0) return;

    if (e.shiftKey || e.metaKey || e.ctrlKey) {
        toggleSelect(point.tick); // modifier-click: selection only
        return;
    }

    let dragTicks;
    if (selectedTicks.has(point.tick) && selectedTicks.size > 1) {
        dragTicks = [...selectedTicks]; // plain click on an already-multi-selected point drags the whole selection
    } else {
        selectedTicks = new Set([point.tick]);
        dragTicks = [point.tick];
    }

    const lane = row.instance.automation?.[row.paramKey] ?? [];
    let origins = dragTicks.map(t => {
        const p = lane.find(pp => pp.tick === t);
        return { currentTick: t, origValue: p?.value ?? 0 };
    });

    if (e.altKey) {
        // duplicate first (tiny +1 tick nudge so the clones don't just
        // overwrite the originals), then drag the clones from there
        const newTicks = duplicateAutoPoints(row.instance.instanceId, row.paramKey, dragTicks, 1);
        origins = newTicks.map((t, i) => ({ currentTick: t, origValue: origins[i]?.origValue ?? 0 }));
        selectedTicks = new Set(newTicks);
    }

    pointDrag = {
        instanceId: row.instance.instanceId, paramKey: row.paramKey, pDesc: row.pDesc,
        startX: e.clientX, startY: e.clientY,
        origins: origins.map(o => ({ ...o, startTick: o.currentTick })),
    };
    pushKineticUndo();
    e.preventDefault();
    window.addEventListener('blur', onPointDragUp, { once: true });
    window.addEventListener('pointermove', onPointDragMove);
    window.addEventListener('pointerup', onPointDragUp);
    window.addEventListener('pointercancel', onPointDragUp);
}

function onPointDragMove(e) {
    if (!pointDrag) return;
    const dxPx = e.clientX - pointDrag.startX;
    const dyPx = e.clientY - pointDrag.startY;
    const range = ((pointDrag.pDesc.max ?? 1) - (pointDrag.pDesc.min ?? 0)) || 1;

    // convert pointer displacement to a displacement in timeline space
    let dTick  = dxPx / pxPerTick;
    const valueScale = pxPerValue || LANE_H / range;
    let dValue = -dyPx / valueScale;

    if (e.shiftKey) {
        if (Math.abs(dxPx) >= Math.abs(dyPx)) dValue = 0; else dTick = 0;
    }

    const bypassSnap = e.metaKey || e.ctrlKey;
    const patches = [];
    const movingTicks = new Set(pointDrag.origins.map(o => o.startTick));
    const occupiedTicks = new Set((currentInstances().find(n => n.instanceId === pointDrag.instanceId)
        ?.automation?.[pointDrag.paramKey] ?? [])
        .filter(p => !movingTicks.has(p.tick))
        .map(p => p.tick));
    const reservedTicks = new Set(occupiedTicks);
    for (const origin of pointDrag.origins) {
        let newTick = snapTick(origin.startTick + dTick, bypassSnap);
        if (reservedTicks.has(newTick)) newTick = origin.startTick;
        reservedTicks.add(newTick);
        const newValue = origin.origValue + dValue;
        patches.push({ originalTick: origin.startTick, tick: newTick, value: newValue });
    }
    // keep the graph model and keyed svg nodes untouched while the pointer is moving
    pointDrag = { ...pointDrag, pendingPatches: patches };
    selectedTicks = new Set(patches.map(p => p.tick));
}

function onPointDragUp() {
    if (pointDrag?.pendingPatches?.length) {
        updateAutoPoints(pointDrag.instanceId, pointDrag.paramKey, pointDrag.pendingPatches);
    }
    pointDrag = null;
    window.removeEventListener('blur', onPointDragUp);
    window.removeEventListener('pointermove', onPointDragMove);
    window.removeEventListener('pointerup', onPointDragUp);
    window.removeEventListener('pointercancel', onPointDragUp);
}

function onPointContextMenu(e, row, point) {
    e.preventDefault();
    e.stopPropagation();
    const ticks = (selectedTicks.has(point.tick) && selectedTicks.size > 1) ? [...selectedTicks] : [point.tick];
    removeAutoPoints(row.instance.instanceId, row.paramKey, ticks);
    selectedTicks = new Set([...selectedTicks].filter(t => !ticks.includes(t)));
}

// numeric inspector (below canvas) –––––––––––––––––––––––––––––––––
function commitSinglePoint(field, value) {
    if (selectedPoints.length !== 1 || !activeRow) return;
    const p = selectedPoints[0];
    const patch = {};
    if (field === 'tick')   patch.tick   = Math.max(0, Math.round(value));
    if (field === 'value')  patch.value  = Math.max(activeRow.pDesc.min ?? 0, Math.min(activeRow.pDesc.max ?? 1, value));
    if (field === 'interp') patch.interp = value;
    updateAutoPoint(activeRow.instance.instanceId, activeRow.paramKey, p.tick, patch);
    if (patch.tick != null) selectedTicks = new Set([patch.tick]);
}

function multiNudgeTick(delta) {
    if (!activeRow) return;
    const newTicks = [];
    for (const p of selectedPoints) {
        const newTick = Math.max(0, p.tick + delta);
        updateAutoPoint(activeRow.instance.instanceId, activeRow.paramKey, p.tick, { tick: newTick });
        newTicks.push(newTick);
    }
    selectedTicks = new Set(newTicks);
}
function multiNudgeValue(delta) {
    if (!activeRow) return;
    const min = activeRow.pDesc.min ?? 0, max = activeRow.pDesc.max ?? 1;
    for (const p of selectedPoints) {
        updateAutoPoint(activeRow.instance.instanceId, activeRow.paramKey, p.tick, { value: Math.max(min, Math.min(max, p.value + delta)) });
    }
}
function quantiseSelected() {
    if (!activeRow) return;
    const interval = snapInterval();
    const newTicks = [];
    for (const p of selectedPoints) {
        const newTick = Math.round(p.tick / interval) * interval;
        updateAutoPoint(activeRow.instance.instanceId, activeRow.paramKey, p.tick, { tick: newTick });
        newTicks.push(newTick);
    }
    selectedTicks = new Set(newTicks);
}
function deleteSelected() {
    if (!activeRow || !selectedTicks.size) return;
    removeAutoPoints(activeRow.instance.instanceId, activeRow.paramKey, [...selectedTicks]);
    selectedTicks = new Set();
}
function duplicateSelected() {
    if (!activeRow || !selectedTicks.size) return;
    const offset = Math.max(1, snapInterval());
    selectedTicks = new Set(duplicateAutoPoints(activeRow.instance.instanceId, activeRow.paramKey, [...selectedTicks], offset));
}

// multi-select transform operations ––––––––––––––––––––––––––––––––
// all of these operate on `selectedPoints` (already sorted by tick) and
// route every change through updateAutoPoint
let showTransforms   = $state(false);
let scaleTimeFactor  = $state(1.5);
let scaleValueFactor = $state(1.5);
let offsetTimeAmount = $state(16);
let offsetValueAmount = $state(0.1);

function applyToSelected(mapFn) {
    if (!activeRow || selectedPoints.length < 1) return;
    const pts = selectedPoints; // snapshot, sorted 
    const min = activeRow.pDesc.min ?? 0, max = activeRow.pDesc.max ?? 1;
    const newTicks = [];
    for (let i = 0; i < pts.length; i++) {
        const patch = mapFn(pts[i], i, pts);
        const out = {};
        if (patch.tick  != null) out.tick  = Math.max(0, Math.round(patch.tick));
        if (patch.value != null) out.value = Math.max(min, Math.min(max, patch.value));
        updateAutoPoint(activeRow.instance.instanceId, activeRow.paramKey, pts[i].tick, out);
        newTicks.push(out.tick ?? pts[i].tick);
    }
    selectedTicks = new Set(newTicks);
}

// scales tick spacing around the first selected point (anchored)
function scaleTime() {
    if (selectedPoints.length < 2) return;
    const anchor = selectedPoints[0].tick;
    applyToSelected(p => ({ tick: anchor + (p.tick - anchor) * scaleTimeFactor }));
}
// scales values around the midpoint of the selection's own min/max (not the param's full range)
function scaleValue() {
    if (!selectedPoints.length) return;
    const vals = selectedPoints.map(p => p.value);
    const anchor = (Math.min(...vals) + Math.max(...vals)) / 2;
    applyToSelected(p => ({ value: anchor + (p.value - anchor) * scaleValueFactor }));
}
function offsetTime()  { applyToSelected(p => ({ tick: p.tick + offsetTimeAmount })); }
function offsetValue() { applyToSelected(p => ({ value: p.value + offsetValueAmount })); }

// sets every selected point to the same value (average)
function flattenSelected() {
    if (!selectedPoints.length) return;
    const avg = selectedPoints.reduce((s, p) => s + p.value, 0) / selectedPoints.length;
    applyToSelected(() => ({ value: avg }));
}
// mirrors the values across the selection in time-order (ticks stay at the same place)
function reverseSelected() {
    if (selectedPoints.length < 2) return;
    const reversedValues = [...selectedPoints].reverse().map(p => p.value);
    applyToSelected((p, i) => ({ value: reversedValues[i] }));
}
// flips every selected value around the param's own min/max midpoint
function invertSelected() {
    if (!activeRow) return;
    const min = activeRow.pDesc.min ?? 0, max = activeRow.pDesc.max ?? 1;
    applyToSelected(p => ({ value: min + max - p.value }));
}
// rescales the selection's own value span to fill the param's full min..max range
function normaliseSelected() {
    if (!activeRow || selectedPoints.length < 2) return;
    const min = activeRow.pDesc.min ?? 0, max = activeRow.pDesc.max ?? 1;
    const vals = selectedPoints.map(p => p.value);
    const srcMin = Math.min(...vals), srcMax = Math.max(...vals);
    const srcRange = (srcMax - srcMin) || 1;
    applyToSelected(p => ({ value: min + ((p.value - srcMin) / srcRange) * (max - min) }));
}
// re-spaces selected ticks evenly between the first and last selected tick
function distributeEvenly() {
    if (selectedPoints.length < 3) return; // fewer than 3 has nothing meaningful to distribute
    const first = selectedPoints[0].tick, last = selectedPoints[selectedPoints.length - 1].tick;
    const step = (last - first) / (selectedPoints.length - 1);
    applyToSelected((p, i) => ({ tick: first + step * i }));
}

// moving-average pass over values only (ticks untouched)
let smoothWindow = $state(1);
function smoothSelected() {
    if (selectedPoints.length < 3) return;
    const pts = selectedPoints;
    const w = Math.max(1, Math.round(smoothWindow));
    applyToSelected((p, i) => {
        const lo = Math.max(0, i - w), hi = Math.min(pts.length - 1, i + w);
        let sum = 0;
        for (let j = lo; j <= hi; j++) sum += pts[j].value;
        return { value: sum / (hi - lo + 1) };
    });
}

// removes almost-redundant points
// a point is dropped if its value is within 'simplifyTolerance'
// first and last points are always kept
let simplifyTolerance = $state(0.02);
function simplifySelected() {
    if (!activeRow || selectedPoints.length < 3) return;
    const pts = selectedPoints;
    const min = activeRow.pDesc.min ?? 0, max = activeRow.pDesc.max ?? 1;
    const tol = simplifyTolerance * ((max - min) || 1);

    const keep = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
        const prev = keep[keep.length - 1];
        const next = pts[i + 1];
        const span = next.tick - prev.tick;
        const expected = span === 0 ? prev.value : prev.value + (pts[i].tick - prev.tick) / span * (next.value - prev.value);
        if (Math.abs(pts[i].value - expected) > tol) keep.push(pts[i]);
    }
    keep.push(pts[pts.length - 1]);

    const removedTicks = pts.filter(p => !keep.includes(p)).map(p => p.tick);
    if (removedTicks.length) {
        removeAutoPoints(activeRow.instance.instanceId, activeRow.paramKey, removedTicks);
        selectedTicks = new Set(keep.map(p => p.tick));
    }
}

// clipboard ––––––––––––––––––––––––––––––––––––––––––––––––––––––––
let clipboard = $state(null); // { points: [{relTick, normValue, interp}] } | null
let pasteOffsetAmount = $state(16);

function copySelected() {
    if (!activeRow || selectedPoints.length < 1) return;
    const min = activeRow.pDesc.min ?? 0, max = activeRow.pDesc.max ?? 1;
    const range = (max - min) || 1;
    const baseTick = selectedPoints[0].tick;
    clipboard = {
        points: selectedPoints.map(p => ({
            relTick: p.tick - baseTick,
            normValue: (p.value - min) / range,
            interp: p.interp ?? 'linear',
        })),
    };
}
function cutSelected() {
    copySelected();
    deleteSelected();
}
function pasteAt(anchorTick) {
    if (!clipboard || !activeRow) return;
    const min = activeRow.pDesc.min ?? 0, max = activeRow.pDesc.max ?? 1;
    const range = max - min;
    const newTicks = [];
    for (const cp of clipboard.points) {
        const tick = Math.max(0, Math.round(anchorTick + cp.relTick));
        const value = Math.max(min, Math.min(max, min + cp.normValue * range));
        addAutoPoint(activeRow.instance.instanceId, activeRow.paramKey, tick, value, cp.interp);
        newTicks.push(tick);
    }
    selectedTicks = new Set(newTicks);
}
function pasteAtPlayhead() { pasteAt(kinetic.transport.playheadTick); }
function pasteWithOffset()  { pasteAt(kinetic.transport.playheadTick + pasteOffsetAmount); }

// keyboard –––––––––––––––––––––––––––––––––––––––––––––––––––––––––
const splineKeyboardActions = {
    duplicate: () => { if (activeRow) duplicateSelected(); },
    copy: () => { if (activeRow) copySelected(); },
    cut: () => { if (activeRow) cutSelected(); },
    paste: () => { if (activeRow) pasteAtPlayhead(); },
    delete: () => { if (activeRow && selectedTicks.size) deleteSelected(); },
    escape: () => { selectedTicks = new Set(); boxSelect = null; },
    arrow: (key, shift) => {
        if (!activeRow || !selectedTicks.size) return;
        if (key === 'ArrowLeft') multiNudgeTick(-(shift ? snapInterval() : 1));
        else if (key === 'ArrowRight') multiNudgeTick(shift ? snapInterval() : 1);
        else if (key === 'ArrowUp') multiNudgeValue(((activeRow.pDesc.max ?? 1) - (activeRow.pDesc.min ?? 0)) * (shift ? 0.1 : 0.01));
        else if (key === 'ArrowDown') multiNudgeValue(-((activeRow.pDesc.max ?? 1) - (activeRow.pDesc.min ?? 0)) * (shift ? 0.1 : 0.01));
    },
};
let unregisterSplineKeys;
onMount(() => { unregisterSplineKeys = registerKineticKeyboardActions('spline', splineKeyboardActions); });
onDestroy(() => unregisterSplineKeys?.());
</script>

<div class="sp-shell" onpointerdown={() => focusKineticSurface('spline')}>
    <div class="sp-list">
        <div class="sp-list-header">
            <span class="al-label" style="margin:0">Animatable params</span>
            <input class="al-input" style="margin-top:6px;height:26px;font-size:11px;width:100%" type="text" placeholder="Search…" bind:value={query} />
            <label class="al-checkbox-label" style="margin-top:6px;font-size:11px">
                <input type="checkbox" bind:checked={onlyAnimated} />
                Only animated
            </label>
        </div>
        {#if !filteredRows.length}
            <p class="al-hint-text" style="padding:12px">No matching params.</p>
        {/if}
        {#each groupedRows as group}
            {@const collapsed = collapsedGroups.has(group.instance.instanceId)}
            <button class="sp-group-header" onclick={() => toggleGroup(group.instance.instanceId)}>
                <span class="sp-group-chevron">{collapsed ? '▸' : '▾'}</span>
                <span class="sp-row-dot" style="background:{group.def?.color ?? '#888'}"></span>
                <span class="sp-group-label">{group.def?.icon} {group.instance.label || group.def?.label || group.instance.nodeId}</span>
                <span class="sp-group-count">{group.rows.length}</span>
            </button>
            {#if !collapsed}
                {#each group.rows as row}
                    {@const key = rowKey(row.instance.instanceId, row.paramKey)}
                    {@const isChecked = checked.has(key)}
                    {@const isActive = active && rowKey(active.instanceId, active.paramKey) === key}
                    {@const lane = row.instance.automation?.[row.paramKey]}
                    <div class="sp-row {isActive ? 'active' : ''}" onclick={() => selectActive(row)}>
                        <input type="checkbox" checked={isChecked} onclick={e => { e.stopPropagation(); toggleChecked(row); }} />
                        <span class="sp-row-label">{row.pDesc.label}</span>
                        {#if lane?.length}<span class="sp-row-count">{lane.length}</span>{/if}
                    </div>
                {/each}
            {/if}
        {/each}
    </div>

    <div class="sp-main">
        <div class="sp-toolbar">
            <span class="al-dim" style="font-size:10px">Grid</span>
            <select class="al-select" style="width:100px;height:24px;font-size:11px" bind:value={gridMode} title="Controls both what's drawn and what dragging snaps to">
                {#each GRID_OPTIONS as opt}<option value={opt.id}>{opt.label}</option>{/each}
            </select>
            <button class="al-btn al-btn-sm" onclick={zoomToFit} disabled={!activeRow}>⤢ Fit</button>
            <span class="sp-nav-hint">⌥/middle drag pan · wheel zoom · ⇧ wheel value</span>
            {#if clipboard}
                <button class="al-btn al-btn-sm" onclick={pasteAtPlayhead} disabled={!activeRow} title="Paste at playhead (Ctrl/Cmd+V)">📋 Paste</button>
                <div class="sp-paste-offset">
                    <input type="number" class="al-num-input" style="width:44px" bind:value={pasteOffsetAmount} step="1" />
                    <button class="al-btn al-btn-sm" onclick={pasteWithOffset} disabled={!activeRow} title="Paste at playhead + offset">Paste w/ offset</button>
                </div>
            {/if}
            <span class="al-dim" style="font-size:10px;margin-left:auto">
                {selectedTicks.size ? `${selectedTicks.size} selected` : 'Dbl-click to add · drag to move · ⇧ constrain · ⌥ duplicate'}
            </span>
        </div>

        <div class="sp-canvas-wrap" bind:this={canvasWrapEl} bind:clientHeight={canvasWrapH} bind:clientWidth={canvasWrapW}>
            <div class="sp-ruler" style="width:{totalW}px">
                <span class="sp-axis-label">TIME</span>
                {#each gridLines.filter(g => g.tier === 'bar') as g}
                    <span class="sp-tick-label" style="left:{tickToPx(g.tick)}px">{g.tick}</span>
                {/each}
            </div>
            <svg
                bind:this={canvasEl}
                class="sp-canvas"
                width={totalW} height={LANE_H}
                onpointerdown={onCanvasPointerDown}
                ondblclick={onCanvasDblClick}
                onwheel={onCanvasWheel}
                oncontextmenu={e => e.preventDefault()}
            >
                <rect class="sp-canvas-bg" width={totalW} height={LANE_H} />

                {#each gridLines as g}
                    <line x1={tickToPx(g.tick)} x2={tickToPx(g.tick)} y1="0" y2={LANE_H} class="sp-grid-line {g.tier}" />
                {/each}
                {#each valueAxisLines as vl}
                    <line x1="0" x2={totalW} y1={vl.y} y2={vl.y} class="sp-value-line" />
                    <text x="4" y={Math.min(LANE_H - 3, Math.max(9, vl.y - 3))} class="sp-value-label">{vl.label}</text>
                {/each}
                <line x1={VALUE_AXIS_W} x2={VALUE_AXIS_W} y1="0" y2={LANE_H} class="sp-axis-border" />
                <line x1={playheadX} x2={playheadX} y1="0" y2={LANE_H} class="sp-playhead" />

                {#each visibleRows as row}
                    {@const lane = row.instance.automation?.[row.paramKey]}
                    {@const isActiveCurve = active && active.instanceId === row.instance.instanceId && active.paramKey === row.paramKey}
                    {@const displayLane = previewLane(lane, row.instance.instanceId, row.paramKey)}
                    <path d={lanePath(displayLane, row.pDesc)} fill="none" stroke={row.def?.color ?? '#888'}
                        stroke-width={isActiveCurve ? 2 : 1.25} opacity={isActiveCurve ? 1 : 0.45} />
                    {#if isActiveCurve && lane?.length}
                        {#each lane as bp, i (`${row.instance.instanceId}:${row.paramKey}:${bp.id ?? `legacy-${i}`}`)}
                            {@const dragPatch = pointDrag?.instanceId === row.instance.instanceId && pointDrag.paramKey === row.paramKey
                                ? pointDrag.pendingPatches?.find(p => p.originalTick === bp.tick)
                                : null}
                            {@const displayTick = dragPatch?.tick ?? bp.tick}
                            {@const displayValue = dragPatch?.value ?? bp.value}
                            {@const selected = selectedTicks.has(displayTick) || selectedTicks.has(bp.tick)}
                            <circle
                                cx={tickToPx(displayTick)} cy={valueToY(displayValue, row.pDesc)}
                                r={selected ? 5 : 3.5}
                class="sp-point {selected ? 'selected' : ''}"
                style="--nc:{row.def?.color ?? '#888'}"
                onpointerdown={e => startPointDrag(e, row, bp)}
                oncontextmenu={e => onPointContextMenu(e, row, bp)}
                            />
                        {/each}
                    {/if}
                {/each}

                {#if boxSelect}
                    {@const bx0 = Math.min(boxSelect.startX, boxSelect.endX)}
                    {@const by0 = Math.min(boxSelect.startY, boxSelect.endY)}
                    {@const bw  = Math.abs(boxSelect.endX - boxSelect.startX)}
                    {@const bh  = Math.abs(boxSelect.endY - boxSelect.startY)}
                    <rect class="sp-box-select" x={bx0} y={by0} width={bw} height={bh} />
                {/if}
            </svg>
            {#if splineNeedsMinimap}
                {@const mapMinT = Math.min(0, ...activeLane.map(p => p.tick))}
                {@const mapMaxT = Math.max(kinetic.transport.totalDuration, ...activeLane.map(p => p.tick))}
                {@const mapSpan = Math.max(1, mapMaxT - mapMinT)}
                {@const viewStart = Math.max(0, (originTick - mapMinT) / mapSpan)}
                {@const viewWidth = Math.min(1, Math.max(0.04, ((canvasWrapW - VALUE_AXIS_W) / pxPerTick) / mapSpan))}
                {@const viewLeft = Math.min(100 - viewWidth * 100, viewStart * 100)}
                <div class="sp-minimap" role="presentation" onpointerdown={e => { e.preventDefault(); e.stopPropagation(); splineMapDrag = true; e.currentTarget.setPointerCapture(e.pointerId); splineMapNavigate(e); }} onpointermove={e => { if (splineMapDrag) splineMapNavigate(e); }} onpointerup={e => { splineMapDrag = false; if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); }} onpointercancel={() => splineMapDrag = false}>
                    <span class="sp-minimap-track"></span>
                    {#each activeLane as point (point.tick)}
                        <i class="sp-minimap-point" style="left:{Math.max(0, Math.min(100, (point.tick - mapMinT) / mapSpan * 100))}%"></i>
                    {/each}
                    <span class="sp-minimap-view" style="left:{viewLeft}%;width:{viewWidth * 100}%"></span>
                </div>
            {/if}
        </div>

        {#if !activeRow}
            <p class="sp-canvas-hint">Select a param on the left to edit its curve.</p>
        {:else if selectedPoints.length === 0}
            <p class="sp-canvas-hint">Double-click the canvas to add a breakpoint · shift/cmd+click to multi-select · right-click to delete</p>
        {:else if selectedPoints.length === 1}
            {@const p = selectedPoints[0]}
            <div class="sp-inspector">
                <label class="sp-inspector-field">
                    <span class="al-dim" style="font-size:10px">Tick</span>
                    <input type="number" class="al-num-input" value={p.tick} min="0" onchange={e => commitSinglePoint('tick', parseFloat(e.target.value))} />
                </label>
                <label class="sp-inspector-field">
                    <span class="al-dim" style="font-size:10px">Value</span>
                    <input type="number" class="al-num-input" value={p.value} step="any" onchange={e => commitSinglePoint('value', parseFloat(e.target.value))} />
                </label>
                <label class="sp-inspector-field">
                    <span class="al-dim" style="font-size:10px">Interpolation</span>
                    <select class="al-select" style="height:26px" value={p.interp ?? 'linear'} onchange={e => commitSinglePoint('interp', e.target.value)}>
                        {#each INTERP_TYPES as it}<option value={it}>{INTERP_LABELS[it]}</option>{/each}
                    </select>
                </label>
                <button class="al-btn al-btn-sm al-btn-danger" onclick={deleteSelected}>Delete</button>
            </div>
        {:else}
            {@const ticks = selectedPoints.map(p => p.tick)}
            {@const values = selectedPoints.map(p => p.value)}
            <div class="sp-inspector-block">
                <div class="sp-inspector">
                    <span class="al-dim" style="font-size:11px">
                        {selectedPoints.length} breakpoints · ticks {Math.min(...ticks)}–{Math.max(...ticks)} · values {Math.min(...values).toFixed(2)}–{Math.max(...values).toFixed(2)}
                    </span>
                    <button class="al-btn al-btn-sm" onclick={() => multiNudgeTick(-snapInterval())}>◀ Nudge</button>
                    <button class="al-btn al-btn-sm" onclick={() => multiNudgeTick(snapInterval())}>Nudge ▶</button>
                    <button class="al-btn al-btn-sm" onclick={quantiseSelected}>Quantise</button>
                    <button class="al-btn al-btn-sm" onclick={duplicateSelected}>⧉ Duplicate</button>
                    <button class="al-btn al-btn-sm al-btn-danger" onclick={deleteSelected}>Delete</button>
                    <button class="al-btn al-btn-sm al-btn-ghost" style="margin-left:auto" onclick={() => showTransforms = !showTransforms}>
                        Transform {showTransforms ? '▾' : '▸'}
                    </button>
                </div>

                {#if showTransforms}
                    <div class="sp-transform-panel">
                        <div class="sp-transform-row">
                            <span class="sp-transform-label">Scale time ×</span>
                            <input type="number" class="al-num-input" style="width:52px" bind:value={scaleTimeFactor} step="0.1" disabled={selectedPoints.length < 2} />
                            <button class="al-btn al-btn-sm" onclick={scaleTime} disabled={selectedPoints.length < 2}>Apply</button>
                            <span class="al-hint-text" style="margin:0">around the first selected point</span>
                        </div>
                        <div class="sp-transform-row">
                            <span class="sp-transform-label">Scale value ×</span>
                            <input type="number" class="al-num-input" style="width:52px" bind:value={scaleValueFactor} step="0.1" />
                            <button class="al-btn al-btn-sm" onclick={scaleValue}>Apply</button>
                            <span class="al-hint-text" style="margin:0">around the selection's own midpoint</span>
                        </div>
                        <div class="sp-transform-row">
                            <span class="sp-transform-label">Offset time</span>
                            <input type="number" class="al-num-input" style="width:52px" bind:value={offsetTimeAmount} step="1" />
                            <button class="al-btn al-btn-sm" onclick={offsetTime}>Apply</button>
                            <span class="al-hint-text" style="margin:0">ticks</span>
                        </div>
                        <div class="sp-transform-row">
                            <span class="sp-transform-label">Offset value</span>
                            <input type="number" class="al-num-input" style="width:52px" bind:value={offsetValueAmount} step="0.01" />
                            <button class="al-btn al-btn-sm" onclick={offsetValue}>Apply</button>
                        </div>
                        <div class="sp-transform-row">
                            <button class="al-btn al-btn-sm" onclick={flattenSelected}>Flatten</button>
                            <button class="al-btn al-btn-sm" onclick={reverseSelected} disabled={selectedPoints.length < 2}>Reverse</button>
                            <button class="al-btn al-btn-sm" onclick={invertSelected}>Invert</button>
                            <button class="al-btn al-btn-sm" onclick={normaliseSelected} disabled={selectedPoints.length < 2}>Normalise</button>
                            <button class="al-btn al-btn-sm" onclick={distributeEvenly} disabled={selectedPoints.length < 3}>Distribute evenly</button>
                        </div>
                        <div class="sp-transform-row">
                            <span class="sp-transform-label">Smooth ±</span>
                            <input type="number" class="al-num-input" style="width:44px" bind:value={smoothWindow} min="1" step="1" />
                            <button class="al-btn al-btn-sm" onclick={smoothSelected} disabled={selectedPoints.length < 3}>Apply</button>
                            <span class="al-hint-text" style="margin:0">points, moving average</span>
                        </div>
                        <div class="sp-transform-row">
                            <span class="sp-transform-label">Simplify tol.</span>
                            <input type="number" class="al-num-input" style="width:44px" bind:value={simplifyTolerance} min="0" step="0.01" />
                            <button class="al-btn al-btn-sm" onclick={simplifySelected} disabled={selectedPoints.length < 3}>Apply</button>
                            <span class="al-hint-text" style="margin:0">fraction of the param's own range</span>
                        </div>
                        <div class="sp-transform-row">
                            <button class="al-btn al-btn-sm" onclick={copySelected}>⧉ Copy</button>
                            <button class="al-btn al-btn-sm" onclick={cutSelected}>✂ Cut</button>
                            <span class="al-hint-text" style="margin:0">Paste</span>
                        </div>
                    </div>
                {/if}
            </div>
        {/if}
    </div>
</div>

<style>
.sp-shell { display: flex; width: 100%; height: 100%; min-width: 0; min-height: 0; overflow: hidden; background: var(--color-bg-solid); }

.sp-list        { width: 196px; flex-shrink: 0; overflow-y: auto; border-right: 1px solid var(--color-border); display: flex; flex-direction: column; background: var(--color-surface-0); }
.sp-list-header { padding: 10px 11px; border-bottom: 1px solid var(--color-border); flex-shrink: 0; }
.sp-row {
    display: flex; align-items: center; gap: 7px;
    padding: 6px 10px; cursor: pointer;
    border-left: 2px solid transparent;
}
.sp-row:hover  { background: var(--color-surface-1); }
.sp-row.active { border-left-color: var(--color-accent); background: var(--color-accent-subtle); }
.sp-row-dot    { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
.sp-row-label  { font-size: 11px; color: var(--color-text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; padding-left: 16px; }
.sp-row-count  { font-size: 9px; font-family: 'Geist Mono', monospace; color: var(--color-text-dim); background: var(--color-surface-2); border-radius: 3px; padding: 1px 4px; flex-shrink: 0; }

.sp-group-header {
    display: flex; align-items: center; gap: 6px; width: 100%;
    padding: 6px 10px; background: transparent; border: none;
    color: var(--color-text-secondary); font-size: 11px; font-weight: 600;
    cursor: pointer; font-family: inherit; text-align: left;
}
.sp-group-header:hover { background: var(--color-surface-1); }
.sp-group-chevron { font-size: 9px; width: 10px; color: var(--color-text-dim); flex-shrink: 0; }
.sp-group-label   { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sp-group-count   { font-size: 9px; font-family: 'Geist Mono', monospace; color: var(--color-text-dim); }

.sp-main { flex: 1; display: flex; flex-direction: column; min-width: 0; min-height: 0; }

.sp-toolbar {
    display: flex; align-items: center; gap: 6px;
    padding: 4px 10px; min-height: 34px; flex-shrink: 0;
    border-bottom: 1px solid var(--color-border);
}

.sp-canvas-wrap { flex: 1; overflow: auto; position: relative; padding: 0; min-width: 0; min-height: 0; background: var(--color-bg-solid); }
.sp-ruler       { position: sticky; top: 0; z-index: 2; height: 20px; min-width: 100%; box-sizing: border-box; border-bottom: 1px solid var(--color-border); background: var(--color-surface-1); }
.sp-tick-label  { position: absolute; top: 3px; transform: translateX(4px); font-size: 9px; color: var(--color-text-secondary); font-family: 'Geist Mono', monospace; }
.sp-axis-label { position: sticky; left: 0; display: inline-flex; align-items: center; justify-content: center; width: 42px; height: 100%; color: var(--color-text-dim); font: 8px 'Geist Mono', monospace; border-right: 1px solid var(--color-border-bright); background: var(--color-surface-1); }

.sp-canvas    { position: relative; cursor: crosshair; display: block; }
.sp-canvas-bg { fill: var(--color-surface-0); }
.sp-nav-hint { margin-left: 4px; color: var(--color-text-dim); font-size: 9px; white-space: nowrap; }
.sp-minimap { position: absolute; z-index: 5; right: 12px; bottom: 12px; width: min(190px, 32%); height: 36px; overflow: hidden; border: 1px solid var(--color-border-bright); background: var(--color-glass-header); box-shadow: var(--shadow-card); cursor: grab; touch-action: none; }
.sp-minimap:active { cursor: grabbing; }
.sp-minimap-track { position: absolute; left: 6px; right: 6px; top: 17px; height: 1px; background: var(--color-border-bright); }
.sp-minimap-point { position: absolute; top: 13px; width: 2px; height: 9px; background: var(--color-accent); opacity: .75; }
.sp-minimap-view { position: absolute; top: 5px; bottom: 5px; border: 1px solid var(--color-text-secondary); background: var(--color-surface-2); pointer-events: none; }

.sp-grid-line       { stroke: var(--color-border); stroke-width: 1; }
.sp-grid-line.beat  { stroke: var(--color-border-bright); }
.sp-grid-line.bar   { stroke: var(--color-border-input); }
.sp-axis-border { stroke: var(--color-border-bright); stroke-width: 1; }
.sp-value-line       { stroke: var(--color-border); stroke-width: 1; stroke-dasharray: 2 3; }
.sp-value-label       { font-size: 9px; fill: var(--color-text); font-family: 'Geist Mono', monospace; }
.sp-playhead   { stroke: var(--color-accent); stroke-width: 1; opacity: 0.8; pointer-events: none; }

.sp-point {
    fill: var(--nc, #888); stroke: rgba(0,0,0,0.5); stroke-width: 1;
    cursor: grab;
}
.sp-point:active   { cursor: grabbing; }
.sp-point.selected { stroke: white; stroke-width: 2; }

.sp-box-select {
    fill: var(--color-accent-subtle); stroke: var(--color-accent);
    stroke-width: 1.5; stroke-dasharray: 4 3; pointer-events: none;
}

.sp-canvas-hint { margin: 8px; font-size: 11px; color: var(--color-text-dim); }

.sp-inspector {
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
    padding: 8px 12px;
    flex-shrink: 0;
}
.sp-inspector-field { display: flex; flex-direction: column; gap: 2px; }

.sp-inspector-block { border-top: 1px solid var(--color-border); flex-shrink: 0; }
.sp-inspector-block .sp-inspector { border-top: none; }

.sp-transform-panel {
    display: flex; flex-direction: column; gap: 6px;
    padding: 0 12px 10px;
}
.sp-transform-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.sp-transform-label { font-size: 10px; color: var(--color-text-dim); width: 78px; flex-shrink: 0; }

.sp-paste-offset { display: flex; align-items: center; gap: 4px; }
</style>