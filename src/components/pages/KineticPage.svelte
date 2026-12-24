<!--
// loop advances transport every frame while playing; while paused tickPreview only runs when playheadTick/graphVersion changed (scrub/param edits), and the loop stops entirely while hidden
-->
<script>
import { onMount, onDestroy } from 'svelte';
import { setDiscordContext } from '../../lib/aerolux/discord.js';
import { save } from '@tauri-apps/plugin-dialog';
import { writeFile } from '@tauri-apps/plugin-fs';
import {
    kinetic, getPrimaryDevice, deviceLabel, currentInstances, currentWires, advancePlayhead, play, pause, addNode, seekTo, setLoop, setBpm,
    availableGradients, initKineticLiveDisconnectListener, buildEngineContext
} from '../../stores/kinetic.svelte.js';
import { nodeDragGhost, stageEditor, touchbarSelection } from '../../stores/kineticUiSignals.svelte.js';
import { suggestNodePosition } from '../../lib/aerolux/kinetic/graphNavigation.js';
import { kineticPreview, tickPreview, resetPreview } from '../../stores/kineticPreview.svelte.js';
import { compileGraph } from '../../lib/aerolux/kinetic/compileGraph.js';
import { resolveField } from '../../lib/aerolux/kinetic/nodeRegistry.js';
import { exportDeviceToMidi, exportAllDevicesToMidi } from '../../lib/aerolux/kinetic/midiExport.js';
import { getDeviceGrid } from '../../lib/aerolux/kinetic/sampleDevice.js';
import { ticksPerSecondForTransport } from '../../lib/aerolux/kinetic/simClock.js';
import { startLivePushDriver, stopLivePushDriver } from '../../lib/aerolux/kinetic/livePush.js';
import { editor } from '../../stores/velocity.svelte.js';
import { setTransportHandler, setClipImportHandler, setClipChangeHandler, setPreviewHandler, sendTransportUpdate, bridge } from '../../stores/bridge.svelte.js';
import { sendEffect, updateLinkedClip } from '../../lib/aerolux/bridge/clips.js';
import { getClipForInstance } from '../../lib/aerolux/bridge/session.js';
import { sampleFieldsToNoteOns } from '../../lib/aerolux/kinetic/midiExport.js';
import { showToast } from '../../lib/aerolux/toast.js';
import { hapticSnap } from '../../lib/aerolux/haptics.js';
import NodeGraph from '../studio/NodeGraph.svelte';
import NodeMenu from '../studio/NodeMenu.svelte';
import NodeIcon from '../studio/NodeIcon.svelte';
import NodeInspector from '../studio/NodeInspector.svelte';
import SplinePanel from '../studio/SplinePanel.svelte';
import TransportBar from '../studio/TransportBar.svelte';
import MultiDevicePreview from '../studio/MultiDevicePreview.svelte';
import StageModal from '../modals/StageModal.svelte';
import { projects, setActiveEditor } from '../../stores/projects.svelte.js';
import { focusKineticSurface, registerKineticKeyboardActions } from '../../stores/kineticKeyboard.svelte.js';
import NoteEditorModal from '../modals/NoteEditorModal.svelte';
import SplineEditorModal from '../modals/SplineEditorModal.svelte';
import AirbotPanel from '../airbot/AirbotPanel.svelte';
import { initAirbot, airbot } from '../../stores/airbot/airbot.svelte.js';
import { airbotProductionDeps } from '../../stores/airbot/airbotProductionDeps.js';
import { t } from '../../stores/locale.svelte.js';

let exporting = $state(false);
let baking = $state(false);
let sendingToLive = $state(false);
let multiSelectCount = $state(0);
let nodeGraphRef = $state(null);

let nodeMenuWidth = $state(232);
let inspectorWidth = $state(348);

let graphWidth = $state(50);
let contentHeight = $state(55);

let nodeMenuVisible = $state(true);

const RESIZE_SNAP_THRESHOLD = {
    px: 18,
    graph: 3,
    content: 2.5,
};

const DEFAULT_LAYOUT = {
    nodeMenuWidth: 232,
    inspectorWidth: 348,
    graphWidth: 50,
    contentHeight: 55,
};

let rafId = null;
let lastFrameTime = null;
let lastPreviewTick = null;
let lastGraphVersion = null;

