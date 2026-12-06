<!-- src/components/airbot/AirbotServerControls.svelte -->
<script>
import { onMount } from 'svelte';
import { llamaServer } from '../../stores/llama-server.svelte.js';
import { aiRuntime } from '../../stores/airbot/aiRuntime.svelte.js';
import {
    airbotServer, initAirbotServer, refreshAirbotInstall, setupAirbotModel,
    startAirbotServer, stopAirbotServer, deleteAirbotModel,
} from '../../stores/airbot/airbotServer.svelte.js';

let { compact = false } = $props();

onMount(() => {
    initAirbotServer();
    refreshAirbotInstall();
});

const busy = $derived(!!airbotServer.step);
const running = $derived(llamaServer.status === 'ready' || llamaServer.status === 'starting');
const percent = $derived(airbotServer.step === 'engine' ? airbotServer.progress.binary : airbotServer.progress.model);

const label = $derived(
    airbotServer.step === 'engine' ? `Downloading engine ${percent}%` :
    airbotServer.step === 'model' ? `Downloading model ${percent}%` :
    llamaServer.status === 'ready' ? 'Running' :
    llamaServer.status === 'starting' ? 'Starting…' :
    llamaServer.status === 'failed' ? 'Failed to start' :
    airbotServer.installed ? 'Installed, not running' : 'Not set up'
);

const tone = $derived(
    busy || llamaServer.status === 'starting' ? 'busy' :
    llamaServer.status === 'ready' ? 'ok' :
    llamaServer.status === 'failed' ? 'error' : ''
);

function onDelete() {
    if (!window.confirm('Are you sure you want to delete the Airbot model files? You will need to download them again.')) return;
    deleteAirbotModel();
}
</script>

{#if aiRuntime.provider === 'local'}
<div class="asc" class:compact aria-label="Local Airbot model">
    <span class="asc-status"><span class="al-status-dot {tone}"></span>{label}</span>
    <div class="asc-actions">
        {#if !airbotServer.installed}
            <button class="al-btn al-btn-sm al-btn-blue" onclick={setupAirbotModel} disabled={busy}>Set up model</button>
        {:else if running}
            <button class="al-btn al-btn-sm al-btn-danger" onclick={stopAirbotServer}>Stop</button>
        {:else}
            <button class="al-btn al-btn-sm al-btn-green" onclick={startAirbotServer} disabled={busy}>Start</button>
        {/if}
        {#if airbotServer.installed && !busy}
            <button class="al-btn al-btn-sm al-btn-ghost" onclick={onDelete}>Delete model</button>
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
.asc-actions { display: flex; gap: 4px; flex-wrap: wrap; margin-left: auto; }
</style>
