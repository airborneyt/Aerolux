<script>
import { onMount } from 'svelte';
import { invoke } from '@tauri-apps/api/core';
import { settingsStore } from '../../lib/aerolux/store.js';
import { showToast } from '../../lib/aerolux/toast.js';
import {
    loadAiSettings, saveAiSettings, applyProviderChange, validateExternal, createAiProvider, legacyApiKeyFrom,
    LOCAL_SAMPLING_DEFAULTS, LOCAL_SAMPLING_RANGES,
} from '../../lib/aerolux/airbot/aiProvider.js';
import AirbotServerControls from '../airbot/AirbotServerControls.svelte';
import { createExternalTransport } from '../../lib/aerolux/airbot/externalTransport.js';
import { t } from '../../stores/locale.svelte.js';
import { resetAirbotModel } from '../../stores/airbot/airbot.svelte.js';
import { refreshAiRuntime } from '../../stores/airbot/aiRuntime.svelte.js';

const PROVIDERS = [
    { id: 'local',    labelKey: 'settings.airbot.providerLocal'    },
    { id: 'external', labelKey: 'settings.airbot.providerExternal' },
];

const SAMPLING_FIELDS = [
    { key: 'temperature', labelKey: 'settings.airbot.samplingTemperature', step: 0.05, primary: true,  hintKey: 'settings.airbot.samplingTemperatureHint' },
    { key: 'top_p', labelKey: 'settings.airbot.samplingTopP', step: 0.01, primary: true, hintKey: 'settings.airbot.samplingTopPHint' },
    { key: 'top_k', labelKey: 'settings.airbot.samplingTopK', step: 1, hintKey: 'settings.airbot.samplingTopKHint' },
    { key: 'min_p', labelKey: 'settings.airbot.samplingMinP', step: 0.01, hintKey: 'settings.airbot.samplingMinPHint' },
    { key: 'repeat_penalty', labelKey: 'settings.airbot.samplingRepeatPenalty', step: 0.01, hintKey: 'settings.airbot.samplingRepeatPenaltyHint' },
    { key: 'presence_penalty', labelKey: 'settings.airbot.samplingPresencePenalty', step: 0.05, hintKey: 'settings.airbot.samplingPresencePenaltyHint' },
    { key: 'frequency_penalty', labelKey: 'settings.airbot.samplingFrequencyPenalty', step: 0.05, hintKey: 'settings.airbot.samplingFrequencyPenaltyHint' },
];
const EXTERNAL_ERROR_KEYS = {
    'Base URL must start with http:// or https://.': 'settings.airbot.baseUrlInvalid',
    'Model name is required.': 'settings.airbot.modelRequired',
};
const primaryFields = SAMPLING_FIELDS.filter(f => f.primary);
const advancedFields = SAMPLING_FIELDS.filter(f => !f.primary);

let ai = $state(null);
let warning = $state('');
let switching = $state(false);
let testing = $state(false);
let result = $state('');
let showKey = $state(false);
// The API key is never part of persisted settings: it lives in the OS
// keychain (Rust commands). This field only holds a not-yet-committed
// key; `hasApiKey` reflects keychain status without exposing the key.
let apiKeyInput = $state('');
let hasApiKey = $state(false);

onMount(async () => {
    ai = await loadAiSettings(settingsStore);
    try {
        // One-time migration: older builds stored a typed key in settings.
        const legacy = legacyApiKeyFrom(await settingsStore.get('ai'));
        if (legacy) {
            await invoke('set_airbot_api_key', { key: legacy });
            hasApiKey = true;
            ai = await saveAiSettings(settingsStore, ai); // re-save strips the key
        } else {
            hasApiKey = await invoke('airbot_api_key_status');
        }
    } catch { /* keychain unavailable (e.g. browser dev): treat as no key */ }
});

async function commitApiKey() {
    const key = apiKeyInput.trim();
    try {
        if (key) {
            await invoke('set_airbot_api_key', { key });
            hasApiKey = true;
        } else if (hasApiKey) {
            await invoke('delete_airbot_api_key');
            hasApiKey = false;
        }
        apiKeyInput = '';
        await refreshAiRuntime();
    } catch {
        showToast(t('toasts.settings.failed'), 'error');
    }
}


async function saveSampling() {
    ai = await saveAiSettings(settingsStore, ai);
    await resetAirbotModel();
}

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


