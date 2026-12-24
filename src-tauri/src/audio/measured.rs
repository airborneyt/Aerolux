//! src-tauri/src/audio/measured.rs
//! measurements from the fft analyser pipeline

use serde::{Deserialize, Serialize};

pub const MEASURED_SCHEMA_VERSION: u32 = 1;
pub const SLOW_TIER_FRAMES: usize = 8;
pub const DYNAMIC_HISTORY_FRAMES: usize = 512;
pub const DB_FLOOR: f32 = -80.0;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct MeasuredFeatures {
    pub schema_version: u32,
    pub seq: u64,
    pub timestamp_s: f64,
    pub sample_rate: u32,
    pub active: bool,

    // hop tier –––––––––––––––––––––––––––––––––––––––––––––––––––––

    pub rms: f32,
    pub rms_dbfs: f32,
    pub peak_amplitude: f32,
    pub peak_dbfs: f32,
    pub crest_factor_db: f32,
    pub perceived_loudness_dbfs: f32,
    pub spectral_flux: f32,
    pub transient_strength: f32,
    pub beat_strength: f32,
    pub low_energy_share: f32,
    pub mid_energy_share: f32,
    pub high_energy_share: f32,
    pub left_rms_dbfs: f32,
    pub right_rms_dbfs: f32,
    pub pitch_hz: f32,
    pub pitch_clarity: f32,
    pub chroma: [f32; 12],
    pub chroma_strength: f32,
    pub stereo_correlation: f32,

    // smoothed tier ––––––––––––––––––––––––––––––––––––––––––––––––

    pub spectral_centroid: f32,
    pub spectral_centroid_hz: f32,
    pub spectral_rolloff: f32,
    pub spectral_rolloff_hz: f32,
    pub spectral_flatness: f32,
    pub tempo_bpm: f32,
    pub pulse_regularity: f32,
    pub stereo_balance: f32,
    pub stereo_width: f32,

    // slow tier ––––––––––––––––––––––––––––––––––––––––––––––––––––

    pub dynamic_range_db: f32,
    pub energy_variation: f32,

    // confidence –––––––––––––––––––––––––––––––––––––––––––––––––––

    pub signal_confidence: f32,
    pub tempo_confidence: f32,
    pub stereo_confidence: f32,
}

impl Default for MeasuredFeatures {
    fn default() -> Self {
        Self {
            schema_version: MEASURED_SCHEMA_VERSION,
            seq: 0,
            timestamp_s: 0.0,
            sample_rate: 0,
            active: false,
            rms: 0.0,
            rms_dbfs: DB_FLOOR,
            peak_amplitude: 0.0,
            peak_dbfs: DB_FLOOR,
            crest_factor_db: 0.0,
            perceived_loudness_dbfs: DB_FLOOR,
            spectral_flux: 0.0,
            transient_strength: 0.0,
            beat_strength: 0.0,
            low_energy_share: 0.0,
            mid_energy_share: 0.0,
            high_energy_share: 0.0,
            left_rms_dbfs: DB_FLOOR,
            right_rms_dbfs: DB_FLOOR,
            pitch_hz: 0.0,
            pitch_clarity: 0.0,
            chroma: [0.0; 12],
            chroma_strength: 0.0,
            stereo_correlation: 0.0,
            spectral_centroid: 0.0,
            spectral_centroid_hz: 0.0,
            spectral_rolloff: 0.0,
            spectral_rolloff_hz: 0.0,
            spectral_flatness: 0.0,
            tempo_bpm: 0.0,
            pulse_regularity: 0.0,
            stereo_balance: 0.5,
            stereo_width: 0.0,
            dynamic_range_db: 0.0,
            energy_variation: 0.0,
            signal_confidence: 0.0,
            tempo_confidence: 0.0,
            stereo_confidence: 0.0,
        }
    }
}

fn clamp(v: f32, lo: f32, hi: f32) -> f32 {
    if v.is_finite() {
        v.clamp(lo, hi)
    } else {
        lo
    }
}

