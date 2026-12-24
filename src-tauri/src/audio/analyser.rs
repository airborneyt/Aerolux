//! src-tauri/src/audio/analyser.rs
//! audio analysis for the shared Aerolux Audio Acquisition Service

use std::collections::VecDeque;
use std::f32::consts::PI;

use serde::{Deserialize, Serialize};

use super::measured::{MeasuredFeatures, DB_FLOOR, DYNAMIC_HISTORY_FRAMES, SLOW_TIER_FRAMES};

pub const WINDOW: usize = 1024;
pub const HOP: usize = WINDOW / 2;
pub const BANDS: usize = 12;
pub const ELEMENTS: usize = 5;
const BAND_LOW_HZ: f32 = 40.0;
const BAND_HIGH_HZ: f32 = 16_000.0;
const BEAT_HISTORY: usize = 43;
const STAT_TAU_S: f32 = 1.4;
const ONSET_TAU_S: f32 = 0.20;
const SWELL_TAU_S: f32 = 2.2;
const SECTION_TAU_S: f32 = 7.0;
const SECTION_ENV_TAU_S: f32 = 0.9;
const INTERVAL_HISTORY: usize = 8;
const HPSS_FRAMES: usize = 9;
const PERC_HALF: usize = 3;
const ECHO_MAX_S: f32 = 2.2;
const ECHO_MIN_S: f32 = 0.28;
const ECHO_BASE_S: f32 = 0.12;
const ECHO_FRAMES: usize = 256;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct AudioFeatures {
    pub level: f32,
    pub bass: f32,
    pub mid: f32,
    pub treble: f32,
    pub drums: f32,
    pub vocals: f32,
    pub beat: f32,
    pub centroid: f32,
    pub active: bool,
    pub bands: [f32; BANDS],
    pub onsets: [f32; BANDS],
    pub flux: f32,
    pub flatness: f32,
    pub spread: f32,
    pub tempo: f32,
    pub pulse: f32,
    pub warmth: f32,
    pub density: f32,
    pub swell: f32,
    pub punch: f32,
    pub pan: f32,
    pub width: f32,
    pub echo: f32,
    pub transition: f32,
    pub range: f32,
}

impl Default for AudioFeatures {
    fn default() -> Self {
        Self {
            level: 0.0,
            bass: 0.0,
            mid: 0.0,
            treble: 0.0,
            drums: 0.0,
            vocals: 0.0,
            beat: 0.0,
            centroid: 0.0,
            active: false,
            bands: [0.0; BANDS],
            onsets: [0.0; BANDS],
            flux: 0.0,
            flatness: 0.0,
            spread: 0.0,
            tempo: 0.0,
            pulse: 0.0,
            warmth: 0.5,
            density: 0.0,
            swell: 0.0,
            punch: 0.0,
            pan: 0.5,
            width: 0.0,
            echo: 0.0,
            transition: 0.0,
            range: 0.5,
        }
    }
}

impl AudioFeatures {
    pub fn sanitise(mut self) -> Self {
        fn c(v: f32) -> f32 {
            if v.is_finite() {
                v.clamp(0.0, 1.0)
            } else {
                0.0
            }
        }
        self.level = c(self.level);
        self.bass = c(self.bass);
        self.mid = c(self.mid);
        self.treble = c(self.treble);
        self.drums = c(self.drums);
        self.vocals = c(self.vocals);
        self.beat = c(self.beat);
        self.centroid = c(self.centroid);
        for v in self.bands.iter_mut() {
            *v = c(*v);
        }
        for v in self.onsets.iter_mut() {
            *v = c(*v);
        }
        self.flux = c(self.flux);
        self.flatness = c(self.flatness);
        self.spread = c(self.spread);
        self.tempo = c(self.tempo);
        self.pulse = c(self.pulse);
        self.warmth = c(self.warmth);
        self.density = c(self.density);
        self.swell = c(self.swell);
        self.punch = c(self.punch);
        self.pan = c(self.pan);
        self.width = c(self.width);
        self.echo = c(self.echo);
        self.transition = c(self.transition);
        self.range = c(self.range);
        self
    }
}

fn clamp01(v: f32) -> f32 {
    if v.is_finite() {
        v.clamp(0.0, 1.0)
    } else {
        0.0
    }
}

fn dbfs(lin: f32) -> f32 {
    if !lin.is_finite() || lin <= 0.0 {
        DB_FLOOR
    } else {
        (20.0 * lin.log10()).clamp(DB_FLOOR, 0.0)
    }
}

fn a_weight_response(f: f32) -> f32 {
    if !f.is_finite() || f <= 0.0 {
        return 0.0;
    }
    let f2 = f * f;
    let num = 1.2588966 * 12194.217f32.powi(2) * f2 * f2;
    let den = (f2 + 20.598_997f32.powi(2))
        * ((f2 + 107.652_65f32.powi(2)) * (f2 + 737.862_23f32.powi(2))).sqrt()
        * (f2 + 12194.217f32.powi(2));
    (num / den).clamp(0.0, 4.0)
}

fn percentile(sorted: &[f32], p: f32) -> f32 {
    if sorted.is_empty() {
        return 0.0;
    }
    let idx = ((p.clamp(0.0, 1.0) * (sorted.len() - 1) as f32).round()) as usize;
    sorted[idx]
}

