//! src-tauri/src/ambience/intention.rs
//! Visual Intention
//! mapping stage 2 of 5

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct VisualIntention {
    pub active: bool,
    pub profile_name: String,
    pub selected_mode: String,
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

impl VisualIntention {
    pub fn baseline() -> Self {
        Self {
            active: false,
            profile_name: String::new(),
            selected_mode: String::new(),
            brightness: 1.0,
            intensity: 1.0,
            movement_speed: 1.0,
            movement_direction: 0.0,
            spatial_spread: 1.0,
            effect_density: 1.0,
            repetition: 0.0,
            transition_rate: 0.4,
            temporal_variation: 0.0,
            palette_shift: 0.0,
            palette_saturation: 1.0,
        }
    }

    pub fn sanitise(mut self) -> Self {
        fn c(v: f32, lo: f32, hi: f32, fallback: f32) -> f32 {
            if v.is_finite() {
                v.clamp(lo, hi)
            } else {
                fallback
            }
        }
        self.brightness = c(self.brightness, 0.0, 1.5, 1.0);
        self.intensity = c(self.intensity, 0.05, 1.5, 1.0);
        self.movement_speed = c(self.movement_speed, 0.0, 3.0, 1.0);
        self.movement_direction = c(self.movement_direction, -1.0, 1.0, 0.0);
        self.spatial_spread = c(self.spatial_spread, 0.0, 1.5, 1.0);
        self.effect_density = c(self.effect_density, 0.0, 1.5, 1.0);
        self.repetition = c(self.repetition, 0.0, 1.0, 0.0);
        self.transition_rate = c(self.transition_rate, 0.0, 1.0, 0.4);
        self.temporal_variation = c(self.temporal_variation, 0.0, 1.0, 0.0);
        self.palette_shift = c(self.palette_shift, -180.0, 180.0, 0.0);
        self.palette_saturation = c(self.palette_saturation, 0.0, 1.5, 1.0);
        self
    }

    pub fn norm(&self, field: &str) -> f32 {
        let v = match field {
            "brightness" => self.brightness / 1.5,
            "intensity" => (self.intensity - 0.05) / 1.45,
            "movement_speed" => self.movement_speed / 3.0,
            "movement_direction" => (self.movement_direction + 1.0) / 2.0,
            "spatial_spread" => self.spatial_spread / 1.5,
            "effect_density" => self.effect_density / 1.5,
            "repetition" => self.repetition,
            "transition_rate" => self.transition_rate,
            "temporal_variation" => self.temporal_variation,
            "palette_shift" => (self.palette_shift + 180.0) / 360.0,
            "palette_saturation" => self.palette_saturation / 1.5,
            _ => 0.5,
        };
        if v.is_finite() {
            v.clamp(0.0, 1.0)
        } else {
            0.5
        }
    }

    pub fn set_target(&mut self, target: &str, value: f32) {
        match target {
            "brightness" => self.brightness = value,
            "intensity" => self.intensity = value,
            "movement_speed" => self.movement_speed = value,
            "movement_direction" => self.movement_direction = value,
            "spatial_spread" => self.spatial_spread = value,
            "effect_density" => self.effect_density = value,
            "repetition" => self.repetition = value,
            "transition_rate" => self.transition_rate = value,
            "temporal_variation" => self.temporal_variation = value,
            "palette_shift" => self.palette_shift = value,
            "palette_saturation" => self.palette_saturation = value,
            _ => {}
        }
    }
}

pub const INTENTION_TARGETS: &[&str] = &[
    "brightness",
    "intensity",
    "movement_speed",
    "movement_direction",
    "spatial_spread",
    "effect_density",
    "repetition",
    "transition_rate",
    "temporal_variation",
    "palette_shift",
    "palette_saturation",
];
