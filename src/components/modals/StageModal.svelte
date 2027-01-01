<!-- src/components/modals/StageModal.svelte -->
<!-- The ONLY place kinetic.devices is mutated. Mode light is outside the 0..9 grid, so not shown here. -->
<script>
import {
    kinetic, addDevice, removeDevice, setPrimaryDevice, updateDevice, renameDevice, pushKineticUndo,
    reorderDeviceLayer, deviceLayerPosition,
    connectDeviceOutput, disconnectDeviceOutput, setDeviceDisplayMode,
    connectDeviceInput, disconnectDeviceInput,
} from '../../stores/kinetic.svelte.js';
import { showToast } from '../../lib/aerolux/toast.js';
import { invoke } from '@tauri-apps/api/core';
import { kineticPreview } from '../../stores/kineticPreview.svelte.js';
import { computeAutoPosition } from '../../lib/aerolux/kinetic/devicePlacement.js';
import { DEVICE_FOOTPRINT, rotatedFootprint, deviceBounds, resolveDeviceSnap } from '../../lib/aerolux/kinetic/deviceGeometry.js';
import { getDeviceGrid } from '../../lib/aerolux/kinetic/sampleDevice.js';
import { LIVE_PUSH_RATE_PRESETS, getLivePushRateHz, setLivePushRateHz, invalidateDeviceAddresses } from '../../lib/aerolux/kinetic/livePush.js';
import { hapticSnap } from '../../lib/aerolux/haptics.js'
import { t, formatNumber } from '../../stores/locale.svelte.js';

let pushRateHz = $state(getLivePushRateHz());
function onPushRateChange(hz) {
    pushRateHz = hz;
    setLivePushRateHz(hz);
}
function rateLabel(hz) { return hz === 0 ? t('modals.stage.unlimited') : t('modals.stage.fps', { fps: formatNumber(hz) }); }

let { open = $bindable(false) } = $props();

const SCALE = 16;
const MINI_GRID_SIZE = 10;
const SNAP_DISTANCE_PX = 8;

const gridIndex = (() => {
    const byCoord = new Map();
    for (const cell of getDeviceGrid()) byCoord.set(`${cell.x},${cell.y}`, cell);
    return byCoord;
})();

let dragging = null;
let lastSnapPoint = null;

function onDevicePointerDown(e, device) {
    e.stopPropagation();
    if (e.button !== 0 || dragging) return;
    e.preventDefault();
    dragging = {
        deviceId: device.id, pointerId: e.pointerId,
        startX: e.clientX, startY: e.clientY,
        origX: device.position.x, origY: device.position.y,
        rotation: device.rotation, moved: false, lastPosition: { ...device.position }, latch: null,
    };
    lastSnapPoint = null;
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', onDragUp);
    window.addEventListener('pointercancel', onDragCancel);
}
function onDragMove(e) {
    if (!dragging || e.pointerId !== dragging.pointerId) return;
    const raw = {
        x: dragging.origX + (e.clientX - dragging.startX) / SCALE,
        y: dragging.origY + (e.clientY - dragging.startY) / SCALE,
    };
    if (!dragging.moved && raw.x === dragging.origX && raw.y === dragging.origY) return;
    const snap = e.shiftKey ? { position: raw, latch: null } : resolveDeviceSnap(raw, dragging.rotation,
        kinetic.devices.filter(d => d.id !== dragging.deviceId), {
            threshold: SNAP_DISTANCE_PX / SCALE, latch: dragging.latch,
        });
    dragging.latch = snap.latch;
    const position = snap.position;
    if (position.x !== dragging.lastPosition.x || position.y !== dragging.lastPosition.y) {
        if (!dragging.moved) pushKineticUndo();
        dragging.moved = true;
        dragging.lastPosition = position;
        updateDevice(dragging.deviceId, { position });
    }
    if (!e.shiftKey) {
        const snapPoint = `${position.x},${position.y}`;
        if (snapPoint !== lastSnapPoint) hapticSnap();
        lastSnapPoint = snapPoint;
    } else {
        lastSnapPoint = null;
    }
}
function finishDrag() {
    dragging = null;
    lastSnapPoint = null;
    window.removeEventListener('pointermove', onDragMove);
    window.removeEventListener('pointerup', onDragUp);
    window.removeEventListener('pointercancel', onDragCancel);
}
function onDragUp(e) {
    if (!dragging || e.pointerId !== dragging.pointerId) return;
    onDragMove(e);
    finishDrag();
}
function onDragCancel(e) {
    if (!dragging || e.pointerId !== dragging.pointerId) return;
    if (dragging.moved) updateDevice(dragging.deviceId, { position: { x: dragging.origX, y: dragging.origY } });
    finishDrag();
}

