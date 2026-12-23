<!-- src/components/ambience/StageArrangement.svelte -->
<script>
import {
    ambience, ambienceUi, act, refresh,
    setStagePlacement, reorderStageDevice, resetStageLayout,
    setStageIo, rebindDevice,
} from '../../stores/ambience.svelte.js';
import { t } from '../../stores/locale.svelte.js';

let { ports = [] } = $props();

const FOOTPRINT = 10;
const MAX_POSITION = 32;
const PAD = 12;

let open = $state(true);
let boardWidth = $state(280);
let drag = $state(null);

const layoutById = $derived(new Map((ambience.stage?.devices ?? []).map(d => [d.id, d])));
const attached = $derived(ambience.devices.map((device, index) => {
    const saved = layoutById.get(device.id);
    return {
        ...device,
        x: saved?.x ?? index * FOOTPRINT,
        y: saved?.y ?? 0,
        rotation: saved?.rotation ?? 0,
        layer: saved?.layer ?? index,
        model: saved?.model ?? 'auto',
        firmware: saved?.firmware ?? 'auto',
    };
}));
const ordered = $derived([...attached].sort((a, b) => a.layer - b.layer || a.id.localeCompare(b.id)));
const attachedIds = $derived(new Set(attached.map(d => d.id)));
const layerPositions = $derived(new Map(ordered.map((d, index) => [d.id, index])));

function rotatedFootprint(rotation) {
    const rad = (Number(rotation) || 0) * Math.PI / 180;
    const c = Math.abs(Math.cos(rad));
    const s = Math.abs(Math.sin(rad));
    return {
        width: FOOTPRINT * c + FOOTPRINT * s,
        height: FOOTPRINT * s + FOOTPRINT * c,
    };
}

function tileBounds(device) {
    const fp = rotatedFootprint(device.rotation);
    const ox = drag?.id === device.id ? drag.dx : 0;
    const oy = drag?.id === device.id ? drag.dy : 0;
    return {
        left: device.x + ox + (FOOTPRINT - fp.width) / 2,
        top: device.y + oy + (FOOTPRINT - fp.height) / 2,
        width: fp.width,
        height: fp.height,
    };
}

function baseTileBounds(device) {
    const fp = rotatedFootprint(device.rotation);
    return {
        left: device.x + (FOOTPRINT - fp.width) / 2,
        top: device.y + (FOOTPRINT - fp.height) / 2,
        width: fp.width,
        height: fp.height,
    };
}

const bounds = $derived.by(() => {
    // Freeze the fit while dragging; recalculating around the moved tile
    // would cancel its movement against the board edge.
    if (drag?.bounds) return drag.bounds;
    if (!ordered.length) return { minX: 0, minY: 0, width: FOOTPRINT, height: FOOTPRINT };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const device of ordered) {
        const b = baseTileBounds(device);
        minX = Math.min(minX, b.left);
        minY = Math.min(minY, b.top);
        maxX = Math.max(maxX, b.left + b.width);
        maxY = Math.max(maxY, b.top + b.height);
    }
    return {
        minX,
        minY,
        width: Math.max(maxX - minX, FOOTPRINT),
        height: Math.max(maxY - minY, FOOTPRINT),
    };
});

const scale = $derived(
    Math.max(4, Math.min(14, Math.min(
        Math.max(80, boardWidth - PAD * 2) / bounds.width,
        124 / bounds.height,
    )))
);
const boardHeight = $derived(Math.max(96, Math.round(bounds.height * scale + PAD * 2)));

function onPointerDown(event, device) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    drag = {
        id: device.id,
        startX: event.clientX,
        startY: event.clientY,
        origX: device.x,
        origY: device.y,
        rotation: device.rotation,
        scale,
        bounds,
        dx: 0,
        dy: 0,
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
}