function loop(now) {
    if (lastFrameTime == null) lastFrameTime = now;
    const dtSeconds = (now - lastFrameTime) / 1000;
    lastFrameTime = now;
    advancePlayhead(dtSeconds);
    const playing = kinetic.transport.playing;
    if (playing || kinetic.transport.playheadTick !== lastPreviewTick || kinetic.graphVersion !== lastGraphVersion) {
        tickPreview(kinetic.transport.playheadTick, playing ? dtSeconds : 0);
        lastPreviewTick = kinetic.transport.playheadTick;
        lastGraphVersion = kinetic.graphVersion;
    }
    rafId = requestAnimationFrame(loop);
}

function onVisibilityChange() {
    if (document.hidden) {
        if (rafId != null) { cancelAnimationFrame(rafId); rafId = null; }
        lastFrameTime = null;
    } else if (rafId == null) {
        lastFrameTime = null;
        rafId = requestAnimationFrame(loop);
    }
}

onMount(() => {
    document.addEventListener('visibilitychange', onVisibilityChange);
    if (!document.hidden) rafId = requestAnimationFrame(loop);
});
onDestroy(() => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    if (rafId != null) cancelAnimationFrame(rafId);
    rafId = null;
});

// live-push: own interval, context re-read every tick (not captured) so it tracks the live store
onMount(() => {
    window.addEventListener('aerolux:kinetic:export', handleExport);
    window.addEventListener('aerolux:kinetic:send-live', handleSendToLive);
    window.addEventListener('aerolux:kinetic:stage', openStageFromTouchBar);
    initKineticLiveDisconnectListener();
    startLivePushDriver(() => buildEngineContext(kinetic.transport.playheadTick));
});
onDestroy(() => {
    stopLivePushDriver();
    window.removeEventListener('aerolux:kinetic:export', handleExport);
    window.removeEventListener('aerolux:kinetic:send-live', handleSendToLive);
    window.removeEventListener('aerolux:kinetic:stage', openStageFromTouchBar);
});

function openStageFromTouchBar() { stageEditor.open = true; }

// kinetic shortcuts uniformity handler
let unregisterKineticPageKeys;
onMount(() => {
    setDiscordContext('kinetic');
    initAirbot(airbotProductionDeps({ model: null, capabilities: null }));
    airbot()?.openFromNode('proof');
    focusKineticSurface('graph');
    unregisterKineticPageKeys = registerKineticKeyboardActions('page', {
        togglePlayback: () => {
            kinetic.transport.playing ? pause() : play();
            sendTransportUpdate(kinetic.transport).catch(() => {});
        },
        toggleNodeMenu,
    });
    setActiveEditor('kinetic');
    setTransportHandler(({ bpm, playing, beat, loop }) => {
        if (typeof bpm === 'number' && bpm > 0 && bpm !== kinetic.transport.bpm) setBpm(bpm);
        if (typeof playing === 'boolean' && playing !== kinetic.transport.playing) {
            playing ? play() : pause();
        }
        if (typeof beat === 'number') seekTo(beat * kinetic.transport.timeDiv);
        if (typeof loop?.enabled === 'boolean' && loop.enabled !== kinetic.transport.loop) setLoop(loop.enabled);
    });
    setClipImportHandler(({ clipId, clipData }) => {
        const selectedIds = touchbarSelection.ids ?? [];
        const position = selectedIds.length
            ? suggestNodePosition(currentInstances(), selectedIds)
            : undefined;
        const node = addNode('clipImport', { clipData }, position);
        showToast(t('toasts.kinetic.clipImported', { clipId }), 'success', 4000);
        return node?.instanceId ?? null;
    });
    setClipChangeHandler(({ clipId, missing }) => showToast(missing ? t('toasts.kinetic.clipDeleted', { clipId }) : t('toasts.kinetic.clipChanged', { clipId }), 'warning', 6000));
    setPreviewHandler((position) => {
        if (position) seekTo(position.localBeat * kinetic.transport.timeDiv);
    });
});
onDestroy(() => {
    unregisterKineticPageKeys?.();
    setTransportHandler(null);
    setClipImportHandler(null);
    setClipChangeHandler(null);
    setPreviewHandler(null);
});

