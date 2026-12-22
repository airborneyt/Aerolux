import { invoke } from '@tauri-apps/api/core';
import { settingsStore } from '../../lib/aerolux/store.js';
import { llamaServer } from '../llama-server.svelte.js';
import { loadAiSettings, createAiProvider, localRuntimeRequired, validateExternal } from '../../lib/aerolux/airbot/aiProvider.js';
import { createExternalTransport } from '../../lib/aerolux/airbot/externalTransport.js';
import { listenEvent } from './airbotEvents.js';
import { t } from '../locale.svelte.js';

export const aiRuntime = $state({
    provider: 'local',
    external: { model: '', baseUrl: '' },
    probing: false,
    connecting: false,
    reachable: false,
    toolCalling: false,
    modelReady: false,
    error: '',
    modelError: '',
});

let externalProvider = null;
let externalProviderKey = null;

function providerKey(settings) {
    return `${settings.external.baseUrl.replace(/\/+$/, '')}|${settings.external.model}`;
}

export async function refreshAiRuntime({ settings: providedSettings = null, lightweight = false } = {}) {
    const settings = providedSettings ?? await loadAiSettings(settingsStore);
    aiRuntime.provider = settings.provider;
    aiRuntime.external = { model: settings.external.model, baseUrl: settings.external.baseUrl };
    aiRuntime.reachable = false;
    aiRuntime.toolCalling = false;
    aiRuntime.error = '';
    aiRuntime.probing = false;

    if (localRuntimeRequired(settings)) {
        externalProvider = null;
        externalProviderKey = null;
        return { settings, local: true, provider: null, probe: null, full: false };
    }

    const check = validateExternal(settings.external);
    if (!check.ok) {
        externalProvider = null;
        externalProviderKey = null;
        aiRuntime.error = check.errors.join(' ');
        return { settings, local: false, provider: null, probe: null, error: aiRuntime.error, full: false };
    }

    const key = providerKey(settings);
    if (!externalProvider || externalProviderKey !== key) {
        externalProvider = createAiProvider(settings, { transport: createExternalTransport(invoke, listenEvent) });
        externalProviderKey = key;
    }

    aiRuntime.probing = true;
    try {
        const probe = await externalProvider.probe({ lightweight });
        aiRuntime.reachable = probe.reachable;
        aiRuntime.toolCalling = probe.toolCalling;
        if (!probe.reachable) {
            aiRuntime.error = t('airbot.error.endpointUnreachable');
            externalProvider = null;
            externalProviderKey = null;
        }
        return { settings, local: false, provider: probe.reachable ? externalProvider : null, probe, error: aiRuntime.error, full: !lightweight };
    } catch {
        aiRuntime.error = t('airbot.error.connectionCheckFailed');
        externalProvider = null;
        externalProviderKey = null;
        return { settings, local: false, provider: null, probe: null, error: aiRuntime.error, full: false };
    } finally {
        aiRuntime.probing = false;
    }
}

export function runtimeReady() {
    return aiRuntime.provider === 'external' ? aiRuntime.reachable : llamaServer.ready;
}

export function runtimeBusy() {
    return aiRuntime.provider === 'external' ? aiRuntime.probing : llamaServer.busy;
}

export async function externalGenerate(messages, { signal } = {}) {
    if (!externalProvider) await refreshAiRuntime();
    if (!externalProvider) throw new Error(aiRuntime.error || t('airbot.error.endpointNotReady'));
    const turn = await externalProvider.generateTurn({ messages, tools: null, signal, mode: 'plain' });
    return turn.text ?? '';
}