pub struct Fft {
    n: usize,
    bitrev: Vec<usize>,
    twiddle: Vec<(f32, f32)>,
}

impl Fft {
    pub fn new(n: usize) -> Self {
        assert!(n.is_power_of_two(), "FFT size must be a power of two");
        let bits = n.trailing_zeros();
        let bitrev = (0..n)
            .map(|i| i.reverse_bits() >> (usize::BITS - bits))
            .collect::<Vec<usize>>();
        let twiddle = (0..n / 2)
            .map(|k| {
                let a = -2.0 * PI * k as f32 / n as f32;
                (a.cos(), a.sin())
            })
            .collect();
        Self { n, bitrev, twiddle }
    }

    pub fn forward(&self, re: &mut [f32], im: &mut [f32]) {
        debug_assert_eq!(re.len(), self.n);
        debug_assert_eq!(im.len(), self.n);

        for (i, &j) in self.bitrev.iter().enumerate() {
            if j > i {
                re.swap(i, j);
                im.swap(i, j);
            }
        }

        let mut len = 2;
        while len <= self.n {
            let half = len / 2;
            let step = self.n / len;
            let mut start = 0;
            while start < self.n {
                for k in 0..half {
                    let (wr, wi) = self.twiddle[k * step];
                    let i = start + k;
                    let j = i + half;
                    let xr = re[j] * wr - im[j] * wi;
                    let xi = re[j] * wi + im[j] * wr;
                    re[j] = re[i] - xr;
                    im[j] = im[i] - xi;
                    re[i] += xr;
                    im[i] += xi;
                }
                start += len;
            }
            len <<= 1;
        }
    }
}

fn db_unit(amp: f32, floor_db: f32, ceiling_db: f32) -> f32 {
    if !amp.is_finite() || amp <= 0.0 {
        return 0.0;
    }
    let db = 20.0 * amp.log10();
    ((db - floor_db) / (ceiling_db - floor_db)).clamp(0.0, 1.0)
}

fn follow(prev: f32, target: f32, rise: f32, fall: f32) -> f32 {
    let k = if target > prev { rise } else { fall };
    prev + (target - prev) * k
}

fn sort_small(values: &mut [f32]) {
    for i in 1..values.len() {
        let v = values[i];
        let mut j = i;
        while j > 0 && values[j - 1] > v {
            values[j] = values[j - 1];
            j -= 1;
        }
        values[j] = v;
    }
}

fn adaptive(absolute: f32, mean: &mut f32, var: &mut f32, k: f32) -> f32 {
    *mean += (absolute - *mean) * k;
    let deviation = absolute - *mean;
    *var += (deviation * deviation - *var) * k;
    let std = var.sqrt();
    let rel = clamp01(0.5 + 0.5 * deviation / (2.0 * std + 0.04));
    (absolute * (0.35 + 0.9 * rel)).min(1.0)
}

const NET_IN: usize = BANDS + 7;

const IN_FLUX: usize = BANDS;
const IN_FLATNESS: usize = BANDS + 1;
const IN_PUNCH: usize = BANDS + 2;
const IN_WARMTH: usize = BANDS + 3;
const IN_HARMONIC: usize = BANDS + 4;
const IN_PERCUSSIVE: usize = BANDS + 5;
const IN_ONSET: usize = BANDS + 6;

const E_BASS: usize = 0;
const E_DRUMS: usize = 1;
const E_VOCALS: usize = 2;
const E_MIDS: usize = 3;
const E_HIGHS: usize = 4;

const NET_W: [[f32; NET_IN]; ELEMENTS] = [
    // bass
    [
        1.4, 1.2, 0.8, 0.3, 0.1, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, -0.2, -0.1, 0.2, 0.3, 0.5, 0.3,
        0.3,
    ],
    // drums
    [
        0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.2, 0.2, 0.25, 0.3, 0.35, 0.4, 0.8, 0.7, 1.0, -0.2, -0.7,
        1.5, 0.9,
    ],
    // vocals
    [
        0.0, 0.0, 0.0, 0.3, 0.5, 0.7, 0.6, 0.3, 0.15, 0.05, 0.0, 0.0, -0.2, -1.7, -0.3, 0.2, 1.7,
        -0.9, 0.2,
    ],
    // mids
    [
        0.0, 0.1, 0.3, 0.6, 0.8, 0.8, 0.7, 0.5, 0.3, 0.1, 0.0, 0.0, 0.1, -0.2, 0.1, 0.2, 0.5, 0.0,
        0.2,
    ],
    // highs
    [
        0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.2, 0.4, 0.3, -0.3, -0.2, 0.5,
        0.3,
    ],
];
const NET_B: [f32; ELEMENTS] = [-1.3, -1.5, -1.1, -1.2, -1.3];

fn infer_elements(inputs: &[f32; NET_IN]) -> [f32; ELEMENTS] {
    let mut out = [0.0f32; ELEMENTS];
    for (o, row) in NET_W.iter().enumerate() {
        let mut sum = NET_B[o];
        for (i, weight) in row.iter().enumerate() {
            sum += weight * inputs[i];
        }
        out[o] = 1.0 / (1.0 + (-1.35 * sum).exp());
    }
    out
}

