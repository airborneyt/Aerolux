// src-tauri/src/ambience/stage.rs
//! Ambience stage layout

use serde::{Deserialize, Serialize};

use super::frame::GRID;
use crate::launchpad::{Firmware, LaunchpadModel};

pub const STAGE_VERSION: u32 = 1;
pub const MAX_POSITION: i32 = 32;
const AUTO_ROW_WIDTH: f32 = 44.0;

fn is_auto(value: &str) -> bool {
    let trimmed = value.trim();
    trimmed.is_empty() || trimmed.eq_ignore_ascii_case("auto")
}

/// normalises a manual >model override
pub fn normalise_model_override(value: &str) -> Result<Option<String>, String> {
    if is_auto(value) {
        return Ok(None);
    }
    let model = LaunchpadModel::from_id(value.trim())
        .filter(|m| m.output_supported())
        .ok_or_else(|| format!("unknown model '{value}'"))?;
    Ok(Some(model.id().to_string()))
}

/// normalises a manual >firmware override
pub fn normalise_firmware_override(value: &str) -> Result<Option<String>, String> {
    if is_auto(value) {
        return Ok(None);
    }
    let firmware = Firmware::from_id(value.trim())
        .filter(|f| *f != Firmware::Unknown)
        .ok_or_else(|| format!("unknown firmware '{value}'"))?;
    Ok(Some(firmware.id().to_string()))
}

/// per-device stage configuration
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct StageDevice {
    pub id: String,
    #[serde(default)]
    pub x: i32,
    #[serde(default)]
    pub y: i32,
    #[serde(default)]
    pub rotation: u16,
    #[serde(default)]
    pub layer: u32,
    /// manual >model override id, or `None` for automatic detection
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    /// manual >firmware override id, or `None` for automatic detection
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub firmware: Option<String>,
}

