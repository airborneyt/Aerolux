//! src-tauri/src/ambience/engine.rs
//! the Ambience engine

use super::arbiter::Lease;
use super::blend::BlendMode;
use super::compositor::{composite, LayerInput};
use super::frame::{Frame, Rgba, GRID};
use super::intention::VisualIntention;
use super::mode::{AmbienceMode, ParamValue, RenderCtx};
use super::modes;
use super::output::{OutputHub, SubmitOutcome};
use super::palette::doc::PaletteDoc;
use super::scene::{self, LayerDoc, LoadReport, SceneDoc, SCENE_VERSION};
use super::stage::{
    compute_geometry, CanvasGeometry, DeviceView, Placement, ReorderAction, StageDoc, StageLayout,
};
use super::RUNTIME_ID;
use crate::audio::AudioFeatures;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::time::{Duration, Instant};

/// soft limit. advisory: `add_layer` refuses above this
pub const SOFT_LAYER_LIMIT: usize = 4;
/// stop fade
pub const DEFAULT_FADE: Duration = Duration::from_secs(1);
/// how long a blanking frame may take to reach a device before release
pub const BLANK_DRAIN: Duration = Duration::from_millis(250);
/// cross-fade length when the layer stack changes
pub const TRANSITION: Duration = Duration::from_millis(800);

/// a cross-fade from a snapshot of the previous composited frame
struct Transition {
    from: Frame,
    started: Instant,
}

fn ease(t: f64) -> f32 {
    let t = t.clamp(0.0, 1.0) as f32;
    t * t * (3.0 - 2.0 * t)
}