pub struct AudioAnalyser {
    fft: Fft,
    window: Vec<f32>,
    re: Vec<f32>,
    im: Vec<f32>,
    mag: Vec<f32>,
    block: Vec<f32>,
    sample_rate: f32,
    band_of_bin: Vec<u8>,
    band_bins: [u32; BANDS],
    band_mean: [f32; BANDS],
    band_var: [f32; BANDS],
    band_prev: [f32; BANDS],
    onset_mean: [f32; BANDS],
    flux_mean: f32,
    elem_mean: [f32; ELEMENTS],
    elem_var: [f32; ELEMENTS],
    elem_state: [f32; ELEMENTS],
    mag_history: VecDeque<Vec<f32>>,
    band_history: VecDeque<[f32; BANDS]>,
    section_bands: [f32; BANDS],
    seen_signal: bool,
    section_env: f32,
    st_l2: f32,
    st_r2: f32,
    st_lr: f32,
    st_n: u32,
    beat_intervals: VecDeque<f32>,
    slow_level: f32,
    since_beat: f32,
    beat_env: f32,
    bass_history: VecDeque<f32>,
    features: AudioFeatures,
    measured: MeasuredFeatures,
    a_weight_sq: Vec<f32>,
    rolloff_state: f32,
    loudness_state: f32,
    transient_state: f32,
    seq: u64,
    slow_counter: usize,
    rms_db_history: VecDeque<f32>,
    dynamic_range_state: f32,
    energy_variation_state: f32,
    bin_chroma: Vec<u8>,
    pitch_fft: Fft,
    pitch_re: Vec<f32>,
    pitch_im: Vec<f32>,
    pitch_hz_state: f32,
    pitch_clarity_state: f32,
    pitch_counter: usize,
}

impl AudioAnalyser {
    pub fn new(sample_rate: u32) -> Self {
        let n = WINDOW;
        let window = (0..n)
            .map(|i| 0.5 - 0.5 * (2.0 * PI * i as f32 / (n - 1) as f32).cos())
            .collect();

        let rate = sample_rate.max(1) as f32;
        let bin_hz = rate / n as f32;
        let log_span = (BAND_HIGH_HZ / BAND_LOW_HZ).ln();
        let mut band_of_bin = vec![0u8; n / 2];
        let mut band_bins = [0u32; BANDS];
        for (k, slot) in band_of_bin.iter_mut().enumerate().skip(1) {
            let hz = k as f32 * bin_hz;
            let t = (hz / BAND_LOW_HZ).ln() / log_span;
            let b = (t * BANDS as f32).floor().clamp(0.0, (BANDS - 1) as f32) as usize;
            *slot = b as u8;
            band_bins[b] += 1;
        }

        let a_weight_sq: Vec<f32> = (0..n / 2)
            .map(|k| {
                let w = a_weight_response(k as f32 * bin_hz);
                w * w
            })
            .collect();
        let bin_chroma: Vec<u8> = (0..n / 2)
            .map(|k| {
                let f = k as f32 * bin_hz;
                if !(50.0..=4000.0).contains(&f) {
                    255
                } else {
                    let midi = (69.0 + 12.0 * (f / 440.0).log2()).round().clamp(0.0, 127.0) as i32;
                    (midi.rem_euclid(12)) as u8
                }
            })
            .collect();

        Self {
            fft: Fft::new(n),
            window,
            re: vec![0.0; n],
            im: vec![0.0; n],
            mag: vec![0.0; n / 2],
            block: Vec::with_capacity(n * 2),
            sample_rate: rate,
            band_of_bin,
            band_bins,
            band_mean: [0.0; BANDS],
            band_var: [0.0; BANDS],
            band_prev: [0.0; BANDS],
            onset_mean: [0.0; BANDS],
            flux_mean: 0.0,
            elem_mean: [0.0; ELEMENTS],
            elem_var: [0.0; ELEMENTS],
            elem_state: [0.0; ELEMENTS],
            mag_history: VecDeque::with_capacity(HPSS_FRAMES),
            band_history: VecDeque::with_capacity(ECHO_FRAMES),
            section_bands: [0.0; BANDS],
            seen_signal: false,
            section_env: 0.0,
            st_l2: 0.0,
            st_r2: 0.0,
            st_lr: 0.0,
            st_n: 0,
            beat_intervals: VecDeque::with_capacity(INTERVAL_HISTORY),
            slow_level: 0.0,
            since_beat: 0.0,
            beat_env: 0.0,
            bass_history: VecDeque::with_capacity(BEAT_HISTORY),
            features: AudioFeatures::default(),
            measured: MeasuredFeatures::default(),
            a_weight_sq,
            rolloff_state: 0.0,
            loudness_state: DB_FLOOR,
            transient_state: 0.0,
            seq: 0,
            slow_counter: 0,
            rms_db_history: VecDeque::with_capacity(DYNAMIC_HISTORY_FRAMES),
            dynamic_range_state: 0.0,
            energy_variation_state: 0.0,
            bin_chroma,
            pitch_fft: Fft::new(2048),
            pitch_re: vec![0.0; 2048],
            pitch_im: vec![0.0; 2048],
            pitch_hz_state: 0.0,
            pitch_clarity_state: 0.0,
            pitch_counter: 0,
        }
    }

    pub fn features(&self) -> AudioFeatures {
        self.features
    }

