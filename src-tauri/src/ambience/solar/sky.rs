//! src-tauri/src/ambience/solar/sky.rs
//! the sky's colour at one elevation and height

use crate::ambience::frame::Rgba;
use crate::ambience::solar::night::{night_colour, night_weight, NightMode, NightThreshold};
use crate::ambience::solar::palette::SkyPalette;
use crate::ambience::solar::seasonal::{apply as apply_season, SeasonalSettings};

/// everything that shapes the sky's colour except the sun itself
pub struct SkyLook<'a> {
    pub palette: &'a SkyPalette,
    pub night: NightMode,
    pub threshold: NightThreshold,
    pub seasonal: SeasonalSettings,
    pub brightness: f32,
}

impl SkyLook<'_> {
    pub fn colour(&self, elevation: f64, season: f32, h: f32) -> Rgba {
        let sky = apply_season(
            self.palette.colour(elevation as f32, h),
            season,
            &self.seasonal,
        );
        let nw = night_weight(elevation, self.threshold.degrees());
        let night = night_colour(self.night, h, sky);
        let c = Rgba::lerp(sky, night, nw);
        Rgba::new(
            c.r * self.brightness,
            c.g * self.brightness,
            c.b * self.brightness,
            c.a,
        )
    }
}
