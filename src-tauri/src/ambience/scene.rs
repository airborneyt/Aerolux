// src-tauri/src/ambience/scene.rs
//! versioned scene documents

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use super::mode::ParamValue;

pub const SCENE_VERSION: u32 = 1;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct SceneDoc {
    pub ambience_scene: u32,
    pub layers: Vec<LayerDoc>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct LayerDoc {
    pub id: String,
    pub mode: String,
    pub mode_version: u32,
    pub blend: String,
    pub opacity: f32,
    pub enabled: bool,
    pub params: BTreeMap<String, Value>,
}

/// report what a load did
#[derive(Clone, Debug, Default, PartialEq)]
pub struct LoadReport {
    pub skipped_layers: Vec<String>,
    pub ignored: Vec<(String, String)>,
    pub rejected: Vec<(String, String, String)>,
}

pub fn param_to_json(v: &ParamValue) -> Value {
    match v {
        ParamValue::Number(n) => json!(n),
        ParamValue::Choice(s) => json!(s),
        ParamValue::Colour(c) => json!(c),
    }
}

/// reads a JSON value as a parameter
pub fn param_from_json(v: &Value) -> Result<ParamValue, String> {
    if let Some(n) = v.as_f64() {
        return Ok(ParamValue::Number(n as f32));
    }
    if let Some(s) = v.as_str() {
        return Ok(ParamValue::Choice(s.to_string()));
    }
    if let Some(arr) = v.as_array() {
        if arr.len() == 3 {
            let mut c = [0u8; 3];
            for (i, item) in arr.iter().enumerate() {
                c[i] = item
                    .as_u64()
                    .ok_or("colour channels must be integers")?
                    .min(63) as u8;
            }
            return Ok(ParamValue::Colour(c));
        }
    }
    Err("unsupported parameter value".into())
}

/// brings a layer's parameters from `from` to `to` mode version
pub fn migrate_params(
    mode_id: &str,
    from: u32,
    to: u32,
    params: BTreeMap<String, Value>,
) -> BTreeMap<String, Value> {
    let _ = (mode_id, from, to);
    params
}