    pub fn measured(&self) -> MeasuredFeatures {
        self.measured
    }

    #[allow(dead_code)] // mono helper
    pub fn push(&mut self, sample: f32) {
        self.push_stereo(sample, sample);
    }

    pub fn push_stereo(&mut self, left: f32, right: f32) {
        if !left.is_finite() || !right.is_finite() {
            return;
        }
        let l = left.clamp(-1.0, 1.0);
        let r = right.clamp(-1.0, 1.0);
        self.st_l2 += l * l;
        self.st_r2 += r * r;
        self.st_lr += l * r;
        self.st_n = self.st_n.saturating_add(1);

        self.block.push((l + r) * 0.5);
        if self.block.len() >= WINDOW {
            self.analyse();
            self.block.drain(0..HOP);
        }
    }

    fn analyse(&mut self) {
        let n = WINDOW;
        let inv_window_gain = 4.0 / n as f32;
        let prev = self.features;

        let mut sum_sq = 0.0f32;
        let mut peak = 0.0f32;
        for i in 0..n {
            let x = self.block[i];
            sum_sq += x * x;
            peak = peak.max(x.abs());
            self.re[i] = x * self.window[i];
            self.im[i] = 0.0;
        }
        self.fft.forward(&mut self.re, &mut self.im);

        let mut band_power = [0.0f32; BANDS];
        let mut bass_band = 0.0f32;
        let (mut weighted, mut weighted2, mut mag_sum, mut log_sum, mut bin_count) =
            (0.0f32, 0.0f32, 0.0f32, 0.0f32, 0u32);
        let (mut mag_power_total, mut a_weighted_power) = (0.0f32, 0.0f32);
        let mut chroma_raw = [0.0f32; 12];
        let bin_hz = self.sample_rate / n as f32;
        let nyquist = self.sample_rate * 0.5;
        let treble_ceiling = 12_000.0_f32.min(nyquist);

        for (k, m) in self.mag.iter_mut().enumerate().take(n / 2).skip(1) {
            let re = self.re[k];
            let im = self.im[k];
            let mag = inv_window_gain * (re * re + im * im).sqrt();
            *m = mag;

            let power = mag * mag;
            mag_power_total += power;
            a_weighted_power += power * self.a_weight_sq[k];
            let pc = self.bin_chroma[k];
            if pc != 255 {
                chroma_raw[pc as usize] += mag;
            }
            band_power[self.band_of_bin[k] as usize] += power;

            let f = k as f32 * bin_hz;
            if f < 250.0 {
                bass_band += power;
            }

            weighted += f * mag;
            weighted2 += f * f * mag;
            mag_sum += mag;
            log_sum += (mag + 1e-9).ln();
            bin_count += 1;
        }

        let rms = (sum_sq / n as f32).sqrt();
        let level_target = db_unit(rms, -60.0, -3.0);
        let punch_target = clamp01((peak / (rms + 1e-6) - 1.3) / 3.5);

        let (centroid_target, spread_target) = if mag_sum > 1e-6 {
            let centroid_hz = weighted / mag_sum;
            let variance = (weighted2 / mag_sum - centroid_hz * centroid_hz).max(0.0);
            (
                clamp01(centroid_hz / nyquist.max(1.0)),
                clamp01(variance.sqrt() / nyquist.max(1.0)),
            )
        } else {
            (0.0, 0.0)
        };

        let flat_target = if bin_count > 0 && mag_sum > 1e-6 {
            let geometric = (log_sum / bin_count as f32).exp();
            let arithmetic = mag_sum / bin_count as f32;
            clamp01(geometric / (arithmetic + 1e-9))
        } else {
            0.0
        };

        let rolloff_target = if mag_power_total > 1e-12 {
            let threshold = 0.85 * mag_power_total;
            let mut cumulative = 0.0f32;
            let mut hz = nyquist;
            for (k, mag) in self.mag.iter().enumerate().take(n / 2).skip(1) {
                cumulative += mag * mag;
                if cumulative >= threshold {
                    hz = k as f32 * bin_hz;
                    break;
                }
            }
            clamp01(hz / nyquist.max(1.0))
        } else {
            0.0
        };

        let dt = HOP as f32 / self.sample_rate;
        self.detect_beat(bass_band.sqrt(), dt);

        let stat_k = 1.0 - (-dt / STAT_TAU_S).exp();
        let onset_decay = (-dt / ONSET_TAU_S).exp();
        let mut bands = [0.0f32; BANDS];
        let mut onsets = prev.onsets;
        let mut total_change = 0.0f32;
        for b in 0..BANDS {
            let count = self.band_bins[b].max(1) as f32;
            let energy = (band_power[b] / count).sqrt();
            let absolute = db_unit(energy, -70.0, -20.0);

            let target = adaptive(
                absolute,
                &mut self.band_mean[b],
                &mut self.band_var[b],
                stat_k,
            );
            bands[b] = follow(prev.bands[b], target, 0.6, 0.16);

            let delta = (absolute - self.band_prev[b]).max(0.0);
            total_change += delta;
            if delta > 0.09 && delta > self.onset_mean[b] * 2.0 + 0.03 && absolute > 0.06 {
                onsets[b] = 1.0;
            } else {
                onsets[b] *= onset_decay;
            }
            self.onset_mean[b] += (delta - self.onset_mean[b]) * 0.08;
            self.band_prev[b] = absolute;
        }

        self.flux_mean += (total_change - self.flux_mean) * 0.08;
        let flux_target = clamp01(total_change / (self.flux_mean * 3.0 + 0.1));

        let mut low_bins = 0u32;
        let mut high_bins = 0u32;
        let (mut low_power, mut high_power) = (0.0f32, 0.0f32);
        for b in 0..BANDS {
            if b < 4 {
                low_bins += self.band_bins[b];
                low_power += band_power[b];
            } else if b >= 8 {
                high_bins += self.band_bins[b];
                high_power += band_power[b];
            }
        }
        let low = if low_bins > 0 {
            (low_power / low_bins as f32).sqrt()
        } else {
            0.0
        };
        let high = if high_bins > 0 {
            (high_power / high_bins as f32).sqrt()
        } else {
            0.0
        };
        let warmth_target = if low + high > 1e-7 {
            clamp01(low / (low + high))
        } else {
            0.5
        };
        let lit = bands.iter().filter(|v| **v > 0.15).count() as f32;
        let density_target = clamp01(lit / BANDS as f32);

        // harmonic/percussive separation
        if self.mag_history.len() == HPSS_FRAMES {
            let mut reused = self.mag_history.pop_front().unwrap_or_default();
            reused.copy_from_slice(&self.mag);
            self.mag_history.push_back(reused);
        } else {
            self.mag_history.push_back(self.mag.clone());
        }

        let (mut harm_bass, mut harm_mid, mut harm_high, mut harm_vocal) =
            (0.0f32, 0.0f32, 0.0f32, 0.0f32);
        let (mut perc_bass, mut perc_mid, mut perc_high, mut perc_total) =
            (0.0f32, 0.0f32, 0.0f32, 0.0f32);
        let (mut harm_total, mut total_power) = (0.0f32, 0.0f32);
        let half = n / 2;

        for k in 1..half {
            // harmonic: median of this bin over the last few frames
            let mut time_vals = [0.0f32; HPSS_FRAMES];
            let mut used = 0usize;
            for frame in self.mag_history.iter().rev().take(HPSS_FRAMES) {
                time_vals[used] = frame[k];
                used += 1;
            }
            sort_small(&mut time_vals[..used]);
            let harm = time_vals[used / 2];

            // percussive: median across neighbouring frequency bins now
            let lo = k.saturating_sub(PERC_HALF).max(1);
            let hi = (k + PERC_HALF).min(half - 1);
            let mut freq_vals = [0.0f32; 2 * PERC_HALF + 1];
            let mut count = 0usize;
            for &value in self.mag.iter().take(hi + 1).skip(lo) {
                freq_vals[count] = value;
                count += 1;
            }
            sort_small(&mut freq_vals[..count]);
            let perc = freq_vals[count / 2];

            let f = k as f32 * bin_hz;
            let hp = harm * harm;
            let pp = perc * perc;
            let total = self.mag[k] * self.mag[k];
            harm_total += hp;
            total_power += total;

            if f < 250.0 {
                harm_bass += hp;
                perc_bass += pp;
            } else if f < 2000.0 {
                harm_mid += hp;
                perc_mid += pp;
            } else if f < treble_ceiling {
                harm_high += hp;
                perc_high += pp;
            }
            if (300.0..=3500.0).contains(&f) {
                harm_vocal += hp;
            }
            perc_total += pp;
        }

        let harmonic_ratio = clamp01(harm_total / (total_power + 1e-9));
        let percussive_ratio = clamp01(perc_total / (total_power + 1e-9));

        let vocal_share = if harm_mid + harm_vocal > 1e-9 {
            harm_vocal / (harm_mid + harm_vocal)
        } else {
            0.0
        };
        let bass_raw = (harm_bass + perc_bass * 0.6).sqrt();
        let drums_raw = perc_total.sqrt() * (0.85 + 0.7 * prev.flux + 0.5 * punch_target);
        let vocals_raw = harm_vocal.sqrt() * (1.0 - 0.75 * flat_target).max(0.0);
        let mids_raw = (harm_mid + perc_mid).sqrt() * (1.0 - 0.45 * vocal_share);
        let highs_raw = (harm_high + perc_high).sqrt();

        let raw = [bass_raw, drums_raw, vocals_raw, mids_raw, highs_raw];
        let floors = [-64.0, -74.0, -68.0, -64.0, -70.0];
        let ceilings = [-16.0, -22.0, -20.0, -18.0, -22.0];
        let mut evidence = [0.0f32; ELEMENTS];
        for e in 0..ELEMENTS {
            let absolute = db_unit(raw[e], floors[e], ceilings[e]);
            evidence[e] = adaptive(
                absolute,
                &mut self.elem_mean[e],
                &mut self.elem_var[e],
                stat_k,
            );
        }
        let tonality = clamp01((0.42 - flat_target) / 0.26);
        evidence[E_VOCALS] *= 0.12 + 0.88 * tonality;

        let onset_max = onsets.iter().copied().fold(0.0f32, f32::max);
        let mut inputs = [0.0f32; NET_IN];
        inputs[..BANDS].copy_from_slice(&bands);
        inputs[IN_FLUX] = flux_target;
        inputs[IN_FLATNESS] = flat_target;
        inputs[IN_PUNCH] = punch_target;
        inputs[IN_WARMTH] = warmth_target;
        inputs[IN_HARMONIC] = harmonic_ratio * (1.0 - flat_target).powi(2);
        inputs[IN_PERCUSSIVE] = percussive_ratio;
        inputs[IN_ONSET] = onset_max;
        let inferred = infer_elements(&inputs);
        let stereo_level = if self.st_n > 0 {
            db_unit(
                ((self.st_l2 + self.st_r2) / (2.0 * self.st_n as f32)).sqrt(),
                -60.0,
                -3.0,
            )
        } else {
            0.0
        };
        let presence = clamp01((level_target.max(stereo_level) - 0.015) / 0.08);

        let mut elements = [0.0f32; ELEMENTS];
        for e in 0..ELEMENTS {
            let target = ((inferred[e] * 0.62 + evidence[e] * 0.38) * presence).clamp(0.0, 1.0);
            elements[e] = follow(self.elem_state[e], target, 0.55, 0.14);
            self.elem_state[e] = elements[e];
        }

        // spatial fields from stereo

        let (left_rms_dbfs, right_rms_dbfs) = if self.st_n > 0 {
            (
                dbfs((self.st_l2 / self.st_n as f32).sqrt()),
                dbfs((self.st_r2 / self.st_n as f32).sqrt()),
            )
        } else {
            (DB_FLOOR, DB_FLOOR)
        };
        let mut stereo_correlation_raw = 0.0f32;
        let (pan_target, width_target) = if self.st_n > 0 && stereo_level > 0.03 {
            let e_l = self.st_l2;
            let e_r = self.st_r2;
            let pan = if e_l + e_r > 1e-12 {
                clamp01(0.5 + 0.5 * (e_r - e_l) / (e_r + e_l))
            } else {
                0.5
            };
            let corr = if e_l > 1e-12 && e_r > 1e-12 {
                (self.st_lr / (e_l.sqrt() * e_r.sqrt())).clamp(-1.0, 1.0)
            } else {
                1.0
            };
            if e_l > 1e-12 && e_r > 1e-12 {
                stereo_correlation_raw = corr;
            }
            (pan, clamp01(((1.0 - corr) * 0.5).sqrt()))
        } else {
            (0.5, 0.0)
        };
        self.st_l2 = 0.0;
        self.st_r2 = 0.0;
        self.st_lr = 0.0;
        self.st_n = 0;

        // echo/repetition and section changes

        if self.band_history.len() == ECHO_FRAMES {
            self.band_history.pop_front();
        }
        self.band_history.push_back(bands);
        let echo_target = self.echo_strength(bands, dt, level_target);

        let long_k = 1.0 - (-dt / SECTION_TAU_S).exp();
        let section_decay = (-dt / SECTION_ENV_TAU_S).exp();
        self.section_env *= section_decay;
        if !self.seen_signal {
            if level_target > 0.08 {
                self.section_bands = bands;
                self.seen_signal = true;
            }
        } else {
            let distance = self
                .section_bands
                .iter()
                .zip(bands.iter())
                .map(|(a, b)| (a - b).abs())
                .sum::<f32>()
                / BANDS as f32;
            if distance > 0.11 && self.section_env < 0.35 && level_target > 0.08 {
                self.section_env = 1.0;
            }
            for b in 0..BANDS {
                self.section_bands[b] += (bands[b] - self.section_bands[b]) * long_k;
            }
        }

        let (tempo_target, pulse_target) = self.rhythm();
        let slow_k = 1.0 - (-dt / SWELL_TAU_S).exp();
        self.slow_level += (level_target - self.slow_level) * slow_k;
        let range_target = clamp01(0.5 + (level_target - self.slow_level) * 2.2);

        self.features = AudioFeatures {
            level: follow(prev.level, level_target, 0.55, 0.12),
            bass: elements[E_BASS],
            mid: elements[E_MIDS],
            treble: elements[E_HIGHS],
            drums: elements[E_DRUMS],
            vocals: elements[E_VOCALS],
            beat: self.beat_env,
            centroid: follow(prev.centroid, centroid_target, 0.35, 0.12),
            active: level_target > 0.02 || prev.level > 0.015,
            bands,
            onsets,
            flux: follow(prev.flux, flux_target, 0.5, 0.2),
            flatness: follow(prev.flatness, flat_target, 0.4, 0.15),
            spread: follow(prev.spread, spread_target, 0.4, 0.15),
            tempo: follow(prev.tempo, tempo_target, 0.12, 0.06),
            pulse: follow(prev.pulse, pulse_target, 0.18, 0.08),
            warmth: follow(prev.warmth, warmth_target, 0.18, 0.08),
            density: follow(prev.density, density_target, 0.2, 0.1),
            swell: clamp01(self.slow_level),
            punch: follow(prev.punch, punch_target, 0.6, 0.10),
            pan: follow(prev.pan, pan_target, 0.35, 0.10),
            width: follow(prev.width, width_target, 0.30, 0.10),
            echo: follow(prev.echo, echo_target, 0.30, 0.12),
            transition: clamp01(self.section_env),
            range: follow(prev.range, range_target, 0.40, 0.12),
        }
        .sanitise();

        self.seq += 1;
        let nyq = nyquist.max(1.0);
        let rms_dbfs = dbfs(rms);
        let peak_dbfs = dbfs(peak);
        let crest_factor_db = if rms > 1e-9 && peak > 0.0 {
            (20.0 * (peak / rms).log10()).clamp(0.0, 60.0)
        } else {
            0.0
        };
        let loudness_target = if a_weighted_power > 1e-12 {
            (10.0 * a_weighted_power.log10()).clamp(DB_FLOOR, 3.0)
        } else {
            DB_FLOOR
        };
        self.loudness_state = follow(self.loudness_state, loudness_target, 0.35, 0.30);
        self.rolloff_state = follow(self.rolloff_state, rolloff_target, 0.35, 0.12);
        let transient_target = clamp01(onset_max * (0.45 + 0.55 * punch_target));
        self.transient_state = follow(self.transient_state, transient_target, 0.70, 0.25);

        self.rms_db_history.push_back(rms_dbfs);
        if self.rms_db_history.len() > DYNAMIC_HISTORY_FRAMES {
            self.rms_db_history.pop_front();
        }
        self.slow_counter += 1;
        if self.slow_counter >= SLOW_TIER_FRAMES {
            self.slow_counter = 0;
            if self.rms_db_history.len() >= 16 {
                let mut sorted: Vec<f32> = self.rms_db_history.iter().copied().collect();
                sorted.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
                self.dynamic_range_state =
                    (percentile(&sorted, 0.90) - percentile(&sorted, 0.10)).clamp(0.0, 80.0);
                let mean = sorted.iter().sum::<f32>() / sorted.len() as f32;
                let var = sorted.iter().map(|v| (v - mean) * (v - mean)).sum::<f32>()
                    / sorted.len() as f32;
                self.energy_variation_state = clamp01(var.sqrt() / 12.0);
            }
        }

        let band_power_total: f32 = band_power.iter().sum();
        let share = |r: std::ops::Range<usize>| -> f32 {
            if band_power_total > 1e-12 {
                band_power[r].iter().sum::<f32>() / band_power_total
            } else {
                0.0
            }
        };
        let signal_confidence = clamp01((rms_dbfs + 70.0) / 30.0);
        let tempo_bpm = if tempo_target > 0.0 {
            55.0 + tempo_target * 125.0
        } else {
            0.0
        };
        let tempo_confidence =
            clamp01(pulse_target) * clamp01(self.beat_intervals.len() as f32 / 6.0);


        self.pitch_counter += 1;
        if self.pitch_counter >= 4 {
            self.pitch_counter = 0;
            let (hz, clarity) = self.compute_pitch();
            self.pitch_hz_state = hz;
            self.pitch_clarity_state = clarity;
        }
        let chroma_max = chroma_raw.iter().copied().fold(0.0f32, f32::max);
        let mut chroma_norm = [0.0f32; 12];
        if chroma_max > 1e-9 {
            for i in 0..12 {
                chroma_norm[i] = chroma_raw[i] / chroma_max;
            }
        }

        self.measured = MeasuredFeatures {
            schema_version: super::measured::MEASURED_SCHEMA_VERSION,
            seq: self.seq,
            timestamp_s: self.seq as f64 * HOP as f64 / self.sample_rate as f64,
            sample_rate: self.sample_rate as u32,
            active: self.features.active,
            rms,
            rms_dbfs,
            peak_amplitude: peak,
            peak_dbfs,
            crest_factor_db,
            perceived_loudness_dbfs: self.loudness_state,
            spectral_flux: self.features.flux,
            transient_strength: self.transient_state,
            beat_strength: self.features.beat,
            low_energy_share: share(0..4),
            mid_energy_share: share(4..8),
            high_energy_share: share(8..BANDS),
            left_rms_dbfs,
            right_rms_dbfs,
            pitch_hz: self.pitch_hz_state,
            pitch_clarity: self.pitch_clarity_state,
            chroma: chroma_norm,
            chroma_strength: self.pitch_clarity_state,
            stereo_correlation: stereo_correlation_raw,
            spectral_centroid: self.features.centroid,
            spectral_centroid_hz: self.features.centroid * nyq,
            spectral_rolloff: self.rolloff_state,
            spectral_rolloff_hz: self.rolloff_state * nyq,
            spectral_flatness: self.features.flatness,
            tempo_bpm,
            pulse_regularity: self.features.pulse,
            stereo_balance: self.features.pan,
            stereo_width: self.features.width,
            dynamic_range_db: self.dynamic_range_state,
            energy_variation: self.energy_variation_state,
            signal_confidence,
            tempo_confidence,
            stereo_confidence: signal_confidence,
        }
        .sanitise();
    }

