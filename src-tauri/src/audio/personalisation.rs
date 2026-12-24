//! src-tauri/src/audio/personalisation.rs
//! personalisation core: training examples and lightweight residual linear heads


use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use super::perception::PerceptionState;

pub const PERSONALISATION_VERSION: u32 = 1;
pub const MIN_TRAINING_EXAMPLES: usize = 3;

pub const PERCEPTION_INPUT_FIELDS: &[&str] = &[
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

pub const PERCEPTION_OUTPUT_FIELDS: &[&str] = &[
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
];

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct TrainingExample {
    #[serde(default)]
    pub id: String,
    pub domain: String,
    pub kind: String,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub inputs: BTreeMap<String, f32>,
    #[serde(default)]
    pub targets: BTreeMap<String, f32>,
    #[serde(default)]
    pub choice: Option<String>,
    #[serde(default)]
    pub note: String,
    #[serde(default)]
    pub timestamp_s: f64,
}

impl TrainingExample {
    pub fn validate(&self) -> Result<(), String> {
        if !matches!(self.domain.as_str(), "perception" | "visual") {
            return Err(format!("unknown domain '{}'", self.domain));
        }
        if self.kind.trim().is_empty() || self.kind.chars().count() > 40 {
            return Err("example kind must be 1–40 characters".into());
        }
        if self.inputs.is_empty() {
            return Err("example has no inputs".into());
        }
        if self.targets.is_empty() && self.choice.is_none() {
            return Err("example has no targets or choice".into());
        }
        for (k, v) in self.inputs.iter().chain(self.targets.iter()) {
            if k.is_empty() || !v.is_finite() {
                return Err("example features must be named and finite".into());
            }
        }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct TrainingDataset {
    pub personalisation_data: u32,
    #[serde(default)]
    pub next_id: u64,
    #[serde(default)]
    pub examples: Vec<TrainingExample>,
}

impl Default for TrainingDataset {
    fn default() -> Self {
        Self::new()
    }
}

impl TrainingDataset {
    pub fn new() -> Self {
        Self {
            personalisation_data: PERSONALISATION_VERSION,
            next_id: 1,
            examples: Vec::new(),
        }
    }

    pub fn add(&mut self, mut example: TrainingExample) -> Result<String, String> {
        example.validate()?;
        if example.id.trim().is_empty() {
            example.id = format!("ex-{}", self.next_id);
            self.next_id += 1;
        }
        let id = example.id.clone();
        self.examples.push(example);
        Ok(id)
    }

    pub fn remove(&mut self, id: &str) -> bool {
        let before = self.examples.len();
        self.examples.retain(|e| e.id != id);
        self.examples.len() != before
    }

    pub fn clear(&mut self) {
        self.examples.clear();
    }

    pub fn by_domain(&self, domain: &str) -> Vec<&TrainingExample> {
        self.examples
            .iter()
            .filter(|e| e.domain == domain)
            .collect()
    }

    pub fn to_json(&self) -> String {
        serde_json::to_string(self).unwrap_or_default()
    }

    pub fn from_json(text: &str) -> Result<Self, String> {
        let d: TrainingDataset =
            serde_json::from_str(text).map_err(|e| format!("not training data: {e}"))?;
        if d.personalisation_data != PERSONALISATION_VERSION {
            return Err(format!(
                "unsupported training-data format {}",
                d.personalisation_data
            ));
        }
        for e in &d.examples {
            e.validate()?;
        }
        Ok(d)
    }
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct TrainingMetrics {
    pub examples_used: usize,
    pub validation_examples: usize,
    pub rmse_before: f32,
    pub rmse_after: f32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct LinearHead {
    pub features: Vec<String>,
    pub outputs: Vec<String>,
    pub bias: Vec<f32>,
    pub weights: Vec<Vec<f32>>,
    pub alpha: f32,
}

impl LinearHead {
    pub fn predict_residual(&self, x: &[f32]) -> Vec<f32> {
        self.outputs
            .iter()
            .enumerate()
            .map(|(i, _)| {
                let mut s = self.bias.get(i).copied().unwrap_or(0.0);
                if let Some(w) = self.weights.get(i) {
                    for (j, v) in w.iter().enumerate() {
                        s += v * x.get(j).copied().unwrap_or(0.0);
                    }
                }
                if s.is_finite() {
                    s
                } else {
                    0.0
                }
            })
            .collect()
    }

    pub fn validate_shape(&self, features: &[&str]) -> Result<(), String> {
        if self.features.iter().map(|s| s.as_str()).collect::<Vec<_>>() != features {
            return Err("head feature schema does not match this build".into());
        }
        if self.bias.len() != self.outputs.len() || self.weights.len() != self.outputs.len() {
            return Err("head bias/weight rows do not match outputs".into());
        }
        for w in &self.weights {
            if w.len() != features.len() {
                return Err("head weight row has wrong width".into());
            }
        }
        if !self.alpha.is_finite() {
            return Err("head alpha must be finite".into());
        }
        Ok(())
    }
}

fn ridge_solve(rows: &[Vec<f64>], targets: &[f64], dim: usize) -> Vec<f64> {
    let n = dim + 1; // + bias
    let mut a = vec![vec![0.0f64; n]; n];
    let mut b = vec![0.0f64; n];
    let lambda = 0.1 * rows.len().max(1) as f64 + 0.5;
    for (row, y) in rows.iter().zip(targets.iter()) {
        let mut x = row.clone();
        x.push(1.0);
        for i in 0..n {
            b[i] += x[i] * y;
            for j in 0..n {
                a[i][j] += x[i] * x[j];
            }
        }
    }
    for (i, row) in a.iter_mut().take(dim).enumerate() {
        row[i] += lambda;
    }
    a[dim][dim] += 1e-6;
    for col in 0..n {
        let mut pivot = col;
        for r in (col + 1)..n {
            if a[r][col].abs() > a[pivot][col].abs() {
                pivot = r;
            }
        }
        if pivot != col {
            a.swap(col, pivot);
            b.swap(col, pivot);
        }
        let div = a[col][col];
        if div.abs() < 1e-12 {
            continue;
        }
        for r in (col + 1)..n {
            let factor = a[r][col] / div;
            if factor == 0.0 {
                continue;
            }
            for c in col..n {
                a[r][c] -= factor * a[col][c];
            }
            b[r] -= factor * b[col];
        }
    }
    let mut w = vec![0.0f64; n];
    for i in (0..n).rev() {
        let mut s = b[i];
        for c in (i + 1)..n {
            s -= a[i][c] * w[c];
        }
        w[i] = if a[i][i].abs() > 1e-12 {
            s / a[i][i]
        } else {
            0.0
        };
    }
    w
}

pub fn train_head<F>(
    examples: &[&TrainingExample],
    features: &[&str],
    allowed_outputs: &[&str],
    mut base_value: F,
) -> Result<(LinearHead, TrainingMetrics), String>
where
    F: FnMut(&TrainingExample, &str) -> f32,
{
    let mut outputs: Vec<String> = Vec::new();
    for cand in allowed_outputs {
        if examples.iter().any(|e| e.targets.contains_key(*cand)) {
            outputs.push(cand.to_string());
        }
    }
    if outputs.is_empty() {
        return Err("no trainable targets in examples".into());
    }
    let usable: Vec<&TrainingExample> = examples
        .iter()
        .copied()
        .filter(|e| outputs.iter().any(|o| e.targets.contains_key(o)))
        .collect();
    if usable.len() < MIN_TRAINING_EXAMPLES {
        return Err(format!(
            "need at least {MIN_TRAINING_EXAMPLES} usable examples, have {}",
            usable.len()
        ));
    }
    let use_split = usable.len() >= 8;
    let (train_idx, valid_idx): (Vec<usize>, Vec<usize>) = if use_split {
        let (mut tr, mut va) = (Vec::new(), Vec::new());
        for (i, _) in usable.iter().enumerate() {
            if i % 4 == 3 {
                va.push(i)
            } else {
                tr.push(i)
            }
        }
        (tr, va)
    } else {
        let all: Vec<usize> = (0..usable.len()).collect();
        (all.clone(), all)
    };

    let input_vec = |e: &TrainingExample| -> Vec<f32> {
        features
            .iter()
            .map(|f| e.inputs.get(*f).copied().unwrap_or(0.0))
            .collect()
    };

    let mut head = LinearHead {
        features: features.iter().map(|s| s.to_string()).collect(),
        outputs: outputs.clone(),
        bias: Vec::new(),
        weights: Vec::new(),
        alpha: (train_idx.len() as f32 / 12.0).clamp(0.2, 1.0),
    };

    for out in &outputs {
        let rows: Vec<Vec<f64>> = train_idx
            .iter()
            .filter_map(|&i| {
                let e = usable[i];
                e.targets
                    .get(out)
                    .map(|_| input_vec(e).iter().map(|v| *v as f64).collect::<Vec<_>>())
            })
            .collect();
        let ys: Vec<f64> = train_idx
            .iter()
            .filter_map(|&i| {
                let e = usable[i];
                e.targets.get(out).map(|t| (*t - base_value(e, out)) as f64)
            })
            .collect();
        if rows.len() < 2 {
            head.bias.push(0.0);
            head.weights.push(vec![0.0; features.len()]);
            continue;
        }
        let w = ridge_solve(&rows, &ys, features.len());
        head.bias.push(w[features.len()] as f32);
        head.weights
            .push(w[..features.len()].iter().map(|v| *v as f32).collect());
    }

    let (mut se_before, mut se_after, mut count) = (0.0f64, 0.0f64, 0usize);
    for &i in &valid_idx {
        let e = usable[i];
        let x = input_vec(e);
        let residuals = head.predict_residual(&x);
        for (oi, out) in outputs.iter().enumerate() {
            if let Some(t) = e.targets.get(out) {
                let base = base_value(e, out) as f64;
                let adapted = base + head.alpha as f64 * residuals[oi] as f64;
                se_before += (base - *t as f64).powi(2);
                se_after += (adapted - *t as f64).powi(2);
                count += 1;
            }
        }
    }
    let rmse = |se: f64| {
        if count > 0 {
            (se / count as f64).sqrt() as f32
        } else {
            0.0
        }
    };
    let metrics = TrainingMetrics {
        examples_used: usable.len(),
        validation_examples: valid_idx.len(),
        rmse_before: rmse(se_before),
        rmse_after: rmse(se_after),
    };
    if use_split && metrics.rmse_after > metrics.rmse_before * 1.05 && metrics.rmse_before > 0.01 {
        return Err(format!(
            "training did not improve validation (rmse {:.3} -> {:.3}); profile not installed",
            metrics.rmse_before, metrics.rmse_after
        ));
    }
    Ok((head, metrics))
}

// perception profile (domain 1) ––––––––––––––––––––––––––––––––––––

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PerceptionProfile {
    pub personalisation: u32,
    pub version: u32,
    pub parent_version: Option<u32>,
    pub head: LinearHead,
    pub metrics: TrainingMetrics,
}

pub fn perception_inputs(state: &PerceptionState) -> Vec<f32> {
    PERCEPTION_INPUT_FIELDS
        .iter()
        .map(|f| perception_field(state, f))
        .collect()
}

pub fn perception_field(state: &PerceptionState, field: &str) -> f32 {
    let v = match field {
        "warmth" => state.warmth,
        "brightness" => state.brightness,
        "softness" => state.softness,
        "roughness" => state.roughness,
        "airiness" => state.airiness,
        "harmonic_richness" => state.harmonic_richness,
        "sonic_thickness" => state.sonic_thickness,
        "punch" => state.punch,
        "attack" => state.attack,
        "decay" => state.decay,
        "rhythmic_complexity" => state.rhythmic_complexity,
        "spectral_complexity" => state.spectral_complexity,
        "layering" => state.layering,
        "perceived_density" => state.perceived_density,
        "dynamic_intensity" => state.dynamic_intensity,
        "tension" => state.tension,
        "spaciousness" => state.spaciousness,
        "atmosphere_calm" => state.atmosphere_calm,
        "atmosphere_energetic" => state.atmosphere_energetic,
        "atmosphere_tense" => state.atmosphere_tense,
        "atmosphere_warm" => state.atmosphere_warm,
        "confidence" => state.confidence,
        _ => 0.0,
    };
    if v.is_finite() {
        v
    } else {
        0.0
    }
}

pub fn set_perception_field(state: &mut PerceptionState, field: &str, value: f32) {
    let v = value.clamp(0.0, 1.0);
    match field {
        "warmth" => state.warmth = v,
        "brightness" => state.brightness = v,
        "softness" => state.softness = v,
        "roughness" => state.roughness = v,
        "airiness" => state.airiness = v,
        "harmonic_richness" => state.harmonic_richness = v,
        "sonic_thickness" => state.sonic_thickness = v,
        "punch" => state.punch = v,
        "attack" => state.attack = v,
        "decay" => state.decay = v,
        "rhythmic_complexity" => state.rhythmic_complexity = v,
        "spectral_complexity" => state.spectral_complexity = v,
        "layering" => state.layering = v,
        "perceived_density" => state.perceived_density = v,
        "dynamic_intensity" => state.dynamic_intensity = v,
        "tension" => state.tension = v,
        "spaciousness" => state.spaciousness = v,
        "atmosphere_calm" => state.atmosphere_calm = v,
        "atmosphere_energetic" => state.atmosphere_energetic = v,
        "atmosphere_tense" => state.atmosphere_tense = v,
        "atmosphere_warm" => state.atmosphere_warm = v,
        _ => {}
    }
}

pub fn apply_perception_profiles(
    base: &PerceptionState,
    profiles: &[(PerceptionProfile, f32)],
) -> PerceptionState {
    if !base.active || profiles.is_empty() {
        return base.clone();
    }
    let x = perception_inputs(base);
    let mut out = base.clone();
    let mut acc: std::collections::BTreeMap<String, (f32, f32)> = std::collections::BTreeMap::new();
    for (profile, weight) in profiles {
        let w = if weight.is_finite() {
            weight.max(0.0)
        } else {
            0.0
        };
        if w <= 0.0 {
            continue;
        }
        let residuals = profile.head.predict_residual(&x);
        for (i, field) in profile.head.outputs.iter().enumerate() {
            let r = residuals.get(i).copied().unwrap_or(0.0);
            let e = acc.entry(field.clone()).or_insert((0.0, 0.0));
            e.0 += w * profile.head.alpha * r;
            e.1 += w;
        }
    }
    for (field, (sum, wsum)) in acc {
        if wsum > 1e-9 {
            let base_v = perception_field(base, &field);
            set_perception_field(&mut out, &field, (base_v + sum / wsum).clamp(0.0, 1.0));
        }
    }
    out
}

// portable profile metadata and document –––––––––––––––––––––––––––

pub const SUPPORTED_MODEL_ARCH: &str = "linear-residual-head-v1";
pub const KNOWN_BASE_MODELS: &[&str] = &["base-perception-v1", "base-mapping-v1"];

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ProfileMeta {
    pub id: String,
    pub name: String,
    pub author: String,
    pub licence: String,
    #[serde(default)]
    pub attribution: String,
    #[serde(default)]
    pub created_unix_s: f64,
    pub perception_schema_version: u32,
    pub measured_schema_version: u32,
    pub model_arch: String,
    #[serde(default)]
    pub dependencies: Vec<String>,
}

impl ProfileMeta {
    pub fn local(id: &str, name: &str, domain: &str) -> Self {
        let dependencies = if domain == "visual" {
            vec!["base-perception-v1".into(), "base-mapping-v1".into()]
        } else {
            vec!["base-perception-v1".into()]
        };
        Self {
            id: id.into(),
            name: name.into(),
            author: "You".into(),
            licence: "Personal use".into(),
            attribution: String::new(),
            created_unix_s: 0.0,
            perception_schema_version: super::perception::PERCEPTION_SCHEMA_VERSION,
            measured_schema_version: super::measured::MEASURED_SCHEMA_VERSION,
            model_arch: SUPPORTED_MODEL_ARCH.into(),
            dependencies,
        }
    }

    pub fn validate_for(&self, domain: &str) -> Result<(), String> {
        if self.id.trim().is_empty()
            || self.id.chars().count() > 80
            || self.id.contains(char::is_whitespace)
        {
            return Err("profile id must be 1–80 non-whitespace characters".into());
        }
        if self.name.trim().is_empty() || self.name.chars().count() > 60 {
            return Err("profile needs a name of 1–60 characters".into());
        }
        if self.author.trim().is_empty() {
            return Err("profile needs author metadata".into());
        }
        if self.licence.trim().is_empty() {
            return Err("profile needs licence information".into());
        }
        if self.perception_schema_version != super::perception::PERCEPTION_SCHEMA_VERSION {
            return Err(format!(
                "profile requires perception schema v{}, this build provides v{}",
                self.perception_schema_version,
                super::perception::PERCEPTION_SCHEMA_VERSION
            ));
        }
        if self.measured_schema_version != super::measured::MEASURED_SCHEMA_VERSION {
            return Err(format!(
                "profile requires measured schema v{}, this build provides v{}",
                self.measured_schema_version,
                super::measured::MEASURED_SCHEMA_VERSION
            ));
        }
        if self.model_arch != SUPPORTED_MODEL_ARCH {
            return Err(format!(
                "profile architecture '{}' is not supported by this build (supports '{SUPPORTED_MODEL_ARCH}')",
                self.model_arch
            ));
        }
        for dep in &self.dependencies {
            if !KNOWN_BASE_MODELS.contains(&dep.as_str()) {
                return Err(format!(
                    "unknown dependency '{dep}' (known: {})",
                    KNOWN_BASE_MODELS.join(", ")
                ));
            }
        }
        let required: &[&str] = if domain == "visual" {
            &["base-perception-v1", "base-mapping-v1"]
        } else {
            &["base-perception-v1"]
        };
        for req in required {
            if !self.dependencies.iter().any(|d| d == req) {
                return Err(format!("profile is missing required dependency '{req}'"));
            }
        }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PerceptionProfileDoc {
    pub kind: String,
    pub format: u32,
    pub meta: ProfileMeta,
    pub profile: PerceptionProfile,
}

impl PerceptionProfileDoc {
    pub const FORMAT: u32 = 1;

    pub fn validate(&self) -> Result<(), String> {
        if self.kind != "perception-profile" {
            return Err(format!(
                "expected kind 'perception-profile', got '{}'",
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
        self.meta.validate_for("perception")?;
        if self.profile.personalisation != PERSONALISATION_VERSION {
            return Err(format!(
                "unsupported personalisation schema {}",
                self.profile.personalisation
            ));
        }
        self.profile.head.validate_shape(PERCEPTION_INPUT_FIELDS)?;
        for out in &self.profile.head.outputs {
            if !PERCEPTION_OUTPUT_FIELDS.contains(&out.as_str()) {
                return Err(format!(
                    "head output '{out}' is not a perception characteristic"
                ));
            }
        }
        Ok(())
    }

    pub fn to_json(&self) -> String {
        serde_json::to_string_pretty(self).unwrap_or_default()
    }

    pub fn from_json(text: &str) -> Result<Self, String> {
        let d: PerceptionProfileDoc =
            serde_json::from_str(text).map_err(|e| format!("not a perception profile: {e}"))?;
        d.validate()?;
        Ok(d)
    }
}

pub fn train_perception_profile(
    examples: &[&TrainingExample],
    version: u32,
    parent_version: Option<u32>,
) -> Result<PerceptionProfile, String> {
    let (head, metrics) = train_head(
        examples,
        PERCEPTION_INPUT_FIELDS,
        PERCEPTION_OUTPUT_FIELDS,
        |e, out| e.inputs.get(out).copied().unwrap_or(0.0),
    )?;
    Ok(PerceptionProfile {
        personalisation: PERSONALISATION_VERSION,
        version,
        parent_version,
        head,
        metrics,
    })
}