impl MeasuredFeatures {
    pub fn sanitise(mut self) -> Self {
        self.rms = clamp(self.rms, 0.0, 1.0);
        self.rms_dbfs = clamp(self.rms_dbfs, DB_FLOOR, 0.0);
        self.peak_amplitude = clamp(self.peak_amplitude, 0.0, 1.0);
        self.peak_dbfs = clamp(self.peak_dbfs, DB_FLOOR, 0.0);
        self.crest_factor_db = clamp(self.crest_factor_db, 0.0, 60.0);
        self.perceived_loudness_dbfs = clamp(self.perceived_loudness_dbfs, DB_FLOOR, 3.0);
        self.spectral_flux = clamp(self.spectral_flux, 0.0, 1.0);
        self.transient_strength = clamp(self.transient_strength, 0.0, 1.0);
        self.beat_strength = clamp(self.beat_strength, 0.0, 1.0);
        self.low_energy_share = clamp(self.low_energy_share, 0.0, 1.0);
        self.mid_energy_share = clamp(self.mid_energy_share, 0.0, 1.0);
        self.high_energy_share = clamp(self.high_energy_share, 0.0, 1.0);
        self.left_rms_dbfs = clamp(self.left_rms_dbfs, DB_FLOOR, 0.0);
        self.right_rms_dbfs = clamp(self.right_rms_dbfs, DB_FLOOR, 0.0);
        self.pitch_hz = clamp(self.pitch_hz, 0.0, 2000.0);
        self.pitch_clarity = clamp(self.pitch_clarity, 0.0, 1.0);
        for v in self.chroma.iter_mut() {
            *v = clamp(*v, 0.0, 1.0);
        }
        self.chroma_strength = clamp(self.chroma_strength, 0.0, 1.0);
        self.stereo_correlation = clamp(self.stereo_correlation, -1.0, 1.0);
        self.spectral_centroid = clamp(self.spectral_centroid, 0.0, 1.0);
        self.spectral_centroid_hz = clamp(self.spectral_centroid_hz, 0.0, 24_000.0);
        self.spectral_rolloff = clamp(self.spectral_rolloff, 0.0, 1.0);
        self.spectral_rolloff_hz = clamp(self.spectral_rolloff_hz, 0.0, 24_000.0);
        self.spectral_flatness = clamp(self.spectral_flatness, 0.0, 1.0);
        self.tempo_bpm = clamp(self.tempo_bpm, 0.0, 300.0);
        self.pulse_regularity = clamp(self.pulse_regularity, 0.0, 1.0);
        self.stereo_balance = clamp(self.stereo_balance, 0.0, 1.0);
        self.stereo_width = clamp(self.stereo_width, 0.0, 1.0);
        self.dynamic_range_db = clamp(self.dynamic_range_db, 0.0, 80.0);
        self.energy_variation = clamp(self.energy_variation, 0.0, 1.0);
        self.signal_confidence = clamp(self.signal_confidence, 0.0, 1.0);
        self.tempo_confidence = clamp(self.tempo_confidence, 0.0, 1.0);
        self.stereo_confidence = clamp(self.stereo_confidence, 0.0, 1.0);
        if !self.timestamp_s.is_finite() || self.timestamp_s < 0.0 {
            self.timestamp_s = 0.0;
        }
        self
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct FeatureSpec {
    pub id: &'static str,
    pub description: &'static str,
    pub unit: &'static str,
    pub min: f32,
    pub max: f32,
    pub update_rate: &'static str,
    pub confidence: &'static str,
    pub interpretation: &'static str,
}

#[allow(clippy::too_many_arguments)] // static table builder
const fn spec(
    id: &'static str,
    description: &'static str,
    unit: &'static str,
    min: f32,
    max: f32,
    update_rate: &'static str,
    confidence: &'static str,
    interpretation: &'static str,
) -> FeatureSpec {
    FeatureSpec {
        id,
        description,
        unit,
        min,
        max,
        update_rate,
        confidence,
        interpretation,
    }
}

pub static FEATURE_SCHEMA: &[FeatureSpec] = &[
    spec(
        "measured.rms",
        "Linear RMS of the mono-mix analysis window",
        "0..1 linear",
        0.0,
        1.0,
        "hop",
        "signal_confidence",
        "Overall signal magnitude before any perceptual weighting",
    ),
    spec(
        "measured.rms_dbfs",
        "RMS level relative to full scale",
        "dBFS",
        DB_FLOOR,
        0.0,
        "hop",
        "signal_confidence",
        "Energy meter; −80 is the silence floor sentinel",
    ),
    spec(
        "measured.peak_amplitude",
        "Largest absolute sample in the window (mono mix)",
        "0..1 linear",
        0.0,
        1.0,
        "hop",
        "signal_confidence",
        "Transient headroom against full scale",
    ),
    spec(
        "measured.peak_dbfs",
        "Peak level relative to full scale",
        "dBFS",
        DB_FLOOR,
        0.0,
        "hop",
        "signal_confidence",
        "Near 0 dBFS risks clipping in downstream chains",
    ),
    spec(
        "measured.crest_factor_db",
        "Peak-to-RMS ratio of the window",
        "dB",
        0.0,
        60.0,
        "hop",
        "signal_confidence",
        "High values mean spiky/transient material; low means steady",
    ),
    spec(
        "measured.perceived_loudness_dbfs",
        "A-weighted spectral loudness estimate, relative to full-scale sine (not BS.1770/LUFS)",
        "dBFS est.",
        DB_FLOOR,
        3.0,
        "smoothed",
        "signal_confidence",
        "Rough perceived level: equal-RMS highs read louder than lows",
    ),
    spec(
        "measured.spectral_centroid",
        "Centre of spectral magnitude, as a fraction of Nyquist",
        "0..1",
        0.0,
        1.0,
        "smoothed",
        "signal_confidence",
        "Contributes to perceived brightness; it is not brightness itself",
    ),
    spec(
        "measured.spectral_centroid_hz",
        "Spectral centroid in Hertz",
        "Hz",
        0.0,
        24_000.0,
        "smoothed",
        "signal_confidence",
        "Human-readable form of spectral_centroid",
    ),
    spec(
        "measured.spectral_rolloff",
        "Frequency below which 85% of spectral power lies, fraction of Nyquist",
        "0..1",
        0.0,
        1.0,
        "smoothed",
        "signal_confidence",
        "Spectral extent; low for bass-heavy, high for bright/noisy material",
    ),
    spec(
        "measured.spectral_rolloff_hz",
        "85% spectral roll-off frequency in Hertz",
        "Hz",
        0.0,
        24_000.0,
        "smoothed",
        "signal_confidence",
        "Human-readable form of spectral_rolloff",
    ),
    spec(
        "measured.spectral_flux",
        "Positive spectral change since the previous frame",
        "0..1",
        0.0,
        1.0,
        "smoothed",
        "signal_confidence",
        "How much is changing right now (new notes/noise raise it)",
    ),
    spec(
        "measured.spectral_flatness",
        "Geometric-to-arithmetic mean magnitude ratio",
        "0..1",
        0.0,
        1.0,
        "smoothed",
        "signal_confidence",
        "Near 1 is noise-like; near 0 is tonal",
    ),
    spec(
        "measured.low_energy_share",
        "Share of total log-band power in bands 0–3",
        "0..1",
        0.0,
        1.0,
        "hop",
        "signal_confidence",
        "Raw power distribution, not perceived bass strength",
    ),
    spec(
        "measured.mid_energy_share",
        "Share of total log-band power in bands 4–7",
        "0..1",
        0.0,
        1.0,
        "hop",
        "signal_confidence",
        "Raw power distribution across the middle bands",
    ),
    spec(
        "measured.high_energy_share",
        "Share of total log-band power in bands 8–11",
        "0..1",
        0.0,
        1.0,
        "hop",
        "signal_confidence",
        "Raw power distribution; wide top bands bias shares upward",
    ),
    spec(
        "measured.transient_strength",
        "Strongest band onset scaled by window crest",
        "0..1",
        0.0,
        1.0,
        "smoothed",
        "signal_confidence",
        "Short-lived attacks (kicks, clicks, plucks) spike this",
    ),
    spec(
        "measured.beat_strength",
        "Decaying impulse on detected bass beats",
        "0..1",
        0.0,
        1.0,
        "hop",
        "signal_confidence",
        "Beat currently ringing; pairs with tempo_confidence",
    ),
    spec(
        "measured.tempo_bpm",
        "Tempo estimated from recent beat intervals; 0 = unknown",
        "BPM",
        0.0,
        300.0,
        "smoothed",
        "tempo_confidence",
        "An estimate from a short interval history — trust it with its confidence",
    ),
    spec(
        "measured.pulse_regularity",
        "Regularity of recent beat intervals",
        "0..1",
        0.0,
        1.0,
        "smoothed",
        "tempo_confidence",
        "Near 1 for a locked groove, near 0 for rubato/free timing",
    ),
    spec(
        "measured.stereo_balance",
        "Left/right energy balance, 0.5 = centre",
        "0..1",
        0.0,
        1.0,
        "smoothed",
        "stereo_confidence",
        "Where the mix sits; needs a real stereo source",
    ),
    spec(
        "measured.stereo_correlation",
        "Pearson correlation of L/R samples in the window; 0 when a side is silent",
        "−1..1",
        -1.0,
        1.0,
        "hop",
        "stereo_confidence",
        "1 = identical channels, 0 = unrelated, −1 = phase-inverted",
    ),
    spec(
        "measured.stereo_width",
        "Stereo width derived from correlation",
        "0..1",
        0.0,
        1.0,
        "smoothed",
        "stereo_confidence",
        "0 mono-like, 1 very wide/anti-phase",
    ),
    spec(
        "measured.pitch_hz",
        "Estimated fundamental frequency (FFT autocorrelation, 50-1000 Hz); 0 = none detected",
        "Hz",
        0.0,
        2000.0,
        "slow",
        "pitch_clarity",
        "Dominant monophonic periodicity; polyphony reports the strongest only",
    ),
    spec(
        "measured.pitch_clarity",
        "Autocorrelation peak ratio behind pitch_hz",
        "0..1",
        0.0,
        1.0,
        "slow",
        "pitch_clarity",
        "Below ~0.45 pitch is gated to 0; noise low, steady tones high",
    ),
    spec(
        "measured.chroma",
        "Pitch-class energies C..B from FFT magnitudes (50 Hz-4 kHz), max-normalised",
        "0..1 x12",
        0.0,
        1.0,
        "hop",
        "pitch_clarity",
        "Tonal content distribution; input to key estimation in the perception layer",
    ),
    spec(
        "measured.chroma_strength",
        "Tonal concentration (pitch clarity at measurement time)",
        "0..1",
        0.0,
        1.0,
        "slow",
        "pitch_clarity",
        "High for steady tonal material, low for noise/silence",
    ),
    spec(
        "measured.left_rms_dbfs",
        "Left channel RMS level",
        "dBFS",
        DB_FLOOR,
        0.0,
        "hop",
        "signal_confidence",
        "Per-side energy before balance is computed",
    ),
    spec(
        "measured.right_rms_dbfs",
        "Right channel RMS level",
        "dBFS",
        DB_FLOOR,
        0.0,
        "hop",
        "signal_confidence",
        "Per-side energy before balance is computed",
    ),
    spec(
        "measured.dynamic_range_db",
        "90th−10th percentile of window RMS over the rolling ~6 s history",
        "dB",
        0.0,
        80.0,
        "slow",
        "signal_confidence",
        "How much levels have been moving lately; 0 until enough history",
    ),
    spec(
        "measured.energy_variation",
        "Std. deviation of window RMS (dB) over the rolling history, /12 dB",
        "0..1",
        0.0,
        1.0,
        "slow",
        "signal_confidence",
        "Steady passages score low; builds/drops score high",
    ),
    spec(
        "measured.signal_confidence",
        "Reliability of level-derived fields from absolute level",
        "0..1",
        0.0,
        1.0,
        "hop",
        "signal_confidence",
        "Gate for trusting the other measurements at low levels",
    ),
    spec(
        "measured.tempo_confidence",
        "Tempo reliability from regularity × supporting intervals",
        "0..1",
        0.0,
        1.0,
        "smoothed",
        "tempo_confidence",
        "Display beside tempo_bpm; 0 when tempo is unknown",
    ),
    spec(
        "measured.stereo_confidence",
        "Whether stereo fields are defined (signal present)",
        "0..1",
        0.0,
        1.0,
        "hop",
        "stereo_confidence",
        "0 for silence, where correlation/balance are meaningless",
    ),
];