$effect(() => {
    if (!open && dragging) finishDrag();
    return () => { if (dragging) finishDrag(); };
});

function setRotation(device, value) {
    const rotation = ((Number(value) || 0) % 360 + 360) % 360;
    if (rotation === device.rotation) return;
    pushKineticUndo(); updateDevice(device.id, { rotation });
}

let sliderEditingDeviceId = null;
function beginRotationSlider(device) {
    if (sliderEditingDeviceId === device.id) return;
    sliderEditingDeviceId = device.id;
    pushKineticUndo();
}
function previewRotation(device, value) {
    const rotation = ((Number(value) || 0) % 360 + 360) % 360;
    updateDevice(device.id, { rotation });
}

function handleAddDevice() {
    const position = computeAutoPosition(kinetic.devices, { newRotation: 0 });
    addDevice({ position, rotation: 0 });
}

let availableInputs = $state([]);
let availablePorts = $state([]);

async function refreshPorts() {
    try {
        availableInputs = await invoke('midi_list_inputs');
        availablePorts = await invoke('midi_list_outputs');
    } catch {
        availableInputs = [];
        availablePorts = [];
    }
}

let lastPortRefreshAt = 0;
$effect(() => {
    if (!open) return;
    const now = Date.now();
    if (now - lastPortRefreshAt < 500) return;
    lastPortRefreshAt = now;
    refreshPorts();
});

async function handlePortChange(device, portName) {
    if (!portName) {
        await disconnectDeviceOutput(device.id);
        return;
    }
    try {
        await connectDeviceOutput(device.id, portName);
    } catch (err) {
        showToast?.(t('modals.stage.couldNotConnect', { error: err.message ?? err }), 'error');
    }
}

async function handleDeviceChange(device, portName) {
    try {
        if (portName) { 
            await connectDeviceInput(device.id, portName);
            await connectDeviceOutput(device.id, portName);
        } else { 
            await disconnectDeviceInput(device.id);
            await disconnectDeviceOutput(device.id);
        }
    } catch (err) {
        showToast(t('modals.stage.couldNotConnect', { error: err.message ?? err }), 'error');
    }
}

function handleRemove(deviceId) {
    if (kinetic.devices.length <= 1) return;
    removeDevice(deviceId);
}

function handleDisplayModeChange(device, mode) {
    pushKineticUndo();
    setDeviceDisplayMode(device.id, mode);
}

async function handleHardwareChange(device, patch) {
    pushKineticUndo();
    updateDevice(device.id, patch);
    if (!device.outputPort) return;
    try {
        await connectDeviceOutput(device.id, device.outputPort);
    } catch (err) {
        showToast?.(t('modals.stage.couldNotConnect', { error: err.message ?? err }), 'error');
    }
}

// display row 0 = canvas y=9 (top), display row 9 = canvas y=0 (bottom)
function frameFor(deviceId) {
    return kineticPreview.framesByDevice.get(deviceId) ?? new Map();
}
function cellAt(row, col) {
    // display row 0 (top of the tile) -> local y=9 (physical top edge).
    return gridIndex.get(`${col},${9 - row}`) ?? null;
}
function padColour(frame, sysexPad) {
    const rgb = frame.get(sysexPad);
    if (!rgb) return 'rgba(255,255,255,0.05)';
    const to8 = v => Math.round((v / 63) * 255);
    return `rgb(${to8(rgb[0])},${to8(rgb[1])},${to8(rgb[2])})`;
}
function layerPosition(device) { return deviceLayerPosition(device.id); }
</script>

