//! src-tauri/src/ambience/modes/solar.rs
//! solar sky

use crate::ambience::frame::{Frame, Rgba};
use crate::ambience::mode::{
    validate_for_key, AmbienceMode, ModeKind, ParamKind, ParamSpec, ParamValue, RenderCtx,
};
use crate::ambience::palette::doc::{PaletteBody, PaletteDoc};
use crate::ambience::solar::calendar::day_of_year_utc;
use crate::ambience::solar::night::{NightMode, NightThreshold};
use crate::ambience::solar::palette::SkyPalette;
use crate::ambience::solar::position::sun_position;
use crate::ambience::solar::seasonal::{season_factor, SeasonalSettings};
use crate::ambience::solar::sky::SkyLook;
use crate::ambience::solar::strip::day_strip;

pub const ID: &str = "solar";

const SUN_CADENCE_S: f64 = 1.0;
const JUMP_THRESHOLD_S: f64 = 60.0;
const FADE_S: f64 = 1.5;

const THRESHOLD_OPTIONS: &[&str] = &["sunset", "civil", "nautical", "astronomical"];
const NIGHT_OPTIONS: &[&str] = &["off", "dim", "custom"];

pub struct SolarSky {
    latitude: f32,
    longitude: f32,
    offset_hours: f32,
    threshold: NightThreshold,
    night_choice: String,
    night_dim: [u8; 3],
    night_zenith: [u8; 3],
    night_horizon: [u8; 3],
    seasonal: SeasonalSettings,
    compressed_minutes: f32,
    brightness: f32,
    palette: SkyPalette,

    anchor: Option<(f64, f64)>,
    sun_cache: Option<(f64, f64)>,
    last: Option<(f64, f64, f64)>,
    fade: Option<(f64, f64)>,
}

impl Default for SolarSky {
    fn default() -> Self {
        Self {
            latitude: 35.6762,
            longitude: 139.6503,
            offset_hours: 0.0,
            threshold: NightThreshold::Civil,
            night_choice: "dim".into(),
            night_dim: [0, 2, 12],
            night_zenith: [1, 3, 16],
            night_horizon: [4, 6, 22],
            seasonal: SeasonalSettings::default(),
            compressed_minutes: 0.0,
            brightness: 1.0,
            palette: SkyPalette::default(),
            anchor: None,
            sun_cache: None,
            last: None,
            fade: None,
        }
    }
}

pub fn sim_utc(anchor_utc: f64, anchor_elapsed: f64, elapsed: f64, minutes: f64) -> f64 {
    anchor_utc + (elapsed - anchor_elapsed) * 86_400.0 / (minutes * 60.0)
}

fn smooth(t: f64) -> f32 {
    let t = t.clamp(0.0, 1.0) as f32;
    t * t * (3.0 - 2.0 * t)
}

impl SolarSky {
    fn night_mode(&self) -> NightMode {
        match self.night_choice.as_str() {
            "off" => NightMode::Off,
            "custom" => NightMode::Custom {
                zenith: self.night_zenith,
                horizon: self.night_horizon,
            },
            _ => NightMode::Dim(self.night_dim),
        }
    }

    fn simulated_utc(&mut self, ctx: &RenderCtx) -> f64 {
        let base = if self.compressed_minutes > 0.0 {
            let (au, ae) = match self.anchor {
                Some(a) => a,
                None => {
                    let a = (ctx.utc_unix_s, ctx.elapsed_s);
                    self.anchor = Some(a);
                    a
                }
            };
            sim_utc(au, ae, ctx.elapsed_s, self.compressed_minutes as f64)
        } else {
            self.anchor = None;
            ctx.utc_unix_s
        };
        base + self.offset_hours as f64 * 3600.0
    }

    fn rate(&self) -> f64 {
        if self.compressed_minutes > 0.0 {
            86_400.0 / (self.compressed_minutes as f64 * 60.0)
        } else {
            1.0
        }
    }

    fn sun_elevation(&mut self, utc: f64) -> f64 {
        if let Some((cu, ce)) = self.sun_cache {
            if (utc - cu).abs() < SUN_CADENCE_S {
                return ce;
            }
        }
        let e = sun_position(utc, self.latitude as f64, self.longitude as f64).elevation_deg;
        self.sun_cache = Some((utc, e));
        e
    }

    fn look(&self) -> SkyLook<'_> {
        SkyLook {
            palette: &self.palette,
            night: self.night_mode(),
            threshold: self.threshold,
            seasonal: self.seasonal,
            brightness: self.brightness,
        }
    }

    fn column(&self, elevation: f64, season: f32, h: f32) -> Rgba {
        self.look().colour(elevation, season, h)
    }
}