// header actions
async function handleBakeClick() {
    if (multiSelectCount < 1) {
        showToast(t('toasts.kinetic.bakeSelectFirst'), 'info', 3500);
        return;
    }
    if (!nodeGraphRef || baking) return;
    baking = true;
    // paint "Baking..." first: bake loop blocks main thread, otherwise no feedback on a slow bake
    await new Promise(requestAnimationFrame);
    try {
        nodeGraphRef.bakeCurrentSelection();
    } finally {
        baking = false;
    }
}

async function handleExport() {
    exporting = true;
    try {
        const context = {
            palette: editor.palette,
            devices: kinetic.devices,
            gradients: availableGradients.map,
        };
        const compiled = compileGraph(
            currentInstances(),
            currentWires(),
            context,
            resolveField
        );
        const enabledDevices = kinetic.devices.filter(d => d.enabled);
        const gridsByDeviceId = new Map();

        for (const device of enabledDevices) {
            gridsByDeviceId.set(device.id, getDeviceGrid(device));
        }
        const files = exportAllDevicesToMidi(
            enabledDevices,
            gridsByDeviceId,
            compiled.outputs,
            {
                totalDuration: kinetic.transport.totalDuration,
                tickStep: 4,
                palette: editor.palette,
                timeDiv: kinetic.transport.timeDiv,
                bpm: kinetic.transport.bpm,
            }
        );

        let exportedCount = 0;
        for (const device of enabledDevices) {
            const bytes = files.get(device.id);
            if (!bytes) continue;
            const path = await save({
                defaultPath: `${device.instanceNo
                    .toLowerCase()
                    .replace(/\s+/g, '_')}_${device.id.slice(-6)}.mid`,
                filters: [{ name: 'MIDI', extensions: ['mid'] }],
            });
            if (!path) continue;
            await writeFile(path, bytes);
            exportedCount++;
        }
        if (exportedCount > 0) {
            showToast(
                t('toasts.kinetic.exportedFiles', { count: exportedCount }),
                'success'
            );
        } else {
            showToast(t('toasts.kinetic.exportCancelled'), 'info');
        }
    } catch (err) {
        showToast(t('toasts.kinetic.exportFailed', { error: err.message }), 'error');
    } finally {
        exporting = false;
    }
}

async function handleSendToLive() {
    if (!bridge.connected || sendingToLive) return;
    const devices = kinetic.devices.filter(device => device.enabled);
    if (!devices.length) { showToast(t('toasts.kinetic.sendNoDevice'), 'error'); return; }
    sendingToLive = true;
    try {
        const context = { palette: editor.palette, devices: kinetic.devices, gradients: availableGradients.map };
        const compiled = compileGraph(currentInstances(), currentWires(), context, resolveField);
        // Device IDs are stable bridge identities; a shared output-node ID would make devices overwrite each other's clip links
        const orderedDevices = [
            ...devices.filter(device => device.id === getPrimaryDevice()?.id),
            ...devices.filter(device => device.id !== getPrimaryDevice()?.id),
        ];
        const noteOnsByDevice = sampleFieldsToNoteOns(orderedDevices.map(device => ({
            id: device.id,
            field: compiled.outputs[device.id] ?? compiled.outputs.canvas ?? null,
            localCells: getDeviceGrid(device),
            logoOrMode: device.logoOrMode,
            device,
        })), {
            totalDuration: kinetic.transport.totalDuration,
            tickStep: 4,
            palette: editor.palette,
            ticksPerSecond: ticksPerSecondForTransport(kinetic.transport),
        });
        for (const device of orderedDevices) {
            const noteOns = noteOnsByDevice.get(device.id) ?? [];
            const instanceId = device.id;
            const opts = {
                timeDiv: kinetic.transport.timeDiv,
                bpm: kinetic.transport.bpm,
                startBeat: bridge.transport.beat,
                lengthBeats: kinetic.transport.totalDuration / kinetic.transport.timeDiv,
                outputID: device.id,
                outputName: deviceLabel(device),
            };
            const linkedClip = getClipForInstance(instanceId);
            if (linkedClip) {
                await updateLinkedClip(instanceId, noteOns, opts);
            } else {
                const clipId = await sendEffect(instanceId, noteOns, opts);
                bridge.links = [...bridge.links, {
                    clipId,
                    effectId: instanceId,
                    outputID: device.id,
                    outputName: deviceLabel(device),
                    startBeat: opts.startBeat,
                    status: 'linked',
                }];
            }
        }
        showToast(t('toasts.kinetic.sentToLive', { count: orderedDevices.length }), 'success', 3500);
    } catch (error) {
        showToast(t('toasts.kinetic.sendFailed', { error: error.message }), 'error', 5000);
    } finally {
        sendingToLive = false;
    }
}

