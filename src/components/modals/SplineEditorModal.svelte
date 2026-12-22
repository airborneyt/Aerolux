<script>
import { currentInstances, kinetic, setParam } from '../../stores/kinetic.svelte.js';
import { splineEditor, closeSplineEditor } from '../../stores/kineticUiSignals.svelte.js';
import { kineticPreview } from '../../stores/kineticPreview.svelte.js';
import { validateSpline, defaultSplinePoint, newSplinePointId } from '../../lib/aerolux/kinetic/nodes/generators/splinePattern.js';
import SplineMirror from '../studio/SplineMirror.svelte';
import SplineControlPanel from '../studio/SplineControlPanel.svelte';
import { t } from '../../stores/locale.svelte.js';

let panelWidth = $state(300);
let selectedPointId = $state(null);
let dragState = null;

const CURVE_LABELS = {
    linear: 'modals.spline.curveLinear',
    catmullRom: 'Catmull-Rom',
    cardinal: 'Cardinal',
    bezier: 'Bezier',
    bspline: 'B-Spline',
};
function curveLabel(key) {
    const label = CURVE_LABELS[key];
    if (!label) return key;
    return label.startsWith('modals.') ? t(label) : label;
}

const instance = $derived(
    splineEditor.open ? currentInstances().find(n => n.instanceId === splineEditor.instanceId) ?? null : null
);
const validated = $derived(instance ? validateSpline(instance.params.spline) : null);
const spline = $derived(validated?.spline ?? null);

function commit(next) {
    if (!instance) return;
    setParam(instance.instanceId, 'spline', next);
}

function startResizePanel(e) {
    e.preventDefault();
    const startX = e.clientX, startW = panelWidth;
    const move = ev => { panelWidth = Math.max(220, Math.min(440, startW - (ev.clientX - startX))); };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
}

function hitTestHandle(p, canvasPt, radius = 0.35) {
    if (Math.hypot(canvasPt.x - (p.x + p.handleOutX), canvasPt.y - (p.y + p.handleOutY)) < radius) return 'handleOut';
    if (Math.hypot(canvasPt.x - (p.x + p.handleInX), canvasPt.y - (p.y + p.handleInY)) < radius) return 'handleIn';
    if (Math.hypot(canvasPt.x - p.x, canvasPt.y - p.y) < radius) return 'point';
    return null;
}

function onKeyDown(e) {
    if (e.key === 'Escape') closeSplineEditor();
    if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        const ids = selectedPointIds.size ? [...selectedPointIds] : selectedPointId ? [selectedPointId] : [];
        if (!spline || !ids.length || spline.points.length - ids.length < 2) return;
        commit({ ...spline, points: spline.points.filter(p => !ids.includes(p.id)) });
        selectedPointIds = new Set();
        selectedPointId = null;
    }
}

function canvasToScreen(x, y, bounds, scale) { return { x: (x - bounds.minX) * scale, y: (y - bounds.minY) * scale }; }

function applyDrag(pointId, kind, newX, newY, breakMirror) {
    const points = spline.points.map(p => {
        if (p.id !== pointId) return p;
        if (kind === 'point') return { ...p, x: newX, y: newY };
        if (kind === 'handleOut') {
            const next = { ...p, handleOutX: newX, handleOutY: newY };
            if (p.handleMode === 'mirrored' && !breakMirror) {
                const len = Math.hypot(p.handleInX, p.handleInY) || 1;
                const outLen = Math.hypot(newX, newY) || 0.0001;
                next.handleInX = -newX / outLen * len; next.handleInY = -newY / outLen * len;
            }
            return next;
        }
        const next = { ...p, handleInX: newX, handleInY: newY };
        if (p.handleMode === 'mirrored' && !breakMirror) {
            const len = Math.hypot(p.handleOutX, p.handleOutY) || 1;
            const inLen = Math.hypot(newX, newY) || 0.0001;
            next.handleOutX = -newX / inLen * len; next.handleOutY = -newY / inLen * len;
        }
        return next;
    });
    commit({ ...spline, points });
}

function onCanvasClick() {
    selectedPointId = null;
    selectedPointIds = new Set();
}

let snapFn = (p) => p;
function onCanvasDoubleClick(canvasPt, e) {
    if (!spline) return;
    const pt = e.shiftKey ? snapFn(canvasPt) : canvasPt;
    commit({ ...spline, points: [...spline.points, defaultSplinePoint(pt.x, pt.y)] });
}

function onDeletePoint(id) {
    if (!spline) return;
    if (spline.points.length <= 2) return;
    commit({ ...spline, points: spline.points.filter(p => p.id !== id) });
    if (selectedPointId === id) selectedPointId = null;
    if (selectedPointIds.has(id)) {
        const next = new Set(selectedPointIds);
        next.delete(id);
        selectedPointIds = next;
    }
}

let selectedPointIds = $state(new Set());

function selectPoint(id, additive = false) {
    let next;
    if (additive) {
        next = new Set(selectedPointIds);
        if (next.has(id)) {
            next.delete(id);
        } else {
            next.add(id);
        }
    } else {
        next = new Set([id]);
    }
    selectedPointIds = next;
    selectedPointId = id;
    return next;
}


