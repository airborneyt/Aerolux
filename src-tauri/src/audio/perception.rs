//! src-tauri/src/audio/perception.rs
//! musical perception: temporal interpretation over the measurement, + replaceable encoder interface

use std::collections::VecDeque;
use std::f32::consts::PI;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

use super::analyser::{AudioFeatures, Fft};
use super::measured::MeasuredFeatures;

pub const PERCEPTION_SCHEMA_VERSION: u32 = 1;
pub const PERCEPTION_TICK_S: f32 = 0.25;
pub const ENCODER_TICKS: usize = 4;
pub const HISTORY_TICKS: usize = 240;
pub const LONG_TICKS: usize = 40;

// encoder interface ––––––––––––––––––––––––––––––––––––––––––––––––

#[derive(Clone, Debug, PartialEq)]
pub struct AudioWindow {
    pub sample_rate: u32,
    pub samples: Vec<f32>,
    pub timestamp_s: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Embedding {
    pub model_id: String,
    pub values: Vec<f32>,
}

pub trait PerceptionEncoder: Send + Sync {
    fn id(&self) -> &str;
    fn target_sample_rate(&self) -> u32;
    fn window_seconds(&self) -> f32;
    fn encode(&self, window: &AudioWindow) -> Option<Embedding>;
}

#[derive(Debug)]
pub struct SampleRing {
    buf: Vec<f32>,
    write: usize,
    filled: usize,
    total: u64,
    sample_rate: u32,
}

impl SampleRing {
    pub fn new() -> Self {
        Self {
            buf: Vec::new(),
            write: 0,
            filled: 0,
            total: 0,
            sample_rate: 0,
        }
    }

    pub fn ensure_rate(&mut self, sample_rate: u32) {
        if sample_rate == 0 || sample_rate == self.sample_rate {
            return;
        }
        self.sample_rate = sample_rate;
        self.buf = vec![0.0; (sample_rate as usize * 4).max(1)];
        self.write = 0;
        self.filled = 0;
        self.total = 0;
    }

    pub fn clear(&mut self) {
        self.write = 0;
        self.filled = 0;
        self.total = 0;
        for v in self.buf.iter_mut() {
            *v = 0.0;
        }
    }

    pub fn push_slice(&mut self, samples: &[f32]) {
        if self.buf.is_empty() {
            return;
        }
        let cap = self.buf.len();
        for &s in samples {
            let v = if s.is_finite() {
                s.clamp(-1.0, 1.0)
            } else {
                0.0
            };
            self.buf[self.write] = v;
            self.write = (self.write + 1) % cap;
            self.filled = (self.filled + 1).min(cap);
            self.total += 1;
        }
    }

    pub fn snapshot_mono(&self, seconds: f32) -> Option<AudioWindow> {
        if self.sample_rate == 0 || self.buf.is_empty() {
            return None;
        }
        let want = ((seconds.max(0.5) * self.sample_rate as f32) as usize).min(self.filled);
        if want < (self.sample_rate as usize) / 2 {
            return None;
        }
        let cap = self.buf.len();
        let start = (self.write + cap - want) % cap;
        let mut mono = Vec::with_capacity(want);
        for i in 0..want {
            mono.push(self.buf[(start + i) % cap]);
        }
        Some(AudioWindow {
            sample_rate: self.sample_rate,
            timestamp_s: (self.total - want as u64) as f64 / self.sample_rate as f64,
            samples: mono,
        })
    }
}

pub fn resample_window(window: AudioWindow, target_rate: u32) -> AudioWindow {
    if target_rate == 0 || target_rate == window.sample_rate {
        return window;
    }
    let samples = resample_linear(&window.samples, window.sample_rate, target_rate);
    AudioWindow {
        sample_rate: target_rate,
        samples,
        timestamp_s: window.timestamp_s,
    }
}

fn resample_linear(input: &[f32], from: u32, to: u32) -> Vec<f32> {
    if input.is_empty() || from == 0 || to == 0 {
        return Vec::new();
    }
    let out_len = ((input.len() as u64 * to as u64) / from as u64) as usize;
    let mut out = Vec::with_capacity(out_len);
    for i in 0..out_len {
        let pos = i as f64 * from as f64 / to as f64;
        let lo = pos.floor() as usize;
        let frac = (pos - lo as f64) as f32;
        let a = input[lo.min(input.len() - 1)];
        let b = input[(lo + 1).min(input.len() - 1)];
        out.push(a + (b - a) * frac);
    }
    out
}

struct MelScratch {
    fft: Fft,
    window: Vec<f32>,
    re: Vec<f32>,
    im: Vec<f32>,
}
pub struct DspMelEncoder {
    scratch: Mutex<MelScratch>,
    gains: Mutex<[f32; DSP_MEL_BANDS]>,
}

pub const DSP_MEL_BANDS: usize = 32;
pub const DSP_EMBEDDING_DIM: usize = DSP_MEL_BANDS * 2;

impl Default for DspMelEncoder {
    fn default() -> Self {
        Self::new()
    }
}

impl DspMelEncoder {
    pub fn new() -> Self {
        let n = 1024usize;
        let window = (0..n)
            .map(|i| 0.5 - 0.5 * (2.0 * PI * i as f32 / (n - 1) as f32).cos())
            .collect::<Vec<f32>>();
        Self {
            scratch: Mutex::new(MelScratch {
                fft: Fft::new(n),
                re: vec![0.0; n],
                im: vec![0.0; n],
                window,
            }),
            gains: Mutex::new([1.0; DSP_MEL_BANDS]),
        }
    }

