import { createLocalAdapter } from '../../lib/aerolux/airbot/localAdapter.js';
import { createTauriTransport } from '../../lib/aerolux/airbot/tauriTransport.js';
import { createAiProvider, localRuntimeRequired } from '../../lib/aerolux/airbot/aiProvider.js';
import { createExternalTransport } from '../../lib/aerolux/airbot/externalTransport.js';
import { t } from '../locale.svelte.js';

export async function connectLocalModel(invoke, sampling = null) {
    const status = await invoke('llama_server_status');
    if (status?.status !== 'ready') {
        throw new Error(t('airbot.error.startModelFromPanel'));
    }
    const model = createLocalAdapter({
        baseUrl: `http://127.0.0.1:${status.port}`,
        transport: createTauriTransport(invoke),
        sampling,
    });
    const probe = await model.probe();
    if (!probe.reachable) throw new Error(t('airbot.error.modelNoHealthCheck'));
    return { model, capabilities: probe.capabilities };
}

export async function connectConfiguredModel(invoke, settings, prepared = {}) {
    if (localRuntimeRequired(settings)) return { ...(await connectLocalModel(invoke, settings.local?.sampling ?? null)), provider: 'local' };
    const model = prepared.provider ?? createAiProvider(settings, { transport: createExternalTransport(invoke) });
    const probe = prepared.probe ?? await model.probe();
    if (!probe.reachable) throw new Error(t('airbot.error.endpointNoRespond'));
    // Models without tool calling can still answer grounded documentation
    // questions through the one-shot Advise path; tool use is capability-gated
    // later in the runner rather than rejecting the connection here.
    return { model, capabilities: probe.capabilities, provider: 'external' };
}
