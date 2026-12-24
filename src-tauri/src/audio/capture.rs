//! src-tauri/src/audio/capture.rs
//! the shared Aerolux Audio Acquisition Service

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, Sample};
use serde::{Deserialize, Serialize};
use tauri::State;

use super::analyser::{AudioAnalyser, AudioFeatures};
use super::measured::{FeatureSpec, MeasuredFeatures, FEATURE_SCHEMA};
use super::perception::{
    DspMelEncoder, PerceptionEncoder, PerceptionEngine, PerceptionState, SampleRing, ENCODER_TICKS,
    PERCEPTION_TICK_S,
};
use super::personalisation::{apply_perception_profiles, PerceptionProfile};

const STOP_POLL: Duration = Duration::from_millis(50);

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct AudioDeviceInfo {
    pub name: String,
    pub is_default: bool,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct AudioStatus {
    pub running: bool,
    pub device: Option<String>,
    pub sample_rate: u32,
    pub channels: u16,
    pub error: Option<String>,
    pub input_gain_db: f32,
}

struct Worker {
    stop: Arc<AtomicBool>,
    join: Option<JoinHandle<()>>,
}

pub struct AudioService {
    shared: Arc<Mutex<AudioFeatures>>,
    measured_shared: Arc<Mutex<MeasuredFeatures>>,
    perception_shared: Arc<Mutex<PerceptionState>>,
    perception_profile: Arc<Mutex<Vec<(PerceptionProfile, f32)>>>,
    encoder_gains: Arc<Mutex<[f32; 32]>>,
    input_gain_db: Arc<Mutex<f32>>,
    sample_ring: Arc<Mutex<SampleRing>>,
    status: Arc<Mutex<AudioStatus>>,
    worker: Mutex<Option<Worker>>,
    perception_worker: Mutex<Option<Worker>>,
}

impl Default for AudioService {
    fn default() -> Self {
        Self::new()
    }
}

impl AudioService {
    pub fn new() -> Self {
        Self {
            shared: Arc::new(Mutex::new(AudioFeatures::default())),
            measured_shared: Arc::new(Mutex::new(MeasuredFeatures::default())),
            perception_shared: Arc::new(Mutex::new(PerceptionState::default())),
            perception_profile: Arc::new(Mutex::new(Vec::new())),
            encoder_gains: Arc::new(Mutex::new([1.0; 32])),
            input_gain_db: Arc::new(Mutex::new(0.0)),
            sample_ring: Arc::new(Mutex::new(SampleRing::new())),
            status: Arc::new(Mutex::new(AudioStatus::default())),
            worker: Mutex::new(None),
            perception_worker: Mutex::new(None),
        }
    }

    pub fn snapshot(&self) -> AudioFeatures {
        self.shared.lock().map(|f| *f).unwrap_or_default()
    }

    pub fn measured_snapshot(&self) -> MeasuredFeatures {
        self.measured_shared.lock().map(|f| *f).unwrap_or_default()
    }

    pub fn perception_snapshot(&self) -> PerceptionState {
        let base = self
            .perception_shared
            .lock()
            .map(|p| p.clone())
            .unwrap_or_default();
        match self.perception_profile.lock() {
            Ok(guard) => apply_perception_profiles(&base, &guard),
            Err(_) => base,
        }
    }

    pub fn set_input_gain_db(&self, db: f32) -> AudioStatus {
        let clamped = if db.is_finite() {
            db.clamp(-24.0, 24.0)
        } else {
            0.0
        };
        if let Ok(mut g) = self.input_gain_db.lock() {
            *g = clamped;
        }
        if let Ok(mut st) = self.status.lock() {
            st.input_gain_db = clamped;
        }
        self.status()
    }

    pub fn set_encoder_calibration(&self, gains: [f32; 32]) {
        if let Ok(mut slot) = self.encoder_gains.lock() {
            *slot = gains;
        }
    }

    pub fn set_perception_profiles(&self, profiles: Vec<(PerceptionProfile, f32)>) {
        if let Ok(mut slot) = self.perception_profile.lock() {
            *slot = profiles;
        }
    }

    pub fn status(&self) -> AudioStatus {
        self.status.lock().map(|s| s.clone()).unwrap_or_default()
    }

    pub fn start(&self, device: Option<String>) -> Result<AudioStatus, String> {
        self.stop();

        if let Some(name) = device.as_deref() {
            let inputs = self.list_inputs()?;
            if !inputs.iter().any(|d| d.name == name) {
                return Err(format!("audio input '{name}' not found"));
            }
        }

        {
            let mut st = self.status.lock().map_err(|_| "audio status poisoned")?;
            st.running = true;
            st.device = device.clone();
            st.sample_rate = 0;
            st.channels = 0;
            st.error = None;
        }

        let stop = Arc::new(AtomicBool::new(false));
        let shared = self.shared.clone();
        let measured_shared = self.measured_shared.clone();
        let sample_ring = self.sample_ring.clone();
        let input_gain = self.input_gain_db.clone();
        let status = self.status.clone();
        let stop_for_thread = stop.clone();

        let join = std::thread::Builder::new()
            .name("aerolux-audio".into())
            .spawn(move || {
                run_capture(
                    device,
                    shared,
                    measured_shared,
                    sample_ring,
                    input_gain,
                    status,
                    stop_for_thread,
                );
            })
            .map_err(|e| {
                if let Ok(mut st) = self.status.lock() {
                    st.running = false;
                    st.error = Some(format!("could not start audio thread: {e}"));
                }
                format!("could not start audio thread: {e}")
            })?;

        *self.worker.lock().map_err(|_| "audio worker poisoned")? = Some(Worker {
            stop,
            join: Some(join),
        });

        let p_stop = Arc::new(AtomicBool::new(false));
        let p_stop_thread = p_stop.clone();
        let p_features = self.shared.clone();
        let p_measured = self.measured_shared.clone();
        let p_ring = self.sample_ring.clone();
        let p_state = self.perception_shared.clone();
        let p_gains = self.encoder_gains.clone();
        match std::thread::Builder::new()
            .name("aerolux-perception".into())
            .spawn(move || {
                run_perception(
                    p_features,
                    p_measured,
                    p_ring,
                    p_state,
                    p_gains,
                    p_stop_thread,
                )
            }) {
            Ok(p_join) => {
                if let Ok(mut slot) = self.perception_worker.lock() {
                    *slot = Some(Worker {
                        stop: p_stop,
                        join: Some(p_join),
                    });
                }
            }
            Err(e) => {
                if let Ok(mut st) = self.status.lock() {
                    st.error = Some(format!("could not start perception thread: {e}"));
                }
            }
        }
        Ok(self.status())
    }

    pub fn stop(&self) -> AudioStatus {
        let p_worker = self
            .perception_worker
            .lock()
            .ok()
            .and_then(|mut w| w.take());
        if let Some(mut worker) = p_worker {
            worker.stop.store(true, Ordering::Relaxed);
            if let Some(join) = worker.join.take() {
                let _ = join.join();
            }
        }
        if let Ok(mut p) = self.perception_shared.lock() {
            *p = PerceptionState::default();
        }
        if let Ok(mut ring) = self.sample_ring.lock() {
            ring.clear();
        }
        let worker = self.worker.lock().ok().and_then(|mut w| w.take());
        if let Some(mut worker) = worker {
            worker.stop.store(true, Ordering::Relaxed);
            if let Some(join) = worker.join.take() {
                let _ = join.join();
            }
        }
        if let Ok(mut shared) = self.shared.lock() {
            *shared = AudioFeatures::default();
        }
        if let Ok(mut measured) = self.measured_shared.lock() {
            *measured = MeasuredFeatures::default();
        }
        if let Ok(mut st) = self.status.lock() {
            st.running = false;
            st.sample_rate = 0;
            st.channels = 0;
        }
        self.status()
    }

    pub fn list_inputs(&self) -> Result<Vec<AudioDeviceInfo>, String> {
        list_inputs()
    }
}

impl Drop for AudioService {
    fn drop(&mut self) {
        self.stop();
    }
}

fn list_inputs() -> Result<Vec<AudioDeviceInfo>, String> {
    let host = cpal::default_host();
    let default_name = host.default_input_device().and_then(|d| input_name(&d));
    let devices = host
        .input_devices()
        .map_err(|e| format!("could not enumerate audio inputs: {e}"))?;
    let mut out = Vec::new();
    for device in devices {
        if let Some(name) = input_name(&device) {
            out.push(AudioDeviceInfo {
                is_default: default_name.as_deref() == Some(name.as_str()),
                name,
            });
        }
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    out.dedup_by(|a, b| a.name == b.name);
    Ok(out)
}

fn input_name(device: &cpal::Device) -> Option<String> {
    device.description().ok().map(|d| d.name().to_string())
}

fn find_device(host: &cpal::Host, name: Option<&str>) -> Result<cpal::Device, String> {
    match name {
        None => host
            .default_input_device()
            .ok_or_else(|| "no default audio input".to_string()),
        Some(wanted) => {
            let devices = host
                .input_devices()
                .map_err(|e| format!("could not enumerate audio inputs: {e}"))?;
            for device in devices {
                if input_name(&device).as_deref() == Some(wanted) {
                    return Ok(device);
                }
            }
            Err(format!("audio input '{wanted}' not found"))
        }
    }
}

fn run_perception(
    shared: Arc<Mutex<AudioFeatures>>,
    measured_shared: Arc<Mutex<MeasuredFeatures>>,
    sample_ring: Arc<Mutex<SampleRing>>,
    perception_shared: Arc<Mutex<PerceptionState>>,
    encoder_gains: Arc<Mutex<[f32; 32]>>,
    stop: Arc<AtomicBool>,
) {
    let mut engine = PerceptionEngine::new();
    let encoder = DspMelEncoder::new();
    let mut tick = 0usize;
    let mut last = Instant::now();
    while !stop.load(Ordering::Relaxed) {
        std::thread::sleep(Duration::from_millis((PERCEPTION_TICK_S * 1000.0) as u64));
        if stop.load(Ordering::Relaxed) {
            break;
        }
        let dt = last.elapsed().as_secs_f32();
        last = Instant::now();
        let features = shared.lock().map(|f| *f).unwrap_or_default();
        let measured = measured_shared.lock().map(|f| *f).unwrap_or_default();
        if tick % ENCODER_TICKS == 0 {
            if let Ok(gains) = encoder_gains.lock() {
                encoder.set_gains(*gains);
            }
        }
        let embedding = if tick % ENCODER_TICKS == 0 {
            let mono = sample_ring
                .lock()
                .ok()
                .and_then(|ring| ring.snapshot_mono(encoder.window_seconds()));
            let window = mono.map(|w| {
                crate::audio::perception::resample_window(w, encoder.target_sample_rate())
            });
            window.as_ref().and_then(|w| encoder.encode(w))
        } else {
            None
        };
        tick += 1;
        engine.update(&features, &measured, embedding.as_ref(), dt);
        if let Ok(mut guard) = perception_shared.lock() {
            *guard = engine.state().clone();
        }
    }
}

fn run_capture(
    device_name: Option<String>,
    shared: Arc<Mutex<AudioFeatures>>,
    measured_shared: Arc<Mutex<MeasuredFeatures>>,
    sample_ring: Arc<Mutex<SampleRing>>,
    input_gain: Arc<Mutex<f32>>,
    status: Arc<Mutex<AudioStatus>>,
    stop: Arc<AtomicBool>,
) {
    let result = open_and_run(
        device_name,
        &shared,
        &measured_shared,
        &sample_ring,
        &input_gain,
        &status,
        &stop,
    );
    if let Err(e) = result {
        if let Ok(mut st) = status.lock() {
            st.error = Some(e);
        }
    }
    if let Ok(mut st) = status.lock() {
        st.running = false;
    }
    if let Ok(mut f) = shared.lock() {
        *f = AudioFeatures::default();
    }
    if let Ok(mut m) = measured_shared.lock() {
        *m = MeasuredFeatures::default();
    }
}

fn open_and_run(
    device_name: Option<String>,
    shared: &Arc<Mutex<AudioFeatures>>,
    measured_shared: &Arc<Mutex<MeasuredFeatures>>,
    sample_ring: &Arc<Mutex<SampleRing>>,
    input_gain: &Arc<Mutex<f32>>,
    status: &Arc<Mutex<AudioStatus>>,
    stop: &Arc<AtomicBool>,
) -> Result<(), String> {
    let host = cpal::default_host();
    let device = find_device(&host, device_name.as_deref())?;
    let supported = device
        .default_input_config()
        .map_err(|e| format!("could not read input format: {e}"))?;
    let sample_format = supported.sample_format();
    let config: cpal::StreamConfig = supported.config();
    let sample_rate = config.sample_rate;
    let channels = config.channels;

    if let Ok(mut st) = status.lock() {
        st.device = input_name(&device).or_else(|| device_name.clone());
        st.sample_rate = sample_rate;
        st.channels = channels;
        st.error = None;
    }

    let err_status = status.clone();
    let err_fn = move |e: cpal::StreamError| {
        if let Ok(mut st) = err_status.lock() {
            st.error = Some(e.to_string());
        }
    };

    let shared_f32 = shared.clone();
    let measured_f32 = measured_shared.clone();
    let ring_f32 = sample_ring.clone();
    let stream = match sample_format {
        cpal::SampleFormat::F32 => build_stream::<f32>(
            &device,
            &config,
            shared_f32,
            measured_f32,
            ring_f32,
            input_gain.clone(),
            sample_rate,
            err_fn,
        ),
        cpal::SampleFormat::I16 => build_stream::<i16>(
            &device,
            &config,
            shared_f32,
            measured_f32,
            sample_ring.clone(),
            input_gain.clone(),
            sample_rate,
            err_fn,
        ),
        cpal::SampleFormat::U16 => build_stream::<u16>(
            &device,
            &config,
            shared_f32,
            measured_f32,
            sample_ring.clone(),
            input_gain.clone(),
            sample_rate,
            err_fn,
        ),
        cpal::SampleFormat::I32 => build_stream::<i32>(
            &device,
            &config,
            shared_f32,
            measured_f32,
            sample_ring.clone(),
            input_gain.clone(),
            sample_rate,
            err_fn,
        ),
        other => return Err(format!("unsupported audio sample format {other}")),
    };
    let stream = stream.map_err(|e| format!("could not open audio stream: {e}"))?;

    stream
        .play()
        .map_err(|e| format!("could not start audio stream: {e}"))?;

    while !stop.load(Ordering::Relaxed) {
        std::thread::sleep(STOP_POLL);
    }
    drop(stream);
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn build_stream<T>(
    device: &cpal::Device,
    config: &cpal::StreamConfig,
    shared: Arc<Mutex<AudioFeatures>>,
    measured_shared: Arc<Mutex<MeasuredFeatures>>,
    sample_ring: Arc<Mutex<SampleRing>>,
    input_gain: Arc<Mutex<f32>>,
    sample_rate: u32,
    err_fn: impl FnMut(cpal::StreamError) + Send + 'static,
) -> Result<cpal::Stream, cpal::BuildStreamError>
where
    T: cpal::SizedSample,
    f32: FromSample<T>,
{
    let channels = config.channels as usize;
    let mut analyser = AudioAnalyser::new(sample_rate);
    if let Ok(mut ring) = sample_ring.lock() {
        ring.ensure_rate(sample_rate);
    }
    let mut mono_scratch: Vec<f32> = Vec::new();
    device.build_input_stream(
        config,
        move |data: &[T], _: &cpal::InputCallbackInfo| {
            let ch = channels.max(1);
            let gain_lin = input_gain
                .lock()
                .map(|db| 10f32.powf(*db / 20.0))
                .unwrap_or(1.0);
            mono_scratch.clear();
            mono_scratch.reserve(data.len() / ch);
            let mono = &mut mono_scratch;
            for frame in data.chunks(ch) {
                let left = f32::from_sample(frame[0]) * gain_lin;
                let right = if ch > 1 {
                    f32::from_sample(frame[1]) * gain_lin
                } else {
                    left
                };
                analyser.push_stereo(left, right);
                mono.push((left + right) * 0.5);
            }
            if let Ok(mut guard) = shared.lock() {
                *guard = analyser.features();
            }
            if let Ok(mut guard) = measured_shared.lock() {
                *guard = analyser.measured();
            }
            if let Ok(mut ring) = sample_ring.lock() {
                ring.push_slice(mono);
            }
        },
        err_fn,
        None,
    )
}

// tauri commands –––––––––––––––––––––––––––––––––––––––––––––––––––

#[derive(Clone, Debug, Serialize)]
pub struct AudioSnapshot {
    pub status: AudioStatus,
    pub features: AudioFeatures,
    pub measured: MeasuredFeatures,
    pub perception: PerceptionState,
}

#[tauri::command]
pub async fn audio_feature_schema() -> Vec<FeatureSpec> {
    FEATURE_SCHEMA.to_vec()
}

#[tauri::command]
pub async fn audio_list_inputs(
    state: State<'_, AudioService>,
) -> Result<Vec<AudioDeviceInfo>, String> {
    state.list_inputs()
}

#[tauri::command]
pub async fn audio_start(
    state: State<'_, AudioService>,
    device: Option<String>,
) -> Result<AudioStatus, String> {
    state.start(device)
}

#[tauri::command]
pub async fn audio_stop(state: State<'_, AudioService>) -> Result<AudioStatus, String> {
    Ok(state.stop())
}

#[tauri::command]
pub async fn audio_status(state: State<'_, AudioService>) -> Result<AudioStatus, String> {
    Ok(state.status())
}

#[tauri::command]
pub async fn audio_features(state: State<'_, AudioService>) -> Result<AudioFeatures, String> {
    Ok(state.snapshot())
}

#[tauri::command]
pub async fn audio_snapshot(state: State<'_, AudioService>) -> Result<AudioSnapshot, String> {
    Ok(AudioSnapshot {
        status: state.status(),
        features: state.snapshot(),
        measured: state.measured_snapshot(),
        perception: state.perception_snapshot(),
    })
}

#[tauri::command]
pub async fn audio_measured(state: State<'_, AudioService>) -> Result<MeasuredFeatures, String> {
    Ok(state.measured_snapshot())
}

#[tauri::command]
pub async fn audio_perception(state: State<'_, AudioService>) -> Result<PerceptionState, String> {
    Ok(state.perception_snapshot())
}

#[tauri::command]
pub async fn audio_set_input_gain(
    state: State<'_, AudioService>,
    db: f64,
) -> Result<AudioStatus, String> {
    Ok(state.set_input_gain_db(db as f32))
}
