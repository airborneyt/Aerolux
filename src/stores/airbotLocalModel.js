import { createLocalAdapter } from '../lib/aerolux/airbot/localAdapter.js';
import { createTauriTransport } from '../lib/aerolux/airbot/tauriTransport.js';
import { createAiProvider, localRuntimeRequired } from '../lib/aerolux/airbot/aiProvider.js';
import { createExternalTransport } from '../lib/aerolux/airbot/externalTransport.js';

// invoke is injected so this is testable; the app passes Tauri's invoke.
export async function connectLocalModel(invoke, sampling = null) {
    const status = await invoke('llama_server_status');
    if (status?.status !== 'ready') {
        throw new Error('Start the Airbot model from the Airbot panel, then try again.');
    }
    const model = createLocalAdapter({
        baseUrl: `http://127.0.0.1:${status.port}`,
        transport: createTauriTransport(invoke),
        sampling,
    });
    const probe = await model.probe();
    if (!probe.reachable) throw new Error('The Airbot model did not respond to its health check.');
    return { model, capabilities: probe.capabilities };
}

// Connects whichever provider the saved settings choose. External mode never starts or
// downloads a local model (spec §3.4, §20), and it must report tool calling before use.
export async function connectConfiguredModel(invoke, settings) {
    if (localRuntimeRequired(settings)) return { ...(await connectLocalModel(invoke, settings.local?.sampling ?? null)), provider: 'local' };
    const model = createAiProvider(settings, { transport: createExternalTransport(invoke) });
    const probe = await model.probe();
    if (!probe.reachable) throw new Error('The external endpoint did not respond.');
    if (!probe.toolCalling) throw new Error('The external endpoint does not support tool calling, so Airbot cannot run on it.');
    return { model, capabilities: probe.capabilities, provider: 'external' };
}