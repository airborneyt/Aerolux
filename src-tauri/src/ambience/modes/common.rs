//! src-tauri/src/ambience/modes/common.rs
//! small helpers shared by the generative modes

use crate::ambience::mode::{ParamKind, ParamSpec, ParamValue};

/// full-range RGB63 colour parameter
pub fn colour_spec(
    key: &'static str,
    label: &'static str,
    default: [u8; 3],
    hint: &'static str,
) -> ParamSpec {
    ParamSpec {
        key,
        label,
        kind: ParamKind::Colour,
        default: ParamValue::Colour(default),
        hint,
    }
}

/// clamped number parameter
pub fn number_spec(
    key: &'static str,
    label: &'static str,
    min: f32,
    max: f32,
    step: f32,
    default: f32,
    hint: &'static str,
) -> ParamSpec {
    ParamSpec {
        key,
        label,
        kind: ParamKind::Number { min, max, step },
        default: ParamValue::Number(default),
        hint,
    }
}

pub fn smoothstep(t: f32) -> f32 {
    let t = t.clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

/// hash value in 0..=1 from two coords and a seed
pub fn hash01(x: f32, y: f32, seed: u32) -> f32 {
    let s = (x * 127.1 + y * 311.7 + seed as f32 * 74.7).sin() * 43_758.547;
    s - s.floor()
}

/// normalised canvas position in -0.5..=0.5 for a cell
pub fn unit(x: usize, y: usize, w: usize, h: usize) -> (f32, f32) {
    let sx = (w.max(2) - 1) as f32;
    let sy = (h.max(2) - 1) as f32;
    (x as f32 / sx - 0.5, y as f32 / sy - 0.5)
}