impl StageDevice {
    pub fn placement(&self) -> Placement {
        Placement {
            x: self.x,
            y: self.y,
            rotation: self.rotation,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct StageDoc {
    pub ambience_stage: u32,
    #[serde(default)]
    pub devices: Vec<StageDevice>,
}

impl Default for StageDoc {
    fn default() -> Self {
        Self {
            ambience_stage: STAGE_VERSION,
            devices: Vec::new(),
        }
    }
}

/// layer reorder actions
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ReorderAction {
    Front,
    Forward,
    Backward,
    Back,
}

impl ReorderAction {
    pub fn parse(action: &str) -> Option<Self> {
        Some(match action {
            "front" => Self::Front,
            "forward" => Self::Forward,
            "backward" => Self::Backward,
            "back" => Self::Back,
            _ => return None,
        })
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct StageLayout {
    devices: Vec<StageDevice>,
}

impl StageLayout {
    pub fn from_doc(doc: StageDoc) -> Result<Self, String> {
        if doc.ambience_stage > STAGE_VERSION {
            return Err(format!(
                "stage layout was saved by a newer Ambience (format {}); this build reads format {STAGE_VERSION}",
                doc.ambience_stage
            ));
        }
        if doc.ambience_stage != STAGE_VERSION {
            return Err(format!(
                "unsupported stage layout format {}",
                doc.ambience_stage
            ));
        }
        let mut devices: Vec<StageDevice> = Vec::with_capacity(doc.devices.len());
        for mut d in doc.devices {
            if d.id.is_empty() {
                return Err("stage device has an empty id".into());
            }
            if devices.iter().any(|existing| existing.id == d.id) {
                return Err(format!("stage repeats device '{}'", d.id));
            }
            if d.x.abs() > MAX_POSITION || d.y.abs() > MAX_POSITION {
                return Err(format!(
                    "stage device '{}' is outside the supported {MAX_POSITION}-cell range",
                    d.id
                ));
            }
            d.rotation %= 360;
            d.model = match d.model.as_deref() {
                None => None,
                Some(value) => normalise_model_override(value)?,
            };
            d.firmware = match d.firmware.as_deref() {
                None => None,
                Some(value) => normalise_firmware_override(value)?,
            };
            devices.push(d);
        }
        Ok(Self { devices })
    }

    pub fn to_doc(&self) -> StageDoc {
        StageDoc {
            ambience_stage: STAGE_VERSION,
            devices: self.devices.clone(),
        }
    }

    pub fn get(&self, id: &str) -> Option<&StageDevice> {
        self.devices.iter().find(|d| d.id == id)
    }

    fn get_mut(&mut self, id: &str) -> Option<&mut StageDevice> {
        self.devices.iter_mut().find(|d| d.id == id)
    }

    /// adds a configuration entry for `id` if none exists yet, auto-placed to
    /// the right of the existing devices
    pub fn ensure(&mut self, id: &str) -> bool {
        if self.get(id).is_some() {
            return false;
        }
        let (raw_x, raw_y) = auto_position(&self.devices);
        let x = raw_x.clamp(-MAX_POSITION, MAX_POSITION);
        let y = raw_y.clamp(-MAX_POSITION, MAX_POSITION);
        let layer = self
            .devices
            .iter()
            .map(|d| d.layer)
            .max()
            .map_or(0, |l| l.saturating_add(1));
        self.devices.push(StageDevice {
            id: id.to_string(),
            x,
            y,
            rotation: 0,
            layer,
            model: None,
            firmware: None,
        });
        true
    }

    pub fn set_placement(
        &mut self,
        id: &str,
        x: i64,
        y: i64,
        rotation: i64,
    ) -> Result<bool, String> {
        let device = self
            .get_mut(id)
            .ok_or_else(|| format!("no stage layout for '{id}'"))?;
        let rotation = rotation.rem_euclid(360) as u16;
        let x = x.clamp(-MAX_POSITION as i64, MAX_POSITION as i64) as i32;
        let y = y.clamp(-MAX_POSITION as i64, MAX_POSITION as i64) as i32;
        let changed = device.x != x || device.y != y || device.rotation != rotation;
        device.x = x;
        device.y = y;
        device.rotation = rotation;
        Ok(changed)
    }

    /// changes the z-order of a device
    pub fn reorder(&mut self, id: &str, action: ReorderAction) -> Result<bool, String> {
        let mut ordered: Vec<usize> = (0..self.devices.len()).collect();
        ordered.sort_by_key(|&i| (self.devices[i].layer, i));
        let from = ordered
            .iter()
            .position(|&i| self.devices[i].id == id)
            .ok_or_else(|| format!("no stage layout for '{id}'"))?;
        let to = match action {
            ReorderAction::Front => ordered.len().saturating_sub(1),
            ReorderAction::Forward => (from + 1).min(ordered.len().saturating_sub(1)),
            ReorderAction::Backward => from.saturating_sub(1),
            ReorderAction::Back => 0,
        };
        if to == from {
            return Ok(false);
        }
        let entry = ordered.remove(from);
        ordered.insert(to, entry);
        for (layer, &index) in ordered.iter().enumerate() {
            self.devices[index].layer = layer as u32;
        }
        Ok(true)
    }

    /// resets the given devices (in that order) to an automatic row layout
    pub fn reset_layout(&mut self, ids: &[String]) -> bool {
        let mut placed: Vec<StageDevice> = Vec::new();
        let mut changed = false;
        for (index, id) in ids.iter().enumerate() {
            let (raw_x, raw_y) = auto_position(&placed);
            let x = raw_x.clamp(-MAX_POSITION, MAX_POSITION);
            let y = raw_y.clamp(-MAX_POSITION, MAX_POSITION);
            let layer = index as u32;
            let Some(device) = self.devices.iter_mut().find(|d| &d.id == id) else {
                continue;
            };
            if device.x != x || device.y != y || device.rotation != 0 || device.layer != layer {
                changed = true;
            }
            device.x = x;
            device.y = y;
            device.rotation = 0;
            device.layer = layer;
            placed.push(device.clone());
        }
        changed
    }

    /// stores per-device manual model/firmware overrides (`None` is auto)
    pub fn set_io(
        &mut self,
        id: &str,
        model: Option<String>,
        firmware: Option<String>,
    ) -> Result<bool, String> {
        let model = match model.as_deref() {
            None => None,
            Some(value) => normalise_model_override(value)?,
        };
        let firmware = match firmware.as_deref() {
            None => None,
            Some(value) => normalise_firmware_override(value)?,
        };
        let device = self
            .get_mut(id)
            .ok_or_else(|| format!("no stage layout for '{id}'"))?;
        let changed = device.model != model || device.firmware != firmware;
        device.model = model;
        device.firmware = firmware;
        Ok(changed)
    }

    /// migrates a device entry when its output port is rebound
    pub fn rename(&mut self, old_id: &str, new_id: &str) -> bool {
        if old_id == new_id {
            return false;
        }
        let Some(index) = self.devices.iter().position(|d| d.id == old_id) else {
            return false;
        };
        let mut device = self.devices.remove(index);
        self.devices.retain(|d| d.id != new_id);
        device.id = new_id.to_string();
        self.devices.insert(index.min(self.devices.len()), device);
        true
    }

    /// placement for a leased device
    pub fn placement_or_row(&self, id: &str, lease_index: usize) -> Placement {
        self.get(id)
            .map(StageDevice::placement)
            .unwrap_or(Placement {
                x: (lease_index * GRID) as i32,
                y: 0,
                rotation: 0,
            })
    }
}

/// automatic placement
pub fn auto_position(existing: &[StageDevice]) -> (i32, i32) {
    if existing.is_empty() {
        return (0, 0);
    }
    let bounds = |device: &StageDevice| {
        let fp = rotated_footprint(device.rotation);
        let left = device.x as f32 + (GRID as f32 - fp.0) / 2.0;
        let top = device.y as f32 + (GRID as f32 - fp.1) / 2.0;
        (left, top, fp.0, fp.1)
    };
    let (mut min_x, mut min_y, mut max_x, mut max_y) = (f32::MAX, f32::MAX, f32::MIN, f32::MIN);
    for device in existing {
        let (left, top, width, height) = bounds(device);
        min_x = min_x.min(left);
        min_y = min_y.min(top);
        max_x = max_x.max(left + width);
        max_y = max_y.max(top + height);
    }
    const NEW_ROTATION: u16 = 0;
    let new_fp = rotated_footprint(NEW_ROTATION);
    let target_left = if max_x - min_x + new_fp.0 <= AUTO_ROW_WIDTH {
        max_x
    } else {
        min_x
    };
    let target_top = if (target_left - min_x).abs() < f32::EPSILON {
        max_y
    } else {
        min_y
    };
    let x = target_left + (new_fp.0 - GRID as f32) / 2.0;
    let y = target_top + (new_fp.1 - GRID as f32) / 2.0;
    (x.round() as i32, y.round() as i32)
}

fn rotated_footprint(rotation: u16) -> (f32, f32) {
    let rad = (rotation % 360) as f32 * std::f32::consts::PI / 180.0;
    let c = rad.cos().abs();
    let s = rad.sin().abs();
    let size = GRID as f32;
    (size * c + size * s, size * s + size * c)
}

/// a device placement in stage space
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Placement {
    pub x: i32,
    pub y: i32,
    pub rotation: u16,
}

/// bounding box of all sampled cells of all placed devices in stage coordinates
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CanvasGeometry {
    pub min_x: i32,
    pub max_y: i32,
    pub width: usize,
    pub height: usize,
}

impl CanvasGeometry {
    pub fn single() -> Self {
        Self {
            min_x: 0,
            max_y: (GRID - 1) as i32,
            width: GRID,
            height: GRID,
        }
    }
}

/// Maps a local device cell to a stage cell
pub fn local_to_stage(placement: Placement, local_x: usize, local_y: usize) -> (i32, i32) {
    let centre = (GRID as f32 - 1.0) / 2.0;
    let dx = local_x as f32 - centre;
    let dy = centre - local_y as f32;
    let rad = (placement.rotation % 360) as f32 * std::f32::consts::PI / 180.0;
    let (sin, cos) = rad.sin_cos();
    let rx = dx * cos - dy * sin;
    let ry = dx * sin + dy * cos;
    (
        (rx + centre + placement.x as f32).round() as i32,
        (ry + centre + placement.y as f32).round() as i32,
    )
}

/// computes the stage-space bounding box covering every sampled cell of every
/// device placement
pub fn compute_geometry(placements: &[Placement]) -> CanvasGeometry {
    if placements.is_empty() {
        return CanvasGeometry::single();
    }
    let mut min_x = i32::MAX;
    let mut max_x = i32::MIN;
    let mut min_y = i32::MAX;
    let mut max_y = i32::MIN;
    for placement in placements {
        for local_y in 0..GRID {
            for local_x in 0..GRID {
                let (sx, sy) = local_to_stage(*placement, local_x, local_y);
                min_x = min_x.min(sx);
                max_x = max_x.max(sx);
                min_y = min_y.min(sy);
                max_y = max_y.max(sy);
            }
        }
    }
    let width = (max_x - min_x + 1).max(1) as usize;
    let height = (max_y - min_y + 1).max(1) as usize;
    CanvasGeometry {
        min_x,
        max_y,
        width,
        height,
    }
}

/// a device's sampling view into a frame
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct DeviceView {
    pub placement: Placement,
    pub geometry: CanvasGeometry,
}

impl DeviceView {
    pub fn legacy() -> Self {
        Self {
            placement: Placement {
                x: 0,
                y: 0,
                rotation: 0,
            },
            geometry: CanvasGeometry::single(),
        }
    }

    /// frame cell sampled for local device cell
    pub fn frame_cell(&self, local_x: usize, local_y: usize) -> Option<(usize, usize)> {
        let (sx, sy) = local_to_stage(self.placement, local_x, local_y);
        let fx = sx - self.geometry.min_x;
        let fy = self.geometry.max_y - sy;
        if fx < 0 || fy < 0 {
            return None;
        }
        let (fx, fy) = (fx as usize, fy as usize);
        if fx < self.geometry.width && fy < self.geometry.height {
            Some((fx, fy))
        } else {
            None
        }
    }

    /// frame cell of the device's local (0,0) cell
    pub fn origin_cell(&self) -> (usize, usize) {
        self.frame_cell(0, 0).unwrap_or((0, 0))
    }
}
