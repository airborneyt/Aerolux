<!-- src/components/modals/SplineEditorModal.svelte -->
<script>
import { currentInstances, setParam } from '../../stores/kinetic.svelte.js';
import { splineEditor, closeSplineEditor } from '../../stores/kineticUiSignals.svelte.js';
import { kineticPreview } from '../../stores/kineticPreview.svelte.js';
import { validateSpline, defaultSplinePoint, newSplinePointId } from '../../lib/aerolux/kinetic/nodes/generators/splinePattern.js';
import SplineMirror from '../studio/SplineMirror.svelte';
import SplineControlPanel from '../studio/SplineControlPanel.svelte';

let panelWidth = $state(300);
let selectedPointId = $state(null);
let dragState = null; // { pointId, kind: 'point'|'handleIn'|'handleOut', origHandleMode }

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

// point/handle dragging on the mirror overlay –––––––––––––––––––––
function hitTestHandle(p, canvasPt, radius = 0.35) {
    if (Math.hypot(canvasPt.x - (p.x + p.handleOutX), canvasPt.y - (p.y + p.handleOutY)) < radius) return 'handleOut';
    if (Math.hypot(canvasPt.x - (p.x + p.handleInX), canvasPt.y - (p.y + p.handleInY)) < radius) return 'handleIn';
    if (Math.hypot(canvasPt.x - p.x, canvasPt.y - p.y) < radius) return 'point';
    return null;
}

function onKeyDown(e) {
    if (e.key === 'Escape') closeSplineEditor();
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

function onCanvasClick() { selectedPointId = null; }

let snapFn = (p) => p;
function onCanvasDoubleClick(canvasPt, e) {
    if (!spline) return;
    const pt = e.shiftKey ? snapFn(canvasPt) : canvasPt;
    commit({ ...spline, points: [...spline.points, defaultSplinePoint(pt.x, pt.y)] });
}

function onDeletePoint(id) {
    if (!spline || spline.points.length <= 2) return;
    commit({ ...spline, points: spline.points.filter(p => p.id !== id) });
    if (selectedPointId === id) selectedPointId = null;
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


</script>

{#if splineEditor.open && instance && spline}
<div class="spe-overlay" onkeydown={onKeyDown} role="presentation">
    <div class="spe-modal" onclick={e => e.stopPropagation()}>
        <div class="spe-header">
            <h2 class="spe-title">⟿ {instance.label || 'Spline'}</h2>
            <span class="al-dim">{spline.points.length} points · {spline.curveType}</span>
            <button class="al-icon-btn" style="margin-left:auto" onclick={closeSplineEditor}>✕</button>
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
                <p class="al-hint-text spe-hint">Drag points/handles · double-click empty space to add a point · Alt-drag a handle to break mirroring</p>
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
    width: 92vw; height: 88vh; display: flex; flex-direction: column; overflow: hidden;
    background: var(--color-glass-modal); border: 1px solid var(--color-border-bright);
    border-radius: var(--radius-xl); box-shadow: var(--shadow-modal);
    backdrop-filter: blur(20px) saturate(1.4); -webkit-backdrop-filter: blur(20px) saturate(1.4);
}
.spe-header { display: flex; align-items: center; gap: 12px; padding: 10px 16px; border-bottom: 1px solid var(--color-border); flex-shrink: 0; }
.spe-title { font-size: var(--font-size-lg); font-weight: var(--font-weight-semibold); }
.spe-body { flex: 1; display: flex; min-height: 0; }
.spe-mirror { flex: 1; display: flex; flex-direction: column; min-width: 0; position: relative; }
.spe-hint { position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%); background: var(--color-glass-header); padding: 4px 10px; border-radius: var(--radius-full); backdrop-filter: blur(8px); }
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