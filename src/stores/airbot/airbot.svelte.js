import { invoke } from '@tauri-apps/api/core';
import { createAirbotSession } from '../../lib/aerolux/airbot/airbotSession.js';
import { connectConfiguredModel, connectLocalModel } from './airbotLocalModel.js';
import { loadAiSettings, localRuntimeRequired } from '../../lib/aerolux/airbot/aiProvider.js';
import { settingsStore } from '../../lib/aerolux/store.js';
import { localEligibility, measureThroughput, LOCAL_MODEL_DOWNLOAD_BYTES } from '../../lib/aerolux/airbot/hardwareEligibility.js';
import { pushAirbotSnapshot } from './airbotWindow.svelte.js';
import { currentInstances, currentWires, kinetic } from '.././kinetic.svelte.js';
import { summarizeCandidates } from '../../lib/aerolux/airbot/changeSummary.js';
import { aiRuntime, refreshAiRuntime } from './aiRuntime.svelte.js';
import { llamaServer, initLlamaServerStore, refreshLlamaServerStatus } from '../llama-server.svelte.js';
import { t } from '../locale.svelte.js';

let snapshot = $state.raw(null);

export const airbotView = {
    get value() { return snapshot; },
    set value(next) { snapshot = next; },
};

let controller = null;
let deps = null;
let remote = null;
let syncPromise = null;
let syncSeq = 0;
let watchTimer = null;

let summaryCache = { candidates: null, version: -1, value: [] };
function withSummaries(snap) {
    if (snap.candidates !== summaryCache.candidates || kinetic.graphVersion !== summaryCache.version) {
        summaryCache = {
            candidates: snap.candidates,
            version: kinetic.graphVersion,
            value: summarizeCandidates(snap.candidates, { nodeInstances: currentInstances(), wires: currentWires() }),
        };
    }
    return { ...snap, summaries: summaryCache.value };
}

function externalKey(settings) {
    return `${settings.external.baseUrl.replace(/\/+$/, '')}|${settings.external.model}`;
}

export function airbotRuntimeMeta() {
    const provider = aiRuntime.provider;
    const modelError = aiRuntime.modelError || '';
    const error = provider === 'external' ? (aiRuntime.error || modelError) : modelError;
    return {
        provider,
        external: { model: aiRuntime.external.model, baseUrl: aiRuntime.external.baseUrl },
        probing: !!aiRuntime.probing,
        connecting: !!aiRuntime.connecting,
        reachable: provider === 'external' ? !!aiRuntime.reachable : !!llamaServer.ready,
        toolCalling: !!deps?.capabilities?.toolCalling,
        modelReady: !!deps?.model,
        error,
        modelError,
    };
}

function decorate(snap) {
    const base = withSummaries(snap);
    const runtime = airbotRuntimeMeta();
    return { ...base, modelReady: runtime.modelReady, runtime };
}

function publishSnapshot(snap = controller?.snapshot() ?? snapshot) {
    if (!snap) return;
    const decorated = decorate(snap);
    airbotView.value = decorated;
    pushAirbotSnapshot(decorated);
}

function clearModelState() {
    if (!deps) return;
    deps.model = null;
    deps.capabilities = null;
    deps.eligibility = null;
    deps.modelKey = null;
    aiRuntime.modelReady = false;
    aiRuntime.toolCalling = false;
}

export function initAirbot(d) {
    if (controller) return controller;
    deps = d;
    if (deps.provider == null) deps.provider = 'local';
    controller = createAirbotSession({ deps, onChange: snap => { publishSnapshot(snap); } });
    controller.refreshRuntime = opts => syncAirbotModel({
        force: true,
        recheck: !!opts?.recheck,
        quiet: opts?.quiet ?? true,
    });
    airbotView.value = decorate(controller.snapshot());
    startRuntimeWatch();
    syncAirbotModel({ quiet: true }).catch(() => {});
    return controller;
}

function startRuntimeWatch() {
    if (watchTimer || typeof setInterval !== 'function') return;
    watchTimer = setInterval(() => {
        if (!deps || controller?.snapshot?.().running) return;
        syncAirbotModel({ quiet: true }).catch(() => {});
    }, 6000);
    watchTimer?.unref?.();
}

export function attachRemote(ctrl) { remote = ctrl; }
export function airbot() { return remote ?? controller; }
export function airbotReady() {
    return remote ? !!(snapshot?.modelReady ?? snapshot?.runtime?.modelReady) : !!deps?.model;
}

export function airbotHostSnapshot() {
    const base = controller?.snapshot() ?? snapshot;
    if (!base) return null;
    return decorate(base);
}

