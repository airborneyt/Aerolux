<!-- src/components/settings/AiSettingsSection.svelte -->
<!-- The provider is global: it applies to both Velocity Airbot and Kinetic Airbot (spec §19). -->
<script>
import { onMount } from 'svelte';
import { invoke } from '@tauri-apps/api/core';
import { settingsStore } from '../../lib/aerolux/store.js';
import { showToast } from '../../lib/aerolux/toast.js';
import {
    loadAiSettings, saveAiSettings, applyProviderChange, validateExternal, createAiProvider,
    LOCAL_SAMPLING_DEFAULTS, LOCAL_SAMPLING_RANGES,
} from '../../lib/aerolux/airbot/aiProvider.js';
import AirbotServerControls from '../airbot/AirbotServerControls.svelte';
import { createExternalTransport } from '../../lib/aerolux/airbot/externalTransport.js';
import { externalWarning } from '../../lib/aerolux/airbot/airbotViewModel.js';
import { resetAirbotModel } from '../../stores/airbot.svelte.js';
import { refreshAiRuntime } from '../../stores/aiRuntime.svelte.js';

const PROVIDERS = [
    { id: 'local',    label: 'Local'    },
    { id: 'external', label: 'External' },
];

// The two sampling controls most users will ever touch stay visible.
// The rest sit behind a disclosure so the common path isn't a wall of sliders.
const SAMPLING_FIELDS = [
    { key: 'temperature', label: 'Temperature', step: 0.05, primary: true,  hint: 'Higher is more varied. 0 is near-deterministic.' },
    { key: 'top_p', label: 'Top P', step: 0.01, primary: true, hint: 'Keep the smallest set of tokens whose probabilities add up to this.' },
    { key: 'top_k', label: 'Top K', step: 1, hint: 'Keep only the K most likely tokens. 0 turns this off.' },
    { key: 'min_p', label: 'Min P', step: 0.01, hint: 'Drop tokens below this fraction of the most likely token.' },
    { key: 'repeat_penalty', label: 'Repeat penalty', step: 0.01, hint: 'Above 1 discourages repeating recent text.' },
    { key: 'presence_penalty', label: 'Presence penalty', step: 0.05, hint: 'Above 0 encourages new topics.' },
    { key: 'frequency_penalty', label: 'Frequency penalty', step: 0.05, hint: 'Above 0 discourages repeating the same tokens.' },
];
const primaryFields = SAMPLING_FIELDS.filter(f => f.primary);
const advancedFields = SAMPLING_FIELDS.filter(f => !f.primary);

let ai = $state(null);
let warning = $state('');
let switching = $state(false);
let testing = $state(false);
let result = $state('');
let showKey = $state(false);

onMount(async () => {
    ai = await loadAiSettings(settingsStore);
});

// sampling ––––––––––––––––––––––––––––––––––––––––––––––––––––––––––

async function saveSampling() {
    ai = await saveAiSettings(settingsStore, ai);
    await resetAirbotModel();
}

// Clamp a sampling value to its allowed range before saving. The number input
// and the slider are bound to the same value, so both reflect the clamped result.
async function commitSampling(key) {
    const [min, max] = LOCAL_SAMPLING_RANGES[key];
    const raw = Number(ai.local.sampling[key]);
    const safe = Number.isFinite(raw) ? raw : LOCAL_SAMPLING_DEFAULTS[key];
    ai.local.sampling[key] = Math.min(max, Math.max(min, safe));
    await saveSampling();
}

async function resetSampling() {
    ai.local.sampling = { ...LOCAL_SAMPLING_DEFAULTS };
    await saveSampling();
}

// providers ––––––––––––––––––––––––––––––––––––––––––––––––––––––––

async function setProvider(provider) {
    if (switching || provider === ai.provider) return;
    switching = true;
    try {
        const change = applyProviderChange(ai, provider);
        ai = await saveAiSettings(settingsStore, change.settings);
        if (change.warn) warning = externalWarning();
        result = '';
        await resetAirbotModel();
        await refreshAiRuntime();
    } catch (e) {
        showToast('Could not switch provider', 'error');
    } finally {
        switching = false;
    }
}