// resizing

function snapValue(value, target, threshold) {
    const snapped = Math.abs(value - target) <= threshold;
    return {
        value: snapped ? target : value,
        snapped,
    };
}

function startResize(event, type) {
    event.preventDefault();

    const startX = event.clientX;
    const startY = event.clientY;

    const startNodeMenuWidth = nodeMenuWidth;
    const startInspectorWidth = inspectorWidth;
    const startGraphWidth = graphWidth;
    const startContentHeight = contentHeight;

    let wasSnapped = false;

    function applySnap(value, target, threshold, e) {
        if (e.shiftKey) {
            wasSnapped = false;
            return value;
        }
        const result = snapValue(value, target, threshold);
        if (result.snapped && !wasSnapped) { hapticSnap(); }
        wasSnapped = result.snapped;
        return result.value;
    }

    function onMove(e) {
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;

        if (type === 'node-menu') {
            let width = clamp(startNodeMenuWidth + dx, 160, 420);
            width = applySnap(
                width,
                DEFAULT_LAYOUT.nodeMenuWidth,
                RESIZE_SNAP_THRESHOLD.px,
                e
            );
            nodeMenuWidth = width;
        }

        if (type === 'inspector') {
            let width = clamp(startInspectorWidth - dx, 280, 500);
            width = applySnap(
                width,
                DEFAULT_LAYOUT.inspectorWidth,
                RESIZE_SNAP_THRESHOLD.px,
                e
            );
            inspectorWidth = width;
        }

        if (type === 'graph') {
            const bottomRow = document.querySelector('.kp-bottom-row');
            if (!bottomRow) return;
            const width = bottomRow.getBoundingClientRect().width;
            let value = startGraphWidth + (dx / width) * 100;
            value = clamp(value, 25, 75);
            value = applySnap(
                value,
                DEFAULT_LAYOUT.graphWidth,
                RESIZE_SNAP_THRESHOLD.graph,
                e
            );
            graphWidth = value;
        }

        if (type === 'content-height') {
            const shell = document.querySelector('.kp-shell');
            if (!shell) return;
            const height = shell.getBoundingClientRect().height;
            let value = startContentHeight + (dy / height) * 100;
            value = clamp(value, 35, 75);
            value = applySnap(
                value,
                DEFAULT_LAYOUT.contentHeight,
                RESIZE_SNAP_THRESHOLD.content,
                e
            );
            contentHeight = value;
        }
    }

    function stopResize() {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', stopResize);
        document.body.classList.remove('is-resizing');
    }
    document.body.classList.add('is-resizing');
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', stopResize);
}

function resetResize(type) {
    switch (type) {
        case 'node-menu':
            nodeMenuWidth = DEFAULT_LAYOUT.nodeMenuWidth;
            break;

        case 'inspector':
            inspectorWidth = DEFAULT_LAYOUT.inspectorWidth;
            break;

        case 'graph':
            graphWidth = DEFAULT_LAYOUT.graphWidth;
            break;

        case 'content-height':
            contentHeight = DEFAULT_LAYOUT.contentHeight;
            break;
    }
}

function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
}

function toggleNodeMenu() {
    nodeMenuVisible = !nodeMenuVisible;
}

</script>