function onPointerMove(event) {
    if (!drag) return;
    let dx = (event.clientX - drag.startX) / drag.scale;
    let dy = (event.clientY - drag.startY) / drag.scale;
    if (!event.shiftKey) {
        dx = Math.round(dx);
        dy = Math.round(dy);
    }
    dx = Math.max(-MAX_POSITION - drag.origX, Math.min(MAX_POSITION - drag.origX, dx));
    dy = Math.max(-MAX_POSITION - drag.origY, Math.min(MAX_POSITION - drag.origY, dy));
    drag = { ...drag, dx, dy };
}

function onPointerUp() {
    const moved = drag;
    drag = null;
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    if (!moved) return;
    const x = Math.max(-MAX_POSITION, Math.min(MAX_POSITION, Math.round(moved.origX + moved.dx)));
    const y = Math.max(-MAX_POSITION, Math.min(MAX_POSITION, Math.round(moved.origY + moved.dy)));
    if (x === moved.origX && y === moved.origY) return;
    runAction(() => setStagePlacement(moved.id, x, y, moved.rotation));
}

async function runAction(fn) {
    await act(fn);
    if (ambienceUi.error) {
        try { await refresh(); } catch { /* keep the surfaced error */ }
    }
}

function commitRotation(device, value) {
    const rotation = ((Math.round(Number(value) || 0) % 360) + 360) % 360;
    if (rotation === device.rotation) return;
    runAction(() => setStagePlacement(device.id, device.x, device.y, rotation));
}

function commitPosition(device, axis, value) {
    const parsed = Math.round(Number(value));
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.max(-MAX_POSITION, Math.min(MAX_POSITION, parsed));
    const x = axis === 'x' ? clamped : device.x;
    const y = axis === 'y' ? clamped : device.y;
    if (x === device.x && y === device.y) return;
    runAction(() => setStagePlacement(device.id, x, y, device.rotation));
}

function reorder(device, action) {
    runAction(() => reorderStageDevice(device.id, action));
}

function saveIo(device, model, firmware) {
    if (model === device.model && firmware === device.firmware) return;
    runAction(() => setStageIo(device.id, model, firmware));
}

function rebind(device, portName) {
    if (!portName || portName === device.id) return;
    runAction(() => rebindDevice(device.id, portName));
}

function portOptions(device) {
    const list = [...ports];
    if (!list.includes(device.id)) list.unshift(device.id);
    return list;
}

function autoArrange() {
    runAction(() => resetStageLayout());
}
</script>