async function saveExternal() {
    ai = await saveAiSettings(settingsStore, ai);
    await resetAirbotModel();
    await refreshAiRuntime();
}

async function testConnection() {
    result = '';
    const check = validateExternal(ai.external);
    if (!check.ok) { result = check.errors.join(' '); return; }
    testing = true;
    try {
        const provider = createAiProvider(ai, { transport: createExternalTransport(invoke) });
        const r = await provider.probe();
        result = !r.reachable
            ? 'Could not reach the endpoint.'
            : r.toolCalling
                ? `Reachable. Tool calling: ${r.toolMode === 'native' ? 'native' : 'prompt fallback'}.`
                : 'Reachable, but tool calling was not detected. Airbot cannot run on this model.';
    } catch {
        result = 'The connection test failed.';
        showToast('Connection test failed', 'error');
    } finally {
        testing = false;
    }
}

// Arrow-key navigation for the provider radio group (roving tabindex).
function radioNav(e, values, current, pick) {
    const forward = e.key === 'ArrowRight' || e.key === 'ArrowDown';
    const backward = e.key === 'ArrowLeft' || e.key === 'ArrowUp';
    if (!forward && !backward) return;
    e.preventDefault();
    const i = values.indexOf(current);
    const next = (i + (forward ? 1 : -1) + values.length) % values.length;
    pick(values[next]);
    e.currentTarget.querySelectorAll('[role="radio"]')[next]?.focus();
}
</script>