<div class="kp-shell" style="--content-height: {contentHeight}vh;">

    <header class="al-header">
        <div class="al-header-brand">
            <span class="al-logo-text">Kine<span class="al-logo-accent">tic</span></span>
            <span class="al-logo-sub">{t('kinetic.page.subtitle')}</span>
        </div>
        <div class="kp-header-right">
            <span class="kp-bridge-status" class:connected={bridge.connected} title={bridge.connected ? t('kinetic.page.bridgeConnectedTitle') : t('kinetic.page.bridgeDisconnectedTitle')}>
                <span class="kp-status-light" aria-hidden="true"></span>
                {bridge.connected ? t('kinetic.page.abletonLinked') : t('kinetic.page.abletonNotLinked')}
            </span>
            <div class="al-header-actions">
                <button class="al-btn" onclick={() => stageEditor.open = true} title={t('kinetic.page.stageTitle')}>
                    <svg class="kp-action-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M8 8h3v3H8zM13 8h3v3h-3zM8 13h3v3H8zM13 13h3v3h-3z"/></svg>
                    {t('kinetic.page.stage')}
                </button>
                <button
                    class="al-btn"
                    onclick={handleBakeClick}
                    disabled={multiSelectCount < 1 || baking}
                    title={multiSelectCount < 1 ? t('kinetic.page.bakeSelectFirst') : t('kinetic.page.bakeTitle')}
                >
                    <svg class="kp-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4.5 7.8 7.5 4.3 7.5-4.3M12 12.1V21"/></svg>
                    {baking ? t('kinetic.page.baking') : t('kinetic.page.bake')}
                </button>
                <button class="al-btn al-btn-blue" onclick={handleExport} disabled={exporting} title={t('kinetic.page.exportTitle')}>
                    <svg class="kp-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v3h16v-3"/></svg>
                    {exporting ? t('kinetic.page.exporting') : t('kinetic.page.export')}
                </button>
                <button class="al-btn" onclick={handleSendToLive} disabled={!bridge.connected || sendingToLive} title={bridge.connected ? t('kinetic.page.sendLiveTitle') : t('kinetic.page.sendLiveDisconnectedTitle')}>
                    <svg class="kp-action-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 14h3l2.2-6 3.5 12 2.6-8 1.6 4H21"/></svg>
                    {sendingToLive ? t('kinetic.page.sending') : t('kinetic.page.sendToLive')}
                </button>
            </div>
        </div>
    </header>

    <div
    class="kp-content-row"
    class:node-menu-hidden={!nodeMenuVisible}
    style="--node-menu-width: {nodeMenuVisible ? nodeMenuWidth : 0}px; --node-menu-handle-width: {nodeMenuVisible ? 6 : 0}px; --inspector-width: {inspectorWidth}px;"
    >
        <aside class="kp-nodemenu al-pane">
            <NodeMenu />
        </aside>

        <div
            class="kp-resize-handle kp-resize-handle-vertical kp-resize-node-menu"
            role="separator" aria-label={t('kinetic.page.resizeNodeMenu')}
            onpointerdown={(e) => startResize(e, 'node-menu')}
            ondblclick={() => resetResize('node-menu')}
        ></div>

        <div class="kp-preview al-pane">
            <div class="al-pane-head kp-region-head">
                <h2 class="al-pane-title">{t('kinetic.page.devicePreview')}</h2>
                <div class="kp-preview-meta">
                    <span class="al-pane-meta">
                        <span class="kp-status-light active" aria-hidden="true"></span>
                        {t('kinetic.page.enabledCount', { count: kinetic.devices.filter(device => device.enabled).length })}
                    </span>
                    <button
                        type="button"
                        class="al-icon-btn al-btn-ghost kp-preview-reset"
                        onclick={resetPreview}
                        aria-label={t('kinetic.page.resetPreview')}
                        title={t('kinetic.page.resetPreviewTitle')}
                    >
                        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10a5.5 5.5 0 1 0 1.6-3.9M4.5 4.2v3.2h3.2"/></svg>
                    </button>
                </div>
            </div>
            <MultiDevicePreview />
        </div>

        <div
            class="kp-resize-handle kp-resize-handle-vertical kp-resize-inspector"
            role="separator" aria-label={t('kinetic.page.resizeInspector')}
            onpointerdown={(e) => startResize(e, 'inspector')}
            ondblclick={() => resetResize('inspector')}
        ></div>

        <aside class="kp-inspector al-pane">
            <NodeInspector />
        </aside>
    </div>

    <div
        class="kp-resize-handle kp-resize-handle-horizontal"
        role="separator" aria-label={t('kinetic.page.resizeUpper')}
        onpointerdown={(e) => startResize(e, 'content-height')}
        ondblclick={() => resetResize('content-height')}
    ></div>

    <div class="kp-transport al-pane">
        <TransportBar />
    </div>

    <div class="kp-bottom-row" style="--graph-width: {graphWidth}%;">
        <div class="kp-graph al-pane">
            <NodeGraph
                bind:this={nodeGraphRef}
                bind:boundMultiSelectCount={multiSelectCount}
            />
        </div>

        <div
            class="kp-resize-handle kp-resize-handle-vertical kp-resize-graph"
            role="separator" aria-label={t('kinetic.page.resizeGraph')}
            onpointerdown={(e) => startResize(e, 'graph')}
            ondblclick={() => resetResize('graph')}
        ></div>

        <div class="kp-spline al-pane">
            <SplinePanel />
        </div>

        <div class="kp-airbot-slot">
            <AirbotPanel />
        </div>
    </div>

