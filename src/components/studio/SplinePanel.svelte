<!-- src/components/studio/SplinePanel.svelte -->
<script>
import { onMount, onDestroy } from 'svelte';
import {
    kinetic, currentInstances, addAutoPoint, updateAutoPoint, updateAutoPoints, removeAutoPoints, duplicateAutoPoints, pushKineticUndo,
} from '../../stores/kinetic.svelte.js';
import { NODE_DEFS } from '../../lib/aerolux/kinetic/nodeRegistry.js';
import { INTERP_TYPES, sampleAutomationLane } from '../../lib/aerolux/kinetic/automation.js';
import { t, formatNumber } from '../../stores/locale.svelte.js';
import { registerCurveRevealHandler, unregisterCurveRevealHandler } from '../../stores/kineticUiSignals.svelte.js';
import { focusKineticSurface, registerKineticKeyboardActions } from '../../stores/kineticKeyboard.svelte.js';

const RULER_H = 20, VALUE_AXIS_W = 48;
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

// param list (left column)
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
        const defL = r.def?.labelKey ? t(r.def.labelKey) : r.def?.label ?? '';
        const pL = r.pDesc.labelKey ? t(r.pDesc.labelKey) : r.pDesc.label ?? '';
        return `${defL} ${pL} ${r.def?.id ?? ''} ${r.paramKey}`.toLowerCase().includes(q);
    });
});
// curve browser grouping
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

// curve reveal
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

// snapping
const GRID_OPTIONS = [
    { id: 'auto',      labelKey: 'kinetic.grid.auto' },
    { id: 'none',      labelKey: 'kinetic.grid.off' },
    { id: 'tick',      labelKey: 'kinetic.grid.tick' },
    { id: 'sixteenth', labelKey: 'kinetic.grid.sixteenth' },
    { id: 'eighth',    labelKey: 'kinetic.grid.eighth' },
    { id: 'quarter',   labelKey: 'kinetic.grid.quarter' },
    { id: 'half',      labelKey: 'kinetic.grid.half' },
    { id: 'beat',      labelKey: 'kinetic.grid.beat' },
    { id: 'bar',       labelKey: 'kinetic.grid.bar' },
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
    // null no grid at all ('none')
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

// grid + value axis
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
    return [...values].map(v => ({ value: v, label: axisLabel(v), y: valueToY(v, activeRow.pDesc) }))
        .filter(v => v.y >= 0 && v.y <= LANE_H);
});
// keep axis labels short enough for the gutter, without inventing precision breakpoint values shown in the footer use the param's own precision
function pointValueLabel(v) {
    const d = activeRow?.pDesc?.decimals;
    if (typeof d === 'number' && d >= 0) return v.toFixed(d);
    return axisLabel(v);
}
function axisLabel(v) {
    const a = Math.abs(v);
    const fd = a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3;
    return formatNumber(v, { minimumFractionDigits: 0, maximumFractionDigits: fd });
}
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

// eased curve path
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

// refs
let canvasEl    = $state(null);
let canvasWrapEl = $state(null);

// box select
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
    cleanupDragListeners();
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
    cleanupDragListeners();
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

// breakpoint selection + drag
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
    cleanupDragListeners();
}