function startPointDrag(e, point, kind, pitch, snap) {
    e.stopPropagation();
    let dragIds;
    if (kind === 'point') {
        const additive = e.shiftKey || e.metaKey || e.ctrlKey;
        if (additive && selectedPointIds.has(point.id)) {
            dragIds = [...selectedPointIds];
            selectedPointId = point.id;
        } else {
            const nextSelection = selectPoint(point.id, additive);
            dragIds = [...nextSelection];
        }
    } else {
        selectPoint(point.id, false);
        dragIds = [point.id];
    }

    const startX = e.clientX;
    const startY = e.clientY;
    const origins = new Map(
        spline.points
            .filter(p => dragIds.includes(p.id))
            .map(p => [p.id, kind === 'point'
                    ? { x: p.x, y: p.y }
                    : kind === 'handleOut'
                        ? { x: p.handleOutX, y: p.handleOutY }
                        : { x: p.handleInX, y: p.handleInY }
            ])
    );

    const altBreak = e.altKey;

    function move(ev) {
        let dx = (ev.clientX - startX) / pitch;
        let dy = (ev.clientY - startY) / pitch;
        if (kind === 'point' && ev.shiftKey && dragIds.length === 1) {
            const origin = origins.get(point.id);
            if (origin) {
                const snapped = snap({
                    x: origin.x + dx,
                    y: origin.y + dy
                });
                dx = snapped.x - origin.x;
                dy = snapped.y - origin.y;
            }
        }
        for (const id of dragIds) {
            const origin = origins.get(id);
            if (!origin) continue;
            applyDrag(id, kind,
                origin.x + dx,
                origin.y + dy,
                altBreak || ev.altKey
            );
        }
    }
    function up() {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
    }
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
}


let hintInitiallyVisible = $state(false);
let hintTimer;

$effect(() => {
    if (splineEditor.open) {
        hintInitiallyVisible = true;
        clearTimeout(hintTimer);
        hintTimer = setTimeout(() => {
            hintInitiallyVisible = false;
        }, 5000);
    } else {
        hintInitiallyVisible = false;
        clearTimeout(hintTimer);
    }
    return () => clearTimeout(hintTimer);
});

</script>