    pub fn set_gains(&self, gains: [f32; DSP_MEL_BANDS]) {
        if let Ok(mut g) = self.gains.lock() {
            *g = gains;
        }
    }
}

fn hz_to_mel(f: f32) -> f32 {
    2595.0 * (1.0 + f / 700.0).log10()
}

impl PerceptionEncoder for DspMelEncoder {
    fn id(&self) -> &'static str {
        "dsp-mel-1"
    }
    fn target_sample_rate(&self) -> u32 {
        22_050
    }
    fn window_seconds(&self) -> f32 {
        3.0
    }

    fn encode(&self, window: &AudioWindow) -> Option<Embedding> {
        let sr = window.sample_rate as f32;
        if sr <= 0.0 || window.samples.len() < 1024 {
            return None;
        }
        let n = 1024usize;
        let hop = 512usize;
        let mel_lo = hz_to_mel(20.0);
        let mel_hi = hz_to_mel((sr * 0.5).min(16_000.0));
        let points: Vec<f32> = (0..=DSP_MEL_BANDS + 1)
            .map(|i| mel_lo + (mel_hi - mel_lo) * i as f32 / (DSP_MEL_BANDS + 1) as f32)
            .collect();

        let gains = self
            .gains
            .lock()
            .map(|g| *g)
            .unwrap_or([1.0; DSP_MEL_BANDS]);
        let mut scratch = self.scratch.lock().ok()?;
        let MelScratch {
            fft,
            window: win,
            re,
            im,
        } = &mut *scratch;
        let mut sums = [0.0f32; DSP_MEL_BANDS];
        let mut sums_sq = [0.0f32; DSP_MEL_BANDS];
        let mut frames = 0usize;
        let mut energies = [0.0f32; DSP_MEL_BANDS];

        let mut start = 0usize;
        while start + n <= window.samples.len() {
            for i in 0..n {
                let x = window.samples[start + i];
                re[i] = (if x.is_finite() { x } else { 0.0 }) * win[i];
                im[i] = 0.0;
            }
            fft.forward(re, im);
            energies.iter_mut().for_each(|e| *e = 0.0);
            let mut band = 0usize;
            for k in 1..n / 2 {
                let freq = k as f32 * sr / n as f32;
                let mel = hz_to_mel(freq);
                while band + 1 < points.len() - 1 && mel >= points[band + 1] {
                    band += 1;
                }
                let power = re[k] * re[k] + im[k] * im[k];
                for b in band..=(band + 1).min(DSP_MEL_BANDS - 1) {
                    let lo = points[b];
                    let mid = points[b + 1];
                    let hi = points[b + 2];
                    let w = if mel <= mid {
                        if mid > lo {
                            ((mel - lo) / (mid - lo)).clamp(0.0, 1.0)
                        } else {
                            0.0
                        }
                    } else if hi > mid {
                        ((hi - mel) / (hi - mid)).clamp(0.0, 1.0)
                    } else {
                        0.0
                    };
                    energies[b] += power * w;
                }
            }
            for b in 0..DSP_MEL_BANDS {
                let log_e = (energies[b] * gains[b] + 1e-9).ln();
                sums[b] += log_e;
                sums_sq[b] += log_e * log_e;
            }
            frames += 1;
            start += hop;
        }
        if frames == 0 {
            return None;
        }
        let mut values = Vec::with_capacity(DSP_EMBEDDING_DIM);
        for b in 0..DSP_MEL_BANDS {
            let mean = sums[b] / frames as f32;
            let var = (sums_sq[b] / frames as f32 - mean * mean).max(0.0);
            values.push(((mean + 9.0) / 10.0).clamp(0.0, 1.0));
            values.push((var.sqrt() / 3.0).clamp(0.0, 1.0));
        }
        Some(Embedding {
            model_id: self.id().to_string(),
            values,
        })
    }
}

