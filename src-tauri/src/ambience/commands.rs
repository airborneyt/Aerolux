//! src-tauri/src/ambience/commands.rs
//! Tauri glue for Ambience: commands, the tick thread, and settings persistence

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State};

use super::blend::BlendMode;
use super::clock;
use super::engine::{Engine, SessionState};
use super::generation::{generate_candidate, GenerationConstraints};
use super::grammar::GrammarProgram;
use super::intention::VisualIntention;
use super::mapping::{self, MappingProfile};
use super::midir_sink;
use super::mode::{ParamKind, ParamSpec, ParamValue};
use super::modes;
use super::output::{Health, OutputHub};
use super::personalisation::{
    apply_visual_profiles, combine_mode_bias, intention_field, select_with_bias, visual_inputs_map,
    PersonalisationBundle, VisualProfileDoc,
};
use super::scenes;
use super::settings::AmbienceSettings;
use super::stage::{ReorderAction, StageDoc, StageLayout, STAGE_VERSION};
use super::sysex;
use super::RUNTIME_ID;
use crate::audio::personalisation::{
    train_perception_profile, PerceptionProfileDoc, ProfileMeta, TrainingDataset, TrainingExample,
};
use crate::launchpad::{DeviceProfile, Firmware, LaunchpadModel};

/// per-device send cap
const DEVICE_MIN_INTERVAL: Duration = Duration::from_millis(16);
const STALL_TIMEOUT: Duration = Duration::from_millis(500);
const TICK_PERIOD: Duration = Duration::from_millis(16);
const SETTINGS_FILE: &str = "ambience.json";
const SCENE_FILE: &str = "ambience-scene.json";
const MAPPING_FILE: &str = "ambience-mapping.json";
const DATASET_FILE: &str = "personalisation-data.json";
const PERSONALISATION_FILE: &str = "personalisation.json";
const SHUTDOWN_WAIT: Duration = Duration::from_millis(300);

pub struct AmbienceRuntime {
    pub hub: OutputHub,
    pub engine: Engine,
    pub settings: AmbienceSettings,
    settings_path: PathBuf,
    scene_path: PathBuf,
    ticking: bool,
    pub mapping_profile: MappingProfile,
    mapping_path: PathBuf,
    selector_current: Option<String>,
    pub mapping_rev: u64,
    last_intention: Option<VisualIntention>,
    pub candidate_shared: Arc<Mutex<Option<GrammarProgram>>>,
    pub generating_flag: Arc<AtomicBool>,
    pub dataset: TrainingDataset,
    pub bundle: PersonalisationBundle,
    pub settings_recovered: bool,
    pub stage_recovered: bool,
    dataset_path: PathBuf,
    bundle_path: PathBuf,
    pub training_flag: Arc<AtomicBool>,
}

/// loads persisted unlock state and the last scene from `app_data_dir`
pub fn load(app_data_dir: PathBuf) -> Mutex<AmbienceRuntime> {
    let settings_path = app_data_dir.join(SETTINGS_FILE);
    let scene_path = app_data_dir.join(SCENE_FILE);
    let mapping_path = app_data_dir.join(MAPPING_FILE);
    let dataset_path = app_data_dir.join(DATASET_FILE);
    let bundle_path = app_data_dir.join(PERSONALISATION_FILE);
    let settings_parsed = std::fs::read_to_string(&settings_path)
        .ok()
        .and_then(|t| serde_json::from_str::<Value>(&t).ok());
    let settings_recovered = settings_path.exists() && settings_parsed.is_none();
    let settings = settings_parsed
        .as_ref()
        .map(|v| AmbienceSettings {
            unlocked: v["unlocked"].as_bool().unwrap_or(false),
            last_mode: v["last_mode"].as_str().map(str::to_string),
            mapping_enabled: v["mapping_enabled"].as_bool().unwrap_or(false),
            generative_enabled: v["generative_enabled"].as_bool().unwrap_or(false),
            spatial_enabled: v["spatial_enabled"].as_bool().unwrap_or(false),
            learning_enabled: v["learning_enabled"].as_bool().unwrap_or(false),
        })
        .unwrap_or_default();
    let (stage_layout, stage_recovered) =
        match settings_parsed.as_ref().and_then(|v| v.get("stage")) {
            None => (StageLayout::default(), false),
            Some(value) => match serde_json::from_value::<StageDoc>(value.clone())
                .map_err(|e| e.to_string())
                .and_then(StageLayout::from_doc)
            {
                Ok(layout) => (layout, false),
                Err(_) => (StageLayout::default(), true),
            },
        };
    let mapping_profile = std::fs::read_to_string(&mapping_path)
        .ok()
        .and_then(|t| MappingProfile::from_json(&t).ok())
        .unwrap_or_else(|| mapping::builtin_profile("Balanced").expect("builtin preset"));
    let dataset = std::fs::read_to_string(&dataset_path)
        .ok()
        .and_then(|t| TrainingDataset::from_json(&t).ok())
        .unwrap_or_default();
    let bundle = std::fs::read_to_string(&bundle_path)
        .ok()
        .and_then(|t| PersonalisationBundle::from_json(&t).ok())
        .unwrap_or_default();

    let mut engine = Engine::new();
    let mut scene_loaded = false;
    if let Ok(text) = std::fs::read_to_string(&scene_path) {
        scene_loaded = engine.load_scene_json(&text).is_ok();
    }
    if !scene_loaded && settings.unlocked {
        let _ = engine.add_layer("flowing");
    }
    engine.set_spatial_enabled(settings.spatial_enabled);
    engine.set_stage_layout(stage_layout);

    let rt = AmbienceRuntime {
        hub: OutputHub::new(),
        engine,
        settings,
        settings_path,
        scene_path,
        ticking: false,
        mapping_profile,
        mapping_path,
        selector_current: None,
        mapping_rev: 0,
        last_intention: None,
        candidate_shared: Arc::new(Mutex::new(None)),
        generating_flag: Arc::new(AtomicBool::new(false)),
        dataset,
        bundle,
        settings_recovered,
        stage_recovered,
        dataset_path,
        bundle_path,
        training_flag: Arc::new(AtomicBool::new(false)),
    };
    rt.persist_scene();
    Mutex::new(rt)
}

impl AmbienceRuntime {
    fn persist(&self) {
        if let Some(dir) = self.settings_path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let v = json!({
            "unlocked": self.settings.unlocked,
            "last_mode": self.settings.last_mode,
            "mapping_enabled": self.settings.mapping_enabled,
            "generative_enabled": self.settings.generative_enabled,
            "learning_enabled": self.settings.learning_enabled,
            "spatial_enabled": self.settings.spatial_enabled,
            "stage": self.engine.stage_doc(),
        });
        let _ = std::fs::write(&self.settings_path, v.to_string());
    }

    fn persist_mapping(&self) {
        if let Some(dir) = self.mapping_path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let _ = std::fs::write(&self.mapping_path, self.mapping_profile.to_json());
    }

    fn persist_dataset(&self) {
        if let Some(dir) = self.dataset_path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let _ = std::fs::write(&self.dataset_path, self.dataset.to_json());
    }

    fn persist_bundle(&self) {
        if let Some(dir) = self.bundle_path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let _ = std::fs::write(&self.bundle_path, self.bundle.to_json());
    }

    /// writes the current layer stack so the page reopens where it was left
    fn persist_scene(&self) {
        if !self.settings.unlocked {
            return;
        }
        if let Some(dir) = self.scene_path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let _ = std::fs::write(&self.scene_path, self.engine.scene_json());
    }
}