<section class="module layout-module" aria-labelledby="ambience-layout-title">
    <header class="module-head">
        <h3 id="ambience-layout-title" class="module-title">
            <button
                class="layout-toggle"
                aria-expanded={open}
                aria-controls="ambience-layout-body"
                onclick={() => (open = !open)}
            >
                <span class="chev" aria-hidden="true">{open ? '▾' : '▸'}</span>
                {t('modals.stage.layout')}
            </button>
        </h3>
        <div class="module-tools">
            {#if open && attached.length > 1}
                <button class="al-btn al-btn-sm al-btn-ghost" onclick={autoArrange} disabled={ambienceUi.busy}>
                    {t('ambience.stage.autoArrange')}
                </button>
            {/if}
        </div>
    </header>

    {#if open}
        <div id="ambience-layout-body" class="layout-body">
            {#if ambience.stageRecovered}
                <p class="layout-warning" role="status">{t('ambience.stage.stageRecovered')}</p>
            {/if}

            {#if ordered.length}
                <div class="layout-board-wrap" class:dragging={!!drag} bind:clientWidth={boardWidth}>
                    <div
                        class="layout-board"
                        style="height:{boardHeight}px"
                        role="group"
                        aria-label={t('modals.stage.layout')}
                        title={t('modals.stage.layoutHint')}
                    >
                        {#each ordered as device (device.id)}
                            {@const box = tileBounds(device)}
                            {@const position = layerPositions.get(device.id) ?? 0}
                            <div
                                class="layout-tile {drag?.id === device.id ? 'dragging' : ''}"
                                title={device.id}
                                style="left:{PAD + (box.left - bounds.minX) * scale}px;
                                       top:{PAD + (box.top - bounds.minY) * scale}px;
                                       width:{box.width * scale}px;
                                       height:{box.height * scale}px;
                                       z-index:{position + 1};"
                                onpointerdown={e => onPointerDown(e, device)}
                            >
                                <div
                                    class="layout-face"
                                    style="left:{(box.width - FOOTPRINT) / 2 * scale}px;
                                           top:{(box.height - FOOTPRINT) / 2 * scale}px;
                                           width:{FOOTPRINT * scale}px;
                                           height:{FOOTPRINT * scale}px;
                                           transform:rotate({device.rotation}deg);"
                                >
                                    <span class="layout-face-index">{position + 1}</span>
                                    {#if device.rotation}
                                        <span class="layout-face-deg">{device.rotation}°</span>
                                    {/if}
                                </div>
                            </div>
                        {/each}
                    </div>
                </div>
                <p class="layout-note">{t('modals.stage.layoutHint')}</p>
                {#if !ambience.spatial.enabled && attached.length > 1}
                    <p class="layout-note layout-note-warn">{t('ambience.stage.arrangementSpatialOff')}</p>
                {/if}

                <div class="layout-devices">
                    {#each ordered as device (device.id)}
                        {@const position = layerPositions.get(device.id) ?? 0}
                        <div class="layout-device">
                            <div class="layout-device-head">
                                <span class="layout-device-name" title={device.id}>{device.id}</span>
                                <span class="layout-device-pos">{position + 1}/{ordered.length}</span>
                            </div>

                            <div class="layout-row">
                                <span class="layout-label">{t('modals.stage.placement')}</span>
                                <div class="layout-position">
                                    <label class="layout-num">
                                        <span>X</span>
                                        <input
                                            type="number"
                                            step="1"
                                            min={-MAX_POSITION}
                                            max={MAX_POSITION}
                                            value={device.x}
                                            aria-label="X"
                                            disabled={ambienceUi.busy}
                                            onchange={e => commitPosition(device, 'x', e.currentTarget.value)}
                                        />
                                    </label>
                                    <label class="layout-num">
                                        <span>Y</span>
                                        <input
                                            type="number"
                                            step="1"
                                            min={-MAX_POSITION}
                                            max={MAX_POSITION}
                                            value={device.y}
                                            aria-label="Y"
                                            disabled={ambienceUi.busy}
                                            onchange={e => commitPosition(device, 'y', e.currentTarget.value)}
                                        />
                                    </label>
                                    <label class="layout-num layout-rotation" title={t('modals.stage.rotationDegrees')}>
                                        <span aria-hidden="true">↻</span>
                                        <input
                                            type="number"
                                            min="0"
                                            max="359"
                                            step="1"
                                            value={device.rotation}
                                            aria-label="{t('modals.stage.rotateDevice')} — {device.id}"
                                            disabled={ambienceUi.busy}
                                            onchange={e => commitRotation(device, e.currentTarget.value)}
                                        />
                                        <span aria-hidden="true">°</span>
                                    </label>
                                </div>
                            </div>
                            <input
                                class="layout-rotation-slider"
                                type="range"
                                min="0"
                                max="359"
                                step="1"
                                value={device.rotation}
                                aria-label="{t('modals.stage.rotateDevice')} — {device.id}"
                                disabled={ambienceUi.busy}
                                onchange={e => commitRotation(device, e.currentTarget.value)}
                            />

                            <div class="layout-row layout-layer-row">
                                <span class="layout-label">{t('modals.stage.layer')}</span>
                                <div class="layout-layer-buttons">
                                    <button class="al-btn al-btn-sm" title={t('modals.stage.sendToBack')} aria-label="{t('modals.stage.sendToBack')} — {device.id}"
                                        disabled={ambienceUi.busy || position === 0}
                                        onclick={() => reorder(device, 'back')}>⇊</button>
                                    <button class="al-btn al-btn-sm" title={t('modals.stage.moveBackward')} aria-label="{t('modals.stage.moveBackward')} — {device.id}"
                                        disabled={ambienceUi.busy || position === 0}
                                        onclick={() => reorder(device, 'backward')}>↓</button>
                                    <button class="al-btn al-btn-sm" title={t('modals.stage.moveForward')} aria-label="{t('modals.stage.moveForward')} — {device.id}"
                                        disabled={ambienceUi.busy || position === ordered.length - 1}
                                        onclick={() => reorder(device, 'forward')}>↑</button>
                                    <button class="al-btn al-btn-sm" title={t('modals.stage.bringToFront')} aria-label="{t('modals.stage.bringToFront')} — {device.id}"
                                        disabled={ambienceUi.busy || position === ordered.length - 1}
                                        onclick={() => reorder(device, 'front')}>⇈</button>
                                </div>
                            </div>

                            <div class="layout-io">
                                <span class="layout-label">{t('modals.stage.hardware')}</span>
                                <div class="layout-io-grid">
                                    <label class="layout-field" title={t('modals.stage.modelTitle')}>
                                        <span>{t('modals.stage.modelLabel')}</span>
                                        <select class="al-select" value={device.model} disabled={ambienceUi.busy}
                                            onchange={e => saveIo(device, e.currentTarget.value, device.firmware)}>
                                            <option value="auto">{t('modals.stage.modelAuto')}</option>
                                            <option value="pro_mk1">{t('modals.stage.modelProMk1')}</option>
                                            <option value="pro_mk3">{t('modals.stage.modelProMk3')}</option>
                                            <option value="launchpad_x">{t('modals.stage.modelLaunchpadX')}</option>
                                            <option value="mini_mk3">{t('modals.stage.modelMiniMk3')}</option>
                                            <option value="mk2">{t('modals.stage.modelMk2')}</option>
                                        </select>
                                    </label>
                                    <label class="layout-field" title={t('modals.stage.firmwareTitle')}>
                                        <span>{t('modals.stage.firmwareLabel')}</span>
                                        <select class="al-select" value={device.firmware} disabled={ambienceUi.busy}
                                            onchange={e => saveIo(device, device.model, e.currentTarget.value)}>
                                            <option value="auto">{t('modals.stage.firmwareAuto')}</option>
                                            <option value="stock">{t('modals.stage.firmwareStock')}</option>
                                            <option value="performance_cfw">{t('modals.stage.firmwarePerformance')}</option>
                                            <option value="corefw">{t('modals.stage.firmwareCore')}</option>
                                        </select>
                                    </label>
                                    <label class="layout-field layout-field-wide">
                                        <span>{t('ambience.stage.outputPort')}</span>
                                        <select class="al-select" value={device.id} disabled={ambienceUi.busy}
                                            onchange={e => rebind(device, e.currentTarget.value)}>
                                            {#each portOptions(device) as port}
                                                <option value={port} disabled={port !== device.id && attachedIds.has(port)}>{port}</option>
                                            {/each}
                                        </select>
                                    </label>
                                </div>
                            </div>
                        </div>
                    {/each}
                </div>
            {:else}
                <p class="layout-empty">{t('ambience.stage.emptyDevices')}</p>
            {/if}
        </div>
    {/if}
</section>

<style>
.layout-module {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding-top: var(--space-4);
    border-top: 1px solid var(--color-border);
}
.module-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); min-height: 24px; }
.module-title { margin: 0; font-size: var(--font-size-sm); font-weight: var(--font-weight-semibold); }
.module-tools { display: flex; align-items: center; gap: var(--space-2); }
.module-tools .al-btn { height: 24px; }

.layout-toggle {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
}
.layout-toggle:focus-visible, .layout-tile:focus-visible, .layout-field select:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
}
.chev { width: 10px; color: var(--color-text-dim); }

.layout-body { display: flex; flex-direction: column; gap: var(--space-2); min-width: 0; }
.layout-warning {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-warning-border, var(--color-border));
    border-radius: var(--radius-sm);
    background: var(--color-warning-subtle, var(--color-surface-0));
    color: var(--color-text-secondary);
    font-size: var(--font-size-2xs);
    line-height: 1.4;
}

.layout-board-wrap {
    width: 100%;
    min-width: 0;
    overflow: hidden;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background:
        radial-gradient(var(--color-text-dim) 0.55px, transparent 0.7px),
        var(--color-surface-0);
    background-size: 16px 16px;
}
.layout-board-wrap.dragging { overflow: visible; position: relative; z-index: 5; }
.layout-board { position: relative; width: 100%; }
.layout-tile {
    position: absolute;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    background: var(--color-accent-subtle);
    border: 1px solid var(--color-accent-border);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
    cursor: grab;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    overflow: hidden;
}
.layout-tile.dragging {
    cursor: grabbing;
    z-index: 50 !important;
    box-shadow: var(--shadow-md, 0 4px 14px rgba(0, 0, 0, 0.35));
}
.layout-face {
    position: absolute;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-direction: column;
    gap: 1px;
    border-radius: 3px;
    background:
        radial-gradient(rgba(255, 255, 255, 0.22) 0.6px, transparent 0.8px),
        rgba(0, 0, 0, 0.28);
    background-size: 10% 10%;
    border: 1px solid var(--color-border-bright, var(--color-border));
    pointer-events: none;
}
.layout-face-index {
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-semibold);
    color: var(--color-text);
    line-height: 1;
}
.layout-face-deg {
    font-size: 9px;
    color: var(--color-text-secondary);
    line-height: 1;
}
.layout-note {
    margin: 0;
    font-size: var(--font-size-2xs);
    color: var(--color-text-dim);
    line-height: 1.4;
}
.layout-note-warn { color: var(--color-text-secondary); }
.layout-empty {
    margin: 0;
    font-size: var(--font-size-xs);
    color: var(--color-text-secondary);
    line-height: var(--line-height-loose);
}

.layout-devices { display: flex; flex-direction: column; gap: var(--space-2); }
.layout-device {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-0);
    min-width: 0;
}
.layout-device-head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-2); }
.layout-device-name {
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-semibold);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
}
.layout-device-pos { font-size: var(--font-size-2xs); color: var(--color-text-dim); flex: none; }

