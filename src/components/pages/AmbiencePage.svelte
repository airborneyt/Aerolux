<!-- src/components/pages/AmbiencePage.svelte -->
<script>
import { onMount, onDestroy } from 'svelte';
import { showToast } from '../../lib/aerolux/toast.js';
import { setDiscordContext } from '../../lib/aerolux/discord.js';
import {
    ambience, ambienceUi, initAmbience, act, start, stop,
} from '../../stores/ambience.svelte.js';
import { audio, stopAudio, refreshAudioStatus } from '../../stores/audio.svelte.js';
import { t } from '../../stores/locale.svelte.js';
import AmbienceStage from '../ambience/AmbienceStage.svelte';
import LayerStack from '../ambience/LayerStack.svelte';
import LayerInspector from '../ambience/LayerInspector.svelte';
import AmbienceInsights from '../ambience/AmbienceInsights.svelte';

const DEFAULT_STAGE_WIDTH = 340;
const DEFAULT_INSPECTOR_WIDTH = 372;
const STAGE_MIN = 280;
const STAGE_MAX = 470;
const INSPECTOR_MIN = 300;
const INSPECTOR_MAX = 520;
const RAIL_MIN = 180;
const RAIL_MAX = 440;
const DEFAULT_RAIL_HEIGHT = 286;

let stageWidth = $state(DEFAULT_STAGE_WIDTH);
let inspectorWidth = $state(DEFAULT_INSPECTOR_WIDTH);
let railHeight = $state(DEFAULT_RAIL_HEIGHT);
let railOpen = $state(true);

onMount(() => {
    setDiscordContext('ambience');
    initAmbience().catch(e => {
        ambienceUi.error = t('ambience.error.runtimeUnavailable', { message: String(e) });
    });
    refreshAudioStatus().catch(() => {});
});


onDestroy(() => {
    document.body.classList.remove('amb-resizing', 'amb-resizing-row');
});

let recoveredDismissed = $state(false);

const selected = $derived(ambience.layers.find(l => l.id === ambience.selectedLayer) ?? null);
const running = $derived(ambience.state === 'running');
const stopping = $derived(ambience.state === 'stopping');
const startableDevices = $derived(
    ambience.devices.filter(d => !d.owner || d.owner === 'ambience')
);
const hasDevices = $derived(startableDevices.length > 0);
const devicesBusy = $derived(!hasDevices && ambience.devices.length > 0);
const audioLayer = $derived(
    ambience.layers.some(l => ambience.modes.find(m => m.id === l.mode)?.kind === 'audio')
);
const listening = $derived(audio.status.running);

const statusText = $derived(
    stopping ? t('ambience.status.stopping') : running ? t('ambience.status.live') : hasDevices ? t('ambience.status.ready') : devicesBusy ? t('ambience.status.devicesBusy') : t('ambience.status.noOutput')
);
const statusTone = $derived(running ? 'ok' : stopping ? 'busy' : '');
const statusTitle = $derived(
    running
        ? t('ambience.status.titleRunning')
        : stopping
            ? t('ambience.status.titleStopping')
            : hasDevices
                ? t('ambience.status.titleReady')
                : devicesBusy
                    ? t('ambience.status.titleDevicesBusy')
                    : t('ambience.status.titleNoOutput')
);

// removing the last audio consumer releases the input; wait for first status load before judging emptiness
$effect(() => {
    if (ambience.ready && !audioLayer && audio.status.running) {
        stopAudio().catch(() => {});
    }
});

function startSession() {
    const ids = startableDevices.map(d => d.id);
    if (!ids.length) {
        ambienceUi.error = t('ambience.error.attachDeviceFirst');
        return;
    }
    act(async () => {
        const res = await start(ids);
        if (res.skipped.length) showToast(t('toasts.ambience.devicesBusy', { count: res.skipped.length }), 'warning', 2600);
    });
}

function stopSession() {
    act(() => stop());
}

function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
}

