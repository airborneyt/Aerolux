<script>
import { onMount } from 'svelte';
import { llamaServer } from '../../stores/llama-server.svelte.js';
import { aiRuntime } from '../../stores/airbot/aiRuntime.svelte.js';
import { refreshAirbotRuntime } from '../../stores/airbot/airbot.svelte.js';
import {
    airbotServer, initAirbotServer, refreshAirbotInstall, setupAirbotModel,
    startAirbotServer, stopAirbotServer, deleteAirbotModel,
} from '../../stores/airbot/airbotServer.svelte.js';
import { t } from '../../stores/locale.svelte.js';

let { compact = false } = $props();

onMount(() => {
    initAirbotServer();
    refreshAirbotInstall();
});

const external = $derived(aiRuntime.provider === 'external');
const busy = $derived(!!airbotServer.step);
const running = $derived(llamaServer.status === 'ready' || llamaServer.status === 'starting');
const percent = $derived(airbotServer.step === 'engine' ? airbotServer.progress.binary : airbotServer.progress.model);

const localConnecting = $derived(llamaServer.status === 'ready' && aiRuntime.connecting);
const label = $derived(
    airbotServer.step === 'engine' ? t('airbot.server.downloadingEngine', { percent }) :
    airbotServer.step === 'model' ? t('airbot.server.downloadingModel', { percent }) :
    llamaServer.status === 'ready'
        ? (aiRuntime.modelError ? t('airbot.gen.statusFailed') : aiRuntime.connecting ? t('airbot.server.starting') : t('airbot.server.running')) :
    llamaServer.status === 'starting' ? t('airbot.server.starting') :
    llamaServer.status === 'failed' ? t('airbot.server.failedToStart') :
    airbotServer.installed ? t('airbot.server.installedNotRunning') : t('airbot.server.notSetUp')
);

const tone = $derived(
    busy || localConnecting || llamaServer.status === 'starting' ? 'busy' :
    llamaServer.status === 'ready' && !aiRuntime.modelError ? 'ok' :
    llamaServer.status === 'failed' || (llamaServer.status === 'ready' && aiRuntime.modelError) ? 'error' : ''
);

const externalBusy = $derived(aiRuntime.probing || aiRuntime.connecting);
const externalLabel = $derived(
    externalBusy ? t('airbot.gen.checkingEndpoint') :
    aiRuntime.modelReady && aiRuntime.reachable ? t('airbot.gen.externalModel', { model: aiRuntime.external.model || t('airbot.gen.progressModel') }) :
    aiRuntime.error || t('airbot.gen.endpointNotReachable')
);
const externalTone = $derived(
    externalBusy ? 'busy' :
    aiRuntime.modelReady && aiRuntime.reachable ? 'ok' : 'error'
);

async function recheckExternal() {
    try { await refreshAirbotRuntime({ recheck: true, quiet: false }); }
    catch {}
}

function onDelete() {
    if (!window.confirm(t('airbot.server.deleteConfirm'))) return;
    deleteAirbotModel();
}
</script>

{#if external}
<div class="asc" class:compact aria-label={t('settings.airbot.providerExternal')} title={externalLabel}>
    <span class="asc-status"><span class="al-status-dot {externalTone}"></span><span class="asc-label">{externalLabel}</span></span>
    <div class="asc-actions">
        <button class="al-btn al-btn-sm" onclick={recheckExternal} disabled={externalBusy}>
            {externalBusy ? t('airbot.gen.checking') : t('airbot.gen.checkConnection')}
        </button>
    </div>
</div>
{:else}
<div class="asc" class:compact aria-label={t('airbot.server.localModelAria')} title={llamaServer.status === 'ready' && aiRuntime.modelError ? aiRuntime.modelError : undefined}>
    <span class="asc-status"><span class="al-status-dot {tone}"></span><span class="asc-label">{label}</span></span>
    <div class="asc-actions">
        {#if !airbotServer.installed}
            <button class="al-btn al-btn-sm al-btn-blue" onclick={setupAirbotModel} disabled={busy}>{t('airbot.server.setUpModel')}</button>
        {:else if running}
            <button class="al-btn al-btn-sm al-btn-danger" onclick={stopAirbotServer}>{t('airbot.stop')}</button>
        {:else}
            <button class="al-btn al-btn-sm al-btn-green" onclick={startAirbotServer} disabled={busy}>{t('airbot.start')}</button>
        {/if}
        {#if airbotServer.installed && !busy}
            <button class="al-btn al-btn-sm al-btn-ghost" onclick={onDelete}>{t('airbot.server.deleteModel')}</button>
        {/if}
    </div>
</div>
{/if}

<style>
.asc {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
    flex-wrap: wrap;
    padding: 5px 8px 5px 10px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-0);
}
.asc.compact { padding: 4px 6px 4px 9px; }
.asc-status {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    font-size: 11px;
    color: var(--color-text-secondary);
}
.asc-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.asc-actions { display: flex; gap: 4px; flex-wrap: wrap; margin-left: auto; }
</style>
