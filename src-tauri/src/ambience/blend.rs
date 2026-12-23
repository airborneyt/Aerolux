//! src-tauri/src/ambience/blend.rs
//! layer blend operations
//!
//! `D` is the destination colour, `S` the source colour, `a` the effective
//! source alpha (pixel alpha * layer opacity)

use super::frame::Rgba;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum BlendMode {
    Normal,
    Add,
    Multiply,
    Screen,
    Max,
}

impl BlendMode {
    pub fn parse(s: &str) -> Option<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "normal" => Some(BlendMode::Normal),
            "add" => Some(BlendMode::Add),
            "multiply" => Some(BlendMode::Multiply),
            "screen" => Some(BlendMode::Screen),
            "max" => Some(BlendMode::Max),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            BlendMode::Normal => "normal",
            BlendMode::Add => "add",
            BlendMode::Multiply => "multiply",
            BlendMode::Screen => "screen",
            BlendMode::Max => "max",
        }
    }
}

/// one channel of the spec's blend table
pub fn blend_channel(mode: BlendMode, d: f32, s: f32, a: f32) -> f32 {
    match mode {
        BlendMode::Normal => s * a + d * (1.0 - a),
        BlendMode::Add => (d + s * a).min(1.0),
        BlendMode::Multiply => d * ((1.0 - a) + s * a),
        BlendMode::Screen => 1.0 - (1.0 - d) * (1.0 - s * a),
        BlendMode::Max => {
            let m = d.max(s);
            d + (m - d) * a
        }
    }
}

/// composites one straight-alpha source pixel onto a destination pixel
pub fn blend_pixel(mode: BlendMode, dst: Rgba, src: Rgba, opacity: f32) -> Rgba {
    let a = (src.a * opacity).clamp(0.0, 1.0);
    if a <= 0.0 {
        return dst;
    }
    Rgba {
        r: blend_channel(mode, dst.r, src.r, a).clamp(0.0, 1.0),
        g: blend_channel(mode, dst.g, src.g, a).clamp(0.0, 1.0),
        b: blend_channel(mode, dst.b, src.b, a).clamp(0.0, 1.0),
        a: (a + dst.a * (1.0 - a)).clamp(0.0, 1.0),
    }
}