{#if open}
<div class="stg-overlay" onclick={() => open = false}>
    <div class="stg-modal" onclick={e => e.stopPropagation()}>
        <div class="stg-header">
            <h2 class="stg-title">{t('modals.stage.title')}</h2>
            <button class="al-icon-btn" onclick={() => open = false}>✕</button>
        </div>
        <div class="stg-workspace">
        <section class="stg-layout-pane">
            <div class="stg-pane-heading">
                <h3>{t('modals.stage.layout')}</h3>
                <p class="al-hint-text">{t('modals.stage.layoutHint')}</p>
            </div>
        <div class="stg-canvas-wrap">
            <div class="stg-canvas">
                {#each kinetic.devices as device (device.id)}
                    {@const fp = rotatedFootprint(device.rotation, DEVICE_FOOTPRINT)}
                    {@const box = deviceBounds(device)}
                    {@const frame = frameFor(device.id)}
                    <div
                        class="stg-device {device.isPrimary ? 'primary' : ''} {device.enabled ? '' : 'disabled'}"
                        style="left:{box.left * SCALE}px;
                               top:{box.top * SCALE}px;
                               width:{fp.width * SCALE}px; height:{fp.height * SCALE}px; z-index:{device.layer ?? layerPosition(device)};"
                        onpointerdown={e => onDevicePointerDown(e, device)}
                    >
                        <div class="stg-board" style="left:{(fp.width - 10) / 2 * SCALE}px; top:{(fp.height - 10) / 2 * SCALE}px; transform:rotate({device.rotation}deg)">
                            <div class="stg-mini-grid" style="grid-template-columns:repeat({MINI_GRID_SIZE},1fr); grid-template-rows:repeat({MINI_GRID_SIZE},1fr)">
                                {#each Array(MINI_GRID_SIZE) as _, row}
                                    {#each Array(MINI_GRID_SIZE) as _, col}
                                        {@const cell = cellAt(row, col)}
                                        {@const hasLight = cell && cell.sysexPad != null}
                                        <div class="stg-mini-pad"
                                            style="background:{hasLight ? padColour(frame, cell.sysexPad) : 'transparent'}"
                                            title={hasLight ? t('modals.stage.sysexPad', { pad: cell.sysexPad }) : ''}></div>
                                    {/each}
                                {/each}
                            </div>
                        </div>
                        <div class="stg-device-label">{device.instanceNo}{#if device.isPrimary}<span class="stg-primary-badge">★</span>{/if}</div>
                    </div>
                {/each}
            </div>
        </div>

        </section>
        <section class="stg-controls-pane">
        <div class="stg-pane-heading stg-devices-heading">
            <h3>{t('modals.stage.devices')} <span>{formatNumber(kinetic.devices.length)}</span></h3>
        </div>
        <div class="stg-device-list">
            {#each kinetic.devices as device (device.id)}
                <div class="stg-device-row">
                    <div class="stg-device-identity">
                        <span class="al-dim stg-section-label">{t('modals.stage.deviceSection')}</span>
                        <input class="al-text-input stg-name-input" aria-label={t('modals.stage.deviceName')} value={device.instanceNo} maxlength="32"
                            onchange={e => renameDevice(device.id, e.currentTarget.value)} />
                        <div class="stg-identity-actions">
                            <button class="al-btn al-btn-sm {device.isPrimary ? 'al-btn-blue' : ''}" onclick={() => setPrimaryDevice(device.id)}>
                                {device.isPrimary ? t('modals.stage.primary') : t('modals.stage.setPrimary')}
                            </button>
                            <label class="al-toggle-wrap stg-enabled">
                                <input type="checkbox" checked={device.enabled}
                                    onchange={e => { pushKineticUndo(); updateDevice(device.id, { enabled: e.target.checked }); }} />
                                <span class="al-dim">{t('shared.enabled')}</span>
                            </label>
                        </div>
                    </div>
                    <div class="stg-device-controls">
                        <div class="stg-control-group stg-placement-controls">
                            <span class="al-dim stg-section-label">{t('modals.stage.placement')}</span>
                            <div class="stg-rotation-row">
                                <label class="stg-rotation"><span>↻</span><input type="number" min="0" max="359" step="1" value={device.rotation} aria-label={t('modals.stage.rotationDegrees')}
                                    onchange={e => setRotation(device, e.currentTarget.value)} /><span>°</span></label>
                                <input class="stg-rotation-slider" type="range" min="0" max="359" step="1" value={device.rotation} aria-label={t('modals.stage.rotateDevice')}
                                    onfocus={() => beginRotationSlider(device)}
                                    onpointerdown={() => beginRotationSlider(device)}
                                    onpointerup={() => sliderEditingDeviceId = null}
                                    onpointercancel={() => sliderEditingDeviceId = null}
                                    oninput={e => previewRotation(device, e.currentTarget.value)}
                                    onchange={() => sliderEditingDeviceId = null} />
                            </div>
                        </div>
                        <div class="stg-control-group stg-layer-controls">
                            <div class="stg-layer-heading"><span class="al-dim stg-section-label">{t('modals.stage.layer')}</span><span class="stg-layer-number">{layerPosition(device) + 1}/{kinetic.devices.length}</span></div>
                            <div class="stg-layer-buttons">
                                <button class="al-btn al-btn-sm" title={t('modals.stage.bringToFront')} aria-label={t('modals.stage.bringToFront')} disabled={layerPosition(device) === kinetic.devices.length - 1}
                                    onclick={() => reorderDeviceLayer(device.id, 'front')}>⇈</button>
                                <button class="al-btn al-btn-sm" title={t('modals.stage.moveForward')} aria-label={t('modals.stage.moveForward')} disabled={layerPosition(device) === kinetic.devices.length - 1}
                                    onclick={() => reorderDeviceLayer(device.id, 'forward')}>↑</button>
                                <button class="al-btn al-btn-sm" title={t('modals.stage.moveBackward')} aria-label={t('modals.stage.moveBackward')} disabled={layerPosition(device) === 0}
                                    onclick={() => reorderDeviceLayer(device.id, 'backward')}>↓</button>
                                <button class="al-btn al-btn-sm" title={t('modals.stage.sendToBack')} aria-label={t('modals.stage.sendToBack')} disabled={layerPosition(device) === 0}
                                    onclick={() => reorderDeviceLayer(device.id, 'back')}>⇊</button>
                            </div>
                        </div>
                        <div class="stg-control-group stg-routing-controls">
                            <span class="al-dim stg-section-label">{t('modals.stage.hardware')}</span>
                            <div class="stg-select-row">
                                <label class="stg-logomode" title={t('modals.stage.exportTitle')}>
                                    <span>{t('modals.stage.export')}</span>
                                    <select class="al-select stg-logomode-select" value={device.logoOrMode}
                                        onchange={e => { pushKineticUndo(); invalidateDeviceAddresses(device.id); updateDevice(device.id, { logoOrMode: e.target.value }); }}>
                                        <option value="logo">{t('modals.stage.logoOption')}</option><option value="mode">{t('modals.stage.modeOption')}</option>
                                    </select>
                                </label>
                                <label class="stg-logomode" title={t('modals.stage.displayTitle')}>
                                    <span>{t('modals.stage.display')}</span>
                                    <select class="al-select stg-logomode-select" value={device.displayMode}
                                        onchange={e => handleDisplayModeChange(device, e.target.value)}>
                                        <option value="palette">{t('modals.stage.paletteOption')}</option><option value="sysex">{t('modals.stage.sysexOption')}</option>
                                    </select>
                                </label>
                                <label class="stg-logomode" title={t('modals.stage.modelTitle')}>
                                    <span>{t('modals.stage.modelLabel')}</span>
                                    <select class="al-select stg-logomode-select" value={device.hardwareModel ?? 'auto'}
                                        onchange={e => handleHardwareChange(device, { hardwareModel: e.target.value })}>
                                        <option value="auto">{t('modals.stage.modelAuto')}</option>
                                        <option value="pro_mk1">{t('modals.stage.modelProMk1')}</option>
                                        <option value="pro_mk3">{t('modals.stage.modelProMk3')}</option>
                                        <option value="launchpad_x">{t('modals.stage.modelLaunchpadX')}</option>
                                        <option value="mini_mk3">{t('modals.stage.modelMiniMk3')}</option>
                                        <option value="mk2">{t('modals.stage.modelMk2')}</option>
                                    </select>
                                </label>
                                <label class="stg-logomode" title={t('modals.stage.firmwareTitle')}>
                                    <span>{t('modals.stage.firmwareLabel')}</span>
                                    <select class="al-select stg-logomode-select" value={device.hardwareFirmware ?? 'auto'}
                                        onchange={e => handleHardwareChange(device, { hardwareFirmware: e.target.value })}>
                                        <option value="auto">{t('modals.stage.firmwareAuto')}</option>
                                        <option value="stock">{t('modals.stage.firmwareStock')}</option>
                                        <option value="performance_cfw">{t('modals.stage.firmwarePerformance')}</option>
                                        <option value="corefw">{t('modals.stage.firmwareCore')}</option>
                                    </select>
                                </label>
                                <label class="stg-logomode" title={t('modals.stage.deviceTitle')}>
                                    <span>{t('modals.stage.deviceLabel')}</span>
                                    <select class="al-select stg-output-select" value={device.outputPort ?? ''}
                                        onchange={e => handleDeviceChange(device, e.target.value)}>
                                        <option value="">{t('shared.none')}</option>
                                        {#each availablePorts as port}<option value={port}>{port}</option>{/each}
                                    </select>
                                </label>
                                <button class="al-btn al-btn-sm al-btn-danger stg-remove"
                                    disabled={kinetic.devices.length <= 1} onclick={() => handleRemove(device.id)}>🗑️</button>
                            </div>
                        </div>
                    </div>
                </div>
            {/each}
        </div>

        <div class="stg-footer">
            <span class="al-dim" style="font-size:11px;margin-right:auto">
                {t('modals.stage.deviceCount', { count: kinetic.devices.length })}
            </span>
            <label class="stg-logomode" title={t('modals.stage.pushRateTitle')}>
                <span class="al-dim" style="font-size:10px">{t('modals.stage.pushRate')}</span>
                <select class="al-select stg-logomode-select" value={pushRateHz}
                    onchange={e => onPushRateChange(parseInt(e.target.value))}>
                    {#each LIVE_PUSH_RATE_PRESETS as hz}
                        <option value={hz}>{rateLabel(hz)}</option>
                    {/each}
                </select>
            </label>
            <button class="al-btn al-btn-blue" onclick={handleAddDevice}>+ {t('modals.stage.addDevice')}</button>
        </div>
        </section>
        </div>
    </div>
</div>
{/if}

<style>
.stg-overlay {
    position: fixed; inset: 0; z-index: 2200;
    display: flex; align-items: center; justify-content: center;
    background: var(--color-glass-overlay);
    backdrop-filter: blur(10px) saturate(1.2);
    -webkit-backdrop-filter: blur(10px) saturate(1.2);
    animation: al-overlay-in var(--duration-enter) var(--ease-out) both;
    user-select: none; -webkit-user-select: none;
}
.stg-modal {
    background: var(--color-glass-modal);
    border: 1px solid var(--color-border-bright);
    border-radius: var(--radius-xl);
    padding: var(--space-6);
    width: min(96vw, 1480px);
    max-height: 88vh;
    overflow-y: auto;
    backdrop-filter: blur(20px) saturate(1.4);
    -webkit-backdrop-filter: blur(20px) saturate(1.4);
    box-shadow: var(--shadow-modal);
    animation: al-modal-in var(--duration-enter) var(--ease-spring) both;
}
.stg-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: var(--space-2); user-select: none; -webkit-user-select: none; }
.stg-title  { font-size: var(--font-size-lg); font-weight: var(--font-weight-semibold); user-select: none; -webkit-user-select: none; }
.stg-workspace { display:grid; grid-template-columns:minmax(0, 1.08fr) minmax(460px, 1fr); gap:18px; align-items:stretch; }
.stg-layout-pane { min-width:0; display:flex; flex-direction:column; }
.stg-controls-pane { min-width:0; }
.stg-pane-heading { min-height:40px; display:flex; align-items:baseline; justify-content:space-between; gap:12px; margin-bottom:10px; }
.stg-pane-heading h3 { margin:0; color:var(--color-text); font-size:13px; font-weight:600; }
.stg-pane-heading p { margin:0; font-size:10px; }
.stg-devices-heading h3 { display:flex; align-items:center; gap:7px; }
.stg-devices-heading h3 span { color:var(--color-text-dim); font-size:10px; font-family:'Syne', monospace; font-weight:400; }

.stg-canvas-wrap {
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface-1);
    overflow: auto;
    margin-bottom: var(--space-4);
    padding: 36px;
    min-height: 280px;
    min-width: 100%;
    box-sizing: border-box;
    flex:1 0 280px;
    display:flex;
}
.stg-canvas {
    position: relative; width: 100%; min-height: 240px; min-width: 100%; flex:1;
    background-image:radial-gradient(var(--color-text-dim) 0.55px, transparent 0.7px);
    background-size:20px 20px;
    background-position:0 0;
}

.stg-device {
    position: absolute;
    border: 0;
    cursor: grab;
    display: flex;
    flex-direction: column;
    overflow: visible;
    background: transparent;
    user-select: none;
    pointer-events: none;
    -webkit-user-select: none;
}
.stg-device:active { cursor: grabbing; }
.stg-device:hover { z-index:3; }
.stg-device.primary .stg-board { border-color: var(--color-accent); }
.stg-device.disabled { opacity: 0.4; }

.stg-board {
    position: absolute;
    width: 160px; height: 160px;
    display: flex;
    border: 1.5px solid rgba(255,255,255,0.18);
    border-radius: var(--radius-sm);
    background: rgba(18,22,40,0.9);
    transform-origin: center;
    pointer-events: auto;
}
.stg-mini-grid {
    display: grid;
    gap: 1px;
    flex: 1;
    padding: 3px;
}
.stg-mini-pad { border-radius: 1px; aspect-ratio: 1; }

.stg-device-label {
    font-size: 8px;
    font-family: 'Syne', monospace;
    color: rgba(255,255,255,0.9);
    position: absolute;
    left: 5px; top: 5px;
    padding: 2px 4px;
    background: rgba(0,0,0,0.45);
    border-radius: 3px;
    display: flex; align-items: center; gap: 3px;
    max-width: calc(100% - 10px); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    pointer-events:none;
    z-index:1;
    user-select: none; -webkit-user-select: none;
}
.stg-primary-badge { color: var(--color-accent); }

.stg-device-list { display: flex; flex-direction: column; gap: 8px; margin-bottom: var(--space-3); }
.stg-device-row {
    display: grid; grid-template-columns: minmax(110px, .42fr) minmax(0, 1.58fr); align-items: stretch; gap: 9px;
    padding: 9px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-1);
}
.stg-device-identity { display:flex; flex-direction:column; gap:7px; justify-content:center; min-width:0; }
.stg-section-label { font-size:9px; letter-spacing:.08em; font-weight:600; }
.stg-name-input { width:100%; height:30px; font-size:12px; }
.stg-identity-actions { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
.stg-enabled { margin:0; }
.stg-device-controls { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:7px; min-width:0; }
.stg-control-group { display:flex; flex-direction:column; justify-content:center; gap:8px; min-width:0; padding:8px 10px; border:1px solid var(--color-border); border-radius:var(--radius-md); background:var(--color-surface-2); }
.stg-routing-controls { grid-column:1 / -1; }
.stg-rotation-row { display:flex; align-items:center; gap:10px; }
.stg-rotation { display:flex; align-items:center; gap:4px; border:1px solid var(--color-border); border-radius:var(--radius-sm); padding:4px 7px; color:var(--color-text-secondary); background:var(--color-surface-1); flex:0 0 auto; }
.stg-rotation input { width:42px; border:0; background:transparent; color:var(--color-text); font:inherit; text-align:right; outline:none; }
.stg-rotation-slider { flex:1; min-width:44px; accent-color:var(--color-accent); }
.stg-layer-heading { display:flex; justify-content:space-between; align-items:center; }
.stg-layer-number { font:10px 'Syne', monospace; color:var(--color-text-dim); }
.stg-layer-buttons { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:4px; }
.stg-layer-buttons .al-btn { min-width:0; padding-left:3px; padding-right:3px; }
.stg-rotation-hint { font-size:10px; color:var(--color-text-dim); }
.stg-select-row { display:flex; align-items:center; flex-wrap:wrap; gap:6px; }
.stg-logomode { display:flex; align-items:center; gap:5px; color:var(--color-text-secondary); font-size:10px; }
.stg-logomode-select { width:76px; height:28px; font-size:11px; }
.stg-output-select { width:140px; height:28px; font-size:11px; }
.stg-remove { margin-left:auto; }

@media (max-width: 1100px) {
    .stg-workspace { grid-template-columns:1fr; }
}

@media (max-width: 760px) {
    .stg-device-row { grid-template-columns: 1fr; }
    .stg-device-controls { grid-template-columns:1fr; }
    .stg-remove { margin-left:0; }
}

.stg-footer { display: flex; align-items: center; gap: 8px; padding-top: var(--space-3); border-top: 1px solid var(--color-border); }
</style>