async function setProvider(provider) {
    if (switching || provider === ai.provider) return;
    switching = true;
    try {
        const change = applyProviderChange(ai, provider);
        ai = await saveAiSettings(settingsStore, change.settings);
        if (change.warn) warning = t('settings.airbot.externalWarning');
        result = '';
        await resetAirbotModel();
        await refreshAiRuntime();
    } catch (e) {
        showToast(t('toasts.settings.couldNotSwitchProvider'), 'error');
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
    if (!check.ok) { result = check.errors.map(e => EXTERNAL_ERROR_KEYS[e] ? t(EXTERNAL_ERROR_KEYS[e]) : e).join(' '); return; }
    testing = true;
    try {
        const provider = createAiProvider(ai, { transport: createExternalTransport(invoke) });
        const r = await provider.probe();
        result = !r.reachable
            ? t('settings.airbot.endpointUnreachable')
            : r.toolCalling
                ? t('settings.airbot.reachableToolCalling', { mode: r.toolMode === 'native' ? t('settings.airbot.toolModeNative') : t('settings.airbot.toolModePromptFallback') })
                : t('settings.airbot.reachableNoToolCalling');
    } catch {
        result = t('settings.airbot.connectionTestFailed');
        showToast(t('toasts.settings.connectionTestFailed'), 'error');
    } finally {
        testing = false;
    }
}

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
            <div class="al-setting-label" id="samp-{f.key}-label">{t(f.labelKey)}</div>
            <div class="al-setting-desc" id="samp-{f.key}-desc">{t(f.hintKey)}</div>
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
    <div class="al-settings-group-title">{t('settings.airbot.title')}</div>
    <div class="al-card">
        <div class="al-setting-row">
            <div>
                <div class="al-setting-label" id="ai-provider-label">{t('settings.airbot.provider')}</div>
                <div class="al-setting-desc" id="ai-provider-desc">{t('settings.airbot.providerDescription')}</div>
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
                    >{t(p.labelKey)}</button>
                {/each}
            </div>
        </div>

        {#if warning}
            <div class="al-warning" role="status">
                <span>{warning}</span>
                <button class="al-btn al-btn-sm al-btn-ghost" aria-label={t('settings.airbot.dismissWarning')}
                    onclick={() => (warning = '')}>{t('settings.airbot.dismiss')}</button>
            </div>
        {/if}

        {#if ai.provider === 'local'}
            <div class="al-setting-row">
                <div class="al-setting-desc">{t('settings.airbot.localDescription')}</div>
            </div>
            <AirbotServerControls />

            <div class="al-settings-subgroup-title">{t('settings.airbot.generationParameters')}</div>
            {#each primaryFields as f}
                {@render samplingRow(f)}
            {/each}

            <details class="ai-advanced">
                <summary class="ai-advanced-summary">
                    <span class="ai-advanced-chevron" aria-hidden="true">▸</span>
                    {t('settings.airbot.advancedSampling')}
                </summary>
                {#each advancedFields as f}
                    {@render samplingRow(f)}
                {/each}
            </details>

            <div class="al-setting-row">
                <div class="al-setting-desc">{t('settings.airbot.changesApplyNextMessage')}</div>
                <button class="al-btn al-btn-sm" onclick={resetSampling}>{t('settings.airbot.resetToDefaults')}</button>
            </div>
        {:else}
            <div class="al-setting-row">
                <div>
                    <div class="al-setting-label" id="ext-url-label">{t('settings.airbot.baseUrl')}</div>
                    <div class="al-setting-desc" id="ext-url-desc">{t('settings.airbot.baseUrlDescription')}</div>
                </div>
                <input class="al-input al-input--w-lg" type="url" inputmode="url"
                    aria-labelledby="ext-url-label" aria-describedby="ext-url-desc"
                    autocomplete="off" spellcheck="false" autocapitalize="off"
                    bind:value={ai.external.baseUrl} onchange={saveExternal} />
            </div>
            <div class="al-setting-row">
                <div>
                    <div class="al-setting-label" id="ext-model-label">{t('settings.airbot.model')}</div>
                    <div class="al-setting-desc" id="ext-model-desc">{t('settings.airbot.modelDescription')}</div>
                </div>
                <input class="al-input al-input--w-md" type="text"
                    aria-labelledby="ext-model-label" aria-describedby="ext-model-desc"
                    autocomplete="off" spellcheck="false" autocapitalize="off"
                    bind:value={ai.external.model} onchange={saveExternal} />
            </div>
            <div class="al-setting-row">
                <div>
                    <div class="al-setting-label" id="ext-key-label">{t('settings.airbot.apiKey')}</div>
                    <div class="al-setting-desc" id="ext-key-desc">{t('settings.airbot.apiKeyOptional')}</div>
                </div>
                <div class="al-setting-control">
                    <input class="al-input al-input--w-md"
                        type={showKey ? 'text' : 'password'}
                        aria-labelledby="ext-key-label" aria-describedby="ext-key-desc"
                        autocomplete="off" spellcheck="false" autocapitalize="off"
                        placeholder={hasApiKey && !apiKeyInput ? '••••••••••' : ''}
                        bind:value={apiKeyInput} onchange={commitApiKey} />
                    <button class="al-btn al-btn-sm" aria-pressed={showKey}
                        aria-label={showKey ? t('settings.airbot.hideApiKey') : t('settings.airbot.showApiKey')}
                        onclick={() => (showKey = !showKey)}>{showKey ? t('settings.airbot.hide') : t('settings.airbot.show')}</button>
                </div>
            </div>
            <div class="al-setting-row">
                <div>
                    <div class="al-setting-label" id="ext-test-label">{t('settings.airbot.connection')}</div>
                    <div class="al-setting-desc" role="status" aria-live="polite">{result}</div>
                </div>
                <button class="al-btn al-btn-sm al-btn-blue" onclick={testConnection}
                    disabled={testing} aria-busy={testing}
                    aria-labelledby="ext-test-label">
                    {testing ? t('settings.airbot.testing') : t('settings.airbot.testConnection')}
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