<!-- src/components/ambience/AmbienceStage.svelte -->
<script>
import { onMount } from 'svelte';
import VirtualLP from '../shared/VirtualLP.svelte';
import AudioInputPanel from './AudioInputPanel.svelte';
import GenerativePanel from './GenerativePanel.svelte';
import StageArrangement from './StageArrangement.svelte';
import {
    ambience, ambiencePreview, ambienceUi, act, listOutputs, attachDevice, detachDevice,
    handoverDevice, setSpatialEnabled,
    generative, setGenerativeEnabled, refreshGenerative,
} from '../../stores/ambience.svelte.js';
import { audio } from '../../stores/audio.svelte.js';
import { t } from '../../stores/locale.svelte.js';

let ports = $state([]);
let portChoice = $state('');
let previewWidth = $state(320);
const previewSize = $derived(
    Math.round(Math.max(200, Math.min(380, previewWidth - 48)) / 4) * 4
);

const attachedIds = $derived(new Set(ambience.devices.map(d => d.id)));
const availablePorts = $derived(ports.filter(p => !attachedIds.has(p)));
const selectedPort = $derived(availablePorts.includes(portChoice) ? portChoice : (availablePorts[0] ?? ''));
const liveCount = $derived(ambience.leases.length);
const hasAudioLayer = $derived(
    ambience.layers.some(l => ambience.modes.find(m => m.id === l.mode)?.kind === 'audio')
);
const liveText = $derived(
    liveCount
        ? t('ambience.stage.sendingTo', { count: liveCount })
        : ambience.state === 'running'
            ? t('ambience.stage.running')
            : t('ambience.stage.idleNotSending')
);

onMount(async () => {
    await refreshPorts();
    try { await refreshGenerative(); } catch (e) { console.warn('Generative status unavailable:', e); }
});

async function refreshPorts() {
    try {
        ports = await listOutputs();
    } catch (e) {
        ambienceUi.error = String(e);
    }
}

function attach() {
    if (!selectedPort) return;
    act(() => attachDevice(selectedPort), t('toasts.ambience.deviceAttached')).then(refreshPorts);
}

/** hands a device over from another runtime */
function takeOver(device) {
    const owner = ambience.devices.find(d => d.id === device)?.owner ?? t('ambience.stage.anotherRuntime');
    if (!window.confirm(t('ambience.stage.takeOverConfirm', { device, owner }))) return;
    act(() => handoverDevice(device), t('toasts.ambience.deviceTakenOver'));
}

const HEALTH_KEYS = { ok: 'ambience.health.connected', failing: 'ambience.health.writeFailing', stalled: 'ambience.health.notResponding', idle: 'ambience.health.idle' };
function healthText(health) {
    const key = HEALTH_KEYS[health];
    return key ? t(key) : health;
}

function healthTone(health) {
    return health === 'ok' ? 'ok' : health === 'failing' || health === 'stalled' ? 'error' : '';
}
</script>