.layout-row { display: flex; align-items: center; gap: var(--space-2); min-width: 0; }
.layout-label {
    font-size: 10px;
    letter-spacing: 0.04em;
    color: var(--color-text-dim);
    text-transform: uppercase;
    flex: none;
}
.layout-position { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; min-width: 0; }
.layout-num {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    height: 24px;
    padding: 0 4px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    background: var(--color-surface-1);
    color: var(--color-text-secondary);
    font-size: var(--font-size-2xs);
}
.layout-num input {
    width: 36px;
    min-width: 0;
    border: 0;
    background: transparent;
    color: var(--color-text);
    font: inherit;
    font-size: var(--font-size-xs);
    text-align: right;
    outline: none;
}
.layout-rotation input { width: 34px; }
.layout-rotation-slider { width: 100%; min-width: 0; accent-color: var(--color-accent); }
.layout-layer-buttons { display: flex; gap: 4px; }
.layout-layer-buttons .al-btn { height: 24px; padding: 0 8px; }

.layout-io { display: flex; flex-direction: column; gap: 4px; }
.layout-io-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; min-width: 0; }
.layout-field {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    font-size: 10px;
    color: var(--color-text-dim);
}
.layout-field-wide { grid-column: 1 / -1; }
.layout-field .al-select {
    width: 100%;
    min-width: 0;
    height: 24px;
    padding: 0 4px;
    font-size: var(--font-size-2xs);
    border-radius: var(--radius-sm);
}
</style>
