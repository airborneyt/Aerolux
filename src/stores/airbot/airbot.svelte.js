// src/stores/airbot/airbot.svelte.js
import { invoke } from '@tauri-apps/api/core';
import { createAirbotSession } from '../../lib/aerolux/airbot/airbotSession.js';
import { connectConfiguredModel } from './airbotLocalModel.js';
import { loadAiSettings, localRuntimeRequired } from '../../lib/aerolux/airbot/aiProvider.js';
import { settingsStore } from '../../lib/aerolux/store.js';
import { localEligibility, measureThroughput, LOCAL_MODEL_DOWNLOAD_BYTES } from '../../lib/aerolux/airbot/hardwareEligibility.js';
import { pushAirbotSnapshot } from './airbotWindow.svelte.js';
import { currentInstances, currentWires, kinetic } from '.././kinetic.svelte.js';
import { summarizeCandidates } from '../../lib/aerolux/airbot/changeSummary.js';

let snapshot = $state.raw(null);

export const airbotView = {
    get value() { return snapshot; },
    set value(next) { snapshot = next; },
};

let controller = null;
let deps = null;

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

export function initAirbot(d) {
    if (controller) return controller;
    deps = d;
    controller = createAirbotSession({ deps, onChange: snap => {
        const e = withSummaries(snap);
        airbotView.value = e;
        pushAirbotSnapshot({ ...e, modelReady: !!deps?.model });
    }});
    airbotView.value = controller.snapshot();
    return controller;
}

let remote = null;
export function attachRemote(ctrl) { remote = ctrl; }
export function airbot() { return remote ?? controller; }
export function airbotReady() { return remote ? !!snapshot?.modelReady : !!deps?.model; }

export async function connectLocal() {
    const settings = await loadAiSettings(settingsStore);
    const r = await connectConfiguredModel(invoke, settings);
    deps.model = r.model;
    deps.capabilities = r.capabilities;
    deps.provider = r.provider;
    if (r.provider === 'local') {
        // measure speed once on first connect
        await refreshEligibility({ measure: deps.measuredTokensPerSecond == null });
    } else {
        deps.eligibility = null;
    }
    return r;
}

// external providers need no local server, local still waits for the server
let connecting = null;
export async function autoConnectExternal() {
    if (!deps || deps.model || connecting) return;
    const settings = await loadAiSettings(settingsStore);
    if (localRuntimeRequired(settings)) return;
    connecting = connectLocal().catch(e => controller?.note?.(e.message)).finally(() => { connecting = null; });
    await connecting;
}

// called after the provider or endpoint settings change
export async function resetAirbotModel() {
    if (!deps) return;
    deps.model = null;
    deps.capabilities = null;
    deps.eligibility = null;
    await autoConnectExternal();
}

// re-run speed check on the connected model and refresh eligibility
export async function measureSpeed() {
    if (!deps?.model) throw new Error('Connect the Airbot model before checking speed.');
    await refreshEligibility({ measure: true });
}

const SPEED_PROMPT = [{ role: 'user', content: 'Count from one to fifty, separated by spaces.' }];

// hardware evidence comes from rust side; decision is in hardwareEligibility.js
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