export function applyAirbotRuntimeSnapshot(runtime) {
    if (!runtime) return;
    const provider = runtime.provider === 'external' ? 'external' : 'local';
    aiRuntime.provider = provider;
    aiRuntime.external = {
        model: runtime.external?.model ?? '',
        baseUrl: runtime.external?.baseUrl ?? '',
    };
    aiRuntime.probing = !!runtime.probing;
    aiRuntime.connecting = !!runtime.connecting;
    aiRuntime.reachable = !!runtime.reachable;
    aiRuntime.toolCalling = !!runtime.toolCalling;
    aiRuntime.modelReady = !!runtime.modelReady;
    aiRuntime.error = provider === 'external' ? (runtime.error ?? '') : '';
    aiRuntime.modelError = runtime.modelError ?? (provider === 'local' ? (runtime.error ?? '') : '');
}

export async function connectLocal() {
    const settings = await loadAiSettings(settingsStore);
    if (!deps) throw new Error(t('airbot.error.endpointNotReady'));
    if (localRuntimeRequired(settings)) {
        const status = await refreshLlamaServerStatus();
        if (status !== 'ready') throw new Error(t('airbot.error.startModelFromPanel'));
        const { model, capabilities } = await connectLocalModel(invoke, settings.local?.sampling ?? null);
        deps.model = model;
        deps.capabilities = capabilities;
        deps.provider = 'local';
        deps.modelKey = 'local';
        aiRuntime.modelReady = true;
        aiRuntime.toolCalling = !!capabilities?.toolCalling;
        aiRuntime.modelError = '';
        await refreshEligibility({ measure: deps.measuredTokensPerSecond == null });
        publishSnapshot();
        return { model, capabilities, provider: 'local' };
    }
    const r = await connectConfiguredModel(invoke, settings);
    deps.model = r.model;
    deps.capabilities = r.capabilities;
    deps.provider = r.provider;
    deps.modelKey = externalKey(settings);
    deps.eligibility = null;
    aiRuntime.modelReady = true;
    aiRuntime.toolCalling = !!r.capabilities?.toolCalling;
    aiRuntime.modelError = '';
    publishSnapshot();
    return r;
}

// Provider-neutral readiness sync. Keeps the unified model connection aligned
// with whichever provider is configured and currently running.
export async function syncAirbotModel({ force = false, recheck = false, quiet = true } = {}) {
    if (!deps) return null;
    if (syncPromise && !force) return syncPromise;
    const seq = ++syncSeq;
    const running = (async () => {
        let settings;
        try {
            settings = await loadAiSettings(settingsStore);
        } catch (e) {
            return { ready: false, provider: aiRuntime.provider, error: e?.message ?? String(e) };
        }
        if (seq !== syncSeq || !deps) return null;

        const local = localRuntimeRequired(settings);
        const provider = local ? 'local' : 'external';
        const key = local ? 'local' : externalKey(settings);
        const previousProvider = deps.provider;
        const previousKey = deps.modelKey;
        aiRuntime.provider = provider;
        aiRuntime.external = { model: settings.external.model, baseUrl: settings.external.baseUrl };
        if (deps.model && (previousProvider !== provider || (previousKey && previousKey !== key))) {
            clearModelState();
        }
        deps.provider = provider;

        if (local) {
            aiRuntime.error = '';
            aiRuntime.probing = false;
            await initLlamaServerStore();
            // Poll the backend status too so a stopped/crashed server is noticed
            // even if an event was missed.
            const status = await refreshLlamaServerStatus();
            if (seq !== syncSeq || !deps) return null;

            if (status !== 'ready') {
                aiRuntime.connecting = false;
                if (deps.model) clearModelState();
                aiRuntime.modelReady = false;
                aiRuntime.toolCalling = false;
                aiRuntime.modelError = '';
                aiRuntime.reachable = false;
                publishSnapshot();
                const error = status === 'starting' ? null : t('airbot.error.startModelFromPanel');
                return { ready: false, provider: 'local', status, error };
            }

            aiRuntime.reachable = true;
            if (deps.model && deps.provider === 'local' && deps.modelKey === 'local') {
                aiRuntime.modelReady = true;
                aiRuntime.connecting = false;
                aiRuntime.toolCalling = !!deps.capabilities?.toolCalling;
                aiRuntime.modelError = '';
                publishSnapshot();
                return { ready: true, provider: 'local' };
            }

            aiRuntime.connecting = true;
            aiRuntime.modelError = '';
            publishSnapshot();
            try {
                const r = await connectConfiguredModel(invoke, settings);
                if (seq !== syncSeq || !deps) return null;
                deps.model = r.model;
                deps.capabilities = r.capabilities;
                deps.provider = r.provider;
                deps.modelKey = 'local';
                deps.eligibility = null;
                aiRuntime.modelReady = true;
                aiRuntime.toolCalling = !!r.capabilities?.toolCalling;
                aiRuntime.modelError = '';
                aiRuntime.connecting = false;
                // Auto-detecting a running server should not trigger a generation
                // (speed benchmark) on its own; the panel's explicit speed check
                // still measures throughput when the user asks for it.
                await refreshEligibility({ measure: false });
                publishSnapshot();
                return { ready: true, provider: 'local' };
            } catch (e) {
                if (seq !== syncSeq || !deps) return null;
                clearModelState();
                aiRuntime.connecting = false;
                aiRuntime.modelError = e?.message ?? String(e);
                publishSnapshot();
                if (!quiet) controller?.note?.(aiRuntime.modelError);
                return { ready: false, provider: 'local', error: aiRuntime.modelError };
            }
        }

        // External provider: probe reachability, then use the probed adapter as
        // the connected model. Models without tool calling still connect so the
        // one-shot documentation path can run.
        aiRuntime.modelError = '';
        const reuseModel = !!deps.model && deps.provider === 'external' && deps.modelKey === key && !recheck;
        let outcome;
        try {
            outcome = await refreshAiRuntime({ settings, lightweight: reuseModel });
        } catch (e) {
            outcome = { provider: null, probe: null, error: e?.message ?? String(e) };
        }
        if (seq !== syncSeq || !deps) return null;

        if (!outcome?.probe?.reachable || !outcome?.provider) {
            if (deps.model) clearModelState();
            aiRuntime.modelReady = false;
            aiRuntime.connecting = false;
            aiRuntime.toolCalling = false;
            publishSnapshot();
            const error = outcome?.error || aiRuntime.error || t('airbot.error.endpointUnreachable');
            if (!quiet && error) controller?.note?.(error);
            return { ready: false, provider: 'external', error };
        }

        if (reuseModel) {
            aiRuntime.modelReady = true;
            aiRuntime.connecting = false;
            aiRuntime.toolCalling = !!deps.capabilities?.toolCalling;
            aiRuntime.modelError = '';
            publishSnapshot();
            return { ready: true, provider: 'external' };
        }

        aiRuntime.connecting = true;
        publishSnapshot();
        try {
            const r = await connectConfiguredModel(invoke, settings, { provider: outcome.provider, probe: outcome.probe });
            if (seq !== syncSeq || !deps) return null;
            deps.model = r.model;
            deps.capabilities = r.capabilities;
            deps.provider = r.provider;
            deps.modelKey = key;
            deps.eligibility = null;
            aiRuntime.modelReady = true;
            aiRuntime.toolCalling = !!r.capabilities?.toolCalling;
            aiRuntime.modelError = '';
            aiRuntime.connecting = false;
            publishSnapshot();
            return { ready: true, provider: 'external' };
        } catch (e) {
            if (seq !== syncSeq || !deps) return null;
            clearModelState();
            aiRuntime.connecting = false;
            aiRuntime.modelError = e?.message ?? String(e);
            publishSnapshot();
            if (!quiet) controller?.note?.(aiRuntime.modelError);
            return { ready: false, provider: 'external', error: aiRuntime.modelError };
        }
    })();
    syncPromise = running;
    try {
        return await running;
    } finally {
        if (syncPromise === running) syncPromise = null;
    }
}