    fn compute_pitch(&mut self) -> (f32, f32) {
        let sr = self.sample_rate;
        if sr <= 0.0 || self.block.len() < WINDOW {
            return (0.0, 0.0);
        }
        let pn = 2048usize;
        for i in 0..pn {
            self.pitch_re[i] = if i < WINDOW {
                self.block[i] * self.window[i]
            } else {
                0.0
            };
            self.pitch_im[i] = 0.0;
        }
        self.pitch_fft
            .forward(&mut self.pitch_re, &mut self.pitch_im);
        for k in 0..=pn / 2 {
            let power = self.pitch_re[k] * self.pitch_re[k] + self.pitch_im[k] * self.pitch_im[k];
            self.pitch_re[k] = power;
            self.pitch_im[k] = 0.0;
        }
        for i in (pn / 2 + 1)..pn {
            self.pitch_re[i] = self.pitch_re[pn - i];
            self.pitch_im[i] = 0.0;
        }
        self.pitch_fft
            .forward(&mut self.pitch_re, &mut self.pitch_im);
        let r0 = self.pitch_re[0] / pn as f32;
        if !r0.is_finite() || r0 <= 1e-12 {
            return (0.0, 0.0);
        }
        let lag_min = ((sr / 1000.0).ceil() as usize).max(1);
        let lag_max = ((sr / 50.0).floor() as usize).min(pn - 2);
        if lag_max <= lag_min {
            return (0.0, 0.0);
        }
        let mut best_lag = lag_min;
        let mut best_val = f32::MIN;
        for (lag, v) in self.pitch_re[lag_min..=lag_max]
            .iter()
            .enumerate()
            .map(|(i, v)| (lag_min + i, *v))
        {
            if v > best_val {
                best_val = v;
                best_lag = lag;
            }
        }
        let clarity = clamp01((best_val / pn as f32) / r0);
        if clarity < 0.45 {
            return (0.0, clarity);
        }
        let (a, b, c) = (
            self.pitch_re[best_lag - 1],
            self.pitch_re[best_lag],
            self.pitch_re[best_lag + 1],
        );
        let denom = a - 2.0 * b + c;
        let delta = if denom.abs() > 1e-12 {
            (0.5 * (a - c) / denom).clamp(-1.0, 1.0)
        } else {
            0.0
        };
        (sr / (best_lag as f32 + delta), clarity)
    }