fn lock(state: &Mutex<AmbienceRuntime>) -> MutexGuard<'_, AmbienceRuntime> {
    state.lock().unwrap_or_else(|e| e.into_inner())
}

// JSON views –––––––––––––––––––––––––––––––––––––––––––––––––––––––

fn health_label(h: Option<Health>) -> &'static str {
    match h {
        Some(Health::Ok) => "ok",
        Some(Health::Failing { .. }) => "failing",
        Some(Health::Stalled) => "stalled",
        Some(Health::Idle) | None => "idle",
    }
}

fn param_json(spec: &ParamSpec, value: Option<ParamValue>) -> Value {
    let base = json!({ "key": spec.key, "label": spec.label, "hint": spec.hint });
    let mut v = base;
    match (&spec.kind, value) {
        (ParamKind::Number { min, max, step }, Some(ParamValue::Number(n))) => {
            v["type"] = json!("number");
            v["min"] = json!(min);
            v["max"] = json!(max);
            v["step"] = json!(step);
            v["value"] = json!(n);
        }
        (ParamKind::Choice { options }, Some(ParamValue::Choice(s))) => {
            v["type"] = json!("choice");
            v["options"] = json!(options);
            v["value"] = json!(s);
        }
        (ParamKind::Colour, Some(ParamValue::Colour(c))) => {
            v["type"] = json!("colour");
            v["value"] = json!(c);
        }
        (ParamKind::Text, Some(ParamValue::Choice(s))) => {
            v["type"] = json!("text");
            v["value"] = json!(s);
        }
        _ => {
            v["type"] = json!("unknown");
        }
    }
    v
}

fn status_json(rt: &AmbienceRuntime) -> Value {
    let now = Instant::now();
    let state = match rt.engine.state() {
        SessionState::Idle => "idle",
        SessionState::Running { .. } => "running",
        SessionState::Stopping { .. } => "stopping",
    };
    let attached = rt.hub.attached_devices();
    let devices: Vec<Value> = attached
        .iter()
        .map(|d| {
            json!({
                "id": d,
                "owner": rt.hub.owner_of(d),
                "health": health_label(rt.hub.health(d, now, STALL_TIMEOUT)),
            })
        })
        .collect();
    let stage_devices: Vec<Value> = attached
        .iter()
        .enumerate()
        .map(|(index, d)| {
            let entry = rt.engine.stage_layout().get(d);
            json!({
                "id": d,
                "x": entry.map_or((index * 10) as i32, |e| e.x),
                "y": entry.map_or(0, |e| e.y),
                "rotation": entry.map_or(0, |e| e.rotation),
                "layer": entry.map_or(index as u32, |e| e.layer),
                "model": entry.and_then(|e| e.model.clone()).unwrap_or_else(|| "auto".to_string()),
                "firmware": entry.and_then(|e| e.firmware.clone()).unwrap_or_else(|| "auto".to_string()),
            })
        })
        .collect();
    let layers: Vec<Value> = rt
        .engine
        .layers()
        .iter()
        .map(|l| {
            let params: Vec<Value> = l
                .mode
                .schema()
                .iter()
                .map(|s| param_json(s, l.mode.param(s.key)))
                .collect();
            json!({
                "id": l.id,
                "mode": l.mode_id,
                "label": l.mode.label(),
                "blend": l.blend.as_str(),
                "opacity": l.opacity,
                "enabled": l.enabled,
                "error": l.error,
                "params": params,
            })
        })
        .collect();
    // mode registry is static per build: cache construction
    static MODE_LIST: std::sync::OnceLock<Vec<Value>> = std::sync::OnceLock::new();
    let mode_list: Vec<Value> = MODE_LIST
        .get_or_init(|| {
            modes::MODE_IDS
                .iter()
                .filter_map(|id| modes::create(id))
                .map(|m| json!({ "id": m.id(), "label": m.label(), "kind": m.kind().as_str() }))
                .collect()
        })
        .clone();
    let leases: Vec<&str> = rt
        .engine
        .leases()
        .iter()
        .map(|l| l.device.as_str())
        .collect();

    let (cw, ch) = rt.engine.canvas_size();
    let spatial_json = json!({
        "enabled": rt.settings.spatial_enabled,
        "canvas_width": cw,
        "canvas_height": ch,
        "devices": rt.engine.device_origins().iter().map(|(d, x, y)| json!({ "id": d, "origin_x": x, "origin_y": y })).collect::<Vec<_>>(),
    });
    let stage_json = json!({
        "ambience_stage": STAGE_VERSION,
        "devices": stage_devices,
    });
    json!({
        "unlocked": rt.settings.unlocked,
        "state": state,
        "devices": devices,
        "layers": layers,
        "modes": mode_list,
        "leases": leases,
        "last_mode": rt.settings.last_mode,
        "mapping": mapping_status_json(rt),
        "generative": generative_status_json(rt),
        "personalisation": personalisation_status_json(rt),
        "settings_recovered": rt.settings_recovered,
        "stage_recovered": rt.stage_recovered,
        "spatial": spatial_json,
        "stage": stage_json,
    })
}

fn personalisation_status_json(rt: &AmbienceRuntime) -> Value {
    let mut counts: std::collections::BTreeMap<String, usize> = std::collections::BTreeMap::new();
    for e in &rt.dataset.examples {
        *counts
            .entry(format!("{}.{}", e.domain, e.kind))
            .or_insert(0) += 1;
    }
    let perception = json!({
        "primary_id": rt.bundle.primary_perception,
        "profiles": rt.bundle.perception_library.iter().map(|e| json!({
            "id": e.meta.id,
            "name": e.meta.name,
            "author": e.meta.author,
            "licence": e.meta.licence,
            "attribution": e.meta.attribution,
            "version": e.profile.version,
            "parent_version": e.profile.parent_version,
            "enabled": e.enabled,
            "weight": e.weight,
            "is_primary": rt.bundle.primary_perception.as_deref() == Some(e.meta.id.as_str()),
            "outputs": e.profile.head.outputs,
            "alpha": e.profile.head.alpha,
            "metrics": e.profile.metrics,
        })).collect::<Vec<_>>(),
    });
    let visual = json!({
        "primary_id": rt.bundle.primary_visual,
        "profiles": rt.bundle.visual_library.iter().map(|e| json!({
            "id": e.meta.id,
            "name": e.meta.name,
            "author": e.meta.author,
            "licence": e.meta.licence,
            "attribution": e.meta.attribution,
            "version": e.profile.version,
            "parent_version": e.profile.parent_version,
            "enabled": e.enabled,
            "weight": e.weight,
            "is_primary": rt.bundle.primary_visual.as_deref() == Some(e.meta.id.as_str()),
            "outputs": e.profile.head.outputs,
            "alpha": e.profile.head.alpha,
            "mode_bias": e.profile.mode_bias,
            "metrics": e.profile.metrics,
        })).collect::<Vec<_>>(),
    });
    let examples_total = rt.dataset.examples.len();
    let recent_examples: Vec<&TrainingExample> = rt
        .dataset
        .examples
        .iter()
        .skip(examples_total.saturating_sub(200))
        .collect();
    json!({
        "learning_enabled": rt.settings.learning_enabled,
        "training": rt.training_flag.load(Ordering::Relaxed),
        "examples": recent_examples,
        "examples_total": examples_total,
        "counts": counts,
        "perception": perception,
        "visual": visual,
    })
}

/// pushes the enabled perception composition into the audio service
/// (which applies it on every perception read)
pub fn sync_perception_profile(app: &AppHandle) {
    let profiles = {
        let state = app.state::<Mutex<AmbienceRuntime>>();
        let guard = lock(&state);
        let profiles = guard.bundle.enabled_perception();
        drop(guard);
        profiles
    };
    if let Some(service) = app.try_state::<crate::audio::AudioService>() {
        service.set_perception_profiles(profiles);
    }
}

