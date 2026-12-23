//! src-tauri/src/ambience/personalisation.rs
//! visual-expression personalisation

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use super::intention::{VisualIntention, INTENTION_TARGETS};
use super::mapping::{self, MappingProfile, PERCEPTION_SOURCES};
use crate::audio::perception::PerceptionState;
use crate::audio::personalisation::{
    train_head, LinearHead, TrainingExample, TrainingMetrics, PERSONALISATION_VERSION,
};

/// visual head inputs
pub fn visual_input_fields() -> Vec<String> {
    let mut v: Vec<String> = PERCEPTION_SOURCES.iter().map(|s| s.to_string()).collect();
    for t in INTENTION_TARGETS {
        v.push(format!("intention.{t}"));
    }
    v
}

pub fn visual_inputs(perception: &PerceptionState, base_intention: &VisualIntention) -> Vec<f32> {
    let mut x: Vec<f32> = PERCEPTION_SOURCES
        .iter()
        .map(|f| mapping::perception_value(perception, f))
        .collect();
    for t in INTENTION_TARGETS {
        x.push(intention_field(base_intention, t));
    }
    x
}

pub fn visual_inputs_map(
    perception: &PerceptionState,
    base_intention: &VisualIntention,
) -> BTreeMap<String, f32> {
    visual_input_fields()
        .into_iter()
        .zip(visual_inputs(perception, base_intention))
        .collect()
}

