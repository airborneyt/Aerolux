// src/stores/audio.svelte.js

import { invoke } from '@tauri-apps/api/core';

const SILENT = Object.freeze({
    level: 0, bass: 0, mid: 0, treble: 0, drums: 0, vocals: 0,
    beat: 0, centroid: 0, active: false,
    bands: Array(12).fill(0),
    onsets: Array(12).fill(0),
    flux: 0, flatness: 0, spread: 0,
    tempo: 0, pulse: 0, warmth: 0.5, density: 0, swell: 0,
    punch: 0, pan: 0.5, width: 0, echo: 0, transition: 0, range: 0.5,
});

const SILENT_MEASURED = Object.freeze({
    schema_version: 1, seq: 0, timestamp_s: 0, sample_rate: 0, active: false,
    rms: 0, rms_dbfs: -80, peak_amplitude: 0, peak_dbfs: -80,
    crest_factor_db: 0, perceived_loudness_dbfs: -80,
    spectral_flux: 0, transient_strength: 0, beat_strength: 0,
    low_energy_share: 0, mid_energy_share: 0, high_energy_share: 0,
    left_rms_dbfs: -80, right_rms_dbfs: -80, stereo_correlation: 0,
    spectral_centroid: 0, spectral_centroid_hz: 0,
    spectral_rolloff: 0, spectral_rolloff_hz: 0, spectral_flatness: 0,
    tempo_bpm: 0, pulse_regularity: 0,
    pitch_hz: 0, pitch_clarity: 0,
    chroma: Array(12).fill(0), chroma_strength: 0,
    stereo_balance: 0.5, stereo_width: 0,
    dynamic_range_db: 0, energy_variation: 0,
    signal_confidence: 0, tempo_confidence: 0, stereo_confidence: 0,
});

const SILENT_PERCEPTION = Object.freeze({
    schema_version: 1, seq: 0, timestamp_s: 0, active: false,
    encoder_id: '', embedding_dim: 0,
    warmth: 0, brightness: 0, softness: 0, roughness: 0, airiness: 0,
    harmonic_richness: 0, sonic_thickness: 0, punch: 0, attack: 0, decay: 0,
    rhythmic_complexity: 0, spectral_complexity: 0, layering: 0,
    perceived_density: 0, dynamic_intensity: 0, tension: 0, spaciousness: 0,
    atmosphere_calm: 0, atmosphere_energetic: 0, atmosphere_tense: 0, atmosphere_warm: 0,
    confidence: 0, temporal_confidence: 0, atmosphere_confidence: 0,
    key_name: 'unknown', key_confidence: 0,
});

export const audio = $state({
    inputs: [],               
    status: {
        running: false,
        device: null,
        sample_rate: 0,
        channels: 0,
        error: null,
        input_gain_db: 0,
    },
    features: {
        ...SILENT,
        bands: SILENT.bands.slice(),
        onsets: SILENT.onsets.slice(),
    },
    measured: { ...SILENT_MEASURED },
    perception: { ...SILENT_PERCEPTION },
    featureSchema: [],        
    loaded: false,
});

function silentMeasured() {
    return { ...SILENT_MEASURED, chroma: SILENT_MEASURED.chroma.slice() };
}

function silentPerception() {
    return { ...SILENT_PERCEPTION };
}

let pollTimer = null;
let subscribers = 0;

function silent() {
    return {
        ...SILENT,
        bands: SILENT.bands.slice(),
        onsets: SILENT.onsets.slice(),
    };
}

export async function refreshAudioInputs() {
    audio.inputs = await invoke('audio_list_inputs');
    audio.loaded = true;
}

export async function refreshAudioStatus() {
    audio.status = await invoke('audio_status');
}

export async function startAudio(device) {
    audio.status = await invoke('audio_start', { device: device || null });
}

export async function setInputGainDb(db) {
    audio.status = await invoke('audio_set_input_gain', { db });
}

export async function stopAudio() {
    audio.status = await invoke('audio_stop');
    audio.features = silent();
    audio.measured = silentMeasured();
    audio.perception = silentPerception();
}

export async function refreshFeatureSchema() {
    if (audio.featureSchema.length) return audio.featureSchema;
    audio.featureSchema = await invoke('audio_feature_schema');
    return audio.featureSchema;
}

async function pollOnce() {
    try {
        const snap = await invoke('audio_snapshot');
        audio.features = snap.features;
        audio.measured = snap.measured ? { ...silentMeasured(), ...snap.measured } : silentMeasured();
        audio.perception = snap.perception ? { ...silentPerception(), ...snap.perception } : silentPerception();
        audio.status = snap.status;
    } catch (e) {
        // keep the last snapshot
    }
}

export function subscribeAudio() {
    subscribers += 1;
    if (!pollTimer) {
        pollOnce();
        pollTimer = setInterval(pollOnce, 90);
    }
    let released = false;
    return () => {
        if (released) return;
        released = true;
        subscribers = Math.max(0, subscribers - 1);
        if (subscribers === 0 && pollTimer) {
            clearInterval(pollTimer);
            pollTimer = null;
        }
    };
}
