//! src-tauri/src/ambience/solar/night.rs
//! phases and night behaviour

use crate::ambience::frame::Rgba;

/// half-width of the blend band (in deg)
pub const NIGHT_BLEND_BAND_DEG: f64 = 1.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum NightThreshold {
    Sunset,
    Civil,
    Nautical,
    Astronomical,
}

impl NightThreshold {
    pub fn degrees(self) -> f64 {
        match self {
            NightThreshold::Sunset => -0.833,
            NightThreshold::Civil => -6.0,
            NightThreshold::Nautical => -12.0,
            NightThreshold::Astronomical => -18.0,
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "sunset" => Some(NightThreshold::Sunset),
            "civil" => Some(NightThreshold::Civil),
            "nautical" => Some(NightThreshold::Nautical),
            "astronomical" => Some(NightThreshold::Astronomical),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            NightThreshold::Sunset => "sunset",
            NightThreshold::Civil => "civil",
            NightThreshold::Nautical => "nautical",
            NightThreshold::Astronomical => "astronomical",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum NightMode {
    Off,
    Dim([u8; 3]),
    Custom { zenith: [u8; 3], horizon: [u8; 3] },
}

/// night colour at a canvas height `h` (0 horizon, 1 zenith)
pub fn night_colour(mode: NightMode, h: f32, sky: Rgba) -> Rgba {
    match mode {
        NightMode::Off => Rgba::new(sky.r, sky.g, sky.b, 0.0),
        NightMode::Dim(c) => Rgba::from_rgb63(c),
        NightMode::Custom { zenith, horizon } => Rgba::lerp(
            Rgba::from_rgb63(horizon),
            Rgba::from_rgb63(zenith),
            h.clamp(0.0, 1.0),
        ),
    }
}

pub fn night_weight(elevation_deg: f64, threshold_deg: f64) -> f32 {
    let t = (0.5 + (threshold_deg - elevation_deg) / (2.0 * NIGHT_BLEND_BAND_DEG)).clamp(0.0, 1.0);
    (t * t * (3.0 - 2.0 * t)) as f32
}