pub struct Layer {
    pub id: String,
    pub mode_id: String,
    pub mode: Box<dyn AmbienceMode>,
    pub blend: BlendMode,
    pub opacity: f32,
    pub enabled: bool,
    pub error: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum SessionState {
    Idle,
    Running { started: Instant },
    Stopping { started: Instant, since: Instant },
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct StartReport {
    pub claimed: Vec<String>,
    pub skipped: Vec<(String, String)>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct TickReport {
    pub rendered_layers: usize,
    pub failed_layers: Vec<String>,
    pub submitted: usize,
    pub finished_stop: bool,
}

pub struct Engine {
    layers: Vec<Layer>,
    leases: Vec<Lease>,
    state: SessionState,
    next_layer_no: u32,
    fade: Duration,
    last_scene: Option<Frame>,
    pending_transition: bool,
    transition: Option<Transition>,
    audio: AudioFeatures,
    intention: Option<VisualIntention>,
    spatial_enabled: bool,
    stage: StageLayout,
}

impl Default for Engine {
    fn default() -> Self {
        Self::new()
    }
}

impl Engine {
    pub fn new() -> Self {
        Self {
            layers: Vec::new(),
            leases: Vec::new(),
            state: SessionState::Idle,
            next_layer_no: 1,
            fade: DEFAULT_FADE,
            last_scene: None,
            pending_transition: false,
            transition: None,
            audio: AudioFeatures::default(),
            intention: None,
            spatial_enabled: false,
            stage: StageLayout::default(),
        }
    }

    /// stores the latest audio snapshot for the next render
    pub fn set_audio(&mut self, audio: AudioFeatures) {
        self.audio = audio.sanitise();
    }

    /// stores the latest visual intention for the next render
    pub fn set_intention(&mut self, intention: Option<VisualIntention>) {
        self.intention = intention.map(|i| i.sanitise());
    }

    pub fn set_spatial_enabled(&mut self, enabled: bool) {
        if self.spatial_enabled != enabled {
            self.spatial_enabled = enabled;
            self.pending_transition = true;
        }
    }

    /// replaces the stage layout (used when loading persisted settings)
    pub fn set_stage_layout(&mut self, layout: StageLayout) {
        if self.stage != layout {
            self.stage = layout;
            self.pending_transition = true;
        }
    }

    pub fn stage_layout(&self) -> &StageLayout {
        &self.stage
    }

    pub fn stage_doc(&self) -> StageDoc {
        self.stage.to_doc()
    }

    /// adds a default stage entry for a newly attached device
    pub fn ensure_stage_device(&mut self, id: &str) {
        if self.stage.ensure(id) {
            self.pending_transition = true;
        }
    }

    pub fn set_device_placement(
        &mut self,
        id: &str,
        x: i64,
        y: i64,
        rotation: i64,
    ) -> Result<bool, String> {
        let changed = self.stage.set_placement(id, x, y, rotation)?;
        if changed {
            self.pending_transition = true;
        }
        Ok(changed)
    }

    pub fn reorder_stage_device(
        &mut self,
        id: &str,
        action: ReorderAction,
    ) -> Result<bool, String> {
        let changed = self.stage.reorder(id, action)?;
        if changed {
            self.pending_transition = true;
        }
        Ok(changed)
    }

    pub fn reset_stage_layout(&mut self, ids: &[String]) -> bool {
        let changed = self.stage.reset_layout(ids);
        if changed {
            self.pending_transition = true;
        }
        changed
    }

    pub fn set_device_io(
        &mut self,
        id: &str,
        model: Option<String>,
        firmware: Option<String>,
    ) -> Result<bool, String> {
        self.stage.set_io(id, model, firmware)
    }

    pub fn rename_stage_device(&mut self, old_id: &str, new_id: &str) -> bool {
        self.stage.rename(old_id, new_id)
    }

    /// per-lease device views
    fn device_views(&self) -> Vec<DeviceView> {
        if self.spatial_enabled && self.leases.len() > 1 {
            let placements: Vec<Placement> = self
                .leases
                .iter()
                .enumerate()
                .map(|(i, lease)| self.stage.placement_or_row(&lease.device, i))
                .collect();
            let geometry: CanvasGeometry = compute_geometry(&placements);
            placements
                .into_iter()
                .map(|placement| DeviceView {
                    placement,
                    geometry,
                })
                .collect()
        } else {
            vec![DeviceView::legacy(); self.leases.len()]
        }
    }

    /// the view used for the single-device preview event (the first leased
    /// device) or the legacy view when no device is leased
    pub fn preview_view(&self) -> DeviceView {
        self.device_views()
            .into_iter()
            .next()
            .unwrap_or_else(DeviceView::legacy)
    }

    /// current canvas size: the bounding box of every leased device's
    /// placed cells when spatial is on and >1 device is leased; otherwise
    /// the legacy single-device square
    pub fn canvas_size(&self) -> (usize, usize) {
        if self.spatial_enabled && self.leases.len() > 1 {
            let placements: Vec<Placement> = self
                .leases
                .iter()
                .enumerate()
                .map(|(i, lease)| self.stage.placement_or_row(&lease.device, i))
                .collect();
            let geometry = compute_geometry(&placements);
            (geometry.width, geometry.height)
        } else {
            (GRID, GRID)
        }
    }

    /// canvas origin (frame cell of each device's local 0,0) per leased
    /// device in lease order
    pub fn device_origins(&self) -> Vec<(String, usize, usize)> {
        let views = self.device_views();
        self.leases
            .iter()
            .zip(views)
            .map(|(lease, view)| {
                let (x, y) = view.origin_cell();
                (lease.device.clone(), x, y)
            })
            .collect()
    }

    pub fn state(&self) -> SessionState {
        self.state
    }

    pub fn is_running(&self) -> bool {
        !matches!(self.state, SessionState::Idle)
    }

    pub fn layers(&self) -> &[Layer] {
        &self.layers
    }

    pub fn leases(&self) -> &[Lease] {
        &self.leases
    }

    /// the most recent composited scene for the preview
    pub fn last_scene(&self) -> Option<&Frame> {
        self.last_scene.as_ref()
    }

    // layer stack ––––––––––––––––––––––––––––––––––––––––

    /// adds a layer on top of the stack
    pub fn add_layer(&mut self, mode_id: &str) -> Result<String, String> {
        if self.layers.len() >= SOFT_LAYER_LIMIT {
            return Err(format!(
                "layer limit is {SOFT_LAYER_LIMIT}; remove one first"
            ));
        }
        let mode = modes::create(mode_id).ok_or_else(|| format!("unknown mode '{mode_id}'"))?;
        let id = format!("layer-{}", self.next_layer_no);
        self.next_layer_no += 1;
        self.layers.push(Layer {
            id: id.clone(),
            mode_id: mode_id.to_string(),
            mode,
            blend: BlendMode::Normal,
            opacity: 1.0,
            enabled: true,
            error: None,
        });
        self.pending_transition = true;
        Ok(id)
    }

    /// duplicates a layer and places the copy directly above the original
    pub fn duplicate_layer(&mut self, id: &str) -> Result<String, String> {
        if self.layers.len() >= SOFT_LAYER_LIMIT {
            return Err(format!(
                "layer limit is {SOFT_LAYER_LIMIT}; remove one first"
            ));
        }
        let index = self
            .layers
            .iter()
            .position(|l| l.id == id)
            .ok_or_else(|| format!("no layer '{id}'"))?;
        let source = &self.layers[index];
        let mut mode = modes::create(&source.mode_id)
            .ok_or_else(|| format!("unknown mode '{}'", source.mode_id))?;
        for spec in mode.schema() {
            if let Some(value) = source.mode.param(spec.key) {
                mode.set_param(spec.key, value)?;
            }
        }
        let new_id = format!("layer-{}", self.next_layer_no);
        self.next_layer_no += 1;
        self.layers.insert(
            index + 1,
            Layer {
                id: new_id.clone(),
                mode_id: source.mode_id.clone(),
                mode,
                blend: source.blend,
                opacity: source.opacity,
                enabled: source.enabled,
                error: None,
            },
        );
        self.pending_transition = true;
        Ok(new_id)
    }

    pub fn remove_layer(&mut self, id: &str) -> bool {
        let before = self.layers.len();
        self.layers.retain(|l| l.id != id);
        let removed = self.layers.len() != before;
        if removed {
            self.pending_transition = true;
        }
        removed
    }

    /// moves a layer to `to` (0 is the bottom)
    pub fn move_layer(&mut self, id: &str, to: usize) -> bool {
        let Some(from) = self.layers.iter().position(|l| l.id == id) else {
            return false;
        };
        let layer = self.layers.remove(from);
        let to = to.min(self.layers.len());
        self.layers.insert(to, layer);
        self.pending_transition = true;
        true
    }

    // scene documents ––––––––––––––––––––––––––––––––––––

    /// captures the layer stack as a versioned document
    pub fn save_scene(&self) -> SceneDoc {
        SceneDoc {
            ambience_scene: SCENE_VERSION,
            layers: self
                .layers
                .iter()
                .map(|l| LayerDoc {
                    id: l.id.clone(),
                    mode: l.mode_id.clone(),
                    mode_version: l.mode.version(),
                    blend: l.blend.as_str().to_string(),
                    opacity: l.opacity,
                    enabled: l.enabled,
                    params: l
                        .mode
                        .schema()
                        .iter()
                        .filter_map(|spec| {
                            l.mode
                                .param(spec.key)
                                .map(|v| (spec.key.to_string(), scene::param_to_json(&v)))
                        })
                        .collect(),
                })
                .collect(),
        }
    }

    pub fn scene_json(&self) -> String {
        serde_json::to_string_pretty(&self.save_scene()).unwrap_or_default()
    }

    /// replaces the layer stack with a document
    pub fn load_scene(&mut self, doc: SceneDoc) -> Result<LoadReport, String> {
        if doc.ambience_scene > SCENE_VERSION {
            return Err(format!(
                "this scene was saved by a newer Ambience (format {}); this build reads format {SCENE_VERSION}",
                doc.ambience_scene
            ));
        }
        if doc.ambience_scene != SCENE_VERSION {
            return Err(format!("unsupported scene format {}", doc.ambience_scene));
        }
        if doc.layers.len() > SOFT_LAYER_LIMIT {
            return Err(format!(
                "scene has {} layers; the limit is {SOFT_LAYER_LIMIT}",
                doc.layers.len()
            ));
        }
        let mut seen = std::collections::HashSet::new();
        for l in &doc.layers {
            if !seen.insert(l.id.as_str()) {
                return Err(format!("scene repeats layer id '{}'", l.id));
            }
            if let Some(m) = modes::create(&l.mode) {
                if l.mode_version > m.version() {
                    return Err(format!(
                        "layer '{}' needs {} format {} (this build has {})",
                        l.id,
                        l.mode,
                        l.mode_version,
                        m.version()
                    ));
                }
            }
        }

        let mut report = LoadReport::default();
        let mut layers = Vec::with_capacity(doc.layers.len());
        for l in doc.layers {
            let Some(mut mode) = modes::create(&l.mode) else {
                report.skipped_layers.push(l.id.clone());
                continue;
            };
            let schema = mode.schema();
            let params = scene::migrate_params(&l.mode, l.mode_version, mode.version(), l.params);
            for (key, value) in params {
                if !schema.iter().any(|s| s.key == key) {
                    report.ignored.push((l.id.clone(), key));
                    continue;
                }
                let applied = scene::param_from_json(&value).and_then(|v| mode.set_param(&key, v));
                if let Err(reason) = applied {
                    report.rejected.push((l.id.clone(), key, reason));
                }
            }
            let blend = BlendMode::parse(&l.blend).unwrap_or_else(|| {
                report.rejected.push((
                    l.id.clone(),
                    "blend".into(),
                    format!("unknown blend '{}'", l.blend),
                ));
                BlendMode::Normal
            });
            layers.push(Layer {
                id: l.id,
                mode_id: l.mode,
                mode,
                blend,
                opacity: if l.opacity.is_finite() {
                    l.opacity.clamp(0.0, 1.0)
                } else {
                    1.0
                },
                enabled: l.enabled,
                error: None,
            });
        }

        self.next_layer_no = layers
            .iter()
            .filter_map(|l| l.id.strip_prefix("layer-")?.parse::<u32>().ok())
            .max()
            .unwrap_or(0)
            + 1;
        self.layers = layers;
        self.pending_transition = true;
        Ok(report)
    }

    // palettes and the day strip –––––––––––––––––––––––––

    /// the layer's palette as a versioned document (if the mode has one)
    pub fn layer_palette_json(&self, id: &str) -> Result<String, String> {
        let layer = self
            .layers
            .iter()
            .find(|l| l.id == id)
            .ok_or_else(|| format!("no layer '{id}'"))?;
        layer
            .mode
            .palette_doc()
            .map(|d| d.to_json())
            .ok_or_else(|| "this layer has no palette".to_string())
    }

    /// replaces the layer's palette from a document
    pub fn set_layer_palette_json(&mut self, id: &str, text: &str) -> Result<(), String> {
        let doc = PaletteDoc::from_json(text)?;
        self.layer_mut(id)?.mode.set_palette_doc(doc)
    }

    /// colours across one UTC day for the layer's preview strip
    pub fn layer_day_strip(
        &self,
        id: &str,
        utc_midnight: f64,
        samples: usize,
    ) -> Result<Vec<[u8; 3]>, String> {
        let layer = self
            .layers
            .iter()
            .find(|l| l.id == id)
            .ok_or_else(|| format!("no layer '{id}'"))?;
        layer
            .mode
            .day_strip(utc_midnight, samples)
            .ok_or_else(|| "this layer has no day strip".to_string())
    }

    pub fn load_scene_json(&mut self, text: &str) -> Result<LoadReport, String> {
        let doc: SceneDoc =
            serde_json::from_str(text).map_err(|e| format!("not an Ambience scene: {e}"))?;
        self.load_scene(doc)
    }

    fn layer_mut(&mut self, id: &str) -> Result<&mut Layer, String> {
        self.layers
            .iter_mut()
            .find(|l| l.id == id)
            .ok_or_else(|| format!("no layer '{id}'"))
    }

    pub fn set_layer_enabled(&mut self, id: &str, enabled: bool) -> Result<(), String> {
        self.layer_mut(id)?.enabled = enabled;
        Ok(())
    }

    pub fn set_layer_opacity(&mut self, id: &str, opacity: f32) -> Result<(), String> {
        if !opacity.is_finite() {
            return Err("opacity must be finite".into());
        }
        self.layer_mut(id)?.opacity = opacity.clamp(0.0, 1.0);
        Ok(())
    }

    pub fn set_layer_blend(&mut self, id: &str, blend: BlendMode) -> Result<(), String> {
        self.layer_mut(id)?.blend = blend;
        Ok(())
    }

    pub fn set_layer_param(
        &mut self,
        id: &str,
        key: &str,
        value: ParamValue,
    ) -> Result<(), String> {
        self.layer_mut(id)?.mode.set_param(key, value)
    }

    // session lifecycle ––––––––––––––––––––––––––––––––––

    /// starts the session by claiming each requested device
    pub fn start(
        &mut self,
        now: Instant,
        hub: &mut OutputHub,
        devices: &[&str],
    ) -> Result<StartReport, String> {
        if self.is_running() {
            return Err("ambience is already running".into());
        }
        if devices.is_empty() {
            return Err("no devices selected".into());
        }
        let mut report = StartReport::default();
        for device in devices {
            match hub.claim(device, RUNTIME_ID) {
                Ok(lease) => {
                    report.claimed.push(device.to_string());
                    self.leases.push(lease);
                }
                Err(reason) => report.skipped.push((device.to_string(), reason)),
            }
        }
        if self.leases.is_empty() {
            return Err(format!("no device could be claimed: {:?}", report.skipped));
        }
        self.state = SessionState::Running { started: now };
        Ok(report)
    }

    /// begins a fade-out. output is released when the fade completes in `tick`
    pub fn request_stop(&mut self, now: Instant) -> Result<(), String> {
        match self.state {
            SessionState::Running { started } => {
                self.state = SessionState::Stopping {
                    started,
                    since: now,
                };
                Ok(())
            }
            SessionState::Stopping { .. } => Ok(()),
            SessionState::Idle => Err("ambience is not running".into()),
        }
    }

    /// stops immediately: blanks each device, waits for it to flush, then releases
    pub fn stop_now(&mut self, hub: &mut OutputHub) {
        if self.is_running() {
            self.blank_and_release(hub);
        }
    }

    /// same as `stop_now` but always safe to call
    pub fn shutdown(&mut self, hub: &mut OutputHub) {
        self.stop_now(hub);
    }

    fn blank_and_release(&mut self, hub: &mut OutputHub) {
        let (cw, ch) = self.canvas_size();
        let black = Frame::filled(cw, ch, Rgba::BLACK);
        let views = self.device_views();
        let leases: Vec<Lease> = std::mem::take(&mut self.leases);
        for (lease, view) in leases.into_iter().zip(views) {
            hub.submit_view(&lease, &black, &view);
            hub.drain(&lease.device, BLANK_DRAIN);
            let _ = hub.release(&lease.device, RUNTIME_ID);
        }
        self.last_scene = None;
        self.transition = None;
        self.pending_transition = false;
        self.state = SessionState::Idle;
    }

    /// renders one frame and submits it to every leased device
    pub fn tick(&mut self, now: Instant, utc_unix_s: f64, hub: &mut OutputHub) -> TickReport {
        let mut report = TickReport::default();

        let (started, fade_k) = match self.state {
            SessionState::Idle => return report,
            SessionState::Running { started } => (started, 1.0_f32),
            SessionState::Stopping { started, since } => {
                let t = now.saturating_duration_since(since).as_secs_f32()
                    / self.fade.as_secs_f32().max(1e-6);
                if t >= 1.0 {
                    self.blank_and_release(hub);
                    report.finished_stop = true;
                    return report;
                }
                (started, 1.0 - t)
            }
        };

        let (canvas_w, canvas_h) = self.canvas_size();

        // structural change since the last frame: fade from what was on screen
        if self.pending_transition {
            self.pending_transition = false;
            if let Some(prev) = self.last_scene.clone() {
                if prev.width == canvas_w && prev.height == canvas_h {
                    self.transition = Some(Transition {
                        from: prev,
                        started: now,
                    });
                } else {
                    self.transition = None;
                }
            }
        }
        let ctx = RenderCtx {
            width: canvas_w,
            height: canvas_h,
            elapsed_s: now.saturating_duration_since(started).as_secs_f64(),
            utc_unix_s,
            intention: self.intention.clone(),
        };

        let mut rendered: Vec<Option<Frame>> = Vec::with_capacity(self.layers.len());
        for layer in self.layers.iter_mut() {
            if !layer.enabled || layer.opacity <= 0.0 {
                rendered.push(None);
                continue;
            }
            let mut frame = Frame::new(canvas_w, canvas_h);
            let result = catch_unwind(AssertUnwindSafe(|| {
                layer.mode.render_audio(&ctx, &self.audio, &mut frame)
            }))
            .unwrap_or_else(|_| Err("mode panicked during render".to_string()));
            match result {
                Ok(()) => {
                    layer.error = None;
                    report.rendered_layers += 1;
                    rendered.push(Some(frame));
                }
                Err(e) => {
                    layer.error = Some(e);
                    report.failed_layers.push(layer.id.clone());
                    rendered.push(None);
                }
            }
        }

        let inputs: Vec<LayerInput> = self
            .layers
            .iter()
            .zip(rendered.iter())
            .filter_map(|(l, f)| {
                f.as_ref().map(|frame| LayerInput {
                    frame,
                    blend: l.blend,
                    opacity: l.opacity,
                })
            })
            .collect();
        let mut scene = composite(canvas_w, canvas_h, &inputs).frame;

        // cross-fade from the snapshot taken at the structural change
        let progress = self.transition.as_ref().map(|tr| {
            now.saturating_duration_since(tr.started).as_secs_f64() / TRANSITION.as_secs_f64()
        });
        match progress {
            Some(p) if p >= 1.0 => self.transition = None,
            Some(p) => {
                let w = ease(p);
                if let Some(tr) = &self.transition {
                    for (dst, old) in scene.pixels_mut().iter_mut().zip(tr.from.pixels()) {
                        *dst = Rgba::lerp(*old, *dst, w);
                    }
                }
            }
            None => {}
        }

        if fade_k < 1.0 {
            scene.scale_rgb(fade_k.max(0.0));
        }

        let views = self.device_views();
        for (lease, view) in self.leases.iter().zip(views.iter()) {
            match hub.submit_view(lease, &scene, view) {
                SubmitOutcome::Accepted | SubmitOutcome::Superseded => report.submitted += 1,
                _ => {}
            }
        }

        self.last_scene = Some(scene);
        report
    }
}
