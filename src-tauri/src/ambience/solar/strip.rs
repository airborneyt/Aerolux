//! src-tauri/src/ambience/solar/strip.rs
//! the full-day preview strip

use crate::ambience::solar::calendar::day_of_year_utc;
use crate::ambience::solar::position::sun_position;
use crate::ambience::solar::seasonal::season_factor;
use crate::ambience::solar::sky::SkyLook;

pub fn day_strip(
    look: &SkyLook,
    lat_deg: f64,
    lon_deg: f64,
    utc_midnight: f64,
    samples: usize,
) -> Vec<[u8; 3]> {
    let n = samples.max(1);
    (0..n)
        .map(|i| {
            let t = utc_midnight + i as f64 * 86_400.0 / n as f64;
            let elevation = sun_position(t, lat_deg, lon_deg).elevation_deg;
            let season = season_factor(lat_deg, day_of_year_utc(t));
            look.colour(elevation, season, 0.5).to_rgb63()
        })
        .collect()
}