function startResize(event, target) {
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const startStage = stageWidth;
    const startInspector = inspectorWidth;
    const startRail = railHeight;
    const rowResize = target === 'rail';
    document.body.classList.add('amb-resizing');
    if (rowResize) document.body.classList.add('amb-resizing-row');

    function onMove(e) {
        if (target === 'stage') {
            stageWidth = clamp(startStage + (e.clientX - startX), STAGE_MIN, STAGE_MAX);
        } else if (target === 'inspector') {
            inspectorWidth = clamp(startInspector - (e.clientX - startX), INSPECTOR_MIN, INSPECTOR_MAX);
        } else if (target === 'rail') {
            railHeight = clamp(startRail - (e.clientY - startY), RAIL_MIN, RAIL_MAX);
        }
    }

    function onUp() {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        document.body.classList.remove('amb-resizing');
        document.body.classList.remove('amb-resizing-row');
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
}

function resetResize(target) {
    if (target === 'stage') stageWidth = DEFAULT_STAGE_WIDTH;
    else if (target === 'inspector') inspectorWidth = DEFAULT_INSPECTOR_WIDTH;
    else if (target === 'rail') railHeight = DEFAULT_RAIL_HEIGHT;
}

function resizeWithKeyboard(event, target) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' &&
        event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const step = event.shiftKey ? 32 : 8;

    if (target === 'stage') {
        stageWidth = clamp(stageWidth + (event.key === 'ArrowRight' ? step : -step), STAGE_MIN, STAGE_MAX);
    } else if (target === 'inspector') {
        inspectorWidth = clamp(inspectorWidth + (event.key === 'ArrowLeft' ? step : -step), INSPECTOR_MIN, INSPECTOR_MAX);
    } else if (target === 'rail') {
        railHeight = clamp(railHeight + (event.key === 'ArrowUp' ? step : -step), RAIL_MIN, RAIL_MAX);
    }
}
</script>

<div
    class="amb-shell"
    class:rail-closed={!railOpen}
    style="--stage-width: {stageWidth}px; --inspector-width: {inspectorWidth}px; --rail-height: {railHeight}px;"
