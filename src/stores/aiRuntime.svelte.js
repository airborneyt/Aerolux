// src/stores/aiRuntime.svelte.js
// one place that knows the active AI provider and whether it can answer now.
// local readiness comes from the llama server; external readiness comes from a probe.
import { invoke } from '@tauri-apps/api/core';
import { settingsStore } from '../lib/aerolux/store.js';
import { llamaServer } from './llama-server.svelte.js';
import { loadAiSettings, createAiProvider, localRuntimeRequired, validateExternal } from '../lib/aerolux/airbot/aiProvider.js';
import { createExternalTransport } from '../lib/aerolux/airbot/externalTransport.js';
import { listenEvent } from './airbotEvents.js';

export const aiRuntime = $state({
    provider: 'local',
    external: { model: '', baseUrl: '' },
    probing: false,
    reachable: false,
    toolCalling: false,
    error: '',
});

let externalProvider = null;

export async function refreshAiRuntime() {
    const settings = await loadAiSettings(settingsStore);
    aiRuntime.provider = settings.provider;
    aiRuntime.external = { model: settings.external.model, baseUrl: settings.external.baseUrl };
    aiRuntime.reachable = false;
    aiRuntime.toolCalling = false;
    aiRuntime.error = '';
    externalProvider = null;

    if (localRuntimeRequired(settings)) return;

    const check = validateExternal(settings.external);
    if (!check.ok) { aiRuntime.error = check.errors.join(' '); return; }

    aiRuntime.probing = true;
    try {
        const provider = createAiProvider(settings, { transport: createExternalTransport(invoke, listenEvent) });
        const probe = await provider.probe();
        aiRuntime.reachable = probe.reachable;
        aiRuntime.toolCalling = probe.toolCalling;
        if (!probe.reachable) aiRuntime.error = 'Could not reach the external endpoint.';
        externalProvider = provider;
    } catch {
        aiRuntime.error = 'The connection check failed.';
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

// plain text completion for prompt-driven panels. no tools and no grammar: grammar
// stays local-only (spec §3.4), and the external adapter never sends one.
export async function externalGenerate(messages, { signal } = {}) {
    if (!externalProvider) await refreshAiRuntime();
    if (!externalProvider) throw new Error(aiRuntime.error || 'The external endpoint is not ready.');
    const turn = await externalProvider.generateTurn({ messages, tools: null, signal, mode: 'plain' });
    return turn.text ?? '';
}