</div>

{#if nodeDragGhost.active}
    <div class="kp-drag-ghost" style="left:{nodeDragGhost.x}px; top:{nodeDragGhost.y}px">
        <span class="kp-drag-ghost-icon" style="color:{nodeDragGhost.color}" aria-hidden="true"><NodeIcon icon={nodeDragGhost.icon} size={16} gradient={nodeDragGhost.gradient} /></span>
        <span>{nodeDragGhost.labelKey ? t(nodeDragGhost.labelKey) : nodeDragGhost.label}</span>
    </div>
{/if}

<StageModal bind:open={stageEditor.open} />
<NoteEditorModal />
<SplineEditorModal />

<style>
/* shell */

.kp-shell {
    display: grid;
    grid-template-rows:
        56px
        minmax(260px, var(--content-height))
        8px
        auto
        minmax(220px, 1fr);
    height: 100vh;
    overflow: hidden;
    background: transparent;
    color: var(--color-text);
}

/* header */

.kp-shell > .al-header {
    position: relative;
    z-index: 1;
    min-width: 0;
    padding: 0 var(--space-6);
}

.kp-header-right {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-4);
    min-width: 0;
}

.kp-project-status {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: 220px;
    color: var(--color-text-dim);
    font-size: var(--font-size-xs);
    white-space: nowrap;
}
.kp-project-name { overflow: hidden; text-overflow: ellipsis; }
.kp-project-status.dirty .kp-project-name { color: var(--color-text-secondary); }
.kp-project-dot {
    width: 6px;
    height: 6px;
    flex: 0 0 auto;
    border-radius: var(--radius-full);
    background: var(--color-warning);
    box-shadow: var(--glow-warning);
}

.kp-bridge-status {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    color: var(--color-text-dim);
    font-size: var(--font-size-xs);
    white-space: nowrap;
}
.kp-bridge-status.connected { color: var(--color-success); }

.kp-status-light {
    width: 6px;
    height: 6px;
    flex: 0 0 auto;
    border-radius: var(--radius-full);
    background: var(--color-text-dim);
}
.kp-bridge-status.connected .kp-status-light { background: var(--color-success); box-shadow: var(--glow-success); }
.kp-status-light.active { background: var(--color-success); box-shadow: var(--glow-success); }

.kp-action-icon {
    width: 15px;
    height: 15px;
    flex: 0 0 auto;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.65;
    stroke-linecap: round;
    stroke-linejoin: round;
}

/* upper field */

.kp-content-row {
    position: relative;
    display: grid;
    grid-template-columns:
        var(--node-menu-width) var(--node-menu-handle-width, 10px)
        minmax(0, 1fr)
        10px
        var(--inspector-width);
    min-height: 0;
    padding: var(--space-3) var(--space-3) 0;
    transition: grid-template-columns var(--duration-base) var(--ease-smooth);
}

.kp-content-row.node-menu-hidden {
    --node-menu-width: 0px;
    --node-menu-handle-width: 0px;
}

.kp-nodemenu,
.kp-preview,
.kp-inspector,
.kp-graph,
.kp-spline { min-width: 0; min-height: 0; }

.kp-nodemenu { opacity: 1; transition: opacity var(--duration-fast) var(--ease-smooth); }
.kp-content-row.node-menu-hidden .kp-nodemenu { opacity: 0; pointer-events: none; }

.kp-inspector { padding: 0; container-type: inline-size; }

.kp-preview { overflow: hidden; }
.kp-region-head { min-height: 38px; }
.kp-preview-meta {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-width: 0;
}
.kp-preview-state {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--color-text-dim);
    font-size: var(--font-size-xs);
    white-space: nowrap;
}
.kp-preview-state.playing { color: var(--color-text-secondary); }
.kp-preview-reset {
    width: 24px;
    height: 24px;
    border-color: transparent;
    background: transparent;
    box-shadow: none;
}
.kp-preview-reset svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
}