/// appends an auto-captured example when learning is enabled
/// manual teaching goes through `ambience_example_add` instead
fn capture_example(app: &AppHandle, rt: &mut AmbienceRuntime, mut example: TrainingExample) {
    if !rt.settings.learning_enabled {
        return;
    }
    let perception = app
        .try_state::<crate::audio::AudioService>()
        .map(|s| s.perception_snapshot())
        .unwrap_or_default();
    example.timestamp_s = perception.timestamp_s;
    if rt.dataset.add(example).is_ok() {
        rt.persist_dataset();
    }
}

fn generative_status_json(rt: &AmbienceRuntime) -> Value {
    let candidate = rt
        .candidate_shared
        .lock()
        .ok()
        .and_then(|c| c.clone())
        .and_then(|p| serde_json::to_value(p).ok());
    json!({
        "enabled": rt.settings.generative_enabled,
        "candidate": candidate,
        "generating": rt.generating_flag.load(Ordering::Relaxed),
    })
}

fn mapping_status_json(rt: &AmbienceRuntime) -> Value {
    json!({
        "enabled": rt.settings.mapping_enabled,
        "profile": serde_json::to_value(&rt.mapping_profile).unwrap_or(Value::Null),
        "intention": rt.last_intention.as_ref().map(|i| serde_json::to_value(i).unwrap_or(Value::Null)),
        "presets": mapping::builtin_names(),
        "rev": rt.mapping_rev,
    })
}

/// converts a JSON value from the UI into a typed parameter value
fn json_to_param(v: &Value) -> Result<ParamValue, String> {
    super::scene::param_from_json(v)
}

// tick thread ––––––––––––––––––––––––––––––––––––––––––––––––––––––