>
    <header class="al-header amb-header">
        <div class="al-header-brand">
            <span class="al-logo-text">Amb<span class="al-logo-accent">ience</span></span>
            <span class="al-logo-sub">{t('ambience.header.subtitle')}</span>
        </div>

        <div class="amb-header-right">
            <span class="amb-head-state" title={statusTitle} aria-live="polite">
                <span class="al-status-dot {statusTone}" aria-hidden="true"></span>
                {statusText}
            </span>

            {#if audioLayer}
                <span class="amb-head-divider" aria-hidden="true"></span>
                <span
                    class="amb-head-audio"
                    class:is-live={listening}
                    title={listening
                        ? t('ambience.audio.listeningTo', { device: audio.status.device ?? t('ambience.audio.selectedInput') })
                        : t('ambience.audio.waitingForInput')}
                >
                    <svg class="amb-wave-icon" viewBox="0 0 16 16" aria-hidden="true">
                        <path d="M2 8h1.4l1.2-4 2 8 1.8-6 1.4 2H14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                    {listening ? t('ambience.audio.listeningShort', { device: audio.status.device ?? t('ambience.audio.inputFallback') }) : t('ambience.audio.idle')}
                </span>
            {/if}

            <div class="al-header-actions">
                {#if running || stopping}
                    <button class="al-btn al-btn-danger" onclick={stopSession} disabled={ambienceUi.busy || stopping}>
                        {t('ambience.action.stop')}
                    </button>
                {:else}
                    <button
                        class="al-btn al-btn-primary"
                        onclick={startSession}
                        disabled={ambienceUi.busy || !hasDevices}
                        title={hasDevices
                            ? t('ambience.action.sendSceneTitle')
                            : devicesBusy
                                ? t('ambience.action.allDevicesBusyTitle')
                                : t('ambience.action.attachDeviceFirstTitle')}
                    >{t('ambience.action.startScene')}</button>
                {/if}
            </div>
        </div>
    </header>

    {#if ambienceUi.error || (ambience.settingsRecovered && !recoveredDismissed)}
        <div class="amb-alerts">
            {#if ambienceUi.error}
                <div class="amb-alert is-error" role="alert">
                    <span>{ambienceUi.error}</span>
                    <button class="al-btn al-btn-sm al-btn-ghost" onclick={() => (ambienceUi.error = '')}>{t('ambience.action.dismiss')}</button>
                </div>
            {/if}
            {#if ambience.settingsRecovered && !recoveredDismissed}
                <div class="amb-alert" role="status">
                    <span>{t('ambience.alert.settingsRecovered')}</span>
                    <button class="al-btn al-btn-sm al-btn-ghost" onclick={() => (recoveredDismissed = true)}>{t('ambience.action.dismiss')}</button>
                </div>
            {/if}
        </div>
    {/if}

    <div class="amb-workspace">
        <aside class="amb-col amb-stage-col" aria-label={t('ambience.page.stageOutput')}>
            <AmbienceStage />
        </aside>

        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div
            class="amb-resize amb-resize-col"
            role="separator"
            aria-orientation="vertical"
            aria-label={t('ambience.page.resizeStage')}
            aria-valuemin={STAGE_MIN}
            aria-valuemax={STAGE_MAX}
            aria-valuenow={Math.round(stageWidth)}
            tabindex="0"
            onpointerdown={(e) => startResize(e, 'stage')}
            ondblclick={() => resetResize('stage')}
            onkeydown={(e) => resizeWithKeyboard(e, 'stage')}
        ></div>

        <section class="amb-col amb-scene-col" aria-label={t('ambience.page.sceneEditor')}>
            <LayerStack />
        </section>

        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div
            class="amb-resize amb-resize-col"
            role="separator"
            aria-orientation="vertical"
            aria-label={t('ambience.page.resizeInspector')}
            aria-valuemin={INSPECTOR_MIN}
            aria-valuemax={INSPECTOR_MAX}
            aria-valuenow={Math.round(inspectorWidth)}
            tabindex="0"
            onpointerdown={(e) => startResize(e, 'inspector')}
            ondblclick={() => resetResize('inspector')}
            onkeydown={(e) => resizeWithKeyboard(e, 'inspector')}
        ></div>

        <aside class="amb-col amb-inspector-col" aria-label={t('ambience.page.layerSettings')}>
            {#if selected}
                <LayerInspector layer={selected} />
            {:else}
                <section class="al-pane amb-empty-pane" aria-labelledby="empty-insp-title">
                    <header class="al-pane-head">
                        <h2 id="empty-insp-title" class="al-pane-title">{t('ambience.inspector.title')}</h2>
                        <span class="al-pane-meta">{t('ambience.inspector.noLayerSelected')}</span>
                    </header>
                    <div class="al-pane-body amb-empty">
                        <span class="empty-glyph" aria-hidden="true">
                            <span></span><span></span><span></span>
                        </span>
                        <p>{t('ambience.inspector.selectLayer')}</p>
                        <span>{t('ambience.inspector.addGeneratorHint')}</span>
                    </div>
                </section>
            {/if}
        </aside>
    </div>

    {#if railOpen}
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div
            class="amb-resize amb-resize-row"
            role="separator"
            aria-orientation="horizontal"
            aria-label={t('ambience.page.resizeRail')}
            aria-valuemin={RAIL_MIN}
            aria-valuemax={RAIL_MAX}
            aria-valuenow={Math.round(railHeight)}
            tabindex="0"
            onpointerdown={(e) => startResize(e, 'rail')}
            ondblclick={() => resetResize('rail')}
            onkeydown={(e) => resizeWithKeyboard(e, 'rail')}
        ></div>
    {/if}

    <div class="amb-rail al-pane" class:is-closed={!railOpen} role="region" aria-label={t('ambience.page.musicIntelligence')}>
        <header class="al-pane-head amb-rail-head">
            <div class="amb-rail-id">
                <h2 class="al-pane-title">{t('ambience.page.musicIntelligence')}</h2>
                <span class="al-pane-meta">{t('ambience.page.railMeta')}</span>
            </div>
            <button
                class="al-btn al-btn-sm al-btn-ghost"
                aria-expanded={railOpen}
                onclick={() => (railOpen = !railOpen)}
            >{railOpen ? t('ambience.action.hide') : t('ambience.action.show')}</button>
        </header>
        {#if railOpen}
            <AmbienceInsights {audioLayer} />
        {/if}
    </div>
</div>

<style>
.amb-shell {
    display: flex;
    flex-direction: column;
    height: 100vh;
    overflow: hidden;
    min-width: 0;
    color: var(--color-text);
}

.amb-header {
    position: relative;
    top: auto;
    flex: 0 0 56px;
    min-width: 0;
    padding: 0 var(--space-6);
    gap: var(--space-4);
}
.amb-header-right {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-3);
    min-width: 0;
}
.amb-head-state,
.amb-head-audio {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-size: var(--font-size-xs);
    color: var(--color-text-secondary);
    white-space: nowrap;
}
.amb-head-state { font-weight: var(--font-weight-medium); }
.amb-head-audio { color: var(--color-text-dim); max-width: 260px; overflow: hidden; text-overflow: ellipsis; }
.amb-head-audio.is-live { color: var(--color-text-secondary); }
.amb-head-divider {
    width: 1px;
    height: 14px;
    flex: none;
    background: var(--color-border-bright);
}
.amb-wave-icon { width: 13px; height: 13px; flex: none; color: var(--color-success); }

.amb-alerts {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3) 0;
}
.amb-alert {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-1);
    color: var(--color-text-secondary);
    font-size: var(--font-size-sm);
    line-height: var(--line-height-base);
}
.amb-alert.is-error {
    border-color: var(--color-danger-border);
    background: var(--color-danger-subtle);
    color: var(--color-danger);
}

.amb-workspace {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns:
        var(--stage-width) 10px minmax(0, 1fr) 10px var(--inspector-width);
    padding: var(--space-3) var(--space-3) 0;
}
.amb-col { min-width: 0; min-height: 0; }
.amb-col :global(.al-pane) { height: 100%; }

.amb-resize {
    position: relative;
    z-index: 3;
    padding: 0;
    border: 0;
    background: transparent;
    outline: none;
    touch-action: none;
}
.amb-resize::after {
    content: '';
    position: absolute;
    opacity: 0;
    border-radius: var(--radius-full);
    background: var(--color-accent);
    box-shadow: var(--glow-accent);
    transition: opacity var(--duration-fast) var(--ease-smooth);
}
.amb-resize:hover::after,
.amb-resize:focus-visible::after { opacity: 0.7; }
.amb-resize-col { cursor: col-resize; }
.amb-resize-col::after {
    top: 8%;
    bottom: 8%;
    left: 4px;
    width: 2px;
}
.amb-resize-row {
    flex: none;
    height: 8px;
    margin: 0 var(--space-3);
    cursor: row-resize;
}
.amb-resize-row::after {
    left: 12px;
    right: 12px;
    top: 3px;
    height: 2px;
}
:global(body.amb-resizing) {
    cursor: col-resize;
    user-select: none;
}
:global(body.amb-resizing-row) { cursor: row-resize; }
:global(body.amb-resizing .amb-resize-row) { cursor: row-resize; }

.amb-rail {
    flex: none;
    height: var(--rail-height);
    margin: var(--space-2) var(--space-3) var(--space-3);
    max-height: calc(100vh - 180px);
}
.amb-rail.is-closed { height: 38px; }
.amb-rail-head { min-height: 38px; }
.amb-rail-id { display: flex; align-items: baseline; gap: var(--space-3); min-width: 0; }
.amb-rail-id .al-pane-meta { overflow: hidden; text-overflow: ellipsis; }

.amb-empty-pane :global(.al-pane-body) {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    text-align: center;
    color: var(--color-text-secondary);
    padding: var(--space-6);
}
.amb-empty p { font-size: var(--font-size-md); }
.amb-empty > span:last-child { font-size: var(--font-size-xs); color: var(--color-text-dim); }
.empty-glyph { display: flex; align-items: flex-end; gap: 3px; height: 24px; }
.empty-glyph span {
    width: 4px;
    border-radius: var(--radius-full);
    background: var(--color-border-bright);
}
.empty-glyph span:nth-child(1) { height: 10px; }
.empty-glyph span:nth-child(2) { height: 22px; }
.empty-glyph span:nth-child(3) { height: 15px; }

:global(.amb-shell *:focus-visible) {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
}


@media (max-width: 1100px) {
    .amb-shell { height: auto; min-height: 100%; overflow: visible; }
    .amb-header {
        position: sticky;
        top: 0;
        flex-basis: auto;
        min-height: 56px;
        padding-block: var(--space-2);
        z-index: 4;
    }
    .amb-workspace {
        display: flex;
        flex-direction: column;
        flex: none;
        gap: var(--space-3);
        padding: var(--space-3);
    }
    .amb-resize { display: none; }
    .amb-col :global(.al-pane) { height: auto; }
    
    .amb-col :global(.al-pane-body),
    .amb-rail :global(.al-pane-body) {
        flex: none;
        overflow: visible;
    }
    .amb-rail { height: auto; margin: 0 var(--space-3) var(--space-3); max-height: none; }
    .amb-rail.is-closed { height: auto; }
}

@media (max-width: 900px) {
    .amb-header { padding-inline: var(--space-3); }
    .amb-head-audio { display: none; }
    .amb-head-divider { display: none; }
    .amb-rail-id .al-pane-meta { display: none; }
}

@media (max-width: 620px) {
    .amb-header .al-logo-sub { display: none; }
    .amb-head-state { display: none; }
    .amb-workspace { padding-inline: var(--space-2); gap: var(--space-2); }
    .amb-rail { margin-inline: var(--space-2); }
}
</style>
