//! src-tauri/src/ambience/mapping.rs
//! deterministic music-to-visual mapping
//! stages 2 to 4

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use super::intention::{VisualIntention, INTENTION_TARGETS};
use super::modes;
use crate::audio::perception::PerceptionState;

pub const MAPPING_VERSION: u32 = 1;

/// perception fields a rule/selection weight may read
pub const PERCEPTION_SOURCES: &[&str] = &[
    "warmth",
    "brightness",
    "softness",
    "roughness",
    "airiness",
    "harmonic_richness",
    "sonic_thickness",
    "punch",
    "attack",
    "decay",
    "rhythmic_complexity",
    "spectral_complexity",
    "layering",
    "perceived_density",
    "dynamic_intensity",
    "tension",
    "spaciousness",
    "atmosphere_calm",
    "atmosphere_energetic",
    "atmosphere_tense",
    "atmosphere_warm",
    "confidence",
];

pub fn perception_value(p: &PerceptionState, source: &str) -> f32 {
    let v = match source {
        "warmth" => p.warmth,
        "brightness" => p.brightness,
        "softness" => p.softness,
        "roughness" => p.roughness,
        "airiness" => p.airiness,
        "harmonic_richness" => p.harmonic_richness,
        "sonic_thickness" => p.sonic_thickness,
        "punch" => p.punch,
        "attack" => p.attack,
        "decay" => p.decay,
        "rhythmic_complexity" => p.rhythmic_complexity,
        "spectral_complexity" => p.spectral_complexity,
        "layering" => p.layering,
        "perceived_density" => p.perceived_density,
        "dynamic_intensity" => p.dynamic_intensity,
        "tension" => p.tension,
        "spaciousness" => p.spaciousness,
        "atmosphere_calm" => p.atmosphere_calm,
        "atmosphere_energetic" => p.atmosphere_energetic,
        "atmosphere_tense" => p.atmosphere_tense,
        "atmosphere_warm" => p.atmosphere_warm,
        "confidence" => p.confidence,
        _ => 0.0,
    };
    if v.is_finite() {
        v.clamp(0.0, 1.0)
    } else {
        0.0
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct MappingRule {
    pub id: String,
    pub enabled: bool,
    pub source: String,
    pub target: String,
    pub in_min: f32,
    pub in_max: f32,
    pub out_min: f32,
    pub out_max: f32,
    pub curve: String,
    pub weight: f32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct SelectionRule {
    pub mode: String,
    pub bias: f32,
    pub weights: BTreeMap<String, f32>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Baseline {
    pub brightness: f32,
    pub intensity: f32,
    pub movement_speed: f32,
    pub movement_direction: f32,
    pub spatial_spread: f32,
    pub effect_density: f32,
    pub repetition: f32,
    pub transition_rate: f32,
    pub temporal_variation: f32,
    pub palette_shift: f32,
    pub palette_saturation: f32,
}

impl Default for Baseline {
    fn default() -> Self {
        let b = VisualIntention::baseline();
        Self {
            brightness: b.brightness,
            intensity: b.intensity,
            movement_speed: b.movement_speed,
            movement_direction: b.movement_direction,
            spatial_spread: b.spatial_spread,
            effect_density: b.effect_density,
            repetition: b.repetition,
            transition_rate: b.transition_rate,
            temporal_variation: b.temporal_variation,
            palette_shift: b.palette_shift,
            palette_saturation: b.palette_saturation,
        }
    }
}

impl Baseline {
    fn apply_to(&self, out: &mut VisualIntention) {
        out.brightness = self.brightness;
        out.intensity = self.intensity;
        out.movement_speed = self.movement_speed;
        out.movement_direction = self.movement_direction;
        out.spatial_spread = self.spatial_spread;
        out.effect_density = self.effect_density;
        out.repetition = self.repetition;
        out.transition_rate = self.transition_rate;
        out.temporal_variation = self.temporal_variation;
        out.palette_shift = self.palette_shift;
        out.palette_saturation = self.palette_saturation;
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct MappingProfile {
    pub ambience_mapping: u32,
    pub name: String,
    #[serde(default)]
    pub baseline: Baseline,
    #[serde(default)]
    pub rules: Vec<MappingRule>,
    #[serde(default)]
    pub selection: Vec<SelectionRule>,
}

impl MappingProfile {
    pub fn to_json(&self) -> String {
        serde_json::to_string_pretty(self).unwrap_or_default()
    }

    pub fn from_json(text: &str) -> Result<Self, String> {
        let p: MappingProfile =
            serde_json::from_str(text).map_err(|e| format!("not a mapping profile: {e}"))?;
        p.validate()?;
        Ok(p)
    }

    pub fn validate(&self) -> Result<(), String> {
        if self.ambience_mapping > MAPPING_VERSION {
            return Err(format!(
                "this mapping was saved by a newer Ambience (format {}); this build reads format {MAPPING_VERSION}",
                self.ambience_mapping
            ));
        }
        if self.ambience_mapping != MAPPING_VERSION {
            return Err(format!(
                "unsupported mapping format {}",
                self.ambience_mapping
            ));
        }
        if self.name.trim().is_empty() || self.name.chars().count() > 60 {
            return Err("mapping needs a name of 1–60 characters".into());
        }
        let mut seen = std::collections::HashSet::new();
        for r in &self.rules {
            if r.id.trim().is_empty() || !seen.insert(r.id.clone()) {
                return Err(format!("rule id '{}' is empty or duplicated", r.id));
            }
            if !PERCEPTION_SOURCES.contains(&r.source.as_str()) {
                return Err(format!("rule '{}': unknown source '{}'", r.id, r.source));
            }
            if !INTENTION_TARGETS.contains(&r.target.as_str()) {
                return Err(format!("rule '{}': unknown target '{}'", r.id, r.target));
            }
            if !matches!(r.curve.as_str(), "linear" | "smoothstep" | "invert") {
                return Err(format!("rule '{}': unknown curve '{}'", r.id, r.curve));
            }
            for v in [r.in_min, r.in_max, r.out_min, r.out_max, r.weight] {
                if !v.is_finite() {
                    return Err(format!("rule '{}': values must be finite", r.id));
                }
            }
            if r.in_max <= r.in_min {
                return Err(format!("rule '{}': in_max must exceed in_min", r.id));
            }
        }
        if self.selection.is_empty() {
            return Err("mapping needs at least one effect-selection candidate".into());
        }
        for s in &self.selection {
            if !modes::MODE_IDS.contains(&s.mode.as_str()) || s.mode == "adaptive" {
                return Err(format!(
                    "selection candidate '{}' is not an available effect",
                    s.mode
                ));
            }
            if !s.bias.is_finite() {
                return Err(format!("selection '{}': bias must be finite", s.mode));
            }
            for (src, w) in &s.weights {
                if !PERCEPTION_SOURCES.contains(&src.as_str()) {
                    return Err(format!("selection '{}': unknown source '{src}'", s.mode));
                }
                if !w.is_finite() {
                    return Err(format!("selection '{}': weights must be finite", s.mode));
                }
            }
        }
        Ok(())
    }
}

fn curve_t(curve: &str, t: f32) -> f32 {
    match curve {
        "smoothstep" => t * t * (3.0 - 2.0 * t),
        "invert" => 1.0 - t,
        _ => t,
    }
}

/// stage 2: evaluate rules into a VisualIntention
pub fn evaluate(profile: &MappingProfile, perception: &PerceptionState) -> VisualIntention {
    let mut out = VisualIntention::baseline();
    profile.baseline.apply_to(&mut out);
    out.active = perception.active;
    out.profile_name = profile.name.clone();

    let mut acc: BTreeMap<&str, (f32, f32)> = BTreeMap::new();
    for r in &profile.rules {
        if !r.enabled {
            continue;
        }
        let src = perception_value(perception, &r.source);
        let t = ((src - r.in_min) / (r.in_max - r.in_min).max(1e-6)).clamp(0.0, 1.0);
        let t = curve_t(&r.curve, t);
        let value = r.out_min + (r.out_max - r.out_min) * t;
        let w = if r.weight.is_finite() {
            r.weight.max(0.0)
        } else {
            0.0
        };
        let e = acc.entry(r.target.as_str()).or_insert((0.0, 0.0));
        e.0 += value * w;
        e.1 += w;
    }
    for (target, (sum, wsum)) in acc {
        if wsum > 1e-9 {
            out.set_target(target, sum / wsum);
        }
    }
    out.selected_mode = select_mode(profile, perception, None);
    out.sanitise()
}

fn selection_scores(
    profile: &MappingProfile,
    perception: &PerceptionState,
    extra_bias: &std::collections::BTreeMap<String, f32>,
) -> Vec<(String, f32)> {
    profile
        .selection
        .iter()
        .map(|s| {
            let mut score = s.bias + extra_bias.get(&s.mode).copied().unwrap_or(0.0);
            for (src, w) in &s.weights {
                score += w * perception_value(perception, src);
            }
            (s.mode.clone(), score)
        })
        .collect()
}

/// stage 3: pick the highest-scoring existing mode
pub fn select_mode(
    profile: &MappingProfile,
    perception: &PerceptionState,
    current: Option<&str>,
) -> String {
    select_mode_with_bias(
        profile,
        perception,
        current,
        &std::collections::BTreeMap::new(),
    )
}

/// as `select_mode` with learned per-mode bias adjustments folded
/// into the scores in place
pub fn select_mode_with_bias(
    profile: &MappingProfile,
    perception: &PerceptionState,
    current: Option<&str>,
    extra_bias: &std::collections::BTreeMap<String, f32>,
) -> String {
    let scores = selection_scores(profile, perception, extra_bias);
    let Some((best_mode, best_score)) = scores
        .iter()
        .max_by(|a, b| a.1.partial_cmp(&b.1).unwrap_or(std::cmp::Ordering::Equal))
    else {
        return String::new();
    };
    if let Some(cur) = current {
        if cur != best_mode.as_str() {
            if let Some((_, cur_score)) = scores.iter().find(|(m, _)| m == cur) {
                const MARGIN: f32 = 0.08;
                if *best_score < *cur_score + MARGIN {
                    return cur.to_string();
                }
            }
        }
    }
    best_mode.clone()
}

// stage 4: parameter generation table (existing mode params) –––––––

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ModKind {
    /// effective = base × (0.3 + 1.6·norm(intention field))
    Mul,
    /// effective = base ÷ (0.3 + 1.6·norm(intention field))
    InvMul,
    /// effective = base + intention value × 45 (direction-style params)
    AddScaled,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ParamModSpec {
    pub mode: &'static str,
    pub param: &'static str,
    pub intention: &'static str,
    pub kind: ModKind,
}

const fn pm(
    mode: &'static str,
    param: &'static str,
    intention: &'static str,
    kind: ModKind,
) -> ParamModSpec {
    ParamModSpec {
        mode,
        param,
        intention,
        kind,
    }
}

pub static PARAM_MODS: &[ParamModSpec] = &[
    pm("flowing", "speed", "movement_speed", ModKind::Mul),
    pm("flowing", "warp", "temporal_variation", ModKind::Mul),
    pm("aurora", "speed", "movement_speed", ModKind::Mul),
    pm("aurora", "bands", "effect_density", ModKind::Mul),
    pm("breathing", "period_s", "movement_speed", ModKind::InvMul),
    pm("breathing", "max_brightness", "intensity", ModKind::Mul),
    pm("rainfall", "speed", "movement_speed", ModKind::Mul),
    pm("rainfall", "density", "effect_density", ModKind::Mul),
    pm(
        "rainfall",
        "angle_deg",
        "movement_direction",
        ModKind::AddScaled,
    ),
    pm("ripples", "speed", "movement_speed", ModKind::Mul),
    pm("ripples", "count", "effect_density", ModKind::Mul),
    pm("ripples", "interval_s", "transition_rate", ModKind::InvMul),
    pm("spiral", "speed", "movement_speed", ModKind::Mul),
    pm("spiral", "arms", "effect_density", ModKind::Mul),
    pm("starfield", "speed", "movement_speed", ModKind::Mul),
    pm("starfield", "density", "effect_density", ModKind::Mul),
    pm("life", "steps_per_second", "movement_speed", ModKind::Mul),
    pm("life", "density", "effect_density", ModKind::Mul),
    pm(
        "reaction-diffusion",
        "steps_per_second",
        "movement_speed",
        ModKind::Mul,
    ),
    pm("song", "sensitivity", "intensity", ModKind::Mul),
    pm("song", "beat_power", "intensity", ModKind::Mul),
    pm("song", "flow_speed", "movement_speed", ModKind::Mul),
    pm("song", "colour_speed", "temporal_variation", ModKind::Mul),
    pm("song", "drift", "spatial_spread", ModKind::Mul),
    pm(
        "solar",
        "seasonal_strength",
        "temporal_variation",
        ModKind::Mul,
    ),
];

/// effective value for one modulated numeric parameter
pub fn mod_value(spec: &ParamModSpec, base: f32, intention: &VisualIntention) -> f32 {
    let n = intention.norm(spec.intention);
    let factor = 0.3 + 1.6 * n;
    let v = match spec.kind {
        ModKind::Mul => base * factor,
        ModKind::InvMul => base / factor.max(1e-4),
        ModKind::AddScaled => base + intention_value(intention, spec.intention) * 45.0,
    };
    if v.is_finite() {
        v
    } else {
        base
    }
}

fn intention_value(i: &VisualIntention, field: &str) -> f32 {
    match field {
        "movement_direction" => i.movement_direction,
        "brightness" => i.brightness,
        "intensity" => i.intensity,
        "movement_speed" => i.movement_speed,
        "spatial_spread" => i.spatial_spread,
        "effect_density" => i.effect_density,
        "repetition" => i.repetition,
        "transition_rate" => i.transition_rate,
        "temporal_variation" => i.temporal_variation,
        "palette_shift" => i.palette_shift,
        "palette_saturation" => i.palette_saturation,
        _ => 0.0,
    }
}

// built-in presets –––––––––––––––––––––––––––––––––––––––––––––––––

fn rule(id: &str, source: &str, target: &str, out_min: f32, out_max: f32) -> MappingRule {
    MappingRule {
        id: id.to_string(),
        enabled: true,
        source: source.to_string(),
        target: target.to_string(),
        in_min: 0.0,
        in_max: 1.0,
        out_min,
        out_max,
        curve: "linear".to_string(),
        weight: 1.0,
    }
}

fn sel(mode: &str, bias: f32, weights: &[(&str, f32)]) -> SelectionRule {
    SelectionRule {
        mode: mode.to_string(),
        bias,
        weights: weights.iter().map(|(k, v)| (k.to_string(), *v)).collect(),
    }
}

pub fn builtin_profiles() -> Vec<MappingProfile> {
    vec![
        MappingProfile {
            ambience_mapping: MAPPING_VERSION,
            name: "Balanced".to_string(),
            baseline: Baseline::default(),
            rules: vec![
                rule(
                    "bal-brightness",
                    "dynamic_intensity",
                    "brightness",
                    0.55,
                    1.1,
                ),
                rule("bal-intensity", "punch", "intensity", 0.35, 1.3),
                rule(
                    "bal-speed",
                    "rhythmic_complexity",
                    "movement_speed",
                    0.25,
                    1.6,
                ),
                rule("bal-palette", "warmth", "palette_shift", -20.0, 50.0),
                MappingRule {
                    curve: "invert".to_string(),
                    id: "bal-transition".to_string(),
                    ..rule("bal-transition", "softness", "transition_rate", 0.15, 0.7)
                },
                rule(
                    "bal-repetition",
                    "harmonic_richness",
                    "repetition",
                    0.05,
                    0.7,
                ),
                rule(
                    "bal-temporal",
                    "dynamic_intensity",
                    "temporal_variation",
                    0.05,
                    0.6,
                ),
                rule("bal-spread", "spaciousness", "spatial_spread", 0.7, 1.3),
                rule("bal-saturation", "tension", "palette_saturation", 0.8, 1.25),
            ],
            selection: vec![
                sel("flowing", 0.10, &[("warmth", 0.5)]),
                sel("aurora", 0.0, &[("brightness", 0.4)]),
                sel("ripples", 0.0, &[("rhythmic_complexity", 0.5)]),
                sel("song", 0.0, &[("dynamic_intensity", 0.5)]),
                sel("breathing", 0.0, &[("softness", 0.4)]),
                sel("solar", 0.0, &[("warmth", 0.3)]),
            ],
        },
        MappingProfile {
            ambience_mapping: MAPPING_VERSION,
            name: "Impulse".to_string(),
            baseline: Baseline::default(),
            rules: vec![
                rule("imp-intensity", "attack", "intensity", 0.5, 1.5),
                rule("imp-speed", "attack", "movement_speed", 0.3, 2.6),
                rule("imp-brightness", "punch", "brightness", 0.6, 1.3),
                rule(
                    "imp-transition",
                    "rhythmic_complexity",
                    "transition_rate",
                    0.5,
                    1.0,
                ),
                rule("imp-palette", "tension", "palette_shift", -140.0, 140.0),
                rule(
                    "imp-density",
                    "perceived_density",
                    "effect_density",
                    0.4,
                    1.4,
                ),
                rule("imp-temporal", "attack", "temporal_variation", 0.1, 0.9),
            ],
            selection: vec![
                sel("song", 0.0, &[("attack", 0.8), ("dynamic_intensity", 0.3)]),
                sel("ripples", 0.0, &[("rhythmic_complexity", 0.7)]),
                sel(
                    "spiral",
                    0.0,
                    &[("rhythmic_complexity", 0.4), ("brightness", 0.3)],
                ),
                sel("reaction-diffusion", 0.0, &[("tension", 0.5)]),
                sel("starfield", 0.0, &[("airiness", 0.4)]),
            ],
        },
        MappingProfile {
            ambience_mapping: MAPPING_VERSION,
            name: "Atmospheric".to_string(),
            baseline: Baseline::default(),
            rules: vec![
                MappingRule {
                    curve: "invert".to_string(),
                    id: "atm-speed".to_string(),
                    ..rule("atm-speed", "softness", "movement_speed", 0.08, 0.7)
                },
                rule("atm-brightness", "warmth", "brightness", 0.45, 1.0),
                rule("atm-palette", "warmth", "palette_shift", -40.0, 70.0),
                rule(
                    "atm-repetition",
                    "harmonic_richness",
                    "repetition",
                    0.2,
                    0.9,
                ),
                MappingRule {
                    curve: "invert".to_string(),
                    id: "atm-transition".to_string(),
                    ..rule("atm-transition", "tension", "transition_rate", 0.05, 0.5)
                },
                rule("atm-spread", "spaciousness", "spatial_spread", 0.8, 1.4),
                rule("atm-temporal", "softness", "temporal_variation", 0.3, 0.8),
            ],
            selection: vec![
                sel("flowing", 0.0, &[("warmth", 0.7)]),
                sel("breathing", 0.0, &[("softness", 0.6)]),
                sel("solar", 0.0, &[("warmth", 0.4)]),
                sel("aurora", 0.0, &[("airiness", 0.5)]),
                sel("starfield", 0.05, &[("airiness", 0.3)]),
            ],
        },
    ]
}

pub fn builtin_profile(name: &str) -> Option<MappingProfile> {
    builtin_profiles().into_iter().find(|p| p.name == name)
}

pub fn builtin_names() -> Vec<&'static str> {
    vec!["Balanced", "Impulse", "Atmospheric"]
}