/// starts the single tick thread if it is not already running. the thread
/// renders, submits, and publishes the preview. it exits once the engine goes idle
fn ensure_ticking(app: &AppHandle) {
    {
        let state = app.state::<Mutex<AmbienceRuntime>>();
        let mut rt = lock(&state);
        if rt.ticking {
            return;
        }
        rt.ticking = true;
    }
    let app = app.clone();
    std::thread::Builder::new()
        .name("ambience-tick".into())
        .spawn(move || {
            let mut intention_tick = 0u64;
            loop {
                // emits are collected under the lock but sent after it drops
                let mut pending_emits: Vec<(&'static str, Value)> = Vec::new();
                let keep_going = {
                    // snapshot audio before taking the ambience lock
                    let audio = app
                        .try_state::<crate::audio::AudioService>()
                        .map(|s| s.snapshot())
                        .unwrap_or_default();
                    let perception = app
                        .try_state::<crate::audio::AudioService>()
                        .map(|s| s.perception_snapshot())
                        .unwrap_or_default();
                    let state = app.state::<Mutex<AmbienceRuntime>>();
                    let mut guard = lock(&state);
                    let rt = &mut *guard;
                    rt.engine.set_audio(audio);
                    if rt.settings.mapping_enabled {
                        let mut intention = mapping::evaluate(&rt.mapping_profile, &perception);
                        let enabled_visual = rt.bundle.enabled_visual();
                        let mode_bias = combine_mode_bias(&enabled_visual);
                        let chosen = select_with_bias(
                            &rt.mapping_profile,
                            &perception,
                            rt.selector_current.as_deref(),
                            &mode_bias,
                        );
                        if !chosen.is_empty() {
                            intention.selected_mode = chosen.clone();
                            rt.selector_current = Some(chosen);
                        }
                        intention = apply_visual_profiles(&intention, &perception, &enabled_visual);
                        rt.last_intention = Some(intention.clone());
                        rt.engine.set_intention(Some(intention));
                    } else {
                        rt.engine.set_intention(None);
                    }
                    let report = rt
                        .engine
                        .tick(Instant::now(), clock::now_utc_unix(), &mut rt.hub);
                    let running = rt.engine.is_running();
                    if !running {
                        rt.ticking = false;
                    }

                    if running {
                        if let Some(scene) = rt.engine.last_scene() {
                            // Preview shows the first leased device's view.
                            let view = rt.engine.preview_view();
                            let pads: Vec<Value> = sysex::sample_frame_view(scene, &view)
                                .into_iter()
                                .map(|p| json!({ "pad": p.pad, "rgb": p.rgb }))
                                .collect();
                            pending_emits.push(("ambience:frame", json!({ "pads": pads })));
                        }
                        intention_tick += 1;
                        if intention_tick % 15 == 0 {
                            if let Some(i) = &rt.last_intention {
                                if let Ok(v) = serde_json::to_value(i) {
                                    pending_emits.push(("ambience:intention", v));
                                }
                            }
                        }
                    }
                    if report.finished_stop {
                        pending_emits.push(("ambience:state", Value::Null));
                    }
                    running
                };
                for (event, payload) in pending_emits {
                    let _ = app.emit(event, payload);
                }
                if !keep_going {
                    break;
                }
                std::thread::sleep(TICK_PERIOD);
            }
        })
        .expect("spawn ambience tick thread");
}

// commands –––––––––––––––––––––––––––––––––––––––––––––––––––––––––

#[tauri::command]
pub fn ambience_status(state: State<'_, Mutex<AmbienceRuntime>>) -> Value {
    status_json(&lock(&state))
}

#[tauri::command]
pub fn ambience_unlock(state: State<'_, Mutex<AmbienceRuntime>>, code: String) -> bool {
    let mut rt = lock(&state);
    let unlocked = rt.settings.try_unlock(&code);
    if unlocked {
        if rt.engine.layers().is_empty() {
            let _ = rt.engine.add_layer("flowing");
        }
        rt.persist();
        rt.persist_scene();
    }
    unlocked
}

#[tauri::command]
pub fn ambience_list_outputs(
    state: State<'_, Mutex<AmbienceRuntime>>,
) -> Result<Vec<String>, String> {
    if !lock(&state).settings.unlocked {
        return Err("locked".into());
    }
    Ok(midir_sink::list_outputs())
}

/// parses an optional manual >model override
fn parse_model_arg(model: Option<&str>) -> Result<Option<LaunchpadModel>, String> {
    match model.map(str::trim) {
        None => Ok(None),
        Some(value) if value.is_empty() || value.eq_ignore_ascii_case("auto") => Ok(None),
        Some(id) => LaunchpadModel::from_id(id)
            .filter(|m| m.output_supported())
            .map(Some)
            .ok_or_else(|| format!("unknown model '{id}'")),
    }
}

/// parses an optional manual >firmware override
fn parse_firmware_arg(firmware: Option<&str>) -> Result<Option<Firmware>, String> {
    match firmware.map(str::trim) {
        None => Ok(None),
        Some(value) if value.is_empty() || value.eq_ignore_ascii_case("auto") => Ok(None),
        Some(id) => Firmware::from_id(id)
            .filter(|f| *f != Firmware::Unknown)
            .map(Some)
            .ok_or_else(|| format!("unknown firmware '{id}'")),
    }
}

/// resolves the output profile for a port
fn profile_for_port(
    port_name: &str,
    model: Option<LaunchpadModel>,
    firmware: Option<Firmware>,
) -> DeviceProfile {
    let force_capability_query = firmware == Some(Firmware::CoreFw);
    let detected =
        crate::launchpad::commands::identify_endpoint_forced(port_name, force_capability_query);
    if detected.model != LaunchpadModel::Unknown {
        detected.with_manual_overrides(model, firmware)
    } else {
        DeviceProfile::from_manual(
            model.unwrap_or(LaunchpadModel::ProMk1),
            firmware.unwrap_or(Firmware::Stock),
            Some(port_name.to_string()),
            "No Device Inquiry reply; Ambience defaulted to the manual profile or the Launchpad Pro Mk1 protocol.",
        )
    }
}

/// best-effort restore of a device's previous worker after a failed I/O change
fn restore_device(
    rt: &mut AmbienceRuntime,
    device: &str,
    stored: Option<(Option<String>, Option<String>)>,
) {
    let (model, firmware) = stored.unwrap_or((None, None));
    let model = model.as_deref().and_then(LaunchpadModel::from_id);
    let firmware = firmware.as_deref().and_then(Firmware::from_id);
    let profile = profile_for_port(device, model, firmware);
    if let Ok(sink) = midir_sink::open(device) {
        let _ =
            rt.hub
                .attach_device_with_profile(device, Box::new(sink), DEVICE_MIN_INTERVAL, profile);
    }
}

/// attaches a MIDI output. the port name is the device id
#[tauri::command]
pub fn ambience_attach_device(
    state: State<'_, Mutex<AmbienceRuntime>>,
    port_name: String,
    model: Option<String>,
    firmware: Option<String>,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    let stored = rt
        .engine
        .stage_layout()
        .get(&port_name)
        .map(|d| (d.model.clone(), d.firmware.clone()));
    let explicit_io = model.is_some() || firmware.is_some();
    let resolved_model = match model.as_deref() {
        None => parse_model_arg(stored.as_ref().and_then(|(m, _)| m.as_deref()))?,
        Some(value) => parse_model_arg(Some(value))?,
    };
    let resolved_firmware = match firmware.as_deref() {
        None => parse_firmware_arg(stored.as_ref().and_then(|(_, f)| f.as_deref()))?,
        Some(value) => parse_firmware_arg(Some(value))?,
    };
    let profile = profile_for_port(&port_name, resolved_model, resolved_firmware);
    let sink = midir_sink::open(&port_name)?;
    rt.hub
        .attach_device_with_profile(&port_name, Box::new(sink), DEVICE_MIN_INTERVAL, profile)?;
    rt.engine.ensure_stage_device(&port_name);
    if explicit_io {
        let final_model = if model.is_some() {
            resolved_model.map(|m| m.id().to_string())
        } else {
            stored.as_ref().and_then(|(m, _)| m.clone())
        };
        let final_firmware = if firmware.is_some() {
            resolved_firmware.map(|f| f.id().to_string())
        } else {
            stored.as_ref().and_then(|(_, f)| f.clone())
        };
        rt.engine
            .set_device_io(&port_name, final_model, final_firmware)?;
    }
    rt.persist();
    Ok(status_json(&rt))
}

#[tauri::command]
pub fn ambience_detach_device(
    state: State<'_, Mutex<AmbienceRuntime>>,
    device: String,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if rt.engine.leases().iter().any(|l| l.device == device) {
        return Err("stop Ambience before removing this device".into());
    }
    rt.hub.detach_device(&device, SHUTDOWN_WAIT);
    Ok(status_json(&rt))
}

/// moves or rotates an attached device on the Ambience stage layout
#[tauri::command]
pub fn ambience_stage_update_placement(
    state: State<'_, Mutex<AmbienceRuntime>>,
    device: String,
    x: i64,
    y: i64,
    rotation: i64,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    if !rt.hub.attached_devices().contains(&device) {
        return Err(format!("unknown device {device}"));
    }
    rt.engine.ensure_stage_device(&device);
    rt.engine.set_device_placement(&device, x, y, rotation)?;
    rt.persist();
    Ok(status_json(&rt))
}

/// changes a device's z-order (`front`, `forward`, `backward`, `back`)
#[tauri::command]
pub fn ambience_stage_reorder(
    state: State<'_, Mutex<AmbienceRuntime>>,
    device: String,
    action: String,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    if !rt.hub.attached_devices().contains(&device) {
        return Err(format!("unknown device {device}"));
    }
    let action =
        ReorderAction::parse(&action).ok_or_else(|| format!("unknown stage action '{action}'"))?;
    rt.engine.ensure_stage_device(&device);
    rt.engine.reorder_stage_device(&device, action)?;
    rt.persist();
    Ok(status_json(&rt))
}

/// resets all attached devices to the automatic row layout
#[tauri::command]
pub fn ambience_stage_reset_layout(
    state: State<'_, Mutex<AmbienceRuntime>>,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    let ids = rt.hub.attached_devices();
    for id in &ids {
        rt.engine.ensure_stage_device(id);
    }
    rt.engine.reset_stage_layout(&ids);
    rt.persist();
    Ok(status_json(&rt))
}

/// sets a device's manual hardware model and firmware overrides and re-opens
/// its output worker with the resulting protocol profile
#[tauri::command]
pub fn ambience_stage_set_io(
    state: State<'_, Mutex<AmbienceRuntime>>,
    device: String,
    model: String,
    firmware: String,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    if !rt.hub.attached_devices().contains(&device) {
        return Err(format!("unknown device {device}"));
    }
    if rt.engine.leases().iter().any(|l| l.device == device) {
        return Err("stop Ambience before changing this device's I/O".into());
    }
    if let Some(owner) = rt.hub.owner_of(&device) {
        if owner != RUNTIME_ID {
            return Err(format!("{device} is in use by {owner}; take it over first"));
        }
    }
    let parsed_model = parse_model_arg(Some(&model))?;
    let parsed_firmware = parse_firmware_arg(Some(&firmware))?;
    let model_id = parsed_model.map(|m| m.id().to_string());
    let firmware_id = parsed_firmware.map(|f| f.id().to_string());
    let stored = rt
        .engine
        .stage_layout()
        .get(&device)
        .map(|d| (d.model.clone(), d.firmware.clone()));
    let current = (
        stored.as_ref().and_then(|(m, _)| m.clone()),
        stored.as_ref().and_then(|(_, f)| f.clone()),
    );
    if current == (model_id.clone(), firmware_id.clone()) {
        return Ok(status_json(&rt));
    }
    let profile = profile_for_port(&device, parsed_model, parsed_firmware);
    rt.hub.detach_device(&device, SHUTDOWN_WAIT);
    let sink = match midir_sink::open(&device) {
        Ok(sink) => sink,
        Err(err) => {
            restore_device(&mut rt, &device, stored);
            return Err(err);
        }
    };
    if let Err(err) =
        rt.hub
            .attach_device_with_profile(&device, Box::new(sink), DEVICE_MIN_INTERVAL, profile)
    {
        restore_device(&mut rt, &device, stored);
        return Err(err);
    }
    rt.engine.ensure_stage_device(&device);
    rt.engine.set_device_io(&device, model_id, firmware_id)?;
    rt.persist();
    Ok(status_json(&rt))
}

/// rebinds an attached device to a different MIDI output port, keeping its
/// stage layout and I/O overrides
#[tauri::command]
pub fn ambience_rebind_device(
    state: State<'_, Mutex<AmbienceRuntime>>,
    device: String,
    port_name: String,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    let new_port = port_name.trim().to_string();
    if new_port.is_empty() {
        return Err("no output port selected".into());
    }
    if new_port == device {
        return Ok(status_json(&rt));
    }
    let attached = rt.hub.attached_devices();
    if !attached.contains(&device) {
        return Err(format!("unknown device {device}"));
    }
    if rt.engine.leases().iter().any(|l| l.device == device) {
        return Err("stop Ambience before changing this device's I/O".into());
    }
    if let Some(owner) = rt.hub.owner_of(&device) {
        if owner != RUNTIME_ID {
            return Err(format!("{device} is in use by {owner}; take it over first"));
        }
    }
    if attached.contains(&new_port) {
        return Err(format!("{new_port} is already attached"));
    }
    let stored = rt
        .engine
        .stage_layout()
        .get(&device)
        .map(|d| (d.model.clone(), d.firmware.clone()));
    let model = stored
        .as_ref()
        .and_then(|(m, _)| m.as_deref())
        .and_then(LaunchpadModel::from_id);
    let firmware = stored
        .as_ref()
        .and_then(|(_, f)| f.as_deref())
        .and_then(Firmware::from_id);
    let profile = profile_for_port(&new_port, model, firmware);
    let sink = midir_sink::open(&new_port)?;
    rt.hub
        .attach_device_with_profile(&new_port, Box::new(sink), DEVICE_MIN_INTERVAL, profile)?;
    rt.hub.detach_device(&device, SHUTDOWN_WAIT);
    if !rt.engine.rename_stage_device(&device, &new_port) {
        rt.engine.ensure_stage_device(&new_port);
    }
    rt.persist();
    Ok(status_json(&rt))
}

/// takes over a device from another runtime
#[tauri::command]
pub fn ambience_handover_device(
    state: State<'_, Mutex<AmbienceRuntime>>,
    device: String,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    if rt.engine.is_running() {
        return Err("stop Ambience before taking over a device".into());
    }
    match rt.hub.owner_of(&device).map(str::to_string) {
        None => return Err(format!("{device} has no owner to hand over from")),
        Some(current) if current == RUNTIME_ID => return Ok(status_json(&rt)),
        Some(current) => {
            rt.hub.handover(&device, &current, RUNTIME_ID)?;
        }
    }
    Ok(status_json(&rt))
}

#[tauri::command]
pub fn ambience_add_layer(
    state: State<'_, Mutex<AmbienceRuntime>>,
    mode: String,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    if mode == "generated" && !rt.settings.generative_enabled {
        return Err("enable Generative mode before adding a Generated layer".into());
    }
    rt.engine.add_layer(&mode)?;
    rt.settings.last_mode = Some(mode);
    rt.persist();
    rt.persist_scene();
    Ok(status_json(&rt))
}

/// duplicates a layer directly above itself and keeps every mode setting
#[tauri::command]
pub fn ambience_duplicate_layer(
    state: State<'_, Mutex<AmbienceRuntime>>,
    id: String,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    rt.engine.duplicate_layer(&id)?;
    rt.persist_scene();
    Ok(status_json(&rt))
}

#[tauri::command]
pub fn ambience_remove_layer(
    state: State<'_, Mutex<AmbienceRuntime>>,
    id: String,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    rt.engine.remove_layer(&id);
    rt.persist_scene();
    Ok(status_json(&rt))
}

#[tauri::command]
pub fn ambience_move_layer(
    state: State<'_, Mutex<AmbienceRuntime>>,
    id: String,
    to: usize,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    rt.engine.move_layer(&id, to);
    rt.persist_scene();
    Ok(status_json(&rt))
}

/// updates one layer field: "enabled" (bool), "opacity" (number), "blend"
/// (string), or "param" (with `key`, and a value of the matching type)
#[tauri::command]
pub fn ambience_set_layer(
    app: AppHandle,
    state: State<'_, Mutex<AmbienceRuntime>>,
    id: String,
    field: String,
    value: Value,
    key: Option<String>,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    let effect_choice = if field == "param" && key.as_deref() == Some("engine_mode") {
        let is_adaptive = rt
            .engine
            .layers()
            .iter()
            .any(|l| l.id == id && l.mode_id == "adaptive");
        if is_adaptive {
            value.as_str().map(str::to_string)
        } else {
            None
        }
    } else {
        None
    };
    match field.as_str() {
        "enabled" => rt
            .engine
            .set_layer_enabled(&id, value.as_bool().ok_or("enabled must be a boolean")?)?,
        "opacity" => rt.engine.set_layer_opacity(
            &id,
            value.as_f64().ok_or("opacity must be a number")? as f32,
        )?,
        "blend" => {
            let s = value.as_str().ok_or("blend must be a string")?;
            let mode = BlendMode::parse(s).ok_or_else(|| format!("unknown blend '{s}'"))?;
            rt.engine.set_layer_blend(&id, mode)?;
        }
        "param" => {
            let key = key.ok_or("param needs a key")?;
            rt.engine
                .set_layer_param(&id, &key, json_to_param(&value)?)?;
        }
        other => return Err(format!("unknown layer field '{other}'")),
    }
    if let Some(choice) = effect_choice {
        let perception = app
            .try_state::<crate::audio::AudioService>()
            .map(|s| s.perception_snapshot())
            .unwrap_or_default();
        let intention = rt
            .last_intention
            .clone()
            .unwrap_or_else(VisualIntention::baseline);
        capture_example(
            &app,
            &mut rt,
            TrainingExample {
                domain: "visual".into(),
                kind: "effect_override".into(),
                source: "auto_effect".into(),
                inputs: visual_inputs_map(&perception, &intention),
                choice: Some(choice),
                note: "Adaptive effect manually overridden".into(),
                ..Default::default()
            },
        );
    }
    rt.persist_scene();
    Ok(status_json(&rt))
}

#[tauri::command]
pub fn ambience_start(
    app: AppHandle,
    state: State<'_, Mutex<AmbienceRuntime>>,
    devices: Vec<String>,
) -> Result<Value, String> {
    let report = {
        let mut guard = lock(&state);
        let rt = &mut *guard;
        let refs: Vec<&str> = devices.iter().map(String::as_str).collect();
        rt.engine.start(Instant::now(), &mut rt.hub, &refs)?
    };
    ensure_ticking(&app);
    let rt = lock(&state);
    Ok(json!({
        "claimed": report.claimed,
        "skipped": report.skipped,
        "status": status_json(&rt),
    }))
}

/// fades out, then releases the devices
#[tauri::command]
pub fn ambience_stop(state: State<'_, Mutex<AmbienceRuntime>>) -> Result<Value, String> {
    let mut rt = lock(&state);
    rt.engine.request_stop(Instant::now())?;
    Ok(status_json(&rt))
}

/// the current layer stack as a versioned scene document (text)
#[tauri::command]
pub fn ambience_scene_text(state: State<'_, Mutex<AmbienceRuntime>>) -> String {
    lock(&state).engine.scene_json()
}

/// replaces the layer stack from scene text
#[tauri::command]
pub fn ambience_load_scene(
    state: State<'_, Mutex<AmbienceRuntime>>,
    text: String,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    let report = rt.engine.load_scene_json(&text)?;
    rt.persist_scene();
    let rejected: Vec<Value> = report
        .rejected
        .iter()
        .map(|(layer, key, reason)| json!({ "layer": layer, "key": key, "reason": reason }))
        .collect();
    let ignored: Vec<Value> = report
        .ignored
        .iter()
        .map(|(layer, key)| json!({ "layer": layer, "key": key }))
        .collect();
    Ok(json!({
        "skipped_layers": report.skipped_layers,
        "ignored": ignored,
        "rejected": rejected,
        "status": status_json(&rt),
    }))
}

/// the layer's palette as a versioned document (text)
#[tauri::command]
pub fn ambience_palette_json(
    state: State<'_, Mutex<AmbienceRuntime>>,
    layer_id: String,
) -> Result<String, String> {
    lock(&state).engine.layer_palette_json(&layer_id)
}

/// replaces the layer's palette from document text
#[tauri::command]
pub fn ambience_set_palette_json(
    state: State<'_, Mutex<AmbienceRuntime>>,
    layer_id: String,
    text: String,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    rt.engine.set_layer_palette_json(&layer_id, &text)?;
    rt.persist_scene();
    Ok(status_json(&rt))
}

/// the bundled starter scenes for the "Start from" picker
#[tauri::command]
pub fn ambience_list_scenes() -> Vec<Value> {
    scenes::builtin()
        .into_iter()
        .map(|s| {
            json!({
                "id": s.id,
                "label": s.label,
                "description": s.description,
                "layers": s.scene.layers.len(),
            })
        })
        .collect()
}

/// replaces the layer stack with a bundled scene
#[tauri::command]
pub fn ambience_load_starter(
    state: State<'_, Mutex<AmbienceRuntime>>,
    id: String,
) -> Result<Value, String> {
    let starter = scenes::find(&id).ok_or_else(|| format!("unknown scene '{id}'"))?;
    let mut rt = lock(&state);
    let report = rt.engine.load_scene(starter.scene)?;
    rt.settings.last_mode = rt.engine.layers().last().map(|l| l.mode_id.clone());
    rt.persist();
    rt.persist_scene();
    let rejected: Vec<Value> = report
        .rejected
        .iter()
        .map(|(layer, key, reason)| json!({ "layer": layer, "key": key, "reason": reason }))
        .collect();
    Ok(json!({
        "skipped_layers": report.skipped_layers,
        "rejected": rejected,
        "status": status_json(&rt),
    }))
}

/// colours across one UTC day, from `utc_midnight`, for the preview strip
#[tauri::command]
pub fn ambience_day_strip(
    state: State<'_, Mutex<AmbienceRuntime>>,
    layer_id: String,
    utc_midnight: f64,
    samples: usize,
) -> Result<Vec<[u8; 3]>, String> {
    lock(&state)
        .engine
        .layer_day_strip(&layer_id, utc_midnight, samples.clamp(1, 288))
}

// music-to-visual mapping commands –––––––––––––––––––––––––––––––––

#[tauri::command]
pub fn ambience_mapping_status(state: State<'_, Mutex<AmbienceRuntime>>) -> Value {
    mapping_status_json(&lock(&state))
}

#[tauri::command]
pub fn ambience_mapping_set_enabled(
    state: State<'_, Mutex<AmbienceRuntime>>,
    enabled: bool,
) -> Value {
    let mut rt = lock(&state);
    rt.settings.mapping_enabled = enabled;
    if !enabled {
        rt.selector_current = None;
        rt.last_intention = None;
        rt.engine.set_intention(None);
    }
    rt.persist();
    mapping_status_json(&rt)
}

#[tauri::command]
pub fn ambience_mapping_load_preset(
    state: State<'_, Mutex<AmbienceRuntime>>,
    name: String,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    let profile = mapping::builtin_profile(&name)
        .ok_or_else(|| format!("unknown mapping preset '{name}'"))?;
    rt.mapping_profile = profile;
    rt.selector_current = None;
    rt.mapping_rev += 1;
    rt.persist_mapping();
    Ok(mapping_status_json(&rt))
}

/// the current profile as document text (for Save-As via the UI)
#[tauri::command]
pub fn ambience_mapping_text(state: State<'_, Mutex<AmbienceRuntime>>) -> String {
    lock(&state).mapping_profile.to_json()
}

/// replaces the profile from document text
#[tauri::command]
pub fn ambience_mapping_save(
    app: AppHandle,
    state: State<'_, Mutex<AmbienceRuntime>>,
    text: String,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    let profile = MappingProfile::from_json(&text)?;
    let changed = profile != rt.mapping_profile;
    let old_profile = rt.mapping_profile.clone();
    rt.mapping_profile = profile;
    rt.selector_current = None;
    rt.mapping_rev += 1;
    rt.persist_mapping();
    if changed && rt.settings.learning_enabled {
        let perception = app
            .try_state::<crate::audio::AudioService>()
            .map(|s| s.perception_snapshot())
            .unwrap_or_default();
        let old_intention = mapping::evaluate(&old_profile, &perception);
        let new_intention = mapping::evaluate(&rt.mapping_profile, &perception);
        let targets = super::intention::INTENTION_TARGETS
            .iter()
            .map(|t| (t.to_string(), intention_field(&new_intention, t)))
            .collect();
        capture_example(
            &app,
            &mut rt,
            TrainingExample {
                domain: "visual".into(),
                kind: "mapping_adjustment".into(),
                source: "auto_mapping".into(),
                inputs: visual_inputs_map(&perception, &old_intention),
                targets,
                note: "Mapping profile edited by user".into(),
                ..Default::default()
            },
        );
    }
    Ok(mapping_status_json(&rt))
}

// constrained generative commands ––––––––––––––––––––––––––––––––––

#[tauri::command]
pub fn ambience_generative_status(state: State<'_, Mutex<AmbienceRuntime>>) -> Value {
    generative_status_json(&lock(&state))
}

#[tauri::command]
pub fn ambience_generative_set_enabled(
    state: State<'_, Mutex<AmbienceRuntime>>,
    enabled: bool,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    rt.settings.generative_enabled = enabled;
    rt.persist();
    Ok(generative_status_json(&rt))
}

/// starts generation on a worker thread (never the tick thread)
#[tauri::command]
pub fn ambience_generative_generate(
    app: AppHandle,
    state: State<'_, Mutex<AmbienceRuntime>>,
    seed: u64,
    max_layers: u32,
    max_speed: f32,
    sync_mode: String,
) -> Result<Value, String> {
    let (slot, flag) = {
        let rt = lock(&state);
        if !rt.settings.unlocked {
            return Err("locked".into());
        }
        if !rt.settings.generative_enabled {
            return Err("enable Generative mode first".into());
        }
        if rt.generating_flag.load(Ordering::Relaxed) {
            return Ok(generative_status_json(&rt));
        }
        rt.generating_flag.store(true, Ordering::Relaxed);
        (rt.candidate_shared.clone(), rt.generating_flag.clone())
    };
    let constraints = GenerationConstraints {
        max_layers,
        max_speed,
        sync_mode,
    };
    std::thread::Builder::new()
        .name("aerolux-generate".into())
        .spawn(move || {
            let program = generate_candidate(seed, &constraints);
            if let Ok(mut guard) = slot.lock() {
                *guard = Some(program.clone());
            }
            flag.store(false, Ordering::Relaxed);
            if let Ok(v) = serde_json::to_value(&program) {
                let _ = app.emit("ambience:generated", v);
            }
        })
        .map_err(|e| format!("could not start generation thread: {e}"))?;
    Ok(generative_status_json(&lock(&state)))
}

#[tauri::command]
pub fn ambience_generated_reject(state: State<'_, Mutex<AmbienceRuntime>>) -> Value {
    let rt = lock(&state);
    if let Ok(mut slot) = rt.candidate_shared.lock() {
        *slot = None;
    }
    generative_status_json(&rt)
}

/// preview: renders the program once at `elapsed_s` with the
/// current audio snapshot (silence when nothing is listening)
/// and returns preview pads
#[tauri::command]
pub fn ambience_generated_preview(
    app: AppHandle,
    state: State<'_, Mutex<AmbienceRuntime>>,
    text: String,
    elapsed: f64,
) -> Result<Value, String> {
    if !lock(&state).settings.unlocked {
        return Err("locked".into());
    }
    let program = GrammarProgram::from_json(&text)?;
    let audio = app
        .try_state::<crate::audio::AudioService>()
        .map(|s| s.snapshot())
        .unwrap_or_default();
    let mut mode = modes::create("generated").ok_or("generated mode unavailable")?;
    mode.set_param("program_json", ParamValue::Choice(program.to_json()))?;
    let ctx = super::mode::RenderCtx {
        width: super::frame::GRID,
        height: super::frame::GRID,
        elapsed_s: elapsed.clamp(0.0, 3600.0),
        utc_unix_s: 0.0,
        intention: None,
    };
    let mut frame = super::frame::Frame::new(super::frame::GRID, super::frame::GRID);
    mode.render_audio(&ctx, &audio, &mut frame)?;
    let pads: Vec<Value> = sysex::sample_frame(&frame)
        .into_iter()
        .map(|p| json!({ "pad": p.pad, "rgb": p.rgb }))
        .collect();
    Ok(json!({ "pads": pads }))
}

/// adds the validated program as a new Generated layer
#[tauri::command]
pub fn ambience_generated_add_layer(
    app: AppHandle,
    state: State<'_, Mutex<AmbienceRuntime>>,
    text: String,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    if !rt.settings.generative_enabled {
        return Err("enable Generative mode first".into());
    }
    let program = GrammarProgram::from_json(&text)?;
    let id = rt.engine.add_layer("generated")?;
    rt.engine
        .set_layer_param(&id, "program_json", ParamValue::Choice(program.to_json()))?;
    if rt.settings.learning_enabled {
        let perception = app
            .try_state::<crate::audio::AudioService>()
            .map(|s| s.perception_snapshot())
            .unwrap_or_default();
        let intention = rt
            .last_intention
            .clone()
            .unwrap_or_else(VisualIntention::baseline);
        let n = program.layers.len().max(1) as f32;
        let avg = |f: &dyn Fn(&super::grammar::GrammarLayer) -> f32| {
            program.layers.iter().map(f).sum::<f32>() / n
        };
        let targets = [
            ("movement_speed", avg(&|l| l.speed)),
            (
                "effect_density",
                (program.layers.len() as f32 / 3.0 * 1.2).clamp(0.0, 1.5),
            ),
            ("repetition", avg(&|l| l.repetition as f32) / 4.0),
            ("temporal_variation", avg(&|l| l.sync_amount)),
        ]
        .iter()
        .map(|(k, v)| (k.to_string(), *v))
        .collect();
        capture_example(
            &app,
            &mut rt,
            TrainingExample {
                domain: "visual".into(),
                kind: "generated_edit".into(),
                source: "auto_generated".into(),
                inputs: visual_inputs_map(&perception, &intention),
                targets,
                note: format!("Kept generated program '{}'", program.name),
                ..Default::default()
            },
        );
    }
    rt.persist_scene();
    Ok(status_json(&rt))
}

// personalisation and learning commands ––––––––––––––––––––––––––––

#[tauri::command]
pub fn ambience_personalisation_status(state: State<'_, Mutex<AmbienceRuntime>>) -> Value {
    personalisation_status_json(&lock(&state))
}

#[tauri::command]
pub fn ambience_learning_set_enabled(
    state: State<'_, Mutex<AmbienceRuntime>>,
    enabled: bool,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    rt.settings.learning_enabled = enabled;
    rt.persist();
    Ok(personalisation_status_json(&rt))
}

#[tauri::command]
pub fn ambience_example_add(
    state: State<'_, Mutex<AmbienceRuntime>>,
    text: String,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    let example: TrainingExample =
        serde_json::from_str(&text).map_err(|e| format!("not a training example: {e}"))?;
    rt.dataset.add(example)?;
    rt.persist_dataset();
    Ok(personalisation_status_json(&rt))
}

#[tauri::command]
pub fn ambience_example_remove(
    state: State<'_, Mutex<AmbienceRuntime>>,
    id: String,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    if !rt.dataset.remove(&id) {
        return Err(format!("no example '{id}'"));
    }
    rt.persist_dataset();
    Ok(personalisation_status_json(&rt))
}

#[tauri::command]
pub fn ambience_examples_clear(state: State<'_, Mutex<AmbienceRuntime>>) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    rt.dataset.clear();
    rt.persist_dataset();
    Ok(personalisation_status_json(&rt))
}

/// trains one domain on a worker thread (closed-form ridge over the
/// local dataset; base models untouched)
#[tauri::command]
pub fn ambience_personalisation_train(
    app: AppHandle,
    state: State<'_, Mutex<AmbienceRuntime>>,
    domain: String,
) -> Result<Value, String> {
    let (dataset, next_version, parent_version, flag) = {
        let rt = lock(&state);
        if !rt.settings.unlocked {
            return Err("locked".into());
        }
        if rt.training_flag.load(Ordering::Relaxed) {
            return Ok(personalisation_status_json(&rt));
        }
        let (next, parent) = match domain.as_str() {
            "perception" => (
                rt.bundle
                    .active_perception()
                    .map(|p| p.version + 1)
                    .unwrap_or(1),
                rt.bundle.active_perception().map(|p| p.version),
            ),
            "visual" => (
                rt.bundle
                    .active_visual()
                    .map(|p| p.version + 1)
                    .unwrap_or(1),
                rt.bundle.active_visual().map(|p| p.version),
            ),
            other => return Err(format!("unknown domain '{other}'")),
        };
        rt.training_flag.store(true, Ordering::Relaxed);
        (rt.dataset.clone(), next, parent, rt.training_flag.clone())
    };
    let domain_thread = domain.clone();
    std::thread::Builder::new()
        .name("aerolux-train".into())
        .spawn(move || {
            let result: Result<Value, String> = (|| {
                let refs: Vec<&TrainingExample> =
                    dataset.by_domain(&domain_thread).into_iter().collect();
                match domain_thread.as_str() {
                    "perception" => {
                        let profile = train_perception_profile(&refs, next_version, parent_version)?;
                        let metrics = profile.metrics.clone();
                        let version = profile.version;
                        let state = app.state::<Mutex<AmbienceRuntime>>();
                        {
                            let mut rt = lock(&state);
                            let meta = ProfileMeta::local(
                                &format!("local-perception-v{version}"),
                                &format!("My perception v{version}"),
                                "perception",
                            );
                            rt.bundle.install_trained_perception(meta, profile);
                            rt.persist_bundle();
                        }
                        sync_perception_profile(&app);
                        Ok(json!({ "domain": domain_thread, "version": version, "metrics": metrics }))
                    }
                    _ => {
                        let profile = super::personalisation::train_visual_profile(
                            &refs,
                            next_version,
                            parent_version,
                        )?;
                        let metrics = profile.metrics.clone();
                        let version = profile.version;
                        let state = app.state::<Mutex<AmbienceRuntime>>();
                        {
                            let mut rt = lock(&state);
                            let meta = ProfileMeta::local(
                                &format!("local-visual-v{version}"),
                                &format!("My visual v{version}"),
                                "visual",
                            );
                            rt.bundle.install_trained_visual(meta, profile);
                            rt.persist_bundle();
                        }
                        Ok(json!({ "domain": domain_thread, "version": version, "metrics": metrics }))
                    }
                }
            })();
            flag.store(false, Ordering::Relaxed);
            match result {
                Ok(v) => {
                    let _ = app.emit("ambience:trained", v);
                }
                Err(message) => {
                    let _ = app.emit(
                        "ambience:training-error",
                        json!({ "domain": domain_thread, "message": message }),
                    );
                }
            }
        })
        .map_err(|e| format!("could not start training thread: {e}"))?;
    Ok(personalisation_status_json(&lock(&state)))
}

#[tauri::command]
pub fn ambience_personalisation_revert(
    app: AppHandle,
    state: State<'_, Mutex<AmbienceRuntime>>,
    domain: String,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    rt.bundle.revert(&domain)?;
    if domain == "visual" {
        rt.selector_current = None;
    }
    rt.persist_bundle();
    drop(rt);
    if domain == "perception" {
        sync_perception_profile(&app);
    }
    Ok(personalisation_status_json(&lock(&state)))
}

#[tauri::command]
pub fn ambience_personalisation_clear_profile(
    app: AppHandle,
    state: State<'_, Mutex<AmbienceRuntime>>,
    domain: String,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    rt.bundle.clear_domain(&domain)?;
    if domain == "visual" {
        rt.selector_current = None;
    }
    rt.persist_bundle();
    drop(rt);
    if domain == "perception" {
        sync_perception_profile(&app);
    }
    Ok(personalisation_status_json(&lock(&state)))
}

/// the whole bundle as document text (profile sharing / training on
/// another machine and importing back — the low-hardware path)
#[tauri::command]
pub fn ambience_personalisation_bundle_text(state: State<'_, Mutex<AmbienceRuntime>>) -> String {
    lock(&state).bundle.to_json()
}

#[tauri::command]
pub fn ambience_personalisation_import(
    app: AppHandle,
    state: State<'_, Mutex<AmbienceRuntime>>,
    text: String,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    let bundle = PersonalisationBundle::from_json(&text)?;
    rt.bundle = bundle;
    rt.selector_current = None;
    rt.persist_bundle();
    drop(rt);
    sync_perception_profile(&app);
    Ok(personalisation_status_json(&lock(&state)))
}

// composable portable profiles –––––––––––––––––––––––––––––––––––––

fn peek_kind(text: &str) -> Result<String, String> {
    let v: Value =
        serde_json::from_str(text).map_err(|e| format!("not a profile document: {e}"))?;
    v.get("kind")
        .and_then(|k| k.as_str())
        .map(str::to_string)
        .ok_or_else(|| {
            "profile document has no 'kind' (expected perception-profile or visual-profile)"
                .to_string()
        })
}

/// parses + compatibility-checks a portable profile without
/// installing it (UI preview step before import)
#[tauri::command]
pub fn ambience_profile_preview(
    state: State<'_, Mutex<AmbienceRuntime>>,
    text: String,
) -> Result<Value, String> {
    if !lock(&state).settings.unlocked {
        return Err("locked".into());
    }
    match peek_kind(&text)?.as_str() {
        "perception-profile" => {
            let doc = PerceptionProfileDoc::from_json(&text)?;
            Ok(json!({
                "kind": doc.kind,
                "meta": doc.meta,
                "summary": {
                    "version": doc.profile.version,
                    "outputs": doc.profile.head.outputs,
                    "alpha": doc.profile.head.alpha,
                    "metrics": doc.profile.metrics,
                },
            }))
        }
        "visual-profile" => {
            let doc = VisualProfileDoc::from_json(&text)?;
            Ok(json!({
                "kind": doc.kind,
                "meta": doc.meta,
                "summary": {
                    "version": doc.profile.version,
                    "outputs": doc.profile.head.outputs,
                    "alpha": doc.profile.head.alpha,
                    "mode_bias": doc.profile.mode_bias,
                    "metrics": doc.profile.metrics,
                },
            }))
        }
        other => Err(format!(
            "unknown profile kind '{other}' (expected perception-profile or visual-profile)"
        )),
    }
}

/// installs a previewed portable profile into its domain library
/// (disabled unless the domain was empty)
#[tauri::command]
pub fn ambience_profile_import(
    app: AppHandle,
    state: State<'_, Mutex<AmbienceRuntime>>,
    text: String,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    let domain = match peek_kind(&text)?.as_str() {
        "perception-profile" => {
            let doc = PerceptionProfileDoc::from_json(&text)?;
            rt.bundle
                .install_imported_perception(doc.meta, doc.profile)?;
            "perception"
        }
        "visual-profile" => {
            let doc = VisualProfileDoc::from_json(&text)?;
            rt.bundle.install_imported_visual(doc.meta, doc.profile)?;
            "visual"
        }
        other => return Err(format!("unknown profile kind '{other}'")),
    };
    rt.persist_bundle();
    drop(rt);
    if domain == "perception" {
        sync_perception_profile(&app);
    }
    Ok(personalisation_status_json(&lock(&state)))
}

/// exports one installed profile as a portable document
#[tauri::command]
pub fn ambience_profile_export(
    state: State<'_, Mutex<AmbienceRuntime>>,
    domain: String,
    id: String,
) -> Result<String, String> {
    let rt = lock(&state);
    match domain.as_str() {
        "perception" => {
            let e = rt
                .bundle
                .perception_library
                .iter()
                .find(|e| e.meta.id == id)
                .ok_or_else(|| format!("no perception profile '{id}'"))?;
            Ok(PerceptionProfileDoc {
                kind: "perception-profile".into(),
                format: PerceptionProfileDoc::FORMAT,
                meta: e.meta.clone(),
                profile: e.profile.clone(),
            }
            .to_json())
        }
        "visual" => {
            let e = rt
                .bundle
                .visual_library
                .iter()
                .find(|e| e.meta.id == id)
                .ok_or_else(|| format!("no visual profile '{id}'"))?;
            Ok(VisualProfileDoc {
                kind: "visual-profile".into(),
                format: VisualProfileDoc::FORMAT,
                meta: e.meta.clone(),
                profile: e.profile.clone(),
            }
            .to_json())
        }
        other => Err(format!("unknown domain '{other}'")),
    }
}

#[tauri::command]
pub fn ambience_profile_set_enabled(
    app: AppHandle,
    state: State<'_, Mutex<AmbienceRuntime>>,
    domain: String,
    id: String,
    enabled: bool,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    rt.bundle.set_enabled(&domain, &id, enabled)?;
    rt.persist_bundle();
    drop(rt);
    if domain == "perception" {
        sync_perception_profile(&app);
    }
    Ok(personalisation_status_json(&lock(&state)))
}

#[tauri::command]
pub fn ambience_profile_set_weight(
    app: AppHandle,
    state: State<'_, Mutex<AmbienceRuntime>>,
    domain: String,
    id: String,
    weight: f32,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    rt.bundle.set_weight(&domain, &id, weight)?;
    rt.persist_bundle();
    drop(rt);
    if domain == "perception" {
        sync_perception_profile(&app);
    }
    Ok(personalisation_status_json(&lock(&state)))
}

#[tauri::command]
pub fn ambience_profile_remove(
    app: AppHandle,
    state: State<'_, Mutex<AmbienceRuntime>>,
    domain: String,
    id: String,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    rt.bundle.remove_profile(&domain, &id)?;
    rt.persist_bundle();
    drop(rt);
    if domain == "perception" {
        sync_perception_profile(&app);
    }
    Ok(personalisation_status_json(&lock(&state)))
}

/// toggles spatial strip output (wide canvas across claimed devices)
#[tauri::command]
pub fn ambience_spatial_set_enabled(
    state: State<'_, Mutex<AmbienceRuntime>>,
    enabled: bool,
) -> Result<Value, String> {
    let mut rt = lock(&state);
    if !rt.settings.unlocked {
        return Err("locked".into());
    }
    rt.settings.spatial_enabled = enabled;
    rt.engine.set_spatial_enabled(enabled);
    rt.persist();
    Ok(status_json(&rt))
}

/// called from the app's exit path. blanks and releases immediately
pub fn shutdown_on_exit(app: &AppHandle) {
    if let Some(state) = app.try_state::<Mutex<AmbienceRuntime>>() {
        let mut guard = lock(&state);
        let rt = &mut *guard;
        rt.engine.shutdown(&mut rt.hub);
        rt.persist_scene();
    }
}