.kp-shell .mdp-wrap {
    flex: 1;
    min-height: 0;
    padding: clamp(12px, 2vw, 28px);
}
.kp-shell .mdp-device-label {
    left: 4px;
    bottom: 4px;
    padding: 2px 5px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: var(--radius-sm);
    background: rgba(10, 13, 24, 0.68);
    color: rgba(235, 231, 222, 0.88);
    font-size: var(--font-size-2xs);
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
}

/* transport */

.kp-transport {
    flex-shrink: 0;
    margin: 0 var(--space-3);
}

/* lower field */

.kp-bottom-row {
    position: relative;
    display: grid;
    grid-template-columns:
        var(--graph-width)
        10px
        minmax(0, 1fr);
    min-height: 0;
    padding: var(--space-2) var(--space-3) var(--space-3);
}

.kp-airbot-slot {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 30;
}

/* resize handles */

.kp-resize-handle {
    position: relative;
    z-index: 20;
    background: transparent;
    touch-action: none;
}
.kp-resize-handle::after {
    content: '';
    position: absolute;
    opacity: 0;
    border-radius: var(--radius-full);
    background: var(--color-accent);
    box-shadow: var(--glow-accent);
    transition: opacity var(--duration-fast) var(--ease-smooth);
}
.kp-resize-handle:hover::after,
.kp-resize-handle:active::after { opacity: 0.7; }

.kp-resize-handle-vertical { cursor: col-resize; }
.kp-resize-handle-vertical::after {
    top: 10%;
    bottom: 10%;
    left: 4px;
    width: 2px;
}

.kp-resize-handle-horizontal { cursor: row-resize; }
.kp-resize-handle-horizontal::after {
    left: 12px;
    right: 12px;
    top: 3px;
    height: 2px;
}

/* inner panes */

:global(.kp-shell .nm-wrap) { flex: 1; min-height: 0; }
:global(.kp-shell .nm-head) {
    display: flex;
    align-items: center;
    min-height: 38px;
    padding: 0 var(--space-3);
    border-bottom: 1px solid var(--color-border);
    background: linear-gradient(180deg, rgba(255,255,255,0.035) 0%, rgba(255,255,255,0.00) 100%);
}
:global(.light .kp-shell .nm-head) {
    background: linear-gradient(180deg, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0.00) 100%);
}
:global(.kp-shell .nm-head h2) {
    margin: 0;
    color: var(--color-text);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-semibold);
    letter-spacing: -0.005em;
}
:global(.kp-shell .nm-search) { padding: var(--space-2) var(--space-3); border-bottom: 1px solid var(--color-border); }
:global(.kp-shell .nm-search .al-input) { height: 30px; }
:global(.kp-shell .nm-list) { padding: var(--space-2) 6px var(--space-3); }
:global(.kp-shell .nm-category) { margin-bottom: 2px; }
:global(.kp-shell .nm-category-header) {
    min-height: 30px;
    padding: 5px 8px;
    border-radius: var(--radius-sm);
    color: var(--color-text-secondary);
    font-size: var(--font-size-xs);
    letter-spacing: 0;
    text-transform: none;
}
:global(.kp-shell .nm-category-header:hover),
:global(.kp-shell .nm-subcategory-header:hover) { background: var(--color-surface-1); color: var(--color-text); }
:global(.kp-shell .nm-category-count),
:global(.kp-shell .nm-subcategory-count) { color: var(--color-text-dim); font-variant-numeric: tabular-nums; }
:global(.kp-shell .nm-category-chevron),
:global(.kp-shell .nm-subcategory-chevron) {
    display: inline-block;
    width: 6px;
    height: 6px;
    flex: 0 0 auto;
    border-top: 1.4px solid currentColor;
    border-right: 1.4px solid currentColor;
    transform: rotate(45deg);
    transition: transform var(--duration-fast) var(--ease-smooth);
}
:global(.kp-shell .nm-category-chevron.open),
:global(.kp-shell .nm-subcategory-chevron.open) { transform: rotate(135deg); }
:global(.kp-shell .nm-subcategory-header) { min-height: 28px; padding: 4px 8px 4px 16px; color: var(--color-text-secondary); font-size: var(--font-size-2xs); }
:global(.kp-shell .nm-items) { gap: 1px; padding-left: 5px; margin-bottom: 5px; }
:global(.kp-shell .nm-subcategory .nm-items) { padding-left: 14px; }
:global(.kp-shell .nm-item) {
    min-height: 30px;
    padding: 4px 8px;
    gap: 8px;
    border-radius: var(--radius-sm);
    color: var(--color-text-secondary);
    font-size: var(--font-size-xs);
}
:global(.kp-shell .nm-item:hover) { border-color: transparent; background: var(--color-surface-1); color: var(--color-text); }
:global(.kp-shell .nm-item-signal) { width: 3px; height: 13px; flex: 0 0 auto; border-radius: 2px; background: var(--nc); }