impl AmbienceMode for SolarSky {
    fn id(&self) -> &'static str {
        ID
    }

    fn label(&self) -> &'static str {
        "Solar Sky"
    }

    fn kind(&self) -> ModeKind {
        ModeKind::Generative
    }

    fn palette_doc(&self) -> Option<PaletteDoc> {
        Some(PaletteDoc::sky("Sky", self.palette.keyframes().to_vec()))
    }

    fn set_palette_doc(&mut self, doc: PaletteDoc) -> Result<(), String> {
        match doc.body {
            PaletteBody::Sky(keys) => {
                self.palette = SkyPalette::new(keys)?;
                Ok(())
            }
            PaletteBody::Ramp(_) => Err("a ramp palette can't be used for the sky".into()),
        }
    }

    fn day_strip(&self, utc_midnight: f64, samples: usize) -> Option<Vec<[u8; 3]>> {
        let start = utc_midnight + self.offset_hours as f64 * 3600.0;
        Some(day_strip(
            &self.look(),
            self.latitude as f64,
            self.longitude as f64,
            start,
            samples,
        ))
    }

    fn schema(&self) -> Vec<ParamSpec> {
        vec![
            ParamSpec {
                key: "latitude",
                label: "Latitude",
                kind: ParamKind::Number {
                    min: -90.0,
                    max: 90.0,
                    step: 0.01,
                },
                default: ParamValue::Number(35.6762),
                hint: "Degrees north.",
            },
            ParamSpec {
                key: "longitude",
                label: "Longitude",
                kind: ParamKind::Number {
                    min: -180.0,
                    max: 180.0,
                    step: 0.01,
                },
                default: ParamValue::Number(139.6503),
                hint: "Degrees east.",
            },
            ParamSpec {
                key: "offset_hours",
                label: "Solar offset",
                kind: ParamKind::Number {
                    min: -1.0,
                    max: 1.0,
                    step: 0.05,
                },
                default: ParamValue::Number(0.0),
                hint: "Presentation offset of up to an hour (not for correcting daylight-savings)",
            },
            ParamSpec {
                key: "night_threshold",
                label: "Night starts at",
                kind: ParamKind::Choice {
                    options: THRESHOLD_OPTIONS,
                },
                default: ParamValue::Choice("civil".into()),
                hint: "Sun elevation at which the night behaviour takes over.",
            },
            ParamSpec {
                key: "night_mode",
                label: "Night",
                kind: ParamKind::Choice {
                    options: NIGHT_OPTIONS,
                },
                default: ParamValue::Choice("dim".into()),
                hint: "Off is transparent. Dim is a very dark blue.",
            },
            colour_spec("night_colour", "Night colour", [0, 2, 12]),
            colour_spec("night_zenith", "Night zenith", [1, 3, 16]),
            colour_spec("night_horizon", "Night horizon", [4, 6, 22]),
            ParamSpec {
                key: "seasonal_strength",
                label: "Seasonal strength",
                kind: ParamKind::Number {
                    min: 0.0,
                    max: 1.0,
                    step: 0.01,
                },
                default: ParamValue::Number(0.3),
                hint: "Aesthetic season shift. 0 turns it off.",
            },
            ParamSpec {
                key: "seasonal_warmth",
                label: "Season warmth",
                kind: ParamKind::Number {
                    min: 0.0,
                    max: 2.0,
                    step: 0.05,
                },
                default: ParamValue::Number(1.0),
                hint: "Summer warms and winter cools by this much.",
            },
            ParamSpec {
                key: "seasonal_saturation",
                label: "Season richness",
                kind: ParamKind::Number {
                    min: 0.0,
                    max: 2.0,
                    step: 0.05,
                },
                default: ParamValue::Number(1.0),
                hint: "Summer is richer, winter paler.",
            },
            ParamSpec {
                key: "seasonal_brightness",
                label: "Season brightness",
                kind: ParamKind::Number {
                    min: 0.0,
                    max: 2.0,
                    step: 0.05,
                },
                default: ParamValue::Number(1.0),
                hint: "Small lift in summer, dip in winter.",
            },
            ParamSpec {
                key: "compressed_minutes",
                label: "Compressed day",
                kind: ParamKind::Number {
                    min: 0.0,
                    max: 60.0,
                    step: 1.0,
                },
                default: ParamValue::Number(0.0),
                hint: "0 follows the real sun. 10 plays a full day in ten minutes.",
            },
            ParamSpec {
                key: "brightness",
                label: "Brightness",
                kind: ParamKind::Number {
                    min: 0.0,
                    max: 1.0,
                    step: 0.01,
                },
                default: ParamValue::Number(1.0),
                hint: "Output ceiling.",
            },
        ]
    }

    fn param(&self, key: &str) -> Option<ParamValue> {
        Some(match key {
            "latitude" => ParamValue::Number(self.latitude),
            "longitude" => ParamValue::Number(self.longitude),
            "offset_hours" => ParamValue::Number(self.offset_hours),
            "night_threshold" => ParamValue::Choice(self.threshold.as_str().into()),
            "night_mode" => ParamValue::Choice(self.night_choice.clone()),
            "night_colour" => ParamValue::Colour(self.night_dim),
            "night_zenith" => ParamValue::Colour(self.night_zenith),
            "night_horizon" => ParamValue::Colour(self.night_horizon),
            "seasonal_strength" => ParamValue::Number(self.seasonal.strength),
            "seasonal_warmth" => ParamValue::Number(self.seasonal.warmth),
            "seasonal_saturation" => ParamValue::Number(self.seasonal.saturation),
            "seasonal_brightness" => ParamValue::Number(self.seasonal.brightness),
            "compressed_minutes" => ParamValue::Number(self.compressed_minutes),
            "brightness" => ParamValue::Number(self.brightness),
            _ => return None,
        })
    }

    fn set_param(&mut self, key: &str, value: ParamValue) -> Result<(), String> {
        let valid = validate_for_key(&self.schema(), key, &value)?;
        match (key, valid) {
            ("latitude", ParamValue::Number(n)) => self.latitude = n,
            ("longitude", ParamValue::Number(n)) => self.longitude = n,
            ("offset_hours", ParamValue::Number(n)) => self.offset_hours = n,
            ("night_threshold", ParamValue::Choice(s)) => {
                self.threshold =
                    NightThreshold::parse(&s).ok_or_else(|| format!("bad threshold '{s}'"))?;
            }
            ("night_mode", ParamValue::Choice(s)) => self.night_choice = s,
            ("night_colour", ParamValue::Colour(c)) => self.night_dim = c,
            ("night_zenith", ParamValue::Colour(c)) => self.night_zenith = c,
            ("night_horizon", ParamValue::Colour(c)) => self.night_horizon = c,
            ("seasonal_strength", ParamValue::Number(n)) => self.seasonal.strength = n,
            ("seasonal_warmth", ParamValue::Number(n)) => self.seasonal.warmth = n,
            ("seasonal_saturation", ParamValue::Number(n)) => self.seasonal.saturation = n,
            ("seasonal_brightness", ParamValue::Number(n)) => self.seasonal.brightness = n,
            ("compressed_minutes", ParamValue::Number(n)) => {
                self.compressed_minutes = n;
                self.anchor = None;
            }
            ("brightness", ParamValue::Number(n)) => self.brightness = n,
            _ => return Err(format!("unhandled parameter '{key}'")),
        }
        Ok(())
    }

    fn render(&mut self, ctx: &RenderCtx, out: &mut Frame) -> Result<(), String> {
        let utc = self.simulated_utc(ctx);
        let elevation = self.sun_elevation(utc);

        if let Some((lu, le, lev)) = self.last {
            let expected = lu + (ctx.elapsed_s - le) * self.rate();
            if (utc - expected).abs() > JUMP_THRESHOLD_S {
                self.fade = Some((lev, ctx.elapsed_s));
            }
        }
        self.last = Some((utc, ctx.elapsed_s, elevation));

        let season = season_factor(self.latitude as f64, day_of_year_utc(utc));

        let fading = match self.fade {
            Some((from, start)) => {
                let w = smooth((ctx.elapsed_s - start) / FADE_S);
                if w >= 1.0 {
                    self.fade = None;
                    None
                } else {
                    Some((from, w))
                }
            }
            None => None,
        };

        let rows = out.height.max(2) - 1;
        for y in 0..out.height {
            let h = y as f32 / rows as f32;
            let mut c = self.column(elevation, season, h);
            if let Some((from, w)) = fading {
                c = Rgba::lerp(self.column(from, season, h), c, w);
            }
            for x in 0..out.width {
                out.set(x, y, c);
            }
        }
        Ok(())
    }
}

fn colour_spec(key: &'static str, label: &'static str, default: [u8; 3]) -> ParamSpec {
    ParamSpec {
        key,
        label,
        kind: ParamKind::Colour,
        default: ParamValue::Colour(default),
        hint: "Night colour.",
    }
}