function cleanupDragListeners() {
    window.removeEventListener('pointermove', onPanMove);
    window.removeEventListener('pointerup', onPanUp);
    window.removeEventListener('pointermove', onBoxSelectMove);
    window.removeEventListener('pointerup', onBoxSelectUp);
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

// numeric inspector (below canvas)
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

// multi-select transform operations - all of these operate on `selectedPoints` (already sorted by tick) and route every change through updateAutoPoint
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

// clipboard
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

// keyboard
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
onDestroy(() => {
    unregisterSplineKeys?.();
    cancelAnimationFrame(zoomEaseFrame);
    zoomEaseFrame = 0;
    cleanupDragListeners();
    panDrag = null;
    boxSelect = null;
    pointDrag = null;
});
</script>

<div class="sp-shell" onpointerdown={() => focusKineticSurface('spline')}>
    <header
        class="sp-head"
        style="--curve-color:{activeRow?.def?.color ?? 'var(--color-accent)'}; --curve-glow:{activeRow?.def?.glowColor ?? activeRow?.def?.color ?? 'var(--color-accent)'};"
    >
        <div class="sp-head-text">
            <h2 class="sp-head-title">{t('studio.curves.title')}</h2>
            <span class="sp-head-meta">
                {#if activeRow}{activeRow.instance.label || (activeRow.def?.labelKey ? t(activeRow.def.labelKey) : activeRow.def?.label) || activeRow.instance.nodeId} · {activeRow.pDesc.labelKey ? t(activeRow.pDesc.labelKey) : activeRow.pDesc.label}{:else}{t('studio.curves.noCurveSelected')}{/if}
            </span>
        </div>
        <div class="sp-head-actions">
            <label class="sp-grid-field" title={t('studio.curves.gridTitle')}>
                <span class="sp-grid-label">{t('studio.curves.grid')}</span>
                <select class="al-select sp-grid-select" bind:value={gridMode}>
                    {#each GRID_OPTIONS as opt}<option value={opt.id}>{t(opt.labelKey)}</option>{/each}
                </select>
            </label>
            <button class="al-btn al-btn-sm sp-head-btn" onclick={zoomToFit} disabled={!activeRow} title={t('studio.curves.fitTitle')}>
                <svg class="sp-toolbar-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M7 3H3v4M13 3h4v4M3 13v4h4M17 13v4h-4M4 4l4 4M16 4l-4 4M4 16l4-4M16 16l-4-4"/></svg>
                {t('studio.curves.fit')}
            </button>
            {#if clipboard}
                <button class="al-btn al-btn-sm sp-head-btn" onclick={pasteAtPlayhead} disabled={!activeRow} title={t('studio.curves.pasteTitle')}>
                    <svg class="sp-toolbar-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M7 4H5a2 2 0 0 0-2 2v10h11v-2M8 3h7a2 2 0 0 1 2 2v8H8V3Z"/><path d="M10 6h3M10 9h4"/></svg>
                    {t('studio.curves.paste')}
                </button>
                <div class="sp-paste-offset" title={t('studio.curves.pasteOffsetTitle')}>
                    <input type="number" class="al-num-input" style="width:44px" bind:value={pasteOffsetAmount} step="1" aria-label={t('studio.curves.pasteOffsetAria')} />
                    <button class="al-btn al-btn-sm" onclick={pasteWithOffset} disabled={!activeRow}>{t('studio.curves.pasteOffset', { offset: formatNumber(pasteOffsetAmount) })}</button>
                </div>
            {/if}
        </div>
    </header>

    <div class="sp-body">
        <aside class="sp-list" aria-label={t('studio.curves.animatableParams')}>
            <div class="sp-list-head">
                <div class="sp-list-title">
                    <span class="sp-list-label">{t('studio.curves.params')}</span>
                    <span class="sp-list-total">{filteredRows.length}</span>
                </div>
                <div class="sp-search">
                    <svg class="sp-search-icon" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.25"/><path d="M10.2 10.2 13.5 13.5"/></svg>
                    <input class="al-input sp-search-input" type="text" placeholder={t('studio.curves.filterPlaceholder')} bind:value={query} aria-label={t('studio.curves.filterAria')} />
                </div>
                <div class="sp-seg" role="group" aria-label={t('studio.curves.paramFilterAria')}>
                    <button class="sp-seg-btn" class:on={!onlyAnimated} aria-pressed={!onlyAnimated} onclick={() => onlyAnimated = false}>{t('studio.curves.all')}</button>
                    <button class="sp-seg-btn" class:on={onlyAnimated} aria-pressed={onlyAnimated} onclick={() => onlyAnimated = true}>{t('studio.curves.animated')}</button>
                </div>
            </div>
            <div class="sp-list-body">
            {#if !filteredRows.length}
                <p class="sp-list-empty">
                    {rows.length ? t('studio.curves.noParamsMatch') : t('studio.curves.noAnimatableYet')}
                </p>
            {/if}
            {#each groupedRows as group}
                {@const collapsed = collapsedGroups.has(group.instance.instanceId)}
                <button class="sp-group-header" onclick={() => toggleGroup(group.instance.instanceId)} aria-expanded={!collapsed}>
                    <span class="sp-group-chevron" class:open={!collapsed} aria-hidden="true"></span>
                    <span class="sp-row-dot" style="background:{group.def?.color ?? '#888'}"></span>
                    <span class="sp-group-label">{group.instance.label || (group.def?.labelKey ? t(group.def.labelKey) : group.def?.label) || group.instance.nodeId}</span>
                    <span class="sp-group-count">{group.rows.length}</span>
                </button>
                {#if !collapsed}
                    {#each group.rows as row}
                        {@const key = rowKey(row.instance.instanceId, row.paramKey)}
                        {@const isChecked = checked.has(key)}
                        {@const isActive = active && rowKey(active.instanceId, active.paramKey) === key}
                        {@const lane = row.instance.automation?.[row.paramKey]}
                        <div class="sp-row {isActive ? 'active' : ''}" onclick={() => selectActive(row)}>
                            <input type="checkbox" checked={isChecked} onclick={e => { e.stopPropagation(); toggleChecked(row); }} title={t('studio.curves.showCurveTitle')} aria-label={t('studio.curves.showCurveAria', { name: row.pDesc.labelKey ? t(row.pDesc.labelKey) : row.pDesc.label })} />
                            <span class="sp-row-label">{row.pDesc.labelKey ? t(row.pDesc.labelKey) : row.pDesc.label}</span>
                            {#if lane?.length}<span class="sp-row-count">{lane.length}</span>{/if}
                        </div>
                    {/each}
                {/if}
            {/each}
            </div>
        </aside>

        <div class="sp-main">
        <div class="sp-plot">
        <div class="sp-canvas-wrap" bind:this={canvasWrapEl} bind:clientHeight={canvasWrapH} bind:clientWidth={canvasWrapW}>
            <div class="sp-ruler" style="width:{totalW}px">
                <span class="sp-axis-label">{t('studio.curves.time')}</span>
                {#each gridLines.filter(g => g.tier === 'bar') as g}
                    <span class="sp-tick-label" style="left:{tickToPx(g.tick)}px">{g.tick}</span>
                {/each}
                <span class="sp-ruler-head" style="left:{playheadX}px" aria-hidden="true"></span>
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
                <rect class="sp-value-gutter" x="0" y="0" width={VALUE_AXIS_W} height={LANE_H} />

                {#each gridLines as g}
                    {@const gx = tickToPx(g.tick)}
                    {#if gx >= VALUE_AXIS_W}
                        <line x1={gx} x2={gx} y1="0" y2={LANE_H} class="sp-grid-line {g.tier}" />
                    {/if}
                {/each}
                {#each valueAxisLines as vl}
                    <line x1={VALUE_AXIS_W} x2={totalW} y1={vl.y} y2={vl.y} class="sp-value-line" />
                    <text x={VALUE_AXIS_W - 6} y={Math.min(LANE_H - 3, Math.max(9, vl.y - 3))} class="sp-value-label" text-anchor="end">{vl.label}</text>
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
            <div class="sp-plot-empty">
                <span class="sp-plot-empty-title">{t('studio.curves.noCurveSelected')}</span>
                <span class="sp-plot-empty-hint">
                    {rows.length
                        ? t('studio.curves.chooseParam')
                        : t('studio.curves.addNodeHint')}
                </span>
            </div>
        {/if}

        </div>

        <footer class="sp-foot">
            {#if !activeRow}
                <div class="sp-foot-row">
                    <p class="sp-foot-status">{canvasWrapW < 360 ? t('studio.curves.panShort') : t('studio.curves.panLong')}</p>
                </div>
            {:else if selectedPoints.length === 0}
                <div class="sp-foot-row">
                    <p class="sp-foot-status">{canvasWrapW < 420 ? t('studio.curves.addShort') : t('studio.curves.addLong')}</p>
                </div>
            {:else if selectedPoints.length === 1}
                {@const p = selectedPoints[0]}
                <div class="sp-foot-row">
                    <div class="sp-fields">
                        <label class="sp-field">
                            <span class="sp-field-label">{t('studio.curves.tick')}</span>
                            <input type="number" class="al-num-input sp-field-input" value={p.tick} min="0" onchange={e => commitSinglePoint('tick', parseFloat(e.target.value))} />
                        </label>
                        <label class="sp-field">
                            <span class="sp-field-label">{t('studio.curves.value')}</span>
                            <input type="number" class="al-num-input sp-field-input" value={pointValueLabel(p.value)} step="any" onchange={e => commitSinglePoint('value', parseFloat(e.target.value))} />
                        </label>
                        <label class="sp-field">
                            <span class="sp-field-label">{t('studio.curves.interpolation')}</span>
                            <select class="al-select sp-field-select" value={p.interp ?? 'linear'} onchange={e => commitSinglePoint('interp', e.target.value)}>
                                {#each INTERP_TYPES as it}<option value={it}>{t(`kinetic.interp.${it}`)}</option>{/each}
                            </select>
                        </label>
                    </div>
                    <div class="sp-foot-actions">
                        <button class="al-btn al-btn-sm" onclick={copySelected} title={t('studio.curves.copyBreakpointTitle')}>{t('studio.curves.copy')}</button>
                        <button class="al-btn al-btn-sm al-btn-danger" onclick={deleteSelected}>{t('common.delete')}</button>
                    </div>
                </div>
            {:else}
                {@const ticks = selectedPoints.map(p => p.tick)}
                <div class="sp-foot-row">
                    <div class="sp-foot-summary">
                        <span class="sp-foot-count">{selectedPoints.length}</span>
                        <span class="sp-foot-status">{t('studio.curves.tickRange', { from: formatNumber(Math.min(...ticks)), to: formatNumber(Math.max(...ticks)) })}</span>
                    </div>
                    <div class="sp-foot-actions">
                        <div class="sp-nudge">
                            <button class="al-btn al-btn-sm" onclick={() => multiNudgeTick(-snapInterval())} title={t('studio.curves.nudgeLeft')}>◀</button>
                            <button class="al-btn al-btn-sm" onclick={() => multiNudgeTick(snapInterval())} title={t('studio.curves.nudgeRight')}>▶</button>
                        </div>
                        <button class="al-btn al-btn-sm" onclick={duplicateSelected}>{t('common.duplicate')}</button>
                        <button class="al-btn al-btn-sm al-btn-danger" onclick={deleteSelected}>{t('common.delete')}</button>
                        <button class="al-btn al-btn-sm al-btn-ghost sp-transform-toggle" onclick={() => showTransforms = !showTransforms} aria-expanded={showTransforms}>
                            {t('studio.curves.transform')}
                            <span class="sp-caret" class:open={showTransforms} aria-hidden="true"></span>
                        </button>
                    </div>
                </div>
            {/if}
        </footer>

        {#if showTransforms && selectedPoints.length > 1}
            <div class="sp-transform-panel" role="group" aria-label={t('studio.curves.transformAria')}>
                <div class="sp-transform-head">
                    <span class="sp-transform-title">{t('studio.curves.transformSelection')}</span>
                    <span class="sp-transform-count">{t('studio.curves.pointsCount', { count: selectedPoints.length })}</span>
                    <button class="al-btn al-btn-sm al-btn-ghost sp-transform-done" onclick={() => showTransforms = false}>{t('common.done')}</button>
                </div>
                <div class="sp-transform-grid">
                    <label class="sp-transform-field" title={t('studio.curves.scaleTimeTitle')}>
                        <span class="sp-field-label">{t('studio.curves.scaleTime')}</span>
                        <div class="sp-transform-control">
                            <input type="number" class="al-num-input" bind:value={scaleTimeFactor} step="0.1" disabled={selectedPoints.length < 2} aria-label={t('studio.curves.scaleTimeAria')} />
                            <button class="al-btn al-btn-sm" onclick={scaleTime} disabled={selectedPoints.length < 2}>{t('common.apply')}</button>
                        </div>
                    </label>
                    <label class="sp-transform-field" title={t('studio.curves.scaleValueTitle')}>
                        <span class="sp-field-label">{t('studio.curves.scaleValue')}</span>
                        <div class="sp-transform-control">
                            <input type="number" class="al-num-input" bind:value={scaleValueFactor} step="0.1" aria-label={t('studio.curves.scaleValueAria')} />
                            <button class="al-btn al-btn-sm" onclick={scaleValue}>{t('common.apply')}</button>
                        </div>
                    </label>
                    <label class="sp-transform-field" title={t('studio.curves.offsetTimeTitle')}>
                        <span class="sp-field-label">{t('studio.curves.offsetTime')}</span>
                        <div class="sp-transform-control">
                            <input type="number" class="al-num-input" bind:value={offsetTimeAmount} step="1" aria-label={t('studio.curves.offsetTimeAria')} />
                            <button class="al-btn al-btn-sm" onclick={offsetTime}>{t('common.apply')}</button>
                        </div>
                    </label>
                    <label class="sp-transform-field" title={t('studio.curves.offsetValueTitle')}>
                        <span class="sp-field-label">{t('studio.curves.offsetValue')}</span>
                        <div class="sp-transform-control">
                            <input type="number" class="al-num-input" bind:value={offsetValueAmount} step="0.01" aria-label={t('studio.curves.offsetValueAria')} />
                            <button class="al-btn al-btn-sm" onclick={offsetValue}>{t('common.apply')}</button>
                        </div>
                    </label>
                    <label class="sp-transform-field" title={t('studio.curves.smoothTitle')}>
                        <span class="sp-field-label">{t('studio.curves.smooth')}</span>
                        <div class="sp-transform-control">
                            <input type="number" class="al-num-input" bind:value={smoothWindow} min="1" step="1" aria-label={t('studio.curves.smoothAria')} />
                            <button class="al-btn al-btn-sm" onclick={smoothSelected} disabled={selectedPoints.length < 3}>{t('common.apply')}</button>
                        </div>
                    </label>
                    <label class="sp-transform-field" title={t('studio.curves.simplifyTitle')}>
                        <span class="sp-field-label">{t('studio.curves.simplify')}</span>
                        <div class="sp-transform-control">
                            <input type="number" class="al-num-input" bind:value={simplifyTolerance} min="0" step="0.01" aria-label={t('studio.curves.simplifyAria')} />
                            <button class="al-btn al-btn-sm" onclick={simplifySelected} disabled={selectedPoints.length < 3}>{t('common.apply')}</button>
                        </div>
                    </label>
                </div>
                <div class="sp-transform-ops">
                    <button class="al-btn al-btn-sm" onclick={quantiseSelected} title={t('studio.curves.quantiseTitle')}>{t('studio.curves.quantise')}</button>
                    <button class="al-btn al-btn-sm" onclick={flattenSelected}>{t('studio.curves.flatten')}</button>
                    <button class="al-btn al-btn-sm" onclick={reverseSelected} disabled={selectedPoints.length < 2}>{t('studio.curves.reverse')}</button>
                    <button class="al-btn al-btn-sm" onclick={invertSelected}>{t('studio.curves.invert')}</button>
                    <button class="al-btn al-btn-sm" onclick={normaliseSelected} disabled={selectedPoints.length < 2}>{t('studio.curves.normalise')}</button>
                    <button class="al-btn al-btn-sm" onclick={distributeEvenly} disabled={selectedPoints.length < 3}>{t('studio.curves.distribute')}</button>
                    <button class="al-btn al-btn-sm" onclick={copySelected}>{t('studio.curves.copy')}</button>
                    <button class="al-btn al-btn-sm" onclick={cutSelected}>{t('studio.curves.cut')}</button>
                </div>
            </div>
        {/if}
    </div>
    </div>
</div>

<style>
/* context footer never moves canvas on selection change */

.sp-shell {
    --sp-head-h: 42px;
    container-type: inline-size;
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    background: transparent;
}

/* header */

.sp-head {
    position: relative;
    z-index: 3;
    isolation: isolate;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex: 0 0 auto;
    min-height: var(--sp-head-h);
    padding: 0 var(--space-3);
    border-bottom: 1px solid var(--color-border);
    background: linear-gradient(180deg, rgba(255, 255, 255, 0.05) 0%, rgba(255, 255, 255, 0) 100%);
}
:global(.light) .sp-head {
    background: linear-gradient(180deg, rgba(255, 255, 255, 0.5) 0%, rgba(255, 255, 255, 0) 100%);
}
/* the same category wash the inspector header uses, driven by the active curve */
.sp-head::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    pointer-events: none;
    background: color-mix(in srgb, var(--curve-color) 12%, transparent);
    -webkit-mask-image: linear-gradient(to bottom, #000 0%, transparent 100%);
    mask-image: linear-gradient(to bottom, #000 0%, transparent 100%);
}
:global(.light) .sp-head::before {
    background: color-mix(in srgb, var(--curve-color) 7%, transparent);
}

.sp-head-mark {
    width: 3px;
    height: 17px;
    flex: 0 0 auto;
    border-radius: 2px;
    background: var(--curve-color);
    box-shadow: 0 0 8px color-mix(in srgb, var(--curve-glow) 55%, transparent);
}
.sp-head-text {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
    flex: 1 1 auto;
}
.sp-head-title {
    margin: 0;
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-semibold);
    letter-spacing: -0.005em;
    line-height: 1.15;
    color: var(--color-text);
}
.sp-head-meta {
    font-size: var(--font-size-2xs);
    line-height: 1.2;
    color: var(--color-text-dim);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.sp-head-actions {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex: 0 0 auto;
    min-width: 0;
}
.sp-grid-field {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
}
.sp-grid-label {
    font-size: var(--font-size-2xs);
    color: var(--color-text-dim);
    white-space: nowrap;
}
.sp-grid-select {
    width: 88px;
    height: 26px;
    padding: 0 22px 0 8px;
    font-size: var(--font-size-xs);
    background-position: right 7px center;
}
.sp-head-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
}
.sp-toolbar-icon {
    width: 12px;
    height: 12px;
    flex: 0 0 auto;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
}

/* body split */

.sp-body {
    display: flex;
    flex: 1;
    min-width: 0;
    min-height: 0;
}

.sp-list {
    display: flex;
    flex-direction: column;
    width: 200px;
    flex: 0 0 auto;
    min-height: 0;
    overflow: hidden;
    border-right: 1px solid var(--color-border);
    background: var(--color-surface-0);
}
.sp-list-head {
    display: flex;
    flex-direction: column;
    gap: 6px;
    flex: 0 0 auto;
    padding: 8px 10px 10px;
    border-bottom: 1px solid var(--color-border);
}
.sp-list-title {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 6px;
}
.sp-list-label {
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-semibold);
    letter-spacing: -0.005em;
    color: var(--color-text);
}
.sp-list-total {
    font-size: var(--font-size-2xs);
    color: var(--color-text-dim);
    font-variant-numeric: tabular-nums;
}
.sp-list-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
}
.sp-list-empty {
    margin: 0;
    padding: 12px 10px;
    font-size: var(--font-size-xs);
    color: var(--color-text-dim);
}

.sp-search {
    position: relative;
    display: flex;
    align-items: center;
}
.sp-search-icon {
    position: absolute;
    left: 8px;
    width: 12px;
    height: 12px;
    fill: none;
    stroke: var(--color-text-dim);
    stroke-width: 1.4;
    stroke-linecap: round;
    pointer-events: none;
}
.sp-search-input {
    height: 26px;
    padding-left: 25px;
    font-size: var(--font-size-xs);
}

.sp-seg {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    background: var(--color-surface-0);
}
.sp-seg-btn {
    height: 20px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--color-text-dim);
    font: inherit;
    font-size: var(--font-size-2xs);
    font-weight: var(--font-weight-semibold);
    cursor: pointer;
    transition: background var(--duration-fast) var(--ease-smooth),
                color var(--duration-fast) var(--ease-smooth);
}
.sp-seg-btn:hover { color: var(--color-text-secondary); }
.sp-seg-btn.on {
    background: var(--color-surface-2);
    color: var(--color-text);
    box-shadow: var(--shadow-btn);
}

/* curve browser */

.sp-group-header {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    min-height: 27px;
    padding: 4px 10px;
    border: 0;
    border-top: 1px solid var(--color-border);
    background: var(--color-surface-0);
    color: var(--color-text-secondary);
    font: inherit;
    font-size: var(--font-size-2xs);
    font-weight: var(--font-weight-semibold);
    letter-spacing: 0.01em;
    text-align: left;
    cursor: pointer;
}
.sp-list-body > .sp-group-header:first-child { border-top: 0; }
.sp-group-header:hover { background: var(--color-surface-1); color: var(--color-text); }
.sp-group-chevron {
    width: 5px;
    height: 5px;
    flex: 0 0 auto;
    border-top: 1.4px solid currentColor;
    border-right: 1.4px solid currentColor;
    transform: rotate(45deg);
    transition: transform var(--duration-fast) var(--ease-smooth);
}
.sp-group-chevron.open { transform: rotate(135deg); }
.sp-group-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.sp-group-count {
    font-size: 9px;
    color: var(--color-text-dim);
    font-variant-numeric: tabular-nums;
}
.sp-row-dot {
    width: 6px;
    height: 6px;
    flex: 0 0 auto;
    border-radius: 50%;
}

.sp-row {
    display: flex;
    align-items: center;
    gap: 7px;
    min-height: 27px;
    padding: 4px 10px 4px 26px;
    border-left: 2px solid transparent;
    cursor: pointer;
}
.sp-row:hover { background: var(--color-surface-1); }
.sp-row.active {
    border-left-color: var(--color-accent);
    background: var(--color-accent-subtle);
}
.sp-row input[type='checkbox'] {
    width: 13px;
    height: 13px;
    margin: 0;
    flex: 0 0 auto;
    accent-color: var(--color-accent);
    cursor: pointer;
}
.sp-row-label {
    flex: 1;
    min-width: 0;
    font-size: var(--font-size-xs);
    color: var(--color-text-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.sp-row.active .sp-row-label { color: var(--color-text); }
.sp-row-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 16px;
    height: 15px;
    padding: 0 4px;
    flex: 0 0 auto;
    border-radius: var(--radius-xs);
    background: var(--color-surface-2);
    color: var(--color-text-dim);
    font-size: 9px;
    font-variant-numeric: tabular-nums;
}

/* plot */

.sp-main {
    position: relative;
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    min-height: 0;
}
.sp-canvas-wrap {
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow: auto;
    background: var(--color-surface-0);
}
.sp-plot {
    position: relative;
    display: flex;
    flex: 1;
    min-width: 0;
    min-height: 0;
}
.sp-plot-empty {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    padding: var(--space-4);
    text-align: center;
    pointer-events: none;
}
.sp-plot-empty-title {
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-semibold);
    color: var(--color-text-secondary);
}
.sp-plot-empty-hint {
    max-width: 34ch;
    font-size: var(--font-size-2xs);
    line-height: var(--line-height-base);
    color: var(--color-text-dim);
}

.sp-ruler {
    position: sticky;
    top: 0;
    z-index: 3;
    height: 20px;
    min-width: 100%;
    box-sizing: border-box;
    border-bottom: 1px solid var(--color-border);
    background: var(--color-surface-1);
}
.sp-tick-label {
    position: absolute;
    top: 4px;
    transform: translateX(5px);
    font-size: 9px;
    color: var(--color-text-dim);
    font-variant-numeric: tabular-nums;
}
.sp-axis-label {
    position: sticky;
    left: 0;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 48px;
    height: 100%;
    border-right: 1px solid var(--color-border);
    background: var(--color-surface-1);
    color: var(--color-text-dim);
    font-size: 8px;
    font-weight: var(--font-weight-semibold);
    letter-spacing: 0.08em;
}
.sp-ruler-head {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 1px;
    background: var(--color-accent);
    opacity: 0.9;
    pointer-events: none;
}
.sp-ruler-head::after {
    content: '';
    position: absolute;
    bottom: 0;
    left: -2.5px;
    width: 6px;
    height: 6px;
    background: var(--color-accent);
    clip-path: polygon(0 0, 100% 0, 50% 100%);
}

.sp-canvas { position: relative; display: block; cursor: crosshair; }
.sp-canvas-bg { fill: transparent; }
/* a fixed value gutter so the axis labels never collide with the curve */
.sp-value-gutter { fill: var(--color-surface-1); }

.sp-grid-line {
    stroke: color-mix(in srgb, var(--color-text) 4%, transparent);
    stroke-width: 1;
}
.sp-grid-line.beat { stroke: color-mix(in srgb, var(--color-text) 9%, transparent); }
.sp-grid-line.bar  { stroke: color-mix(in srgb, var(--color-text) 15%, transparent); }
.sp-axis-border { stroke: var(--color-border-bright); stroke-width: 1; }
.sp-value-line {
    stroke: color-mix(in srgb, var(--color-text) 7%, transparent);
    stroke-width: 1;
    stroke-dasharray: 2 4;
}
.sp-value-label {
    font-size: 9px;
    fill: var(--color-text-dim);
    font-variant-numeric: tabular-nums;
}
.sp-playhead {
    stroke: var(--color-accent);
    stroke-width: 1;
    opacity: 0.85;
    pointer-events: none;
}

.sp-point {
    fill: var(--nc, #888);
    stroke: var(--color-bg-solid);
    stroke-width: 1.5;
    cursor: grab;
}
.sp-point:active { cursor: grabbing; }
.sp-point.selected {
    stroke: var(--color-text);
    stroke-width: 1.6;
}
.sp-box-select {
    fill: var(--color-accent-subtle);
    stroke: var(--color-accent);
    stroke-width: 1.5;
    stroke-dasharray: 4 3;
    pointer-events: none;
}

.sp-minimap {
    position: absolute;
    z-index: 5;
    right: 12px;
    bottom: 12px;
    width: min(190px, 32%);
    height: 36px;
    overflow: hidden;
    border: 1px solid var(--color-border-bright);
    border-radius: var(--radius-sm);
    background: var(--color-glass-header);
    box-shadow: var(--shadow-card);
    cursor: grab;
    touch-action: none;
}
.sp-minimap:active { cursor: grabbing; }
.sp-minimap-track {
    position: absolute;
    left: 6px;
    right: 6px;
    top: 17px;
    height: 1px;
    background: var(--color-border-bright);
}
.sp-minimap-point {
    position: absolute;
    top: 13px;
    width: 2px;
    height: 9px;
    background: var(--color-accent);
    opacity: 0.75;
}
.sp-minimap-view {
    position: absolute;
    top: 5px;
    bottom: 5px;
    border: 1px solid var(--color-text-secondary);
    border-radius: 2px;
    background: var(--color-surface-2);
    pointer-events: none;
}

/* context footer */

.sp-foot {
    flex: 0 0 auto;
    border-top: 1px solid var(--color-border);
    background: var(--color-surface-0);
}
.sp-foot-row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-2) var(--space-3);
}
.sp-foot-status {
    margin: 0;
    flex: 1 1 auto;
    min-width: 0;
    font-size: var(--font-size-xs);
    line-height: var(--line-height-base);
    color: var(--color-text-dim);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.sp-foot-summary {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex: 1 1 0;
    min-width: 0;
}
.sp-foot-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 18px;
    height: 18px;
    padding: 0 5px;
    flex: 0 0 auto;
    border-radius: var(--radius-full);
    background: var(--color-accent-subtle);
    color: var(--color-accent-text);
    font-size: var(--font-size-2xs);
    font-weight: var(--font-weight-semibold);
    font-variant-numeric: tabular-nums;
}
.sp-foot-actions {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex-wrap: wrap;
    margin-left: auto;
}

.sp-fields {
    display: flex;
    align-items: flex-end;
    gap: var(--space-2);
    min-width: 0;
}
.sp-field {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
}
.sp-field-label {
    font-size: var(--font-size-2xs);
    line-height: 1.2;
    letter-spacing: 0.01em;
    color: var(--color-text-dim);
    white-space: nowrap;
}
.sp-field-input {
    width: 82px;
    height: 26px;
    padding-inline: 6px;
    font-size: var(--font-size-xs);
}
.sp-field-select {
    width: 108px;
    height: 26px;
    font-size: var(--font-size-xs);
}

.sp-nudge { display: flex; gap: 2px; }
.sp-transform-toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: 0 0 auto;
}
.sp-caret {
    width: 5px;
    height: 5px;
    flex: 0 0 auto;
    border-right: 1.4px solid currentColor;
    border-bottom: 1.4px solid currentColor;
    transform: rotate(45deg);
    transition: transform var(--duration-fast) var(--ease-smooth);
}
.sp-caret.open { transform: rotate(225deg); }

.sp-paste-offset { display: flex; align-items: center; gap: 4px; }

/* transform drawer */

/* floats over the plot instead of pushing it, so the curve never jumps */
.sp-transform-panel {
    position: absolute;
    inset: 4px;
    z-index: 6;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    overflow-y: auto;
    padding: 8px 10px;
    border: 1px solid var(--color-border-bright);
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--color-bg-solid) 97%, transparent);
    backdrop-filter: blur(14px) saturate(1.2);
    -webkit-backdrop-filter: blur(14px) saturate(1.2);
    box-shadow: var(--shadow-modal);
}
.sp-transform-head {
    display: flex;
    align-items: center;
    gap: var(--space-2);
}
.sp-transform-title {
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-semibold);
    color: var(--color-text);
}
.sp-transform-count {
    font-size: var(--font-size-2xs);
    color: var(--color-text-dim);
    font-variant-numeric: tabular-nums;
}
.sp-transform-done { margin-left: auto; }
.sp-transform-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
    gap: var(--space-2) var(--space-3);
}
.sp-transform-field {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
}
.sp-transform-control {
    display: flex;
    align-items: center;
    gap: var(--space-2);
}
.sp-transform-control .al-num-input {
    width: 64px;
    height: 26px;
    font-size: var(--font-size-xs);
}
.sp-transform-ops {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2);
}

/* narrow panes */

@container (max-width: 620px) {
    .sp-grid-label { display: none; }
    .sp-paste-offset { display: none; }
    .sp-nudge { display: none; }
    .sp-foot-summary .sp-foot-status { display: none; }
    .sp-field-input { width: 74px; }
    .sp-field-select { width: 96px; }
}
@container (max-width: 460px) {
    .sp-head-meta { display: none; }
    .sp-list { width: 172px; }
}
</style>