// temporal perception engine –––––––––––––––––––––––––––––––––––––––

#[derive(Clone, Copy, Debug)]
struct HistoryPoint {
    rms_dbfs: f32,
    transient: f32,
    transition: f32,
    chroma: [f32; 12],
}

const KEY_PROFILE_MAJOR: [f32; 12] = [
    6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88,
];
const KEY_PROFILE_MINOR: [f32; 12] = [
    6.33, 2.68, 3.52, 5.38, 2.34, 3.53, 2.54, 4.38, 2.69, 3.34, 2.37, 2.88,
];
const KEY_ROOTS: [&str; 12] = [
    "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B",
];

fn pearson(a: &[f32; 12], b: &[f32; 12]) -> f32 {
    let ma = a.iter().sum::<f32>() / 12.0;
    let mb = b.iter().sum::<f32>() / 12.0;
    let (mut num, mut da, mut db) = (0.0f32, 0.0f32, 0.0f32);
    for i in 0..12 {
        let (x, y) = (a[i] - ma, b[i] - mb);
        num += x * y;
        da += x * x;
        db += y * y;
    }
    if da <= 1e-12 || db <= 1e-12 {
        return 0.0;
    }
    (num / (da.sqrt() * db.sqrt())).clamp(-1.0, 1.0)
}

