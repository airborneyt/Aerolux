// src/stores/ambience.svelte.js

import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { showToast } from '../lib/aerolux/toast.js';
import { t } from './locale.svelte.js';
import { trackImpressionsEvent } from '../lib/aerolux/impressions/index.js';

export const ambience = $state({
    state: 'idle',           
    devices: [],             
    layers: [],              
    modes: [],               
    leases: [],
    selectedLayer: null,
    ready: false,
    settingsRecovered: false,
    stageRecovered: false,
    spatial: { enabled: false, canvas_width: 10, canvas_height: 10, devices: [] },
    stage: { ambience_stage: 1, devices: [] },
});

export const ambiencePreview = $state({ pads: new Map() });

export const mapping = $state({
    enabled: false,
    profile: null,     
    intention: null,   
    presets: [],
    rev: 0,
});

export const generative = $state({
    enabled: false,
    candidate: null,   
    generating: false,
});

function applyGenerative(g) {
    if (!g) return;
    generative.enabled = !!g.enabled;
    generative.candidate = g.candidate ?? null;
    generative.generating = !!g.generating;
}

export const personalisation = $state({
    learning_enabled: false,
    training: false,
    examples: [],
    examples_total: 0,
    counts: {},
    perception: null,  
    visual: null,
});

function applyPersonalisation(p) {
    if (!p) return;
    personalisation.learning_enabled = !!p.learning_enabled;
    personalisation.training = !!p.training;
    personalisation.examples = p.examples ?? [];
    personalisation.examples_total = p.examples_total ?? personalisation.examples.length;
    personalisation.counts = p.counts ?? {};
    personalisation.perception = p.perception ?? null;
    personalisation.visual = p.visual ?? null;
}

export const models = $state({
    manifest_url: '',
    manifest_error: null,
    available: [],
    installed: [],
    progress: {},  
});

function applyModels(m) {
    if (!m) return;
    models.manifest_url = m.manifest_url ?? '';
    models.manifest_error = m.manifest_error ?? null;
    models.available = m.available ?? [];
    models.installed = m.installed ?? [];
}

function applyMapping(m) {
    if (!m) return;
    mapping.enabled = !!m.enabled;
    mapping.profile = m.profile ?? mapping.profile;
    mapping.intention = m.intention ?? null;
    mapping.presets = m.presets ?? [];
    mapping.rev = m.rev ?? mapping.rev;
}

function applyStatus(s) {
    ambience.settingsRecovered = !!s.settings_recovered;
    ambience.stageRecovered = !!s.stage_recovered;
    if (s.spatial) ambience.spatial = s.spatial;
    if (s.stage) ambience.stage = s.stage;
    ambience.state = s.state;
    ambience.devices = s.devices;
    ambience.layers = s.layers;
    ambience.modes = s.modes;
    ambience.leases = s.leases;
    if (s.mapping) applyMapping(s.mapping);
    if (s.generative) applyGenerative(s.generative);
    if (s.personalisation) applyPersonalisation(s.personalisation);
    if (!s.layers.some(l => l.id === ambience.selectedLayer)) {
        ambience.selectedLayer = s.layers[0]?.id ?? null;
    }
}

export async function refresh() {
    applyStatus(await invoke('ambience_status'));
}

let initPromise = null;

async function initAmbienceOnce() {
    const unlisten = [];
    try {
        unlisten.push(await listen('ambience:frame', e => {
            ambiencePreview.pads = new Map(e.payload.pads.map(p => [p.pad, p.rgb]));
        }));
        unlisten.push(await listen('ambience:state', () => refresh()));
        unlisten.push(await listen('ambience:intention', e => { mapping.intention = e.payload; }));
        unlisten.push(await listen('ambience:generated', e => {
            generative.candidate = e.payload;
            generative.generating = false;
        }));
        unlisten.push(await listen('models:download-progress', e => {
            models.progress = { ...models.progress, [e.payload.id]: e.payload };
        }));
        unlisten.push(await listen('models:changed', () => refreshModels().catch(() => {})));
        unlisten.push(await listen('ambience:trained', e => {
            showToast(t('toasts.ambience.trained', { version: e.payload.version, domain: e.payload.domain }), 'success', 2600);
            refreshPersonalisation().catch(() => {});
        }));
        unlisten.push(await listen('ambience:training-error', e => {
            personalisation.training = false;
            showToast(t('toasts.ambience.trainingFailed', { message: e.payload.message }), 'warning', 5000);
        }));
        await refresh();
        ambience.ready = true;
    } catch (error) {
        for (const off of unlisten) {
            try { off(); } catch { }
        }
        throw error;
    }
}