:global(.kp-shell .ng-shell),
:global(.kp-shell .sp-shell) { flex: 1; min-height: 0; }
:global(.kp-shell .ng-panel-head) {
    min-height: 38px;
    padding: 0 var(--space-3);
    border-bottom: 1px solid var(--color-border);
    background: linear-gradient(180deg, rgba(255,255,255,0.035) 0%, rgba(255,255,255,0.00) 100%);
}
:global(.light .kp-shell .ng-panel-head) {
    background: linear-gradient(180deg, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0.00) 100%);
}
:global(.kp-shell .ng-panel-title h2) { font-size: var(--font-size-sm); font-weight: var(--font-weight-semibold); }
:global(.kp-shell .ng-node-count) { font-size: var(--font-size-xs); }
:global(.kp-shell .ng-add-node) { min-height: 28px; border-radius: var(--radius-sm); font-size: var(--font-size-xs); }
:global(.kp-shell .ng-add-node:hover) { background: var(--color-surface-2); }

:global(.kp-shell .ng-canvas #ng-grid circle) { fill: var(--color-border-bright); }
:global(.kp-shell .ng-wire) { stroke: color-mix(in srgb, var(--color-accent) 46%, transparent); }
:global(.kp-shell .ng-wire:hover) { stroke: var(--color-accent); }
:global(.kp-shell .ng-wire.selected) { stroke: var(--color-accent); }
:global(.kp-shell .ng-node-mark) { stroke: color-mix(in srgb, var(--color-text) 70%, transparent); }
:global(.kp-shell .ng-node-composite-badge rect) {
    fill: var(--color-accent-subtle);
    stroke: var(--color-accent-border);
}
:global(.kp-shell .ng-minimap),
:global(.kp-shell .sp-minimap) {
    border-radius: var(--radius-sm);
    border-color: var(--color-border);
    background: var(--color-glass-header);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
}

/* selection, focus, scrollbars */

:global(.kp-shell ::selection) { background: var(--color-accent-subtle); color: var(--color-text); }
:global(.kp-shell *:focus-visible) { outline: 2px solid var(--color-accent); outline-offset: 2px; }

:global(.kp-shell),
:global(.kp-shell *) {
    scrollbar-color: var(--color-border-bright) transparent;
    scrollbar-width: thin;
}
:global(.kp-shell ::-webkit-scrollbar) { width: 8px; height: 8px; }
:global(.kp-shell ::-webkit-scrollbar-track) { background: transparent; }
:global(.kp-shell ::-webkit-scrollbar-thumb) {
    border: 2px solid transparent;
    border-radius: var(--radius-full);
    background: var(--color-border-bright);
    background-clip: padding-box;
}

/* drag ghost */

.kp-drag-ghost {
    position: fixed;
    z-index: 9999;
    transform: translate(-50%, -130%);
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 11px;
    border-radius: var(--radius-md);
    background: var(--color-glass-modal);
    border: 1px solid var(--color-border-bright);
    box-shadow: var(--shadow-modal);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-medium);
    color: var(--color-text);
    pointer-events: none;
    white-space: nowrap;
}
.kp-drag-ghost-icon { display: inline-flex; align-items: center; opacity: 0.85; }

/* narrow */

@media (max-width: 1100px) {
    .kp-project-status { display: none; }
}
@media (max-width: 900px) {
    :global(.kp-shell > .al-header) { padding: 0 var(--space-3); }
    .kp-bridge-status { display: none; }
    .kp-preview-state { display: none; }
    .kp-content-row,
    .kp-bottom-row { padding-inline: var(--space-2); }
    .kp-transport { margin-inline: var(--space-2); }
}

@media (max-width: 1500px) {
    :global(.kp-shell .sp-nav-hint) { display: none; }
}
</style>