    fn echo_strength(&self, bands: [f32; BANDS], dt: f32, level: f32) -> f32 {
        if level < 0.06 || self.band_history.len() < 8 || dt <= 0.0 {
            return 0.0;
        }
        let len = self.band_history.len();
        let min_lag = ((ECHO_MIN_S / dt).round() as usize).max(2).min(len - 1);
        let max_lag = ((ECHO_MAX_S / dt).round() as usize)
            .max(min_lag)
            .min(len - 1);
        let base_lag = ((ECHO_BASE_S / dt).round() as usize).clamp(1, len - 1);
        let current = bands;
        let corr = |other: &[f32; BANDS]| -> f32 {
            let mut dot = 0.0f32;
            let mut na = 0.0f32;
            let mut nb = 0.0f32;
            for i in 0..BANDS {
                dot += current[i] * other[i];
                na += current[i] * current[i];
                nb += other[i] * other[i];
            }
            if na <= 1e-9 || nb <= 1e-9 {
                0.0
            } else {
                (dot / (na.sqrt() * nb.sqrt())).clamp(0.0, 1.0)
            }
        };
        let baseline = corr(&self.band_history[len - 1 - base_lag]);
        let mut best = 0.0f32;
        for lag in min_lag..=max_lag {
            best = best.max(corr(&self.band_history[len - 1 - lag]));
        }
        clamp01((best - baseline - 0.04) * 2.2)
    }

