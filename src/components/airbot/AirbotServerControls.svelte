<!-- src/components/airbot/AirbotServerControls.svelte -->
<!-- Set up, start, stop and delete the local Airbot server and model. Shown only for the local provider. -->
<script>
import { onMount } from 'svelte';
import { llamaServer } from '../../stores/llama-server.svelte.js';
import { aiRuntime } from '../../stores/aiRuntime.svelte.js';
import {
    airbotServer, initAirbotServer, refreshAirbotInstall, setupAirbotModel,
    startAirbotServer, stopAirbotServer, deleteAirbotModel,
} from '../../stores/airbotServer.svelte.js';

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
    if (!window.confirm('Delete the Airbot model files? You will need to download them again.')) return;
    deleteAirbotModel();
}
</script>

{#if aiRuntime.provider === 'local'}
<div class="asc" class:compact>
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
.asc { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; padding: 8px 0; }
.asc.compact { padding: 4px 0; }
.asc-status { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--color-text-secondary); }
.asc-actions { display: flex; gap: 6px; flex-wrap: wrap; }
</style>