export function initAmbience() {
    if (!initPromise) {
        initPromise = initAmbienceOnce().catch(error => {
            initPromise = null;
            throw error;
        });
    }
    return initPromise;
}

export async function listOutputs() {
    return invoke('ambience_list_outputs');
}

export async function attachDevice(portName) {
    applyStatus(await invoke('ambience_attach_device', { portName }));
}

export async function detachDevice(device) {
    applyStatus(await invoke('ambience_detach_device', { device }));
}

export async function handoverDevice(device) {
    applyStatus(await invoke('ambience_handover_device', { device }));
}

export async function addLayer(mode) {
    applyStatus(await invoke('ambience_add_layer', { mode }));
    trackImpressionsEvent('ambience.mode', { mode });
}

export async function duplicateLayer(id) {
    applyStatus(await invoke('ambience_duplicate_layer', { id }));
}

export async function removeLayer(id) {
    applyStatus(await invoke('ambience_remove_layer', { id }));
}

export async function moveLayer(id, to) {
    applyStatus(await invoke('ambience_move_layer', { id, to }));
}

export async function setLayer(id, field, value, key = null) {
    applyStatus(await invoke('ambience_set_layer', { id, field, value, key }));
    if (field === 'mode') trackImpressionsEvent('ambience.mode', { mode: value });
}

export async function start(devices) {
    const res = await invoke('ambience_start', { devices });
    applyStatus(res.status);
    trackImpressionsEvent('ambience.start');
    return res;
}

export async function stop() {
    applyStatus(await invoke('ambience_stop'));
    trackImpressionsEvent('ambience.stop');
}

export async function sceneText() {
    return invoke('ambience_scene_text');
}

export async function loadSceneText(text) {
    const res = await invoke('ambience_load_scene', { text });
    applyStatus(res.status);
    return {
        skipped_layers: res.skipped_layers,
        ignored: res.ignored,
        rejected: res.rejected,
    };
}

export async function paletteText(layerId) {
    return invoke('ambience_palette_json', { layerId });
}

export async function setPaletteText(layerId, text) {
    applyStatus(await invoke('ambience_set_palette_json', { layerId, text }));
}

export async function dayStrip(layerId, utcMidnight, samples = 96) {
    return invoke('ambience_day_strip', { layerId, utcMidnight, samples });
}

export async function listScenes() {
    return invoke('ambience_list_scenes');
}

export async function loadStarter(id) {
    const res = await invoke('ambience_load_starter', { id });
    applyStatus(res.status);
    return { skipped_layers: res.skipped_layers, rejected: res.rejected };
}


export async function refreshMapping() {
    applyMapping(await invoke('ambience_mapping_status'));
}

export async function setMappingEnabled(enabled) {
    applyMapping(await invoke('ambience_mapping_set_enabled', { enabled }));
}

export async function loadMappingPreset(name) {
    applyMapping(await invoke('ambience_mapping_load_preset', { name }));
}

export async function saveMappingText(text) {
    applyMapping(await invoke('ambience_mapping_save', { text }));
}

export async function mappingText() {
    return invoke('ambience_mapping_text');
}


export async function refreshGenerative() {
    applyGenerative(await invoke('ambience_generative_status'));
}

export async function setGenerativeEnabled(enabled) {
    applyGenerative(await invoke('ambience_generative_set_enabled', { enabled }));
}

export async function generateCandidate({ seed, maxLayers, maxSpeed, syncMode }) {
    generative.generating = true;
    try {
        applyGenerative(await invoke('ambience_generative_generate', { seed, maxLayers, maxSpeed, syncMode }));
    } catch (e) {
        generative.generating = false;
        throw e;
    }
}