{#snippet samplingRow(f)}
    {@const [min, max] = LOCAL_SAMPLING_RANGES[f.key]}
    <div class="al-setting-row">
        <div>
            <div class="al-setting-label" id="samp-{f.key}-label">{f.label}</div>
            <div class="al-setting-desc" id="samp-{f.key}-desc">{f.hint}</div>
        </div>
        <div class="al-setting-control">
            <input
                type="range" min={min} max={max} step={f.step}
                aria-labelledby="samp-{f.key}-label"
                aria-describedby="samp-{f.key}-desc"
                bind:value={ai.local.sampling[f.key]}
                onchange={() => commitSampling(f.key)}
            />
            <input
                class="al-num-input" type="number" min={min} max={max} step={f.step}
                aria-labelledby="samp-{f.key}-label"
                bind:value={ai.local.sampling[f.key]}
                onchange={() => commitSampling(f.key)}
            />
        </div>
    </div>
{/snippet}

{#if ai}
<div class="al-settings-group" aria-busy={switching}>
    <div class="al-settings-group-title">AI Model</div>
    <div class="al-card">
        <div class="al-setting-row">
            <div>
                <div class="al-setting-label" id="ai-provider-label">Provider</div>
                <div class="al-setting-desc" id="ai-provider-desc">Applies to Velocity and Kinetic Airbot.</div>
            </div>
            <div class="al-setting-control" role="radiogroup" tabindex="-1"
                aria-labelledby="ai-provider-label" aria-describedby="ai-provider-desc"
                onkeydown={e => radioNav(e, PROVIDERS.map(p => p.id), ai.provider, setProvider)}>
                {#each PROVIDERS as p}
                    <button
                        class="al-btn al-btn-sm {ai.provider === p.id ? 'al-btn-blue' : ''}"
                        role="radio"
                        aria-checked={ai.provider === p.id}
                        tabindex={ai.provider === p.id ? 0 : -1}
                        disabled={switching}
                        onclick={() => setProvider(p.id)}
                    >{p.label}</button>
                {/each}
            </div>
        </div>

        {#if warning}
            <div class="al-warning" role="status">
                <span>{warning}</span>
                <button class="al-btn al-btn-sm al-btn-ghost" aria-label="Dismiss warning"
                    onclick={() => (warning = '')}>Dismiss</button>
            </div>
        {/if}

        {#if ai.provider === 'local'}
            <div class="al-setting-row">
                <div class="al-setting-desc">The model runs on this machine. Hardware checks apply.</div>
            </div>
            <AirbotServerControls />

            <div class="al-settings-subgroup-title">Generation parameters</div>
            {#each primaryFields as f}
                {@render samplingRow(f)}
            {/each}

            <details class="ai-advanced">
                <summary class="ai-advanced-summary">
                    <span class="ai-advanced-chevron" aria-hidden="true">▸</span>
                    Advanced sampling
                </summary>
                {#each advancedFields as f}
                    {@render samplingRow(f)}
                {/each}
            </details>

            <div class="al-setting-row">
                <div class="al-setting-desc">Changes apply to the next message.</div>
                <button class="al-btn al-btn-sm" onclick={resetSampling}>Reset to defaults</button>
            </div>
        {:else}
            <div class="al-setting-row">
                <div>
                    <div class="al-setting-label" id="ext-url-label">Base URL</div>
                    <div class="al-setting-desc" id="ext-url-desc">An OpenAI-compatible server, for example https://host or http://host:port.</div>
                </div>
                <input class="al-input al-input--w-lg" type="url" inputmode="url"
                    aria-labelledby="ext-url-label" aria-describedby="ext-url-desc"
                    autocomplete="off" spellcheck="false" autocapitalize="off"
                    bind:value={ai.external.baseUrl} onchange={saveExternal} />
            </div>
            <div class="al-setting-row">
                <div>
                    <div class="al-setting-label" id="ext-model-label">Model</div>
                    <div class="al-setting-desc" id="ext-model-desc">The model name the server expects.</div>
                </div>
                <input class="al-input al-input--w-md" type="text"
                    aria-labelledby="ext-model-label" aria-describedby="ext-model-desc"
                    autocomplete="off" spellcheck="false" autocapitalize="off"
                    bind:value={ai.external.model} onchange={saveExternal} />
            </div>
            <div class="al-setting-row">
                <div>
                    <div class="al-setting-label" id="ext-key-label">API key</div>
                    <div class="al-setting-desc" id="ext-key-desc">Optional. Kept in the app's settings and never shown in logs or prompts.</div>
                </div>
                <div class="al-setting-control">
                    <input class="al-input al-input--w-md"
                        type={showKey ? 'text' : 'password'}
                        aria-labelledby="ext-key-label" aria-describedby="ext-key-desc"
                        autocomplete="off" spellcheck="false" autocapitalize="off"
                        bind:value={ai.external.apiKey} onchange={saveExternal} />
                    <button class="al-btn al-btn-sm" aria-pressed={showKey}
                        aria-label={showKey ? 'Hide API key' : 'Show API key'}
                        onclick={() => (showKey = !showKey)}>{showKey ? 'Hide' : 'Show'}</button>
                </div>
            </div>
            <div class="al-setting-row">
                <div>
                    <div class="al-setting-label" id="ext-test-label">Connection</div>
                    <!-- always rendered so screen readers announce the result when it arrives -->
                    <div class="al-setting-desc" role="status" aria-live="polite">{result}</div>
                </div>
                <button class="al-btn al-btn-sm al-btn-blue" onclick={testConnection}
                    disabled={testing} aria-busy={testing}
                    aria-labelledby="ext-test-label">
                    {testing ? 'Testing…' : 'Test connection'}
                </button>
            </div>
        {/if}
    </div>
</div>
{/if}

<style>
.ai-advanced {
    border-top: 1px solid var(--color-border);
}
.ai-advanced-summary {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-3) 0;
    cursor: pointer;
    list-style: none;
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-medium);
    color: var(--color-text-secondary);
    border-radius: var(--radius-xs);
}
.ai-advanced-summary::-webkit-details-marker { display: none; }
.ai-advanced-summary:hover { color: var(--color-text); }
.ai-advanced-summary:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
}
.ai-advanced-chevron {
    display: inline-block;
    width: 10px;
    transition: transform var(--duration-fast) var(--ease-smooth);
}
.ai-advanced[open] .ai-advanced-chevron { transform: rotate(90deg); }
</style>