fn estimate_key(history: &VecDeque<HistoryPoint>) -> (String, f32) {
    if history.len() < 20 {
        return ("unknown".to_string(), 0.0);
    }
    let skip = history.len().saturating_sub(LONG_TICKS);
    let mut mean = [0.0f32; 12];
    let mut count = 0usize;
    for p in history.iter().skip(skip) {
        for i in 0..12 {
            mean[i] += p.chroma[i];
        }
        count += 1;
    }
    if count == 0 || mean.iter().copied().fold(0.0f32, f32::max) < 1e-6 {
        return ("unknown".to_string(), 0.0);
    }
    let mut best: Option<(usize, bool, f32)> = None; // (root, is_major, corr)
    for root in 0..12 {
        for (is_major, profile) in [(true, &KEY_PROFILE_MAJOR), (false, &KEY_PROFILE_MINOR)] {
            let rotated: [f32; 12] = std::array::from_fn(|i| profile[(i + 12 - root) % 12]);
            let corr = pearson(&mean, &rotated);
            if best.map(|(_, _, c)| corr > c).unwrap_or(true) {
                best = Some((root, is_major, corr));
            }
        }
    }
    let (root, is_major, corr) = best.expect("12 roots × 2 modes");
    let coverage = (count as f32 / LONG_TICKS as f32).clamp(0.0, 1.0);
    let confidence = clamp01((corr - 0.45) * 1.6) * coverage;
    if confidence < 0.12 {
        return ("unknown".to_string(), confidence);
    }
    (
        format!(
            "{} {}",
            KEY_ROOTS[root],
            if is_major { "major" } else { "minor" }
        ),
        confidence,
    )
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PerceptionState {
    pub schema_version: u32,
    pub seq: u64,
    pub timestamp_s: f64,
    pub active: bool,
    pub encoder_id: String,
    pub embedding_dim: usize,

    pub warmth: f32,
    pub brightness: f32,
    pub softness: f32,
    pub roughness: f32,
    pub airiness: f32,
    pub harmonic_richness: f32,
    pub sonic_thickness: f32,
    pub punch: f32,
    pub attack: f32,
    pub decay: f32,
    pub rhythmic_complexity: f32,
    pub spectral_complexity: f32,
    pub layering: f32,
    pub perceived_density: f32,
    pub dynamic_intensity: f32,
    pub tension: f32,
    pub spaciousness: f32,

    pub atmosphere_calm: f32,
    pub atmosphere_energetic: f32,
    pub atmosphere_tense: f32,
    pub atmosphere_warm: f32,

    pub confidence: f32,
    pub temporal_confidence: f32,
    pub atmosphere_confidence: f32,
    pub key_name: String,
    pub key_confidence: f32,
}

impl Default for PerceptionState {
    fn default() -> Self {
        Self {
            schema_version: PERCEPTION_SCHEMA_VERSION,
            seq: 0,
            timestamp_s: 0.0,
            active: false,
            encoder_id: String::new(),
            embedding_dim: 0,
            warmth: 0.0,
            brightness: 0.0,
            softness: 0.0,
            roughness: 0.0,
            airiness: 0.0,
            harmonic_richness: 0.0,
            sonic_thickness: 0.0,
            punch: 0.0,
            attack: 0.0,
            decay: 0.0,
            rhythmic_complexity: 0.0,
            spectral_complexity: 0.0,
            layering: 0.0,
            perceived_density: 0.0,
            dynamic_intensity: 0.0,
            tension: 0.0,
            spaciousness: 0.0,
            atmosphere_calm: 0.0,
            atmosphere_energetic: 0.0,
            atmosphere_tense: 0.0,
            atmosphere_warm: 0.0,
            confidence: 0.0,
            temporal_confidence: 0.0,
            atmosphere_confidence: 0.0,
            key_name: "unknown".to_string(),
            key_confidence: 0.0,
        }
    }
}

fn clamp01(v: f32) -> f32 {
    if v.is_finite() {
        v.clamp(0.0, 1.0)
    } else {
        0.0
    }
}

fn ema(cur: f32, target: f32, tau_s: f32, dt_s: f32) -> f32 {
    let a = 1.0 - (-dt_s.max(0.0) / tau_s.max(1e-4)).exp();
    cur + (target - cur) * a
}

#[derive(Clone, Copy, Debug)]
struct ShortAgg {
    centroid: f32,
    rolloff: f32,
    flatness: f32,
    flux: f32,
    density: f32,
    warmth_f: f32,
    spread: f32,
    transient: f32,
    crest_norm: f32,
    loudness_norm: f32,
    echo: f32,
    width: f32,
    corr_abs: f32,
    high_share: f32,
    layering: f32,
    pulse: f32,
    range_f: f32,
}

impl ShortAgg {
    fn from_first(f: &AudioFeatures, m: &MeasuredFeatures) -> Self {
        Self {
            centroid: f.centroid,
            rolloff: m.spectral_rolloff,
            flatness: f.flatness,
            flux: f.flux,
            density: f.density,
            warmth_f: f.warmth,
            spread: f.spread,
            transient: m.transient_strength,
            crest_norm: clamp01(m.crest_factor_db / 24.0),
            loudness_norm: clamp01((m.perceived_loudness_dbfs + 70.0) / 65.0),
            echo: f.echo,
            width: f.width,
            corr_abs: m.stereo_correlation.abs(),
            high_share: m.high_energy_share,
            layering: layering_instant(f),
            pulse: f.pulse,
            range_f: f.range,
        }
    }

    fn advance(&mut self, f: &AudioFeatures, m: &MeasuredFeatures, dt: f32) {
        let t = 0.9;
        self.centroid = ema(self.centroid, f.centroid, t, dt);
        self.rolloff = ema(self.rolloff, m.spectral_rolloff, t, dt);
        self.flatness = ema(self.flatness, f.flatness, t, dt);
        self.flux = ema(self.flux, f.flux, t, dt);
        self.density = ema(self.density, f.density, t, dt);
        self.warmth_f = ema(self.warmth_f, f.warmth, t, dt);
        self.spread = ema(self.spread, f.spread, t, dt);
        self.transient = ema(self.transient, m.transient_strength, t, dt);
        self.crest_norm = ema(self.crest_norm, clamp01(m.crest_factor_db / 24.0), t, dt);
        self.loudness_norm = ema(
            self.loudness_norm,
            clamp01((m.perceived_loudness_dbfs + 70.0) / 65.0),
            t,
            dt,
        );
        self.echo = ema(self.echo, f.echo, t, dt);
        self.width = ema(self.width, f.width, t, dt);
        self.corr_abs = ema(self.corr_abs, m.stereo_correlation.abs(), t, dt);
        self.high_share = ema(self.high_share, m.high_energy_share, t, dt);
        self.layering = ema(self.layering, layering_instant(f), t, dt);
        self.pulse = ema(self.pulse, f.pulse, t, dt);
        self.range_f = ema(self.range_f, f.range, t, dt);
    }
}

fn layering_instant(f: &AudioFeatures) -> f32 {
    [f.bass, f.drums, f.vocals, f.mid, f.treble]
        .iter()
        .filter(|v| **v > 0.25)
        .count() as f32
        / 5.0
}

pub struct PerceptionEngine {
    state: PerceptionState,
    short: Option<ShortAgg>,
    history: VecDeque<HistoryPoint>,
    last_measured_seq: u64,
    has_measured: bool,
}

impl Default for PerceptionEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl PerceptionEngine {
    pub fn new() -> Self {
        Self {
            state: PerceptionState::default(),
            short: None,
            history: VecDeque::with_capacity(HISTORY_TICKS),
            last_measured_seq: 0,
            has_measured: false,
        }
    }

    pub fn state(&self) -> &PerceptionState {
        &self.state
    }

    pub fn update(
        &mut self,
        features: &AudioFeatures,
        measured: &MeasuredFeatures,
        embedding: Option<&Embedding>,
        dt_s: f32,
    ) {
        if self.has_measured && measured.seq == self.last_measured_seq {
            return;
        }
        self.has_measured = true;
        self.last_measured_seq = measured.seq;
        let dt = dt_s.clamp(0.02, 1.0);

        match &mut self.short {
            None => self.short = Some(ShortAgg::from_first(features, measured)),
            Some(s) => s.advance(features, measured, dt),
        }
        let s = self.short.expect("just initialised");

        self.history.push_back(HistoryPoint {
            rms_dbfs: measured.rms_dbfs,
            transient: measured.transient_strength,
            transition: features.transition,
            chroma: measured.chroma,
        });
        if self.history.len() > HISTORY_TICKS {
            self.history.pop_front();
        }

        let long_len = self.history.len().min(LONG_TICKS);
        let (trend, hit_rate, rms_std, trans_mean) = if long_len >= 8 {
            let skip = self.history.len() - long_len;
            let win: Vec<&HistoryPoint> = self.history.iter().skip(skip).collect();
            let half = win.len() / 2;
            let mean = |pts: &[&HistoryPoint]| {
                pts.iter().map(|p| p.rms_dbfs).sum::<f32>() / pts.len().max(1) as f32
            };
            let first = mean(&win[..half]);
            let second = mean(&win[half..]);
            let trend = ((second - first) / 12.0).clamp(-1.0, 1.0);
            let hits = win.iter().filter(|p| p.transient > 0.35).count() as f32 / win.len() as f32;
            let all_mean = mean(&win);
            let var = win
                .iter()
                .map(|p| (p.rms_dbfs - all_mean).powi(2))
                .sum::<f32>()
                / win.len() as f32;
            let trans_mean = win.iter().map(|p| p.transition).sum::<f32>() / win.len() as f32;
            (trend, hits, var.sqrt(), trans_mean)
        } else {
            (0.0, 0.0, 0.0, 0.0)
        };

        let (key_name, key_confidence) = estimate_key(&self.history);

        // characteristic targets –––––––––––––––––––––––––––––––––––
        let share_sum = measured.low_energy_share + measured.high_energy_share;
        let warmth_shares = if share_sum > 0.02 {
            measured.low_energy_share / share_sum
        } else {
            s.warmth_f
        };
        let warmth_t = clamp01(0.5 * s.warmth_f + 0.5 * warmth_shares);
        let brightness_t = clamp01(0.7 * s.centroid + 0.3 * s.rolloff);
        let softness_t = clamp01(0.55 * (1.0 - s.transient) + 0.45 * (1.0 - s.crest_norm));
        let roughness_t = clamp01(0.35 * s.spread + 0.35 * s.flux + 0.30 * s.flatness);
        let airiness_t = clamp01(0.55 * s.rolloff + 0.45 * s.high_share);
        let harmonic_t =
            clamp01(0.65 * (1.0 - s.flatness) + 0.20 * s.density + 0.15 * (1.0 - s.flux));
        let thickness_t = clamp01(
            0.40 * s.density
                + 0.30 * (measured.low_energy_share + measured.mid_energy_share)
                + 0.30 * s.loudness_norm,
        );
        let punch_imm = clamp01(
            0.45 * measured.transient_strength
                + 0.35 * clamp01(measured.crest_factor_db / 24.0)
                + 0.20 * features.punch,
        );
        let attack_t = clamp01(
            0.8 * measured.transient_strength + 0.2 * clamp01(measured.crest_factor_db / 24.0),
        );
        let decay_t = clamp01(0.55 * (1.0 - s.transient) + 0.45 * s.echo);
        let rhythmic_t =
            clamp01(0.30 * s.flux + 0.30 * (1.0 - s.pulse) + 0.40 * clamp01(hit_rate * 3.0));
        let spectral_cx_t = clamp01(0.40 * s.flatness + 0.30 * s.spread + 0.30 * s.density);
        let dynamic_t = clamp01(
            0.60 * s.loudness_norm
                + 0.20 * measured.energy_variation
                + 0.20 * clamp01(measured.dynamic_range_db / 40.0),
        );
        let tension_t = clamp01(
            0.40 * (trend * 0.5 + 0.5) * (if trend > 0.0 { 1.0 } else { 0.4 })
                + 0.25 * s.flux
                + 0.35 * ((s.range_f - 0.5).abs() * 2.0)
                + 0.15 * trans_mean,
        );
        let spacious_t = clamp01(0.55 * s.width + 0.30 * s.echo + 0.15 * (1.0 - s.corr_abs));

        let calm_t =
            clamp01((0.6 * softness_t + 0.4 * (1.0 - dynamic_t)) * (1.0 - 0.5 * tension_t));
        let energetic_t = clamp01(0.45 * dynamic_t + 0.30 * punch_imm + 0.25 * rhythmic_t);
        let tense_t = tension_t;
        let warm_atm_t = clamp01(0.7 * warmth_t + 0.3 * (1.0 - brightness_t));

        // confidence: level, coverage, stability –––––––––––––––––––

        let coverage = clamp01(self.history.len() as f32 / LONG_TICKS as f32);
        let stability = if self.history.len() >= LONG_TICKS / 2 {
            clamp01(1.0 - rms_std / 12.0)
        } else {
            0.3
        };
        let signal = measured.signal_confidence;
        let confidence = clamp01(signal * (0.35 + 0.65 * coverage) * (0.5 + 0.5 * stability));
        let temporal_confidence = clamp01(signal * coverage * (0.4 + 0.6 * stability));
        let atmosphere_confidence = clamp01(confidence * 0.6);

        // output smoothing: fast for events and slow for context –––

        let gate = if measured.active { 1.0 } else { 0.0 };
        let st = &mut self.state;
        let (fast, slow, ctx) = (0.30f32, 1.1f32, 1.6f32);
        st.warmth = ema(st.warmth, warmth_t * gate, slow, dt);
        st.brightness = ema(st.brightness, brightness_t * gate, slow, dt);
        st.softness = ema(st.softness, softness_t * gate, slow, dt);
        st.roughness = ema(st.roughness, roughness_t * gate, slow, dt);
        st.airiness = ema(st.airiness, airiness_t * gate, slow, dt);
        st.harmonic_richness = ema(st.harmonic_richness, harmonic_t * gate, slow, dt);
        st.sonic_thickness = ema(st.sonic_thickness, thickness_t * gate, slow, dt);
        st.punch = ema(st.punch, punch_imm * gate, fast, dt);
        st.attack = ema(st.attack, attack_t * gate, fast, dt);
        st.decay = ema(st.decay, decay_t * gate, slow, dt);
        st.rhythmic_complexity = ema(st.rhythmic_complexity, rhythmic_t * gate, slow, dt);
        st.spectral_complexity = ema(st.spectral_complexity, spectral_cx_t * gate, slow, dt);
        st.layering = ema(st.layering, s.layering * gate, slow, dt);
        st.perceived_density = ema(st.perceived_density, s.density * gate, slow, dt);
        st.dynamic_intensity = ema(st.dynamic_intensity, dynamic_t * gate, slow, dt);
        st.tension = ema(st.tension, tension_t * gate, ctx, dt);
        st.spaciousness = ema(st.spaciousness, spacious_t * gate, slow, dt);
        st.atmosphere_calm = ema(st.atmosphere_calm, calm_t * gate, ctx, dt);
        st.atmosphere_energetic = ema(st.atmosphere_energetic, energetic_t * gate, ctx, dt);
        st.atmosphere_tense = ema(st.atmosphere_tense, tense_t * gate, ctx, dt);
        st.atmosphere_warm = ema(st.atmosphere_warm, warm_atm_t * gate, ctx, dt);

        st.confidence = confidence;
        st.temporal_confidence = temporal_confidence;
        st.atmosphere_confidence = atmosphere_confidence;
        st.key_name = key_name;
        st.key_confidence = key_confidence;
        st.seq += 1;
        st.timestamp_s = measured.timestamp_s;
        st.active = measured.active;
        if let Some(e) = embedding {
            st.encoder_id = e.model_id.clone();
            st.embedding_dim = e.values.len();
        }
        st.schema_version = PERCEPTION_SCHEMA_VERSION;
    }
}