pub fn intention_field(i: &VisualIntention, field: &str) -> f32 {
    let v = match field {
        "brightness" => i.brightness,
        "intensity" => i.intensity,
        "movement_speed" => i.movement_speed,
        "movement_direction" => i.movement_direction,
        "spatial_spread" => i.spatial_spread,
        "effect_density" => i.effect_density,
        "repetition" => i.repetition,
        "transition_rate" => i.transition_rate,
        "temporal_variation" => i.temporal_variation,
        "palette_shift" => i.palette_shift,
        "palette_saturation" => i.palette_saturation,
        _ => 0.0,
    };
    if v.is_finite() {
        v
    } else {
        0.0
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct VisualProfile {
    pub personalisation: u32,
    pub version: u32,
    pub parent_version: Option<u32>,
    pub head: LinearHead,
    #[serde(default)]
    pub mode_bias: BTreeMap<String, f32>,
    pub metrics: TrainingMetrics,
}

/// mode bias from effect-choice examples
fn learn_mode_bias(examples: &[&TrainingExample]) -> BTreeMap<String, f32> {
    let mut counts: BTreeMap<String, usize> = BTreeMap::new();
    let mut total = 0usize;
    for e in examples {
        if let Some(choice) = &e.choice {
            *counts.entry(choice.clone()).or_insert(0) += 1;
            total += 1;
        }
    }
    if total < 3 {
        return BTreeMap::new();
    }
    let uniform = 1.0 / counts.len().max(1) as f32;
    counts
        .iter()
        .map(|(m, c)| {
            let freq = *c as f32 / total as f32;
            (m.clone(), ((freq - uniform) * 1.5).clamp(-0.3, 0.5))
        })
        .collect()
}

/// trains a visual profile (head + mode bias) from visual examples
pub fn train_visual_profile(
    examples: &[&TrainingExample],
    version: u32,
    parent_version: Option<u32>,
) -> Result<VisualProfile, String> {
    let fields = visual_input_fields();
    let refs: Vec<&str> = fields.iter().map(|s| s.as_str()).collect();
    let (head, metrics) = match train_head(examples, &refs, INTENTION_TARGETS, |e, out| {
        e.inputs
            .get(&format!("intention.{out}"))
            .copied()
            .unwrap_or(0.0)
    }) {
        Ok(v) => v,
        Err(e) => {
            // choice-only training (effect overrides)
            let choices = examples.iter().filter(|x| x.choice.is_some()).count();
            if choices >= 3 {
                (
                    LinearHead {
                        features: fields.clone(),
                        outputs: Vec::new(),
                        bias: Vec::new(),
                        weights: Vec::new(),
                        alpha: 0.0,
                    },
                    TrainingMetrics {
                        examples_used: choices,
                        validation_examples: 0,
                        rmse_before: 0.0,
                        rmse_after: 0.0,
                    },
                )
            } else {
                return Err(e);
            }
        }
    };
    Ok(VisualProfile {
        personalisation: PERSONALISATION_VERSION,
        version,
        parent_version,
        head,
        mode_bias: learn_mode_bias(examples),
        metrics,
    })
}

// portable visual profile document + composition –––––––––––––––––––

use crate::audio::personalisation::ProfileMeta;

/// applies several enabled visual profiles as a weighted average of residuals
pub fn apply_visual_profiles(
    base: &VisualIntention,
    perception: &PerceptionState,
    profiles: &[(VisualProfile, f32)],
) -> VisualIntention {
    if !base.active || profiles.is_empty() {
        return base.clone();
    }
    let x = visual_inputs(perception, base);
    let mut acc: BTreeMap<String, (f32, f32)> = BTreeMap::new();
    for (profile, weight) in profiles {
        let w = if weight.is_finite() {
            weight.max(0.0)
        } else {
            0.0
        };
        if w <= 0.0 {
            continue;
        }
        for (i, field) in profile.head.outputs.iter().enumerate() {
            let r = profile
                .head
                .predict_residual(&x)
                .get(i)
                .copied()
                .unwrap_or(0.0);
            let e = acc.entry(field.clone()).or_insert((0.0, 0.0));
            e.0 += w * profile.head.alpha * r;
            e.1 += w;
        }
    }
    let mut out = base.clone();
    for (field, (sum, wsum)) in acc {
        if wsum > 1e-9 {
            out.set_target(&field, intention_field(base, &field) + sum / wsum);
        }
    }
    out.sanitise()
}

/// weighted-average mode bias across enabled visual profiles
pub fn combine_mode_bias(profiles: &[(VisualProfile, f32)]) -> BTreeMap<String, f32> {
    let mut acc: BTreeMap<String, (f32, f32)> = BTreeMap::new();
    for (p, w) in profiles {
        let w = if w.is_finite() { w.max(0.0) } else { 0.0 };
        if w <= 0.0 {
            continue;
        }
        for (mode, bias) in &p.mode_bias {
            let e = acc.entry(mode.clone()).or_insert((0.0, 0.0));
            e.0 += w * bias;
            e.1 += w;
        }
    }
    acc.into_iter()
        .map(|(m, (s, w))| (m, s / w.max(1e-9)))
        .collect()
}

/// portable visual-expression profile document
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct VisualProfileDoc {
    pub kind: String,
    pub format: u32,
    pub meta: ProfileMeta,
    pub profile: VisualProfile,
}

impl VisualProfileDoc {
    pub const FORMAT: u32 = 1;

    pub fn validate(&self) -> Result<(), String> {
        if self.kind != "visual-profile" {
            return Err(format!(
                "expected kind 'visual-profile', got '{}'",
                self.kind
            ));
        }
        if self.format > Self::FORMAT {
            return Err(format!(
                "profile format {} is newer than this build ({}); update Aerolux to import it",
                self.format,
                Self::FORMAT
            ));
        }
        if self.format != Self::FORMAT {
            return Err(format!("unsupported profile format {}", self.format));
        }
        self.meta.validate_for("visual")?;
        if self.profile.personalisation != PERSONALISATION_VERSION {
            return Err(format!(
                "unsupported personalisation schema {}",
                self.profile.personalisation
            ));
        }
        let fields = visual_input_fields();
        let refs: Vec<&str> = fields.iter().map(|s| s.as_str()).collect();
        self.profile.head.validate_shape(&refs)?;
        for out in &self.profile.head.outputs {
            if !INTENTION_TARGETS.contains(&out.as_str()) {
                return Err(format!(
                    "head output '{out}' is not a visual intention field"
                ));
            }
        }
        Ok(())
    }

    pub fn to_json(&self) -> String {
        serde_json::to_string_pretty(self).unwrap_or_default()
    }

    pub fn from_json(text: &str) -> Result<Self, String> {
        let d: VisualProfileDoc =
            serde_json::from_str(text).map_err(|e| format!("not a visual profile: {e}"))?;
        d.validate()?;
        Ok(d)
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct InstalledPerception {
    pub meta: ProfileMeta,
    pub profile: crate::audio::personalisation::PerceptionProfile,
    pub enabled: bool,
    pub weight: f32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct InstalledVisual {
    pub meta: ProfileMeta,
    pub profile: VisualProfile,
    pub enabled: bool,
    pub weight: f32,
}

// profile libraries + bundle document ––––––––––––––––––––––––––––––

pub const BUNDLE_FORMAT: u32 = 2;

/// all installed personalisation per domain
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PersonalisationBundle {
    pub personalisation: u32,
    #[serde(default)]
    pub perception_versions: Vec<crate::audio::personalisation::PerceptionProfile>,
    #[serde(default)]
    pub visual_versions: Vec<VisualProfile>,
    #[serde(default)]
    pub perception_library: Vec<InstalledPerception>,
    #[serde(default)]
    pub visual_library: Vec<InstalledVisual>,
    #[serde(default)]
    pub primary_perception: Option<String>,
    #[serde(default)]
    pub primary_visual: Option<String>,
}

impl Default for PersonalisationBundle {
    fn default() -> Self {
        Self::new()
    }
}

impl PersonalisationBundle {
    pub fn new() -> Self {
        Self {
            personalisation: BUNDLE_FORMAT,
            perception_versions: Vec::new(),
            visual_versions: Vec::new(),
            perception_library: Vec::new(),
            visual_library: Vec::new(),
            primary_perception: None,
            primary_visual: None,
        }
    }

    pub fn migrate_legacy(&mut self) {
        if self.personalisation != 1 {
            return;
        }
        let legacy_p = std::mem::take(&mut self.perception_versions);
        let legacy_v = std::mem::take(&mut self.visual_versions);
        let last_p = legacy_p.len().saturating_sub(1);
        let plen = legacy_p.len();
        for (i, profile) in legacy_p.into_iter().enumerate() {
            let v = profile.version;
            self.perception_library.push(InstalledPerception {
                meta: ProfileMeta::local(
                    &format!("local-perception-v{v}"),
                    &format!("My perception v{v}"),
                    "perception",
                ),
                enabled: plen > 0 && i == last_p,
                weight: 1.0,
                profile,
            });
        }
        let last_v = legacy_v.len().saturating_sub(1);
        let vlen = legacy_v.len();
        for (i, profile) in legacy_v.into_iter().enumerate() {
            let v = profile.version;
            self.visual_library.push(InstalledVisual {
                meta: ProfileMeta::local(
                    &format!("local-visual-v{v}"),
                    &format!("My visual v{v}"),
                    "visual",
                ),
                enabled: vlen > 0 && i == last_v,
                weight: 1.0,
                profile,
            });
        }
        if let Some(last) = self.perception_library.last() {
            self.primary_perception = Some(last.meta.id.clone());
            for e in self.perception_library.iter_mut() {
                e.enabled = e.meta.id == self.primary_perception.clone().unwrap();
            }
        }
        if let Some(last) = self.visual_library.last() {
            self.primary_visual = Some(last.meta.id.clone());
        }
        self.personalisation = BUNDLE_FORMAT;
    }

    pub fn active_perception(&self) -> Option<&crate::audio::personalisation::PerceptionProfile> {
        let id = self.primary_perception.as_ref()?;
        self.perception_library
            .iter()
            .find(|e| &e.meta.id == id)
            .map(|e| &e.profile)
    }
    pub fn active_visual(&self) -> Option<&VisualProfile> {
        let id = self.primary_visual.as_ref()?;
        self.visual_library
            .iter()
            .find(|e| &e.meta.id == id)
            .map(|e| &e.profile)
    }

    /// enabled perception entries as (profile, weight) for composition
    pub fn enabled_perception(
        &self,
    ) -> Vec<(crate::audio::personalisation::PerceptionProfile, f32)> {
        self.perception_library
            .iter()
            .filter(|e| e.enabled)
            .map(|e| (e.profile.clone(), e.weight))
            .collect()
    }
    pub fn enabled_visual(&self) -> Vec<(VisualProfile, f32)> {
        self.visual_library
            .iter()
            .filter(|e| e.enabled)
            .map(|e| (e.profile.clone(), e.weight))
            .collect()
    }

    /// installs a trained perception profile
    pub fn install_trained_perception(
        &mut self,
        meta: ProfileMeta,
        profile: crate::audio::personalisation::PerceptionProfile,
    ) {
        self.perception_library.retain(|e| e.meta.id != meta.id);
        for e in self.perception_library.iter_mut() {
            e.enabled = false;
        }
        self.primary_perception = Some(meta.id.clone());
        self.perception_library.push(InstalledPerception {
            meta,
            profile,
            enabled: true,
            weight: 1.0,
        });
    }

    pub fn install_trained_visual(&mut self, meta: ProfileMeta, profile: VisualProfile) {
        self.visual_library.retain(|e| e.meta.id != meta.id);
        for e in self.visual_library.iter_mut() {
            e.enabled = false;
        }
        self.primary_visual = Some(meta.id.clone());
        self.visual_library.push(InstalledVisual {
            meta,
            profile,
            enabled: true,
            weight: 1.0,
        });
    }

    /// installs an imported portable profile (disabled unless the
    /// domain library was empty)
    pub fn install_imported_perception(
        &mut self,
        meta: ProfileMeta,
        profile: crate::audio::personalisation::PerceptionProfile,
    ) -> Result<String, String> {
        if self.perception_library.iter().any(|e| e.meta.id == meta.id) {
            return Err(format!("profile '{}' is already imported", meta.id));
        }
        let first = self.perception_library.is_empty();
        let id = meta.id.clone();
        if first {
            self.primary_perception = Some(id.clone());
        }
        self.perception_library.push(InstalledPerception {
            meta,
            profile,
            enabled: first,
            weight: 1.0,
        });
        Ok(id)
    }

    pub fn install_imported_visual(
        &mut self,
        meta: ProfileMeta,
        profile: VisualProfile,
    ) -> Result<String, String> {
        if self.visual_library.iter().any(|e| e.meta.id == meta.id) {
            return Err(format!("profile '{}' is already imported", meta.id));
        }
        let first = self.visual_library.is_empty();
        let id = meta.id.clone();
        if first {
            self.primary_visual = Some(id.clone());
        }
        self.visual_library.push(InstalledVisual {
            meta,
            profile,
            enabled: first,
            weight: 1.0,
        });
        Ok(id)
    }

    pub fn set_enabled(&mut self, domain: &str, id: &str, enabled: bool) -> Result<(), String> {
        match domain {
            "perception" => {
                let e = self
                    .perception_library
                    .iter_mut()
                    .find(|e| e.meta.id == id)
                    .ok_or_else(|| format!("no perception profile '{id}'"))?;
                e.enabled = enabled;
                Ok(())
            }
            "visual" => {
                let e = self
                    .visual_library
                    .iter_mut()
                    .find(|e| e.meta.id == id)
                    .ok_or_else(|| format!("no visual profile '{id}'"))?;
                e.enabled = enabled;
                Ok(())
            }
            other => Err(format!("unknown domain '{other}'")),
        }
    }

    pub fn set_weight(&mut self, domain: &str, id: &str, weight: f32) -> Result<(), String> {
        if !weight.is_finite() || weight < 0.0 || weight > 2.0 {
            return Err("weight must be between 0 and 2".into());
        }
        match domain {
            "perception" => {
                let e = self
                    .perception_library
                    .iter_mut()
                    .find(|e| e.meta.id == id)
                    .ok_or_else(|| format!("no perception profile '{id}'"))?;
                e.weight = weight;
                Ok(())
            }
            "visual" => {
                let e = self
                    .visual_library
                    .iter_mut()
                    .find(|e| e.meta.id == id)
                    .ok_or_else(|| format!("no visual profile '{id}'"))?;
                e.weight = weight;
                Ok(())
            }
            other => Err(format!("unknown domain '{other}'")),
        }
    }

    pub fn remove_profile(&mut self, domain: &str, id: &str) -> Result<(), String> {
        match domain {
            "perception" => {
                let before = self.perception_library.len();
                self.perception_library.retain(|e| e.meta.id != id);
                if self.perception_library.len() == before {
                    return Err(format!("no perception profile '{id}'"));
                }
                if self.primary_perception.as_deref() == Some(id) {
                    self.primary_perception =
                        self.perception_library.last().map(|e| e.meta.id.clone());
                }
                Ok(())
            }
            "visual" => {
                let before = self.visual_library.len();
                self.visual_library.retain(|e| e.meta.id != id);
                if self.visual_library.len() == before {
                    return Err(format!("no visual profile '{id}'"));
                }
                if self.primary_visual.as_deref() == Some(id) {
                    self.primary_visual = self.visual_library.last().map(|e| e.meta.id.clone());
                }
                Ok(())
            }
            other => Err(format!("unknown domain '{other}'")),
        }
    }

    /// reverts one domain:
    pub fn revert(&mut self, domain: &str) -> Result<Option<u32>, String> {
        match domain {
            "perception" => {
                let idx = self.primary_perception.as_ref().and_then(|id| {
                    self.perception_library
                        .iter()
                        .position(|e| &e.meta.id == id)
                });
                let prev = idx
                    .and_then(|i| i.checked_sub(1))
                    .ok_or("no previous perception profile to revert to")?;
                let id = self.perception_library[prev].meta.id.clone();
                self.primary_perception = Some(id.clone());
                for e in self.perception_library.iter_mut() {
                    e.enabled = e.meta.id == id;
                }
                Ok(Some(self.perception_library[prev].profile.version))
            }
            "visual" => {
                let idx = self
                    .primary_visual
                    .as_ref()
                    .and_then(|id| self.visual_library.iter().position(|e| &e.meta.id == id));
                let prev = idx
                    .and_then(|i| i.checked_sub(1))
                    .ok_or("no previous visual profile to revert to")?;
                let id = self.visual_library[prev].meta.id.clone();
                self.primary_visual = Some(id.clone());
                for e in self.visual_library.iter_mut() {
                    e.enabled = e.meta.id == id;
                }
                Ok(Some(self.visual_library[prev].profile.version))
            }
            other => Err(format!("unknown domain '{other}'")),
        }
    }

    pub fn clear_domain(&mut self, domain: &str) -> Result<(), String> {
        match domain {
            "perception" => {
                self.perception_library.clear();
                self.perception_versions.clear();
                self.primary_perception = None;
            }
            "visual" => {
                self.visual_library.clear();
                self.visual_versions.clear();
                self.primary_visual = None;
            }
            other => return Err(format!("unknown domain '{other}'")),
        }
        Ok(())
    }

    pub fn validate(&self) -> Result<(), String> {
        if self.personalisation > BUNDLE_FORMAT {
            return Err(format!(
                "personalisation format {} is newer than this build ({BUNDLE_FORMAT}); update Aerolux",
                self.personalisation
            ));
        }
        let pfields: Vec<&str> = crate::audio::personalisation::PERCEPTION_INPUT_FIELDS.to_vec();
        let vfields = visual_input_fields();
        let vrefs: Vec<&str> = vfields.iter().map(|s| s.as_str()).collect();
        if self.personalisation == 1 {
            for p in &self.perception_versions {
                p.head.validate_shape(&pfields)?;
            }
            for p in &self.visual_versions {
                p.head.validate_shape(&vrefs)?;
            }
            return Ok(());
        }
        if self.personalisation != BUNDLE_FORMAT {
            return Err(format!(
                "unsupported personalisation format {}",
                self.personalisation
            ));
        }
        let mut seen_p = std::collections::HashSet::new();
        for e in &self.perception_library {
            e.meta.validate_for("perception")?;
            if !seen_p.insert(e.meta.id.clone()) {
                return Err(format!("duplicate perception profile id '{}'", e.meta.id));
            }
            if !e.weight.is_finite() || e.weight < 0.0 || e.weight > 2.0 {
                return Err(format!("profile '{}' weight outside 0..=2", e.meta.id));
            }
            e.profile.head.validate_shape(&pfields)?;
        }
        let mut seen_v = std::collections::HashSet::new();
        for e in &self.visual_library {
            e.meta.validate_for("visual")?;
            if !seen_v.insert(e.meta.id.clone()) {
                return Err(format!("duplicate visual profile id '{}'", e.meta.id));
            }
            if !e.weight.is_finite() || e.weight < 0.0 || e.weight > 2.0 {
                return Err(format!("profile '{}' weight outside 0..=2", e.meta.id));
            }
            e.profile.head.validate_shape(&vrefs)?;
        }
        Ok(())
    }

    pub fn to_json(&self) -> String {
        serde_json::to_string(self).unwrap_or_default()
    }

    pub fn from_json(text: &str) -> Result<Self, String> {
        let mut b: PersonalisationBundle =
            serde_json::from_str(text).map_err(|e| format!("not a personalisation bundle: {e}"))?;
        b.validate()?;
        if b.personalisation == 1 {
            b.migrate_legacy();
            b.validate()?;
        }
        Ok(b)
    }
}

/// selection with learned mode bias
pub fn select_with_bias(
    profile: &MappingProfile,
    perception: &PerceptionState,
    current: Option<&str>,
    bias: &BTreeMap<String, f32>,
) -> String {
    mapping::select_mode_with_bias(profile, perception, current, bias)
}