{#if splineEditor.open && instance && spline}
<div class="spe-overlay" onkeydown={onKeyDown} role="presentation">
    <div class="spe-modal" onclick={e => e.stopPropagation()}>
        <div class="spe-header">
            <svg class="spe-title-icon" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M1.5 12.5c3.5 0 3-9 6.5-9s3 9 6.5 9" />
                <circle cx="1.5" cy="12.5" r="1.4" />
                <circle cx="14.5" cy="12.5" r="1.4" />
            </svg>
            <h2 class="spe-title">{instance.label || t('modals.spline.title')}</h2>
            <span class="spe-meta">{t('modals.spline.meta', { count: spline.points.length, curve: curveLabel(spline.curveType) })}</span>
            <button class="al-icon-btn spe-close" onclick={closeSplineEditor} aria-label={t('modals.spline.closeEditor')}>✕</button>
        </div>

        <div class="spe-body">
            <div class="spe-mirror">
                <SplineMirror frames={kineticPreview.framesByDevice} {onCanvasClick} {onCanvasDoubleClick}>
                    {#snippet overlay({ toScreen, pitch, snap })}
                        {@const _ = (snapFn = snap)}
                        <svg class="spe-svg" width="100%" height="100%">
                            <polyline points={spline.points.map(p => { const s = toScreen(p); return `${s.x},${s.y}`; }).join(' ')}
                                fill="none" stroke="var(--color-accent)" stroke-width="1.5" opacity="0.6" pointer-events="none" />
                            {#each spline.points as p, i (p.id)}
                                {@const s = toScreen(p)}
                                {@const isFirst = i === 0 && !spline.closed}
                                {@const isLast = i === spline.points.length - 1 && !spline.closed}
                                {#if spline.curveType === 'bezier'}
                                    {#if !isFirst}
                                        {@const hIn = toScreen({ x: p.x + p.handleInX, y: p.y + p.handleInY })}
                                        <line x1={s.x} y1={s.y} x2={hIn.x} y2={hIn.y} class="spe-handle-line" />
                                        <circle class="spm-handle spe-handle" cx={hIn.x} cy={hIn.y} r="4"
                                            onpointerdown={e => startPointDrag(e, p, 'handleIn', pitch, snap)} onclick={e => e.stopPropagation()} />
                                    {/if}
                                    {#if !isLast}
                                        {@const hOut = toScreen({ x: p.x + p.handleOutX, y: p.y + p.handleOutY })}
                                        <line x1={s.x} y1={s.y} x2={hOut.x} y2={hOut.y} class="spe-handle-line" />
                                        <circle class="spm-handle spe-handle" cx={hOut.x} cy={hOut.y} r="4"
                                            onpointerdown={e => startPointDrag(e, p, 'handleOut', pitch, snap)} onclick={e => e.stopPropagation()} />
                                    {/if}
                                {/if}
                                <circle class="spm-handle spe-point {selectedPointIds.has(p.id) ? 'selected' : ''}"
                                    cx={s.x} cy={s.y} r="6"
                                    onpointerdown={e => startPointDrag(e, p, 'point', pitch, snap)} onclick={e => e.stopPropagation()} />
                            {/each}
                        </svg>
                    {/snippet}
                </SplineMirror>
                {#if kinetic.devices.some(d => d.enabled)}
                    <div class="spe-hint-region">
                        <p class="al-hint-text spe-hint" class:initial-visible={hintInitiallyVisible}>
                            {t('modals.spline.hint')}
                        </p>
                    </div>
                {/if}
            </div>

            <div class="spe-resize" onpointerdown={startResizePanel}></div>

            <div class="spe-panel" style="width:{panelWidth}px">
                <SplineControlPanel
                    {spline}
                    {selectedPointId}
                    {selectedPointIds}
                    onSelectPoint={(id, additive) => selectPoint(id, additive)}
                    onChange={commit}
                    onDeletePoint={onDeletePoint}
                />
            </div>
        </div>
    </div>
</div>
{/if}

<style>
.spe-overlay {
    position: fixed; inset: 0; z-index: 2300;
    display: flex; align-items: center; justify-content: center;
    background: var(--color-glass-overlay);
    backdrop-filter: blur(10px) saturate(1.2);
    -webkit-backdrop-filter: blur(10px) saturate(1.2);
}
.spe-modal {
    width: 98vw; height: 96.5vh; display: flex; flex-direction: column; overflow: hidden;
    background: var(--color-glass-modal); border: 1px solid var(--color-border-bright);
    border-radius: var(--radius-xl); box-shadow: var(--shadow-modal);
    backdrop-filter: blur(20px) saturate(1.4); -webkit-backdrop-filter: blur(20px) saturate(1.4);
}
.spe-header {
    display: flex; align-items: center; gap: 10px;
    min-height: 46px; padding: 0 var(--space-4); flex-shrink: 0;
    border-bottom: 1px solid var(--color-border);
    background: var(--color-surface-0);
}
.spe-title-icon {
    width: 16px; height: 16px; flex: 0 0 auto;
    fill: none; stroke: var(--color-accent);
    stroke-width: 1.4; stroke-linecap: round;
}
.spe-title-icon circle { fill: var(--color-accent); stroke: none; }
.spe-title { font-size: var(--font-size-md); font-weight: var(--font-weight-semibold); letter-spacing: -0.005em; }
.spe-meta { color: var(--color-text-secondary); font-size: var(--font-size-xs); font-variant-numeric: tabular-nums; }
.spe-close { margin-left: auto; }
.spe-body { flex: 1; display: flex; min-height: 0; }
.spe-mirror { flex: 1; display: flex; flex-direction: column; min-width: 0; position: relative; }
.spe-hint-region {
    position: relative;
    flex: 0 0 auto;
    display: flex;
    justify-content: center;
}
.spe-hint-region::before {
    content: '•••';
    position: absolute;
    top: -14px;
    left: 0;
    right: 0;
    height: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    line-height: 1;
    opacity: 0.5;
    pointer-events: auto;
    transition: opacity var(--duration-fast) var(--ease-smooth);
}
.spe-hint {
    max-height: 0;
    padding: 0 var(--space-3);
    margin: 0;
    opacity: 0;
    overflow: hidden;
    text-align: center;
    font-size: var(--font-size-2xs);
    line-height: 1.2;
    transition:
        max-height var(--duration-fast) var(--ease-smooth),
        padding var(--duration-fast) var(--ease-smooth),
        opacity var(--duration-fast) var(--ease-smooth);
}
.spe-hint-region:hover .spe-hint,
.spe-hint.initial-visible {
    max-height: 2rem;
    padding: 0 var(--space-3) var(--space-3);
    opacity: 1;
}
.spe-hint-region:hover::before {
    opacity: 0;
}
.spe-resize { width: 6px; margin-left: -3px; flex-shrink: 0; cursor: ew-resize; background: transparent; transition: background var(--duration-fast) var(--ease-smooth); z-index: 6; }
.spe-resize:hover, .spe-resize:active { background: var(--color-accent-subtle); }
.spe-panel { flex-shrink: 0; overflow: hidden; border-left: 1px solid var(--color-border); background: var(--color-surface-0); }
.spe-svg { position: absolute; inset: 0; overflow: visible; }
.spe-point { fill: var(--color-accent); stroke: rgba(0,0,0,0.5); stroke-width: 1; cursor: grab; }
.spe-point.selected { fill: #fff; stroke: var(--color-accent); stroke-width: 2; }
.spe-point:active { cursor: grabbing; }
.spe-handle { fill: var(--color-warning); cursor: grab; }
.spe-handle-line { stroke: var(--color-text-dim); stroke-width: 1; stroke-dasharray: 2 2; pointer-events: none; }
</style>