export async function refreshAirbotRuntime({ recheck = false, quiet = true } = {}) {
    if (remote) return remote.refreshRuntime ? remote.refreshRuntime({ recheck, quiet }) : null;
    if (deps) return syncAirbotModel({ force: true, recheck, quiet });
    const outcome = await refreshAiRuntime();
    return {
        ready: !!outcome?.probe?.reachable,
        provider: outcome?.settings?.provider ?? aiRuntime.provider,
        error: outcome?.error ?? aiRuntime.error,
    };
}

export async function autoConnectExternal() {
    if (!deps || deps.model) return;
    await syncAirbotModel({ force: true, quiet: true });
}

export async function resetAirbotModel() {
    if (!deps) return;
    clearModelState();
    aiRuntime.modelReady = false;
    aiRuntime.toolCalling = false;
    aiRuntime.modelError = '';
    aiRuntime.connecting = false;
    publishSnapshot();
    await syncAirbotModel({ force: true, recheck: true, quiet: true });
}

export async function measureSpeed() {
    if (!deps?.model) throw new Error(t('airbot.error.connectBeforeSpeed'));
    await refreshEligibility({ measure: true });
}

const SPEED_PROMPT = [{ role: 'user', content: 'Count from one to fifty, separated by spaces.' }];

async function refreshEligibility({ measure }) {
    let hardware = null;
    try {
        hardware = await invoke('get_hardware_info');
    } catch {
        hardware = null;
    }

    if (measure && deps.model) {
        try {
            deps.measuredTokensPerSecond = await measureThroughput({
                generate: async () => {
                    const response = await deps.model.generateTurn({ messages: SPEED_PROMPT, tools: undefined, signal: undefined, mode: 'agent' });
                    return { completionTokens: response?.usage?.completionTokens ?? 0 };
                },
            });
        } catch {
            deps.measuredTokensPerSecond = null;
        }
    }

    const eligibility = localEligibility({
        hardware,
        modelFileBytes: LOCAL_MODEL_DOWNLOAD_BYTES,
        measuredTokensPerSecond: deps.measuredTokensPerSecond ?? null,
    });
    controller?.setEligibility(eligibility);
    return eligibility;
}