    fn rhythm(&self) -> (f32, f32) {
        if self.since_beat > 2.5 || self.beat_intervals.len() < 3 {
            return (0.0, 0.0);
        }
        let n = self.beat_intervals.len() as f32;
        let mean = self.beat_intervals.iter().sum::<f32>() / n;
        if mean < 0.12 {
            return (0.0, 0.0);
        }
        let variance = self
            .beat_intervals
            .iter()
            .map(|v| {
                let d = v - mean;
                d * d
            })
            .sum::<f32>()
            / n;
        let variation = variance.sqrt() / mean;
        let bpm = 60.0 / mean;
        (
            clamp01((bpm - 55.0) / 125.0),
            clamp01(1.0 - variation * 2.2),
        )
    }

    fn detect_beat(&mut self, bass: f32, dt: f32) {
        let decay = (-dt / 0.16).exp();
        self.beat_env = (self.beat_env * decay).clamp(0.0, 1.0);
        self.since_beat = (self.since_beat + dt).min(10.0);

        let mean = if self.bass_history.is_empty() {
            0.0
        } else {
            self.bass_history.iter().sum::<f32>() / self.bass_history.len() as f32
        };
        let variance = if self.bass_history.len() > 1 {
            self.bass_history
                .iter()
                .map(|v| {
                    let d = v - mean;
                    d * d
                })
                .sum::<f32>()
                / self.bass_history.len() as f32
        } else {
            0.0
        };
        let threshold = mean + 0.85 * variance.sqrt() + 0.05;

        if self.bass_history.len() >= 8 && bass > threshold && bass > 0.15 && self.since_beat > 0.18
        {
            let interval = self.since_beat;
            if (0.18..=2.0).contains(&interval) {
                if self.beat_intervals.len() == INTERVAL_HISTORY {
                    self.beat_intervals.pop_front();
                }
                self.beat_intervals.push_back(interval);
            }
            self.beat_env = 1.0;
            self.since_beat = 0.0;
        }

        if self.bass_history.len() == BEAT_HISTORY {
            self.bass_history.pop_front();
        }
        self.bass_history.push_back(bass);
    }
}