<section class="stage al-pane" aria-labelledby="stage-title">
    <header class="al-pane-head">
        <h2 id="stage-title" class="al-pane-title">{t('ambience.stage.title')}</h2>
        <span class="al-pane-meta stage-meta">
            <span class="dot {liveCount ? 'ok' : ''}" aria-hidden="true"></span>
            {liveText}
        </span>
    </header>

    <div class="al-pane-body stage-body" bind:clientWidth={previewWidth}>
        <div class="preview" role="img" aria-label={liveCount
            ? t('ambience.stage.liveOutputLabel')
            : t('ambience.stage.notRunningLabel')}
            title={liveCount
                ? t('ambience.stage.liveOutputTitle')
                : t('ambience.stage.notRunningTitle')}>
            <VirtualLP sysexColors={ambiencePreview.pads} size={previewSize} interactive={false} progmenu={false} />
        </div>

        <div class="mode-toggle" role="group" aria-label={t('ambience.stage.visualMode')}>
            <button
                class="mode-btn {!generative.enabled ? 'active' : ''}"
                aria-pressed={!generative.enabled}
                disabled={ambienceUi.busy}
                onclick={() => act(() => setGenerativeEnabled(false))}
            >{t('ambience.stage.effectLibrary')}</button>
            <button
                class="mode-btn {generative.enabled ? 'active' : ''}"
                aria-pressed={generative.enabled}
                disabled={ambienceUi.busy}
                onclick={() => act(() => setGenerativeEnabled(true))}
            >{t('ambience.stage.generative')}</button>
        </div>

        {#if hasAudioLayer}
            <section class="module" aria-labelledby="listening-title">
                <header class="module-head">
                    <h3 id="listening-title" class="module-title">{t('ambience.stage.listening')}</h3>
                    <span class="module-note">
                        <span class="dot {audio.status.running ? 'ok' : ''}" aria-hidden="true"></span>
                        {audio.status.running ? t('ambience.stage.sharedInputLive') : t('ambience.stage.sharedAudioInput')}
                    </span>
                </header>
                <AudioInputPanel />
            </section>
        {/if}

        {#if generative.enabled}
            <section class="module" aria-labelledby="generative-title">
                <header class="module-head">
                    <h3 id="generative-title" class="module-title">{t('ambience.stage.generativeVisuals')}</h3>
                    <span class="module-note">{t('ambience.stage.constrainedGrammar')}</span>
                </header>
                <GenerativePanel />
            </section>
        {/if}

        <section class="module" aria-labelledby="devices-title">
            <header class="module-head">
                <h3 id="devices-title" class="module-title">{t('ambience.stage.outputDevices')}</h3>
                <div class="module-tools">
                    <span class="module-note">{t('ambience.stage.attachedCount', { count: ambience.devices.length })}</span>
                    <button class="al-btn al-btn-sm al-btn-ghost" onclick={refreshPorts} disabled={ambienceUi.busy}>{t('ambience.action.refresh')}</button>
                </div>
            </header>

            <div class="attach">
                <label class="sr-only" for="port-choice">{t('ambience.stage.outputPort')}</label>
                <select id="port-choice" class="al-select" value={selectedPort} onchange={e => (portChoice = e.currentTarget.value)} disabled={!availablePorts.length}>
                    {#each availablePorts as port}<option value={port}>{port}</option>{/each}
                    {#if !availablePorts.length}<option value="">{t('ambience.stage.noFreeOutputs')}</option>{/if}
                </select>
                <button class="al-btn al-btn-blue" onclick={attach} disabled={!selectedPort || ambienceUi.busy}>{t('ambience.stage.attach')}</button>
            </div>

            <div class="spatial-row">
                <button
                    class="al-btn al-btn-sm {ambience.spatial.enabled ? '' : 'al-btn-ghost'}"
                    aria-pressed={ambience.spatial.enabled}
                    disabled={ambienceUi.busy}
                    onclick={() => act(() => setSpatialEnabled(!ambience.spatial.enabled))}
                >{ambience.spatial.enabled ? t('ambience.stage.spatialOn') : t('ambience.stage.spatialOff')}</button>
                <span class="spatial-note">
                    {#if ambience.spatial.enabled && ambience.leases.length > 1}
                        {t('ambience.stage.spatialAcross', { width: ambience.spatial.canvas_width, height: ambience.spatial.canvas_height, count: ambience.leases.length })}
                    {:else}
                        {t('ambience.stage.oneFrameMirrored')}
                    {/if}
                </span>
            </div>

            {#if ambience.devices.length}
                <ul class="devices" aria-label={t('ambience.stage.attachedDevices')}>
                    {#each ambience.devices as d (d.id)}
                        <li class="device">
                            <span class="dot {healthTone(d.health)}" aria-hidden="true"></span>
                            <span class="device-main">
                                <span class="device-name">{d.id}</span>
                                <span class="device-meta">{t('ambience.stage.deviceMeta', { health: healthText(d.health), owner: d.owner ? (d.owner === 'ambience' ? t('ambience.stage.inUseHere') : t('ambience.stage.inUseBy', { owner: d.owner })) : t('ambience.stage.free') })}</span>
                            </span>
                            {#if d.owner && d.owner !== 'ambience'}
                                <button
                                    class="al-btn al-btn-sm al-btn-ghost"
                                    aria-label={t('ambience.stage.takeOverLabel', { device: d.id, owner: d.owner })}
                                    title={t('ambience.stage.takeOverTitle', { owner: d.owner })}
                                    disabled={ambienceUi.busy}
                                    onclick={() => takeOver(d.id)}
                                >{t('ambience.stage.takeOver')}</button>
                            {/if}
                            <button
                                class="al-icon-btn"
                                aria-label={t('ambience.stage.detachLabel', { device: d.id })}
                                title={t('ambience.stage.detach')}
                                disabled={ambienceUi.busy}
                                onclick={() => act(() => detachDevice(d.id), t('toasts.ambience.deviceRemoved'))}
                            >×</button>
                        </li>
                    {/each}
                </ul>
            {:else}
                <p class="empty">{t('ambience.stage.emptyDevices')}</p>
            {/if}
        </section>

        <StageArrangement {ports} />
    </div>
</section>

<style>
.stage { min-height: 0; }
.stage-body {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding: var(--space-4);
}

.stage-meta { display: inline-flex; align-items: center; gap: var(--space-2); }

.preview {
    display: flex;
    justify-content: center;
    padding: var(--space-4) var(--space-2);
}

.mode-toggle {
    display: flex;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-full);
    background: var(--color-surface-0);
}
.mode-btn {
    flex: 1;
    height: 26px;
    border: 0;
    border-radius: var(--radius-full);
    background: transparent;
    color: var(--color-text-secondary);
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-semibold);
    cursor: pointer;
}
.mode-btn.active {
    background: var(--color-accent-subtle);
    color: var(--color-accent-text);
    box-shadow: inset 0 0 0 1px var(--color-accent-border);
}
.mode-btn:disabled { opacity: 0.5; cursor: default; }
.mode-btn:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }

.module {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding-top: var(--space-4);
    border-top: 1px solid var(--color-border);
}
.module-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); min-height: 24px; }
.module-title { margin: 0; font-size: var(--font-size-sm); font-weight: var(--font-weight-semibold); }
.module-note {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--font-size-2xs);
    color: var(--color-text-dim);
    white-space: nowrap;
}
.module-tools { display: flex; align-items: center; gap: var(--space-2); }
.module-tools .al-btn { height: 24px; }

.attach { display: flex; gap: var(--space-2); }
.attach .al-select { flex: 1; min-width: 0; height: 30px; font-size: var(--font-size-xs); border-radius: var(--radius-sm); }
.attach .al-btn { height: 30px; font-size: var(--font-size-xs); }
.spatial-row { display: flex; align-items: center; gap: var(--space-2); }
.spatial-note { font-size: var(--font-size-2xs); color: var(--color-text-secondary); line-height: 1.4; }

.devices { list-style: none; display: flex; flex-direction: column; gap: var(--space-2); }
.device {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-0);
}
.device-main { display: flex; flex-direction: column; min-width: 0; }
.device-name { font-size: var(--font-size-sm); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.device-meta { font-size: var(--font-size-xs); color: var(--color-text-secondary); }

.dot { width: 7px; height: 7px; border-radius: var(--radius-full); background: var(--color-text-dim); flex: none; }
.dot.ok { background: var(--color-success); box-shadow: var(--glow-success); }
.dot.error { background: var(--color-danger); box-shadow: var(--glow-danger); }

.empty { font-size: var(--font-size-xs); color: var(--color-text-secondary); line-height: var(--line-height-loose); }

.sr-only {
    position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
    overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}
.al-btn:focus-visible, .al-icon-btn:focus-visible, .al-select:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
}
.al-btn-ghost { color: var(--color-text-secondary); }
</style>
