import { invoke } from '@tauri-apps/api/core';
import { readSelection } from '../kineticUiSignals.svelte.js';
import { notifyAirbot, playAirbotSound } from './airbotNotify.js';
import { kinetic, currentInstances, availableGradients } from '../kinetic.svelte.js';
import { editor } from '../velocity.svelte.js';
import { settings } from '../settings.svelte.js';
import { router, navigateToSettings } from '../router.svelte.js';
import { resolveField } from '../../lib/aerolux/kinetic/nodeRegistry.js';
import { snapshotLiveGraph } from '../../lib/aerolux/airbot/shadowGraph.js';
import { createVariationStore } from '../../lib/aerolux/airbot/variationStore.js';
import { productionCrossEditorServices } from '../../lib/aerolux/airbot/crossEditorServices.js';
import { sampleDeviceFrame, getDeviceGrid } from '../../lib/aerolux/kinetic/sampleDevice.js';
import { buildLiveContext } from '../../lib/aerolux/airbot/liveContext.js';
import { validateGraph } from '../../lib/aerolux/airbot/graphValidator.js';
import { knowledgeVersion } from '../../lib/aerolux/airbot/knowledge/retrieval.js';

const PREVIEW_DEVICE = { id: 'preview', position: { x: 0, y: 0 }, rotation: 0, enabled: true, brightness: 1 };

function previewSampler(field, tick) {
    return sampleDeviceFrame(PREVIEW_DEVICE, getDeviceGrid(), field, tick);
}

function liveContextInputs() {
    return {
        engineContext: {
            palette: editor.palette,
            devices: kinetic.devices,
            transport: kinetic.transport,
            gradients: availableGradients.map,
        },
        resolveField,
    };
}

function workspaceSnapshot() {
    return {
        page: router.page,
        velocity: {
            steps: editor.steps,
            algorithm: editor.algorithm,
            easing: editor.easing,
            hslDir: editor.hslDir,
            stops: editor.stops,
            hueShift: editor.hueShift,
            antiRepeat: editor.antiRepeat,
            envelope: editor.envelope,
            tint: editor.tint,
        },
    };
}

export function airbotProductionDeps({ model, capabilities, provider = 'local', eligibility = null }) {
    const deps = {
        getLive: () => snapshotLiveGraph(),
        getContext: () => liveContextInputs(),
        getSelection: () => readSelection(),
        getLiveContext: async (graph) => {
            const { engineContext, resolveField: resolver } = liveContextInputs();
            let launchpad = null;
            try { launchpad = await invoke('launchpad_status'); } catch { launchpad = null; }
            const validation = validateGraph(graph?.nodeInstances ?? [], graph?.wires ?? [], engineContext, resolver);
            return buildLiveContext({
                graph,
                selection: readSelection(),
                transport: kinetic.transport,
                engineContext,
                settings,
                workspace: workspaceSnapshot(),
                provider: deps.provider,
                capabilities: deps.capabilities,
                validation,
                launchpad,
                version: knowledgeVersion(),
            });
        },
        openSettings: (section) => {
            navigateToSettings(section);
            return true;
        },
        notify: notifyAirbot,
        sound: playAirbotSound,
        model, capabilities, provider, eligibility,
        store: createVariationStore(),
        transport: {},
        services: productionCrossEditorServices(),
        sampleFrame: previewSampler,
    };
    return deps;
}