export async function rejectCandidate() {
    applyGenerative(await invoke('ambience_generated_reject'));
}

export async function generatedPreview(text, elapsed) {
    return invoke('ambience_generated_preview', { text, elapsed });
}

export async function addGeneratedLayer(text) {
    const res = await invoke('ambience_generated_add_layer', { text });
    applyStatus(res);
    return res;
}


export async function refreshPersonalisation() {
    applyPersonalisation(await invoke('ambience_personalisation_status'));
}

export async function setLearningEnabled(enabled) {
    applyPersonalisation(await invoke('ambience_learning_set_enabled', { enabled }));
}

export async function addExample(example) {
    applyPersonalisation(await invoke('ambience_example_add', { text: JSON.stringify(example) }));
}

export async function removeExample(id) {
    applyPersonalisation(await invoke('ambience_example_remove', { id }));
}

export async function clearExamples() {
    applyPersonalisation(await invoke('ambience_examples_clear'));
}

export async function trainPersonalisation(domain) {
    personalisation.training = true;
    try {
        applyPersonalisation(await invoke('ambience_personalisation_train', { domain }));
    } catch (e) {
        personalisation.training = false;
        throw e;
    }
}

export async function revertPersonalisation(domain) {
    applyPersonalisation(await invoke('ambience_personalisation_revert', { domain }));
}

export async function clearPersonalisationProfile(domain) {
    applyPersonalisation(await invoke('ambience_personalisation_clear_profile', { domain }));
}

export async function personalisationBundleText() {
    return invoke('ambience_personalisation_bundle_text');
}

export async function importPersonalisationText(text) {
    applyPersonalisation(await invoke('ambience_personalisation_import', { text }));
}


export async function previewProfile(text) {
    return invoke('ambience_profile_preview', { text });
}

export async function importProfile(text) {
    applyPersonalisation(await invoke('ambience_profile_import', { text }));
}

export async function exportProfile(domain, id) {
    return invoke('ambience_profile_export', { domain, id });
}

export async function setProfileEnabled(domain, id, enabled) {
    applyPersonalisation(await invoke('ambience_profile_set_enabled', { domain, id, enabled }));
}

export async function setProfileWeight(domain, id, weight) {
    applyPersonalisation(await invoke('ambience_profile_set_weight', { domain, id, weight }));
}

export async function removeProfile(domain, id) {
    applyPersonalisation(await invoke('ambience_profile_remove', { domain, id }));
}


export async function refreshModels() {
    applyModels(await invoke('models_status'));
}

export async function downloadModel(id) {
    try {
        applyModels(await invoke('models_download', { id }));
    } finally {
        const progress = { ...models.progress };
        delete progress[id];
        models.progress = progress;
    }
}

export async function removeModel(id) {
    applyModels(await invoke('models_remove', { id }));
}

export async function setSpatialEnabled(enabled) {
    applyStatus(await invoke('ambience_spatial_set_enabled', { enabled }));
}

export async function setStagePlacement(device, x, y, rotation) {
    applyStatus(await invoke('ambience_stage_update_placement', { device, x, y, rotation }));
}

export async function reorderStageDevice(device, action) {
    applyStatus(await invoke('ambience_stage_reorder', { device, action }));
}

export async function resetStageLayout() {
    applyStatus(await invoke('ambience_stage_reset_layout'));
}

export async function setStageIo(device, model, firmware) {
    applyStatus(await invoke('ambience_stage_set_io', { device, model, firmware }));
}

export async function rebindDevice(device, portName) {
    applyStatus(await invoke('ambience_rebind_device', { device, portName }));
}

export const ambienceUi = $state({ busy: false, error: '' });

export async function act(fn, success) {
    ambienceUi.error = '';
    ambienceUi.busy = true;
    try {
        await fn();
        if (success) showToast(success, 'success', 1800);
    } catch (e) {
        ambienceUi.error = String(e);
    } finally {
        ambienceUi.busy = false;
    }
}
