// src/stores/airbot/airbotProductionDeps.js
import { readSelection } from '../kineticUiSignals.svelte.js';
import { notifyAirbot, playAirbotSound } from './airbotNotify.js';
import { kinetic, currentInstances, availableGradients } from '../kinetic.svelte.js';
import { editor } from '../velocity.svelte.js';
import { resolveField } from '../../lib/aerolux/kinetic/nodeRegistry.js';
import { snapshotLiveGraph } from '../../lib/aerolux/airbot/shadowGraph.js';
import { createVariationStore } from '../../lib/aerolux/airbot/variationStore.js';
import { productionCrossEditorServices } from '../../lib/aerolux/airbot/crossEditorServices.js';
import { sampleDeviceFrame, getDeviceGrid } from '../../lib/aerolux/kinetic/sampleDevice.js';

const PREVIEW_DEVICE = { id: 'preview', position: { x: 0, y: 0 }, rotation: 0, enabled: true, brightness: 1 };

function previewSampler(field, tick) {
    return sampleDeviceFrame(PREVIEW_DEVICE, getDeviceGrid(), field, tick);
}

export function airbotProductionDeps({ model, capabilities, provider = 'local', eligibility = null }) {
    return {
        getLive: () => snapshotLiveGraph(),
        getContext: () => ({
            engineContext: {
                palette: editor.palette,
                devices: kinetic.devices,
                transport: kinetic.transport,
                gradients: availableGradients.map,
            },
            resolveField,
        }),
        getSelection: () => readSelection(),
        notify: notifyAirbot,
        sound: playAirbotSound,
        model, capabilities, provider, eligibility,
        store: createVariationStore(),
        transport: {},
        services: productionCrossEditorServices(),
        sampleFrame: previewSampler,
    };
}