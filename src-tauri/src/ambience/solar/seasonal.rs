//! src-tauri/src/ambience/solar/seasonal.rs
//! seasonal modifier
//!
//! summer is warmer and richer. winter is cooler and paler

use std::f64::consts::TAU;

use crate::ambience::frame::Rgba;

pub const PEAK_DOY: f64 = 172.0;

const WARMTH_GAIN: f32 = 0.25;
const SATURATION_GAIN: f32 = 0.30;
const BRIGHTNESS_GAIN: f32 = 0.15;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SeasonalSettings {
    pub strength: f32,
    pub warmth: f32,
    pub saturation: f32,
    pub brightness: f32,
}

impl Default for SeasonalSettings {
    fn default() -> Self {
        Self {
            strength: 0.3,
            warmth: 1.0,
            saturation: 1.0,
            brightness: 1.0,
        }
    }
}

pub fn season_factor(lat_deg: f64, doy: f64) -> f32 {
    let f = (TAU * (doy - PEAK_DOY) / 365.25).cos() as f32;
    if lat_deg < 0.0 {
        -f
    } else {
        f
    }
}

pub fn apply(c: Rgba, season: f32, s: &SeasonalSettings) -> Rgba {
    let e = season * s.strength;
    if e == 0.0 {
        return c;
    }

    // warmth: push red up and blue down in summer (the reverse in winter)
    let w = e * s.warmth * WARMTH_GAIN;
    let r = c.r * (1.0 + w);
    let b = c.b * (1.0 - w);

    // saturation: pull toward luminance in winter (paler) (push away in summer)
    let lum = 0.2126 * r + 0.7152 * c.g + 0.0722 * b;
    let k = 1.0 + e * s.saturation * SATURATION_GAIN;
    let sat = |v: f32| lum + (v - lum) * k;

    // brightness: a small lift in summer, a small dip in winter
    let bright = 1.0 + e * s.brightness * BRIGHTNESS_GAIN;

    Rgba::new(
        (sat(r) * bright).clamp(0.0, 1.0),
        (sat(c.g) * bright).clamp(0.0, 1.0),
        (sat(b) * bright).clamp(0.0, 1.0),
        c.a,
    )
}
